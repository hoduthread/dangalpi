import type { Page } from '@playwright/test'

export async function selectSection(p: Page, x: number, y: number, endX: number, endY: number) {
  const paper = p.locator('.page.select .image canvas')
  await paper.waitFor()
  const r = (await paper.boundingBox())!
  await p.mouse.click(r.x + r.width * x, r.y + r.height * y)
  await p.mouse.click(r.x + r.width * endX, r.y + r.height * endY)
}

export async function openSettings(page: Page) {
  const menu = page.getByRole('button', { name: '상단 메뉴', exact: true })
  if (await menu.isVisible()) await menu.click()
  await page.getByRole('button', { name: '설정 및 백업', exact: true }).click()
}

// For scripted runs that intentionally complete many rows back-to-back.
export async function allowRapidRows(page: Page) {
  await openSettings(page)
  await page.getByRole('combobox', { name: '단 완료 확인' }).selectOption('off')
  await page.getByRole('dialog').getByRole('button', { name: '닫기', exact: true }).click()
}

// Start ordinary reader tests from the workspace, whether this is a new profile or a returning one.
export async function openWorkspace(page: Page, url: string) {
  await page.goto(url)
  await page.locator('#root > .app').waitFor({ state: 'attached' })
  const skip = page.locator('.welcomeSkip')
  if (await skip.count()) await skip.click()
}
