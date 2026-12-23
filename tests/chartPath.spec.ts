import { test, expect, type Page } from '@playwright/test'
import { allowRapidRows, openWorkspace } from './openWorkspace'
import { PDFDocument, rgb } from 'pdf-lib'

async function setup(p: Page, align = false) {
  await openWorkspace(p, '/')
  await allowRapidRows(p)
  const doc = await PDFDocument.create()
  const sheet = doc.addPage([600, 400])
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 12; col++) {
      if ((row < 2 || row >= 4) && col >= 4 && col < 8) continue
      sheet.drawRectangle({
        x: 120 + 30 * col,
        y: 80 + 30 * row,
        width: 30,
        height: 30,
        borderColor: rgb(0.25, 0.25, 0.25),
        borderWidth: 1,
      })
    }
  }
  await p
    .getByLabel('도안 파일')
    .setInputFiles({ name: 'grid.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) })
  const click = (name: string) => p.getByRole('button', { name, exact: true }).click()
  await click('도안 열기')
  const canvas = p.locator('.page .image canvas')
  await canvas.waitFor()
  await click('구간 지정')
  await click('차트형')
  const box = (await canvas.boundingBox())!
  await p.mouse.click(box.x + 0.2 * box.width, box.y + 0.2 * box.height)
  await p.mouse.click(box.x + 0.8 * box.width, box.y + 0.8 * box.height)
  await click('차트 펼치기')
  await click('이대로 확인')
  await expect(p.locator('.chartGuess')).toContainText('8단으로 추정')
  await expect(p.getByLabel('단수', { exact: true })).toHaveValue('8')
  if (align) {
    await click('차트 조정')
    await click('격자 자동 맞춤')
    await expect(p.locator('dialog [role="status"]')).toContainText('8단에 맞췄어요')
    await click('적용')
  } else {
    // Exercise unfitted paths too, since new charts now start aligned.
    await click('확대 확인')
    await click('사각형으로 초기화')
    await click('적용')
  }
  await click('격자 따라가기')
  await p.locator('.pathSheet svg').waitFor()
  return click
}
async function tap(p: Page, col: number, row: number) {
  const el = p.locator('.pathSheet canvas')
  const box = (await el.boundingBox())!
  await el.click({ position: { x: (box.width * (col + 0.5)) / 12, y: (box.height * (7.5 - row)) / 8 } })
}
test('select a branch, stop at a gap, resume after a fork and undo', async ({ page: p }, info) => {
  const click = await setup(p)
  await expect(p.locator('.pathHere')).toHaveCount(2)
  await tap(p, 9, 0)
  await click('오른쪽으로')
  await p.getByRole('dialog').screenshot({ path: info.outputPath('choose.png') })
  await click('적용')
  await click('뜨기 시작')
  const row = p.getByTestId('active-row')
  const width = async () => row.evaluate((el) => (el as SVGPolygonElement).getBBox().width)
  await expect(row).toHaveAttribute('data-direction', 'ltr')
  expect(await width()).toBeCloseTo(0.15, 2)
  await click('1단 완료')
  await expect(row).toHaveAttribute('data-direction', 'rtl')
  expect(await width()).toBeCloseTo(0.2, 2)
  await click('2단 완료')
  expect(await width()).toBeCloseTo(0.6, 2)
  await click('3단 완료')
  await click('4단 완료')
  await expect(p.locator('.pathCandidate')).toHaveCount(2)
  await expect(row).toHaveCount(0)
  await click('시작 칸 선택')
  await p.locator('.pathSheet svg').waitFor()
  await tap(p, 0, 4)
  await click('오른쪽으로')
  await click('적용')
  await expect(row).toHaveAttribute('data-direction', 'ltr')
  const x = await row.evaluate((el) => (el as SVGPolygonElement).getBBox().x)
  await click('5단 완료')
  await expect(row).toHaveAttribute('data-direction', 'rtl')
  expect(await row.evaluate((el) => (el as SVGPolygonElement).getBBox().x)).toBeCloseTo(x, 3)
  await click('한 단 되돌리기')
  await p.reload()
  await expect(row).toHaveAttribute('data-direction', 'ltr')
  expect(await width()).toBeCloseTo(0.2, 2)
  await click('설정 및 백업')
  await click('백업 및 복원')
  const download = p.waitForEvent('download')
  await click('현재 도안 백업')
  const path = info.outputPath('branch.knit.zip')
  await (await download).saveAs(path)
  await p.getByLabel('백업 파일').setInputFiles(path)
  await expect(p.locator('dialog')).toHaveCount(0)
  await expect(row).toHaveAttribute('data-direction', 'ltr')
  expect(await width()).toBeCloseTo(0.2, 2)
  const rect = (await row.boundingBox())!
  await p.mouse.click(rect.x + rect.width / 2, rect.y + rect.height / 2)
  await p.locator('.pathSheet svg').waitFor()
  await click('직접 범위 지정')
  await tap(p, 11, 4)
  await tap(p, 9, 4)
  await click('적용')
  await expect(row).toHaveAttribute('data-direction', 'rtl')
  expect(await width()).toBeCloseTo(0.1, 2)
  await click('시작 칸 변경')
  await click('격자 따라가기 해제')
  await expect(p.locator('.rowBand')).toHaveCount(1)
})
test('crop a fitted chart at a chosen start without losing the measured rows', async ({ page: p }) => {
  const click = await setup(p, true)
  await expect(p.locator('.pathHere')).toHaveCount(2)
  await tap(p, 3, 1)
  await click('왼쪽으로')
  await click('적용')
  await expect(p.getByLabel('단수', { exact: true })).toHaveValue('7')
  await click('뜨기 시작')
  const row = p.getByTestId('active-row')
  await expect(row).toHaveClass('chartStripe')
  await expect(p.locator('.saveStatus')).toHaveText('기기에 저장됨')
  const points = await row.getAttribute('points')
  await p.reload()
  await expect(row).toHaveAttribute('points', points!)
})
test('start above the bottom in a new round chart and keep the direction', async ({ page: p }, info) => {
  const click = await setup(p)
  await p.setViewportSize({ width: 375, height: 812 })
  await tap(p, 3, 1)
  await click('왼쪽으로')
  await p.getByRole('dialog').screenshot({ path: info.outputPath('mobile.png') })
  await click('적용')
  await expect(p.getByLabel('단수', { exact: true })).toHaveValue('7')
  await p.getByLabel('첫 단의 면').selectOption('3')
  await click('뜨기 시작')
  const row = p.getByTestId('active-row')
  await expect(row).toHaveAttribute('data-direction', 'rtl')
  await click('1단 완료')
  await expect(row).toHaveAttribute('data-direction', 'rtl')
  await p.screenshot({ path: info.outputPath('reader.png') })
})
