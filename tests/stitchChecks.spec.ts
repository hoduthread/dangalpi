import { test, expect } from '@playwright/test'
import { openWorkspace } from './openWorkspace'

test('stitch checks survive reload, rearm on completed rows and undo cleanly', async ({ page }) => {
  await openWorkspace(page, '/')
  const check = page.getByRole('checkbox', { name: '코 수 확인', exact: true })
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const since = page.locator('.stitchCheck:visible .stitchSince')
  await check.check()
  await expect(since).toHaveText('확인 완료')
  await button('코 수 확인 알림').click()
  await page.getByLabel('일정한 단수마다').check()
  await page.getByLabel('확인 간격', { exact: true }).fill('1')
  await button('저장').click()
  await button('12단 완료').click()
  await expect(check).not.toBeChecked()
  await expect(since).toHaveText('확인 후 1단')
  await expect(page.locator('.saveStatus')).toHaveText('기기에 저장됨')
  await page.reload()
  await expect(since).toHaveText('확인 후 1단')
  for (const width of [1280, 886, 760, 661, 390, 320]) {
    await page.setViewportSize({ width, height: 800 })
    await expect(check).toBeInViewport()
    await expect(button('코 수 확인 알림')).toBeInViewport()
    await expect(page.locator('.stitchCheck:visible')).toHaveAttribute('data-due', 'true')
    await expect(button('13단 완료')).toBeInViewport()
  }
  await check.check()
  await expect(page.locator('.stitchCheck:visible')).not.toHaveAttribute('data-due')
  await check.uncheck()
  await expect(since).toHaveText('확인 후 1단')
  await button('한 단 되돌리기').click()
  await expect(check).toBeChecked()
})

test('typed written pattern shows stitch checks after cast-on and tracks rows', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openWorkspace(page, '/')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  for (const label of [
    '내 도안',
    '도안 추가',
    '글 도안 입력',
    '예시 불러오기',
    '해석 결과 검토',
    '확정하고 시작',
    '코잡기 완료',
  ])
    await button(label).click()
  const check = page.getByRole('checkbox', { name: '코 수 확인', exact: true })
  await expect(check).toBeInViewport()
  await check.check()
  await button('1단 완료').click()
  await expect(check).not.toBeChecked()
  await expect(page.locator('.stitchSince:visible')).toHaveText('확인 후 1단')
  await page.setViewportSize({ width: 1280, height: 850 })
  await expect(check).toBeInViewport()
  await expect(page.locator('.stitchSince:visible')).toHaveText('확인 후 1단')
})

test('shaping reminders use the completed row and disappear on undo', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await openWorkspace(page, '/')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const control = page.locator('.stitchCheck:visible')
  await button('차트').click()
  await page.getByLabel('코 수가 달라져요').check()
  await page.getByLabel('첫 작업 단').fill('12')
  await page.getByLabel('간격 (단)').fill('4')
  await page.getByLabel('한 번에 바뀌는 코 수').fill('2')
  await button('저장').click()
  await button('코 수 확인 알림').click()
  await page.getByLabel('늘림·줄임이 있는 단을 마치면').check()
  await button('저장').click()
  await expect(control).toContainText('120코 → 122코')
  await control.getByRole('checkbox').check()
  await expect(control).not.toHaveAttribute('data-due')
  await button('12단 완료').click()
  await expect(control).toHaveAttribute('data-due', 'true')
  await expect(control).toContainText('확인 후 1단 · +2코')
  await button('한 단 되돌리기').click()
  await expect(control).not.toHaveAttribute('data-due')
  await expect(control.getByRole('checkbox')).toBeChecked()
})
