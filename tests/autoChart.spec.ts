import { test, expect, type Page } from '@playwright/test'
import { openWorkspace } from './openWorkspace'

async function select(p: Page, kind: 'straight' | 'bow' | 'ruled') {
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
    for (let x = 240; x <= 960; x++) {
      const u = (x - 240) / 720
      const y = 180 + (kind === 'bow' ? Math.round(90 * u - 35 * Math.sin(Math.PI * u)) : 0)
      for (let i = 0; i <= 18; i++) ctx.fillRect(x, y + 30 * i, 1, 2)
      if (kind !== 'ruled' && x % 30 === 0) ctx.fillRect(x, y, 2, 540)
    }
    return c.toDataURL()
  }, kind)
  await p
    .getByLabel('도안 사진')
    .setInputFiles({
      name: 'test.png',
      mimeType: 'image/png',
      buffer: Buffer.from(url.split(',')[1], 'base64'),
    })
  const canvas = p.locator('.page .image canvas')
  await expect(canvas).toHaveAttribute('width', '1200')
  await click('구간 지정')
  const box = (await canvas.boundingBox())!
  await p.mouse.click(box.x + 0.2 * box.width, box.y + 0.8 * box.height)
  await p.mouse.click(box.x + 0.8 * box.width, box.y + (kind === 'bow' ? 0.3 : 0.2) * box.height)
  return click
}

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

test('horizontal rules alone leave the text layout and manual chart controls available', async ({
  page: p,
}) => {
  const click = await select(p, 'ruled')
  await expect(p.locator('.regionEditor')).toContainText('격자를 찾지 못했어요')
  await expect(p.locator('.chartGuess')).toHaveCount(0)
  await click('차트 ↑')
  await p.getByLabel('단수', { exact: true }).fill('16')
  await click('편집 취소')
  await expect(p.locator('.regionEditor')).toHaveCount(0)
})
