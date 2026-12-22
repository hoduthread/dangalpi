import { openWorkspace } from './openWorkspace'
import { expect, test } from '@playwright/test'

test('font categories follow the selected language and still filter the same fonts', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await openWorkspace(page, '/')
  for (const [lang, ...labels] of [
    ['en', 'Clean', 'Handwriting', 'Rounded'],
    ['ja', 'すっきり', '手書き', '丸文字'],
    ['zh-Hans', '简洁', '手写', '圆体'],
    ['es', 'Claras', 'Manuscritas', 'Redondas'],
    ['ko', '단정한', '손글씨', '통통한'],
  ]) {
    await page.locator('.headerMore').click()
    await page.locator('.openSettings').click()
    await page.locator('.languageChoice select').selectOption(lang)
    await page.locator('.fontChoice').click()
    const tabs = page.locator('.fontTabs')
    await expect(tabs.getByRole('button')).toHaveText(labels)
    for (const label of labels) {
      const tab = tabs.getByRole('button', { name: label, exact: true })
      await tab.click()
      await expect(tab).toHaveAttribute('aria-pressed', 'true')
      const count = lang === 'ko' ? 10 : lang === 'zh-Hans' ? 2 : 3
      await expect(page.locator('.faceChoice')).toHaveCount(count)
      if (lang === 'ko') await expect(page.getByAltText('단갈피와 함께 12단')).toHaveCount(count)
      expect(await page.locator('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    }
    await expect(page.locator('.faceChoice').first()).toHaveAccessibleName(
      lang === 'ko'
        ? '학교안심 몽글몽글'
        : lang === 'zh-Hans'
          ? 'ZCOOL KuaiLe'
          : lang === 'ja'
            ? 'Mochiy Pop One'
            : 'Fredoka',
    )
    expect(await tabs.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    if (lang === 'en') await page.screenshot({ path: info.outputPath('font-en.png') })
    await page.keyboard.press('Escape')
    await page.locator('dialog .modalHead .ico').click()
  }
})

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
      await openWorkspace(page, '/')
      await expect(page.locator('html')).toHaveAttribute('lang', language)
      const open = page.locator('.openSettings')
      const choice = page.locator('.languageChoice select')
      const next = page.locator('.meter .actions .primary')
      await page.locator('.headerMore').click()
      await expect(open).toHaveAccessibleName(settings)
      await open.click()
      await page.locator('.settingsNav button').nth(1).click()
      const kit = page.locator('.kitTransfer')
      await expect(kit).toBeVisible()
      await expect(kit).not.toContainText(/[가-힣]/)
      expect(await kit.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBeTruthy()
      await page.locator('dialog .modalHead .ico').click()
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
      await page.locator('.headerMore').click()
      await open.click()
      await expect(choice).toHaveValue('auto')
      await choice.selectOption('ko')
      await expect(page.getByRole('dialog')).toHaveAccessibleName('설정 및 백업')
      await page.reload()
      await expect(next).toHaveAccessibleName('13단 완료')
      await expect(page.locator('.bookName b')).toHaveText('내 도안 · 12단 완료 🧶')
      await page.getByRole('button', { name: '한 단 되돌리기', exact: true }).click()
      await page.locator('.headerMore').click()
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
test('one optional support link follows the display language on mobile and on the about page', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await openWorkspace(page, '/')
  await page.locator('.headerMore').click()
  await page.locator('.openSettings').click()
  const panel = page.locator('.yarnSupport')
  const profile = process.env.VITE_BUYMEACOFFEE_URL?.trim()
  if (!profile) {
    await expect(panel).toHaveCount(0)
    await page.goto('/about.html')
    await expect(panel).toHaveCount(0)
    return
  }
  await panel.locator('summary').click()
  const link = panel.getByRole('link')
  const checkLink = async () => {
    await expect(link).toHaveCount(1)
    await expect(link).toHaveAttribute('href', profile)
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    await expect(link).toHaveAttribute('target', '_blank')
    expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBeTruthy()
  }
  for (const [lang, price, notice] of [
    ['ko', '한 볼 3달러', '가입 없이'],
    ['en', 'US$3 per ball', 'No account'],
    ['es', '3 USD por ovillo', 'sin registrarte'],
    ['zh-Hans', '每团 3 美元', '无需注册'],
    ['ja', 'ひと玉 3米ドル', '会員登録は不要'],
  ]) {
    await page.locator('.languageChoice select').selectOption(lang)
    await expect(link).toContainText(price)
    await expect(panel.locator('small')).toContainText(notice)
    await checkLink()
  }
  await page.goto('/about.html')
  await expect(link).toBeVisible()
  await expect(link).toContainText('ひと玉 3米ドル')
  await checkLink()
})
