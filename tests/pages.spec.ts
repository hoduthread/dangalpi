import { test, expect } from '@playwright/test'
import { preview } from 'vite'
test('Pages subpath loads and reopens offline without requesting root assets', async ({
  page,
  context,
}) => {
  const server = await preview({
    configFile: false,
    base: '/knitting-companion/',
    preview: { host: '127.0.0.1', port: 4174, strictPort: true },
  })
  try {
    const base = 'http://127.0.0.1:4174/knitting-companion/'
    const stray: string[] = []
    page.on('request', (r) => {
      if (r.url().startsWith('http') && !r.url().startsWith(base)) stray.push(r.url())
    })
    await page.goto(base)
    await expect(page).toHaveTitle('단갈피 · 도안 작업실')
    await expect(page.locator('.brand')).toContainText('단갈피')
    const manifest = await page.request.get(base + 'manifest.webmanifest')
    expect((await manifest.json()).short_name).toBe('단갈피')
    await expect(page.locator('.page canvas')).toBeVisible()
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready
    })
    await context.setOffline(true)
    await page.reload()
    await expect(page.locator('.page canvas')).toBeVisible()
    await page.getByLabel('도안 파일').setInputFiles('public/icon-512.png')
    await expect(page.locator('.first')).toBeVisible()
    expect(stray).toEqual([])
  } finally {
    await server.close()
  }
})
