import { expect, test, type Page } from '@playwright/test'
import { openWorkspace } from './openWorkspace'
const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
test('tools are separate from project management and do not change progress', async ({ page: p }) => {
  await p.setViewportSize({ width: 320, height: 740 })
  await openWorkspace(p, '/')
  await btn(p, '도안 관리').click()
  await expect(btn(p, '게이지 계산기')).toHaveCount(0)
  await btn(p, '닫기').click()
  await btn(p, '뜨개 도구').click()
  await btn(p, '코 늘림·줄임 계산기').click()
  await p.getByLabel('현재 코 수').fill('104')
  await p.getByLabel('목표 코 수').fill('94')
  await p.getByLabel('한쪽 가장자리 코 수').fill('2')
  await expect(p.locator('.shapeRepeat')).toContainText('총 10회')
  await expect(p.locator('.shapeStep')).toHaveText(['4코 뜨기 → 2코 모아뜨기', '4코 뜨기'])
  await p.getByLabel('목표 코 수').fill('12')
  await expect(p.locator('.shapePlan')).toHaveCount(0)
  await p.getByRole('dialog').getByRole('button', { name: '뜨개 도구' }).click()
  await btn(p, '단위 변환기').click()
  await p.getByLabel('in', { exact: true }).fill('4')
  await expect(p.getByLabel('cm', { exact: true })).toHaveValue('10.16')
  await btn(p, 'g ↔ oz').click()
  await p.getByLabel('g', { exact: true }).fill('28,349523125')
  await expect(p.getByLabel('oz', { exact: true })).toHaveValue('1')
  await btn(p, '닫기').click()
  await expect(btn(p, '12단 완료')).toBeVisible()
})
test('the sitemap resolves to canonical static pages with headings and offline calculators', async ({
  page: p,
  request,
  context,
}) => {
  const xml = await (await request.get('/sitemap.xml')).text()
  const paths = Array.from(xml.matchAll(/<loc>https:\/\/dangalpi\.com(.*?)<\/loc>/g), (m) => m[1])
  expect(paths).toHaveLength(12)
  expect(paths).toContain('/tools/profile/')
  for (const path of paths) {
    const html = await (await request.get(path)).text()
    expect(html).toContain('<h1')
    expect(html).toContain('href="https://dangalpi.com' + path + '"')
    expect(html).not.toContain('noindex')
  }
  await openWorkspace(p, '/')
  await p.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await context.setOffline(true)
  await p.goto('/tools/gauge/')
  await expect(p.locator('.gaugeForm')).toBeVisible()
  await expect(btn(p, '현재 작품에 적용')).toHaveCount(0)
  await p.getByRole('link', { name: '코 늘림·줄임 계산기' }).click()
  await expect(p.locator('.shapeForm')).toBeVisible()
  await p.getByRole('link', { name: '단위 변환기' }).click()
  await expect(p.locator('.unitChoices')).toBeVisible()
  await p.goto('/tools/profile?test=1')
  await expect(p).toHaveURL(/\/tools\/profile\/\?test=1$/)
  await expect(p.getByLabel('닉네임')).toBeVisible()
  await p.reload()
  await expect(p.locator('.pc-preview canvas')).toBeVisible()
})
