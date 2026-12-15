import { test, expect, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'

test.skip(
  !process.env.VITE_GOOGLE_CLIENT_ID,
  'Build with a local test client ID to exercise the fake Drive.',
)
test.use({ serviceWorkers: 'block' })
test('two browsers transfer immutable progress, reuse the original, and retain local work on failure', async ({
  browser,
}) => {
  const files: any[] = []
  const pending = new Map<string, any>()
  let deny = false
  let corrupt = false
  async function device() {
    const page = await browser.newPage({ viewport: { width: 390, height: 840 }, serviceWorkers: 'block' })
    await page.route('https://accounts.google.com/**', (r) =>
      r.fulfill({
        contentType: 'application/javascript',
        body: `
 window.google={accounts:{oauth2:{
   initTokenClient(config){return {requestAccessToken(){config.callback({access_token:'fake',scope:config.scope,expires_in:3600})}}},
   revoke(t,cb){cb({successful:true})}
 }}}
 `,
      }),
    )
    await page.route('https://www.googleapis.com/**', async (r) => {
      const req = r.request(),
        url = new URL(req.url()),
        id = url.pathname.split('/').at(-1)!
      expect(req.headers().authorization).toBe('Bearer fake')
      const ok = (json: any) => r.fulfill({ json })
      if (deny) return r.fulfill({ status: 401 })
      if (id === 'about') return ok({ user: { emailAddress: 'demo@example.com' } })
      if (req.method() === 'POST') {
        const meta = {
          ...req.postDataJSON(),
          ownedByMe: true,
          id: 'item' + files.length,
          modifiedTime: new Date().toISOString(),
        }
        if (!url.pathname.includes('/upload/')) {
          files.push(meta)
          return ok(meta)
        }
        pending.set(meta.id, meta)
        return r.fulfill({
          headers: {
            Location: 'https://www.googleapis.com/upload/drive/v3/files/' + meta.id,
            'Access-Control-Expose-Headers': 'Location',
          },
        })
      }
      if (req.method() === 'PUT') {
        const meta = pending.get(id)
        files.unshift({ ...meta, bytes: req.postDataBuffer() })
        return ok(meta)
      }
      if (id === 'files') {
        const q = url.searchParams.get('q')!
        return ok({
          files: files
            .filter(
              (f) =>
                q.includes("'" + f.appProperties.dangalpi + "'") &&
                (!f.parents || q.includes("'" + f.parents[0] + "'")),
            )
            .map(({ bytes, ...meta }) => meta),
        })
      }
      const f = files.find((f) => f.id === id)
      if (url.searchParams.has('alt'))
        return r.fulfill({
          body: corrupt && f.appProperties.sha ? Buffer.from('broken') : f.bytes,
          contentType: f.mimeType,
        })
      return ok(f)
    })
    await page.goto('./')
    await expect(page.locator('.page canvas')).toBeVisible()
    return page
  }
  const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
  async function open(p: Page) {
    await btn(p, '내 도안').click()
    await btn(p, '다른 기기에서 이어 뜨기').click()
    await btn(p, 'Google 계정으로 연결').click()
    await expect(p.getByText('demo@example.com')).toBeVisible()
  }
  const a = await device()
  await a
    .getByLabel('도안 파일')
    .setInputFiles({ name: 'test.png', mimeType: 'image/png', buffer: readFileSync('public/icon-192.png') })
  await expect(a.locator('.first')).toBeVisible()
  await open(a)
  expect(files).toHaveLength(0)
  await btn(a, '폴더 만들기').click()
  const send = btn(a, '현재 도안 Drive에 저장')
  await send.click()
  await expect(a.locator('.remoteList button')).toHaveCount(1)
  await btn(a, '닫기').click()
  await btn(a, '도안 관리').click()
  await btn(a, '이름 변경').click()
  await a.locator('input[name=title]').fill('새 이름')
  await btn(a, '저장').click()
  await btn(a, '내 도안').click()
  await btn(a, '다른 기기에서 이어 뜨기').click()
  await send.click()
  await expect(a.locator('.remoteList button')).toHaveCount(2)
  expect(files.filter((f) => f.appProperties.sha)).toHaveLength(1)
  const b = await device()
  await open(b)
  await b.locator('.remoteList button').filter({ hasText: '새 이름' }).click()
  corrupt = true
  await btn(b, '사본으로 열기').click()
  await expect(b.getByRole('alert')).toContainText('원본이 바뀌어')
  corrupt = false
  await btn(b, '사본으로 열기').click()
  await expect(b.locator('.bookName')).toContainText('새 이름')
  await btn(b, '내 도안').click()
  await expect(b.locator('.libraryItem')).toHaveCount(2)
  await btn(b, '다른 기기에서 이어 뜨기').click()
  await btn(b, '연결 해제').click()
  await expect(btn(b, 'Google 계정으로 연결')).toBeVisible()
  deny = true
  await send.click()
  await expect(a.getByRole('alert')).toContainText('만료')
  await btn(a, '닫기').click()
  await expect(a.locator('.bookName')).toContainText('새 이름')
  await Promise.all([a.close(), b.close()])
})
