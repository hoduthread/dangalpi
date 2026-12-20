import { test, expect } from '@playwright/test'
import { openWorkspace } from './openWorkspace'

const guides = [
  ['ko', 'ko', '단수 카운터'],
  ['en', 'en', 'Knitting Pattern Reader'],
  ['ja', 'ja', 'ダンガルピ'],
  ['zh', 'zh-Hans', '编织图解'],
  ['es', 'es', 'contador de vueltas'],
] as const
const site = 'https://dangalpi.com/'
test.describe('static introductions', () => {
  test.use({ javaScriptEnabled: false, locale: 'es-ES' })
  test('each guide has complete copy, a canonical and reciprocal alternatives without JS', async ({
    page,
  }) => {
    for (const [path, lang, phrase] of [...guides, ['about.html', 'ko', '단갈피'] as const]) {
      const part = path === 'about.html' ? path : path + '/'
      const response = await page.goto('/' + part)
      expect(response?.status()).toBe(200)
      await expect(page.locator('html')).toHaveAttribute('lang', lang)
      expect(await page.title()).toContain(phrase)
      await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', site + part)
      const alts = page.locator('link[rel=alternate]')
      await expect(alts).toHaveCount(6)
      for (const [dir, code] of guides) {
        await expect(page.locator('link[hreflang="' + code + '"]')).toHaveAttribute(
          'href',
          site + dir + '/',
        )
      }
      await expect(page.locator('link[hreflang=x-default]')).toHaveAttribute('href', site + 'about.html')
      if (path === 'about.html') continue
      await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', await page.title())
      await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', site + part)
      await expect(page.locator('meta[name=description]')).toHaveAttribute('content', /PDF/)
      await expect(page.locator('h1')).toBeVisible()
      await expect(page.locator('.guideTips h2')).toHaveCount(3)
      await expect(page.locator('#save')).toContainText('Google')
      await expect(page.locator('.launch')).toHaveAttribute('href', '../?lang=' + lang)
      if (lang !== 'ko') await expect(page.locator('main')).not.toContainText(/[가-힣]/)
    }
  })
})

test('the URL pins the demo language without changing stored preferences', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('dangalpi.language', 'ko'))
  await page.setViewportSize({ width: 320, height: 720 })
  for (const [dir, lang, phrase] of guides) {
    await page.goto('/' + dir + '/')
    await expect(page.locator('.textDemo')).toBeAttached()
    await expect(page.locator('html')).toHaveAttribute('lang', lang)
    expect(await page.title()).toContain(phrase)
    if (lang !== 'ko') await expect(page.locator('main')).not.toContainText(/[가-힣]/)
    await page.locator('.switchPreview button').last().click()
    await page.locator('.chartDemo .step').click()
    await expect(page.locator('.chartDemo .paperLegend')).toContainText('4')
    await page.locator('.guideLocale summary').click()
    await expect(page.locator('.guideLocale a:visible')).toHaveCount(5)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    expect(await page.evaluate(() => localStorage.getItem('dangalpi.language'))).toBe('ko')
  }
  await page.locator('a[hreflang=ja]').click()
  await expect(page).toHaveURL(/\/ja\/$/)
  await page.locator('.launch').click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja')
  await expect(page.locator('.welcomeSkip')).toBeVisible()
  await page.locator('.welcomeSkip').click()
  await expect(page.locator('.meter .actions .primary')).toHaveText('12段完了')
  expect(await page.evaluate(() => localStorage.getItem('dangalpi.language'))).toBe('ko')
  await page.locator('.openSettings').click()
  await page.locator('.languageChoice select').selectOption('es')
  await expect(page.locator('html')).toHaveAttribute('lang', 'es')
  expect(new URL(page.url()).searchParams.has('lang')).toBe(false)
})
test('localized guides and their examples also work from offline cache', async ({ page, context }) => {
  await openWorkspace(page, '/')
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await context.setOffline(true)
  await page.goto('/en/')
  await expect(page.locator('.textDemo')).toBeVisible()
  await page.locator('.guideLocale summary').click()
  await page.locator('a[hreflang="zh-Hans"]').click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-Hans')
  await page.locator('.guideTools a').first().click()
  await expect(page.locator('.gaugeForm')).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-Hans')
})
