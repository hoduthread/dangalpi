import { expect, test } from '@playwright/test'
import { openWorkspace } from './openWorkspace'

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
      320, 356, 370, 390, 406, 430, 441, 470, 620, 621, 800, 801, 820, 886, 980, 1024, 1161, 1360,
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
