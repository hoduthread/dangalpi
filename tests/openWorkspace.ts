import type { Page } from '@playwright/test'

// Start ordinary reader tests from the workspace, whether this is a new profile or a returning one.
export async function openWorkspace(page: Page, url: string) {
  await page.goto(url)
  await page.locator('#root > .app').waitFor({ state: 'attached' })
  const skip = page.locator('.welcomeSkip')
  if (await skip.count()) await skip.click()
}
