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

test('first import stages name and size, cancel discards, reopening preserves the choice', async ({
  page: p,
}) => {
  await p.goto('/')
  const file = {
    name: 'project.pdf',
    mimeType: 'application/pdf',
    buffer: pdf([
      'Sizes: XS, S, M, L, XL',
      'Row 1: knit',
      '10 [12, 14, 16, 18] sts',
      '20 (22) 24 (26) 28 cm',
    ]),
  }
  const upload = () => p.getByLabel('도안 파일').setInputFiles(file)
  const dialog = p.getByRole('dialog', { name: '새 도안' })
  const name = dialog.getByLabel('도안 이름', { exact: true })
  const open = dialog.getByRole('button', { name: '도안 열기' })
  await upload()
  await expect(name).toHaveValue('project')
  await expect(dialog.locator('.sizeOptions button')).toHaveCount(5)
  await expect(dialog.locator('[aria-pressed=true]')).toHaveCount(0)
  await name.fill('  ')
  await expect(open).toBeDisabled()
  await dialog.getByRole('button', { name: '취소' }).click()
  await expect(dialog).toHaveCount(0)
  await upload()
  await expect(name).toHaveValue('project')
  await name.fill('나의 도안')
  await dialog.locator('.sizeOptions button').nth(2).click()
  await open.click()
  await expect(p.locator('.bookName b')).toHaveText('나의 도안')
  await expect(p.locator('.sizeBadge')).toHaveText('M · 3번째')
  const highlights = p.locator('.page .sizeMark')
  await expect(highlights).toHaveCount(3)
  const pos = () => highlights.nth(1).evaluate((el) => (el as HTMLElement).style.left)
  const previous = await pos()
  await btn(p, '확대').click()
  expect(await pos()).toBe(previous)
  await p.reload()
  await upload()
  await expect(p.getByText('저장된 도안을 이어서 열었어요.')).toBeVisible()
  await expect(dialog).toHaveCount(0)
  await expect(p.locator('.sizeBadge')).toHaveText('M · 3번째')
  await p.locator('.sizeBadge').click()
  await p.locator('.sizeOptions button').nth(4).click()
  await btn(p, '저장').click()
  await expect(p.locator('.sizeBadge')).toHaveText('XL · 5번째')
  await expect(highlights).toHaveCount(3)
  expect(parseFloat(await pos())).toBeGreaterThan(parseFloat(previous))
  await btn(p, '형광펜').click()
  const canvas = (await p.locator('.page canvas').boundingBox())!
  await p.mouse.click(canvas.x + canvas.width * 0.25, canvas.y + canvas.height * 0.32)
  await btn(p, '필기 끝').click()
  await expect(p.locator('.marks rect')).toHaveCount(1)
  await p.locator('.sizeBadge').click()
  await p.getByLabel('PDF에서 내 사이즈 강조').uncheck()
  await btn(p, '저장').click()
  await p.reload()
  await expect(p.locator('.sizeBadge')).toHaveText('XL · 5번째')
  await expect(p.locator('.marks rect')).toHaveCount(1)
  await expect(highlights).toHaveCount(0)
  await p.locator('.sizeBadge').click()
  await p.getByLabel('PDF에서 내 사이즈 강조').check()
  await btn(p, '저장').click()
  await expect(highlights).toHaveCount(3)
  await p.locator('.sizeBadge').click()
  await btn(p, '선택 해제').click()
  await expect(highlights).toHaveCount(0)
  await expect(p.locator('.marks rect')).toHaveCount(1)
})

test('a PDF without a list accepts manual size input at import', async ({ page: p }) => {
  await p.goto('/')
  await p
    .getByLabel('도안 파일')
    .setInputFiles({ name: 'notes.pdf', mimeType: 'application/pdf', buffer: pdf(['Row 1: knit']) })
  await p.getByLabel('이 도안에서 뜰 사이즈').fill('Size A')
  await p.getByLabel('사이즈 순서').fill('2')
  await p.getByRole('dialog').getByRole('button', { name: '도안 열기' }).click()
  await expect(p.locator('.sizeBadge')).toHaveText('Size A · 2번째')
})

test('a PDF with explicit sizes and row numbers only uses manual links and repeats', async ({
  page: p,
}) => {
  await p.goto('/')
  await p.getByLabel('도안 파일').setInputFiles({
    name: 'sizes.pdf',
    mimeType: 'application/pdf',
    buffer: pdf([
      'Sizes: XS S M L',
      'Row 1: knit',
      'Row 2: purl',
      'Repeat rows 1-2 a total of 2 [4, 6, 8] times',
    ]),
  })
  await p.getByRole('dialog').getByRole('button', { name: '도안 열기' }).click()
  const openSize = async () => {
    await expect(p.locator('.bookName b')).toHaveText('sizes')
    await btn(p, '도안 관리').click()
    await p.locator('dialog .menuItem').filter({ hasText: '내 사이즈' }).click()
  }
  await openSize()
  const input = p.getByLabel('이 도안에서 뜰 사이즈')
  await expect(input).toHaveValue('')
  await btn(p, 'PDF에서 찾기').click()
  await expect(p.locator('.sizeOptions button')).toHaveCount(4)
  await btn(p, '직접 입력').click()
  await input.fill('M')
  await btn(p, '저장').click()
  await expect(p.locator('.sizeBadge')).toHaveText('M')
  await btn(p, '구간 지정').click()
  const a = (await p.locator('.page canvas').boundingBox())!
  await p.mouse.move(a.x + 0.06 * a.width, a.y + 0.16 * a.height)
  await p.mouse.down()
  await p.mouse.move(a.x + 0.92 * a.width, a.y + 0.4 * a.height, { steps: 6 })
  await p.mouse.up()
  await btn(p, '단 연결').click()
  await p.locator('.linkPaper canvas').waitFor()
  await expect(p.locator('.linkRows .mapped, .sizeMark')).toHaveCount(0)
  await expect(btn(p, '연결 적용')).toBeDisabled()
  await p.getByLabel('한 번에 뜰 단수').fill('2')
  const box = (await p.locator('.linkPaper').boundingBox())!
  for (const y of [0.3, 0.46]) {
    await p.mouse.click(box.x + box.width / 2, box.y + box.height * y)
  }
  await btn(p, '연결 적용').click()
  const times = p.getByLabel('반복 횟수', { exact: true })
  await expect(times).toHaveValue('1')
  await times.fill('9')
  await btn(p, '뜨기 시작').click()
  await p.reload()
  await openSize()
  await expect(input).toHaveValue('M')
  await btn(p, '선택 해제').click()
  await expect(p.locator('.sizeBadge')).toHaveCount(0)
  await p.locator('.mode').click()
  await expect(btn(p, '단 연결 수정')).toBeVisible()
  await expect(p.locator('.repeatTotal')).toContainText('총 18단')
})

test('manual size and position stay readable alongside ordinary highlights, including after backup', async ({
  page: p,
}, info) => {
  await p.goto('/')
  await p.getByLabel('도안 파일').setInputFiles({
    name: 'manual-long-pattern-name.pdf',
    mimeType: 'application/pdf',
    buffer: pdf(['Sizes: XS S M L XL', '10 12 14 16 18 sts']),
  })
  await p.getByRole('dialog').getByRole('button', { name: '도안 열기' }).click()
  await expect(p.locator('.bookName b')).toHaveText('manual-long-pattern-name')
  await btn(p, '도안 관리').click()
  await btn(p, '내 사이즈').click()
  const badge = p.locator('.sizeBadge')
  const order = p.getByLabel('사이즈 순서')
  await p.getByLabel('이 도안에서 뜰 사이즈').fill('XL')
  await expect(order).toHaveValue('')
  for (const bad of ['0', '-1', '2.5', '100000']) {
    await order.fill(bad)
    await expect(btn(p, '저장')).toBeDisabled()
  }
  await order.fill('５')
  await btn(p, '저장').click()
  await expect(badge).toHaveText('XL · 5번째')
  await btn(p, '형광펜').click()
  const canvas = (await p.locator('.page canvas').boundingBox())!
  await p.mouse.click(canvas.x + canvas.width * 0.32, canvas.y + canvas.height * 0.23)
  const marks = p.locator('.marks rect')
  await expect(marks).toHaveCount(1)
  await btn(p, '필기 끝').click()
  await btn(p, '작업 로그').click()
  await btn(p, '시작').click()
  await btn(p, '닫기').click()
  await btn(p, '도안 잠금').click()
  for (const width of [320, 390, 661, 820, 886, 1081, 1440]) {
    await p.setViewportSize({ width, height: 830 })
    await expect(badge).toBeInViewport({ ratio: 1 })
    expect(await p.locator('header').evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0)
    expect((await p.locator('.bookName b').boundingBox())!.width).toBeGreaterThan(24)
  }
  await btn(p, '도안 잠금 해제').click()
  await btn(p, '설정 및 백업').click()
  await btn(p, '백업 및 복원').click()
  const download = p.waitForEvent('download')
  await btn(p, '현재 도안 백업').click()
  const file = info.outputPath('size.knit.zip')
  await (await download).saveAs(file)
  await p.getByLabel('백업 파일').setInputFiles(file)
  await expect(p.locator('dialog')).toHaveCount(0)
  await p.reload()
  await expect(badge).toHaveText('XL · 5번째')
  await badge.click()
  await expect(order).toHaveValue('5')
  await order.fill('')
  await btn(p, '저장').click()
  await expect(badge).toHaveText('XL')
  await expect(marks).toHaveCount(1)
})
