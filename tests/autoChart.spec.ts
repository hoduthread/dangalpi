import { test, expect, type Page } from '@playwright/test'
import { openWorkspace } from './openWorkspace'

// Headless Chrome normally hides the scrollbars that affect chart fitting on desktop.
test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } })

async function select(
  p: Page,
  kind: 'straight' | 'bow' | 'ruled' | 'tall',
  action: 'confirm' | 'written' | 'adjust' | 'manual' = 'confirm',
) {
  await openWorkspace(p, '/')
  const click = (name: string) => p.getByRole('button', { name, exact: true }).click()
  const url = await p.evaluate((kind) => {
    const c = document.createElement('canvas')
    c.width = 1200
    c.height = 900
    const ctx = c.getContext('2d')!
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, c.width, c.height)
    ctx.fillStyle = '#343434'
    if (kind === 'tall') {
      for (let x = 510; x <= 690; x += 15) ctx.fillRect(x, 180, 2, 540)
      for (let y = 180; y <= 720; y += 12) ctx.fillRect(510, y, 180, 2)
      return c.toDataURL()
    }
    for (let x = 240; x <= 960; x++) {
      const u = (x - 240) / 720
      const y = 180 + (kind === 'bow' ? Math.round(90 * u - 35 * Math.sin(Math.PI * u)) : 0)
      for (let i = 0; i <= 18; i++) ctx.fillRect(x, y + 30 * i, 1, 2)
      if (kind !== 'ruled' && x % 30 === 0) ctx.fillRect(x, y, 2, 540)
    }
    return c.toDataURL()
  }, kind)
  await p.getByLabel('도안 사진').setInputFiles({
    name: 'test.png',
    mimeType: 'image/png',
    buffer: Buffer.from(url.split(',')[1], 'base64'),
  })
  const canvas = p.locator('.page .image canvas')
  await expect(canvas).toHaveAttribute('width', '1200')
  await click('구간 지정')
  await click(action === 'written' ? '서술형' : '차트형')
  const box = (await canvas.boundingBox())!
  await p.mouse.click(box.x + (kind === 'tall' ? 0.425 : 0.2) * box.width, box.y + 0.8 * box.height)
  await p.mouse.click(
    box.x + (kind === 'tall' ? 0.575 : 0.8) * box.width,
    box.y + (kind === 'bow' ? 0.3 : 0.2) * box.height,
  )
  if (action === 'written') return click
  const handles = p.locator('.cornerCheck .scanHandle')
  await expect(handles).toHaveCount(4)
  if (kind === 'tall') {
    await expect(p.locator('.cornerCheck .gridMini')).toBeHidden()
    await click('너비에 맞추기')
    await expect(p.locator('.cornerCheck .gridMini')).toBeVisible()
  }
  if (action === 'adjust') {
    const corner = handles.first()
    const x = (await corner.boundingBox())!.x
    await corner.press('ArrowRight')
    expect((await corner.boundingBox())!.x).toBeGreaterThan(x)
    await click('되돌리기')
    expect((await corner.boundingBox())!.x).toBeCloseTo(x, 1)
    await corner.press('Shift+ArrowRight')
    await expect(p.locator('.cornerCheck')).toContainText('곡선을 다시')
  }
  if (action === 'manual') return click
  if (kind === 'ruled') await click('직접 설정')
  else {
    await click(action === 'adjust' ? '조정 완료' : '차트 펼치기')
    await expect(p.getByRole('dialog', { name: '최종 확인' })).toBeVisible()
    await expect(p.locator('.cornerCheck .scanSheet canvas')).toBeVisible()
    await click('이대로 확인')
  }
  return click
}

test('tall chart inspection follows checkpoints, zoom and overview without changing the crop', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 960, height: 1160 })
  const click = await select(p, 'tall')
  await click('확대 확인')
  const fit = p.locator('.chartFit')
  const view = fit.locator('.gridScroll')
  const top = () => view.evaluate((el) => el.scrollTop)
  const box = fit.locator('.scanSheet')
  const outline = fit.locator('.chartGrid polygon').last()
  const shape = await outline.getAttribute('points')
  await expect(fit.getByRole('button', { name: '너비에 맞추기' })).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(top).toBeGreaterThan(600)
  const bottom = await top()
  const handle = fit.locator('.scanHandle').last()
  await expect(handle).toBeInViewport()
  const point = (await handle.boundingBox())!
  await p.mouse.move(point.x + point.width / 2, point.y + point.height / 2)
  await p.mouse.down()
  await expect(fit.locator('.scanLoupe')).toBeInViewport({ ratio: 0.95 })
  await p.mouse.up()
  const tabs = fit.locator('.inspectChoice button')
  await tabs.nth(1).click()
  await expect.poll(top).toBeLessThan(bottom * 0.75)
  expect(await top()).toBeGreaterThan(bottom * 0.25)
  await tabs.last().click()
  await expect.poll(top).toBeLessThan(50)
  const mini = fit.locator('.gridMini canvas')
  const dims = (await mini.boundingBox())!
  await mini.click({ position: { x: dims.width / 2, y: dims.height - 5 } })
  await expect.poll(top).toBeGreaterThan(bottom * 0.8)
  await mini.click({ position: { x: dims.width / 2, y: dims.height / 3 } })
  const width = (await box.boundingBox())!.width
  await fit.getByRole('button', { name: '차트 확대' }).click()
  await expect.poll(async () => (await box.boundingBox())!.width).toBeGreaterThan(width * 1.3)
  const center = await view.evaluate((el) => (el.scrollTop + el.clientHeight / 2) / el.scrollHeight)
  expect(center).toBeCloseTo(1 / 3, 1)
  await click('전체 보기')
  for (const h of await fit.locator('.scanHandle').all()) await expect(h).toBeInViewport()
  await p.setViewportSize({ width: 375, height: 812 })
  await click('너비에 맞추기')
  await expect(mini).toBeHidden()
  await expect.poll(top).toBeLessThan(50)
  await tabs.first().click()
  await expect.poll(top).toBeGreaterThan(100)
  expect(await fit.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  await expect(outline).toHaveAttribute('points', shape!)
})

for (const kind of ['straight', 'bow'] as const) {
  test(kind + ' grid needs only the opposite corners and confirmation', async ({ page: p }) => {
    const click = await select(p, kind)
    await expect(p.locator('.chartGuess')).toContainText(
      kind === 'bow' ? '18단으로 추정 · 곡선 맞춤' : '18단으로 추정 · 격자 자동 맞춤',
    )
    await expect(p.getByLabel('단수', { exact: true })).toHaveValue('18')
    const stripe = p.getByTestId('active-row')
    const shape = await stripe.getAttribute('points')
    expect(shape!.split(' ').length > 4).toBe(kind === 'bow')
    await p.setViewportSize({ width: 375, height: 812 })
    expect(await p.locator('.regionEditor').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    await click('뜨기 시작')
    await expect(p.locator('.saveStatus')).toHaveText('기기에 저장됨')
    await p.reload()
    await expect(stripe).toHaveAttribute('points', shape!)
    await expect(p.locator('.page .chartOverlay polyline')).toHaveCount(0)
  })
}

test('horizontal rules preserve the explicitly chosen chart with manual controls', async ({ page: p }) => {
  const click = await select(p, 'ruled')
  await expect(p.locator('.regionEditor')).toContainText('격자를 찾지 못했어요')
  await expect(p.locator('.chartGuess')).toHaveCount(0)
  await expect(p.getByRole('button', { name: '차트 ↑' })).toHaveAttribute('aria-pressed', 'true')
  await p.getByLabel('단수', { exact: true }).fill('16')
  await click('편집 취소')
  await expect(p.locator('.regionEditor')).toHaveCount(0)
})

test('edit a straightened chart, repeat rows and count a single motif after reload', async ({
  page: p,
}) => {
  const click = await select(p, 'bow')
  const sheet = p.locator('.pcSheet svg')
  await expect(sheet).toBeVisible()
  await click('차트 축소')
  const rect = (await sheet.boundingBox())!
  const point = (x: number, y: number) =>
    [rect.x + (rect.width * x) / 24, rect.y + (rect.height * y) / 18] as const
  const drag = async (x: number, y: number, a: number, b: number) => {
    await p.mouse.move(...point(x, y))
    await p.mouse.down()
    await p.mouse.move(...point(a, b), { steps: 5 })
    await p.mouse.up()
  }
  await drag(10, 8.5, 10, 11.5)
  const modal = p.getByRole('dialog')
  await expect(modal).toContainText('7–10단')
  await click('적용')
  await expect(p.getByLabel('반복 시작 단', { exact: true })).toHaveValue('7')
  await expect(p.getByLabel('반복 끝 단', { exact: true })).toHaveValue('10')
  await click('7단 1코 늘림')
  await expect(p.locator('.flatFoot .sourceValue')).toHaveText('+1')
  await click('단 경계 조정')
  await drag(10, 9, 10, 9.5)
  await click('되돌리기')
  await expect(sheet).toBeVisible()
  await click('가로 반복')
  await drag(10.5, 12.5, 5.5, 12.5)
  await expect(modal.getByLabel('한 무늬 코 수', { exact: true })).toHaveValue('6')
  await click('적용')
  await expect(sheet.locator('.pcMotif')).toHaveCount(1)
  await click('뜨기 시작')
  await expect(p.locator('.saveStatus')).toHaveText('기기에 저장됨')
  await p.reload()
  await expect(p.locator('.page .gridCell')).toHaveCount(1)
  await click('구간 설정')
  await expect(sheet.locator('.pcMotif')).toHaveCount(1)
  await p.getByLabel('원문 단 번호').fill('7')
  await expect(p.locator('.flatFoot .sourceValue')).toHaveText('+1')
})

test.describe('phone chart', () => {
  test.use({ hasTouch: true })
  test('phone can choose two endpoints and set a start on the rectified grid', async ({ page: p }) => {
    const click = await select(p, 'straight')
    await p.setViewportSize({ width: 375, height: 812 })
    const sheet = p.locator('.pcSheet svg')
    await expect(sheet).toBeVisible()
    await click('차트 축소')
    await click('부분 반복 설정')
    const tap = async (row: number) => {
      const rect = (await sheet.boundingBox())!
      await p.touchscreen.tap(rect.x + rect.width * 0.54, rect.y + rect.height * (1 - (row - 0.5) / 18))
    }
    await tap(2)
    await tap(5)
    await expect(p.getByRole('dialog')).toContainText('2–5단')
    await p.keyboard.press('Escape')
    await click('시작 칸 선택')
    await tap(3)
    await expect(p.getByRole('dialog')).toBeVisible()
    await click('적용')
    await expect(p.getByLabel('단수', { exact: true })).toHaveValue('16')
  })
})

test('a grid cannot override a written selection', async ({ page: p }) => {
  const click = await select(p, 'straight', 'written')
  await expect(p.getByRole('button', { name: '한 줄씩 ↓', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(p.locator('.cornerCheck,.chartGuess,.flatEditor')).toHaveCount(0)
  await click('편집 취소')
})
test('original preview stays still when a horizontal scrollbar appears near 100%', async ({ page: p }) => {
  const click = await select(p, 'straight', 'manual')
  await click('차트 펼치기')
  await click('원본 보기')
  const view = p.locator('.cornerCheck .gridScroll')
  const sizes = await view.evaluate(async (el) => {
    const pane = el.parentElement!
    const sheet = el.querySelector('canvas')!
    const frame = () => new Promise(requestAnimationFrame)
    pane.style.height = '360px'
    pane.style.width = '700px'
    for (let i = 0; i < 5; i++) await frame()
    // Leave the sheet just wider than the available space, including both margins.
    const padding = parseFloat(getComputedStyle(el.querySelector('.gridPadding')!).paddingLeft)
    pane.style.width = sheet.offsetWidth + padding * 2 + (el.offsetWidth - el.clientWidth) - 4 + 'px'
    const samples = []
    for (let i = 0; i < 16; i++) {
      await frame()
      if (i >= 6) samples.push([sheet.offsetWidth, sheet.offsetHeight, el.clientHeight].join('/'))
    }
    return [...new Set(samples)]
  })
  expect(sizes).toHaveLength(1)
  expect(await view.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true)
})

test('adjusted corners are kept after fitting and after save', async ({ page: p }) => {
  const click = await select(p, 'straight', 'adjust')
  await expect(p.getByLabel('단수', { exact: true })).toHaveValue('18')
  const outline = p.locator('.chartOutline').first()
  await expect(outline).toHaveAttribute('points', /.+/)
  const points = await outline.getAttribute('points')
  await click('뜨기 시작')
  await expect(p.locator('.saveStatus')).toHaveText('기기에 저장됨')
  await p.reload()
  await click('구간 설정')
  await expect(outline).toHaveAttribute('points', points!)
  await expect(p.locator('.cornerCheck')).toHaveCount(0)
})

test('manual row count can be reviewed and revised when the locator misses', async ({ page: p }) => {
  const click = await select(p, 'ruled', 'manual')
  const review = p.locator('.cornerCheck')
  const input = review.locator('.gridRowInput')
  await input.fill('501')
  await expect(review.locator('.primary')).toBeDisabled()
  await input.fill('18')
  await click('조정 완료')
  await click('다시 조정')
  await expect(input).toHaveValue('18')
  await click('단수 줄이기')
  await click('조정 완료')
  await click('이대로 확인')
  await expect(p.getByLabel('단수', { exact: true })).toHaveValue('17')
})
