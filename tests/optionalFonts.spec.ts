import { test, expect } from '@playwright/test'
import { openWorkspace } from './openWorkspace'

test('stopping and resuming a download skips saved fonts and preserves the current selection', async ({
  page: p,
}) => {
  const files: string[] = []
  p.on('request', (req) => {
    if (/\.woff2?$/.test(req.url()) && !req.url().includes('PretendardVariable')) files.push(req.url())
  })
  await openWorkspace(p, '/')
  await p.locator('.openSettings').click()
  await p.locator('.fontChoice').click()
  let release!: () => void
  const gate = new Promise<void>((res) => (release = res))
  await p.route('**/diary-*.woff2', async (route) => {
    await gate
    await route.continue()
  })
  const all = p.getByRole('button', { name: /전체 받기/ })
  await all.click()
  await p.getByRole('button', { name: /받기 중지/ }).click()
  release()
  await expect(p.locator('.fontStorage')).toContainText('글꼴 1개 저장됨')
  await all.click()
  await expect(p.locator('.fontStorage')).toContainText('모두 받았어요', { timeout: 25000 })
  expect(files).toHaveLength(54)
  expect(new Set(files).size).toBe(54)
  await expect(p.locator('.app')).toHaveAttribute('data-font', 'pretendard')
})

test('font files are opt-in, shared with cards offline, and removable', async ({ page: p, context }) => {
  const requests: string[] = []
  p.on('request', (r) => {
    if (/\.woff2?$/.test(r.url()) && !r.url().includes('PretendardVariable')) requests.push(r.url())
  })
  await p.setViewportSize({ width: 320, height: 740 })
  await openWorkspace(p, '/')
  await p.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await p.reload()
  const click = (name: string) => p.getByRole('button', { name, exact: true }).click()
  await click('설정 및 백업')
  await click('화면 글꼴')
  await p.getByLabel('글꼴 언어').selectOption('ja')
  await click('통통한')
  await expect(p.locator('.faceChoice')).toHaveCount(3)
  expect(await p.locator('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  expect(requests).toHaveLength(0)
  await click('글꼴 받기 Mochiy Pop One')
  await expect(p.locator('.app')).toHaveAttribute('data-font', 'pretendard')
  await click('Mochiy Pop One')
  await expect(p.locator('.app')).toHaveAttribute('data-font', 'mochiypopone')
  expect(requests).toHaveLength(1)
  await context.setOffline(true)
  await p.reload()
  await expect
    .poll(() =>
      p.evaluate(() =>
        Array.from(document.fonts).some((f) => f.family.includes('Mochiy') && f.status === 'loaded'),
      ),
    )
    .toBe(true)
  await p.goto('/tools/profile/')
  await click('디자인')
  const font = p.locator('#profileFont')
  await expect(font.locator('[value=mochiypopone]')).toContainText('✓')
  await font.selectOption('mochiypopone')
  await expect(p.locator('.cardButtons button').first()).toBeEnabled()
  await expect(font).toHaveValue('mochiypopone')
  expect(requests).toHaveLength(1)
  await font.selectOption('mali')
  await expect(p.locator('.fontStatus')).toContainText('연결을 확인')
  await expect(font).toHaveValue('mochiypopone')
  await p.goto('/')
  await click('설정 및 백업')
  await click('화면 글꼴')
  await click('기본 글꼴로')
  await click('화면 글꼴')
  await p.getByLabel('글꼴 언어').selectOption('ja')
  await click('통통한')
  await p.getByLabel('글꼴 미리보기 문구').fill('編み物')
  await expect(p.locator('.faceChoice span')).toHaveText('編み物')
  await click('기기에서 글꼴 삭제 Mochiy Pop One')
  await expect(p.getByRole('button', { name: '글꼴 받기 Mochiy Pop One' })).toBeVisible()
  expect(
    await p.evaluate(async () => (await (await caches.open('dangalpi-optional-fonts-v1')).keys()).length),
  ).toBe(0)
})

test('Saeeum falls back for blank Han characters and the Japanese long vowel', async ({ page: p }) => {
  await p.goto('/tools/profile/')
  await p.locator('.pc-tabs button').nth(1).click()
  await p.locator('#profileFont').selectOption('saeeum')
  await expect(p.locator('#profileFont option:checked')).toContainText('✓')
  const widths = await p.evaluate(async () => {
    await document.fonts.load('32px "Gangwon Saeeum"')
    const ctx = document.createElement('canvas').getContext('2d')!
    ctx.font = '32px "Gangwon Saeeum",sans-serif'
    return [...'編物段目ー'].map((c) => ctx.measureText(c).width)
  })
  expect(widths.every((w) => w > 0)).toBe(true)
})

test('optional card fonts load and follow locale ordering', async ({ page: p }) => {
  await p.goto('/tools/profile/')
  await p.locator('.pc-tabs button').nth(1).click()
  const select = p.locator('#profileFont')
  for (const [locale, first, ids] of [
    ['ja', 'zenmarugothic', ['zenmarugothic', 'mochiypopone', 'hachimarupop', 'yomogi']],
    ['zh-Hans', 'zcoolxiaowei', ['zcoolkuaile', 'wenkai', 'cheese', 'zcoolxiaowei']],
    ['es', 'nunito', ['mali', 'nunito', 'caveat', 'dynapuff']],
    ['en', 'nunito', ['fredoka', 'figtree', 'baloo2']],
    ['ko', 'diary', ['oksooni', 'katuri', 'saeeum', 'nanumsquareround', 'gaegu', 'dongle']],
  ] as const) {
    await p.locator('.pc-nav select').selectOption(locale)
    await expect(select.locator('optgroup option').first()).toHaveAttribute('value', first)
    for (const id of ids) {
      await select.selectOption(id)
      await expect(select.locator('option:checked')).toContainText('✓')
      await expect(select).toHaveValue(id)
      await expect(p.locator('.cardButtons button').first()).toBeEnabled()
    }
  }
})

test('recap waits for the font and ignores a replaced download', async ({ page: p }) => {
  await openWorkspace(p, '/')
  const click = (name: string) => p.getByRole('button', { name, exact: true }).click()
  await click('작업 로그')
  await click('뜨개 결산')
  const font = p.locator('#recapFont')
  const save = p.locator('.recap .primary')
  await expect(save).toBeEnabled()
  let release!: () => void
  const gate = new Promise<void>((res) => (release = res))
  await p.route('**/extra-yomogi-*.woff2', async (r) => {
    await gate
    await r.continue()
  })
  await font.selectOption('yomogi')
  await expect(save).toBeDisabled()
  await font.selectOption('fredoka')
  await expect(font.locator('option:checked')).toContainText('✓')
  await expect(save).toBeEnabled()
  release()
  await expect
    .poll(() =>
      p.evaluate(() =>
        Array.from(document.fonts).some((f) => f.family.includes('Yomogi') && f.status === 'loaded'),
      ),
    )
    .toBe(true)
  await expect(font).toHaveValue('fredoka')
})
