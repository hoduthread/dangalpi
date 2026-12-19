import { readFileSync } from 'node:fs'
import { test, expect } from '@playwright/test'
import { openWorkspace } from './openWorkspace'
test.use({ serviceWorkers: 'block' })

test('recap copies the latest PNG and keeps image download available if clipboard access fails', async ({
  page: p,
}) => {
  await openWorkspace(p, '/')
  const btn = (name: string) => p.getByRole('button', { name, exact: true })
  // Intercept the OS write, but use the browser's real ClipboardItem and PNG encoder.
  await p.evaluate(() => {
    Object.defineProperty(navigator, 'canShare', { value: () => true })
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        async write(items: ClipboardItem[]) {
          if (items.length !== 1 || items[0].types.join() !== 'image/png') throw Error('Expected one PNG')
          const png = await items[0].getType('image/png')
          const reader = new FileReader()
          const loaded = new Promise<void>((resolve, reject) => {
            reader.onload = () => resolve()
            reader.onerror = () => reject(reader.error)
          })
          reader.readAsDataURL(png)
          await loaded
          const canvas = document.querySelector<HTMLCanvasElement>('.recap canvas')!
          if (reader.result !== canvas.toDataURL()) throw Error('Stale preview')
        },
      },
    })
  })
  await btn('작업 로그').click()
  await btn('뜨개 결산').click()
  await expect(btn('공유하기')).toHaveCount(0)
  await btn('복사하기').click()
  await expect(btn('복사 완료')).toBeVisible()
  await p.getByLabel('카드 제목').fill('겨울 뜨개 기록')
  await expect(btn('복사하기')).toBeEnabled()
  await btn('복사하기').click()
  await expect(btn('복사 완료')).toBeVisible()
  await btn('일간').click()
  await p.evaluate(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }))
  await btn('복사하기').click()
  await expect(p.locator('.recapPreview [role=alert]')).toContainText('이미지 저장')
  const download = p.waitForEvent('download')
  await btn('이미지 저장').click()
  expect((await download).suggestedFilename()).toMatch(/^dangalpi-day-.*\.png$/)
  await btn('닫기').click()
  await btn('기록 카드').click()
  await expect(btn('공유하기')).toBeVisible()
})

test('recap accepts pasted or dropped images and keeps the chosen photo style without saving the photo', async ({
  page: p,
}) => {
  const btn = (name: string) => p.getByRole('button', { name, exact: true })
  await openWorkspace(p, '/')
  await btn('작업 로그').click()
  await btn('뜨개 결산').click()
  const paste = btn('붙여넣기')
  const alert = p.locator('.recap [role=alert]')
  await expect(btn('이미지 불러오기')).toBeVisible()
  await p.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined })
  })
  await paste.click()
  await expect(alert).toContainText('클립보드를 열 수 없어요')
  await p.evaluate(async () => {
    const blob = await (await fetch('/icon-192.png')).blob()
    const items = [new ClipboardItem({ 'text/plain': new Blob(['text'], { type: 'text/plain' }) })]
    Object.defineProperty(navigator, 'clipboard', { value: { read: async () => items.splice(0, 1) } })
    items.push(new ClipboardItem({ 'image/png': blob }))
  })
  await paste.click()
  await expect(alert).toContainText('클립보드에 이미지가 없어요')
  await paste.click()
  await expect(btn('포토형')).toHaveAttribute('aria-pressed', 'true')
  await expect(alert).toHaveCount(0)
  await btn('배경형').click()
  const zoom = p.locator('.recapPhoto input').first()
  await zoom.press('End')
  const transfer = await p.evaluateHandle(async () => {
    const dt = new DataTransfer()
    const image = await (await fetch('/icon-512.png')).blob()
    dt.items.add(new File([image], 'test.png', { type: 'image/png' }))
    return dt
  })
  const preview = p.locator('.recap canvas')
  await preview.dispatchEvent('dragover', { dataTransfer: transfer })
  await expect(p.locator('.recapDrop')).toBeVisible()
  await preview.dispatchEvent('drop', { dataTransfer: transfer })
  await expect(p.locator('.recapDrop')).toHaveCount(0)
  await expect(zoom).toHaveValue('100')
  await expect(btn('배경형')).toHaveAttribute('aria-pressed', 'true')
  await btn('사진 제거').click()
  const sendPaste = () =>
    p.evaluate(
      (clipboardData) =>
        document.dispatchEvent(
          new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }),
        ),
      transfer,
    )
  expect(await sendPaste()).toBe(false)
  await expect(btn('이미지 변경')).toBeVisible()
  await btn('닫기').click()
  expect(await sendPaste()).toBe(true)
  await btn('뜨개 결산').click()
  await expect(btn('사진 제거')).toHaveCount(0)
})

test('choose a period and edit a transient photo without importing it or changing the log', async ({
  page: p,
}) => {
  const requests: string[] = []
  await p.route('**/*', (r) => {
    const req = r.request()
    if (req.method() !== 'GET') requests.push(req.url())
    return req.url().startsWith('http://127.0.0.1:') ? r.continue() : r.abort()
  })
  const btn = (name: string) => p.getByRole('button', { name, exact: true })
  const click = (name: string) => btn(name).click()
  await openWorkspace(p, '/')
  await click('12단 완료')
  await click('작업 로그')
  await click('뜨개 결산')
  const canvas = p.locator('.recap canvas')
  const save = btn('이미지 저장')
  const file = p.locator('.recap input[type=file]')
  const image = async () => {
    await expect(save).toBeEnabled()
    return canvas.evaluate((el: HTMLCanvasElement) => el.toDataURL().split(',')[1])
  }
  const stored = () =>
    p.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve) => {
        const op = indexedDB.open('knit:' + location.pathname)
        op.onsuccess = () => resolve(op.result)
      })
      const tx = db.transaction(['books', 'files'])
      const books = tx.objectStore('books').getAll(),
        files = tx.objectStore('files').getAllKeys()
      await new Promise<void>((resolve) => (tx.oncomplete = () => resolve()))
      db.close()
      return JSON.stringify([books.result, files.result])
    })
  await expect(canvas).toHaveAccessibleName(/월간 뜨개 결산.*1단/)
  await expect(canvas).not.toHaveAccessibleName(/모스 스웨터/)
  const start = await stored()
  await click('이전 기간')
  await expect(canvas).toHaveAccessibleName(/0단/)
  await click('오늘')
  await click('연간')
  await click('뜬 단수')
  await expect(canvas).not.toHaveAccessibleName(/뜬 단수/)
  await expect(btn('단수 그래프')).toHaveCount(0)
  await click('뜬 단수')
  await click('최장 연속 기록')
  await expect(canvas).toHaveAccessibleName(/최장 연속 기록 1일/)
  await click('일간')
  await expect(btn('최장 연속 기록')).toHaveCount(0)
  await click('주간')
  await expect(canvas).toHaveAccessibleName(/주간 뜨개 결산.*1단/)
  await p.getByLabel('카드 제목').fill('작은 손뜨개')
  await file.setInputFiles({ name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from('bad') })
  await expect(p.locator('.recap [role=alert]')).toBeVisible()
  const chooser = p.waitForEvent('filechooser')
  await click('배경형')
  await (await chooser).setFiles('public/icon-512.png')
  await expect(btn('배경형')).toHaveAttribute('aria-pressed', 'true')
  const original = await image()
  await p.locator('.recapPhoto input').first().press('End')
  const zoom = await image()
  expect(zoom !== original).toBe(true)
  const rect = (await canvas.boundingBox())!
  await p.mouse.move(rect.x + 50, rect.y + 40)
  await p.mouse.down()
  await p.mouse.move(rect.x + 114, rect.y + 130)
  await p.mouse.up()
  const shifted = await image()
  expect(shifted !== zoom).toBe(true)
  await p.locator('.recapPhoto input').last().press('End')
  const shaded = await image()
  expect(shaded !== shifted).toBe(true)
  await click('사진 위치 초기화')
  expect((await image()) === original).toBe(true)
  const replace = p.waitForEvent('filechooser')
  await click('이미지 변경')
  await (await replace).setFiles('public/icon-192.png')
  await expect(btn('배경형')).toHaveAttribute('aria-pressed', 'true')
  for (const name of ['포토형', '미니멀형', '폴라로이드형']) {
    await click(name)
    await expect(btn(name)).toHaveAttribute('aria-pressed', 'true')
    await expect(save).toBeEnabled()
  }
  const png = await image()
  const download = p.waitForEvent('download')
  await save.click()
  const bytes = readFileSync(await (await download).path())
  expect(bytes.equals(Buffer.from(png, 'base64'))).toBe(true)
  expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([1080, 1350])
  await click('닫기')
  await expect(p.locator('.today')).toBeVisible()
  expect(await stored()).toBe(start)
  await click('뜨개 결산')
  await expect(btn('사진 제거')).toHaveCount(0)
  await expect(canvas).not.toHaveAccessibleName(/작은 손뜨개/)
  expect(requests).toEqual([])
})

test('card fonts render in the PNG without changing the app font or the artwork on reopen', async ({
  page: p,
}) => {
  await openWorkspace(p, '/')
  const click = (name: string) => p.getByRole('button', { name, exact: true }).click()
  const app = p.locator('#root > .app')
  const original = await app.getAttribute('data-font')
  await click('작업 로그')
  await click('뜨개 결산')
  const fonts = p.getByLabel('카드 글꼴')
  await expect(fonts.locator('optgroup option')).toHaveCount(18)
  const canvas = p.locator('.recap canvas')
  const preview = async () => {
    await expect(p.locator('.recap .primary')).toBeEnabled()
    return canvas.evaluate((el: HTMLCanvasElement) => {
      const region = (top: number, h: number) => {
        const part = document.createElement('canvas')
        part.width = 1080
        part.height = h
        part.getContext('2d')!.drawImage(el, 0, -top)
        return part.toDataURL()
      }
      return { title: region(160, 136), content: region(300, 910) }
    })
  }
  const base = await preview()
  await fonts.selectOption('katuri')
  const custom = await preview()
  expect(custom.title !== base.title && custom.content !== base.content).toBe(true)
  await p.getByLabel('제목에만 적용').check()
  const title = await preview()
  expect(title.title === custom.title && title.content === base.content).toBe(true)
  await fonts.selectOption('oksooni')
  const hand = await preview()
  expect(hand.title !== custom.title && hand.content === base.content).toBe(true)
  const file = p.waitForEvent('download')
  await click('이미지 저장')
  const bytes = readFileSync(await (await file).path())
  expect(
    bytes.equals(
      Buffer.from(await canvas.evaluate((el: HTMLCanvasElement) => el.toDataURL().split(',')[1]), 'base64'),
    ),
  ).toBe(true)
  await fonts.selectOption('')
  expect((await preview()).title === base.title).toBe(true)
  await fonts.selectOption('kedu')
  await click('닫기')
  expect(await app.getAttribute('data-font')).toBe(original)
  await click('뜨개 결산')
  await expect(fonts).toHaveValue('')
})

test('season recap navigates by season, honors the month picker and preserves the card settings', async ({
  page: p,
}) => {
  await p.clock.setFixedTime(new Date(2027, 0, 15, 11))
  await openWorkspace(p, '/')
  const btn = (name: string) => p.getByRole('button', { name, exact: true })
  for (const name of ['12단 완료', '작업 로그', '뜨개 결산', '계절별']) await btn(name).click()
  const card = p.locator('.recap canvas')
  await expect(card).toHaveAccessibleName(/겨울 뜨개 결산.*2026년 12월.*2027년 2월.*1단/)
  await expect(p.locator('.recapSeason')).toContainText('1월 15일까지 집계')
  await expect(btn('다음 기간')).toBeDisabled()
  await p.locator('#recapFont').selectOption('mongle')
  await btn('이전 기간').click()
  await expect(card).toHaveAccessibleName(/가을 뜨개 결산.*9월.*11월.*0단/)
  await p.getByLabel('기록 날짜').fill('2026-04')
  await expect(card).toHaveAccessibleName(/봄 뜨개 결산.*3월.*5월/)
  await btn('다음 기간').click()
  await expect(card).toHaveAccessibleName(/여름 뜨개 결산.*6월.*8월/)
  await btn('오늘').click()
  await expect(card).toHaveAccessibleName(/겨울 뜨개 결산.*1단/)
  await expect(p.locator('#recapFont')).toHaveValue('mongle')
  const saved = p.waitForEvent('download')
  await btn('이미지 저장').click()
  expect((await saved).suggestedFilename()).toBe('dangalpi-season-2026-12-01.png')
})

test('work log and recap controls stay reachable with localized text and narrow screens', async ({
  page: p,
}) => {
  await openWorkspace(p, '/')
  for (const lang of ['ko', 'en', 'ja', 'zh-Hans', 'es']) {
    await p.evaluate((lang) => localStorage.setItem('dangalpi.language', lang), lang)
    await p.setViewportSize({ width: 320, height: 664 })
    await p.reload()
    await p.locator('header .logButton').click()
    const open = p.locator('.logTabs .openRecap')
    await expect(open).toBeVisible()
    await open.click()
    await p.locator('.recapPeriods button').last().click()
    await expect(p.locator('.recapDates input')).toHaveCount(2)
    await p.locator('.recapDates input').first().fill('2026-01-01')
    if (lang !== 'ko') await expect(p.locator('.recapProject')).not.toContainText(/[가-힣]/)
    expect(await p.locator('.recapOptions').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
    await p.locator('.recapPeriods button').nth(3).click()
    await expect(p.locator('.recapSeason')).toBeVisible()
    await p.locator('.recap input[type=file]').setInputFiles('public/icon-192.png')
    await p.locator('.recapStyles button').nth(2).click()
    await expect(p.locator('.recapPhoto input')).toHaveCount(2)
    await p.locator('#recapFont').selectOption('oksooni')
    if (lang !== 'ko') {
      // Saved project titles keep the language they were created in.
      const ui = await p.locator('.recap').evaluate((el) => {
        const copy = el.cloneNode(true) as HTMLElement
        copy.querySelectorAll('option:not([value=""])').forEach((option) => option.remove())
        return copy.textContent
      })
      expect(ui).not.toMatch(/[가-힣]/)
      await expect(p.locator('.recap canvas')).not.toHaveAccessibleName(/[가-힣]/)
    }
    for (const [width, height] of [
      [320, 568],
      [360, 680],
      [412, 835],
      [740, 420],
      [768, 710],
      [1280, 760],
    ]) {
      await p.setViewportSize({ width, height })
      await p.locator('.recapMetrics button').last().click()
      await expect(p.locator('.recap button.primary')).toBeEnabled()
      expect(
        await p
          .locator('dialog[open],.recap,.recapOptions,.recapPreview')
          .evaluateAll((els) => els.map((el) => el.scrollWidth - el.clientWidth)),
        lang + ' ' + width,
      ).toEqual([0, 0, 0, 0])
    }
  }
})
