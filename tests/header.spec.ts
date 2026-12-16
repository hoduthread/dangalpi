import { expect, test } from '@playwright/test'
import { openWorkspace } from './openWorkspace'

test('header plays, pauses and resumes the work log timer without opening a dialog or advancing rows', async ({
  page,
}) => {
  await page.clock.install({ time: new Date(2026, 9, 8, 12) })
  await openWorkspace(page, '/')
  const btn = (name: string) => page.getByRole('button', { name, exact: true })
  const log = btn('작업 로그')
  await btn('타이머 시작').click()
  await expect(page.locator('dialog[open]')).toHaveCount(0)
  await expect(btn('타이머 일시정지')).toBeVisible()
  await page.clock.fastForward(65000)
  await expect(log).toContainText('00:01:0')
  await btn('타이머 일시정지').click()
  const paused = await log.innerText()
  await page.clock.fastForward(90000)
  await expect(log).toHaveText(paused)
  await page.reload()
  await expect(log).toHaveText(paused)
  await btn('타이머 재개').press('Space')
  await expect(btn('타이머 일시정지')).toBeVisible()
  await page.clock.fastForward(60000)
  await expect(log).toContainText('00:02:0')
  await btn('타이머 일시정지').press('Enter')
  await expect(btn('12단 완료')).toBeVisible()
  await expect(page.locator('dialog[open]')).toHaveCount(0)
  await log.click()
  await expect(page.locator('.timerFace strong')).toHaveText(/^00:02:0/)
  await btn('재개').click()
  await btn('닫기').click()
  await expect(btn('타이머 일시정지')).toBeVisible()
  await btn('도안 잠금').click()
  await expect(page.locator('header .workShortcuts')).toHaveAttribute('inert', '')
  await page.clock.fastForward(60000)
  await btn('도안 잠금 해제').click()
  await expect(log).toContainText('00:03:0')
  await btn('타이머 일시정지').click()
  await page.keyboard.press('Space')
  await expect(page.locator('dialog[open]')).toBeVisible()
  await page.keyboard.press('Escape')
  await log.click()
  await btn('종료').click()
  await expect(page.locator('.todayStats b').last()).toHaveText(/^00:03:0/)
  await btn('닫기').click()
  await expect(btn('타이머 시작')).toBeVisible()
})

test('header keeps the title and controls separate across languages, timer and layout changes', async ({
  page,
}) => {
  await openWorkspace(page, '/')
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await click('도안 관리')
  await click('이름 변경')
  const title = '아주 긴 도안 이름 · A sweater for a long winter evening'
  await page.locator('input[name=title]').fill(title)
  await page.locator('input[name=title]').press('Enter')
  await expect(page.locator('.bookName b')).toHaveText(title)
  await click('작업 로그')
  await click('시작')
  await click('닫기')
  const header = page.locator('header')
  for (const lang of ['ko', 'en', 'ja', 'zh-Hans', 'es']) {
    await page.evaluate((lang) => localStorage.setItem('dangalpi.language', lang), lang)
    await page.reload()
    await expect(header.locator('.timing')).toBeVisible()
    for (const width of [
      320, 356, 370, 380, 390, 406, 430, 441, 470, 520, 620, 621, 800, 801, 820, 886, 980, 1024, 1161, 1360,
    ]) {
      await page.setViewportSize({ width, height: 810 })
      const issues = await header.evaluate((el) => {
        const buttons = Array.from(el.querySelectorAll('button'), (b) => b.getBoundingClientRect()).filter(
          (r) => r.width > 0,
        )
        const title = el.querySelector('.bookName b')!.getBoundingClientRect()
        const status = el.querySelector('.saveStatus')!.getBoundingClientRect()
        return {
          overflow: el.scrollWidth > el.clientWidth,
          titleHidden: title.width < 30 || status.left < title.right,
          overlap: buttons.some((a, i) =>
            buttons
              .slice(i + 1)
              .some(
                (b) =>
                  Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
                  Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1,
              ),
          ),
          offscreen: buttons.some((b) => b.left < 0 || b.right > window.innerWidth),
        }
      })
      expect.soft(issues, lang + ' ' + width).toEqual({
        overflow: false,
        titleHidden: false,
        overlap: false,
        offscreen: false,
      })
    }
  }
})
