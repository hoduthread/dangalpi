import { openSettings, openWorkspace } from './openWorkspace'
import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { preview } from 'vite'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

// Simulate deploying new builds without mutating the dist/ used by other tests.
async function releases(beforeProfile = false) {
  let version = 1
  const html = readFileSync('dist/index.html', 'utf8')
  const sw = readFileSync('dist/sw.js', 'utf8')
  const server = await preview({
    configFile: false,
    preview: { host: '127.0.0.1', port: 0, strictPort: true },
    plugins: [
      {
        name: 'releases',
        configurePreviewServer(server) {
          server.middlewares.use((req, res, next) => {
            res.setHeader('Cache-Control', 'no-store')
            if (req.url === '/sw.js') {
              res.setHeader('Content-Type', 'text/javascript')
              const source =
                beforeProfile && version === 1 ? sw.replace('"tools/profile/index.html",', '') : sw
              const build = source.replace(
                'const key = prefix +',
                "const key = prefix + '" + version + "-' +",
              )
              res.end(
                version === -1 ? build.replace('const assets = [', 'const assets = ["missing.js",') : build,
              )
            } else if (req.url === '/missing.js') {
              res.writeHead(503).end()
            } else if (req.url === '/' || req.url === '/index.html') {
              res.setHeader('Content-Type', 'text/html; charset=utf-8')
              res.end(html.replace('<body>', '<body data-version="' + version + '">'))
            } else next()
          })
        },
      },
    ],
  })
  return {
    origin: server.resolvedUrls!.local[0],
    publish: (next = 2) => {
      version = next
    },
    close: () => server.close(),
  }
}

async function start(p: Page, origin: string) {
  await openWorkspace(p, origin)
  await p.locator('.page canvas').waitFor()
  await p.waitForFunction(() => !!navigator.serviceWorker.controller)
  await expect(p.locator('.updateBanner')).toHaveCount(0)
  await expect(p.locator('body')).toHaveAttribute('data-version', '1')
}

test('a reader cached before a new tool was published lets the network serve it', async ({
  page,
  context,
}) => {
  const server = await releases(true)
  try {
    await start(page, server.origin)
    const url = server.origin + 'tools/profile/'
    expect(await page.evaluate(async (url) => !!(await caches.match(url + 'index.html')), url)).toBe(false)
    server.publish()
    const tab = await context.newPage()
    await tab.goto(url)
    await expect(tab.getByLabel('닉네임')).toBeVisible()
    await expect(page.locator('body')).toHaveAttribute('data-version', '1')
  } finally {
    await server.close()
  }
})

test('an incomplete download leaves the old offline version intact and can be retried', async ({
  page: p,
}) => {
  const server = await releases()
  try {
    await start(p, server.origin)
    server.publish(-1)
    await button(p, '설정 및 백업').click()
    await button(p, '업데이트 확인').click()
    await expect(p.getByText('업데이트하지 못했어요. 다시 시도해 주세요.')).toBeVisible()
    expect(await p.evaluate(async () => (await caches.keys()).length)).toBe(1)
    await expect(p.locator('.updateReady')).toHaveCount(0)
    server.publish()
    await button(p, '업데이트 확인').click()
    await expect(button(p, '새 버전이 준비됐어요')).toBeVisible({ timeout: 12000 })
    await button(p, '닫기').click()
    await button(p, '업데이트').click()
    await p.keyboard.press('Escape')
    await expect(p.locator('.updateBanner')).toHaveCount(0)
    await expect(p.locator('body')).toHaveAttribute('data-version', '1')
  } finally {
    await server.close()
  }
})

test('defer, keep knitting and update on request with the saved pattern available offline', async ({
  page: p,
  context,
}) => {
  const server = await releases()
  try {
    await start(p, server.origin)
    await button(p, '설정 및 백업').click()
    await button(p, '업데이트 확인').click()
    await expect(p.getByText('최신 버전이에요.')).toBeVisible()
    await button(p, '닫기').click()
    await button(p, '붙임 메모').click()
    await p.locator('.page').click({ position: { x: 250, y: 200 } })
    await p.getByLabel('붙임 메모 내용').fill('소매 2단 더')
    await button(p, '붙임 메모 접기').click()
    await button(p, '이동').click()
    await button(p, '도안 잠금').click()
    server.publish()
    await p.evaluate(async () => {
      await (await navigator.serviceWorker.ready).update()
    })
    await p.waitForFunction(async () => !!(await navigator.serviceWorker.ready).waiting)
    await expect(p.locator('.updateBanner')).toHaveCount(0)
    await button(p, '도안 잠금 해제').click()
    await expect(p.locator('.updateBanner')).toBeVisible()
    await p.setViewportSize({ width: 320, height: 720 })
    expect(await p.locator('.updateBanner').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    await button(p, '나중에').click()
    await button(p, '12단 완료').click()
    await expect(button(p, '13단 완료')).toBeVisible()
    await expect(p.locator('.updateBanner')).toHaveCount(0)
    await expect(p.locator('body')).toHaveAttribute('data-version', '1')
    await openSettings(p)
    await button(p, '새 버전이 준비됐어요').click()
    await context.setOffline(true)
    await button(p, '지금 업데이트').click()
    await expect(p.locator('body')).toHaveAttribute('data-version', '2', { timeout: 15000 })
    await expect(button(p, '13단 완료')).toBeVisible()
    await expect(p.locator('.updateBanner')).toHaveCount(0)
    await p.locator('.stickyTab').click()
    await expect(p.locator('.noteRead')).toHaveText('소매 2단 더')
  } finally {
    await server.close()
  }
})

test('manual check finds the new build, other tabs keep their drafts until they opt in', async ({
  page: p,
  context,
}) => {
  const server = await releases()
  try {
    await start(p, server.origin)
    const other = await context.newPage()
    await start(other, server.origin)
    await other.locator('.bookName').click()
    await other
      .locator('dialog button')
      .filter({ has: other.locator('svg.lucide-pencil') })
      .first()
      .click()
    const draft = other.locator('input[name=title]')
    await draft.fill('아직 편집 중')
    server.publish()
    await button(p, '설정 및 백업').click()
    await button(p, '업데이트 확인').click()
    await button(p, '새 버전이 준비됐어요').click()
    await button(p, '지금 업데이트').click()
    await expect(p.locator('body')).toHaveAttribute('data-version', '2', { timeout: 15000 })
    await expect(draft).toHaveValue('아직 편집 중')
    await expect(other.locator('body')).toHaveAttribute('data-version', '1')
    await other.keyboard.press('Escape')
    await button(other, '업데이트').click()
    await button(other, '지금 업데이트').click()
    await expect(other.locator('body')).toHaveAttribute('data-version', '2')
    await expect(other.locator('.updateBanner')).toHaveCount(0)
  } finally {
    await server.close()
  }
})
