import { test, expect, type Page } from '@playwright/test'

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const welcome = '단갈피에 오신 걸 환영해요!'
const practice = '예시 도안으로 둘러보기'
const snapshot = (page: Page) =>
  page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open('knit:/')
      request.onsuccess = () => resolve(request.result)
    })
    const data = await new Promise((resolve) => {
      const request = db.transaction('books').objectStore('books').getAll()
      request.onsuccess = () => resolve(request.result)
    })
    db.close()
    return data
  })

test('the welcome offers direct import and a returning reader can replay and leave practice', async ({
  page,
}) => {
  await page.goto('/')
  await expect(page.getByRole('dialog', { name: welcome })).toBeVisible()
  await button(page, '내 도안 불러오기').click()
  await expect(page.getByRole('dialog', { name: '도안 추가' })).toBeVisible()
  await page.getByLabel('도안 파일').setInputFiles('public/icon-192.png')
  await expect(button(page, '1단 완료')).toBeVisible()
  await button(page, '1단 완료').click()
  await expect(page.locator('.saveStatus')).toHaveText('기기에 저장됨')
  const before = await snapshot(page)
  await page.reload()
  await expect(button(page, '2단 완료')).toBeVisible()
  await expect(page.locator('dialog')).toHaveCount(0)
  await button(page, '설정 및 백업').click()
  await button(page, practice).click()
  await page.locator('.tourNext').click()
  await page.locator('.tour .actions .primary').click()
  await button(page, '건너뛰기').click()
  await expect(page.locator('.bookName')).toContainText('icon-192')
  await expect(button(page, '2단 완료')).toBeVisible()
  expect(await snapshot(page)).toEqual(before)
  await button(page, '설정 및 백업').click()
  await button(page, '단갈피 사용법').click()
  await button(page, practice).click()
  await expect(page.locator('.tour')).toHaveAttribute('data-step', '1')
  await page.keyboard.press('Escape')
  await expect(page.locator('dialog')).toHaveCount(0)
})

test('dismissing the welcome does not prompt again', async ({ page }) => {
  await page.goto('/')
  await button(page, '다음부터 표시하지 않기').click()
  await page.reload()
  await expect(page.locator('.page canvas')).toBeVisible()
  await expect(page.locator('dialog')).toHaveCount(0)
})

for (const width of [360, 820, 1280]) {
  test.describe('interactive tour at ' + width, () => {
    test.use({ hasTouch: true, viewport: { width, height: width === 360 ? 720 : 900 } })
    test('move a row, focus, annotate, go back and finish without saving', async ({ page }) => {
      await page.goto('/')
      await expect(page.locator('.welcome')).toBeVisible()
      const before = await snapshot(page)
      await button(page, practice).tap()
      const tour = page.locator('.tourShell')
      const tap = (name: string) => tour.getByRole('button', { name, exact: true }).tap()
      const row = tour.getByTestId('active-row')
      await expect(row).toBeInViewport()
      const position = await row.getAttribute('style')
      await tap('다음')
      await tap('12단 완료')
      await expect(row).not.toHaveAttribute('style', position!)
      await expect(tour.locator('.actions .primary')).toContainText('13단 완료')
      await tap('집중 모드')
      await tap('1줄')
      await expect(tour.locator('.windows button').first()).toHaveAttribute('aria-pressed', 'true')
      await tap('다음')
      await expect(tour.locator('.windows')).toHaveCount(0)
      await tap('형광펜')
      await row.evaluate((el) => el.scrollIntoView({ block: 'center' }))
      const bounds = (await row.boundingBox())!
      await page.touchscreen.tap(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)
      await expect(tour.locator('.marks rect')).toHaveCount(1)
      await tap('붙임 메모')
      await page.touchscreen.tap(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2 - 25)
      await tour.getByLabel('붙임 메모 내용').fill('연습으로만 남아요')
      await tap('완료')
      await tap('다음')
      await tap('이전')
      await expect(tour.locator('.noteRead')).toHaveText('연습으로만 남아요')
      await tap('다음')
      await tap('내 도안 불러오기')
      await expect(page.getByRole('dialog', { name: '도안 추가' })).toBeVisible()
      await button(page, '닫기').tap()
      await expect(button(page, '12단 완료')).toBeVisible()
      await expect(page.locator('.paperNote, .marks rect')).toHaveCount(0)
      expect(await snapshot(page)).toEqual(before)
    })
  })
}
