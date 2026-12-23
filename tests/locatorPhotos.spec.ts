import { test, expect } from '@playwright/test'
import { openWorkspace, selectSection, allowRapidRows } from './openWorkspace'
import path from 'node:path'

for (const { file, box, rows } of [
  { file: '02-소매.png', box: [0.135, 0.05, 0.96, 0.981], rows: 93 },
  { file: '03-무늬뜨기-A.png', box: [0.09, 0.025, 0.8, 0.605], rows: 70 },
  { file: '07-소매-가로촬영.png', box: [0.03, 0.075, 0.919, 0.59], rows: 26 },
  { file: '08-배색-차트12.png', box: [0.18, 0.25, 0.91, 0.84], rows: 32 },
  { file: '05-반복-배색.png', box: [0.1, 0.12, 0.98, 0.876], rows: 42 },
  { file: '06-계단형-배색.png', box: [0.03, 0.06, 0.98, 0.96], rows: 80 },
  { file: '04-무늬뜨기-B.png', box: [0.12, 0.064, 0.98, 0.87], rows: 112 },
  { file: '01-앞판.png', box: [0.02, 0.03, 0.508, 0.938], rows: 134 },
]) {
  test('loose chart ' + file, async ({ page: p }) => {
    test.skip(!process.env.LOCATOR_PHOTOS)
    test.setTimeout(90000)
    await p.setViewportSize({ width: 1450, height: 1240 })
    await openWorkspace(p, '/')
    const click = (name: string) => p.getByRole('button', { name, exact: true }).click({ timeout: 8000 })
    await p.getByLabel('도안 사진').setInputFiles(path.join(process.env.LOCATOR_PHOTOS!, file))
    await expect(p.locator('.page .image canvas')).toBeVisible()
    await expect(p.getByText('도안을 여는 중…', { exact: true })).toHaveCount(0)
    if (rows === 93) await allowRapidRows(p)
    if (rows === 26) {
      await expect(p.locator('.page .image canvas')).toHaveAttribute('width', /^[0-9]{4}$/)
      await click('페이지 회전')
      await click('오른쪽으로 90° 회전')
    }
    await click('구간 지정')
    await click('차트형')
    await selectSection(p, box[0], box[1], box[2], box[3])
    const review = p.locator('.cornerCheck')
    await expect(review).toBeVisible({ timeout: 15000 })

    if (rows === 80) {
      await expect(review.locator('.gridOptions button')).toHaveCount(3)
      for (const [name, n] of [
        ['위쪽 차트', 5],
        ['오른쪽 차트', 70],
        ['큰 차트', 80],
      ] as const) {
        if (n === 5) await review.locator('.gridPin').nth(2).click()
        else await click(name + ' · ' + n + '단')
        await expect(review.locator('.gridRowInput')).toHaveValue(String(n))
        if (n !== 80) await click('차트 다시 선택')
      }
    } else if (rows === 42 || rows === 32 || rows === 26) {
      await expect(review.locator('.gridRowInput')).toHaveValue(String(rows))
      await expect(review.locator('.gridTrim input')).not.toBeChecked()
    } else if (rows === 112) {
      await expect(review.locator('.gridRowInput')).toHaveValue('112')
      await expect(review.locator('.gridTrim input')).toBeChecked()
    } else if (rows === 93) {
      await click('아래쪽 차트 · 93단')
      await expect(review.locator('.gridRowInput')).toHaveValue('93')
      await click('차트 다시 선택')
      await p.setViewportSize({ width: 375, height: 812 })
      await click('두 차트 이어서 뜨기')
      await expect(review).toBeVisible()
      expect(await review.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      await p.setViewportSize({ width: 1450, height: 1240 })
      await expect(review).toContainText('위 5단')
    } else {
      const field = review.locator('.gridRowInput')
      // The front panel can include the empty strip below the first row.
      // Verify the actual scan, without typing the expected answer.
      if (rows === 134 && (await field.inputValue()) === '135')
        await review.locator('.gridTrim input').check()
      await expect(field).toHaveValue(String(rows))
    }
    if (rows === 93) await click('위쪽 차트 조정')
    if (rows === 32) {
      await click('마지막 단 · 32')
      await click('오른쪽 끝')
      await p.setViewportSize({ width: 375, height: 812 })
      expect(await review.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      await p.setViewportSize({ width: 1369, height: 960 })
      const end = review.locator('.scanHandle').nth(1)
      await expect(end).toBeInViewport()
      await expect
        .poll(() =>
          review.locator('.inspectWindow canvas').evaluate((c: HTMLCanvasElement) => c.width > 500),
        )
        .toBe(true)
      const pos = (await end.boundingBox())!
      const left = pos.x + pos.width / 2,
        top = pos.y + pos.height / 2
      await p.mouse.move(left, top)
      await p.mouse.down()
      await p.mouse.move(left - 14, top + 2, { steps: 6 })
      await p.mouse.up()
      await click('끝점 왼쪽으로')
      const moved = await end.evaluate((el) => [el.style.left, el.style.top])
      await click('조정 완료')
      await click('다시 조정')
      expect(await end.evaluate((el) => [el.style.left, el.style.top])).toEqual(moved)
      await expect(review.locator('.gridRowInput')).toHaveValue('32')
    }
    await review.locator('button.primary').click()
    await expect(review.locator('.scanViews')).toBeVisible()
    await expect(review.locator('.scanSheet canvas')).toBeVisible()
    await click('원본 보기')
    await expect(review.locator('.scanHandle')).toHaveCount(0)
    await click('이대로 확인')
    await expect(p.getByLabel('단수', { exact: true })).toHaveValue(String(rows), { timeout: 12000 })
    await click('뜨기 시작')
    const stripe = p.getByTestId('active-row')
    await expect(stripe).toBeVisible()
    await expect(p.locator('.saveStatus')).toHaveText('기기에 저장됨')
    const points = await stripe.getAttribute('points')
    // The rotated sleeve may be straight, with no intermediate curve samples.
    if (rows !== 26) expect(points!.split(' ').length).toBeGreaterThan(4)
    if (rows === 112) {
      // At the midpoint the last printed rule bows well above its chord.
      const path = points!.split(' ').map((p) => p.split(',').map(Number))
      const mid = Math.floor(path.length / 4)
      expect((path[0][1] + path[2 * mid][1]) / 2 - path[mid][1]).toBeGreaterThan(0.006)
    }
    if (rows === 80) {
      const path = points!.split(' ').map((p) => p.split(',').map(Number))
      const last = path.length / 2 - 1
      // The left quarter dips below the ends of the bottom rule.
      expect(path[Math.round(last * 0.24)][1] - path[last][1]).toBeGreaterThan(0.015)
    }
    if (rows === 134) {
      // The lower rows are inset. The displayed boundary must extend to the
      // projected left edge of the wider upper half (about 125 of 1548 px).
      const left = Math.min(...points!.split(' ').map((p) => Number(p.split(',')[0])))
      expect(left).toBeGreaterThan(0.075)
      expect(left).toBeLessThan(0.086)
    }
    await p.reload()
    await expect(stripe).toHaveAttribute('points', points!)
    await click('1단 완료')
    await expect(stripe).not.toHaveAttribute('points', points!)
    if (rows === 93) {
      expect(points!.split(' ').length).toBeGreaterThan(30)
      for (let i = 2; i <= 93; i++) await click(i + '단 완료')
      await expect(p.getByRole('button', { name: '1단 완료', exact: true })).toBeVisible()
      expect(Number((await stripe.getAttribute('points'))!.split(',')[1].split(' ')[0])).toBeLessThan(0.22)
    }
  })
}
