import { test, expect } from '@playwright/test'
import { openWorkspace } from './openWorkspace'
import { PDFDocument, rgb } from 'pdf-lib'

test('the selection lens leaves all four corners clear when dragging in either direction', async ({
  page: p,
}) => {
  await openWorkspace(p, '/')
  await p.getByRole('button', { name: '구간 추가', exact: true }).click()
  const paper = p.locator('.page.select')
  const box = (await paper.boundingBox())!
  const x = Math.round(box.x + box.width * 0.5)
  const y = Math.round((await p.locator('.paperScroll').boundingBox())!.y + 240)
  await p.mouse.move(x, y)
  await p.mouse.down()
  const lens = p.locator('.selectionLens')
  await expect(lens.locator('circle')).toBeVisible()
  for (const [dx, dy] of [
    [200, 104],
    [-200, 104],
    [-180, -104],
    [180, -104],
  ]) {
    await p.mouse.move(x + dx, y + dy, { steps: 4 })
    await expect(lens.locator('polyline').last()).toHaveAttribute(
      'points',
      `${-Math.sign(dx) * 50},0 0,0 0,${-Math.sign(dy) * 50}`,
    )
    const rect = (await lens.boundingBox())!
    for (const cx of [x, x + dx]) {
      for (const cy of [y, y + dy]) {
        const distance = Math.hypot(rect.x + rect.width / 2 - cx, rect.y + rect.height / 2 - cy)
        expect(distance).toBeGreaterThan(rect.width / 2 + 12)
      }
    }
  }
  await p.mouse.up()
  await expect(lens).toHaveCount(0)
  await expect(p.locator('.editingBand')).toBeInViewport()
})

test('inspect and rotate the selected grid only, preserving progress, markers and focus', async ({
  page: p,
}, info) => {
  await openWorkspace(p, '/')
  const click = (name: string) => p.getByRole('button', { name, exact: true }).click()
  await click('차트')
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
  const b = (await paper.boundingBox())!
  await p.mouse.move(b.x + 0.2 * b.width, b.y + 0.26 * b.height)
  await p.mouse.down()
  await p.mouse.move(b.x + 0.8 * b.width, b.y + 0.74 * b.height, { steps: 5 })
  await expect(p.locator('.selectionLens')).toBeVisible()
  await p.screenshot({ path: info.outputPath('lens.png') })
  await p.mouse.up()
  await expect(p.locator('.selectionLens')).toHaveCount(0)
  await click('차트 ↑')
  await p.getByLabel('단수', { exact: true }).fill('20')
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
