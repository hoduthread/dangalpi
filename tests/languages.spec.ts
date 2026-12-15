import { expect, test } from '@playwright/test'

for (const [locale, language, settings, advance] of [
  ['en-US', 'en', 'Settings & backup', 'Complete row 12'],
  ['ja-JP', 'ja', '設定・バックアップ', '12段完了'],
  ['zh-CN', 'zh-Hans', '设置与备份', '完成第12行'],
  ['es-MX', 'es', 'Ajustes y copias', 'Completar vuelta 12'],
]) {
  test.describe(locale, () => {
    test.use({ locale, viewport: { width: 320, height: 740 } })
    test('localized workspace fits on mobile and preserves progress and user text across languages', async ({
      page,
    }) => {
      await page.goto('/')
      await expect(page.locator('html')).toHaveAttribute('lang', language)
      const open = page.locator('.openSettings')
      const choice = page.locator('.languageChoice select')
      const next = page.locator('.meter .actions .primary')
      await expect(open).toHaveAccessibleName(settings)
      await expect(next).toHaveAccessibleName(advance)
      expect(
        await next.evaluate((e) => e.scrollWidth <= e.clientWidth && e.scrollHeight <= e.clientHeight),
      ).toBeTruthy()
      await next.click()
      await expect(next).toContainText('13')
      await page.locator('.bookName').click()
      await page
        .locator('dialog button')
        .filter({ has: page.locator('svg.lucide-pencil') })
        .first()
        .click()
      await page.locator('input[name=title]').fill('내 도안 · 12단 완료 🧶')
      await page.locator('input[name=title]').press('Enter')
      await expect(page.locator('.bookName b')).toHaveText('내 도안 · 12단 완료 🧶')
      await open.click()
      await expect(choice).toHaveValue('auto')
      await choice.selectOption('ko')
      await expect(page.getByRole('dialog')).toHaveAccessibleName('설정 및 백업')
      await page.reload()
      await expect(next).toHaveAccessibleName('13단 완료')
      await expect(page.locator('.bookName b')).toHaveText('내 도안 · 12단 완료 🧶')
      await page.getByRole('button', { name: '한 단 되돌리기', exact: true }).click()
      await open.click()
      await choice.selectOption('auto')
      await page.keyboard.press('Escape')
      await expect(next).toHaveAccessibleName(advance)
      await expect(page.locator('.bookName b')).toHaveText('내 도안 · 12단 완료 🧶')
      for (const file of ['about', 'privacy']) {
        await page.goto('/' + file + '.html')
        await expect(page.locator('html')).toHaveAttribute('lang', language)
        await expect(page.locator('main')).not.toContainText(/[가-힣]/)
      }
    })
  })
}
