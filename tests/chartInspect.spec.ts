import { test, expect } from '@playwright/test'
import { openWorkspace } from './openWorkspace'
import { PDFDocument, rgb } from 'pdf-lib'

test('section lens and crosshairs follow hover before and between the two releases', async ({
  page: p,
}) => {
  await openWorkspace(p, '/')
  await p.getByRole('button', { name: '구간 추가', exact: true }).click()
  await p.getByRole('button', { name: '서술형', exact: true }).click()
  const paper = p.locator('.page.select')
  const sheet = (await paper.boundingBox())!
  const x = Math.round(sheet.x + sheet.width * 0.5)
  const y = Math.round((await p.locator('.paperScroll').boundingBox())!.y + 240)
  const lens = p.locator('.selectionLens')
  const guides = paper.locator('.sectionGuide i')
  const point = paper.locator('.sectionPoint')
  const editor = p.locator('.editingBand')
  await expect(lens).toBeVisible()
  await expect(guides).toHaveCount(2)
  await p.mouse.move(x - 100, y - 100)
  const near = async (px: number, py: number) => {
    const v = (await guides.first().boundingBox())!
    const h = (await guides.last().boundingBox())!
    expect(v.x + v.width / 2).toBeCloseTo(px, 0)
    expect(h.y + h.height / 2).toBeCloseTo(py, 0)
  }
  await near(x - 100, y - 100)
  await expect(point).toHaveCount(0)
  await p.mouse.down()
  await p.mouse.move(x, y, { steps: 4 })
  await expect(lens.locator('path').last()).toHaveAttribute('d', 'M-50 0H50 M0 -50V50')
  await expect(guides).toHaveCount(2)
  await expect(point).toHaveCount(0)
  await p.mouse.up()
  await expect(lens).toBeVisible()
  await near(x, y)
  await expect(p.getByRole('button', { name: '첫 점 다시 찍기' })).toBeVisible()
  await expect(editor).toHaveCount(0)
  const mark = (await point.boundingBox())!
  expect(mark.x + mark.width / 2).toBeCloseTo(x, 0)
  expect(mark.y + mark.height / 2).toBeCloseTo(y, 0)
  await p.mouse.move(x + 42, y + 20)
  await near(x + 42, y + 20)
  const preview = paper.locator('.sectionPreview')
  await expect(preview).toBeVisible()
  expect((await preview.boundingBox())!.width).toBeCloseTo(42, 0)
  expect((await preview.boundingBox())!.height).toBeCloseTo(20, 0)
  await expect(point).toHaveCount(1)
  await p.mouse.down()
  for (const [dx, dy] of [
    [200, 104],
    [-200, 104],
    [180, -104],
    [-180, -104],
  ]) {
    await p.mouse.move(x + dx, y + dy, { steps: 4 })
    await expect(lens.locator('path').last()).toHaveAttribute('d', 'M-50 0H50 M0 -50V50')
    await near(x + dx, y + dy)
    const area = (await preview.boundingBox())!
    expect(area.x).toBeCloseTo(Math.min(x, x + dx), 0)
    expect(area.y).toBeCloseTo(Math.min(y, y + dy), 0)
    expect(area.width).toBeCloseTo(Math.abs(dx), 0)
    expect(area.height).toBeCloseTo(Math.abs(dy), 0)
    const rect = (await lens.boundingBox())!
    for (const cx of [x, x + dx]) {
      for (const cy of [y, y + dy]) {
        const distance = Math.hypot(rect.x + rect.width / 2 - cx, rect.y + rect.height / 2 - cy)
        expect(distance).toBeGreaterThan(rect.width / 2 + 12)
      }
    }
  }
  await expect(preview).toBeVisible()
  await expect(editor).toHaveCount(0)
  await p.mouse.up()
  await expect(lens).toHaveCount(0)
  await expect(preview).toHaveCount(0)
  await expect(p.locator('.sectionPoint, .sectionGuide')).toHaveCount(0)
  await expect(editor).toBeInViewport()
  const bounds = await editor.evaluate((el) =>
    [el.style.left, el.style.top, el.style.width, el.style.height].map(parseFloat),
  )
  const expected = [
    (x - 180 - sheet.x) / sheet.width,
    (y - 104 - sheet.y) / sheet.height,
    180 / sheet.width,
    104 / sheet.height,
  ]
  expected.forEach((v, i) => expect(bounds[i]).toBeCloseTo(v * 100, 2))
})

test('scrolling and zooming resample the selection under a stationary mouse', async ({ page: p }) => {
  await openWorkspace(p, '/')
  await p.getByRole('button', { name: '구간 추가', exact: true }).click()
  await p.getByRole('button', { name: '서술형', exact: true }).click()
  const paper = p.locator('.page.select')
  const box = (await paper.boundingBox())!
  const view = p.locator('.paperScroll')
  const y = Math.round((await view.boundingBox())!.y + 225)
  await p.mouse.move(box.x + box.width / 2, y)
  const horizontal = paper.locator('.sectionGuide i').last()
  const offset = async () => {
    const line = (await horizontal.boundingBox())!
    return Math.abs(line.y + line.height / 2 - y)
  }
  await expect.poll(offset).toBeLessThan(1)
  const before = await view.evaluate((v) => v.scrollTop)
  await p.mouse.wheel(0, before > 40 ? -40 : 40)
  await expect.poll(() => view.evaluate((v) => v.scrollTop)).not.toBe(before)
  await expect.poll(offset).toBeLessThan(1)
  await p.getByRole('button', { name: '확대', exact: true }).click()
  await expect.poll(offset).toBeLessThan(1)
  await expect(p.locator('.sectionPoint')).toHaveCount(0)
  await expect(p.locator('.selectionLens')).toBeVisible()
})

test('a first corner can be retried or discarded without creating a section', async ({ page: p }) => {
  await openWorkspace(p, '/')
  const add = p.getByRole('button', { name: '구간 추가', exact: true })
  await add.click()
  await p.getByRole('button', { name: '서술형', exact: true }).click()
  const point = p.locator('.sectionPoint')
  const sheet = (await p.locator('.page.select').boundingBox())!
  const x = sheet.x + sheet.width * 0.5
  const y = (await p.locator('.paperScroll').boundingBox())!.y + 240
  await p.mouse.click(x, y)
  await p.mouse.click(x, y + 80)
  await expect(point).toBeVisible()
  await expect(p.locator('.editingBand')).toHaveCount(0)
  await p.getByRole('button', { name: '첫 점 다시 찍기' }).click()
  await expect(point).toHaveCount(0)
  await p.mouse.click(x, y)
  await p.keyboard.press('Escape')
  await expect(point).toHaveCount(0)
  await expect(p.locator('.selectionLens, .sectionGuide')).toHaveCount(0)
  await add.click()
  await p.getByRole('button', { name: '서술형', exact: true }).click()
  await p.mouse.click(x + 80, y + 60)
  await expect(point).toBeVisible()
  await expect(p.locator('.editingBand')).toHaveCount(0)
})

test.describe('touch section points', () => {
  test.use({ hasTouch: true, viewport: { width: 375, height: 812 } })
  test('cancel and pinch do not commit a point', async ({ page: p }) => {
    await openWorkspace(p, '/')
    await p.getByLabel('도안 사진').setInputFiles('public/icon-512.png')
    await p.locator('.page .image canvas[width="512"]').waitFor()
    await p.getByRole('button', { name: '구간 지정', exact: true }).tap()
    await p.getByRole('button', { name: '서술형', exact: true }).click()
    const sheet = (await p.locator('.page.select').boundingBox())!
    const start = {
      x: Math.round(sheet.x + sheet.width * 0.23),
      y: Math.round(sheet.y + sheet.height * 0.35),
    }
    const end = { x: start.x + 145, y: start.y + 76 }
    const cdp = await p.context().newCDPSession(p)
    const touch = (
      type: 'touchStart' | 'touchMove' | 'touchCancel' | 'touchEnd',
      ...touchPoints: (typeof start)[]
    ) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
    const lens = p.locator('.selectionLens')
    const dot = p.locator('.sectionPoint')
    await expect(lens).toBeVisible()
    await touch('touchStart', start)
    await expect(lens).toBeVisible()
    await touch('touchCancel')
    await expect(lens).toBeVisible()
    await expect(dot).toHaveCount(0)
    await p.touchscreen.tap(start.x, start.y)
    await expect(dot).toBeVisible()
    await expect(lens).toBeVisible()
    await touch('touchStart', end)
    await touch('touchStart', end, start)
    await touch('touchEnd')
    await expect(dot).toBeVisible()
    await expect(lens).toBeVisible()
    await touch('touchStart', start)
    await touch('touchMove', end)
    await expect(p.locator('.sectionPreview')).toBeVisible()
    await expect(lens).toBeVisible()
    await expect(p.locator('.editingBand')).toHaveCount(0)
    await touch('touchEnd')
    await expect(p.locator('.editingBand')).toBeVisible()
    await expect(dot).toHaveCount(0)
    await cdp.detach()
  })
})

test('inspect and rotate the selected grid only, preserving progress, markers and focus', async ({
  page: p,
}, info) => {
  await openWorkspace(p, '/')
  const click = (name: string) => p.getByRole('button', { name, exact: true }).click()
  await click('차트')
  await click('차트 조정')
  await click('네 모서리 맞춤')
  const dialog = p.locator('dialog')
  await expect(dialog.locator('.rowInspector')).toBeVisible()
  await click('중간 단 · 12')
  await click('경계 위로 조금')
  await click('마지막 단 · 24')
  await click('경계 아래로 조금')
  await click('오른쪽으로 90° 회전')
  await expect(dialog.getByRole('status')).toContainText('집중 모드')
  await click('적용')
  await click('저장')
  const stripe = p.getByTestId('active-row')
  const box = async () => (await stripe.boundingBox())!
  await expect(stripe).toHaveClass('chartStripe')
  expect((await box()).height).toBeGreaterThan((await box()).width * 3)
  await click('집중 모드')
  await expect(p.locator('.page')).toHaveCSS('transform', 'matrix(0, 1, -1, 0, 0, 0)')
  expect((await box()).width).toBeGreaterThan((await box()).height * 3)
  await expect(stripe).toBeInViewport()
  await click('코 마커')
  await stripe.click({ force: true })
  await expect(p.locator('.gridColumn')).toHaveCount(1)
  await expect(p.locator('.chartOverlay ellipse')).toBeInViewport()
  const points = await stripe.getAttribute('points')
  await click('12단 완료')
  await expect(stripe).not.toHaveAttribute('points', points!)
  await click('한 단 되돌리기')
  await expect(stripe).toHaveAttribute('points', points!)
  await expect(p.locator('.saveStatus')).toHaveText('기기에 저장됨')
  await p.reload()
  await expect(stripe).toHaveAttribute('points', points!)
  await expect(p.locator('.gridColumn')).toHaveCount(1)
  await expect(p.locator('.chartOverlay ellipse')).toBeInViewport()
  await p.screenshot({ path: info.outputPath('rotated.png') })
  await click('원문 보기')
  await expect(p.locator('.page')).toHaveCSS('transform', 'none')
  await click('차트')
  await click('차트 조정')
  await click('네 모서리 맞춤')
  await click('사각형으로 초기화')
  await click('적용')
  await click('저장')
  await expect(stripe).toHaveClass('rowBand')
})

test('3x selection lens, mobile checkpoints and sideways PDF alignment', async ({ page: p }, info) => {
  await p.setViewportSize({ width: 375, height: 812 })
  await openWorkspace(p, '/')
  const click = (name: string) => p.getByRole('button', { name, exact: true }).click()
  const doc = await PDFDocument.create()
  const pg = doc.addPage([600, 600])
  for (let n = 0; n <= 20; n++) {
    pg.drawLine({
      start: { x: 120 + 18 * n, y: 156 },
      end: { x: 120 + 18 * n, y: 444 },
      thickness: 0.7,
      color: rgb(0.19, 0.24, 0.2),
    })
  }
  for (let n = 0; n <= 16; n++) {
    pg.drawLine({
      start: { x: 120, y: 156 + 18 * n },
      end: { x: 480, y: 156 + 18 * n },
      thickness: 0.7,
      color: rgb(0.19, 0.24, 0.2),
    })
  }
  await p.getByLabel('도안 파일').setInputFiles({
    name: 'rotated.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await doc.save()),
  })
  await click('도안 열기')
  const paper = p.locator('.page .image canvas')
  await paper.waitFor()
  await click('구간 지정')
  await click('서술형')
  const b = (await paper.boundingBox())!
  await p.mouse.click(b.x + 0.2 * b.width, b.y + 0.26 * b.height)
  await p.mouse.move(b.x + 0.7 * b.width, b.y + 0.68 * b.height)
  await p.mouse.down()
  await p.mouse.move(b.x + 0.8 * b.width, b.y + 0.74 * b.height, { steps: 5 })
  await expect(p.locator('.selectionLens')).toBeVisible()
  await p.screenshot({ path: info.outputPath('lens.png') })
  await p.mouse.up()
  await expect(p.locator('.selectionLens')).toHaveCount(0)
  await click('차트 ↑')
  await p.getByLabel('단수', { exact: true }).fill('20')
  await click('차트 조정')
  await click('네 모서리 맞춤')
  const dialog = p.locator('dialog')
  await click('왼쪽으로 90° 회전')
  await dialog.getByRole('button', { name: '격자 자동 맞춤', exact: true }).click()
  await expect(dialog.getByRole('status')).toContainText('20단에 맞췄어요')
  await dialog.screenshot({ path: info.outputPath('mobile.png') })
  await click('적용')
  await click('뜨기 시작')
  await click('집중 모드')
  const stripe = p.getByTestId('active-row')
  await expect(stripe).toBeInViewport()
  const ratio = await stripe.evaluate((el) => {
    const p = el as SVGPolygonElement
    const matrix = p.getScreenCTM()!
    const [a, b, c] = Array.from(p.points, (q) => q.matrixTransform(matrix))
    return Math.abs((b.x - a.x) / (c.y - b.y))
  })
  await p.screenshot({ path: info.outputPath('focus.png') })
  expect(ratio).toBeCloseTo(16, 0)
})
