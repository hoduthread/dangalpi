import { openWorkspace } from './openWorkspace'
import { expect, test, type Page } from '@playwright/test'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })

test('page previews show bookmarks, folded notes and sections without changing row progress', async ({
  page: p,
}) => {
  await openWorkspace(p, '/')
  await p.locator('.page canvas').waitFor()
  await button(p, '책갈피').click()
  await p.locator('.page').click({ position: { x: 230, y: 170 } })
  await button(p, '다음 쪽').click()
  await p.locator('.page canvas').waitFor()
  await button(p, '붙임 메모').click()
  await p.locator('.page').click({ position: { x: 250, y: 200 } })
  await p.getByLabel('붙임 메모 내용').fill('소매')
  await button(p, '붙임 메모 접기').click()
  await button(p, '이동').click()
  await button(p, '쪽 선택').click()
  const modal = p.getByRole('dialog', { name: '페이지 미리보기' })
  await expect(modal.locator('canvas')).toHaveCount(3)
  await expect(button(p, '1쪽')).toHaveAccessibleDescription('몸판 무늬, 책갈피')
  await expect(button(p, '2쪽')).toHaveAccessibleDescription('소매 무늬, 붙임 메모 1개')
  await expect(button(p, '2쪽')).toHaveAttribute('aria-current', 'page')
  await expect(button(p, '2쪽')).toBeFocused()
  await p.keyboard.press('Backspace')
  await expect(modal).toBeVisible()
  await button(p, '3쪽').press('Space')
  await expect(p.getByRole('dialog')).toHaveCount(0)
  await expect(button(p, '쪽 선택')).toHaveText('3 / 3')
  await expect(button(p, '12단 완료')).toBeVisible()
  await button(p, '쪽 선택').click()
  await p.keyboard.press('Escape')
  await expect(modal).toHaveCount(0)
  await expect(button(p, '쪽 선택')).toHaveText('3 / 3')
})

test('a long PDF only renders nearby pages, restores the current page and supports number entry on mobile', async ({
  page: p,
  context,
}) => {
  const source = await context.newPage()
  await source.setContent(
    Array.from(
      { length: 32 },
      (_, i) => '<div style="break-before:page">Pattern ' + (i + 1) + '</div>',
    ).join(''),
  )
  const buffer = await source.pdf()
  await source.close()
  await p.setViewportSize({ width: 360, height: 720 })
  await openWorkspace(p, '/')
  await p.getByLabel('도안 파일').setInputFiles({ name: 'pages.pdf', mimeType: 'application/pdf', buffer })
  await button(p, '도안 열기').click()
  await expect(button(p, '쪽 선택')).toHaveText('1 / 32')
  await button(p, '쪽 선택').click()
  await expect(button(p, '1쪽').locator('canvas')).toBeVisible()
  await expect(button(p, '32쪽').locator('canvas')).toHaveCount(0)
  const grid = p.locator('.pageGrid')
  expect(await grid.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  await grid.evaluate((el) => {
    el.scrollTop = el.scrollHeight
  })
  await expect(button(p, '32쪽').locator('canvas')).toBeVisible()
  await expect(button(p, '1쪽').locator('canvas')).toHaveCount(0)
  await button(p, '32쪽').click()
  await button(p, '쪽 선택').click()
  await expect(button(p, '32쪽')).toBeInViewport()
  await expect(button(p, '32쪽').locator('canvas')).toBeVisible()
  const number = p.getByRole('spinbutton', { name: '쪽 번호' })
  await number.fill('33')
  await number.press('Enter')
  await expect(number).toBeVisible()
  await number.fill('17')
  await number.press('Enter')
  await expect(button(p, '쪽 선택')).toHaveText('17 / 32')
  await p.reload()
  await expect(button(p, '쪽 선택')).toHaveText('17 / 32')
})
