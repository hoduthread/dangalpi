import { expect, test, type Page } from '@playwright/test'
import { openWorkspace } from './openWorkspace'

test.use({ serviceWorkers: 'block' })
const time = (minutes: number) => new Date(2026, 11, 15, 20, minutes)
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
async function visit(p: Page, minutes: number) {
  await p.clock.setFixedTime(time(minutes))
  await openWorkspace(p, '/')
}
test('late visibility events cannot replace a manual timer reload checkpoint', async ({ page }) => {
  await visit(page, 0)
  await button(page, '타이머 시작').click()
  await page.clock.setFixedTime(time(5))
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
  await page.clock.setFixedTime(time(6))
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  const checkpoint = () =>
    page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) => k.endsWith(':timer:sample'))!
      return JSON.parse(localStorage.getItem(key)!).at
    })
  expect(await checkpoint()).toBe(time(5).getTime())
  await page.evaluate(() => window.dispatchEvent(new Event('pageshow')))
  expect(await checkpoint()).toBe(time(6).getTime())
  await page.reload()
  await expect(button(page, '타이머 일시정지')).toBeVisible()
})
test('background time counts but eight hours after tab close do not enter the timer, calendar or log', async ({
  page,
  context,
}) => {
  await visit(page, 0)
  await button(page, '타이머 시작').click()
  await page.clock.setFixedTime(time(5))
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
    window.dispatchEvent(new Event('blur'))
  })
  await page.clock.setFixedTime(time(35))
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: false, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(button(page, '타이머 일시정지')).toBeVisible()
  await button(page, '작업 로그').click()
  await expect(page.locator('.timerFace strong')).toHaveText('00:35:00')
  await button(page, '닫기').click()
  await page.clock.setFixedTime(time(40))
  await page.close()

  const reopened = await context.newPage()
  await visit(reopened, 520)
  await expect(button(reopened, '타이머 재개')).toBeVisible()
  await expect(button(reopened, '작업 로그')).toHaveText('00:40:00')
  await reopened.reload()
  await expect(button(reopened, '타이머 재개')).toBeVisible()
  await button(reopened, '작업 로그').click()
  await expect(reopened.locator('.todayStats b').last()).toHaveText('00:00:00')
  await button(reopened, '뜨개 결산').click()
  await button(reopened, '일간').click()
  await expect(reopened.locator('.recap canvas')).toHaveAccessibleName(/미기록/)
  await button(reopened, '이전 기간').click()
  await expect(reopened.locator('.recap canvas')).toHaveAccessibleName(/40분/)
  await button(reopened, '닫기').click()
  await button(reopened, '재개').click()
  await reopened.clock.setFixedTime(time(525))
  await button(reopened, '종료').click()
  await expect(reopened.locator('.logEntry').first()).toContainText('작업 종료 · 45분')
  await expect(reopened.locator('.todayStats b').last()).toHaveText('00:05:00')
})
test('unannounced loss of the document restores the last live checkpoint without a pagehide', async ({
  page,
  context,
  browser,
  baseURL,
}) => {
  await page.clock.install({ time: time(0) })
  await openWorkspace(page, '/')
  await button(page, '타이머 시작').click()
  await page.clock.fastForward(60000)
  await expect(button(page, '작업 로그')).toContainText('00:01:')
  // Copy durable state while the original page is still running. No unload or close handler has run.
  const storageState = await context.storageState({ indexedDB: true })
  const restored = await browser.newContext({
    baseURL,
    locale: 'ko-KR',
    storageState,
    serviceWorkers: 'block',
  })
  try {
    const p = await restored.newPage()
    await visit(p, 480)
    await expect(button(p, '타이머 재개')).toBeVisible()
    await expect(button(p, '작업 로그')).toContainText('00:01:')
  } finally {
    await restored.close()
  }
})
