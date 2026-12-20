import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { openWorkspace } from './openWorkspace'

test('profile is reachable in a separate tab without disturbing the reader', async ({ page }) => {
  await openWorkspace(page, '/')
  await page.getByRole('button', { name: '뜨개 도구', exact: true }).click()
  const popup = page.waitForEvent('popup')
  await page.getByRole('link', { name: /뜨개 프로필 만들기/ }).click()
  const editor = await popup
  await expect(editor.getByRole('heading', { name: '뜨개 프로필 만들기' })).toBeVisible()
  await editor.close()
  await page.getByRole('button', { name: '닫기', exact: true }).click()
  await expect(page.getByRole('button', { name: '12단 완료' })).toBeVisible()
})

test('library banner opens a fresh profile and leaves the library in place', async ({ page: p }) => {
  await openWorkspace(p, '/')
  await p.getByRole('button', { name: '내 도안', exact: true }).click()
  const link = p.getByRole('link', { name: /나만의 뜨개 프로필/ })
  await expect(link).toBeVisible()
  await p.getByLabel('도안 검색').fill('모스')
  await expect(link).toBeInViewport({ ratio: 0.99 })
  await p.getByLabel('도안 검색').clear()
  await p.getByRole('button', { name: '선택', exact: true }).click()
  await expect(link).toBeInViewport({ ratio: 0.99 })
  await p.getByRole('button', { name: '선택 취소', exact: true }).click()
  await p.setViewportSize({ width: 320, height: 580 })
  await expect(link).toBeInViewport({ ratio: 0.99 })
  expect(await p.locator('.shelfGrid').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  const popup = p.waitForEvent('popup')
  await link.click()
  const profile = await popup
  for (const [label, value] of [
    ['닉네임', '단갈피'],
    ['SNS 계정', '@_dangalpi'],
  ]) {
    await expect(profile.getByLabel(label)).toHaveAttribute('placeholder', value)
    await expect(profile.getByLabel(label)).toHaveValue('')
  }
  await profile.getByLabel('닉네임').fill('내 별명')
  await expect(profile.locator('canvas')).toHaveAccessibleName('내 별명')
  await profile.close()
  await expect(link).toBeVisible()
})

test('profile footer stays below the scrolling patterns without covering the final controls', async ({
  page: p,
}) => {
  await openWorkspace(p, '/')
  await p.getByRole('button', { name: '내 도안', exact: true }).click()
  const cards = p.locator('.shelfEntry')
  for (let n = 2; n <= 5; n++) {
    await cards.first().locator('.shelfMore').click()
    await p.getByRole('menuitem', { name: '사본 생성' }).click()
    await expect(cards).toHaveCount(n)
  }
  const link = p.locator('.shelfProfile')
  const last = cards.last().locator('.shelfState')
  for (const [width, height] of [
    [1200, 850],
    [360, 660],
    [660, 360],
  ]) {
    await p.setViewportSize({ width, height })
    const scroll = p.locator(height <= 510 ? '.shelfMain' : '.shelfGrid')
    await scroll.evaluate((el) => (el.scrollTop = 0))
    await expect(link).toBeInViewport({ ratio: 0.99 })
    const top = (await link.boundingBox())!.y
    await scroll.evaluate((el) => (el.scrollTop = el.scrollHeight))
    expect(await scroll.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
    expect((await link.boundingBox())!.y).toBe(top)
    await expect(last).toBeInViewport({ ratio: 0.99 })
    const box = (await last.boundingBox())!
    expect(box.y + box.height).toBeLessThanOrEqual(top)
  }
})

test('manual profile works without a library and only exports the current preview', async ({ page: p }) => {
  const requests: string[] = []
  p.on('request', (r) => {
    if (r.method() !== 'GET' || !r.url().startsWith('http://127.0.0.1:4173/')) requests.push(r.url())
  })
  await p.addInitScript(() => {
    Object.defineProperty(indexedDB, 'open', {
      value: () => {
        document.documentElement.dataset.db = 'opened'
        throw Error('no library')
      },
    })
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        async write(items: ClipboardItem[]) {
          const b = await items[0].getType('image/png')
          const png = await createImageBitmap(b)
          if (png.width !== 1080 || png.height !== 1350) throw Error()
          png.close()
        },
      },
    })
  })
  await p.goto('/tools/profile/')
  const btn = (name: string) => p.getByRole('button', { name, exact: true })
  const canvas = p.locator('canvas')
  const pixels = () => canvas.evaluate((el) => (el as HTMLCanvasElement).toDataURL().split(',')[1])
  await expect(canvas).toHaveAccessibleName(/단갈피 · @_dangalpi/)
  await p.getByLabel('닉네임').fill('실뭉치')
  await expect(canvas).toHaveAccessibleName('실뭉치')
  await expect(btn('이미지 저장')).toBeEnabled()
  const single = await pixels()
  for (const name of ['문어발 뜨개러', '밤뜨개파', '실 수집가']) await btn(name).click()
  await expect(btn('선물 뜨개파')).toBeDisabled()
  await p.locator('summary').click()
  await p.getByLabel('추가 기록').fill('8켤레 완성')
  await p
    .locator('input[type=file]')
    .setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from(single, 'base64') })
  await expect(btn('사진 삭제')).toBeVisible()
  await p.getByLabel('사진 크기').press('ArrowRight')
  await btn('디자인').click()
  await btn('빈티지 실 라벨').click()
  await btn('라일락').click()
  await p.getByLabel('카드 글꼴').selectOption('diary')
  await btn('복사하기').click()
  await expect(btn('복사 완료')).toBeVisible()
  await btn('내 소개').click()
  await expect(canvas).toHaveAccessibleName(/8켤레 완성/)
  const file = p.waitForEvent('download')
  await btn('이미지 저장').click()
  const png = readFileSync(await (await file).path())
  expect(png.readUInt32BE(16)).toBe(1080)
  expect(png.readUInt32BE(20)).toBe(1350)
  expect(png.toString('base64') === (await pixels())).toBe(true)
  await btn('사진 삭제').click()
  await expect(btn('이미지 저장')).toBeEnabled()
  expect(png.toString('base64') === (await pixels())).toBe(false)
  await expect(p.locator('html')).not.toHaveAttribute('data-db', 'opened')
  expect(requests).toEqual([])
  expect(await p.evaluate(() => localStorage.length)).toBe(0)
  await p.reload()
  await expect(canvas).toHaveAccessibleName(/단갈피 · @_dangalpi/)
})

test('all five languages fit a narrow screen and keep user input', async ({ page: p }) => {
  await p.setViewportSize({ width: 320, height: 720 })
  await p.goto('/tools/profile/')
  await p.getByLabel('닉네임').fill('Pear')
  for (const lang of ['ja', 'es', 'zh-Hans', 'en', 'ko']) {
    await p.locator('.pc-nav select').selectOption(lang)
    for (const i of [1, 2, 0]) {
      await p.locator('.pc-tabs button').nth(i).click()
      await expect(p.locator('canvas')).toHaveAccessibleName('Pear')
      expect(await p.evaluate(() => document.documentElement.scrollWidth), lang).toBeLessThanOrEqual(320)
      if (lang !== 'ko') expect(await p.locator('.pc-wrap').innerText()).not.toMatch(/[가-힣]/)
    }
  }
  expect(await p.evaluate(() => localStorage.length)).toBe(0)
})

test('colorwork supports continuous strokes, undo per gesture, yarn editing and photo switching', async ({
  page: p,
}) => {
  await p.goto('/tools/profile/')
  const btn = (name: string) => p.getByRole('button', { name, exact: true })
  const grid = p.locator('.sw-grid')
  const preview = async () => {
    await expect(btn('이미지 저장')).toBeEnabled()
    return p.locator('canvas').evaluate((el) => (el as HTMLCanvasElement).toDataURL().split(',')[1])
  }
  await p.getByLabel('닉네임').fill('눈송이')
  await btn('배색 무늬').click()
  await btn('엘크').click()
  const elk = await preview()
  await btn('직접 그리기').click()
  const empty = await preview()
  expect(elk === empty).toBe(false)
  await btn('배색실 3').click()
  await grid.scrollIntoViewIfNeeded()
  const { x, y, width, height } = (await grid.boundingBox())!
  await p.mouse.move(x + width / 34, y + height / 2)
  await p.mouse.down()
  await p.mouse.move(x + (33 * width) / 34, y + height / 2)
  await p.mouse.up()
  const row = await preview()
  expect(row === empty).toBe(false)
  await expect(grid.locator('svg>path').nth(2)).toHaveAttribute('d', /^(M\d+ 8h1v1h-1z){17}$/)
  await btn('무늬 되돌리기').click()
  expect((await preview()) === empty).toBe(true)
  await btn('무늬 다시 실행').click()
  expect((await preview()) === row).toBe(true)
  await p.locator('input[type=color]').fill('#123456')
  const edited = await preview()
  expect(edited === row).toBe(false)
  await btn('하트').click()
  await btn('무늬 되돌리기').click()
  expect((await preview()) === edited).toBe(true)
  await btn('내 소개').click()
  await p.locator('input[type=file]').setInputFiles('public/icon-192.png')
  await expect(btn('사진 삭제')).toBeVisible()
  const photo = await preview()
  await btn('배색 무늬').click()
  await btn('편물').click()
  expect((await preview()) === edited).toBe(true)
  await btn('작품 사진').click()
  expect((await preview()) === photo).toBe(true)
  await btn('편물').click()
  const download = p.waitForEvent('download')
  await btn('이미지 저장').click()
  expect(readFileSync(await (await download).path()).toString('base64') === edited).toBe(true)
})

test.describe('swatch on a phone', () => {
  test.use({ hasTouch: true, viewport: { width: 360, height: 740 } })
  test('a tap paints one cell, another erases it and a new motif can be undone', async ({ page: p }) => {
    await p.goto('/tools/profile/')
    const btn = (name: string) => p.getByRole('button', { name, exact: true })
    await btn('배색 무늬').tap()
    await btn('직접 그리기').tap()
    const grid = p.locator('.sw-grid')
    await grid.tap()
    const center = grid.locator('svg>path').first()
    await expect(center).toHaveAttribute('d', 'M8 8h1v1h-1z')
    await grid.tap()
    await expect(center).toHaveAttribute('d', '')
    await btn('튤립').tap()
    await btn('무늬 되돌리기').tap()
    await expect(btn('직접 그리기')).toHaveAttribute('aria-pressed', 'true')
  })
})

test('both crafts use separate uncompressed labels below the start year in every language', async ({
  page: p,
}) => {
  await p.addInitScript(() => {
    const draw = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (...args: Parameters<typeof draw>) {
      const [text, x, y, max] = args
      if (text === 'KNITTING PROFILE') this.canvas.dataset.labels = '[]'
      const labels = JSON.parse(this.canvas.dataset.labels || '[]')
      labels.push({ text, x, y, max, width: this.measureText(text).width })
      this.canvas.dataset.labels = JSON.stringify(labels)
      draw.apply(this, args)
    }
  })
  await p.goto('/tools/profile/')
  await p.getByLabel('닉네임').fill('Pear')
  await p.getByLabel('뜨개 시작 연도').fill('2022')
  for (const craft of ['대바늘', '코바늘'])
    await p.getByRole('button', { name: craft, exact: true }).click()
  await p.locator('summary').click()
  await p.getByLabel('좋아하는 실', { exact: true }).fill('Wool')
  await p.getByLabel('애정하는 바늘').fill('4 mm')
  for (const [lang, a, b, year] of [
    ['ko', '대바늘', '코바늘', '2022년부터'],
    ['ja', '棒針編み', 'かぎ針編み', '2022年から'],
    ['en', 'Knitting', 'Crochet', 'Since 2022'],
    ['zh-Hans', '棒针', '钩针', '始于 2022 年'],
    ['es', 'Dos agujas', 'Ganchillo', 'Desde 2022'],
  ]) {
    await p.locator('.pc-nav select').selectOption(lang)
    await expect(p.locator('.cardButtons button').first()).toBeEnabled()
    const labels = JSON.parse((await p.locator('canvas').getAttribute('data-labels'))!)
    const [left, right, start] = [a, b, year].map((v) => labels.find((l: { text: string }) => l.text === v))
    expect(left.max).toBeUndefined()
    expect(right.max).toBeUndefined()
    expect(left.y).toBe(right.y)
    expect(start.y).toBeLessThan(left.y)
    expect(left.x + left.width / 2).toBeLessThan(right.x - right.width / 2)
    expect(right.x + right.width / 2).toBeLessThan(586)
  }
})
