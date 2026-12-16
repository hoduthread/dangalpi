import { test, expect, type Page } from '@playwright/test'
import { openWorkspace } from './openWorkspace'
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const seed = async () => {
  const db = await new Promise<IDBDatabase>((resolve) => {
    const op = indexedDB.open('knit:' + location.pathname)
    op.onsuccess = () => resolve(op.result)
  })
  const tx = db.transaction('books', 'readwrite')
  const store = tx.objectStore('books')
  const source = store.get('sample')
  source.onsuccess = () => {
    for (const [i, title] of ['루루 슬립오버', '덴덴후드티'].entries()) {
      const id = 'calendar-' + i
      const book = { ...source.result, title, id, kind: 'image', log: [], workTime: { spans: [] } }
      const when = (day: number) => new Date(2026, 11, day, 13 + i * 2).getTime()
      for (const day of i ? [3, 6, 9, 12] : [1, 5, 6, 12]) {
        const at = when(day)
        const count = day === 12 ? (i ? 8 : 12) : day + 4
        for (let row = 1; row <= count; row++) {
          book.log.push({
            at: at + row * 60000,
            action: row + '단 완료',
            part: '몸판',
            position: row + 1 + '단 뜰 차례',
            archivedRows: row,
            stitches: 72,
          })
        }
        if (day === 12)
          book.log.push({
            at: at + 25 * 60000,
            action: '작업 메모',
            part: '몸판',
            position: '다음 단',
            stitches: 72,
            text: i ? '왼쪽 소매 시작' : '어깨 코늘림 끝',
          })
        book.workTime.spans.push([at, at + (i ? 35 : 50) * 60000])
      }
      store.put(book, id)
    }
  }
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
  db.close()
}

test('calendar browses multiple projects without activating them or changing the reader', async ({
  page: p,
}) => {
  await p.clock.install({ time: new Date(2026, 11, 16, 9) })
  await openWorkspace(p, '/')
  await p.evaluate(seed)
  await button(p, '작업 로그').click()
  await button(p, '달력').click()
  const day = p.locator('.calGrid button').nth(11)
  const stats = p.locator('.calStats b')
  const select = p.getByLabel('달력에 표시할 작품')
  await expect(stats).toHaveText(['6일', '74단', '5시간 40분'])
  await expect(p.locator('.calEmpty')).toBeVisible()
  await day.click()
  await expect(p.locator('.calDetail > p')).toHaveText('작품 2개 · 20단 · 1시간 25분')
  await expect(p.locator('.calProject p')).toHaveText(['어깨 코늘림 끝', '왼쪽 소매 시작'])
  await p.locator('.calProject button').first().click()
  await expect(p.locator('.calProject li').first()).toContainText('1단 완료')
  await expect(p.locator('.calProject li').last()).toContainText('어깨 코늘림 끝')
  await button(p, '하루 기록 복사').click()
  const preview = p.getByLabel('복사할 내용')
  await expect(preview).toHaveValue(/20단.*1시간 25분.*어깨 코늘림 끝.*왼쪽 소매 시작/s)
  await preview.fill('edited')
  await p.evaluate(() =>
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (value: string) => {
          document.body.dataset.copied = value
        },
      },
    }),
  )
  await button(p, '복사하기').click()
  await expect(p.locator('body')).toHaveAttribute('data-copied', 'edited')
  await button(p, '달력으로').click()
  await expect(day).toHaveAttribute('aria-pressed', 'true')
  await expect(p.locator('.calProject p').first()).toHaveText('어깨 코늘림 끝')
  await select.selectOption('calendar-0')
  await expect(p.locator('.calDetail > p')).toHaveText('작품 1개 · 12단 · 50분')
  await select.selectOption('sample')
  await expect(stats).toHaveText(['0일', '0단', '미기록'])
  await select.selectOption('')
  await button(p, '합산할 작품 선택').click()
  await p.getByRole('checkbox', { name: /덴덴후드티/ }).uncheck()
  await p.locator('.calFilters button').click()
  await expect(stats).toHaveText(['4일', '36단', '3시간 20분'])
  await day.click()
  await button(p, '뜨개 결산').click()
  const card = p.locator('.recap canvas')
  await expect(card).toHaveAccessibleName(/36단.*3시간 20분.*작품 수 1.*4일/)
  await button(p, '일간').click()
  await expect(card).toHaveAccessibleName(/12월 12일.*12단.*50분/)
  await button(p, '닫기').click()
  await expect(day).toHaveAttribute('aria-pressed', 'true')
  await button(p, '다음 달').click()
  await expect(p.locator('.calNav h3')).toContainText('2027년 1월')
  await button(p, '이전 달').click()
  await button(p, '오늘').click()
  await expect(p.locator('.calGrid button[aria-current=date]')).toHaveAttribute('aria-pressed', 'true')
  await button(p, '목록').click()
  await expect(p.locator('.logTop')).toContainText('모스 스웨터')
  await button(p, '닫기').click()
  await p.reload()
  await expect(button(p, '12단 완료')).toBeVisible()
  await button(p, '작업 로그').click()
  await button(p, '달력').click()
  await expect(stats).toHaveText(['4일', '36단', '3시간 20분'])
  for (const width of [320, 390, 768, 901, 1280]) {
    await p.setViewportSize({ width, height: 810 })
    await day.click()
    expect(await p.locator('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    expect(
      await p
        .locator('.calGrid button')
        .evaluateAll((els) => els.every((el) => el.scrollWidth <= el.clientWidth)),
    ).toBe(true)
  }
})
test('calendar follows a live timer across local midnight and agrees with the list', async ({
  page: p,
}) => {
  await p.clock.install({ time: new Date(2026, 11, 31, 23, 59, 30) })
  await openWorkspace(p, '/')
  await button(p, '12단 완료').click()
  await button(p, '작업 로그').click()
  await button(p, '수동 시작').click()
  await button(p, '달력').click()
  await expect(p.locator('.calStats b').nth(1)).toHaveText('1단')
  await p.clock.fastForward(65000)
  await expect(p.locator('.calNav h3')).toHaveText('2027년 1월')
  await expect(p.locator('.calStats b').nth(2)).toHaveText(/3\d초/)
  await button(p, '이전 달').click()
  await expect(p.locator('.calStats b').nth(1)).toHaveText('1단')
  await button(p, '목록').click()
  await button(p, '일시정지').click()
  await expect(p.locator('.todayStats b').first()).toHaveText('0단')
  await button(p, '달력').click()
  await expect(p.locator('.calStats b').nth(1)).toHaveText('0단')
})
