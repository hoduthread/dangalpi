import { test, expect } from '@playwright/test'

test('animated preview opens from welcome and the help menu without changing work', async ({ page }) => {
  await page.goto('/')
  const link = page.getByRole('link', { name: '기능 미리보기' })
  await expect(link).toHaveAttribute('href', './ko/')
  await page.locator('.welcomeSkip').click()
  await page.locator('.openHelp').click()
  const next = page.waitForEvent('popup')
  await link.click()
  const intro = await next
  const lines = intro.locator('.textDemo')
  await expect(lines.locator('.replay')).toHaveAccessibleName('예시 일시정지')
  const original = await lines.locator('.now b').innerText()
  await expect(lines.locator('.now b')).not.toHaveText(original)
  await lines.locator('.replay').click()
  await expect(lines.locator('.replay')).toHaveAccessibleName('예시 재생')
  await lines.locator('.step').click()
  await intro.close()
  await page.locator('dialog .modalHead .ico').click()
  await expect(page.getByRole('button', { name: '12단 완료' })).toBeVisible()
})

test.describe('interactive samples', () => {
  test.use({ reducedMotion: 'reduce' })
  test('size columns and separated chart runs can be tried without a pattern', async ({ page }, info) => {
    await page.goto('/about.html')
    const text = page.locator('.textDemo')
    const chart = page.locator('.chartDemo')
    await text.getByRole('button', { name: '사이즈 표' }).click()
    await expect(text.locator('.selectedSize')).toHaveText(['7', '16', '25', '34'])
    await text.getByRole('button', { name: 'XL', exact: true }).click()
    await expect(text.locator('.selectedSize')).toHaveText(['9', '20', '31', '42'])
    await text.getByRole('button', { name: '다음 사이즈' }).click()
    await expect(text.getByRole('button', { name: 'S', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await chart.getByRole('button', { name: '격자 따라가기' }).click()
    await chart.getByRole('button', { name: '왼쪽', exact: true }).click()
    const guide = chart.locator('rect[stroke="#286447"]')
    await expect(guide).toHaveAttribute('width', '80')
    const left = (await guide.boundingBox())!.x
    await chart.locator('.step').click()
    await chart.locator('.step').click()
    await expect(guide).toHaveAttribute('width', '100')
    await chart.getByRole('button', { name: '오른쪽', exact: true }).click()
    expect((await guide.boundingBox())!.x).toBeGreaterThan(left + 60)
    await page.locator('.demos').screenshot({ path: info.outputPath('new-scenes.png') })
    const sections = page.locator('.collections .collection')
    for (const [i, name] of [
      [0, '사이즈 표'],
      [1, '차트 단수'],
      [1, '격자 따라가기'],
      [1, '모든 차트'],
    ] as const) {
      await sections.nth(i).getByRole('button', { name, exact: true }).click()
      await expect(sections.nth(i).getByRole('region', { name, exact: true })).toBeVisible()
    }
    for (const name of ['PDF 묶기', '한 단 안의 반복', '부위별 코 수'])
      await expect(page.locator('#features').getByRole('button', { name, exact: true })).toHaveCount(1)
  })
  test('manual preview of written repeats and chart stitches', async ({ page }) => {
    await page.goto('/about.html')
    const lines = page.locator('.textDemo')
    const grid = page.locator('.chartDemo')
    const row = lines.locator('.now b')
    const click = (name: string) =>
      page.locator('#preview').getByRole('button', { name, exact: true }).click()
    await expect(lines.locator('.replay')).toHaveAccessibleName('예시 재생')
    await click('줄 묶기')
    await expect(lines.locator('.wrapped.now')).toBeVisible()
    await expect(lines.locator('.paperLegend')).toContainText('7줄 → 6단')
    await click('부분 반복')
    await expect(lines.locator('.paperLegend')).toContainText('반복 1 / 3')
    for (const r of [3, 2, 3, 2, 3, 4]) {
      await expect(row).toHaveText(r + '단')
      await lines.locator('.step').click()
    }
    await click('코 증감')
    await expect(lines.locator('.paperLegend')).toHaveText('36코 → 38코')
    await grid.locator('.step').click()
    await expect(grid.locator('.paperLegend')).toContainText('왼쪽에서 오른쪽으로')
    await click('가로 반복')
    for (let i = 0; i < 4; i++) await grid.locator('.step').click()
    await expect(grid.locator('.paperLegend')).toContainText('무늬 2/3')
    await click('코 마커')
    await grid.getByRole('slider').fill('13')
    await expect(grid.locator('.paperLegend')).toContainText('13번째 코')
    await click('무늬 추적')
    await expect(grid.locator('.paperLegend')).toContainText('무늬 A 1 / 4')
    await grid.locator('.prev').click()
    await expect(grid.locator('.paperLegend')).toContainText('무늬 A 4 / 4')
    await expect(grid.locator('.paperLegend')).toContainText('무늬 B 4 / 6')
    expect(await page.evaluate(async () => (await indexedDB.databases()).length)).toBe(0)
  })
  test('both reading styles and feature descriptions fit a phone in all languages', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 730 })
    await page.goto('/about.html')
    for (const lang of ['ko', 'ja', 'zh-Hans', 'es', 'en']) {
      await page.evaluate((l) => localStorage.setItem('dangalpi.language', l), lang)
      await page.reload()
      await expect(page.locator('html')).toHaveAttribute('lang', lang)
      await expect(page.locator('.textDemo')).toBeVisible()
      await page.locator('.textDemo .sceneSelect button').last().click()
      await expect(page.locator('.sizeSample')).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), lang).toBe(true)
      await page.locator('.switchPreview button').last().click()
      await page.locator('.chartDemo .sceneSelect button').last().click()
      await expect(page.locator('.splitLegend')).toBeVisible()
      await expect(page.locator('.chartDemo')).toBeVisible()
      await expect(page.locator('.textDemo')).toBeHidden()
      await page.locator('.collections .features button').first().click()
      await expect(page.locator('.featureDetail p').first()).toBeVisible()
      expect(await page.locator('.features button').count()).toBeGreaterThanOrEqual(69)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
      if (lang !== 'ko') {
        await expect(page.locator('main')).not.toContainText(/[가-힣]/)
        await expect(page.locator('header')).not.toContainText(/[가-힣]/)
        for (const link of await page.locator('footer > a').all())
          await expect(link).not.toContainText(/[가-힣]/)
      }
      await expect(page.locator('.launch')).toHaveAttribute('href', './')
    }
  })
})
