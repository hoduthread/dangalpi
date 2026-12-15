import { openWorkspace } from './openWorkspace'
import { test, expect, type Browser, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'

test.skip(
  !process.env.VITE_GOOGLE_CLIENT_ID,
  'Build with a local test client ID to exercise the fake Drive.',
)
test.use({ serviceWorkers: 'block' })
function fakeDrive(browser: Browser) {
  const files: any[] = []
  const pending = new Map<string, any>()
  let deny = false
  let corrupt = false
  async function device() {
    const page = await browser.newPage({
      locale: 'ko-KR',
      viewport: { width: 390, height: 840 },
      serviceWorkers: 'block',
    })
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
      if (req.method() === 'PATCH' && !url.pathname.includes('/upload/')) {
        const file = files.find((f) => f.id === id)
        Object.assign(file.appProperties, req.postDataJSON().appProperties)
        return ok({ appProperties: file.appProperties })
      }
      if (req.method() === 'POST' || req.method() === 'PATCH') {
        const prior = req.method() === 'PATCH' ? files.find((f) => f.id === id) : undefined
        if (req.method() === 'PATCH') {
          expect(prior?.appProperties.auto).toBeTruthy()
          expect(req.postDataJSON().parents).toBeUndefined()
        }
        const meta = {
          ...prior,
          ...req.postDataJSON(),
          ownedByMe: true,
          id: prior?.id ?? 'item' + files.length,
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
        const index = files.findIndex((f) => f.id === meta.id)
        if (index >= 0) files.splice(index, 1)
        delete meta.bytes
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
    await openWorkspace(page, './')
    await expect(page.locator('.page canvas')).toBeVisible()
    return page
  }
  const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
  async function open(p: Page) {
    await btn(p, '설정 및 백업').click()
    await btn(p, '자동 동기화').click()
    await btn(p, 'Google 계정으로 연결').click()
    await expect(p.getByText('demo@example.com')).toBeVisible()
  }
  return { files, device, btn, open, deny: () => (deny = true), corrupt: (v: boolean) => (corrupt = v) }
}
test('two browsers transfer immutable progress, reuse the original, and retain local work on failure', async ({
  browser,
}) => {
  const { device, btn, files, open, deny, corrupt } = fakeDrive(browser)
  const a = await device()
  await a
    .getByLabel('도안 파일')
    .setInputFiles({ name: 'test.png', mimeType: 'image/png', buffer: readFileSync('public/icon-192.png') })
  await expect(a.locator('.first')).toBeVisible()
  await a.locator('.page').click({ position: { x: 120, y: 130 } })
  await expect(a.getByTestId('reading-line')).toBeVisible()
  await btn(a, '1단 완료').click()
  await expect(btn(a, '2단 완료')).toBeVisible()
  await btn(a, '붙임 메모').click()
  await a.locator('.page').click({ position: { x: 80, y: 110 } })
  await a.getByLabel('붙임 메모 내용').fill('배색 시작')
  await btn(a, '완료').click()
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
  await btn(a, '새 이름 즐겨찾기').click()
  await a.getByLabel('새 이름 작품 상태').selectOption('finished')
  await expect(a.getByLabel('새 이름 작품 상태')).toHaveValue('finished')
  await btn(a, '닫기').click()
  await btn(a, '설정 및 백업').click()
  await btn(a, '자동 동기화').click()
  await send.click()
  await expect(a.locator('.remoteList button')).toHaveCount(2)
  expect(files.filter((f) => f.appProperties.sha)).toHaveLength(1)
  const b = await device()
  await open(b)
  await b.locator('.remoteList button').filter({ hasText: '새 이름' }).click()
  corrupt(true)
  await btn(b, '사본으로 열기').click()
  await expect(b.getByRole('alert')).toContainText('원본이 바뀌어')
  corrupt(false)
  await btn(b, '사본으로 열기').click()
  await expect(b.locator('.bookName')).toContainText('새 이름')
  await expect(btn(b, '2단 완료')).toBeVisible()
  await expect(b.getByTestId('reading-line')).toBeVisible()
  await expect(b.locator('.noteRead')).toHaveText('배색 시작')
  await btn(b, '내 도안').click()
  await expect(b.locator('.libraryItem')).toHaveCount(2)
  await expect(btn(b, '새 이름 즐겨찾기')).toHaveAttribute('aria-pressed', 'true')
  await expect(b.getByLabel('새 이름 작품 상태')).toHaveValue('finished')
  await btn(b, '닫기').click()
  await btn(b, '설정 및 백업').click()
  await btn(b, '자동 동기화').click()
  await btn(b, '연결 해제').click()
  await expect(btn(b, 'Google 계정으로 연결')).toBeVisible()
  deny()
  await send.click()
  await expect(a.getByRole('alert')).toContainText('만료')
  await btn(a, '닫기').click()
  await expect(a.locator('.bookName')).toContainText('새 이름')
  await Promise.all([a.close(), b.close()])
})
test('sync preferences both ways and coalesce automatic saves per device, including offline edits', async ({
  browser,
}) => {
  const { device, btn, files, open } = fakeDrive(browser)
  const a = await device()
  await a.setViewportSize({ width: 1280, height: 820 })
  const settings = (p: Page) => p.getByRole('switch', { name: '화면 설정 동기화' })
  const autosave = (p: Page) => p.getByRole('switch', { name: '이 도안 자동 저장' })
  async function panel(p: Page) {
    await btn(p, '설정 및 백업').click()
    await btn(p, '자동 동기화').click()
    await expect(autosave(p)).toBeVisible()
  }
  const entries = () => files.filter((f) => f.appProperties.auto)
  const stored = (index = 0) => JSON.parse(entries()[index].bytes.toString()).book
  await btn(a, '좌우 바꾸기').click()
  await btn(a, '설정 및 백업').click()
  await a.getByLabel('단 완료 확인').selectOption('off')
  await btn(a, '화면 글꼴').click()
  await btn(a, '통통한').click()
  await btn(a, '학교안심 몽글몽글').click()
  await btn(a, '닫기').click()
  await open(a)
  await btn(a, '폴더 만들기').click()
  await expect(autosave(a)).toHaveAttribute('aria-checked', 'false')
  await settings(a).click()
  await expect
    .poll(() => files.find((f) => f.mimeType.includes('folder')).appProperties.font)
    .toBe('mongle')
  expect(entries()).toHaveLength(0)
  await autosave(a).click()
  await expect.poll(() => entries().length).toBe(1)
  const first = entries()[0].id
  await btn(a, '백업 및 복원').click()
  await expect(btn(a, '현재 도안 백업')).toBeVisible()
  await btn(a, '자동 동기화').click()
  await expect(autosave(a)).toHaveAttribute('aria-checked', 'true')
  await expect(settings(a)).toHaveAttribute('aria-checked', 'true')
  await btn(a, '닫기').click()
  await btn(a, '12단 완료').click()
  await btn(a, '13단 완료').click()
  await expect.poll(() => stored().regions[0].done, { timeout: 8500 }).toBe(13)
  expect(entries()).toHaveLength(1)
  expect(entries()[0].id).toBe(first)
  const b = await device()
  await open(b)
  await settings(b).click()
  await expect(b.locator('.app')).toHaveAttribute('data-font', 'mongle')
  await b.setViewportSize({ width: 1024, height: 768 })
  await expect(b.locator('main')).toHaveClass(/panelLeft/)
  await b.setViewportSize({ width: 390, height: 840 })
  await b.locator('.remoteList button').first().click()
  await btn(b, '사본으로 열기').click()
  await expect(btn(b, '14단 완료')).toBeVisible()
  await panel(b)
  await expect(autosave(b)).toHaveAttribute('aria-checked', 'false')
  await autosave(b).click()
  await expect.poll(() => entries().length).toBe(2)
  await btn(b, '닫기').click()
  await btn(b, '설정 및 백업').click()
  await expect(b.getByLabel('단 완료 확인')).toHaveValue('off')
  await b.getByLabel('단 완료 확인').selectOption('always')
  await btn(b, '닫기').click()
  await expect
    .poll(() => files.find((f) => f.mimeType.includes('folder')).appProperties.confirm)
    .toBe('always')
  await panel(a)
  await btn(a, 'Drive 새로고침').click()
  await expect(a.getByText('Drive 동기화 완료')).toBeVisible()
  await btn(a, '닫기').click()
  await btn(a, '설정 및 백업').click()
  await expect(a.getByLabel('단 완료 확인')).toHaveValue('always')
  await btn(a, '닫기').click()
  await a.context().setOffline(true)
  await btn(a, '14단 완료').click()
  await btn(a, '완료').click()
  await expect(btn(a, '15단 완료')).toBeVisible()
  await expect(a.locator('.saveStatus')).toContainText('Drive 대기')
  await a.context().setOffline(false)
  await expect.poll(() => stored().regions[0].done, { timeout: 8500 }).toBe(14)
  expect(entries()[0].id).toBe(first)
  expect(stored(1).regions[0].done).toBe(13)
  await a.reload()
  await expect(btn(a, '15단 완료')).toBeVisible()
  await open(a)
  await expect(autosave(a)).toHaveAttribute('aria-checked', 'true')
  await expect(settings(a)).toHaveAttribute('aria-checked', 'true')
  await expect(a.getByText('Drive 동기화 완료')).toBeVisible()
  await autosave(a).click()
  await expect(autosave(a)).toHaveAttribute('aria-checked', 'false')
  await btn(a, '닫기').click()
  await btn(a, '한 단 되돌리기').click()
  await expect(a.locator('.saveStatus')).toHaveText('기기에 저장됨')
  await panel(a)
  await btn(a, 'Drive 새로고침').click()
  await expect(a.getByText('Drive 동기화 완료')).toBeVisible()
  expect(stored().regions[0].done).toBe(14)
  await Promise.all([a.close(), b.close()])
})
test('automatic image progress leaves checkpoints untouched, recovers after failure and respects private folders', async ({
  browser,
}) => {
  const { device, btn, files, open } = fakeDrive(browser)
  const p = await device()
  const go = async () => {
    await btn(p, '설정 및 백업').click()
    await btn(p, '자동 동기화').click()
  }
  const autosave = p.getByRole('switch', { name: '이 도안 자동 저장' })
  await p.getByLabel('도안 파일').setInputFiles({
    name: 'original.png',
    mimeType: 'image/png',
    buffer: readFileSync('public/icon-192.png'),
  })
  await expect(p.locator('.first')).toBeVisible()
  await open(p)
  await btn(p, '폴더 만들기').click()
  await btn(p, '현재 도안 Drive에 저장').click()
  await expect(p.locator('.remoteList button')).toHaveCount(1)
  const checkpoint = files[0]
  const folder = files.find((f) => f.mimeType.includes('folder'))
  folder.shared = true
  await autosave.click()
  await expect(p.getByRole('alert')).toContainText('공유되지 않은')
  expect(files.filter((f) => f.appProperties.auto)).toHaveLength(0)
  folder.shared = false
  await btn(p, '다시 시도').click()
  await expect(p.getByText('Drive 동기화 완료')).toBeVisible()
  await expect(p.getByRole('alert')).toHaveCount(0)
  await btn(p, '닫기').click()
  await btn(p, '도안 관리').click()
  await p
    .getByRole('dialog', { name: '도안 관리' })
    .getByRole('button', { name: '메모', exact: true })
    .click()
  await p.locator('textarea[name=memo]').fill('오프라인 테스트')
  await btn(p, '저장').click()
  await expect
    .poll(() => JSON.parse(files[0].bytes.toString()).book.note, { timeout: 8500 })
    .toBe('오프라인 테스트')
  expect(JSON.parse(checkpoint.bytes.toString()).book.note).toBe('')
  expect(files.filter((f) => f.appProperties.sha)).toHaveLength(1)
  expect(files.filter((f) => f.appProperties.auto)).toHaveLength(1)
  await go()
  await btn(p, '저장 폴더 만들기').click()
  await p.getByLabel('내 드라이브에 새 폴더 만들기').fill('다른 폴더')
  await btn(p, '폴더 만들기').click()
  await expect(autosave).toHaveAttribute('aria-checked', 'false')
  await expect(p.locator('.remoteList button')).toHaveCount(0)
  await p.close()
})
