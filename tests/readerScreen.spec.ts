import { test, expect, type Page } from '@playwright/test'
import { openWorkspace } from './openWorkspace'
const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const click = (p: Page, name: string) => button(p, name).click()

test('F11 hint expires without blocking reading and clears on exit', async ({ page: p }, info) => {
  await p.clock.install()
  await openWorkspace(p, '/')
  const hint = p.locator('.screenHint')
  await click(p, '전체화면')
  await expect(hint).toHaveText('F11을 누르면 더 넓게 볼 수 있어요!')
  await expect(hint).toHaveCSS('pointer-events', 'none')
  await p.screenshot({ path: info.outputPath('shortcut.png') })
  await p.clock.fastForward(3100)
  await expect(hint).toHaveCount(0)
  await expect(p.locator('.fullDock')).toBeVisible()
  await click(p, '전체화면 종료')
  await click(p, '전체화면')
  await expect(hint).toBeVisible()
  await p.keyboard.press('Escape')
  await expect(hint).toHaveCount(0)
})

test('touch devices and Macs skip the F11 hint', async ({ browser }) => {
  for (const device of [
    { hasTouch: true },
    { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)' },
  ]) {
    const p = await browser.newPage({ locale: 'ko-KR', viewport: { width: 1024, height: 768 }, ...device })
    try {
      await openWorkspace(p, '/')
      await click(p, '전체화면')
      await expect(p.locator('.fullDock')).toBeVisible()
      await expect(p.locator('.screenHint')).toHaveCount(0)
    } finally {
      await p.close()
    }
  }
})

test('browser fullscreen restores the previous layout and the reader never takes over F11', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 1180, height: 820 })
  await openWorkspace(p, '/')
  const dock = p.locator('.fullDock')
  // Change Chrome's window state directly. Synthetic key events do not invoke F11.
  const cdp = await p.context().newCDPSession(p)
  const { windowId } = await cdp.send('Browser.getWindowForTarget')
  const native = () => p.evaluate(() => matchMedia('(display-mode: fullscreen)').matches)
  async function setWindow(windowState: 'normal' | 'fullscreen') {
    await cdp.send('Browser.setWindowBounds', { windowId, bounds: { windowState } })
    await expect.poll(native).toBe(windowState === 'fullscreen')
  }
  const enter = () => setWindow('fullscreen')
  const exit = () => setWindow('normal')
  await click(p, '전체화면')
  expect(await native()).toBe(false)
  await enter()
  await expect(p.locator('.screenHint')).toHaveCount(0)
  await p.setViewportSize({ width: 1600, height: 960 })
  await expect.poll(async () => (await p.locator('.page').boundingBox())!.width).toBeGreaterThan(1500)
  await expect(p.getByTestId('active-row')).toBeInViewport({ ratio: 0.98 })
  await click(p, '12단 완료')
  await exit()
  await p.setViewportSize({ width: 1180, height: 820 })
  await expect(dock).toBeVisible()
  await expect(button(p, '13단 완료')).toBeVisible()
  await click(p, '전체화면 종료')
  await enter()
  await expect(dock).toBeVisible()
  await expect(p.locator('.screenHint')).toHaveCount(0)
  await exit()
  await expect(dock).toHaveCount(0)
  await enter()
  await expect(dock).toBeVisible()
  await click(p, '전체화면 종료')
  expect(await native()).toBe(true)
  await exit()
  await expect(dock).toHaveCount(0)
  await expect(button(p, '13단 완료')).toBeVisible()
})

test('full screen widens the chart and preserves focus, annotations, row confirmation and undo', async ({
  page: p,
}, info) => {
  await p.setViewportSize({ width: 1180, height: 820 })
  await openWorkspace(p, '/')
  const chart = p.locator('.page').first()
  const initial = (await chart.boundingBox())!.width
  await click(p, '전체화면')
  expect(await p.evaluate(() => document.fullscreenElement === null)).toBe(true)
  await expect(p.locator('header')).toBeHidden()
  await expect(p.locator('.progressPane')).toHaveCount(0)
  await expect.poll(async () => (await chart.boundingBox())!.width).toBeGreaterThan(initial * 1.5)
  await expect(p.getByTestId('active-row')).toBeInViewport({ ratio: 0.98 })
  await expect(p.locator('.toolbox')).toHaveCount(0)
  await expect(p.locator('.dockCount')).toContainText('12단 / 24')
  await p.screenshot({ path: info.outputPath('wide.png') })
  await click(p, '도구 모음 펼치기')
  await click(p, '형광펜')
  await p.getByTestId('active-row').click({ force: true })
  await expect(p.locator('.marks rect')).toHaveCount(1)
  await click(p, '도구 모음 접기')
  await expect(p.locator('.palette')).toHaveCount(0)
  await click(p, '집중 모드')
  await click(p, '1줄')
  await p.keyboard.press('Space')
  await expect(p.locator('.advanceSummary')).toContainText('12단 완료')
  await p.keyboard.press('Space')
  await expect(button(p, '13단 완료')).toBeVisible()
  await click(p, '한 단 되돌리기')
  await expect(button(p, '12단 완료')).toBeVisible()
  await click(p, '전체화면 종료')
  await expect(p.locator('.fullDock')).toHaveCount(0)
  await expect(button(p, '원문 보기')).toBeVisible()
  await click(p, '원문 보기')
  await expect(p.locator('.marks rect')).toHaveCount(1)
  await expect(p.locator('header')).toBeVisible()
})
test('window view keeps pan and zoom, handles Escape without dismissing focus or a confirmation by mistake', async ({
  page: p,
}) => {
  await openWorkspace(p, '/')
  const view = p.locator('.paperScroll')
  const pos = () => view.evaluate((e) => [e.scrollLeft, e.scrollTop])
  for (let i = 0; i < 6; i++) await click(p, '확대')
  await view.evaluate((e) => e.scrollTo(152, 463))
  await expect.poll(pos).toEqual([152, 463])
  await click(p, '전체화면')
  await expect(p.locator('.fullDock')).toBeVisible()
  await expect(p.locator('.zoom')).toContainText('160%')
  await click(p, '전체화면 종료')
  await expect
    .poll(async () => Math.max(...(await pos()).map((v, i) => Math.abs(v - [152, 463][i]))))
    .toBeLessThan(3)
  await click(p, '집중 모드')
  await click(p, '축소')
  await click(p, '전체화면')
  await p.keyboard.press('Space')
  await expect(p.locator('.advanceSummary')).toBeVisible()
  await p.keyboard.press('Escape')
  await expect(p.locator('.advanceSummary')).toHaveCount(0)
  await expect(p.locator('.fullDock')).toBeVisible()
  await p.keyboard.press('Escape')
  await expect(p.locator('.fullDock')).toHaveCount(0)
  await expect(button(p, '원문 보기')).toBeVisible()
  await expect(p.locator('.zoom')).toContainText('90%')
  await click(p, '원문 보기')
  await expect(p.locator('.zoom')).toContainText('160%')
  await expect(button(p, '12단 완료')).toBeVisible()
})
test('small photo reader with lock, pages and tools remains operable in every language', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 320, height: 660 })
  await openWorkspace(p, '/')
  await p.getByLabel('도안 사진').setInputFiles(['public/icon-192.png', 'public/icon-512.png'])
  await click(p, '도안 열기')
  await click(p, '페이지 보기 방식')
  await click(p, '전체화면')
  await click(p, '다음 쪽')
  await expect(p.locator('.page canvas')).toHaveAttribute('width', '512')
  await click(p, '도안 잠금')
  await click(p, '1단 완료')
  await click(p, '도안 잠금 해제')
  await click(p, '도구 모음 펼치기')
  await expect(button(p, '형광펜')).toBeInViewport()
  await click(p, '전체화면 종료')
  await expect(button(p, '2단 완료')).toBeVisible()
  for (const lang of ['ko', 'ja', 'zh-Hans', 'es', 'en']) {
    await p.evaluate((lang) => localStorage.setItem('dangalpi.language', lang), lang)
    await p.reload()
    const toggle = p.locator('.readerBar > .readerActions > .screenToggle')
    if ((p.viewportSize()?.width ?? 0) <= 660) {
      await p.locator('.pdfLayout > button').click()
      await p.locator('.viewExtras .screenToggle').click()
    } else await toggle.click()
    for (const width of [320, 390, 820, 1024, 1180]) {
      await p.setViewportSize({ width, height: 700 })
      await expect(toggle).toBeInViewport({ ratio: 0.98 })
      expect(
        await p
          .locator('.readerBar,.fullDock')
          .evaluateAll((els) => els.every((el) => el.clientWidth >= el.scrollWidth - 1)),
      ).toBe(true)
      await expect(p.locator('.fullDock .primary')).toBeInViewport({ ratio: 0.99 })
    }
    await toggle.click()
    await expect(p.locator('header')).toBeVisible()
  }
})
test('typed patterns support full screen and keep the active piece', async ({ page: p }) => {
  await openWorkspace(p, '/')
  for (const name of [
    '도안 추가',
    '글 도안 입력',
    '예시 불러오기',
    '해석 결과 검토',
    '확정하고 시작',
    '전체화면',
    '코잡기 완료',
    '1단 완료',
  ])
    await click(p, name)
  await expect(p.locator('.fullDock .primary')).toHaveText('2단 완료')
  await click(p, '전체화면 종료')
  await expect(button(p, '2단 완료')).toBeVisible()
})
