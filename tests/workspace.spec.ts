import { test, expect, type Page } from '@playwright/test'
import { existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const sheet = (p: Page) => p.locator('.page canvas')
const ready = async (p: Page) => {
  await expect(sheet(p)).toBeVisible({ timeout: 15000 })
}
const read = (p: Page) =>
  p.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const op = indexedDB.open('knit:' + location.pathname)
      op.onsuccess = () => resolve(op.result)
    })
    const get = (store: string, key: string) =>
      new Promise<any>((resolve) => {
        const op = db.transaction(store).objectStore(store).get(key)
        op.onsuccess = () => resolve(op.result)
      })
    const b = await get('books', await get('settings', 'last'))
    db.close()
    return b
  })
const drag = async (p: Page, x: number, y: number, endX: number, endY: number) => {
  const r = (await sheet(p).boundingBox())!
  await p.mouse.move(r.x + r.width * x, r.y + r.height * y)
  await p.mouse.down()
  await p.mouse.move(r.x + r.width * endX, r.y + r.height * endY, { steps: 7 })
  await p.mouse.up()
}
test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => console.error('pageerror', e))
  page.on('console', (m) => {
    if (['warning', 'error'].includes(m.type())) console.log(m.text().slice(0, 290))
  })
  await page.goto('./')
  await ready(page)
})
async function manage(p: Page, tab?: string) {
  await button(p, '작업 관리').click()
  if (tab) await button(p, tab).click()
}
async function addCounter(p: Page, name: string, value = 0, unit = '단') {
  await manage(p, '카운터')
  await button(p, '독립 카운터 추가').click()
  await p.getByLabel('카운터 이름').fill(name)
  await p.getByLabel('시작 값').fill(String(value))
  await p.getByRole('combobox', { name: '단위' }).selectOption(unit)
  await button(p, '추가').click()
  await expect(button(p, name + ' 값 수정')).toHaveText(value + unit)
}
test('local folders, search and file transfers never require an account', async ({ page: p, context }) => {
  const google: string[] = []
  p.on('request', (r) => {
    if (/google(apis)?\.com/.test(r.url())) google.push(r.url())
  })
  await button(p, '도안 관리').click()
  await button(p, '폴더 이동').click()
  await p.getByLabel('폴더 이름').fill('니트')
  await button(p, '저장').click()
  await expect(p.locator('.saveStatus')).toHaveText('기기에 저장됨')
  await p.reload()
  await ready(p)
  await button(p, '내 도안').click()
  await p.getByLabel('폴더 선택').selectOption('니트')
  await expect(p.locator('.libraryItem')).toContainText('모스 스웨터')
  await p.getByLabel('도안 검색').fill('없는 도안')
  await expect(p.getByText('일치하는 도안이 없어요.')).toBeVisible()
  await p.getByLabel('도안 검색').fill('스웨터')
  await expect(p.locator('.libraryItem')).toHaveCount(1)
  expect(google).toEqual([])
  await p.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await context.setOffline(true)
  await expect(button(p, '다른 기기에서 이어 뜨기')).toHaveCount(0)
  await expect(button(p, '백업 및 복원')).toHaveCount(0)
  await button(p, '닫기').click()
  await button(p, '설정 및 백업').click()
  await button(p, '백업 및 복원').click()
  expect(google).toEqual([])
  await expect(button(p, '현재 도안 백업')).toBeVisible()
  await p.goto('./privacy.html')
  await expect(p.getByRole('heading', { name: '개인정보 처리 안내' })).toBeVisible()
})
test('only the current row and optional active counter stay visible on both sides', async ({ page: p }) => {
  const panel = p.getByRole('complementary', { name: '현재 작업' })
  for (let i = 0; i < 2; i++) {
    await expect(panel.locator('.resumeBox,.sections,.notes,.taskList,.tallies')).toHaveCount(0)
    await expect(panel.locator('.alerts')).toContainText('이번 단')
    await expect(button(p, '필기 취소')).toHaveCount(0)
    await button(p, '좌우 바꾸기').click()
  }
  const y = (await button(p, '12단 완료').boundingBox())!.y
  await button(p, '12단 완료').click()
  await expect(panel.locator('.alerts')).toHaveCount(0)
  expect((await button(p, '13단 완료').boundingBox())!.y).toBeCloseTo(y, 0)
  await addCounter(p, '소매', 12)
  await manage(p, '카운터')
  await p.getByLabel('선택한 카운터를 작업 화면에 표시').uncheck()
  await button(p, '닫기').click()
  await expect(panel.locator('.tallies')).toHaveCount(0)
  await p.reload()
  await ready(p)
  await expect(panel.locator('.tallies')).toHaveCount(0)
  await manage(p, '카운터')
  await p.getByLabel('선택한 카운터를 작업 화면에 표시').check()
  await button(p, '닫기').click()
  await expect(button(p, '소매 값 수정')).toHaveText('12단')
  await manage(p)
  await p.getByRole('dialog').getByRole('button', { name: '구간 추가' }).click()
  await expect(p.locator('.floatHint')).toContainText('읽을 구간')
})
test('main panel adds a section without moving the active row and respects lock', async ({ page: p }) => {
  await expect(p.locator('.doneToggle')).toHaveCount(0)
  await button(p, '좌우 바꾸기').click()
  await button(p, '도안 잠금').click()
  await expect(button(p, '구간 추가')).toHaveCount(0)
  await button(p, '도안 잠금 해제').click()
  await button(p, '집중 모드').click()
  await button(p, '구간 추가').click()
  await expect(p.locator('.floatHint')).toContainText('읽을 구간')
  await expect(p.locator('dialog')).toHaveCount(0)
  await drag(p, 0.11, 0.24, 0.82, 0.3)
  await p.getByLabel('구간 이름').fill('마무리')
  await p
    .getByRole('complementary', { name: '새 구간' })
    .getByRole('button', { name: '구간 추가', exact: true })
    .click()
  await expect(button(p, '12단 완료')).toBeVisible()
  await manage(p)
  await expect(p.locator('dialog .sectionRow')).toHaveCount(4)
  await expect(p.locator('dialog .sectionRow').last()).toContainText('마무리')
})
test('completed sections fold, preview in place and follow undo across the last section', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 320, height: 740 })
  const panel = p.locator('.progressPane')
  const toggle = panel.getByRole('button', { name: /완료 구간/ })
  const done = panel.locator('.doneList .sectionRow')
  const finish = async (n: number) => {
    await button(p, '현재 단 설정').click()
    await p.locator('input[name=value]').fill(String(n))
    await button(p, '적용').click()
    await button(p, n + '단 완료').click()
    await ready(p)
  }
  await finish(24)
  await expect(panel.locator('.numeric')).toHaveText('구간1단/ 48단')
  await expect(panel.locator('.rowSummary span')).toHaveText(['전체 25단 / 96단', '누적 24단 완료'])
  await expect(panel.locator('.rowSummary')).toBeInViewport()
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(toggle).toContainText('1')
  await button(p, '집중 모드').click()
  await toggle.click()
  await expect(done).toHaveCount(1)
  await expect(done.first()).toContainText('1쪽 · 24단')
  await done
    .first()
    .getByRole('button', { name: /원문 보기|몸판 무늬/ })
    .first()
    .click()
  await expect(p.locator('dialog .wholeRegion canvas')).toBeVisible()
  await button(p, '원문 확대').click()
  await p.keyboard.press('Escape')
  await expect(p.getByLabel('쪽 선택')).toHaveValue('1')
  await expect(button(p, '원문 보기')).toBeVisible()
  await expect(button(p, '1단 완료')).toBeVisible()
  await toggle.click()
  await expect(done).toHaveCount(0)
  await manage(p)
  await expect(p.locator('dialog .sectionRow')).toHaveCount(2)
  await p.locator('dialog .doneToggle').click()
  await expect(p.locator('dialog .sectionRow')).toHaveCount(3)
  await button(p, '닫기').click()
  await button(p, '한 단 되돌리기').click()
  await expect(toggle).toHaveCount(0)
  await expect(panel.locator('.rowSummary b')).toHaveText('24단')
  await button(p, '24단 완료').click()
  await finish(48)
  await finish(24)
  await toggle.click()
  await expect(done).toHaveCount(3)
  await expect(panel.locator('.rowSummary span')).toHaveText(['전체 96단', '누적 96단 완료'])
  await expect(button(p, '완료됨')).toBeVisible()
  expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
  await p.reload()
  await ready(p)
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(toggle).toContainText('3')
  await button(p, '구간 추가').click()
  await expect(p.locator('.floatHint')).toBeVisible()
})
test('printed row numbers keep local and overall positions on a narrow phone and when locked', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 375, height: 812 })
  await button(p, '현재 단 설정').click()
  await p.locator('input[name=value]').fill('24')
  await button(p, '적용').click()
  await button(p, '24단 완료').click()
  await button(p, '차트').click()
  await p.getByText('고급 설정', { exact: true }).click()
  await p.getByLabel('시작 단', { exact: true }).fill('111')
  await button(p, '저장').click()
  await expect(p.locator('.numeric')).toHaveText('도안111단')
  await expect(p.locator('.fine')).toContainText('구간 1 / 48단')
  await button(p, '도안 잠금').click()
  await button(p, '111단 완료').click()
  await expect(p.locator('.fine')).toContainText('구간 2 / 48단')
  await expect(p.locator('.rowSummary')).toBeInViewport()
  await expect(p.locator('.rowSummary span')).toHaveText(['전체 26단 / 96단', '누적 25단 완료'])
})
test('named counters advance independently, survive log restore and support rename, reset and delete', async ({
  page: p,
}) => {
  await addCounter(p, '왼쪽 소매', 18)
  await addCounter(p, '오른쪽 소매')
  await expect(button(p, '오른쪽 소매 1단 내리기')).toBeDisabled()
  await expect(p.locator('.progressPane .tallyRow')).toHaveCount(1)
  await manage(p, '카운터')
  await button(p, '왼쪽 소매 1단 내리기').click()
  await button(p, '오른쪽 소매 1단 올리기').click({ clickCount: 3 })
  await expect(button(p, '왼쪽 소매 값 수정')).toHaveText('17단')
  await expect(p.getByRole('dialog').getByRole('button', { name: '오른쪽 소매 값 수정' })).toHaveText('3단')
  await button(p, '닫기').click()
  await p.getByLabel('독립 카운터 선택').selectOption({ index: 0 })
  await expect(button(p, '12단 완료')).toBeVisible()
  await button(p, '12단 완료').click()
  await button(p, '왼쪽 소매 1단 올리기').click()
  await button(p, '작업 로그').click()
  await expect(p.locator('.todayStats b').first()).toHaveText('1단')
  await expect(p.locator('.logEntry')).toHaveCount(2)
  await p.locator('.logEntry').filter({ hasText: '변경 전' }).click()
  await button(p, '이 시점으로 복원').click()
  await expect(button(p, '12단 완료')).toBeVisible()
  await expect(button(p, '왼쪽 소매 값 수정')).toHaveText('18단')
  await manage(p, '카운터')
  await button(p, '왼쪽 소매 카운터 수정').click()
  await p.getByLabel('카운터 이름').fill(' 오른쪽 소매 ')
  await expect(button(p, '저장')).toBeDisabled()
  await p.getByLabel('카운터 이름').fill('꽈배기 반복')
  await p.getByRole('combobox', { name: '단위' }).selectOption('회')
  await p.getByLabel('현재 값').fill('-1')
  await expect(button(p, '저장')).toBeDisabled()
  await p.getByLabel('현재 값').fill('6')
  await button(p, '저장').click()
  await button(p, '꽈배기 반복 1회 올리기').click()
  await expect(button(p, '꽈배기 반복 값 수정')).toHaveText('7회')
  await button(p, '꽈배기 반복 값 수정').click()
  await button(p, '0으로 초기화').click()
  await button(p, '저장').click()
  await expect(button(p, '꽈배기 반복 값 수정')).toHaveText('0회')
  await button(p, '꽈배기 반복 값 수정').click()
  await button(p, '카운터 삭제').click()
  await button(p, '취소').click()
  await button(p, '카운터 삭제').click()
  await button(p, '삭제').click()
  await expect(p.locator('.tallyRow')).toHaveCount(1)
  await expect(button(p, '오른쪽 소매 값 수정')).toHaveText('3단')
})
test('tablet switches the active counter and respects pattern lock and project boundaries', async ({
  browser,
}) => {
  const context = await browser.newContext({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 820, height: 1024 },
  })
  const p = await context.newPage()
  await p.goto('http://127.0.0.1:4173/')
  await ready(p)
  await addCounter(p, '소매', 12)
  await addCounter(p, '코 줍기', 32, '코')
  await button(p, '코 줍기 1코 올리기').tap()
  await expect(button(p, '코 줍기 값 수정')).toHaveText('33코')
  await p.getByLabel('독립 카운터 선택').selectOption({ index: 0 })
  await button(p, '소매 1단 올리기').tap()
  await button(p, '도안 잠금').tap()
  await p.locator('.chosen .tallyUp').tap({ force: true })
  await button(p, '12단 완료').tap()
  await button(p, '도안 잠금 해제').tap()
  await expect(button(p, '소매 값 수정')).toHaveText('13단')
  await p.reload()
  await ready(p)
  await expect(button(p, '소매 값 수정')).toHaveText('13단')
  await p.setViewportSize({ width: 320, height: 720 })
  await expect(button(p, '소매 1단 올리기')).toBeInViewport()
  expect(await p.locator('.progressPane').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
  await p.getByLabel('도안 파일').setInputFiles('public/icon-192.png')
  await expect(p.locator('.first')).toBeVisible()
  await expect(p.locator('.tallyRow')).toHaveCount(0)
  await context.close()
})
test('pattern lock freezes gestures, editing, and shortcuts but keeps the counter live', async ({
  page: p,
}) => {
  await button(p, '집중 모드').click()
  await button(p, '확대').click()
  await button(p, '체크').click()
  const r = (await p.getByTestId('active-row').boundingBox())!
  await p.mouse.click(r.x + 90, r.y + 4)
  await expect(p.locator('.marks circle')).toHaveCount(1)
  const position = () => p.locator('.paperScroll').evaluate((el) => [el.scrollLeft, el.scrollTop])
  const before = await position()
  await button(p, '도안 잠금').click()
  await expect(button(p, '도안 잠금 해제')).toBeVisible()
  await expect(p.locator('.toolbox')).toBeHidden()
  await expect(p.locator('.readerBar')).toHaveAttribute('inert', '')
  await p.mouse.move(r.x + 160, r.y + 4)
  await p.mouse.down()
  await p.mouse.move(r.x + 63, r.y + 75, { steps: 6 })
  await p.mouse.up()
  await p.mouse.wheel(100, 150)
  await p.keyboard.down('Control')
  await p.mouse.wheel(0, -100)
  await p.keyboard.up('Control')
  await p.keyboard.press('Control+z')
  await p.keyboard.press('Escape')
  await p.locator('.mode').click({ force: true })
  await p.locator('.zoom .ico').last().click({ force: true })
  await expect(p.locator('dialog')).toHaveCount(0)
  await expect(p.locator('.marks circle')).toHaveCount(1)
  await expect(p.locator('.zoom')).toContainText('110%')
  expect(await position()).toEqual(before)
  await button(p, '12단 완료').click()
  await expect(button(p, '13단 완료')).toBeVisible()
  await button(p, '한 단 되돌리기').click()
  await p.keyboard.press('Space')
  await p.keyboard.press('Space')
  await expect(button(p, '13단 완료')).toBeVisible()
  await p.keyboard.press('Backspace')
  await expect(button(p, '12단 완료')).toBeVisible()
  await button(p, '도안 잠금 해제').click()
  await expect(button(p, '원문 보기')).toBeVisible()
  await button(p, '필기 취소').click()
  await expect(p.locator('.marks circle')).toHaveCount(0)
})
test('locked header fits narrow screens with a running timer', async ({ page: p }) => {
  await button(p, '작업 로그').click()
  await button(p, '시작').click()
  await button(p, '닫기').click()
  await button(p, '도안 잠금').click()
  for (const width of [320, 661, 820, 886, 1081]) {
    await p.setViewportSize({ width, height: 810 })
    const header = p.locator('header')
    expect(await header.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
    expect(
      await header.evaluate((el) =>
        Array.from(el.querySelectorAll('button')).every((b) => b.offsetHeight <= 44),
      ),
    ).toBeTruthy()
    expect((await p.locator('.bookName b').boundingBox())!.width).toBeGreaterThan(24)
    await expect(button(p, '12단 완료')).toBeInViewport()
  }
})
test('tablet lock blocks touch pan and pinch, then releases them', async ({ browser }) => {
  const context = await browser.newContext({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 820, height: 1000 },
  })
  const p = await context.newPage()
  await p.goto('http://127.0.0.1:4173/')
  await ready(p)
  for (let i = 0; i < 4; i++) await button(p, '확대').tap()
  const view = p.locator('.paperScroll')
  await view.evaluate((el) => el.scrollTo(75, 140))
  await button(p, '도안 잠금').tap()
  const cdp = await context.newCDPSession(p)
  const swipe = async () => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 300, y: 450 }] })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 240, y: 400 }] })
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
  await swipe()
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [
      { x: 300, y: 400 },
      { x: 420, y: 400 },
    ],
  })
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [
      { x: 240, y: 400 },
      { x: 480, y: 400 },
    ],
  })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(p.locator('.zoom')).toContainText('140%')
  expect(await view.evaluate((el) => [el.scrollLeft, el.scrollTop, visualViewport?.scale])).toEqual([
    75, 140, 1,
  ])
  await button(p, '12단 완료').tap()
  await button(p, '한 단 되돌리기').tap()
  await button(p, '도안 잠금 해제').tap()
  const left = await view.evaluate((el) => el.scrollLeft)
  await swipe()
  await expect.poll(() => view.evaluate((el) => el.scrollLeft)).toBeGreaterThan(left)
  await context.close()
})
test('wake lock reflects real grant status, resumes after tab changes and handles release', async ({
  page: p,
}) => {
  await p.addInitScript(() => {
    let count = 0
    Object.defineProperty(navigator, 'wakeLock', {
      value: {
        request: async (type: string) => {
          if (type !== 'screen') throw new Error(type)
          document.body.dataset.requests = String(++count)
          const sentinel = Object.assign(new EventTarget(), {
            released: false,
            async release() {
              if (this.released) return
              this.released = true
              document.body.dataset.released = String(count)
              this.dispatchEvent(new Event('release'))
            },
          })
          window.addEventListener('testrelease', () => sentinel.release(), { once: true })
          return sentinel
        },
      },
    })
  })
  await p.reload()
  await ready(p)
  const light = button(p, '화면 켜짐 유지')
  await expect(light).toHaveAttribute('aria-pressed', 'false')
  await light.click()
  await expect(light).toHaveAttribute('aria-pressed', 'true')
  await button(p, '도안 잠금').click()
  await button(p, '12단 완료').click()
  await expect(p.locator('body')).toHaveAttribute('data-requests', '1')
  const hidden = (value: boolean) =>
    p.evaluate((v) => {
      Object.defineProperty(document, 'hidden', { value: v, configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    }, value)
  await hidden(true)
  await expect(p.locator('body')).toHaveAttribute('data-released', '1')
  await hidden(false)
  await expect(p.locator('body')).toHaveAttribute('data-requests', '2')
  await expect(light).toHaveAttribute('aria-pressed', 'true')
  await light.click()
  await expect(p.locator('body')).toHaveAttribute('data-released', '2')
  await light.click()
  await expect(light).toHaveAttribute('aria-pressed', 'true')
  await p.evaluate(() => window.dispatchEvent(new Event('testrelease')))
  await expect(light).toHaveAttribute('aria-pressed', 'false')
  await expect(button(p, '도안 잠금 해제')).toBeVisible()
})
test('unsupported browsers explain why the bulb is off', async ({ page: p }) => {
  await p.addInitScript(() =>
    Object.defineProperty(navigator, 'wakeLock', { value: undefined, configurable: true }),
  )
  await p.reload()
  await ready(p)
  const light = button(p, '화면 켜짐 유지')
  await light.click()
  await expect(p.getByRole('status')).toContainText('지원하지 않아요')
  await expect(light).toHaveAttribute('aria-pressed', 'false')
})
test('denied screen wake requests leave the bulb off', async ({ page: p }) => {
  await p.addInitScript(() => {
    Object.defineProperty(navigator, 'wakeLock', {
      value: {
        request: async () => {
          throw new Error('denied')
        },
      },
    })
  })
  await p.reload()
  await ready(p)
  const light = button(p, '화면 켜짐 유지')
  await light.click()
  await expect(p.getByRole('status')).toContainText('절전 모드')
  await expect(light).toHaveAttribute('aria-pressed', 'false')
})
test('turning the light off during a pending request releases a late grant', async ({ page: p }) => {
  await p.addInitScript(() => {
    Object.defineProperty(navigator, 'wakeLock', {
      value: {
        request: () =>
          new Promise((resolve) => {
            window.addEventListener(
              'grant',
              () =>
                resolve({
                  release: async () => {
                    document.body.dataset.late = 'released'
                  },
                }),
              { once: true },
            )
          }),
      },
    })
  })
  await p.reload()
  await ready(p)
  const light = button(p, '화면 켜짐 유지')
  await light.click()
  await expect(light).toHaveAttribute('aria-busy', 'true')
  await light.click()
  await p.evaluate(() => window.dispatchEvent(new Event('grant')))
  await expect(p.locator('body')).toHaveAttribute('data-late', 'released')
  await expect(light).toHaveAttribute('aria-pressed', 'false')
})
test('timer tracks active time, persists on reload and prepares an editable daily summary', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 360, height: 760 })
  await p.clock.install({ time: new Date('2026-01-07T07:00:00Z') })
  const log = button(p, '작업 로그')
  await log.click()
  await button(p, '시작').click()
  await button(p, '닫기').click()
  await p.clock.fastForward(60000)
  await expect(log).toContainText('00:01:')
  await button(p, '12단 완료').click()
  await button(p, '13단 완료').click()
  await button(p, '한 단 되돌리기').click()
  await p.reload()
  await ready(p)
  await log.click()
  await button(p, '일시정지').click()
  const time = p.locator('.timerFace strong')
  const paused = await time.innerText()
  expect(paused).toMatch(/^00:01:/)
  await p.clock.fastForward(600000)
  await expect(time).toHaveText(paused)
  await button(p, '재개').click()
  await p.clock.fastForward(120000)
  await button(p, '종료').click()
  await expect(time).toHaveText('00:00:00')
  await expect(p.locator('.logEntry').first()).toContainText('작업 종료 · 3분')
  await expect(p.locator('.todayStats b')).toHaveText(['1단', '120코', /^00:03:/])
  await button(p, '기록 남기기').click()
  await p.getByLabel('작업 내용').fill('다음엔 소매부터!')
  await button(p, '저장').click()
  await button(p, '오늘 요약 복사').click()
  const preview = p.getByLabel('복사할 내용')
  const text = await preview.inputValue()
  for (const line of [
    '모스 스웨터',
    '13단 뜰 차례',
    '오늘 뜬 단수  1단',
    '현재 코 수  120코',
    '작업 시간  3분',
    '다음엔 소매부터!',
  ])
    expect(text).toContain(line)
  await preview.fill('짧은 요약')
  await button(p, '목록으로').click()
  await expect(p.locator('.logText')).toHaveText('다음엔 소매부터!')
})
test('changing projects pauses the previous timer and keeps daily totals separate', async ({ page: p }) => {
  await p.clock.install()
  const log = button(p, '작업 로그')
  await log.click()
  await button(p, '시작').click()
  await button(p, '닫기').click()
  await p.clock.fastForward(90000)
  await p.getByLabel('도안 파일').setInputFiles('public/icon-512.png')
  await expect(p.locator('.first')).toBeVisible()
  await log.click()
  await expect(p.locator('.todayStats b')).toHaveText(['0단', '—', '00:00:00'])
  await button(p, '닫기').click()
  await p.clock.fastForward(600000)
  await button(p, '내 도안').click()
  await p.locator('.libraryItem').filter({ hasText: '모스 스웨터' }).click()
  await expect(button(p, '12단 완료')).toBeVisible()
  await log.click()
  await expect(button(p, '재개')).toBeVisible()
  await expect(p.locator('.timerFace strong')).toHaveText(/^00:01:3/)
})
test('work log saves confirmed rows and restores across sections without losing notes or later entries', async ({
  page: p,
}) => {
  const openLog = () => button(p, '작업 로그').click()
  const rows = p.locator('.logEntry')
  await p.keyboard.press('Space')
  await p.keyboard.press('Escape')
  await openLog()
  await expect(rows).toHaveCount(0)
  await button(p, '닫기').click()
  await button(p, '12단 완료').click()
  await button(p, '13단 완료').click()
  await button(p, '한 단 되돌리기').click()
  await button(p, '현재 단 설정').click()
  await p.locator('input[name=value]').fill('24')
  await button(p, '적용').click()
  await button(p, '24단 완료').click()
  await button(p, '1단 완료').click()
  await manage(p)
  await button(p, '메모 편집').click()
  await p.locator('textarea[name=memo]').fill('유지할 메모')
  await button(p, '저장').click()
  await p.reload()
  await ready(p)
  await openLog()
  await expect(rows).toHaveCount(7)
  await expect(p.locator('.rowSummary b')).toHaveText('26단')
  await expect(p.locator('.todayStats b').first()).toHaveText('3단')
  await expect(rows.first()).toContainText('소매 무늬')
  await expect(rows.filter({ hasText: '되돌림' })).toContainText('13단 뜰 차례')
  await expect(rows.filter({ hasText: '단수 변경' })).toContainText('24단 뜰 차례')
  await rows.filter({ hasText: '24단 완료' }).click()
  await expect(p.locator('dialog')).toContainText('소매 무늬 · 1단 뜰 차례')
  await button(p, '취소').click()
  const first = rows.filter({ hasText: '12단 완료' })
  await expect(first).toContainText('120코')
  await first.click()
  await button(p, '이 시점으로 복원').click()
  await expect(button(p, '13단 완료')).toBeVisible()
  await expect(p.locator('.rowSummary span')).toHaveText(['전체 13단 / 96단', '누적 12단 완료'])
  await expect(p.getByLabel('쪽 선택')).toHaveValue('0')
  await manage(p)
  await button(p, '메모 편집').click()
  await expect(p.locator('textarea[name=memo]')).toHaveValue('유지할 메모')
  await button(p, '닫기').click()
  await openLog()
  await expect(rows.first()).toContainText('시점 복원')
  await expect(p.locator('.todayStats b').first()).toHaveText('1단')
  await expect(rows).toHaveCount(8)
  await rows.filter({ hasText: '1단 완료' }).click()
  await button(p, '이 시점으로 복원').click()
  await expect(button(p, '2단 완료')).toBeVisible()
  await expect(p.getByLabel('쪽 선택')).toHaveValue('1')
  await openLog()
  await expect(p.locator('.todayStats b').first()).toHaveText('3단')
})
test('work log accepts multiline text, filters and copies an editable preview on mobile', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 360, height: 740 })
  await p.clock.install({ time: new Date('2026-01-07T07:00:00Z') })
  await button(p, '12단 완료').click()
  await p.clock.fastForward(86400000)
  await button(p, '13단 완료').click()
  await button(p, '작업 로그').click()
  await button(p, '기록 남기기').click()
  const note = '오늘은 어깨까지!\n다음엔 소매부터'
  await p.getByLabel('작업 내용').fill(note)
  await button(p, '저장').click()
  await expect(p.locator('.logText')).toHaveText(note)
  await expect(p.locator('.logList h3')).toHaveCount(2)
  await p.getByLabel('기록 날짜').selectOption({ index: 1 })
  await expect(p.locator('.logEntry')).toHaveCount(2)
  await button(p, '내 글만').click()
  await expect(p.locator('.logEntry')).toHaveCount(1)
  await button(p, '텍스트 복사').click()
  const preview = p.getByLabel('복사할 내용')
  expect(await preview.inputValue()).toContain(note)
  expect(await preview.inputValue()).not.toContain('13단 완료')
  await preview.fill('다른 곳에 올릴 글')
  await p.evaluate(() =>
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (s: string) => {
          document.body.dataset.copied = s
        },
      },
    }),
  )
  await button(p, '복사하기').click()
  await expect(p.locator('body')).toHaveAttribute('data-copied', '다른 곳에 올릴 글')
  await button(p, '목록으로').click()
  await button(p, '기록 수정').click()
  await expect(p.getByLabel('작업 내용')).toHaveValue(note)
  await p.getByLabel('작업 내용').fill('바꾼 글')
  await button(p, '저장').click()
  await expect(p.locator('.logText')).toHaveText('바꾼 글')
  await button(p, '기록 수정').click()
  await button(p, '기록 삭제').click()
  await button(p, '삭제').click()
  await expect(p.locator('.logText')).toHaveCount(0)
  await button(p, '내 글만').click()
  await expect(p.locator('.logEntry')).toHaveCount(1)
  await button(p, '닫기').click()
  await expect(button(p, '14단 완료')).toBeVisible()
})
test('work log restores a measured text piece without changing another piece', async ({ page: p }) => {
  await button(p, '도안 추가').click()
  await button(p, '글 도안 입력').click()
  await button(p, '예시 불러오기').click()
  await button(p, '해석 결과 검토').click()
  await button(p, '확정하고 시작').click()
  await button(p, '코잡기 완료').click()
  await button(p, '1단 완료').click()
  await button(p, '코 수 실측').first().click()
  await p.getByLabel('현재 코 수').fill('79')
  await button(p, '적용').click()
  await button(p, '한 단 되돌리기').click()
  await manage(p)
  await button(p, '부위 추가').click()
  await button(p, '예시 불러오기').click()
  await button(p, '해석 결과 검토').click()
  await p.getByLabel('부위', { exact: true }).fill('왼팔')
  await button(p, '확정하고 시작').click()
  await button(p, '코잡기 완료').click()
  await button(p, '1단 완료').click()
  await button(p, '작업 로그').click()
  const measurement = p.locator('.logEntry').filter({ hasText: '코 수 실측' })
  await expect(measurement).toContainText('79코')
  await measurement.click()
  await button(p, '이 시점으로 복원').click()
  await expect(p.locator('.instruction')).toContainText('79코 → 79코')
  await expect(p.locator('.saveStatus')).toHaveText('기기에 저장됨')
  const saved = await read(p)
  expect(saved.active).toBe(0)
  expect(saved.pieces[1].completed_rows).toBe(1)
})
test('work log keeps old rows readable after deleting their section', async ({ page: p }) => {
  await button(p, '12단 완료').click()
  await manage(p)
  await button(p, '몸판 무늬 수정').click()
  await p.getByRole('button', { name: /고급 설정/ }).click()
  await button(p, '구간 삭제').click()
  await p.getByRole('button', { name: /구간과 진행 기록을 삭제/ }).click()
  await button(p, '작업 로그').click()
  const old = p.locator('.logEntry').filter({ hasText: '12단 완료' })
  await expect(old).toBeDisabled()
  await expect(old).toContainText('조회만 가능')
  await button(p, '텍스트 복사').click()
  expect(await p.getByLabel('복사할 내용').inputValue()).toContain('12단 완료 · 120코')
})
test('swapping sides preserves the reader, works for text, and stacks on narrow screens', async ({
  page: p,
}) => {
  const swap = button(p, '좌우 바꾸기')
  const panel = p.locator('.progressPane')
  const reader = p.locator('.workspace, .textDesk')
  const layout = async () => {
    const [a, b] = await Promise.all([reader.boundingBox(), panel.boundingBox()])
    if (b!.y >= a!.y + a!.height) return 'bottom'
    if (b!.x >= a!.x + a!.width) return 'right'
    if (a!.x >= b!.x + b!.width) return 'left'
    return 'overlap'
  }
  expect(await layout()).toBe('right')
  const panelWidth = (await panel.boundingBox())!.width
  for (let i = 0; i < 5; i++) await button(p, '확대').click()
  const view = p.locator('.paperScroll')
  await view.evaluate((el) => el.scrollTo(120, 550))
  await swap.click()
  expect(await layout()).toBe('left')
  expect((await panel.boundingBox())!.width).toBeCloseTo(panelWidth, 1)
  expect(await view.evaluate((el) => [el.scrollLeft, el.scrollTop])).toEqual([120, 550])
  await expect(p.locator('.zoom')).toContainText('150%')
  await expect(button(p, '12단 완료')).toBeVisible()
  await button(p, '집중 모드').click()
  await swap.click()
  expect(await layout()).toBe('right')
  await expect(button(p, '원문 보기')).toBeVisible()
  await swap.click()
  await p.reload()
  await ready(p)
  expect(await layout()).toBe('left')
  await p.setViewportSize({ width: 920, height: 780 })
  expect(await layout()).toBe('left')
  expect((await panel.boundingBox())!.width).toBe(305)
  await p.setViewportSize({ width: 390, height: 844 })
  await expect(swap).toBeHidden()
  expect(await layout()).toBe('bottom')
  await p.setViewportSize({ width: 1440, height: 900 })
  await button(p, '도안 추가').click()
  await button(p, '글 도안 입력').click()
  await button(p, '예시 불러오기').click()
  await button(p, '해석 결과 검토').click()
  await button(p, '확정하고 시작').click()
  await expect(p.locator('.textDesk')).toBeVisible()
  expect(await layout()).toBe('left')
  await swap.click()
  expect(await layout()).toBe('right')
})
test('Space needs two distinct presses and Escape cancels without leaving focus', async ({ page: p }) => {
  const prompt = p.getByRole('dialog', { name: '단 완료 확인' })
  await button(p, '집중 모드').click()
  await p.keyboard.down('Space')
  await expect(prompt).toContainText('몸판 무늬')
  await expect(prompt).toContainText('12단 완료')
  await p.keyboard.down('Space')
  await p.keyboard.down('Space')
  await p.keyboard.up('Space')
  await expect(prompt).toBeVisible()
  expect((await read(p)).regions[0].done).toBe(11)
  await p.keyboard.press('Escape')
  await expect(prompt).toHaveCount(0)
  await expect(button(p, '원문 보기')).toBeVisible()
  await expect(button(p, '12단 완료')).toBeVisible()
  await p.keyboard.press('Space')
  await p.keyboard.press('Space')
  await expect(button(p, '13단 완료')).toBeVisible()
  await expect(prompt).toHaveCount(0)
  await button(p, '13단 완료').click()
  await p.keyboard.press('Shift+Space')
  await expect(button(p, '14단 완료')).toBeVisible()
  await p.keyboard.press('Space')
  await expect(prompt).toContainText('14단 완료')
  await button(p, '취소').click()
  await p.keyboard.press('Backspace')
  await expect(button(p, '13단 완료')).toBeVisible()
})
test('a stray Space expires, cancels on blur, and never advances inside a note', async ({ page: p }) => {
  await p.clock.install()
  const prompt = p.getByRole('dialog', { name: '단 완료 확인' })
  await p.keyboard.press('Space')
  await expect(prompt).toBeVisible()
  await p.clock.fastForward(8100)
  await expect(prompt).toHaveCount(0)
  await p.keyboard.press('Space')
  await expect(prompt).toContainText('12단 완료')
  await p.evaluate(() => window.dispatchEvent(new Event('blur')))
  await expect(prompt).toHaveCount(0)
  await manage(p)
  await button(p, '메모 편집').click()
  const note = p.locator('textarea[name=note]')
  await note.focus()
  await p.keyboard.press('Space')
  await expect(note).toHaveValue(' ')
  await button(p, '닫기').click()
  await expect(button(p, '12단 완료')).toBeVisible()
})
test('screen preferences stay separate from the current pattern and reflect the quick layout switch', async ({
  page: p,
}) => {
  const settings = button(p, '설정 및 백업')
  const dialog = p.getByRole('dialog')
  await button(p, '도안 관리').click()
  await expect(dialog).toHaveAccessibleName('도안 관리')
  await expect(button(p, '백업 및 복원')).toHaveCount(0)
  await expect(button(p, '화면 글꼴')).toHaveCount(0)
  await expect(dialog.getByRole('combobox')).toHaveCount(0)
  await button(p, '닫기').click()
  await settings.click()
  await expect(dialog).toHaveAccessibleName('설정 및 백업')
  await expect(button(p, '이 도안 삭제')).toHaveCount(0)
  await expect(button(p, '오른쪽')).toHaveAttribute('aria-pressed', 'true')
  await button(p, '왼쪽').click()
  await expect(button(p, '왼쪽')).toHaveAttribute('aria-pressed', 'true')
  await button(p, '화면 글꼴').click()
  await p.keyboard.press('Escape')
  await expect(dialog).toHaveAccessibleName('설정 및 백업')
  await button(p, '닫기').click()
  await p.reload()
  await ready(p)
  await expect(button(p, '좌우 바꾸기')).toHaveAttribute('aria-pressed', 'true')
  await button(p, '좌우 바꾸기').click()
  await settings.click()
  await expect(button(p, '오른쪽')).toHaveAttribute('aria-pressed', 'true')
  await p.setViewportSize({ width: 320, height: 740 })
  await expect(button(p, '왼쪽')).toBeHidden()
  await button(p, '단갈피 사용법').click()
  await expect(dialog).toHaveAccessibleName('단갈피 사용법')
  await button(p, '닫기').click()
  await expect(button(p, '12단 완료')).toBeVisible()
})
test('settings keeps screen, file and Drive controls together on small screens', async ({ page: p }) => {
  await p.setViewportSize({ width: 320, height: 568 })
  await button(p, '도안 추가').click()
  await expect(button(p, '백업에서 가져오기')).toHaveCount(0)
  await button(p, '닫기').click()
  await button(p, '설정 및 백업').click()
  const dialog = p.getByRole('dialog', { name: '설정 및 백업' })
  await expect(button(p, '화면 설정')).toHaveAttribute('aria-pressed', 'true')
  await expect(button(p, '화면 글꼴')).toBeVisible()
  await p.route('https://accounts.google.com/**', (route) => route.abort())
  await button(p, '자동 동기화').click()
  await expect(dialog).toContainText('Google Drive')
  await expect(button(p, '화면 글꼴')).toHaveCount(0)
  await button(p, '백업 및 복원').click()
  await expect(button(p, '현재 도안 백업')).toBeVisible()
  await expect(button(p, '백업 불러오기')).toBeVisible()
  await expect(dialog).toContainText('모스 스웨터')
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  await button(p, '화면 설정').click()
  await expect(button(p, '화면 글꼴')).toBeVisible()
  await button(p, '닫기').click()
  await p.setViewportSize({ width: 1440, height: 900 })
  await button(p, '기기에 저장됨').click()
  await expect(button(p, '백업 및 복원')).toHaveAttribute('aria-pressed', 'true')
})
test('advance confirmation preference applies to clicks, survives reload, and can be disabled', async ({
  page: p,
}) => {
  const prompt = p.getByRole('dialog', { name: '단 완료 확인' })
  const preference = p.getByRole('combobox', { name: '단 완료 확인' })
  await button(p, '설정 및 백업').click()
  await expect(preference).toHaveValue('space')
  await preference.selectOption('always')
  await button(p, '닫기').click()
  await p.reload()
  await ready(p)
  await button(p, '12단 완료').click()
  await expect(prompt).toContainText('12단 완료')
  await expect(prompt).toContainText('완료 후 예상 120코')
  await button(p, '완료').click()
  await expect(button(p, '13단 완료')).toBeVisible()
  await button(p, '한 단 되돌리기').click()
  await button(p, '설정 및 백업').click()
  await preference.selectOption('off')
  await button(p, '닫기').click()
  await p.keyboard.press('Space')
  await expect(button(p, '13단 완료')).toBeVisible()
  await expect(prompt).toHaveCount(0)
})
test('font choice works offline, follows the browser across patterns and can be reset', async ({
  page: p,
  context,
}) => {
  await p.setViewportSize({ width: 320, height: 740 })
  const picker = button(p, '화면 글꼴')
  const normal = button(p, '기본 · Pretendard')
  const handwriting = button(p, '그리운 옥수니 손글씨')
  const row = button(p, '12단 완료')
  await expect(row).toHaveCSS('font-family', /^Pretendard/)
  await p.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await context.setOffline(true)
  await p.reload()
  await ready(p)
  await button(p, '설정 및 백업').click()
  await picker.click()
  await expect(normal).toHaveAttribute('aria-pressed', 'true')
  const preview = p.getByLabel('글꼴 미리보기 문구')
  const cards = p.locator('.fontGrid button')
  await preview.fill('소매 12단 48코')
  const families = new Set<string>()
  for (const tab of ['단정한', '통통한', '손글씨']) {
    await button(p, tab).click()
    await expect(cards).toHaveCount(6)
    await expect(cards.last()).toContainText('소매 12단 48코')
    const loaded = await cards.locator('span:last-child').evaluateAll(async (spans) =>
      Promise.all(
        spans.map(async (el) => {
          const name = getComputedStyle(el).fontFamily.split(',')[0]
          return (await document.fonts.load('16px ' + name, '소매 12단 48코'))[0]?.family
        }),
      ),
    )
    for (const family of loaded) {
      expect(family).toBeTruthy()
      families.add(family)
    }
    expect(await p.locator('dialog').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
  }
  expect(families.size).toBe(18)
  await handwriting.click()
  await expect(picker).toContainText('그리운 옥수니 손글씨')
  await expect(p.locator('dialog')).toHaveCSS('font-family', /Griun Oksooni/)
  expect(await p.locator('dialog').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
  await button(p, '닫기').click()
  await p.reload()
  await ready(p)
  await expect(row).toHaveCSS('font-family', /Griun Oksooni/)
  expect(
    await p.evaluate(async () => {
      const faces = await document.fonts.load('16px "Griun Oksooni"', '뜨개 12단')
      return faces[0]?.status
    }),
  ).toBe('loaded')
  await button(p, '도안 추가').click()
  await button(p, '글 도안 입력').click()
  await button(p, '예시 불러오기').click()
  await button(p, '해석 결과 검토').click()
  await button(p, '확정하고 시작').click()
  await expect(p.locator('.textDesk')).toHaveCSS('font-family', /Griun Oksooni/)
  await button(p, '설정 및 백업').click()
  await picker.click()
  await expect(handwriting).toHaveAttribute('aria-pressed', 'true')
  await button(p, '통통한').click()
  await button(p, '학교안심 몽글몽글').click()
  await expect(p.locator('.textDesk')).toHaveCSS('font-family', /Monggeul/)
  await picker.click()
  await button(p, '기본 글꼴로').click()
  await button(p, '닫기').click()
  await p.reload()
  await expect(p.locator('.textDesk')).toHaveCSS('font-family', /^Pretendard/)
})
test('original and focus keep independent zoom through toggles, reset, reload and Escape', async ({
  page: p,
}) => {
  const label = p.locator('.zoom button[title="너비에 맞추기"]')
  const view = p.locator('.paperScroll')
  for (let i = 0; i < 5; i++) await button(p, '확대').click()
  await expect(label).toHaveText('150%')
  const originalWidth = (await sheet(p).boundingBox())!.width
  await view.evaluate((el) => el.scrollTo(120, 550))
  await button(p, '집중 모드').click()
  await expect(label).toHaveText('100%')
  await button(p, '축소').click()
  await expect(label).toHaveText('90%')
  await button(p, '원문 보기').click()
  await expect(label).toHaveText('150%')
  expect((await sheet(p).boundingBox())!.width).toBeCloseTo(originalWidth, 1)
  expect(await view.evaluate((el) => [el.scrollLeft, el.scrollTop])).toEqual([120, 550])
  await button(p, '집중 모드').click()
  await expect(label).toHaveText('90%')
  await p.reload()
  await ready(p)
  await expect(label).toHaveText('90%')
  await label.click()
  await expect(label).toHaveText('100%')
  await p.keyboard.press('Escape')
  await expect(label).toHaveText('150%')
  await button(p, '집중 모드').click()
  await button(p, '확대').click()
  await button(p, '다음 쪽').click()
  await expect(label).toHaveText('150%')
  expect(await read(p)).toMatchObject({ zoom: 150, focusZoom: 110, focus: false })
})
test('bookmarks require an explicit tap, return to pan and can be moved or cleared', async ({
  page: p,
}) => {
  const pin = p.locator('.page .pin')
  const bookmark = button(p, '책갈피')
  const hand = button(p, '이동')
  const row = (await p.getByTestId('active-row').boundingBox())!
  const x = row.x + row.width / 2
  const y = row.y + row.height / 2
  await p.mouse.click(x, y)
  await expect(pin).toHaveCount(0)
  await bookmark.click()
  await p.mouse.move(x, y)
  await p.mouse.down()
  await p.mouse.move(x + 40, y)
  await p.mouse.move(x, y)
  await p.mouse.up()
  await expect(pin).toHaveCount(0)
  await expect(bookmark).toHaveAttribute('aria-pressed', 'true')
  await p.mouse.click(x, y)
  await expect(hand).toHaveAttribute('aria-pressed', 'true')
  await expect(pin).toBeVisible()
  const first = await pin.boundingBox()
  await p.mouse.click(x + 20, y + row.height)
  expect(await pin.boundingBox()).toEqual(first)
  await bookmark.click()
  await p.mouse.click(x, y + row.height)
  expect((await pin.boundingBox())!.y).toBeGreaterThan(first!.y)
  await expect(p.locator('.saveStatus')).toHaveText('기기에 저장됨')
  await p.reload()
  await ready(p)
  await expect(pin).toBeVisible()
  await bookmark.click()
  await button(p, '책갈피 지우기').click()
  await expect(pin).toHaveCount(0)
  await expect(hand).toHaveAttribute('aria-pressed', 'true')
  await expect(button(p, '책갈피 관리')).toHaveCount(0)
  await expect(button(p, '12단 완료')).toBeVisible()
})
test('clearing the only bookmark exits focus until it is explicitly selected again', async ({
  page: p,
}) => {
  await p.getByLabel('도안 파일').setInputFiles('public/icon-512.png')
  await expect(p.locator('.first')).toBeVisible()
  await ready(p)
  await p.keyboard.press('Space')
  await expect(p.getByRole('dialog')).toHaveCount(0)
  const place = async () => {
    await button(p, '책갈피').click()
    await p.locator('.page').click({ position: { x: 220, y: 260 } })
    await expect(p.locator('.pin')).toBeVisible()
  }
  await place()
  await button(p, '집중 모드').click()
  await expect(button(p, '원문 보기')).toBeVisible()
  await button(p, '책갈피').click()
  await button(p, '책갈피 지우기').click()
  await expect(button(p, '집중 모드')).toBeVisible()
  await place()
  await expect(button(p, '집중 모드')).toBeVisible()
})
test('eraser cursor follows the pointer and matches the contact area at each size', async ({ page: p }) => {
  await button(p, '형광펜').click()
  await drag(p, 0.28, 0.53, 0.5, 0.53)
  await button(p, '지우개').click()
  const ring = p.locator('.eraserCursor')
  const mark = p.locator('.marks rect')
  const weight = p.getByLabel('굵기')
  await expect(ring).toBeHidden()
  for (const [size, radius] of [
    ['보통', 10],
    ['가늘게', 5],
    ['굵게', 18],
  ] as const) {
    if (size === '굵게') await button(p, '확대').click()
    await weight.selectOption({ label: size })
    const m = (await mark.boundingBox())!
    const x = Math.round(m.x + m.width + radius)
    const y = Math.round(m.y + m.height / 2)
    await p.mouse.move(x + 2, y)
    await expect(p.locator('.page')).toHaveCSS('cursor', 'none')
    await expect(ring).toHaveCSS('pointer-events', 'none')
    expect(await ring.boundingBox()).toEqual({
      x: x + 2 - radius,
      y: y - radius,
      width: radius * 2,
      height: radius * 2,
    })
    await p.mouse.down()
    await expect(mark).toHaveCount(1)
    await p.mouse.move(x - 2, y)
    await expect(mark).toHaveCount(0)
    expect((await ring.boundingBox())!.x).toBe(x - 2 - radius)
    await p.mouse.up()
    await expect(ring).toBeVisible()
    await button(p, '필기 취소').click()
    await expect(ring).toBeHidden()
    await expect(mark).toHaveCount(1)
  }
  await button(p, '펜').click()
  await expect(ring).toHaveCount(0)
  await expect(p.locator('.page')).toHaveCSS('cursor', 'crosshair')
})
test('a wide eraser in single-row focus preserves the hidden adjacent highlight', async ({ page: p }) => {
  await button(p, '형광펜').click()
  const row = (await p.getByTestId('active-row').boundingBox())!
  const x = row.x + row.width / 2
  await p.mouse.click(x, row.y - row.height / 2)
  await p.mouse.click(x, row.y + row.height / 2)
  const marks = p.locator('.marks rect')
  await expect(marks).toHaveCount(2)
  await button(p, '집중 모드').click()
  await button(p, '1줄').click()
  await button(p, '지우개').click()
  await p.getByLabel('굵기').selectOption({ label: '굵게' })
  const frame = (await p.locator('.crop').boundingBox())!
  const above = (await marks.first().boundingBox())!
  expect(above.y + above.height).toBeCloseTo(frame.y, 1)
  await p.mouse.click(frame.x + frame.width / 2, frame.y + 3)
  await expect(marks).toHaveCount(1)
  expect((await marks.first().boundingBox())!.y).toBeCloseTo(above.y, 1)
})
test('horizontal highlighter: height, row alignment, undo, zoom and reload', async ({ page: p }) => {
  await button(p, '형광펜').click()
  const value = button(p, '형광펜 높이 초기화')
  await expect(value).toHaveText('1줄')
  const row = (await p.getByTestId('active-row').boundingBox())!
  const marks = p.locator('.marks rect')
  await drag(p, 0.21, 0.53, 0.57, 0.53)
  await expect(marks).toHaveCount(1)
  const first = (await marks.first().boundingBox())!
  expect(first.height).toBeCloseTo(row.height, 1)
  expect(first.y).toBeCloseTo(row.y, 1)
  await button(p, '형광펜 높이 늘리기').click()
  await button(p, '형광펜 높이 늘리기').click()
  await expect(value).toHaveText('1.5줄')
  await drag(p, 0.76, 0.412, 0.3, 0.44)
  await expect(marks).toHaveCount(2)
  const second = (await marks.last().boundingBox())!
  expect(second.height).toBeCloseTo(first.height * 1.5, 1)
  await value.click()
  await expect(value).toHaveText('1줄')
  await button(p, '지우개').click()
  await p.mouse.click(second.x + 10, second.y + second.height / 2)
  await expect(marks).toHaveCount(1)
  await button(p, '필기 취소').click()
  await expect(marks).toHaveCount(2)
  await expect(button(p, '12단 완료')).toBeVisible()
  await button(p, '확대').click()
  await p.reload()
  await ready(p)
  await expect(marks).toHaveCount(2)
  expect((await marks.first().boundingBox())!.height).toBeCloseTo(first.height * 1.1, 1)
  expect((await marks.last().boundingBox())!.height).toBeCloseTo(second.height * 1.1, 1)
})
test('phone: a single tap on a stitch and a touch swipe in focus mode', async ({ browser }) => {
  const touch = await browser.newContext({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
  })
  const p = await touch.newPage()
  await p.goto('http://127.0.0.1:4173/')
  await ready(p)
  await button(p, '집중 모드').tap()
  await button(p, '형광펜').tap()
  const row = (await p.getByTestId('active-row').boundingBox())!
  const marks = p.locator('.marks rect')
  const y = row.y + row.height / 2
  await p.touchscreen.tap(row.x + 25, y)
  await expect(marks).toHaveCount(1)
  expect((await marks.first().boundingBox())!.height).toBeCloseTo(row.height, 1)
  await button(p, '형광펜 높이 줄이기').tap()
  await expect(button(p, '형광펜 높이 초기화')).toHaveText('0.75줄')
  const cdp = await touch.newCDPSession(p)
  // Give the swipe realistic timestamps. A zero-duration swipe can cause
  // Chromium to consume the next tap to stop a synthetic fling.
  let timestamp = Date.now() / 1000 - 0.4
  for (const [type, x] of [
    ['touchStart', 70],
    ['touchMove', 160],
    ['touchMove', 240],
    ['touchEnd', 0],
  ] as const) {
    await cdp.send('Input.dispatchTouchEvent', {
      type,
      timestamp,
      touchPoints: x ? [{ x: row.x + x, y }] : [],
    })
    timestamp += 0.1
  }
  await expect.poll(async () => (await read(p)).ink[0]?.length).toBe(2)
  await expect(marks).toHaveCount(2)
  const swipe = (await marks.last().boundingBox())!
  expect(swipe.height).toBeCloseTo(row.height * 0.75, 1)
  expect(swipe.width).toBeGreaterThan(160)
  await button(p, '지우개').tap()
  await expect(button(p, '지우개')).toHaveAttribute('aria-pressed', 'true')
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: swipe.x + swipe.width / 2, y: swipe.y + swipe.height / 2 }],
  })
  await expect(p.locator('.eraserCursor')).toBeVisible()
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(p.locator('.eraserCursor')).toBeHidden()
  await cdp.detach()
  await expect(marks).toHaveCount(1)
  await expect(button(p, '12단 완료')).toBeVisible()
  await touch.close()
})
test('progress, focus, ink, reference, memo and persistence', async ({ page: p }) => {
  await button(p, '12단 완료').click()
  await expect(button(p, '13단 완료')).toBeVisible()
  await p.keyboard.press('Backspace')
  await button(p, '집중 모드').click()
  await button(p, '5줄').click()
  const active = (await p.getByTestId('active-row').boundingBox())!
  const frame = (await p.locator('.crop').boundingBox())!
  expect(Math.abs(frame.height / active.height - 5)).toBeLessThan(0.1)
  await button(p, '펜').click()
  await p.mouse.move(active.x + 80, active.y + 4)
  await p.mouse.down()
  await p.mouse.move(active.x + 100, active.y + 12, { steps: 10 })
  await p.mouse.up()
  await button(p, '체크').click()
  await p.mouse.click(active.x + 140, active.y + 3)
  await expect.poll(async () => (await read(p)).ink[0]?.length).toBe(2)
  await button(p, '지우개').click()
  await p.mouse.click(active.x + 140, active.y + 3)
  expect((await read(p)).ink[0].length).toBe(1)
  await p.keyboard.press('Control+z')
  await button(p, '원문 보기').click()
  await manage(p)
  await button(p, '참고 고정').click()
  await drag(p, 0.14, 0.18, 0.7, 0.3)
  await expect(p.locator('.reference canvas')).toBeVisible()
  await manage(p)
  await button(p, '메모 편집').click()
  await p.locator('textarea[name=note]').fill('여기서 색상 변경')
  await button(p, '저장').click()
  await expect(p.locator('.alerts')).toContainText('여기서 색상 변경')
  await p.reload()
  await ready(p)
  const b = await read(p)
  expect(b.regions[0].notes['11']).toBe('여기서 색상 변경')
  expect(b.ink[0].length).toBe(2)
  expect(b.reference.page).toBe(0)
})
test('local book on mobile, add text project and piece', async ({ page: p }) => {
  await p.setViewportSize({ width: 390, height: 844 })
  await button(p, '도안 추가').click()
  await button(p, '글 도안 입력').click()
  await button(p, '예시 불러오기').click()
  await button(p, '해석 결과 검토').click()
  await button(p, '확정하고 시작').click()
  await expect(button(p, '코잡기 완료')).toBeVisible()
  await p.keyboard.press('Space')
  await expect(p.getByRole('dialog', { name: '단 완료 확인' })).toContainText('코잡기 완료')
  await expect(p.locator('.advanceStitches')).toHaveText('완료 후 예상 80코')
  await p.keyboard.press('Space')
  await button(p, '1단 완료').click()
  await addCounter(p, '무늬 반복', 2, '회')
  await manage(p)
  await button(p, '부위 추가').click()
  await button(p, '예시 불러오기').click()
  await button(p, '해석 결과 검토').click()
  await p.getByLabel('부위', { exact: true }).fill('소매')
  await button(p, '확정하고 시작').click()
  await expect.poll(async () => (await read(p)).pieces.length).toBe(2)
  await expect(button(p, '무늬 반복 값 수정')).toHaveText('2회')
  await button(p, '내 도안').click()
  await p.locator('.libraryItem').filter({ hasText: '모스 스웨터' }).click()
  await ready(p)
  expect(await p.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390)
})
test('offline restart and backup round trip', async ({ page: p, context }, info) => {
  await addCounter(p, '목둘레', 22, '코')
  await button(p, '작업 로그').click()
  await button(p, '시작').click()
  await button(p, '닫기').click()
  await button(p, '12단 완료').click()
  await p.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await context.setOffline(true)
  await p.reload()
  await ready(p)
  await expect(button(p, '13단 완료')).toBeVisible()
  await button(p, '설정 및 백업').click()
  await button(p, '백업 및 복원').click()
  const pending = p.waitForEvent('download')
  await button(p, '현재 도안 백업').click()
  const file = info.outputPath('a.knit.zip')
  await (await pending).saveAs(file)
  await p.getByLabel('백업 파일').setInputFiles(file)
  await expect(p.locator('dialog')).toHaveCount(0)
  expect((await read(p)).id).not.toBe('sample')
  await expect(button(p, '목둘레 값 수정')).toHaveText('22코')
  await expect(button(p, '13단 완료')).toBeVisible()
  await button(p, '작업 로그').click()
  await expect(button(p, '재개')).toBeVisible()
  expect((await read(p)).workTime.elapsed).toBeGreaterThan(0)
  await expect(p.locator('.logEntry').first()).toContainText('12단 완료')
  await p.locator('.logEntry').filter({ hasText: '변경 전' }).click()
  await button(p, '이 시점으로 복원').click()
  await expect(button(p, '12단 완료')).toBeVisible()
})
test('desktop photo migration preserves row and ink, rejects wrong original', async ({ page: p }) => {
  const original = process.env.BOOK
  test.skip(!original || !existsSync(original), 'optional local photo')
  const hash = createHash('sha256').update(readFileSync(original!)).digest('hex')
  const saved = {
    version: 1,
    projects: [],
    pdfs: [
      {
        path: 'D:/book.png',
        hash,
        page: 0,
        pages: 1,
        index: 0,
        window: 2,
        zoom: 100,
        stitch: true,
        focus: false,
        reference: {},
        pin: { page: 0, x: 0.4, rect: [0, 0.2, 1, 0.03] },
        marks: [{ page: 0, rect: [0.1, 0.1, 0.4, 0.1], color: 0 }],
        ink: { 0: [{ tool: 1, weight: 0, color: 2, points: [3000, 2400] }] },
        regions: [
          {
            title: '몸판',
            page: 0,
            first: 1,
            mode: 5,
            face: 1,
            initial: 40,
            counters: [],
            cursor: 0,
            rows: 24,
            done: 8,
            times: 1,
            notes: {},
            bands: [],
            rect: [0.4, 0.6, 0.25, 0.18],
          },
        ],
      },
    ],
  }
  await p.getByLabel('백업 파일').setInputFiles({
    name: 'projects.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(saved)),
  })
  const select = p.locator('dialog input[type=file]')
  await select.setInputFiles('public/icon-192.png')
  await expect(p.getByRole('status')).toContainText('같은 원본')
  await select.setInputFiles(original!)
  await expect(button(p, '9단 완료')).toBeVisible()
  await ready(p)
  const b = await read(p)
  expect(b.ink[0]).toHaveLength(2)
  expect(b.pin.x).toBe(0.4)
  expect(b.ink[0][1].pts[0]).toEqual([0.3, 0.24])
})
test('touch layout: row button stays under thumb and toggles panel', async ({ browser }) => {
  const touch = await browser.newContext({
    hasTouch: true,
    isMobile: true,
    viewport: { width: 390, height: 844 },
  })
  const p = await touch.newPage()
  await p.goto('http://127.0.0.1:4173/')
  await ready(p)
  const first = (await button(p, '12단 완료').boundingBox())!
  await button(p, '12단 완료').tap()
  const second = (await button(p, '13단 완료').boundingBox())!
  expect(Math.abs(first.y - second.y)).toBeLessThan(2)
  await button(p, '작업 관리').tap()
  await expect(p.getByText('구간 목록')).toBeVisible()
  await button(p, '닫기').tap()
  const row = (await p.getByTestId('active-row').boundingBox())!
  await p.touchscreen.tap(row.x + 50, row.y + 4)
  await expect(p.locator('.pin')).toHaveCount(0)
  await button(p, '책갈피').tap()
  await p.touchscreen.tap(row.x + 50, row.y + 4)
  await expect(p.locator('.pin')).toBeVisible()
  await expect(button(p, '이동')).toHaveAttribute('aria-pressed', 'true')
  await button(p, '책갈피 관리').tap()
  await button(p, '책갈피 지우기').tap()
  await expect(p.locator('.pin')).toHaveCount(0)
  await button(p, '코 마커').tap()
  await p.touchscreen.tap(row.x + 50, row.y + 4)
  await expect(p.locator('.column')).toBeVisible()
  for (const width of [390, 320]) {
    await p.setViewportSize({ width, height: 844 })
    await expect.poll(() => p.locator('.toolbox').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
  }
  await touch.close()
})
test('stitch finder compares candidate rows, preserves history across a boundary and can undo', async ({
  page: p,
}) => {
  await manage(p, '단별 작업')
  await button(p, '단별 작업 설정').click()
  await button(p, '단별 작업 추가').click()
  await p.getByLabel('작업 이름').last().fill('소매 늘림')
  await p.getByLabel('첫 작업 단').last().fill('1')
  await p.getByLabel('간격 (단)').last().fill('3')
  await p.getByLabel('코 증감').last().fill('2')
  await button(p, '저장').click()
  await manage(p)
  await expect(p.locator('.resumeBox')).toContainText('1단 뒤 · 소매 늘림')
  await button(p, '닫기').click()
  await button(p, '현재 단 설정').click()
  await p.locator('input[name=value]').fill('22')
  await button(p, '적용').click()
  for (let i = 22; i <= 24; i++) await button(p, i + '단 완료').click()
  await manage(p)
  await button(p, '코 수로 단 찾기').click()
  await p.getByLabel('찾을 구간').selectOption('0')
  const count = p.getByLabel('한 단을 마친 뒤 바늘에 몇 코가 있나요?')
  await count.fill('135')
  await button(p, '찾기').click()
  await expect(p.locator('dialog')).toContainText('맞는 단이 없어요')
  await count.fill('136')
  await button(p, '찾기').click()
  await expect(p.locator('.findChoices button')).toHaveCount(3)
  await p.locator('.findChoices button').first().click()
  await expect(p.locator('.chosen')).toContainText('다음 23단')
  await expect(p.locator('.findStrip canvas')).toBeVisible()
  await expect(button(p, '1단 완료')).toBeVisible()
  await button(p, '이 기록으로 복원').click()
  await expect(p.locator('dialog')).toContainText('23단 뜰 차례')
  await button(p, '변경 취소').click()
  await expect(button(p, '1단 완료')).toBeVisible()
  await button(p, '작업 로그').click()
  await expect(p.locator('.todayStats b').first()).toHaveText('3단')
})
test('phone can correct an unrecorded row and recover from a finished section', async ({ page: p }) => {
  await p.setViewportSize({ width: 360, height: 800 })
  await p.getByLabel('도안 파일').setInputFiles('public/icon-512.png')
  await expect(p.locator('.first')).toBeVisible()
  await ready(p)
  await button(p, '구간 지정').first().click()
  await drag(p, 0.2, 0.32, 0.8, 0.55)
  await p.getByLabel('줄 수', { exact: true }).fill('2')
  await p.getByLabel('반복 횟수', { exact: true }).fill('9')
  await p.getByLabel('코 수가 달라져요').check()
  await p.getByLabel('시작 코 수').fill('34')
  await p.getByLabel('한 번에 바뀌는 코 수').fill('2')
  await button(p, '뜨기 시작').click()
  await button(p, '현재 단 설정').click()
  await button(p, '코 수로 단 찾기').click()
  await p.locator('#needleCount').fill('70')
  await button(p, '찾기').click()
  await button(p, '이 위치로 변경').click()
  await button(p, '도안 보기').click()
  await expect(button(p, '완료됨')).toBeVisible()
  await manage(p)
  await button(p, '코 수로 단 찾기').click()
  await p.locator('#needleCount').fill('66')
  await button(p, '찾기').click()
  await expect(p.locator('.chosen')).toContainText('16단까지 완료')
  await expect(p.locator('.chosen')).toContainText('9/9회차')
  await p.locator('#needleCount').fill('65')
  await expect(button(p, '이 위치로 변경')).toHaveCount(0)
  await p.locator('#needleCount').fill('66')
  await button(p, '찾기').click()
  await button(p, '이 위치로 변경').click()
  await button(p, '도안 보기').click()
  await p.reload()
  await ready(p)
  await expect(button(p, '17단 완료')).toBeVisible()
  await expect(p.locator('.resumeBox')).toHaveCount(0)
  await manage(p)
  await expect(p.locator('.resumeBox')).toContainText('16단까지 완료 · 예상 66코')
  await expect(p.locator('.resumeBox')).toContainText('마지막 반복이에요 · 완성 예상 70코')
  await button(p, '닫기').click()
  await button(p, '작업 로그').click()
  await expect(p.locator('.todayStats b').first()).toHaveText('0단')
})
test('edit repeated actions and step across section boundary', async ({ page: p }) => {
  await manage(p, '단별 작업')
  await button(p, '단별 작업 설정').click()
  await button(p, '단별 작업 추가').click()
  await p.getByLabel('작업 이름').last().fill('양쪽에서 줄임')
  await p.getByLabel('첫 작업 단').last().fill('12')
  await p.getByLabel('간격 (단)').last().fill('6')
  await p.getByLabel('코 증감').last().fill('-2')
  await button(p, '저장').click()
  await expect(p.locator('.sideLabel')).toContainText('120코 → 118코')
  await p.keyboard.press('Space')
  await expect(p.locator('.advanceStitches')).toHaveText('완료 후 예상 118코')
  await p.keyboard.press('Escape')
  await expect(button(p, '12단 완료')).toBeVisible()
  await button(p, '현재 단 설정').click()
  await p.locator('input[name=value]').fill('24')
  await button(p, '적용').click()
  await button(p, '24단 완료').click()
  await expect(button(p, '1단 완료')).toBeVisible()
  await expect(p.getByLabel('쪽 선택')).toHaveValue('1')
  await button(p, '한 단 되돌리기').click()
  await expect(button(p, '24단 완료')).toBeVisible()
  await expect(p.getByLabel('쪽 선택')).toHaveValue('0')
})
for (const [name, pages] of [
  ['LULU', 11],
  ['HOODIE', 19],
  ['BOOK', 1],
  ['JPG', 1],
] as const) {
  const file = process.env[name]
  test('real import ' + name, async ({ page: p, context }) => {
    test.skip(!file || !existsSync(file), 'optional local files')
    const external: string[] = []
    p.on('request', (r) => {
      if (/^https?:/.test(r.url()) && !r.url().startsWith('http://127.0.0.1:4173/')) external.push(r.url())
    })
    await p.getByLabel('도안 파일').setInputFiles(file!)
    await expect(p.locator('.first')).toBeVisible({ timeout: 18000 })
    await ready(p)
    expect((await read(p)).pages).toBe(pages)
    if (pages > 1) {
      await p.getByLabel('쪽 선택').selectOption('2')
      await expect.poll(async () => (await read(p)).page).toBe(2)
      await ready(p)
    }
    const realBook = file === process.env.BOOK
    if (realBook) {
      await p.locator('.paperScroll').evaluate((node) => (node.scrollTop = 460))
      await button(p, '형광펜').click()
      await drag(p, 0.45, 2692 / 3740, 0.58, 2692 / 3740)
      const mark = (await p.locator('.marks rect').boundingBox())!
      const image = (await sheet(p).boundingBox())!
      expect(Math.abs((mark.height / image.height) * 3740 - 27.5)).toBeLessThan(2)
      await button(p, '필기 취소').click()
    }
    await button(p, '구간 지정').first().click()
    if (realBook) await drag(p, 1144 / 2772, 2266 / 3740, 1848 / 2772, 2926 / 3740)
    else await drag(p, 0.15, 0.13, 0.86, 0.32)
    if (realBook) await button(p, '차트 ↑').click()
    else await button(p, '반복 횟수 늘리기').click()
    await p.getByLabel(realBook ? '단수' : '줄 수', { exact: true }).fill(realBook ? '24' : '5')
    await expect(p.locator('.preview i')).toHaveCount(realBook ? 24 : 5)
    await button(p, '뜨기 시작').click()
    await button(p, '집중 모드').click()
    for (let i = 0; i < 8; i++) {
      await p.keyboard.press('Space')
      await p.keyboard.press('Space')
    }
    await expect(button(p, '9단 완료')).toBeVisible()
    if (realBook) {
      await expect(p.locator('.saveStatus')).toHaveText('기기에 저장됨')
      await p.locator('.focusBtn').evaluate((el: HTMLElement) => el.blur())
      await p.locator('.bar span').evaluate(async (el) => {
        await Promise.all(el.getAnimations().map((a) => a.finished))
      })
      await p.screenshot({ path: 'test-results/web-photo.png' })
    }
    await p.evaluate(async () => {
      await navigator.serviceWorker.ready
    })
    await context.setOffline(true)
    await p.reload()
    await ready(p)
    await expect(button(p, '9단 완료')).toBeVisible()
    expect(external).toEqual([])
  })
}
test('editing next to the pattern survives text drags, page changes, layout swaps and redraw', async ({
  page: p,
}) => {
  await button(p, '차트').click()
  const editor = p.getByRole('complementary', { name: '구간 수정' })
  const title = editor.getByLabel('구간 이름')
  await expect(editor).toBeVisible()
  await expect(p.locator('dialog')).toHaveCount(0)
  const dock = await editor.boundingBox()
  const desk = await p.locator('.workspace').boundingBox()
  expect(dock!.x + dock!.width).toBeLessThanOrEqual(desk!.x)
  const field = (await title.boundingBox())!
  await p.mouse.move(field.x + 7, field.y + 18)
  await p.mouse.down()
  await p.mouse.move(desk!.x + 80, field.y + 18, { steps: 12 })
  await p.mouse.up()
  await expect(title).toBeVisible()
  await title.fill('어깨 늘림')
  await title.press('End')
  await p.keyboard.type(' 1')
  await p.keyboard.press('Backspace')
  await p.keyboard.type('2')
  await p.getByLabel('반복 횟수', { exact: true }).fill('3')
  await button(p, '다음 쪽').click()
  await ready(p)
  await button(p, '확대').click()
  await button(p, '좌우 바꾸기').click()
  await expect(p.locator('.zoom')).toContainText('110%')
  await expect(title).toHaveValue('어깨 늘림 2')
  await button(p, '편집 구간으로 이동').click()
  await expect(p.getByLabel('쪽 선택')).toHaveValue('0')
  await expect(p.locator('.editingBand')).toBeVisible()
  await button(p, '범위 다시 지정').click()
  await drag(p, 0.16, 0.37, 0.84, 0.54)
  await expect(title).toHaveValue('어깨 늘림 2')
  await expect(p.getByLabel('반복 횟수', { exact: true })).toHaveValue('3')
  await button(p, '저장').click()
  await expect(button(p, '12단 완료')).toBeVisible()
  await expect(p.locator('main')).not.toHaveClass(/panelLeft/)
  await expect(p.locator('.zoom')).toContainText('100%')
  await p.reload()
  await ready(p)
  await expect(button(p, '어깨 늘림 2')).toBeVisible()
  const [r] = (await read(p)).regions
  expect(r.times).toBe(3)
  expect(r.rect[0]).toBeCloseTo(0.16, 2)
})
test('phone editor stays under the reader and folds without losing the draft', async ({ page: p }) => {
  await p.setViewportSize({ width: 360, height: 780 })
  await button(p, '집중 모드').click()
  await button(p, '차트').click()
  const editor = p.locator('.regionEditor')
  const desk = p.locator('.workspace')
  const base = (await desk.boundingBox())!
  expect((await editor.boundingBox())!.y).toBeGreaterThanOrEqual(base.y + base.height - 1)
  await p.getByLabel('구간 이름').fill('취소 전')
  await button(p, '접기').click()
  expect((await desk.boundingBox())!.height).toBeGreaterThan(base.height)
  await button(p, '다음 쪽').click()
  await button(p, '편집 펼치기').click()
  await expect(p.getByLabel('구간 이름')).toHaveValue('취소 전')
  await button(p, '취소').click()
  await expect(p.getByLabel('쪽 선택')).toHaveValue('0')
  await expect(button(p, '원문 보기')).toBeVisible()
  await expect(button(p, '몸판 무늬')).toBeVisible()
})
test('a drag ending on the backdrop keeps other dialogs open', async ({ page: p }) => {
  await button(p, '현재 단 설정').click()
  const input = p.locator('dialog input')
  const field = (await input.boundingBox())!
  await p.mouse.move(field.x + 12, field.y + 20)
  await p.mouse.down()
  await p.mouse.move(5, 5, { steps: 10 })
  await p.mouse.up()
  await expect(input).toBeVisible()
  await p.mouse.click(5, 5)
  await expect(input).toHaveCount(0)
})
test('length goal is visible without advanced settings and keeps progress until manual finish', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 390, height: 844 })
  await button(p, '차트').click()
  const dialog = p.getByRole('complementary', { name: '구간 수정' })
  await button(p, '길이 도달').click()
  await expect(dialog.getByLabel('진행 방식')).toHaveCount(0)
  await expect(dialog.getByLabel('반복 횟수', { exact: true })).toHaveCount(0)
  const goal = dialog.getByLabel('목표 길이 (cm)')
  await goal.fill('0')
  await expect(button(p, '저장')).toBeDisabled()
  await goal.fill('18.5')
  await dialog.getByLabel('첫 단의 면').selectOption('1')
  await button(p, '구간 반복').click()
  await expect(dialog.getByLabel('단수', { exact: true })).toHaveValue('24')
  await button(p, '길이 도달').click()
  await expect(goal).toHaveValue('18.5')
  await button(p, '저장').click()
  await expect(button(p, '목표 18.5cm')).toBeVisible()
  await expect(p.locator('.sideLabel')).toContainText('안면')
  await button(p, '12단 완료').click()
  await expect(p.locator('.sideLabel')).toContainText('겉면')
  await expect(p.locator('.saveStatus')).toHaveText('기기에 저장됨')
  await p.reload()
  await ready(p)
  await expect(button(p, '목표 18.5cm')).toBeVisible()
  await button(p, '13단 완료').click()
  await expect(button(p, '14단 완료')).toBeVisible()
  await button(p, '구간 종료').click()
  await expect(button(p, '1단 완료')).toBeVisible()
  await expect(p.locator('.rowSummary span')).toHaveText(['전체 14단 / 85단', '누적 13단 완료'])
  await p.locator('.doneToggle').click()
  await expect(p.locator('.doneList')).toContainText('1쪽 · 13단')
  await button(p, '한 단 되돌리기').click()
  await expect(button(p, '14단 완료')).toBeVisible()
  await expect(p.locator('.rowSummary span')).toHaveText(['전체 14단', '누적 13단 완료'])
  await expect(p.locator('.doneToggle')).toHaveCount(0)
})
test('new goals keep draft repeat settings and allow an empty length or a fixed number of rows', async ({
  page: p,
}) => {
  await p.getByLabel('도안 파일').setInputFiles('public/icon-512.png')
  await expect(p.locator('.first')).toBeVisible()
  await ready(p)
  await button(p, '구간 지정').click()
  await drag(p, 0.2, 0.32, 0.8, 0.55)
  await p.getByLabel('줄 수', { exact: true }).fill('2')
  await p.getByLabel('반복 횟수', { exact: true }).fill('9')
  await button(p, '길이 도달').click()
  await expect(button(p, '뜨기 시작')).toBeEnabled()
  await button(p, '구간 반복').click()
  await expect(p.locator('.repeatTotal')).toContainText('총 18단')
  await button(p, '단수 지정').click()
  await p.getByLabel('단수', { exact: true }).fill('2')
  await button(p, '뜨기 시작').click()
  await button(p, '1단 완료').click()
  await button(p, '2단 완료').click()
  await expect(button(p, '완료됨')).toBeVisible()
})
test('armhole shaping: every fourth row starting on row one, edit and undo', async ({ page: p }) => {
  await p.setViewportSize({ width: 390, height: 844 })
  await p.getByLabel('도안 파일').setInputFiles('public/icon-512.png')
  await expect(p.locator('.first')).toBeVisible()
  await ready(p)
  await button(p, '구간 지정').click()
  await drag(p, 0.2, 0.32, 0.8, 0.55)
  await p.getByLabel('줄 수', { exact: true }).fill('4')
  await p.getByLabel('반복 횟수', { exact: true }).fill('4')
  await p.getByLabel('코 수가 달라져요').check()
  await expect(p.getByLabel('첫 작업 단')).toHaveValue('1')
  await p.getByLabel('간격 (단)').fill('4')
  await p.getByLabel('한 번에 바뀌는 코 수').fill('2')
  const preview = p.locator('.shapingPreview')
  await expect(preview).toContainText('1단 · 5단 · 9단 · 13단')
  await expect(preview).toContainText('총 4회 · 8코 늘림')
  await p.getByLabel('시작 코 수').fill('34')
  await expect(p.locator('.stitchResult')).toContainText('완성 42코')
  await p.getByLabel('간격 (단)').fill('0')
  await expect(button(p, '뜨기 시작')).toBeDisabled()
  await p.getByLabel('간격 (단)').fill('4')
  await button(p, '뜨기 시작').click()
  for (let row = 1; row <= 4; row++) {
    if (row === 1) await expect(p.locator('.mobileStitches')).toContainText('34코 → 36코')
    else await expect(p.locator('.estimateOnly')).toContainText('36코')
    await button(p, row + '단 완료').click()
  }
  await expect(p.locator('.mobileStitches')).toContainText('36코 → 38코')
  await button(p, '한 단 되돌리기').click()
  await expect(p.locator('.estimateOnly')).toContainText('36코')
  await p.reload()
  await ready(p)
  await button(p, '반복 1 / 4회').click()
  await expect(p.getByLabel('간격 (단)')).toHaveValue('4')
  await p.getByLabel('첫 작업 단').fill('4')
  await p.getByRole('combobox', { name: '증감' }).selectOption('-1')
  await expect(preview).toContainText('4단 · 8단 · 12단 · 16단')
  await expect(p.locator('.stitchResult')).toContainText('완성 26코')
  await p.getByRole('button', { name: /고급 설정/ }).click()
  await expect(p.getByLabel('코 증감')).toHaveValue('-2')
  await p.getByRole('button', { name: /고급 설정/ }).click()
  await button(p, '저장').click()
  await expect(p.locator('.mobileStitches')).toContainText('34코 → 32코')
})
test('simple shaping can coexist with a reminder without deleting it', async ({ page: p }) => {
  await button(p, '차트').click()
  await p.getByLabel('코 수가 달라져요').check()
  await p.getByLabel('간격 (단)').fill('4')
  await p.getByLabel('한 번에 바뀌는 코 수').fill('2')
  await button(p, '저장').click()
  await expect(p.locator('.alerts')).toContainText('무늬 반복')
  await button(p, '차트').click()
  await p.getByLabel('코 수가 달라져요').uncheck()
  await button(p, '저장').click()
  await expect(p.locator('.alerts')).toContainText('무늬 반복')
  const [r] = (await read(p)).regions
  expect(r.counters).toHaveLength(1)
  expect(r.counters[0].delta).toBe(0)
})
test('phone: editing an existing two-row task keeps a single increase on every repeated row', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 390, height: 844 })
  await p.getByLabel('도안 파일').setInputFiles('public/icon-512.png')
  await expect(p.locator('.first')).toBeVisible()
  await ready(p)
  await button(p, '구간 지정').first().click()
  await drag(p, 0.2, 0.32, 0.8, 0.55)
  await p.getByLabel('구간 이름').fill('어깨 코늘림')
  await p.getByLabel('줄 수', { exact: true }).fill('2')
  await p.getByRole('button', { name: /고급 설정/ }).click()
  await p.getByRole('combobox', { name: '첫 단의 면' }).selectOption('1')
  await button(p, '단별 작업 추가').click()
  await p.getByLabel('작업 이름').fill('어깨 코늘림')
  await p.getByLabel('작업 횟수').fill('2')
  await p.getByLabel('코 증감').fill('2')
  await button(p, '뜨기 시작').click()
  await button(p, '한 줄씩').click()
  await expect(p.getByLabel('코 수가 달라져요')).toBeChecked()
  for (let i = 0; i < 8; i++) await button(p, '반복 횟수 늘리기').click()
  await p.getByLabel('시작 코 수', { exact: true }).fill('34')
  await expect(p.locator('.stitchResult')).toContainText('완성 70코')
  await button(p, '저장').click()
  await expect(button(p, '반복 1 / 9회')).toBeVisible()
  await button(p, '1단 완료').click()
  await button(p, '2단 완료').click()
  await expect(button(p, '반복 2 / 9회')).toBeVisible()
  await expect(p.locator('.mobileStitches')).toContainText('38코 → 40코')
  const [region] = (await read(p)).regions
  expect(region.face).toBe(1)
  expect(region.counters).toEqual([{ start: 1, interval: 1, times: 0, delta: 2, label: '어깨 코늘림' }])
})
test('quick repeats on the actual two shoulder instructions, restore the 9th pair', async ({ page: p }) => {
  const file = process.env.LULU
  test.skip(!file || !existsSync(file), 'optional local PDF')
  await p.getByLabel('도안 파일').setInputFiles(file!)
  await expect(p.locator('.first')).toBeVisible()
  await p.getByLabel('쪽 선택').selectOption('2')
  await ready(p)
  await button(p, '구간 지정').first().click()
  await drag(p, 0.06, 0.095, 0.84, 0.142)
  const editor = p.getByRole('complementary', { name: '새 구간' })
  const dialog = p.locator('dialog')
  await expect(p.getByLabel('줄 수', { exact: true })).toHaveValue('2')
  await expect(p.getByLabel('진행 방식')).toHaveCount(0)
  await p.getByLabel('구간 이름').fill('어깨 코늘림')
  await p.getByLabel('반복 횟수', { exact: true }).fill('9')
  await expect(editor).toContainText('총 18단')
  await expect(button(p, '뜨기 시작')).toBeEnabled()
  await p.getByLabel('코 수가 달라져요').check()
  await p.getByLabel('시작 코 수').fill('34')
  await p.getByLabel('한 번에 바뀌는 코 수').fill('2')
  await expect(editor).toContainText('완성 70코')
  await p.getByRole('combobox', { name: '증감' }).selectOption('-1')
  await expect(button(p, '뜨기 시작')).toBeDisabled()
  await p.getByRole('combobox', { name: '증감' }).selectOption('1')
  await button(p, '뜨기 시작').click()
  await expect(p.locator('.sideLabel')).toContainText('34코 → 36코')
  const [region] = (await read(p)).regions
  const [top, bottom] = region.bands[0]
  const paper = (await sheet(p).boundingBox())!
  const guide = (await p.getByTestId('active-row').boundingBox())!
  expect(guide.y).toBeLessThan(paper.y + top * paper.height - 2)
  expect(guide.y + guide.height).toBeGreaterThan(paper.y + bottom * paper.height + 2)
  expect(guide.y + guide.height).toBeLessThan(paper.y + region.bands[1][0] * paper.height)
  await button(p, '확대').click()
  await button(p, '확대').click()
  await button(p, '집중 모드').click()
  await button(p, '1줄').click()
  const strip = (await p.locator('.crop').boundingBox())!
  const active = (await p.getByTestId('active-row').boundingBox())!
  expect(strip.height).toBeCloseTo(active.height, 1)
  await button(p, '확대').click()
  await button(p, '원문 보기').click()
  await expect(button(p, '120%')).toBeVisible()
  expect((await sheet(p).boundingBox())!.width).toBeCloseTo(paper.width * 1.2, 1)
  for (let i = 1; i <= 17; i++) await button(p, i + '단 완료').click()
  await p.reload()
  await ready(p)
  await expect(p.locator('.sideLabel')).toContainText('68코 → 70코')
  await expect(button(p, '반복 9 / 9회')).toBeVisible()
  await p.keyboard.press('Space')
  await expect(dialog).toContainText('18단 완료')
  await expect(dialog).toContainText('완료 후 예상 70코')
  await p.keyboard.press('Space')
  await expect(button(p, '완료됨')).toBeVisible()
  await manage(p)
  await button(p, '코 수로 단 찾기').click()
  await p.locator('#needleCount').fill('66')
  await button(p, '찾기').click()
  await expect(p.locator('.chosen')).toContainText('다음 17단')
  await button(p, '원문 확대').click()
  await expect(button(p, '원문 확대')).toHaveAttribute('aria-pressed', 'true')
  await button(p, '이 기록으로 복원').click()
  await button(p, '도안 보기').click()
  await expect(p.locator('.sideLabel')).toContainText('66코 → 68코')
  await expect(button(p, '반복 9 / 9회')).toBeVisible()
  await button(p, '17단 완료').click()
  await button(p, '18단 완료').click()
  await button(p, '한 단 되돌리기').click()
  await expect(button(p, '18단 완료')).toBeVisible()
})
