import { allowRapidRows, openSettings, openWorkspace } from './openWorkspace'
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
   initCodeClient(config){return {requestCode(){config.callback({code:'login-code'})}}},
   initTokenClient(config){return {requestAccessToken(options){
     window.loginPrompts = [...(window.loginPrompts || []), options.prompt]
     config.callback({access_token:'fake',scope:config.scope,expires_in:3600})
   }}},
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
    await openSettings(p)
    await btn(p, '자동 동기화').click()
    await btn(p, 'Google 계정으로 연결').click()
    await expect(p.getByText('demo@example.com')).toBeVisible()
  }
  return {
    files,
    device,
    btn,
    open,
    deny: (value = true) => (deny = value),
    corrupt: (v: boolean) => (corrupt = v),
  }
}
test('kit sync is opt-in and merges edits and removals between devices with one yarn photo', async ({
  browser,
}, info) => {
  const { device, btn, open, files, corrupt } = fakeDrive(browser)
  const a = await device()
  const b = await device()
  const kits = () => files.filter((f) => f.appProperties.dangalpi === 'kit-v1')
  const photos = () => files.filter((f) => f.appProperties.dangalpi === 'photo-v1')
  const toggle = (p: Page) => p.getByRole('switch', { name: '도구함 동기화' })
  const show = async (p: Page) => {
    await btn(p, '상단 메뉴').click()
    await btn(p, '뜨개 도구').click()
    await btn(p, '내 뜨개도구함').click()
    await btn(p, '실 보관함').click()
  }
  const refresh = async (p: Page) => {
    await openSettings(p)
    await btn(p, '자동 동기화').click()
    await btn(p, 'Drive 새로고침').click()
    await expect(p.getByText('Drive 동기화 완료')).toBeVisible()
    await btn(p, '닫기').click()
  }
  await show(a)
  await btn(a, '실 등록').click()
  await a.getByLabel('제품명').fill('겨울')
  await a.locator('.kitPhoto input[type=file]').setInputFiles('public/icon-192.png')
  await expect(a.locator('.kitPhoto img')).toBeVisible()
  await btn(a, '저장').click()
  await btn(a, '닫기').click()
  await open(a)
  await btn(a, '폴더 만들기').click()
  await expect(toggle(a)).toHaveAttribute('aria-checked', 'false')
  expect(kits()).toHaveLength(0)
  expect(photos()).toHaveLength(0)
  await toggle(a).click()
  await expect(a.getByText('Drive 동기화 완료')).toBeVisible()
  expect(kits()).toHaveLength(1)
  expect(photos()).toHaveLength(1)
  await a.screenshot({ path: info.outputPath('kit-drive.png') })
  await btn(a, '닫기').click()
  await open(b)
  await expect(toggle(b)).toHaveAttribute('aria-checked', 'false')
  corrupt(true)
  await toggle(b).click()
  await expect(b.getByText('도구함 동기화 실패 · 다시 시도할게요.')).toBeVisible()
  corrupt(false)
  await btn(b, 'Drive 새로고침').click()
  await expect(b.getByText('Drive 동기화 완료')).toBeVisible()
  await btn(b, '닫기').click()
  await show(b)
  await expect(b.locator('.kitItem img')).toBeVisible()
  await show(a)
  for (const [page, label] of [
    [a, '겨울 A'],
    [b, '겨울 B'],
  ] as const) {
    await page.context().setOffline(true)
    await btn(page, '수정').click()
    await page.getByLabel('제품명').fill(label)
    await btn(page, '저장').click()
    await expect(page.locator('.kitItem')).toContainText(label)
    await btn(page, '닫기').click()
  }
  await a.context().setOffline(false)
  await expect.poll(() => kits()[0].bytes.toString()).toContain('겨울 A')
  await b.context().setOffline(false)
  await expect.poll(() => kits().length).toBe(2)
  await refresh(a)
  await show(a)
  await expect(a.locator('.kitItem img')).toHaveCount(2)
  await a.locator('.kitItem').filter({ hasText: '겨울 A' }).getByRole('button', { name: '삭제' }).click()
  await btn(a, '삭제').click()
  await btn(a, '닫기').click()
  await expect
    .poll(() => JSON.parse(kits()[0].bytes.toString()).rows.filter((r: any) => !r.item).length)
    .toBe(1)
  await refresh(b)
  await show(b)
  await expect(b.locator('.kitItem')).toHaveCount(1)
  await expect(b.locator('.kitItem')).toContainText('겨울 B')
  expect(photos()).toHaveLength(1)
  await a.close()
  await b.close()
})
test('server opt-in restores a session after reopening and forgets on disconnect', async ({ browser }) => {
  test.skip(
    process.env.VITE_AUTH_ORIGIN !== 'https://auth.example.test',
    'Needs the isolated mock server environment',
  )
  const { device, btn } = fakeDrive(browser)
  const p = await device()
  const calls: string[] = []
  await p.route('https://auth.example.test/**', (r) => {
    const path = new URL(r.request().url()).pathname
    calls.push(path)
    expect(r.request().headers()['x-requested-with']).toBe('XmlHttpRequest')
    if (path === '/login') expect(r.request().postDataJSON()).toEqual({ code: 'login-code' })
    return r.fulfill({ json: { access_token: 'fake', expires_in: 3600, session: 'same-browser' } })
  })
  await openSettings(p)
  await btn(p, '자동 동기화').click()
  await p.getByRole('switch', { name: '이 기기에서 30일간 연결 유지' }).click()
  await btn(p, 'Google 계정으로 연결').click()
  await btn(p, '폴더 만들기').click()
  await p.getByRole('switch', { name: '이 도안 자동 저장' }).click()
  await btn(p, '닫기').click()
  await expect(p.locator('.saveStatus')).toHaveText('Drive 저장됨')
  await p.evaluate(() => sessionStorage.clear())
  await p.reload()
  await expect(p.locator('.saveStatus')).toHaveText('Drive 저장됨')
  await p.locator('.saveStatus').click()
  await btn(p, '연결 해제').click()
  await expect(btn(p, 'Google 계정으로 연결')).toBeVisible()
  expect(calls).toEqual(['/login', '/refresh', '/logout'])
  await p.close()
})
test('opt-in reload restores Drive, expires on 401 and reconnects from the mobile header', async ({
  browser,
}) => {
  const { device, open, btn, files, deny } = fakeDrive(browser)
  const p = await device()
  await allowRapidRows(p)
  const status = p.locator('header .saveStatus')
  await open(p)
  const remember = p.getByRole('switch', { name: '새로고침 후 연결 유지' })
  await expect(remember).toHaveAttribute('aria-checked', 'false')
  await remember.click()
  await btn(p, '폴더 만들기').click()
  await p.getByRole('switch', { name: '이 도안 자동 저장' }).click()
  await btn(p, '닫기').click()
  const stored = () =>
    JSON.parse(files.find((f) => f.appProperties.auto).bytes.toString()).book.regions[0].done
  await expect(status).toHaveText('Drive 저장됨')
  await expect(status).toBeVisible()
  const hasSession = () =>
    p.evaluate(() => Object.keys(sessionStorage).some((k) => k.startsWith('dangalpi:drive-session:')))
  await expect.poll(hasSession).toBe(true)
  expect(await p.evaluate(() => JSON.stringify([sessionStorage, localStorage]))).not.toMatch(
    /fake|demo@example/,
  )
  await p.reload()
  await expect(status).toHaveText('Drive 저장됨')
  expect(await p.evaluate(() => (window as any).loginPrompts)).toBeUndefined()
  deny()
  await btn(p, '12단 완료').click()
  await expect(status).toHaveText('Drive 재연결', { timeout: 7500 })
  expect(await hasSession()).toBe(false)
  expect(stored()).toBe(11)
  await btn(p, '13단 완료').click()
  deny(false)
  await p.waitForFunction(() => !!(window as any).google)
  await status.click()
  await expect(status).toHaveText('Drive 저장됨')
  expect(await p.evaluate(() => (window as any).loginPrompts)).toEqual([''])
  expect(stored()).toBe(13)
  expect(files.filter((f) => f.appProperties.auto)).toHaveLength(1)
  await status.click()
  await btn(p, '연결 해제').click()
  await expect(remember).toHaveAttribute('aria-checked', 'false')
  expect(await hasSession()).toBe(false)
  await p.reload()
  await expect(status).toHaveText('기기에 저장됨')
  await p.close()
})

test('offline reload keeps local progress, resumes on network return and respects turning resume off', async ({
  browser,
}) => {
  const { device, open, btn, files } = fakeDrive(browser)
  const p = await device()
  await open(p)
  await p.getByRole('switch', { name: '새로고침 후 연결 유지' }).click()
  await btn(p, '폴더 만들기').click()
  await p.getByRole('switch', { name: '이 도안 자동 저장' }).click()
  await btn(p, '닫기').click()
  const status = p.locator('.saveStatus')
  await expect(status).toHaveText('Drive 저장됨')
  // Serve the app shell normally but present an offline device to the sync hook.
  await p.addInitScript(() => {
    Object.defineProperty(navigator, 'onLine', { value: false, configurable: true })
  })
  await p.reload()
  await expect(status).toContainText('오프라인')
  await btn(p, '12단 완료').click()
  await expect(btn(p, '13단 완료')).toBeVisible()
  await p.evaluate(() => {
    Object.defineProperty(navigator, 'onLine', { value: true })
    dispatchEvent(new Event('online'))
  })
  await expect(status).toHaveText('Drive 저장됨')
  expect(JSON.parse(files.find((f) => f.appProperties.auto).bytes.toString()).book.regions[0].done).toBe(12)
  expect(await p.evaluate(() => (window as any).loginPrompts)).toBeUndefined()
  await status.click()
  await p.getByRole('switch', { name: '새로고침 후 연결 유지' }).click()
  expect(
    await p.evaluate(() =>
      Object.keys(sessionStorage).some((k) => k.startsWith('dangalpi:drive-session:')),
    ),
  ).toBe(false)
  await p.reload()
  await expect(status).toHaveText('Drive 재연결')
  await p.close()
})

test('an expired session never renews silently and cannot switch to a different folder', async ({
  browser,
}) => {
  const { device, open, btn, files } = fakeDrive(browser)
  const p = await device()
  await open(p)
  await p.getByRole('switch', { name: '새로고침 후 연결 유지' }).click()
  await btn(p, '폴더 만들기').click()
  await p.getByRole('switch', { name: '이 도안 자동 저장' }).click()
  await btn(p, '닫기').click()
  const status = p.locator('.saveStatus')
  await expect(status).toHaveText('Drive 저장됨')
  await p.addInitScript(() => {
    const now = Date.now()
    Date.now = () => now + 3600000
  })
  await p.reload()
  await expect(status).toHaveText('Drive 재연결')
  await p.waitForFunction(() => !!(window as any).google)
  expect(await p.evaluate(() => (window as any).loginPrompts)).toBeUndefined()
  files.find((f) => f.mimeType.includes('folder')).id = 'other'
  await status.click()
  await expect(p.getByLabel('Drive 저장 폴더')).toHaveValue('')
  await expect(p.getByRole('switch', { name: '이 도안 자동 저장' })).toHaveCount(0)
  await p.close()
})
test('a photo bundle syncs as one original with page position and bookmarks', async ({ browser }) => {
  const { device, btn, open, files } = fakeDrive(browser)
  const a = await device()
  const b = await device()
  try {
    await a.getByLabel('도안 사진').setInputFiles(['public/icon-192.png', 'public/icon-512.png'])
    await a.getByLabel('도안 이름', { exact: true }).fill('두 쪽 도안')
    await btn(a, '도안 열기').click()
    await btn(a, '다음 쪽').click()
    await expect(a.locator('.page canvas')).toHaveAttribute('width', '512')
    await btn(a, '페이지 보기 방식').click()
    await btn(a, '사진 스캔 보정').click()
    await btn(a, '왼쪽 위').press('ArrowRight')
    await btn(a, '왼쪽 아래').press('ArrowRight')
    await btn(a, '보정 미리보기').click()
    await btn(a, '적용').click()
    await expect(a.locator('.page canvas')).toHaveAttribute('width', '507')
    await btn(a, '책갈피').click()
    await a.locator('.page').click({ position: { x: 85, y: 95 } })
    await open(a)
    await btn(a, '폴더 만들기').click()
    await btn(a, '현재 도안 Drive에 저장').click()
    await expect(a.getByText('현재 기록을 따로 저장했어요.')).toBeVisible()
    const originals = files.filter((f) => f.appProperties.dangalpi === 'original-v1')
    expect(originals).toHaveLength(1)
    expect(originals[0].mimeType).toBe('application/zip')
    await open(b)
    await btn(b, '내 도안에서 이어 뜨기').click()
    await b.locator('.workBackups summary').click()
    await b.locator('.workBackups button').filter({ hasText: '두 쪽 도안' }).click()
    await btn(b, '사본으로 열기').click()
    await expect(btn(b, '쪽 선택')).toHaveText('2 / 2')
    await btn(b, '페이지 보기 방식').click()
    await expect(btn(b, '사진 스캔 보정')).toHaveAttribute('aria-pressed', 'true')
    await b.keyboard.press('Escape')
    await expect(b.locator('.page canvas')).toHaveAttribute('width', '507')
    await btn(b, '쪽 선택').click()
    await expect(btn(b, '2쪽')).toHaveAccessibleDescription(/책갈피/)
    await btn(b, '1쪽').click()
    await expect(b.locator('.page canvas')).toHaveAttribute('width', '192')
  } finally {
    await Promise.all([a.close(), b.close()])
  }
})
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
  await expect(a.getByText('현재 기록을 따로 저장했어요.')).toBeVisible()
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
  await openSettings(a)
  await btn(a, '자동 동기화').click()
  await send.click()
  await expect(a.getByText('현재 기록을 따로 저장했어요.')).toBeVisible()
  expect(files.filter((f) => f.appProperties.sha)).toHaveLength(1)
  const b = await device()
  await open(b)
  await btn(b, '내 도안에서 이어 뜨기').click()
  await b.locator('.workBackups summary').click()
  await expect(b.locator('.workBackups button')).toHaveCount(2)
  await b.locator('.workBackups button').filter({ hasText: '새 이름' }).click()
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
  await expect(btn(b, '새 이름 · 사본 즐겨찾기')).toHaveAttribute('aria-pressed', 'true')
  await expect(b.getByLabel('새 이름 · 사본 작품 상태')).toHaveValue('finished')
  await btn(b, '닫기').click()
  await openSettings(b)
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
    await openSettings(p)
    await btn(p, '자동 동기화').click()
    await expect(autosave(p)).toBeVisible()
  }
  const entries = () => files.filter((f) => f.appProperties.auto)
  const stored = (index = 0) => JSON.parse(entries()[index].bytes.toString()).book
  await btn(a, '좌우 바꾸기').click()
  await openSettings(a)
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
  await btn(b, '내 도안에서 이어 뜨기').click()
  await b.locator('.cloudWork').first().click()
  await btn(b, '사본으로 열기').click()
  await expect(btn(b, '14단 완료')).toBeVisible()
  await panel(b)
  await expect(autosave(b)).toHaveAttribute('aria-checked', 'false')
  await autosave(b).click()
  await expect.poll(() => entries().length).toBe(2)
  await btn(b, '닫기').click()
  await openSettings(b)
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
  await openSettings(a)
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
  await expect(a.locator('.saveStatus')).toHaveText('Drive 재연결')
  expect(await a.evaluate(() => !!(window as any).google)).toBe(false)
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
    await openSettings(p)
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
  await expect(p.getByText('현재 기록을 따로 저장했어요.')).toBeVisible()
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
  await btn(p, '내 도안에서 이어 뜨기').click()
  await expect(p.locator('.workBar')).toBeVisible()
  await expect(p.locator('.workBackups button')).toHaveCount(0)
  await p.close()
})
test('work photos sync once, survive copy and fail closed if the photo is corrupt', async ({ browser }) => {
  const { device, open, btn, files, corrupt } = fakeDrive(browser)
  const a = await device()
  await allowRapidRows(a)
  const add = async (p: Page, file: string) => {
    await btn(p, '상단 메뉴').click()
    await btn(p, '작업 로그').click()
    await btn(p, '기록 남기기').click()
    await p.getByLabel('작업 사진 선택').setInputFiles(file)
    await btn(p, '저장').click()
    await expect(p.locator('.logList .photoStrip img').first()).toBeVisible()
    await btn(p, '닫기').click()
  }
  await add(a, 'public/icon-512.png')
  await open(a)
  await btn(a, '폴더 만들기').click()
  await expect(a.getByRole('switch', { name: '이 도안 자동 저장' })).toContainText(
    'Google 계정의 저장 공간',
  )
  await expect(a.getByText(/기록에서 사진을 빼도 Drive 파일은 남아요/)).toBeVisible()
  await a.getByRole('switch', { name: '이 도안 자동 저장' }).click()
  await btn(a, '닫기').click()
  const saved = async (p: Page) =>
    expect(p.locator('header .saveStatus')).toHaveText('Drive 저장됨', { timeout: 10000 })
  await saved(a)
  const photos = () => files.filter((f) => f.appProperties.dangalpi === 'photo-v1')
  expect(photos()).toHaveLength(1)
  expect(photos()[0].mimeType).toBe('image/jpeg')
  const first = photos()[0]
  await btn(a, '12단 완료').click()
  await saved(a)
  expect(photos()).toHaveLength(1)
  expect(photos()[0]).toBe(first)
  const b = await device()
  await open(b)
  await btn(b, '내 도안에서 이어 뜨기').click()
  await b.locator('.cloudWork').click()
  corrupt(true)
  await btn(b, '이어서 뜨기').click()
  await expect(b.getByRole('alert')).toContainText('작업 사진')
  corrupt(false)
  await btn(b, '이어서 뜨기').click()
  await expect(btn(b, '13단 완료')).toBeVisible()
  await btn(b, '상단 메뉴').click()
  await btn(b, '작업 로그').click()
  await btn(b, '사진').click()
  await expect(b.locator('.photoGrid img')).toBeVisible()
  await btn(b, '닫기').click()
  await add(a, 'public/icon-192.png')
  await btn(a, '13단 완료').click()
  await saved(a)
  expect(photos()).toHaveLength(2)
  await b.evaluate(() => window.dispatchEvent(new Event('online')))
  await expect(btn(b, '14단 완료')).toBeVisible()
  await btn(b, '상단 메뉴').click()
  await btn(b, '작업 로그').click()
  await btn(b, '사진').click()
  await expect(b.locator('.photoGrid img')).toHaveCount(2)
  await Promise.all([a.close(), b.close()])
})
test('Continue carries a measured gauge and starting length to a second device', async ({ browser }) => {
  const { device, open, btn } = fakeDrive(browser)
  const a = await device()
  await btn(a, '도안 관리').click()
  await btn(a, '작품 정보').click()
  await a.getByLabel('실 이름').fill('Wool')
  await a.getByLabel('사용량').fill('155')
  await a.getByLabel('바늘 굵기').fill('4 mm')
  await a.getByLabel('바늘 브랜드').fill('KnitPro')
  await btn(a, '저장').click()
  await btn(a, '상단 메뉴').click()
  await btn(a, '뜨개 도구').click()
  await btn(a, '게이지 계산기').click()
  await a.getByLabel('세로 단수').fill('14')
  await a.getByLabel('잰 길이 (cm)').fill('5')
  await btn(a, '현재 작품에 적용').click()
  await btn(a, '차트').click()
  await btn(a, '길이 도달').click()
  await a.getByLabel('목표 길이 (cm)').fill('30')
  await a.getByLabel('시작 길이 (cm)').fill('12')
  await btn(a, '저장').click()
  await open(a)
  await btn(a, '폴더 만들기').click()
  await a.getByRole('switch', { name: '이 도안 자동 저장' }).click()
  await btn(a, '닫기').click()
  await expect(a.locator('.saveStatus')).toHaveText('Drive 저장됨')
  const b = await device()
  await open(b)
  await btn(b, '내 도안에서 이어 뜨기').click()
  await b.locator('.cloudWork').click()
  await btn(b, '이어서 뜨기').click()
  await expect(b.locator('.gaugeProgress')).toContainText('약 40단 남음')
  await expect(b.locator('.gaugeProgress')).toContainText('약 15.9cm')
  await btn(b, '도안 관리').click()
  await btn(b, '작품 정보').click()
  await expect(b.getByLabel('실 이름')).toHaveValue('Wool')
  await expect(b.getByLabel('바늘 굵기')).toHaveValue('4 mm')
  await expect(b.getByLabel('바늘 브랜드')).toHaveValue('KnitPro')
  await expect(b.locator('.usageTotal')).toContainText('155 g')
  await btn(b, '취소').click()
  await btn(b, '12단 완료').click()
  await expect(b.locator('.gaugeProgress')).toContainText('약 39단 남음')
  await Promise.all([a.close(), b.close()])
})
test('Continue links two devices, pulls a clean edit and preserves diverging work', async ({ browser }) => {
  const { device, open, btn, files } = fakeDrive(browser)
  const a = await device()
  await allowRapidRows(a)
  await open(a)
  await btn(a, '폴더 만들기').click()
  await a.getByRole('switch', { name: '이 도안 자동 저장' }).click()
  await btn(a, '닫기').click()
  const saved = async (p: Page) =>
    expect(p.locator('header .saveStatus')).toHaveText('Drive 저장됨', { timeout: 9000 })
  await saved(a)
  const b = await device()
  await open(b)
  await btn(b, '내 도안에서 이어 뜨기').click()
  await expect(b.locator('.cloudWork')).toHaveCount(1)
  await expect(b.locator('.shelfCard')).toHaveCount(0)
  await b.getByLabel('폴더 선택').selectOption({ index: 0 })
  await expect(b.locator('.cloudWork, .workBar')).toHaveCount(0)
  await expect(b.locator('.shelfCard')).toHaveCount(1)
  await b.getByLabel('폴더 선택').selectOption({ index: 1 })
  await b.getByLabel('도안 검색').fill('없는도안')
  await expect(b.locator('.shelfEmpty')).toContainText('일치하는 도안이 없어요.')
  await b.getByLabel('도안 검색').clear()
  await b.locator('.cloudWork').click()
  await btn(b, '이어서 뜨기').click()
  await btn(b, '12단 완료').click()
  await saved(b)
  const reload = (p: Page) => p.evaluate(() => window.dispatchEvent(new Event('online')))
  await reload(a)
  await expect(btn(a, '13단 완료')).toBeVisible()
  await btn(a, '내 도안').click()
  await expect(a.locator('.shelfCard')).toHaveCount(1)
  await expect(a.locator('.cloudWork')).toHaveCount(0)
  await a.getByLabel('폴더 선택').selectOption({ index: 1 })
  await a.locator('.cloudWork').click()
  await expect(a.locator('.workCard')).toContainText('이 기기')
  await btn(a, '이어서 뜨기').click()
  await expect(a.getByRole('dialog')).toHaveCount(0)
  await btn(a, '내 도안').click()
  await expect(a.locator('.shelfCard')).toHaveCount(1)
  await btn(a, '닫기').click()
  await a.context().setOffline(true)
  await btn(a, '13단 완료').click()
  await btn(b, '한 단 되돌리기').click()
  await saved(b)
  await a.context().setOffline(false)
  await btn(a, '두 기록 비교').click()
  await a.locator('.workActions').click()
  await expect(btn(a, '이 기기 기록 사용')).toBeVisible()
  await btn(a, 'Drive 기록 사용').click()
  await expect(btn(a, '12단 완료')).toBeVisible()
  await saved(a)
  await btn(a, '내 도안').click()
  await a.locator('.workActions').click()
  await a.locator('.workChoice summary').click()
  await expect(a.locator('.workChoice details button').first()).toContainText('13단 완료')
  expect(files.filter((f) => f.appProperties.auto)).toHaveLength(2)
  await Promise.all([a.close(), b.close()])
})
