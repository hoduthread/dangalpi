import { test, expect } from '@playwright/test'
import { openWorkspace } from './openWorkspace'

test('phone surfaces page rotation and section controls without covering the active row', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openWorkspace(page, '/')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const row = page.getByTestId('active-row')
  await expect(row).toBeInViewport()
  await button('페이지 회전').click()
  await expect(button('선택 영역만 회전')).toBeVisible()
  await page.keyboard.press('Escape')
  await button('구간 설정').click()
  await page.locator('.sectionSettings button').filter({ hasText: '네 모서리 맞춤' }).click()
  await expect(page.locator('.chartFit')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.locator('.regionEditor').getByRole('button', { name: '취소', exact: true }).click()
  await button('더보기').click()
  await page.getByRole('dialog').getByRole('button', { name: '펜', exact: true }).click()
  await expect(page.locator('.page.pen')).toBeVisible()
  await button('이동').click()
  const before = (await button('12단 완료').boundingBox())!
  await button('12단 완료').click()
  const after = (await button('13단 완료').boundingBox())!
  expect(Math.abs(before.y - after.y)).toBeLessThanOrEqual(1)
  await button('한 단 되돌리기').click()
  await expect(button('12단 완료')).toBeVisible()
})

test('reader actions fit compact and large screens in every supported language', async ({ page }) => {
  await openWorkspace(page, '/')
  for (const lang of ['ko', 'en', 'ja', 'zh-Hans', 'es']) {
    await page.goto('/?lang=' + lang)
    await page.locator('.readerMain .toolbox').waitFor()
    for (const width of [320, 390, 661, 886, 1024, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      const issues = await page
        .locator('.readerBar,.openHelp,.toolbox,.meter,.counterHead,.actions,.sectionGear')
        .evaluateAll((els) =>
          els
            .filter((el) => el.clientWidth && el.scrollWidth > el.clientWidth + 2)
            .map((el) => el.className),
        )
      expect(issues, lang + ' ' + width).toEqual([])
    }
  }
})
