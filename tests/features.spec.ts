import { test, expect, type Page } from '@playwright/test'
import { PDFDocument } from 'pdf-lib'
import { openWorkspace } from './openWorkspace'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
async function find(p: Page, phrase: string, target: string) {
  await button(p, '도움말').click()
  await p.getByRole('searchbox').fill(phrase)
  const article = p
    .getByRole('article')
    .filter({ has: p.getByRole('heading', { name: target, exact: true }) })
  await expect(article).toBeVisible()
  return article
}
async function pdf(p: Page) {
  const doc = await PDFDocument.create()
  for (let i = 0; i < 6; i++) {
    const page = doc.addPage([430, 615])
    for (let j = 0; j < 8; j++)
      page.drawText('Row ' + (j + 1) + '   K2, P2', { x: 45, y: 550 - j * 35, size: 15 })
  }
  await p
    .getByLabel('도안 파일')
    .setInputFiles({ name: 'test.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) })
  await button(p, '도안 열기').click()
  await expect(p.locator('.page .image canvas')).toBeVisible()
}
test('plain language finds a feature and opens it safely', async ({ page: p }) => {
  await openWorkspace(p, '/')
  await (await find(p, '단수 잘못 눌렀어', '최근 단 기록')).getByText('바로 사용하기').click()
  await expect(p.getByRole('dialog', { name: '최근 단 기록' })).toBeVisible()
  await button(p, '닫기').click()
  await (await find(p, '차트 왔다갔다', '포탈')).getByText('바로 사용하기').click()
  await expect(p.locator('.page.portal')).toBeVisible()
  await button(p, '이동').click()
  await expect(button(p, '12단 완료')).toBeVisible()
  await button(p, '형광펜').hover()
  await expect(p.getByRole('tooltip')).toContainText('형광펜')
})

test('four independent samples leave the live page and row untouched', async ({ page: p }) => {
  await p.setViewportSize({ width: 360, height: 740 })
  await openWorkspace(p, '/')
  for (const name of ['포탈', '반복 횟수', '단별 작업', '격자 자동 맞춤']) {
    await (await find(p, name, name)).getByText('예시로 체험하기').click()
    const lesson = p.locator('.miniPractice')
    await expect(lesson).toBeVisible()
    if (name === '포탈') {
      await lesson.locator('.portalPoint button').click()
      await expect(lesson.locator('canvas')).toBeVisible()
      await lesson.locator('.portalPoint button').click()
    } else if (name === '격자 자동 맞춤') {
      await button(p, '격자 자동 맞춤').click()
      await button(p, '1단 완료').click()
    } else {
      if (name === '단별 작업') {
        await lesson.getByText('코줄임').click()
        await expect(lesson.locator('output')).toContainText('58코')
      }
      for (let i = 1; i <= 4; i++) await button(p, i + '단 완료').click()
    }
    await expect(lesson.getByText('연습 완료')).toBeVisible()
    await button(p, '다시 해보기').click()
    await expect(lesson.getByText('연습 완료')).toHaveCount(0)
    await button(p, '닫기').click()
    await expect(button(p, '12단 완료')).toBeVisible()
    await expect(p.locator('.portalPoint')).toHaveCount(0)
  }
})

test('PDF tips can be dismissed and long distance navigation offers a portal', async ({ page: p }) => {
  await openWorkspace(p, '/')
  await pdf(p)
  const tip = p.locator('.featureTip')
  await expect(tip).toContainText('나란히')
  await button(p, '이 팁 다시 보지 않기').click()
  await p.reload()
  await expect(p.locator('.page .image canvas')).toBeVisible()
  await expect(tip).toHaveCount(0)
  for (const n of [6, 1, 6]) {
    await button(p, '쪽 선택').click()
    await button(p, n + '쪽').click()
    await expect(p.locator('[data-sheet="' + (n - 1) + '"] .image canvas')).toBeVisible()
  }
  await tip.getByText(/포탈/).click()
  await expect(p.locator('.page.portal')).toBeVisible()
  await button(p, '이동').click()
  await (
    await find(p, '서술과 차트 오가기', '페이지 보기 방식')
  )
    .getByText('다른 쪽 함께 보기', { exact: true })
    .click()
  await button(p, '1쪽').click()
  await expect(button(p, '함께 보기 닫기')).toBeVisible()
})

test('selecting a length goal starts a new unsaved length section', async ({ page: p }) => {
  await openWorkspace(p, '/')
  await pdf(p)
  await button(p, '도움말').click()
  await button(p, '길이에 맞춰 뜨기').click()
  await p.locator('.featureActions').getByText('바로 사용하기').first().click()
  const box = (await p.locator('.page.select').boundingBox())!
  await p.mouse.move(box.x + box.width * 0.22, box.y + 90)
  await p.mouse.down()
  await p.mouse.move(box.x + box.width / 2, box.y + 170, { steps: 6 })
  await p.mouse.up()
  await expect(button(p, '길이 도달')).toHaveAttribute('aria-pressed', 'true')
  await expect(p.locator('.featureTarget')).toBeInViewport()
})

test.describe('touch toolbar', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 740 } })
  test('hold reveals tool names without selecting a tool', async ({ page: p }) => {
    await openWorkspace(p, '/')
    const box = (await button(p, '형광펜').boundingBox())!
    const touch = await p.context().newCDPSession(p)
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: box.x + 10, y: box.y + 10 }],
    })
    await expect(p.locator('.toolbox[data-labels]')).toBeVisible()
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect(button(p, '이동')).toHaveAttribute('aria-pressed', 'true')
    await expect(p.locator('.toolbox[data-labels]')).toBeVisible()
    await button(p, '형광펜').tap()
    await expect(button(p, '형광펜')).toHaveAttribute('aria-pressed', 'true')
    await expect(p.locator('.toolbox[data-labels]')).toHaveCount(0)
  })
})
