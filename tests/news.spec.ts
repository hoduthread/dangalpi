import { expect, test } from '@playwright/test'
import { openWorkspace } from './openWorkspace'

test.use({ serviceWorkers: 'block' })
const feedback = !!process.env.VITE_WEB3FORMS_ACCESS_KEY?.trim()

test('one header button shows new notes once, then opens feedback with drafts intact across tabs', async ({
  page,
}) => {
  await openWorkspace(page, '/')
  const button = page.locator('header .openNews')
  const dot = button.locator('.newsDot')
  await expect(button).toHaveCount(1)
  await expect(dot).toBeVisible()
  await button.click()
  await expect(page.locator('.releaseNotes li').first()).toContainText('페이지 회전')
  await expect(page.locator('.releaseNotes')).toContainText('선택 영역만 회전')
  await expect(page.locator('.releaseNotes')).toContainText('기능 찾기')
  await expect(page.locator('.releaseNotes')).toContainText('포탈')
  await expect(page.locator('.releaseNotes')).toContainText('다른 쪽 함께 보기')
  await expect(page.locator('.releaseNotes')).toContainText('단갈피 탭을 닫으면 일시정지')
  await expect(page.locator('.releaseNotes')).toContainText('계절별')
  await expect(page.locator('.releaseNotes')).toContainText('의견 반영')
  await expect(dot).toHaveCount(0)
  if (!feedback) {
    await expect(page.getByRole('tablist')).toHaveCount(0)
    await expect(page.locator('.newsReply')).toHaveCount(0)
    return
  }
  await page.getByRole('button', { name: '써보고 의견 남기기' }).click()
  await page.getByRole('button', { name: '기능 제안' }).click()
  const message = page.getByLabel('의견 내용')
  const email = page.getByLabel('답변받을 이메일 (선택)')
  await message.fill('도안에서 쓸 기능')
  await email.fill('someone@example.org')
  const notes = page.getByRole('tab', { name: '업데이트 소식' })
  await page.getByRole('tab', { name: '의견 보내기' }).press('ArrowLeft')
  await expect(notes).toBeFocused()
  await expect(message).toBeHidden()
  await notes.press('ArrowRight')
  await expect(message).toHaveValue('도안에서 쓸 기능')
  await expect(email).toHaveValue('someone@example.org')
  await expect(page.getByRole('button', { name: '기능 제안' })).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Escape')
  await expect(page.locator('dialog[open]')).toHaveCount(0)
  await page.reload()
  await expect(button).toBeVisible()
  await expect(dot).toHaveCount(0)
  await button.click()
  await expect(message).toBeVisible()
  await expect(message).toHaveValue('')
})

test('settings shortcut goes straight to feedback without clearing unread news until read in either tab', async ({
  page,
  context,
}) => {
  test.skip(!feedback)
  const other = await context.newPage()
  await openWorkspace(page, '/')
  await openWorkspace(other, '/')
  await page.getByRole('button', { name: '설정 및 백업', exact: true }).click()
  await page.getByRole('button', { name: '의견 보내기', exact: true }).click()
  await expect(page.getByLabel('의견 내용')).toBeVisible()
  await expect(page.locator('#tab-news .newsDot')).toBeVisible()
  await other.locator('header .openNews').click()
  await expect(page.locator('#tab-news .newsDot')).toHaveCount(0)
  await expect(page.getByLabel('의견 내용')).toBeVisible()
})

test('news and feedback fit small viewports in all languages', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await openWorkspace(page, '/')
  for (const lang of ['ko', 'en', 'ja', 'zh-Hans', 'es']) {
    await page.evaluate((lang) => localStorage.setItem('dangalpi.language', lang), lang)
    await page.reload()
    await page.locator('header .openNews').click()
    if (feedback) await page.locator('#tab-news').click()
    const notes = page.locator('.releaseNotes')
    await expect(notes).toBeVisible()
    if (lang !== 'ko') await expect(notes).not.toHaveText(/[가-힣]/)
    for (const id of feedback ? ['news', 'feedback'] : ['news']) {
      if (id === 'feedback') await page.locator('.newsReply').click()
      const panel = page.locator('#panel-' + id)
      await expect(panel).toBeVisible()
      expect(
        await panel.evaluate((el) => {
          const box = el.getBoundingClientRect()
          return (
            el.scrollWidth <= el.clientWidth &&
            box.left >= 0 &&
            box.right <= innerWidth &&
            box.bottom <= innerHeight &&
            box.height > 100
          )
        }),
        lang + ' ' + id,
      ).toBeTruthy()
    }
  }
})

test('returning readers see the rotation announcement once and can launch it', async ({ page }) => {
  await openWorkspace(page, '/')
  await page.evaluate(() => localStorage.setItem('dangalpi.news.seen', '2026-12-22.2'))
  await page.reload()
  const dot = page.locator('header .openNews .newsDot')
  await expect(dot).toBeVisible()
  await page.locator('header .openNews').click()
  await page.locator('.newsRotate').click()
  await expect(page.getByRole('dialog', { name: '페이지 회전' })).toBeVisible()
  await page.reload()
  await expect(page.locator('header .openNews')).toBeVisible()
  await expect(dot).toHaveCount(0)
  await page.locator('header .openHelp').click()
  await page.getByRole('button', { name: '가로 도안 돌리기' }).click()
  await expect(page.locator('.helpEntries h4')).toHaveText(['페이지 회전', '선택 영역만 회전', '차트 회전'])
})
