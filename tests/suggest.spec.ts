import { expect, test, type Page } from '@playwright/test'

// A small text PDF made in memory, with no external pattern assets.
function pdf(lines: string[]) {
  const text = lines
    .map((line, i) => 'BT /F 12 Tf 40 ' + (320 - i * 16) + ' Td (' + line + ') Tj ET')
    .join('\n')
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 400] /Resources << /Font << /F 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Length ' + text.length + ' >>\nstream\n' + text + '\nendstream',
  ]
  let content = '%PDF-1.4\n'
  const entries = ['0000000000 65535 f ']
  objects.forEach((object, i) => {
    entries.push(String(content.length).padStart(10, '0') + ' 00000 n ')
    content += i + 1 + ' 0 obj\n' + object + '\nendobj\n'
  })
  const start = content.length
  return Buffer.from(
    content +
      'xref\n0 6\n' +
      entries.join('\n') +
      '\ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' +
      start +
      '\n%%EOF\n',
  )
}
const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
async function select(p: Page, lines: string[]) {
  await p.goto('/')
  await p
    .getByLabel('도안 파일')
    .setInputFiles({ name: 'rows.pdf', mimeType: 'application/pdf', buffer: pdf(lines) })
  await btn(p, '구간 지정').click()
  const a = (await p.locator('.page canvas').boundingBox())!
  await p.mouse.move(a.x + 0.07 * a.width, a.y + 0.14 * a.height)
  await p.mouse.down()
  await p.mouse.move(a.x + 0.9 * a.width, a.y + 0.45 * a.height, { steps: 6 })
  await p.mouse.up()
  await btn(p, '자동 연결 검토').click()
  await p.locator('.linkPaper canvas').waitFor()
}
test('suggestions are staged until applied and reuse shared rows with an optional final stop', async ({
  page: p,
}) => {
  await select(p, [
    'Row 1: knit',
    'to end',
    'Row 2 and all even rows: purl',
    'Row 3: repeat row 1.',
    'Stop here on the final repeat after Row 2.',
  ])
  await expect(p.getByLabel('한 번에 뜰 단수')).toHaveValue('4')
  await btn(p, '3단').click()
  await expect(p.locator('.autoSummary')).toContainText('3단 → 원문 1단')
  await p.locator('.linkEditor footer button').first().click()
  await expect(p.locator('.linkEntry')).not.toContainText('단 연결 수정')
  await btn(p, '자동 연결 검토').click()
  await btn(p, '연결 적용').click()
  await p.getByLabel('반복 횟수', { exact: true }).fill('3')
  await expect(p.locator('.repeatTotal')).toContainText('총 12단')
  await btn(p, '2단 적용').click()
  await expect(p.locator('.repeatTotal')).toContainText('총 10단')
  await btn(p, '뜨기 시작').click()
  await p.reload()
  await p.locator('.mode').click()
  await expect(btn(p, '단 연결 수정')).toBeVisible()
  await expect(p.locator('.repeatTotal')).toContainText('총 10단')
})
test('omitted rows block apply until manually linked', async ({ page: p }) => {
  await select(p, ['Row 1: knit', 'purl', 'Row 3: knit'])
  await expect(p.getByLabel('연결할 단')).toHaveValue('2')
  await expect(btn(p, '연결 적용')).toBeDisabled()
  const a = (await p.locator('.linkPaper canvas').boundingBox())!
  await p.mouse.move(a.x + 25, a.y + 0.21 * a.height)
  await p.mouse.down()
  await p.mouse.move(a.x + 25, a.y + 0.35 * a.height)
  await p.mouse.up()
  await expect(btn(p, '연결 적용')).toBeEnabled()
})
test('choose one size, use its default and leave the saved region unchanged after changing sizes', async ({
  page: p,
}) => {
  await p.goto('/')
  await p
    .getByLabel('도안 파일')
    .setInputFiles({
      name: 'sizes.pdf',
      mimeType: 'application/pdf',
      buffer: pdf([
        'Sizes: XS S M L',
        'Row 1: knit',
        'Row 2: purl',
        'Repeat rows 1-2 a total of 2 [4, 6, 8] times',
      ]),
    })
  await btn(p, '내 사이즈').click()
  await p.locator('.patternSizes button').nth(2).click()
  await btn(p, '저장').click()
  await expect(p.locator('.sizeMark')).toHaveCount(1)
  await btn(p, '구간 지정').click()
  const a = (await p.locator('.page canvas').boundingBox())!
  await p.mouse.move(a.x + 0.06 * a.width, a.y + 0.16 * a.height)
  await p.mouse.down()
  await p.mouse.move(a.x + 0.92 * a.width, a.y + 0.4 * a.height, { steps: 6 })
  await p.mouse.up()
  await btn(p, '자동 연결 검토').click()
  await expect(p.locator('.sizeHint')).toContainText('반복 6회')
  await btn(p, '연결 적용').click()
  await expect(p.locator('.repeatTotal')).toContainText('총 12단')
  await btn(p, '뜨기 시작').click()
  await p.reload()
  await expect(p.locator('.sizeMark')).toHaveCount(1)
  await btn(p, '도안 관리').click()
  await p.locator('dialog .menuItem').filter({ hasText: '내 사이즈' }).click()
  await p.locator('.patternSizes button').first().click()
  await btn(p, '저장').click()
  await p.locator('.mode').click()
  await expect(p.locator('.repeatTotal')).toContainText('총 12단')
})
