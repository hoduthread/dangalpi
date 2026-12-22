import { test, expect } from '@playwright/test'
import { openWorkspace } from './openWorkspace'

test('section lists collapse independently without changing progress or hiding add', async ({ page }) => {
  await openWorkspace(page, '/')
  const reader = page.locator('.readerSections')
  const active = reader.locator('[aria-current="step"]')
  const toggle = reader.locator('.sectionListToggle')
  await expect(active).toBeVisible()
  const title = await active.innerText()
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(active).toBeHidden()
  await expect(page.getByTestId('active-row')).toBeVisible()
  await page.reload()
  await expect(toggle).toHaveAccessibleName('구간 목록 펼치기')
  await expect(active).toBeHidden()
  await toggle.press('Enter')
  await expect(active).toHaveText(title, { useInnerText: true })
  await page.setViewportSize({ width: 375, height: 812 })
  const manage = async () => {
    await page.getByRole('button', { name: '작업 관리', exact: true }).click()
  }
  const dialog = page.getByRole('dialog')
  await manage()
  await expect(dialog.locator('.rowSummary')).toContainText('누적 11단 완료')
  await dialog.getByRole('button', { name: '구간 목록 접기' }).click()
  await expect(dialog.locator('.sectionRow.active')).toBeHidden()
  await expect(dialog.getByRole('button', { name: '구간 추가', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')
  await manage()
  await dialog.getByRole('button', { name: '구간 목록 펼치기' }).click()
  await expect(dialog.locator('.sectionRow.active')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 1280, height: 900 })
  await expect(active).toBeVisible()
})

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
  await button('현재 120코').click()
  await expect(page.getByRole('dialog')).toContainText('코 수 설정')
  await page.keyboard.press('Escape')
  await button('구간 설정').click()
  await expect(page.locator('.regionEditor')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('.sidePreview')).toHaveText('12단 · 안면 WS')
  await expect(page.getByRole('combobox', { name: '첫 단의 면' })).toBeInViewport()
  await expect(button('네 모서리 맞춤')).toHaveCount(0)
  await button('차트 조정').click()
  await button('네 모서리 맞춤').click()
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
