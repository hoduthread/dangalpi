import { test, expect } from '@playwright/test'
import { openWorkspace } from './openWorkspace'

test('a bowed photo follows its printed rows after save and reload', async ({ page: p }) => {
  await openWorkspace(p, '/')
  const click = (name: string) => p.getByRole('button', { name, exact: true }).click()
  const url = await p.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 1200
    c.height = 900
    const ctx = c.getContext('2d')!
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, 1200, 900)
    ctx.fillStyle = '#39372e'
    for (let x = 240; x <= 960; x++) {
      const y = 180 - Math.round(40 * Math.sin(((x - 240) * Math.PI) / 720))
      for (let i = 0; i <= 18; i++) ctx.fillRect(x, y + i * 30, 1, 2)
      if (x % 30 === 0) ctx.fillRect(x, y, 1, 540)
    }
    return c.toDataURL()
  })
  await p.getByLabel('도안 사진').setInputFiles({
    name: 'curved.png',
    mimeType: 'image/png',
    buffer: Buffer.from(url.split(',')[1], 'base64'),
  })
  const canvas = p.locator('.page .image canvas')
  await expect(canvas).toHaveAttribute('width', '1200')
  await click('구간 지정')
  await click('차트형')
  const b = (await canvas.boundingBox())!
  await p.mouse.click(b.x + 0.2 * b.width, b.y + 0.2 * b.height)
  await p.mouse.click(b.x + 0.8 * b.width, b.y + 0.8 * b.height)
  await click('차트 펼치기')
  await click('이대로 확인')
  await expect(p.locator('.chartGuess')).toContainText('18단으로 추정 · 곡선 맞춤')
  await expect(p.locator('.page .chartOverlay polyline')).toHaveCount(17)
  const rows = p.getByLabel('단수', { exact: true })
  await expect(rows).toHaveValue('18')
  const chart = p.locator('.pcSheet svg')
  await expect(chart).toBeVisible()
  const box = (await chart.boundingBox())!
  // The picture itself and the pointer coordinates now follow straight rules.
  const ink = await p.locator('.pcSheet canvas').evaluate((el: HTMLCanvasElement) => {
    const y = Math.round((el.height * 8) / 18)
    return [0.02, 0.52, 0.98].map((x) => {
      const pixels = el.getContext('2d')!.getImageData(Math.floor(x * el.width), y - 5, 1, 11).data
      return Math.min(...pixels)
    })
  })
  expect(Math.max(...ink)).toBeLessThan(170)
  for (const x of [0.5, 0.98]) {
    await chart.click({ position: { x: x * box.width, y: (8.5 * box.height) / 18 } })
    await expect(p.getByLabel('원문 단 번호')).toHaveValue('10')
  }
  await click('원본 보기')
  await expect(chart).toHaveCount(0)
  await click('차트 펼치기')
  await expect(chart).toBeVisible()
  await click('차트 조정')
  await rows.fill('3')
  await expect(p.locator('.chartGuess')).toHaveCount(0)
  await expect(p.getByRole('button', { name: '곡선 맞춤', exact: true })).toBeDisabled()
  await rows.fill('18')
  await click('곡선 맞춤')
  await expect(p.locator('dialog [role=status]')).toContainText('곡선을 따라')
  await p.locator('dialog').getByRole('button', { name: '취소' }).click()
  await click('네 모서리 맞춤')
  await p.locator('dialog').getByRole('button', { name: '곡선 맞춤' }).click()
  await expect(p.locator('dialog [role=status]')).toContainText('곡선을 따라')
  await expect(p.locator('.chartFit .chartGrid polyline')).toHaveCount(17)
  await p.setViewportSize({ width: 375, height: 812 })
  expect(await p.locator('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  await click('적용')
  await click('뜨기 시작')
  const stripe = p.getByTestId('active-row')
  await expect(stripe).toHaveClass('chartStripe')
  const shape = await stripe.getAttribute('points')
  const path = shape!.split(' ').map((q) => q.split(',').map(Number))
  expect(path.length).toBeGreaterThan(10)
  expect(path[0][1] - path[Math.floor(path.length / 4)][1]).toBeGreaterThan(0.035)
  await expect(p.locator('.saveStatus')).toHaveText('기기에 저장됨')
  await p.reload()
  await expect(stripe).toHaveAttribute('points', shape!)
  await click('집중 모드')
  await click('전체')
  await expect(p.locator('.rulerOptions')).toHaveText('24')
  const rule = p.locator('.chartRulers polyline').first()
  await expect(rule).toBeVisible()
  expect(await rule.evaluate((el: SVGPolylineElement) => el.points.length)).toBeGreaterThan(5)
  await click('원문 보기')
  await click('구간 설정')
  await click('차트 조정')
  await click('곡선 맞춤')
  await expect(p.locator('.chartFit .chartGrid polyline')).toHaveCount(17)
  await expect(p.locator('.chartFit [role=status]')).toHaveCount(0)
})
