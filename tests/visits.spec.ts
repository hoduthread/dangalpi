import { expect, test, type Request } from '@playwright/test'

test.use({ serviceWorkers: 'block' })

test('the production counter only sends public paths, screen size and a known source', async ({
  page,
  baseURL,
}) => {
  const code = process.env.VITE_GOATCOUNTER_CODE
  test.skip(!code, 'Build with VITE_GOATCOUNTER_CODE to exercise the counter')
  const hits: Request[] = []
  const origin = 'https://dangalpi.com'
  // Serve the local build at its production origin and block all external requests.
  await page.route('**/*', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin === origin) {
      const response = await route.fetch({ url: new URL(url.pathname, baseURL).href })
      return route.fulfill({ response })
    }
    if (url.hostname.endsWith('.goatcounter.com')) hits.push(request)
    return route.abort()
  })
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { value: false })
    if (location.hash === '#gpc') Object.defineProperty(navigator, 'globalPrivacyControl', { value: true })
    if (location.hash === '#dnt') Object.defineProperty(navigator, 'doNotTrack', { value: '1' })
  })
  await page.goto(origin + '/?pattern=private.pdf#notes', { referer: 'https://l.threads.com/user/private' })
  await expect(page.locator('#root > .app')).toBeAttached()
  await expect.poll(() => hits.length).toBe(1)
  const first = new URL(hits[0].url())
  expect(first.origin + first.pathname).toBe('https://' + code + '.goatcounter.com/count')
  expect(Object.fromEntries(first.searchParams)).toEqual({
    p: '/',
    s: expect.stringMatching(/^\d+,\d+,[\d.]+$/),
    r: 'https://threads.com',
  })
  expect(await hits[0].headerValue('referer')).toBeNull()
  expect(await hits[0].headerValue('cookie')).toBeNull()
  for (const path of [
    '/about.html',
    '/privacy.html',
    '/tools/gauge/',
    '/tools/units/',
    '/tools/shaping/',
  ]) {
    await page.goto(origin + path, { referer: 'https://private.example/notes' })
    await expect.poll(() => new URL(hits.at(-1)!.url()).searchParams.get('p')).toBe(path)
    expect(new URL(hits.at(-1)!.url()).searchParams.has('r')).toBe(false)
  }
  for (const hash of ['#gpc', '#dnt']) {
    await page.goto(origin + '/privacy.html?' + hash.slice(1) + hash)
    await expect(page.locator('#visits')).toBeVisible()
  }
  expect(hits).toHaveLength(6)
})

test('visit privacy notice keeps its policy link in all languages', async ({ page }) => {
  await page.goto('/privacy.html#visits')
  for (const lang of ['ko', 'en', 'ja', 'zh-Hans', 'es']) {
    await page.evaluate((locale) => localStorage.setItem('dangalpi.language', locale), lang)
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('lang', lang)
    const notice = page.locator('[data-copy="visitPrivacy"]')
    await expect(notice.locator('a')).toHaveAttribute('href', 'https://www.goatcounter.com/help/privacy')
    if (lang !== 'ko') await expect(notice).not.toContainText('개인정보')
  }
})
