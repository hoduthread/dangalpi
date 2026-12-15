import { openWorkspace } from './openWorkspace'
import { test, expect } from '@playwright/test'
import { preview } from 'vite'
test('dangalpi reuses both previous Pages paths and reopens offline', async ({ page, context }) => {
  const serve = (base: string) =>
    preview({
      configFile: false,
      base,
      preview: { host: '127.0.0.1', port: 4174, strictPort: true },
    })
  const origin = 'http://127.0.0.1:4174'
  const old = await serve('/knitting-companion/')
  try {
    await openWorkspace(page, origin + '/knitting-companion/')
    await page.getByRole('button', { name: '12단 완료' }).click()
    await expect(page.getByRole('button', { name: '13단 완료' })).toBeVisible()
    await expect(page.locator('.saveStatus')).toHaveText('기기에 저장됨')
    await page.goto('about:blank')
  } finally {
    await old.close()
  }
  const capitalized = await serve('/Dangalpi/')
  try {
    await page.goto(origin + '/Dangalpi/')
    await expect(page.getByRole('button', { name: '13단 완료' })).toBeVisible()
    await page.getByLabel('도안 파일').setInputFiles('public/icon-192.png')
    await expect(page.locator('.first')).toBeVisible()
    await page.getByRole('button', { name: '체크', exact: true }).click()
    await page.locator('.page').click({ position: { x: 230, y: 230 } })
    await expect(page.locator('.marks circle')).toHaveCount(1)
    await expect(page.locator('.saveStatus')).toHaveText('기기에 저장됨')
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready
    })
    await page.goto('about:blank')
  } finally {
    await capitalized.close()
  }
  const server = await serve('/dangalpi/')
  try {
    const base = origin + '/dangalpi/'
    const stray: string[] = []
    page.on('request', (r) => {
      if (r.url().startsWith('http') && !r.url().startsWith(base)) stray.push(r.url())
    })
    await page.goto(base)
    await expect(page).toHaveTitle('단갈피 · 무료 뜨개 도안 리더와 뜨개 계산기')
    await expect(page.locator('.brand')).toContainText('단갈피')
    const manifest = await page.request.get(base + 'manifest.webmanifest')
    expect((await manifest.json()).short_name).toBe('단갈피')
    await expect(page.locator('.page canvas')).toBeVisible()
    await expect(page.locator('.bookName')).toContainText('icon-192')
    await expect(page.locator('.marks circle')).toHaveCount(1)
    await page.getByRole('button', { name: '내 도안', exact: true }).click()
    await page.locator('.libraryItem').filter({ hasText: '모스 스웨터' }).click()
    await expect(page.getByRole('button', { name: '13단 완료' })).toBeVisible()
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready
    })
    await context.setOffline(true)
    await page.reload()
    await expect(page.locator('.page canvas')).toBeVisible()
    await expect(page.getByRole('button', { name: '13단 완료' })).toBeVisible()
    await page.getByLabel('도안 파일').setInputFiles('public/icon-512.png')
    await expect(page.locator('.first')).toBeVisible()
    expect(stray).toEqual([])
  } finally {
    await server.close()
  }
})
