import { expect, test } from '@playwright/test'
import { openWorkspace } from './openWorkspace'

test('help searches synonyms across topics and preserves reading progress', async ({ page }) => {
  await openWorkspace(page, '/')
  await page.getByRole('button', { name: '도움말', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '단갈피 사용법' })
  const search = dialog.getByRole('searchbox')
  const click = (name: string) => dialog.getByRole('button', { name, exact: true }).click()
  await expect(dialog.getByRole('navigation').getByRole('button')).toHaveCount(8)
  await click('구간과 반복')
  const row = dialog.getByRole('article').filter({ hasText: '한 단으로 묶기' })
  await expect(row).toContainText('구간 지정 → 한 줄씩 ↓')
  await expect(row).toContainText('가운데 두 줄')
  await search.fill('포스트잇')
  await expect(dialog.locator('h4').first()).toHaveText('붙임 메모')
  await search.fill('초록 줄')
  await expect(dialog.locator('h4')).toHaveText(['책갈피', '지우개'])
  await search.fill('단연결')
  await expect(dialog.locator('h4')).toHaveText(['단별 원문 지정'])
  await search.fill('없는검색어')
  await expect(dialog).toContainText('검색 결과가 없어요.')
  await search.press('Escape')
  await expect(row).toBeVisible()
  await click('도움말 목차')
  await expect(dialog.getByRole('button', { name: '구간과 반복' })).toBeFocused()
  await click('닫기')
  await expect(page.getByRole('button', { name: '12단 완료' })).toBeVisible()
})

test('help intro actions align on one row and wrap flush left when space runs out', async ({ page }) => {
  await openWorkspace(page, '/')
  await page.locator('header .openHelp').click()
  const actions = page.locator('.helpStartActions')
  await expect(actions).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  for (const width of [1280, 390, 320]) {
    await page.setViewportSize({ width, height: 800 })
    const [practice, preview] = await actions.locator('button, a').evaluateAll((items) =>
      items.map((item) => {
        const { x, y } = item.getBoundingClientRect()
        const arrow = item.lastElementChild!.getBoundingClientRect()
        return { x, y, center: arrow.y + arrow.height / 2 }
      }),
    )
    if (width === 320 && preview.y > practice.y) {
      expect(preview.x).toBe(practice.x)
    } else {
      expect(preview.x).toBeGreaterThan(practice.x)
      expect(preview.center).toBeCloseTo(practice.center)
    }
  }
})

test('help is reachable on a narrow phone with all topics localized', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await openWorkspace(page, '/')
  for (const lang of ['ko', 'en', 'ja', 'zh-Hans', 'es']) {
    await page.evaluate((l) => localStorage.setItem('dangalpi.language', l), lang)
    await page.reload()
    await page.locator('header .openHelp').click()
    const dialog = page.locator('dialog[open]')
    const topics = dialog.locator('.helpTopics button')
    await expect(topics).toHaveCount(8)
    const fits = () =>
      dialog.evaluate((el) =>
        [el, el.querySelector('.helpBody')!].every((node) => node.scrollWidth <= node.clientWidth),
      )
    expect(await fits(), lang).toBeTruthy()
    let entries = 0
    for (let i = 0; i < 8; i++) {
      await topics.nth(i).click()
      await expect(dialog.locator('.helpEntries')).toBeVisible()
      expect(await fits(), lang).toBeTruthy()
      entries += await dialog.getByRole('article').count()
      if (lang !== 'ko') expect(await dialog.innerText(), lang).not.toMatch(/[가-힣]/)
      await dialog.locator('.helpNav button').click()
    }
    expect(entries).toBeGreaterThanOrEqual(60)
    await dialog.getByRole('searchbox').fill('m1l')
    await expect(dialog.getByRole('article')).toHaveCount(1)
    await page.keyboard.press('Escape')
    await expect(dialog.getByRole('navigation')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
  }
})
