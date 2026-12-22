import { test, expect } from '@playwright/test'
import { PDFDocument } from 'pdf-lib'
import { allowRapidRows, openWorkspace, selectSection } from './openWorkspace'

test('per-piece changes and within-row counts survive reload and undo', async ({ page: p }, info) => {
  await openWorkspace(p, '/')
  await allowRapidRows(p)
  const click = (name: string) => p.getByRole('button', { name, exact: true }).click()
  await click('작업 관리')
  await click('단별 작업')
  await click('단별 작업 설정')
  await click('부위별 코 수')
  await p.getByLabel('부위 이름').first().fill('몸통')
  await p.getByLabel('부위 이름').last().fill('소매')
  await p.getByLabel('시작 코 수').first().fill('68')
  await p.getByLabel('시작 코 수').last().fill('52')
  await click('한 단 안의 반복')
  await p.getByLabel('작업 이름').last().fill('늘림')
  await p.getByLabel('첫 작업 단').last().fill('12')
  await p.getByLabel('간격 (단)').last().fill('2')
  await p.getByLabel('코 증감', { exact: true }).last().fill('2')
  await p.getByLabel('부위 선택').last().selectOption('1')
  await click('저장')
  await expect(p.locator('.partCounts')).toContainText('52 → 54코')
  await click('늘림 +1')
  await click('12단 완료')
  await expect(p.getByRole('dialog')).toContainText('1/2')
  await click('취소')
  await expect(p.locator('.withinRow')).toContainText('1 / 2')
  await p.reload()
  await expect(p.locator('.withinRow')).toContainText('1 / 2')
  await click('설정 및 백업')
  await click('백업 및 복원')
  const download = p.waitForEvent('download')
  await click('현재 도안 백업')
  const path = info.outputPath('rows.knit.zip')
  await (await download).saveAs(path)
  await p.getByLabel('백업 파일').setInputFiles(path)
  await expect(p.locator('dialog')).toHaveCount(0)
  await expect(p.locator('.withinRow')).toContainText('1 / 2')
  await p.setViewportSize({ width: 375, height: 812 })
  await p.locator('.meter').screenshot({ path: info.outputPath('mobile.png') })
  await click('늘림 +1')
  await click('12단 완료')
  await expect(p.locator('.withinRow')).toHaveCount(0)
  await expect(p.locator('.partCounts')).toContainText('54코')
  await click('한 단 되돌리기')
  await expect(p.locator('.withinRow')).toContainText('2 / 2')
  await click('12단 완료')
  await click('13단 완료')
  await expect(p.locator('.withinRow')).toContainText('0 / 2')
})

test('multiple PDFs keep text, page order, and bounded detail layers above 400%', async ({ page: p }) => {
  await openWorkspace(p, '/')
  async function file(name: string, text: string) {
    const pdf = await PDFDocument.create()
    pdf.addPage([1100, 350]).drawText(text, { x: 20, y: 185 })
    return { name, mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()) }
  }
  const files = await Promise.all([
    file('chart.pdf', 'Chart'),
    file('main.pdf', 'Sizes: XS S M L / Sample size: M'),
  ])
  const click = (name: string) => p.getByRole('button', { name, exact: true }).click()
  const upload = async () => {
    await p.getByLabel('도안 파일').setInputFiles(files)
    await p.getByLabel('앞으로 이동').last().click()
    await click('다음')
  }
  await upload()
  await expect(p.locator('.sizeOptions button')).toHaveCount(4)
  await click('도안 열기')
  await expect(p.locator('.bookName')).toContainText('main')
  await expect(p.getByRole('button', { name: '쪽 선택' })).toContainText('1 / 2')
  for (let i = 0; i < 25; i++) await click('확대')
  await expect(p.locator('.zoom')).toContainText('550%')
  const detail = p.locator('.pdfDetail canvas')
  await expect(detail).toBeVisible()
  expect(await detail.evaluate((c: HTMLCanvasElement) => c.width * c.height)).toBeLessThan(5600000)
  await upload()
  await expect(p.locator('.zoom')).toContainText('550%')
  await expect(p.getByRole('dialog')).toHaveCount(0)
})

test('multiple cropped PDF strips follow separate cycles in one section', async ({ page: p }, info) => {
  await openWorkspace(p, '/')
  await allowRapidRows(p)
  const doc = await PDFDocument.create()
  for (let i = 0; i < 2; i++) {
    const page = doc.addPage([600, 360])
    for (let j = 0; j < 10; j++)
      page.drawText(
        (i ? 'B' : 'A') + '    ' + String(j + 1) + '   /    O    /    O    /    O    /    O    /',
        { x: 140, y: 80 + j * 20, size: 12 },
      )
  }
  const click = (name: string) => p.getByRole('button', { name, exact: true }).click()
  await p.getByLabel('도안 파일').setInputFiles({
    name: 'sample.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await doc.save()),
  })
  await click('도안 열기')
  async function crop() {
    const canvas = p.locator('.page .image canvas')
    await canvas.waitFor()
    const box = (await canvas.boundingBox())!
    await p.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.25)
    await p.mouse.down()
    await p.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.8, { steps: 8 })
    await p.mouse.up()
  }
  await click('작업 관리')
  await click('참고 고정')
  await crop()
  await click('참고 자료 관리')
  await click('참고 자료 추가')
  await click('다음 쪽')
  await crop()
  await click('참고 창 닫기')
  await click('구간 지정')
  await click('서술형')
  await selectSection(p, 0.2, 0.25, 0.7, 0.8)
  await click('차트 ↑')
  await p.getByLabel('단수', { exact: true }).fill('10')
  await p.locator('.motifToggle').click()
  for (let i = 0; i < 2; i++) {
    await click('무늬 추가')
    await p
      .getByLabel('무늬 단수')
      .last()
      .fill(String(i + 5))
    await p
      .locator('.motifField select')
      .last()
      .selectOption({ index: i + 1 })
  }
  await click('뜨기 시작')
  await click('모든 차트')
  const strips = p.locator('.chartStack .motifCrop canvas')
  await expect(strips).toHaveCount(2)
  await expect(p.locator('.chartStack small')).toHaveText(['2쪽 · 1단', '1쪽 · 1단'])
  await click('1단 완료')
  await expect(p.locator('.chartStack small')).toHaveText(['2쪽 · 2단', '1쪽 · 2단'])
  await expect
    .poll(() => strips.evaluateAll((els) => els.every((el) => (el as HTMLCanvasElement).width > 10)))
    .toBe(true)
  await click('한 단 되돌리기')
  await expect(p.locator('.chartStack small')).toHaveText(['2쪽 · 1단', '1쪽 · 1단'])
  for (let i = 1; i <= 5; i++) await click(i + '단 완료')
  await expect(p.locator('.chartStack small')).toHaveText(['2쪽 · 1단', '1쪽 · 6단'])
  await p.setViewportSize({ width: 375, height: 812 })
  await p.locator('.meter').screenshot({ path: info.outputPath('charts.png') })
  await click('페이지 보기 방식')
  await click('전체화면')
  await click('모든 차트')
  await expect(p.locator('.fullDock .motifGuide')).toHaveCount(2)
  await click('6단 완료')
  await expect(p.locator('.chartStack small')).toHaveText(['2쪽 · 2단', '1쪽 · 1단'])
})
