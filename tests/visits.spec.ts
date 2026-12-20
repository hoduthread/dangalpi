import { allowRapidRows } from './openWorkspace'
import { expect, test, type Request, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { PDFDocument } from 'pdf-lib'

test.use({ serviceWorkers: 'block' })

const code = process.env.VITE_GOATCOUNTER_CODE
const origin = 'https://dangalpi.com'
async function capture(page: Page, baseURL?: string) {
  test.skip(!code, 'Build with VITE_GOATCOUNTER_CODE to exercise the counter')
  const hits: Request[] = []
  // Serve the local build at its production origin and block all external requests.
  await page.context().route('**/*', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.origin === origin) {
      const response = await route.fetch({ url: new URL(url.pathname, baseURL).href })
      return route.fulfill({ response })
    }
    if (url.hostname.endsWith('.goatcounter.com')) hits.push(request)
    return route.abort()
  })
  await page.context().addInitScript(() => {
    Object.defineProperty(navigator, 'webdriver', { value: false })
    if (location.hash === '#gpc') Object.defineProperty(navigator, 'globalPrivacyControl', { value: true })
    if (location.hash === '#dnt') Object.defineProperty(navigator, 'doNotTrack', { value: '1' })
  })
  return { hits, names: () => hits.map((h) => new URL(h.url()).searchParams.get('p')) }
}

test('the production counter only sends public paths, screen size and a known source', async ({
  page,
  baseURL,
}) => {
  const { hits, names } = await capture(page, baseURL)
  await page.goto(origin + '/?pattern=private.pdf#notes', { referer: 'https://l.threads.com/user/private' })
  await expect(page.locator('#root > .app')).toBeAttached()
  await expect.poll(() => names().sort()).toEqual(['/', '체류-시작'])
  const first = new URL(hits[names().indexOf('/')].url())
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
  expect(hits).toHaveLength(7)
})

test('foreground milestones pause while hidden, offline or cached and fire only once', async ({
  page,
  baseURL,
}) => {
  const { names } = await capture(page, baseURL)
  await page.clock.install({ time: new Date(2026, 11, 19, 12) })
  await page.goto(origin)
  await expect.poll(names).toContain('체류-시작')
  const visibility = (visible: boolean) =>
    page.evaluate((v) => {
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        value: v ? 'visible' : 'hidden',
      })
      document.dispatchEvent(new Event('visibilitychange'))
    }, visible)
  await page.clock.runFor(17000)
  await visibility(false)
  await page.clock.fastForward(600000)
  await visibility(true)
  await page.clock.runFor(8000)
  expect(names()).not.toContain('체류-30초')
  await page.clock.runFor(6000)
  await expect.poll(names).toContain('체류-30초')
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })))
  await page.clock.fastForward(600000)
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })))
  await page.context().setOffline(true)
  await page.waitForFunction(() => !navigator.onLine)
  await page.clock.fastForward(600000)
  await page.context().setOffline(false)
  await page.waitForFunction(() => navigator.onLine)
  await page.clock.runFor(80000)
  expect(names()).not.toContain('체류-2분')
  await page.clock.runFor(12000)
  await expect.poll(names).toContain('체류-2분')
  expect(names().sort()).toEqual(['/', '체류-시작', '체류-30초', '체류-2분'].sort())
  await page.clock.runFor(7200000)
  await expect
    .poll(() => names().sort())
    .toEqual(
      [
        '/',
        '체류-시작',
        '체류-30초',
        '체류-2분',
        '체류-5분',
        '체류-15분',
        '체류-30분',
        '체류-60분',
        '체류-120분',
      ].sort(),
    )
})

test('new PDFs count once and cancelled imports and reopened files are ignored', async ({
  page,
  baseURL,
}) => {
  const { names } = await capture(page, baseURL)
  await page.goto(origin)
  await page.locator('.welcomeSkip').click()
  const doc = await PDFDocument.create()
  doc.addPage().drawText('Private pattern')
  const file = { name: 'private.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) }
  const input = page.getByLabel('도안 파일')
  await input.setInputFiles(file)
  await page.getByRole('button', { name: '취소', exact: true }).click()
  expect(names()).not.toContain('기능-도안추가-PDF')
  await input.setInputFiles(file)
  await page.getByRole('button', { name: '도안 열기', exact: true }).click()
  await expect.poll(names).toContain('기능-도안추가-PDF')
  await input.setInputFiles(file)
  await expect(page.getByText('저장된 도안을 이어서 열었어요.')).toBeVisible()
  expect(names().filter((n) => n === '기능-도안추가-PDF')).toHaveLength(1)
})

test('real work counts repeated uses, not demo rows or pattern details', async ({ page, baseURL }) => {
  const { hits, names } = await capture(page, baseURL)
  await page.goto(origin + '/?file=private#secret')
  await page.locator('.welcomeSkip').click()
  await allowRapidRows(page)
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await click('12단 완료')
  await page.getByLabel('도안 파일').setInputFiles({
    name: 'private-pattern.png',
    mimeType: 'image/png',
    buffer: readFileSync('public/icon-512.png'),
  })
  await expect(page.locator('.freeCounter')).toBeVisible()
  await page.locator('.page canvas').waitFor()
  await click('구간 지정')
  const r = (await page.locator('.page canvas').boundingBox())!
  await page.mouse.move(r.x + r.width * 0.2, r.y + r.height * 0.32)
  await page.mouse.down()
  await page.mouse.move(r.x + r.width * 0.8, r.y + r.height * 0.55, { steps: 7 })
  await page.mouse.up()
  await page.getByLabel('줄 수', { exact: true }).fill('4')
  await click('뜨기 시작')
  await click('집중 모드')
  await click('원문 보기')
  await click('형광펜')
  await page.locator('.page').click({ position: { x: 128, y: 132 } })
  await click('책갈피')
  await page.locator('.page').click({ position: { x: 124, y: 224 } })
  await click('1단 완료')
  await click('2단 완료')
  await click('붙임 메모')
  await page.locator('.page').click({ position: { x: 90, y: 100 } })
  await page.getByLabel('붙임 메모 내용').fill('private note')
  await click('완료')
  await click('작업 로그')
  await click('뜨개 결산')
  await page.getByLabel('카드 제목').fill('private title')
  const download = page.waitForEvent('download')
  await click('이미지 저장')
  await download
  await page.evaluate(() => {
    let first = true
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        async write() {
          if (first) {
            first = false
            throw Error('Denied')
          }
        },
      },
    })
  })
  await click('복사하기')
  await expect(page.locator('.recapPreview [role=alert]')).toBeVisible()
  await click('복사하기')
  await expect(page.getByText('복사 완료', { exact: true })).toBeVisible()
  const expected = [
    '체류-시작',
    '기능-도안추가-사진',
    '기능-구간추가',
    '기능-집중모드',
    '기능-형광펜',
    '기능-책갈피',
    '기능-단완료',
    '참여-첫단완료',
    '기능-단완료',
    '기능-붙임메모',
    '기능-결산열기',
    '기능-결산저장',
    '기능-결산복사',
  ]
  await expect.poll(() => names().sort()).toEqual(['/', ...expected].sort())
  for (const request of hits) {
    const url = new URL(request.url())
    expect(request.method()).toBe('GET')
    if (url.searchParams.get('p') !== '/')
      expect(Object.fromEntries(url.searchParams)).toEqual({ p: expect.any(String), e: '1', ns: '1' })
    expect(await request.headerValue('referer')).toBeNull()
    expect(await request.headerValue('cookie')).toBeNull()
  }
})

async function chartSurvey(page: Page, baseURL?: string, photo = false, suffix = '') {
  const counter = await capture(page, baseURL)
  await page.goto(origin + '/?pattern=secret' + suffix)
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await page.locator('.welcomeSkip').click()
  await allowRapidRows(page)
  const doc = await PDFDocument.create()
  const pg = doc.addPage([480, 480])
  for (let i = 96; i <= 384; i += 24) {
    pg.drawLine({ start: { x: i, y: 96 }, end: { x: i, y: 384 } })
    pg.drawLine({ start: { x: 96, y: i }, end: { x: 384, y: i } })
  }
  await page
    .getByLabel('도안 파일')
    .setInputFiles(
      photo
        ? { name: 'secret.png', mimeType: 'image/png', buffer: readFileSync('public/icon-512.png') }
        : { name: 'secret.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) },
    )
  if (!photo) await click('도안 열기')
  await expect(page.locator('.freeCounter')).toBeVisible()
  await page.locator('.page canvas').waitFor()
  await click('구간 지정')
  const box = (await page.locator('.page canvas').boundingBox())!
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.8, { steps: 6 })
  await page.mouse.up()
  await click('차트 ↑')
  await page.getByLabel('단수', { exact: true }).fill('12')
  await click('뜨기 시작')
  await click('1단 완료')
  await click('2단 완료')
  const panel = page.locator('.chartFeedback')
  await expect(panel).toHaveCount(0)
  const top = async () => (await page.locator('.meter .actions .primary').boundingBox())!.y
  const y = await top()
  await click('3단 완료')
  await expect(page.locator('.meter .actions .primary')).toContainText('4단 완료')
  const answers = () => counter.names().filter((n) => n?.startsWith('차트응답-'))
  return { ...counter, answers, panel, click, top, y }
}

async function expectVisibleChartRow(page: Page) {
  await expect
    .poll(async () => {
      const band = (await page.getByTestId('active-row').boundingBox())!
      const tools = (await page.locator('.toolbox').boundingBox())!
      return band.y + band.height < tools.y
    })
    .toBe(true)
  await expect(page.getByTestId('active-row')).toBeInViewport()
}

test('chart feedback sends one fixed reason only and stays dismissed across undo and reload', async ({
  page,
  baseURL,
}, info) => {
  await page.setViewportSize({ width: 375, height: 812 })
  const { answers, hits, click, panel, top, y } = await chartSurvey(page, baseURL)
  await expect(panel).toBeInViewport()
  expect(await top()).toBeCloseTo(y, 0)
  await page.screenshot({ path: info.outputPath('ask.png') })
  await page.getByRole('button', { name: '조금 밀려요' }).press('Space')
  await expect(panel.locator('.chartAnswers button')).toHaveCount(4)
  await expectVisibleChartRow(page)
  await expect(page.locator('.meter .actions .primary')).toContainText('4단 완료')
  expect(answers()).toEqual([])
  await page.screenshot({ path: info.outputPath('reasons.png') })
  await click('갈수록 밀려요')
  await expect(panel).toContainText('의견 고마워요!')
  await expect.poll(answers).toEqual(['차트응답-점점밀림'])
  const hit = hits.find((h) => new URL(h.url()).searchParams.get('p') === '차트응답-점점밀림')!
  expect(Object.fromEntries(new URL(hit.url()).searchParams)).toEqual({
    p: '차트응답-점점밀림',
    e: '1',
    ns: '1',
  })
  expect(await hit.headerValue('referer')).toBeNull()
  expect(await hit.headerValue('cookie')).toBeNull()
  expect(hit.postData()).toBeNull()
  await click('한 단 되돌리기')
  await click('3단 완료')
  await expect(page.locator('.saveStatus')).toHaveText('기기에 저장됨')
  await page.reload()
  await click('4단 완료')
  await page.waitForTimeout(1300)
  await expect(panel).toHaveCount(0)
  expect(answers()).toHaveLength(1)
})

test('closing chart feedback on a small phone leaves the row in place and sends nothing', async ({
  page,
  baseURL,
}, info) => {
  await page.setViewportSize({ width: 320, height: 640 })
  const { click, answers, panel, top, y } = await chartSurvey(page, baseURL)
  await expect(panel).toBeInViewport()
  await click('조금 밀려요')
  await expectVisibleChartRow(page)
  await page.screenshot({ path: info.outputPath('small.png') })
  expect(await top()).toBeCloseTo(y, 0)
  await click('질문 닫기')
  await click('4단 완료')
  await expect(panel).toHaveCount(0)
  expect(answers()).toEqual([])
})

test('photo chart feedback can be positive without blocking knitting', async ({ page, baseURL }, info) => {
  const { click, answers, panel } = await chartSurvey(page, baseURL, true)
  await expect(panel).toBeInViewport()
  await page.screenshot({ path: info.outputPath('desktop.png') })
  await click('4단 완료')
  await click('잘 맞아요')
  await expect.poll(answers).toEqual(['차트응답-잘맞음'])
  await click('5단 완료')
  await expect(panel).toHaveCount(0)
})

test('ignored chart feedback expires silently and cannot return on the next row', async ({
  page,
  baseURL,
}) => {
  await page.clock.install()
  const { click, answers, panel } = await chartSurvey(page, baseURL)
  await expect(panel).toBeVisible()
  await page.clock.fastForward(31000)
  await expect(panel).toHaveCount(0)
  await click('4단 완료')
  await page.clock.fastForward(2000)
  await expect(panel).toHaveCount(0)
  expect(answers()).toEqual([])
})

test('chart feedback follows the statistics opt-out even while open', async ({ page, baseURL }) => {
  const { panel, answers } = await chartSurvey(page, baseURL)
  await expect(panel).toBeVisible()
  const privacy = await page.context().newPage()
  await privacy.goto(origin + '/privacy.html')
  await privacy.locator('#statsChoice').uncheck()
  await expect(panel).toHaveCount(0)
  expect(answers()).toEqual([])
})

test('chart feedback skips browsers with tracking protection', async ({ page, baseURL }) => {
  const { panel, hits } = await chartSurvey(page, baseURL, false, '#gpc')
  await page.waitForTimeout(1300)
  await expect(panel).toHaveCount(0)
  expect(hits).toHaveLength(0)
})

test('Drive connection only counts a successful manual login, never credentials or email', async ({
  page,
  baseURL,
}) => {
  test.skip(!process.env.VITE_GOOGLE_CLIENT_ID, 'Requires a test Google client ID')
  const { hits, names } = await capture(page, baseURL)
  await page.route('https://accounts.google.com/**', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: `let first=true;window.google={accounts:{oauth2:{initTokenClient(config){return {requestAccessToken(){
      if(first){first=false;config.error_callback();return}
      config.callback({access_token:'fixture-token',scope:config.scope,expires_in:3600})
    }}}}}}`,
    }),
  )
  await page.route('https://www.googleapis.com/**', (route) =>
    route.fulfill({
      json: route.request().url().includes('/about?')
        ? { user: { emailAddress: 'private@example.org' } }
        : { files: [] },
    }),
  )
  await page.goto(origin)
  await page.locator('.welcomeSkip').click()
  await page.locator('.openSettings').click()
  await page.getByRole('button', { name: '자동 동기화', exact: true }).click()
  const login = page.getByRole('button', { name: 'Google 계정으로 연결' })
  await login.click()
  await expect(page.getByText('Google 연결을 취소했거나 팝업이 차단됐어요.')).toBeVisible()
  expect(names()).not.toContain('기능-Drive연결')
  await login.click()
  await expect(page.getByText('private@example.org')).toBeVisible()
  await expect.poll(() => names().sort()).toEqual(['/', '체류-시작', '기능-Drive연결'].sort())
  const event = hits[names().indexOf('기능-Drive연결')]
  expect(Object.fromEntries(new URL(event.url()).searchParams)).toEqual({
    p: '기능-Drive연결',
    e: '1',
    ns: '1',
  })
  expect(await event.headerValue('authorization')).toBeNull()
})

test('privacy settings apply to the open workspace and persist across reloads', async ({
  page,
  baseURL,
}) => {
  const { hits, names } = await capture(page, baseURL)
  await page.goto(origin)
  await page.locator('.welcomeSkip').click()
  await page.locator('.openSettings').click()
  await expect(page.getByLabel('이용 통계 보내기')).toHaveCount(0)
  const popup = page.waitForEvent('popup')
  await page.getByRole('link', { name: '개인정보 처리 안내' }).click()
  const privacy = await popup
  await privacy.getByRole('link', { name: '방문 통계 설정' }).click()
  const stats = privacy.getByLabel('이용 통계 보내기')
  await expect(stats).toBeInViewport()
  await expect(stats).toBeChecked()
  await expect.poll(() => names().sort()).toEqual(['/', '/privacy.html', '체류-시작'].sort())
  await stats.uncheck()
  await page.keyboard.press('Escape')
  await page.locator('header .logButton').click()
  await page.locator('.openRecap').click()
  await expect(page.locator('.recap canvas')).toBeVisible()
  expect(hits).toHaveLength(3)
  await page.reload()
  await privacy.reload()
  await expect(stats).not.toBeChecked()
  await page.locator('header .logButton').click()
  await page.locator('.openRecap').click()
  await expect(page.locator('.recap canvas')).toBeVisible()
  expect(hits).toHaveLength(3)
  await stats.check()
  await page.keyboard.press('Escape')
  await page.locator('.openRecap').click()
  await expect.poll(names).toContain('기능-결산열기')
})

test('browser privacy signals override the checkbox and suppress visits', async ({ page, baseURL }) => {
  const { hits } = await capture(page, baseURL)
  for (const hash of ['#gpc', '#dnt']) {
    await page.goto(origin + '/privacy.html?test=' + hash.slice(1) + hash)
    const stats = page.getByLabel('이용 통계 보내기')
    await expect(stats).toBeDisabled()
    await expect(stats).not.toBeChecked()
    await expect(page.locator('#statsHint')).toContainText('추적 방지')
  }
  expect(hits).toHaveLength(0)
})

test('privacy tabs stay in sync and a failed write cannot show a saved opt out', async ({
  page,
  context,
}) => {
  const other = await context.newPage()
  await Promise.all([page.goto('/privacy.html'), other.goto('/privacy.html')])
  const stats = page.locator('#statsChoice')
  await stats.uncheck()
  await expect(other.locator('#statsChoice')).not.toBeChecked()
  await other.locator('#statsChoice').check()
  await expect(stats).toBeChecked()
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw Error('blocked')
    }
  })
  await stats.click()
  await expect(stats).toBeChecked()
  await expect(page.locator('#statsHint')).toContainText('저장하지 못했어요')
})

test('visit privacy notice keeps its policy link in all languages', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/privacy.html#visits')
  for (const lang of ['ko', 'en', 'ja', 'zh-Hans', 'es']) {
    await page.evaluate((locale) => localStorage.setItem('dangalpi.language', locale), lang)
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('lang', lang)
    const notice = page.locator('[data-copy="visitPrivacy"]')
    const usage = page.locator('[data-copy="usageData"]')
    await page.locator('a[href="#statsChoice"]').click()
    await expect(page.locator('#statsChoice')).toBeInViewport()
    if (lang !== 'ko') await expect(page.locator('.statsChoice')).not.toContainText(/[가-힣]/)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await expect(usage).toContainText('GoatCounter')
    const survey = page.locator('[data-copy="chartFeedbackData"]')
    await expect(survey).toContainText('GoatCounter')
    if (lang !== 'ko') await expect(survey).not.toContainText(/[가-힣]/)
    if (lang !== 'ko') await expect(usage).not.toContainText(/[가-힣]/)
    await expect(notice.locator('a')).toHaveAttribute('href', 'https://www.goatcounter.com/help/privacy')
    if (lang !== 'ko') await expect(notice).not.toContainText('개인정보')
  }
})
