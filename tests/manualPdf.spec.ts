import { allowRapidRows, openWorkspace, selectSection } from './openWorkspace'
import { expect, test, type Page } from '@playwright/test'

// A small text PDF made in memory, with no external pattern assets.
function pdf(lines: string[]) {
  const text = lines
    .map((line, i) => 'BT /F 12 Tf 40 ' + (320 - i * 16) + ' Td (' + line + ') Tj ET')
    .join('\n')
  return pdfStream(text)
}

function pdfStream(text: string) {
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

test('mobile pattern pickers request PDFs and images separately in an embedded browser', async ({
  browser,
}, info) => {
  const p = await browser.newPage({
    viewport: { width: 360, height: 790 },
    hasTouch: true,
    locale: 'ko-KR',
    userAgent: 'Mozilla/5.0 (Linux; Android 13; Mobile; wv) AppleWebKit/537.36 Threads 345.0',
  })
  await p.goto(info.project.use.baseURL!)
  await expect(p.locator('.browserHint')).toBeVisible()
  await btn(p, '여기서 계속하기').tap()
  await btn(p, '내 도안 불러오기').tap()
  await expect(p.locator('.browserHint')).toHaveCount(0)
  await p.screenshot({ path: info.outputPath('mobile-add.png') })
  const choose = async (label: string) => {
    const pending = p.waitForEvent('filechooser')
    await btn(p, label).tap()
    return await pending
  }
  const pdfPicker = await choose('PDF 열기')
  expect(await pdfPicker.element().getAttribute('accept')).toBe('application/pdf')
  await pdfPicker.setFiles({
    name: 'Pattern',
    mimeType: 'application/octet-stream',
    buffer: pdf(['Row 1: knit.']),
  })
  await btn(p, '도안 열기').tap()
  await expect(p.locator('.page canvas')).toBeVisible()
  await btn(p, '상단 메뉴').tap()
  await btn(p, '도안 추가').tap()
  const photoPicker = await choose('사진 열기')
  expect(await photoPicker.element().getAttribute('accept')).toBe('image/jpeg,image/png')
  await photoPicker.setFiles('public/icon-192.png')
  await expect(p.locator('.bookName')).toContainText('icon-192')
  await p.close()
})

test('paper menu on a PDF keeps reading progress independent from reusable boxes, marks, pins and notes', async ({
  page: p,
}, info) => {
  await openWorkspace(p, '/')
  await p.getByLabel('도안 파일').setInputFiles({
    name: 'menu.pdf',
    mimeType: 'application/pdf',
    buffer: pdf(['Row 1: knit all', 'Row 2: purl all', 'Row 3: knit all']),
  })
  const click = (name: string) => btn(p, name).click()
  await click('도안 열기')
  await expect(btn(p, '1단 완료')).toBeVisible()
  const paper = p.locator('.page canvas')
  await paper.waitFor()
  const a = (await paper.boundingBox())!
  const point = (x: number, y: number) =>
    p.mouse.click(a.x + x * a.width, a.y + y * a.height, { button: 'right' })
  const pick = (name: string) => p.getByRole('menuitem', { name, exact: true }).click()
  const checkbox = p.getByRole('checkbox', { name: '체크박스' })
  await point(0.35, 0.19)
  await p.mouse.click(a.x + a.width * 0.19, a.y + a.height * 0.19)
  await expect(p.getByRole('menu')).toHaveCount(0)
  await expect(p.getByTestId('reading-line')).toHaveCount(0)
  await point(0.35, 0.19)
  await expect(p.getByRole('menuitem')).toHaveText([
    '책갈피 추가',
    '붙임 메모 추가',
    '체크박스 추가',
    '체크 표시',
  ])
  await pick('체크박스 추가')
  await expect(checkbox).not.toBeChecked()
  const c = (await checkbox.boundingBox())!
  expect(Math.abs(c.x + c.width / 2 - (a.x + a.width * 0.35))).toBeLessThan(1.5)
  expect(Math.abs(c.y + c.height / 2 - (a.y + a.height * 0.19))).toBeLessThan(1.5)
  await checkbox.click()
  await expect(checkbox).toBeChecked()
  await checkbox.press('Space')
  await expect(checkbox).not.toBeChecked()
  await expect(btn(p, '1단 완료')).toBeVisible()
  await expect(p.getByTestId('reading-line')).toHaveCount(0)
  await checkbox.click({ button: 'right' })
  await pick('체크하기')
  await expect(checkbox).toBeChecked()
  await checkbox.click({ button: 'right' })
  await pick('체크박스 삭제')
  await expect(checkbox).toHaveCount(0)
  await click('필기 취소')
  await expect(checkbox).toBeChecked()
  await point(0.19, 0.19)
  await pick('책갈피 추가')
  await point(0.19, 0.27)
  await pick('책갈피 추가')
  await expect(p.locator('.savedPin')).toHaveCount(1)
  await point(0.19, 0.27)
  await pick('책갈피 지우기')
  await p.getByRole('dialog').getByRole('button', { name: '삭제', exact: true }).click()
  await expect(p.locator('.page .pin')).toHaveCount(1)
  await expect(p.locator('.savedPin')).toHaveCount(0)
  await point(0.56, 0.35)
  await pick('체크 표시')
  await expect(p.locator('.marks circle')).toHaveCount(1)
  await point(0.56, 0.35)
  await pick('체크 지우기')
  await expect(p.locator('.marks circle')).toHaveCount(0)
  await point(0.5, 0.4)
  await pick('붙임 메모 추가')
  await p.getByLabel('붙임 메모 내용').fill('두 번째 반복')
  await click('완료')
  await click('설정 및 백업')
  await click('백업 및 복원')
  const download = p.waitForEvent('download')
  await click('현재 도안 백업')
  const file = info.outputPath('menu.knit.zip')
  await (await download).saveAs(file)
  await p.getByLabel('백업 파일').setInputFiles(file)
  await expect(p.locator('dialog')).toHaveCount(0)
  await p.reload()
  await expect(checkbox).toBeChecked()
  await expect(p.locator('.paperNote')).toContainText('두 번째 반복')
  await click('도안 잠금')
  await point(0.19, 0.19)
  await expect(p.getByRole('menu')).toHaveCount(0)
  await click('도안 잠금 해제')
  await click('지우개')
  await p.mouse.click(c.x + c.width / 2, c.y + c.height / 2)
  await expect(checkbox).toHaveCount(0)
  await click('필기 취소')
  await expect(checkbox).toBeChecked()
  await expect(btn(p, '1단 완료')).toBeVisible()
})
test('paper menu preserves focus coordinates and Escape closes just the menu', async ({ page: p }) => {
  await openWorkspace(p, '/')
  await btn(p, '집중 모드').click()
  await btn(p, '확대').click()
  const crop = p.locator('.crop')
  const where = (await p.getByTestId('active-row').boundingBox())!
  const x = where.x + where.width * 0.4,
    y = where.y + where.height / 2
  const bounds = (await p.locator('.page canvas').boundingBox())!
  const right = () => p.mouse.click(x, y, { button: 'right' })
  await right()
  await p.keyboard.press('Escape')
  await expect(p.getByRole('menu')).toHaveCount(0)
  await expect(btn(p, '원문 보기')).toBeVisible()
  await right()
  await p.getByRole('menuitem', { name: '체크박스 추가' }).click()
  const checkbox = p.getByRole('checkbox', { name: '체크박스' })
  await checkbox.click()
  await expect(checkbox).toBeChecked()
  await p.mouse.click(x + 45, y, { button: 'right' })
  await p.getByRole('menuitem', { name: '원문에 메모 추가' }).click()
  await expect(p.getByLabel('붙임 메모 내용')).toBeFocused()
  await p.getByLabel('붙임 메모 내용').fill('기호 확인')
  await btn(p, '완료').click()
  await expect(btn(p, '집중 모드')).toBeVisible()
  const original = (await crop.boundingBox())!,
    box = (await checkbox.boundingBox())!
  expect((box.x + box.width / 2 - original.x) / original.width).toBeCloseTo(
    (x - bounds.x) / bounds.width,
    2,
  )
  expect((box.y + box.height / 2 - original.y) / original.height).toBeCloseTo(
    (y - bounds.y) / bounds.height,
    2,
  )
  await expect(btn(p, '12단 완료')).toBeVisible()
})
test.describe('touch paper menu', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 820 } })
  test('hold adds a checkbox and a swipe still pans', async ({ page: p }) => {
    await openWorkspace(p, '/')
    const rect = (await p.locator('.page canvas').boundingBox())!
    const client = await p.context().newCDPSession(p)
    const finger = (type: 'touchStart' | 'touchMove' | 'touchEnd', dy = 0) =>
      client.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x: rect.x + 120, y: rect.y + 122 + dy }],
      })
    await finger('touchStart')
    await finger('touchMove', -40)
    await finger('touchEnd')
    await expect(p.getByRole('menu')).toHaveCount(0)
    await finger('touchStart')
    const add = p.getByRole('menuitem', { name: '체크박스 추가' })
    await expect(add).toBeVisible({ timeout: 2300 })
    await finger('touchEnd')
    await add.tap()
    const checkbox = p.getByRole('checkbox', { name: '체크박스' })
    await checkbox.tap()
    await expect(checkbox).toBeChecked()
    await expect(btn(p, '12단 완료')).toBeVisible()
  })
})

test('read immediately, count independently, recover the line and carry completed rows into sections', async ({
  page: p,
}, info) => {
  await openWorkspace(p, '/')
  const click = (name: string) => btn(p, name).click()
  await p.getByLabel('도안 파일').setInputFiles({
    name: 'read.pdf',
    mimeType: 'application/pdf',
    buffer: pdf(['Row 1: knit all', 'Row 2: purl all', 'Repeat as needed']),
  })
  await click('도안 열기')
  await expect(btn(p, '1단 완료')).toBeVisible()
  await expect(btn(p, '한 단 되돌리기')).toBeDisabled()
  const paper = p.locator('.page canvas'),
    mark = p.getByTestId('reading-line')
  await paper.waitFor()
  const a = (await paper.boundingBox())!,
    x = a.x + a.width * 0.18,
    y = a.y + a.height * 0.19
  await p.mouse.move(x, y)
  await p.mouse.down()
  await p.mouse.move(x + 40, y)
  await p.mouse.move(x, y)
  await p.mouse.up()
  await expect(mark).toHaveCount(0)
  await p.mouse.click(x, y)
  await expect(mark).toBeVisible()
  await expect(p.locator('.page .pin')).toHaveCount(0)
  const pos = () => mark.evaluate((el) => (el as HTMLElement).style.top)
  const first = await pos()
  await click('1단 완료')
  await p.clock.install()
  await p.clock.fastForward(11000)
  await p.keyboard.press('Space')
  await expect(p.getByRole('dialog')).toContainText('2단 완료')
  await p.keyboard.press('Space')
  await expect(btn(p, '3단 완료')).toBeVisible()
  expect(await pos()).toBe(first)
  await click('한 단 되돌리기')
  await click('현재 단 설정')
  await p.locator('input[name=value]').fill('7')
  await click('적용')
  await click('작업 로그')
  await expect(p.locator('.todayStats b').first()).toHaveText('1단')
  await p.locator('.logEntry').filter({ hasText: '2단 완료' }).click()
  await click('이 시점으로 복원')
  await expect(btn(p, '3단 완료')).toBeVisible()
  await click('메모')
  await p.locator('textarea[name=memo]').fill('나만의 메모')
  await click('저장')
  await click('집중 모드')
  await click('1줄')
  await expect(mark).toBeVisible()
  await click('원문 보기')
  await click('설정 및 백업')
  await click('백업 및 복원')
  const download = p.waitForEvent('download')
  await click('현재 도안 백업')
  const file = info.outputPath('reading.knit.zip')
  await (await download).saveAs(file)
  await p.getByLabel('백업 파일').setInputFiles(file)
  await expect(p.locator('dialog')).toHaveCount(0)
  await p.reload()
  await expect(btn(p, '3단 완료')).toBeVisible()
  expect(await pos()).toBe(first)
  await click('메모')
  await expect(p.locator('textarea[name=memo]')).toHaveValue('나만의 메모')
  await click('닫기')
  await click('구간 지정')
  await click('서술형')
  const b = (await paper.boundingBox())!
  await p.mouse.click(b.x + 0.08 * b.width, b.y + 0.16 * b.height)
  await p.mouse.click(b.x + 0.6 * b.width, b.y + 0.25 * b.height)
  await expect(p.locator('.regionEditor')).toContainText('앞서 뜬 2단')
  await p.getByLabel('줄 수', { exact: true }).fill('2')
  await click('뜨기 시작')
  await expect(mark).toHaveCount(0)
  await expect(btn(p, '1단 완료')).toBeVisible()
  await expect(p.locator('.rowSummary')).toContainText('전체 3단 / 4단')
  await p.clock.fastForward(11000)
  await click('1단 완료')
  await click('작업 로그')
  await expect(p.locator('.todayStats b').first()).toHaveText('3단')
})

test('tap a line on mobile, move or clear it without disturbing a bookmark', async ({ browser }, info) => {
  const p = await browser.newPage({
    locale: 'ko-KR',
    hasTouch: true,
    viewport: { width: 360, height: 780 },
  })
  try {
    await openWorkspace(p, info.project.use.baseURL!)
    await p.getByLabel('도안 파일').setInputFiles({
      name: 'mobile.pdf',
      mimeType: 'application/pdf',
      buffer: pdf(['Row 1: knit', 'Row 2: purl', 'Row 3: knit']),
    })
    await btn(p, '도안 열기').tap()
    await expect(p.locator('.bookName b')).toHaveText('mobile')
    const canvas = p.locator('.page canvas')
    await canvas.waitFor()
    const a = (await canvas.boundingBox())!
    const tap = (y: number) => p.touchscreen.tap(a.x + a.width * 0.25, a.y + a.height * y)
    const mark = p.getByTestId('reading-line')
    await tap(0.19)
    await expect(mark).toBeVisible()
    const top = (await mark.boundingBox())!.y
    await tap(0.23)
    expect((await mark.boundingBox())!.y).toBeGreaterThan(top)
    await tap(0.23)
    await expect(mark).toHaveCount(0)
    await btn(p, '책갈피').tap()
    await tap(0.27)
    await tap(0.19)
    await expect(mark).toBeVisible()
    await btn(p, '도안 잠금').tap()
    await btn(p, '1단 완료').tap()
    await btn(p, '도안 잠금 해제').tap()
    await btn(p, '줄 표시 지우기').tap()
    await expect(mark).toHaveCount(0)
    await expect(p.locator('.page .pin')).toBeVisible()
    await expect(btn(p, '2단 완료')).toBeInViewport()
  } finally {
    await p.close()
  }
})

test('first import stages name and size, cancel discards, reopening preserves the choice', async ({
  page: p,
}) => {
  await openWorkspace(p, '/')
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
  await btn(p, '도안 관리').click()
  await btn(p, '작품 정보').click()
  await expect(p.locator('.projectFit')).toContainText('M · 3번째')
  await btn(p, '내 사이즈').click()
  await p.locator('.sizeOptions button').nth(4).click()
  await btn(p, '적용').click()
  await expect(p.locator('.projectFit')).toContainText('XL · 5번째')
  await btn(p, '취소').click()
  await expect(p.locator('.sizeBadge')).toHaveText('M · 3번째')
  expect(await pos()).toBe(previous)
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

test('plotted lettering without a text layer supports size selection and repeated values', async ({
  page: p,
}) => {
  // Synthetic single-line lettering. Each stroke is a separate PDF path.
  const strokes: Record<string, string> = {
    X: '0 10 m 5 0 l S 5 10 m 0 0 l S',
    S: '5 8 m 4 10 l 1 10 l 0 8 l 1 6 l 4 4 l 5 2 l 4 0 l 1 0 l 0 2 l S',
    M: '0 0 m 0 10 l 3 0 l 6 10 l 6 0 l S',
    L: '0 10 m 0 0 l 5 0 l S',
    '(': '2 12 m 0 8 l 0 1 l 2 -3 l S',
    ')': '0 12 m 2 8 l 2 1 l 0 -3 l S',
    '1': '0 8 m 2 10 l 2 0 l S',
    '4': '4 10 m 0 3 l 6 3 l S 4 10 m 4 0 l S',
  }
  const plot = (line: string, y: number) =>
    [...line]
      .map((char, i) => (char === ' ' ? '' : `q 1 0 0 1 ${40 + i * 8} ${y} cm ${strokes[char]} Q`))
      .join('\n')
  const buffer = pdfStream(
    [plot('XS (S) M (L)', 320), plot('14 (14) 14 (14)', 290), plot('14 (14)', 260)].join('\n'),
  )
  await openWorkspace(p, '/')
  await p.getByLabel('도안 파일').setInputFiles({
    name: 'plain.pdf',
    mimeType: 'application/pdf',
    buffer: pdfStream(plot('S M L XL XXL', 320)),
  })
  await expect(p.locator('.sizeOptions b')).toHaveText(['S', 'M', 'L', 'XL', 'XXL'])
  await p.getByRole('dialog').getByRole('button', { name: '취소' }).click()
  await p.getByLabel('도안 파일').setInputFiles({ name: 'plot.pdf', mimeType: 'application/pdf', buffer })
  await expect(p.locator('.sizeOptions b')).toHaveText(['XS', 'S', 'M', 'L'])
  await p.locator('.sizeOptions button').nth(2).click()
  await btn(p, '도안 열기').click()
  const marks = p.locator('.page .sizeMark')
  await expect(marks).toHaveCount(2)
  const left = await marks.nth(1).evaluate((el) => parseFloat((el as HTMLElement).style.left))
  expect(left).toBeCloseTo(25.74, 1)
})

test('a PDF without a list accepts manual size input at import', async ({ page: p }) => {
  await openWorkspace(p, '/')
  await p
    .getByLabel('도안 파일')
    .setInputFiles({ name: 'notes.pdf', mimeType: 'application/pdf', buffer: pdf(['Row 1: knit']) })
  await expect(p.getByLabel('이 도안에서 뜰 사이즈')).toHaveCount(0)
  await btn(p, '직접 입력').click()
  await p.getByLabel('이 도안에서 뜰 사이즈').fill('Size A')
  await p.getByLabel('사이즈 순서').fill('2')
  await p.getByRole('dialog').getByRole('button', { name: '도안 열기' }).click()
  await expect(p.locator('.sizeBadge')).toHaveText('Size A · 2번째')
})

test('a PDF with explicit sizes and row numbers only uses manual links and repeats', async ({
  page: p,
}) => {
  await openWorkspace(p, '/')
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
  await p.getByRole('button', { name: '서술형', exact: true }).click()
  const a = (await p.locator('.page canvas').boundingBox())!
  await p.mouse.click(a.x + 0.06 * a.width, a.y + 0.16 * a.height)
  await p.mouse.click(a.x + 0.92 * a.width, a.y + 0.4 * a.height)
  await btn(p, '단마다 볼 설명').click()
  await p.locator('.linkPaper canvas').waitFor()
  await expect(p.locator('.linkRows .mapped, .sizeMark')).toHaveCount(0)
  await expect(btn(p, '선택 적용')).toBeDisabled()
  await p.getByLabel('한 번에 뜰 단수', { exact: true }).fill('2')
  const box = (await p.locator('.linkPaper').boundingBox())!
  await btn(p, '순서대로 연결').click()
  for (const y of [0.3, 0.46]) {
    await p.mouse.click(box.x + box.width / 2, box.y + box.height * y)
  }
  await btn(p, '선택 적용').click()
  const times = p.getByLabel('반복 횟수', { exact: true })
  await expect(times).toHaveCount(0)
  await btn(p, '전체 반복').click()
  await times.fill('9')
  await btn(p, '뜨기 시작').click()
  await p.reload()
  await openSize()
  await expect(input).toHaveValue('M')
  await btn(p, '선택 해제').click()
  await expect(p.locator('.sizeBadge')).toHaveCount(0)
  await p.locator('.mode').click()
  await expect(btn(p, '단마다 볼 설명 바꾸기')).toBeVisible()
  await expect(p.locator('.repeatTotal')).toContainText('총 18단')
})

test('two-line ribbing follows RS and WS until the knitter measures and finishes', async ({ page: p }) => {
  await openWorkspace(p, '/')
  await allowRapidRows(p)
  await p.getByLabel('도안 파일').setInputFiles({
    name: 'rib.pdf',
    mimeType: 'application/pdf',
    buffer: pdf(['Row 1: RS', 'Row 2: WS']),
  })
  await btn(p, '도안 열기').click()
  await btn(p, '구간 지정').click()
  await p.getByRole('button', { name: '서술형', exact: true }).click()
  const a = (await p.locator('.page .image canvas').boundingBox())!
  await p.mouse.click(a.x + 0.07 * a.width, a.y + 0.15 * a.height)
  await p.mouse.click(a.x + 0.55 * a.width, a.y + 0.26 * a.height)
  await btn(p, '길이 도달').click()
  await p.getByLabel('목표 길이 (cm)').fill('9')
  await p.getByLabel('첫 단의 면').selectOption('1')
  const lines = p.getByLabel('반복할 줄 수', { exact: true })
  await expect(lines).toHaveValue('2')
  await expect(p.locator('.repeatBox')).toContainText('1 → 2 → 1')
  await expect(p.locator('.goalLabel')).toContainText('전체 1~2단 · 9cm까지 반복')
  await btn(p, '1단부터 부분 반복').click()
  await tapPrinted(p, 2)
  await expect(p.locator('.repeatDraft')).toContainText('구간 전체를 선택했어요.')
  await expect(p.locator('.quickCount')).toHaveCount(0)
  await p.screenshot({ path: test.info().outputPath('two-rows.png') })
  await btn(p, '길이 목표 사용').click()
  await btn(p, '부분 반복').click()
  await p.getByLabel('반복 시작 단', { exact: true }).selectOption('1')
  await p.getByLabel('반복 끝 단', { exact: true }).selectOption('2')
  await btn(p, '길이 목표 사용').click()
  await expect(p.locator('.cycleSummary')).toContainText('한 바퀴 2단')
  await btn(p, '한 줄씩 ↓').click()
  await btn(p, '길이 도달').click()
  await expect(lines).toHaveValue('2')
  await btn(p, '뜨기 시작').click()
  const top = () => p.getByTestId('active-row').evaluate((el) => parseFloat(el.style.top))
  const first = await top()
  await expect(p.locator('.lengthLine')).toHaveText('1 / 2줄')
  await btn(p, '1단 완료').click()
  const second = await top()
  expect(second).toBeGreaterThan(first)
  await expect(p.locator('.sideLabel')).toContainText('안면')
  await btn(p, '집중 모드').click()
  await btn(p, '2단 완료').click()
  expect(await top()).toBe(first)
  await expect(p.locator('.sideLabel')).toContainText('겉면')
  await btn(p, '한 단 되돌리기').click()
  await expect(p.locator('.saveStatus')).toHaveText('기기에 저장됨')
  await p.reload()
  await expect(p.locator('.lengthLine')).toHaveText('2 / 2줄')
  expect(await top()).toBe(second)
  await btn(p, '목표 9cm').click()
  await expect(lines).toHaveValue('2')
  await btn(p, '저장').click()
  await btn(p, '2단 완료').click()
  await btn(p, '3단 완료').click()
  await expect(btn(p, '4단 완료')).toBeVisible()
  await btn(p, '구간 종료').click()
  await expect(btn(p, '완료됨')).toBeVisible()
})

async function selectWrappedText(p: Page) {
  await openWorkspace(p, '/')
  await allowRapidRows(p)
  await p.getByLabel('도안 파일').setInputFiles({
    name: 'wrap.pdf',
    mimeType: 'application/pdf',
    buffer: pdf(['Row 1: Knit', 'Row 2: P4, K4, P2, K1, then', '        P4 to the end', 'Row 3: Knit']),
  })
  await btn(p, '도안 열기').click()
  await btn(p, '구간 지정').click()
  await p.getByRole('button', { name: '서술형', exact: true }).click()
  const a = (await p.locator('.page canvas').boundingBox())!
  await p.mouse.click(a.x + 0.07 * a.width, a.y + 0.15 * a.height)
  await p.mouse.click(a.x + 0.85 * a.width, a.y + 0.34 * a.height)
  await expect(p.locator('.lineHeading b')).toHaveText('4줄 → 4단')
}

async function tapPrinted(p: Page, n: number, touch = false) {
  const page = p.locator('.page canvas').first()
  await expect(p.locator('.pdfRowTools')).toBeVisible()
  const box = (await page.boundingBox())!
  const x = box.x + 0.27 * box.width
  const y = box.y + (0.19 + 0.04 * (n - 1)) * box.height
  if (touch) await p.touchscreen.tap(x, y)
  else await p.mouse.click(x, y)
}

test('written PDF stitch check tracks increases on the completed line', async ({ page: p }) => {
  await selectWrappedText(p)
  await p.getByLabel('시작 코 수', { exact: true }).fill('40')
  await tapPrinted(p, 1)
  await btn(p, '1단 1코 늘림').click()
  await btn(p, '뜨기 시작').click()
  const check = p.getByRole('checkbox', { name: '코 수 확인', exact: true })
  await check.check()
  await btn(p, '1단 완료').click()
  await expect(check).not.toBeChecked()
  await expect(p.locator('.stitchSince:visible')).toHaveText('확인 후 1단 · +1코')
  await p.setViewportSize({ width: 390, height: 844 })
  await expect(check).toBeInViewport()
  await expect(p.locator('.stitchSince:visible')).toHaveText('확인 후 1단 · +1코')
})

test('length goal keeps wrapped lines, follows the selected row and cycles until stopped', async ({
  page: p,
}) => {
  await selectWrappedText(p)
  const gaps = p.locator('.pdfGuides')
  const count = p.locator('.lineHeading b')
  await gaps.getByRole('button', { name: '1번째 줄과 다음 줄 합치기' }).click()
  await btn(p, '길이 도달').click()
  await expect(count).toHaveText('4줄 → 3단')
  await p.getByLabel('목표 길이 (cm)').fill('9')
  await p.getByLabel('첫 단의 면').selectOption('1')
  await p.getByLabel('시작 코 수', { exact: true }).fill('40')
  await tapPrinted(p, 3)
  await gaps.getByRole('button', { name: '3번째 줄과 다음 줄 합치기' }).click()
  await expect(count).toHaveText('4줄 → 2단')
  await expect(p.locator('.repeatBox')).toContainText('1 → 2 → 1')
  await btn(p, '한 줄씩 ↓').click()
  await expect(count).toHaveText('4줄 → 2단')
  await btn(p, '길이 도달').click()
  await tapPrinted(p, 4)
  await btn(p, '2단 1코 늘림').click()
  await btn(p, '뜨기 시작').click()
  const top = () => p.getByTestId('active-row').evaluate((el) => parseFloat(el.style.top))
  await expect(p.locator('.lengthLine')).toHaveText('1 / 2단')
  const first = await top()
  await btn(p, '1단 완료').click()
  await expect(p.locator('.lengthLine')).toHaveText('2 / 2단')
  expect(await top()).toBeGreaterThan(first)
  await expect(p.locator('.sideLabel')).toContainText('안면')
  await btn(p, '2단 완료').click()
  expect(await top()).toBe(first)
  await expect(p.locator('.sideLabel')).toContainText('겉면')
  await expect(btn(p, '현재 41코')).toBeVisible()
  await expect(p.locator('.saveStatus')).toHaveText('기기에 저장됨')
  await p.reload()
  await btn(p, '3단 완료').click()
  await btn(p, '4단 완료').click()
  await expect(btn(p, '현재 42코')).toBeVisible()
  await btn(p, '목표 9cm').click()
  await expect(count).toHaveText('4줄 → 2단')
  await gaps.getByRole('button', { name: '3번째 줄 뒤에서 나누기' }).click()
  await expect(count).toHaveText('4줄 → 3단')
  await btn(p, '취소').click()
  await btn(p, '구간 종료').click()
  await expect(btn(p, '완료됨')).toBeVisible()
})

test('edit stitches and pick repeat endpoints on printed rows, then split and reopen', async ({
  page: p,
}, info) => {
  await p.setViewportSize({ width: 390, height: 844 })
  await selectWrappedText(p)
  const panel = p.locator('.lineGroups')
  await p.getByLabel('시작 코 수', { exact: true }).fill('40')
  await tapPrinted(p, 3)
  await btn(p, '3단 1코 늘림').click()
  await btn(p, '3단 1코 늘림').click()
  await btn(p, '부분 반복').click()
  await tapPrinted(p, 4)
  await expect(btn(p, '뜨기 시작')).toBeDisabled()
  await tapPrinted(p, 2)
  await p.getByLabel('반복 횟수', { exact: true }).fill('3')
  await p.locator('.repeatDraft .primary').click()
  await expect(panel).toContainText('40 → 46코')
  await btn(p, '2번째 줄과 다음 줄 합치기').click()
  await expect(p.locator('.repeatTotal')).toContainText('총 7단')
  await tapPrinted(p, 1)
  await expect(btn(p, '부분 반복 경계')).toBeDisabled()
  await tapPrinted(p, 2)
  await btn(p, '2번째 줄 뒤에서 나누기').click()
  await expect(p.locator('.repeatTotal')).toContainText('총 10단')
  await tapPrinted(p, 3)
  await btn(p, '원문 3단 · +2코').click()
  await btn(p, '첫 회만').click()
  await expect(panel).toContainText('40 → 42코')
  await p.locator('.pdfRowTools').getByRole('button', { name: '닫기' }).click()
  await btn(p, '차트 ↑').click()
  await expect(p.locator('.repeatTotal')).toContainText('총 10단')
  await expect(panel).toContainText('40 → 42코')
  await btn(p, '한 줄씩 ↓').click()
  await panel.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await p.screenshot({ path: info.outputPath('source.png') })
  await btn(p, '뜨기 시작').click()
  await expect(btn(p, '1단 완료')).toBeVisible()
  await p.reload()
  await p.locator('.mode').click()
  await expect(panel).toContainText('40 → 42코')
  await tapPrinted(p, 3)
  await expect(btn(p, '원문 3단 · +2코')).toBeVisible()
})

test('a wrapped row stays together after switching modes, reloading and repeating', async ({ page: p }) => {
  await selectWrappedText(p)
  await expect(p.locator('.pdfGap')).toHaveCount(3)
  await p.screenshot({ path: test.info().outputPath('gaps.png') })
  await btn(p, '2번째 줄과 다음 줄 합치기').click()
  await expect(p.locator('.lineHeading b')).toHaveText('4줄 → 3단')
  await btn(p, '전체 반복').click()
  await p.getByLabel('반복 횟수', { exact: true }).fill('2')
  await btn(p, '차트 ↑').click()
  await btn(p, '한 줄씩 ↓').click()
  await expect(p.locator('.repeatTotal')).toContainText('총 6단')
  await btn(p, '뜨기 시작').click()
  await expect(btn(p, '1단 완료')).toBeVisible()
  await p.reload()
  await p.locator('.mode').click()
  await btn(p, '2번째 줄 뒤에서 나누기').click()
  await expect(p.locator('.repeatTotal')).toContainText('총 8단')
  await btn(p, '편집 취소').click()
  const heights: number[] = []
  for (let i = 1; i <= 6; i++) {
    const done = btn(p, i + '단 완료')
    await expect(done).toBeVisible()
    heights.push(await p.getByTestId('active-row').evaluate((el) => parseFloat(el.style.height)))
    await done.click()
  }
  expect(heights[1]).toBeGreaterThan(Math.max(heights[0], heights[2]) * 1.5)
  expect(heights.slice(3)).toEqual(heights.slice(0, 3))
  await expect(btn(p, '완료됨')).toBeVisible()
})

test('the same PDF gap stays editable across zoom, grouping and phone layout', async ({ page: p }) => {
  await selectWrappedText(p)
  const gaps = p.locator('.pdfGuides')
  const edge = (label: string) => gaps.getByRole('button', { name: label, exact: true })
  const aligned = async (label: string, fraction: number) => {
    await expect(edge(label)).toBeInViewport()
    await expect
      .poll(async () => {
        const box = (await p.locator('.page canvas').first().boundingBox())!
        const button = (await edge(label).boundingBox())!
        return Math.abs((button.y + button.height / 2 - box.y) / box.height - fraction)
      })
      .toBeLessThan(0.012)
  }
  await aligned('1번째 줄과 다음 줄 합치기', 0.21)
  await edge('1번째 줄과 다음 줄 합치기').click()
  await edge('3번째 줄과 다음 줄 합치기').click()
  await expect(p.locator('.lineHeading b')).toHaveText('4줄 → 2단')
  await btn(p, '확대').click()
  await aligned('3번째 줄 뒤에서 나누기', 0.29)
  await p.setViewportSize({ width: 360, height: 800 })
  await expect(gaps.getByRole('button')).toHaveCount(1)
  await tapPrinted(p, 2)
  await aligned('2번째 줄과 다음 줄 합치기', 0.25)
  await tapPrinted(p, 3)
  await edge('3번째 줄 뒤에서 나누기').click()
  await expect(p.locator('.lineHeading b')).toHaveText('4줄 → 3단')
  await p.locator('.lineHeading').click()
  await p.locator('.printedLines').getByRole('button', { name: '1번째 줄 뒤에서 나누기' }).click()
  await expect(p.locator('.lineHeading b')).toHaveText('4줄 → 4단')
  await p.locator('.printedLines').getByRole('button', { name: '3번째 줄 반으로 나누기' }).click()
  await expect(p.locator('.lineHeading b')).toHaveText('5줄 → 5단')
})

test.describe('touch PDF groups', () => {
  test.use({ hasTouch: true, viewport: { width: 820, height: 1080 } })
  test('length goal redraw detects the new lines and keeps a single line fixed', async ({ page: p }) => {
    await p.setViewportSize({ width: 390, height: 844 })
    await selectWrappedText(p)
    await btn(p, '길이 도달').tap()
    await p.getByLabel('목표 길이 (cm)').fill('8')
    await tapPrinted(p, 2, true)
    const guide = p.getByTestId('active-row')
    const height = () => guide.evaluate((el) => parseFloat(el.style.height))
    const single = await height()
    await btn(p, '2번째 줄과 다음 줄 합치기').tap()
    await expect(p.locator('.lineHeading b')).toHaveText('4줄 → 3단')
    await expect.poll(height).toBeGreaterThan(single * 1.5)
    await p.screenshot({ path: test.info().outputPath('length-mobile.png'), animations: 'disabled' })
    await btn(p, '범위 다시 지정').tap()
    await selectSection(p, 0.07, 0.15, 0.85, 0.26)
    await expect(p.locator('.lineHeading b')).toHaveText('2줄 → 2단')
    await btn(p, '범위 다시 지정').tap()
    await selectSection(p, 0.07, 0.15, 0.85, 0.21)
    await expect(p.locator('.lineHeading b')).toHaveText('1줄 → 1단')
    await expect(p.locator('.pdfGap')).toHaveCount(0)
    await expect(p.getByLabel('목표 길이 (cm)')).toHaveValue('8')
    await btn(p, '뜨기 시작').tap()
    const rect = () => guide.evaluate((el) => [el.style.top, el.style.height])
    const before = await rect()
    await btn(p, '1단 완료').tap()
    await expect(btn(p, '2단 완료')).toBeVisible()
    expect(await rect()).toEqual(before)
    await expect(p.locator('.lengthLine')).toHaveCount(0)
  })
  test('merge and split a wrapped row on a phone', async ({ page: p }) => {
    await p.setViewportSize({ width: 390, height: 844 })
    await selectWrappedText(p)
    await expect(p.locator('.pdfGap')).toHaveCount(1)
    await tapPrinted(p, 2, true)
    const button = (await btn(p, '2번째 줄과 다음 줄 합치기').boundingBox())!
    const area = (await p.locator('.editingBand').boundingBox())!
    expect(
      await p.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('button')?.innerText, {
        x: button.x + 10,
        y: button.y + button.height / 2 - 21,
      }),
    ).toBe('합치기')
    expect(button.x).toBeGreaterThanOrEqual(area.x + area.width - 1)
    await btn(p, '2번째 줄과 다음 줄 합치기').tap()
    await expect(p.locator('.lineHeading b')).toHaveText('4줄 → 3단')
    await p.screenshot({ path: test.info().outputPath('mobile.png') })
    await btn(p, '2번째 줄 뒤에서 나누기').tap()
    await expect(p.locator('.lineHeading b')).toHaveText('4줄 → 4단')
  })
  test('cycle shared instructions and partial repeats until measured on a phone', async ({ page: p }) => {
    await openWorkspace(p, '/')
    await allowRapidRows(p)
    await p.getByLabel('도안 파일').setInputFiles({
      name: 'repeat.pdf',
      mimeType: 'application/pdf',
      buffer: pdf(['Rows 1 and 5: Knit across.', 'Rows 2 to 4: Purl across.']),
    })
    await btn(p, '도안 열기').tap()
    await btn(p, '구간 지정').tap()
    await p.getByRole('button', { name: '서술형', exact: true }).click()
    const a = (await p.locator('.page canvas').boundingBox())!
    await p.mouse.click(a.x + a.width * 0.06, a.y + a.height * 0.15)
    await p.mouse.click(a.x + a.width * 0.56, a.y + a.height * 0.27)
    await btn(p, '길이 도달').tap()
    await btn(p, '단마다 볼 설명').tap()
    await p.locator('.linkPaper canvas').waitFor()
    await p.getByLabel('한 번에 뜰 단수', { exact: true }).fill('5')
    const tapLine = async (y: number) => {
      const box = (await p.locator('.linkPaper').boundingBox())!
      await p.touchscreen.tap(box.x + box.width * 0.35, box.y + box.height * y)
    }
    for (const n of [1, 5]) await btn(p, n + '단').tap()
    await expect(p.locator('.linkRows [aria-pressed=true]')).toHaveCount(2)
    await tapLine(0.33)
    await expect(btn(p, '선택 적용')).toBeDisabled()
    for (const n of [2, 3, 4]) await btn(p, n + '단').tap()
    await tapLine(0.67)
    await expect(p.locator('.linkPaper i')).toHaveCount(2)
    for (const n of [1, 2, 3, 4, 5])
      await expect(btn(p, n + '단')).toHaveAttribute('data-tone', n === 1 || n === 5 ? '0' : '1')
    await btn(p, '선택 적용').tap()

    await btn(p, '부분 반복').tap()
    await p.getByLabel('반복 시작 단', { exact: true }).selectOption('2')
    await p.getByLabel('반복 끝 단', { exact: true }).selectOption('3')
    await p.locator('.repeatDraft .primary').tap()
    await expect(p.locator('.repeatTotal')).toContainText('한 바퀴 7단')
    await btn(p, '뜨기 시작').tap()
    await expect(p.locator('.saveStatus')).toHaveText('기기에 저장됨')
    await p.reload()
    const positions = []
    for (let n = 1; n <= 8; n++) {
      await btn(p, n + '단 완료').waitFor()
      positions.push(await p.getByTestId('active-row').evaluate((el) => (el as HTMLElement).style.top))
      await btn(p, n + '단 완료').tap()
    }
    const [a1, a2] = positions
    expect(a1).not.toEqual(a2)
    expect(positions).toEqual([a1, a2, a2, a2, a2, a2, a1, a1])
    await btn(p, '구간 종료').tap()
    await expect(btn(p, '완료됨')).toBeVisible()
  })
  test('start with an instruction, edit its shared rows and undo on a phone', async ({ page: p }) => {
    await p.setViewportSize({ width: 375, height: 812 })
    await openWorkspace(p, '/')
    await p.getByLabel('도안 파일').setInputFiles({
      name: 'shared.pdf',
      mimeType: 'application/pdf',
      buffer: pdf(['Rows 1 and 5: Knit across.', 'Rows 2 to 4: Purl across.']),
    })
    await btn(p, '도안 열기').tap()
    await btn(p, '구간 지정').tap()
    await p.getByRole('button', { name: '서술형', exact: true }).click()
    await selectSection(p, 0.06, 0.15, 0.56, 0.27)
    await btn(p, '단마다 볼 설명').tap()
    await p.getByLabel('한 번에 뜰 단수', { exact: true }).fill('5')
    await p.locator('.linkPaper canvas').waitFor()
    const tapLine = async (y: number) => {
      const box = (await p.locator('.linkPaper').boundingBox())!
      await p.touchscreen.tap(box.x + box.width * 0.35, box.y + box.height * y)
    }
    const chosen = p.locator('.linkRows [aria-pressed=true]')
    await tapLine(0.33)
    await expect(p.getByText('이 설명은 몇 단에서 사용하나요?')).toBeVisible()
    await expect(chosen).toHaveCount(0)
    await expect(btn(p, '적용')).toBeDisabled()
    for (const n of [1, 5]) await btn(p, n + '단').tap()
    await btn(p, '적용').tap()
    await expect(p.locator('.linkRows .mapped')).toHaveCount(2)
    for (const n of [2, 3, 4]) await btn(p, n + '단').tap()
    await expect(p.locator('.linkCanvas small')).toContainText('2, 3, 4단에서 볼 설명')
    await tapLine(0.67)
    await tapLine(0.33)
    await expect(chosen).toHaveText(['1', '5'])
    await btn(p, '홀수 단').tap()
    await expect(chosen).toHaveText(['1', '3', '5'])
    await btn(p, '선택 취소').tap()
    await tapLine(0.33)
    await expect(chosen).toHaveText(['1', '5'])
    await btn(p, '3단').tap()
    await btn(p, '5단').tap()
    await expect(p.locator('.linkChange')).toContainText('연결 해제 1개')
    await btn(p, '적용').tap()
    await expect(btn(p, '선택 적용')).toBeDisabled()
    await expect(btn(p, '5단')).not.toHaveClass(/mapped/)
    await btn(p, '연결 되돌리기').tap()
    await expect(btn(p, '선택 적용')).toBeEnabled()
    await btn(p, '부분 반복 설정').tap()
    await expect(p.locator('.linkRows')).toHaveCount(0)
    await btn(p, '부분 반복 설정').tap()
    await btn(p, '선택 적용').tap()
    await btn(p, '뜨기 시작').tap()
    await p.reload()
    await p.locator('.mode').click()
    await btn(p, '단마다 볼 설명 바꾸기').tap()
    await p.locator('.linkPaper canvas').waitFor()
    await tapLine(0.33)
    await expect(chosen).toHaveText(['1', '5'])
  })
  test('tap 1 and 5, then 2 to 4, knit 5 rows nine times and reopen', async ({ page: p }) => {
    await openWorkspace(p, '/')
    await allowRapidRows(p)
    await p.getByLabel('도안 파일').setInputFiles({
      name: 'repeat.pdf',
      mimeType: 'application/pdf',
      buffer: pdf(['Rows 1 and 5: Knit across.', 'Rows 2 to 4: Purl across.']),
    })
    await btn(p, '도안 열기').tap()
    await btn(p, '구간 지정').tap()
    await p.getByRole('button', { name: '서술형', exact: true }).click()
    const a = (await p.locator('.page canvas').boundingBox())!
    await p.mouse.click(a.x + a.width * 0.06, a.y + a.height * 0.15)
    await p.mouse.click(a.x + a.width * 0.56, a.y + a.height * 0.27)
    await btn(p, '단마다 볼 설명').tap()
    await p.locator('.linkPaper canvas').waitFor()
    const increaseTo = async (label: string, n: number) => {
      const input = p.getByLabel(label, { exact: true })
      for (let i = Number(await input.inputValue()); i < n; i++) await btn(p, label + ' 늘리기').tap()
      await expect(input).toHaveValue(String(n))
    }
    await increaseTo('한 번에 뜰 단수', 5)
    await increaseTo('반복 횟수', 9)
    await expect(p.locator('.linkTotal')).toContainText('총 45단')
    const tapLine = async (y: number) => {
      const box = (await p.locator('.linkPaper').boundingBox())!
      await p.touchscreen.tap(box.x + box.width * 0.35, box.y + box.height * y)
    }
    for (const n of [1, 5]) await btn(p, n + '단').tap()
    await expect(p.locator('.linkRows [aria-pressed=true]')).toHaveCount(2)
    await tapLine(0.33)
    await expect(btn(p, '선택 적용')).toBeDisabled()
    for (const n of [2, 3, 4]) await btn(p, n + '단').tap()
    await tapLine(0.67)
    await expect(p.locator('.linkPaper i')).toHaveCount(2)
    for (const n of [1, 2, 3, 4, 5])
      await expect(btn(p, n + '단')).toHaveAttribute('data-tone', n === 1 || n === 5 ? '0' : '1')
    await btn(p, '선택 적용').tap()
    await expect(p.locator('.repeatTotal')).toContainText('총 45단')
    await btn(p, '뜨기 시작').tap()
    await p.reload()
    const positions = []
    for (let n = 1; n <= 6; n++) {
      await btn(p, n + '단 완료').waitFor()
      positions.push(await p.getByTestId('active-row').evaluate((el) => (el as HTMLElement).style.top))
      await btn(p, n + '단 완료').tap()
    }
    const [first, second] = positions
    expect(first).not.toBe(second)
    expect(positions).toEqual([first, second, second, second, first, first])
    await p.locator('.mode').tap()
    await btn(p, '단마다 볼 설명 바꾸기').tap()
    await expect(p.locator('.linkTotal')).toHaveText('총 45단')
    await btn(p, '3단').tap()
    await tapLine(0.33)
    await expect(btn(p, '3단')).toHaveAttribute('data-tone', '0')
    await expect(btn(p, '2단')).toHaveAttribute('data-tone', '1')
    await btn(p, '연결 되돌리기').tap()
    await expect(btn(p, '3단')).toHaveAttribute('data-tone', '1')
  })
})

test('manual size and position stay readable alongside ordinary highlights, including after backup', async ({
  page: p,
}, info) => {
  await openWorkspace(p, '/')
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
  for (const width of [320, 390, 621, 661, 721, 801, 820, 886, 1081, 1440]) {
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

test('compose a written repeat from the PDF with whole cycles, inner rows and length', async ({
  page: p,
}) => {
  await selectWrappedText(p)
  const field = (name: string) => p.getByLabel(name, { exact: true })
  await field('시작 코 수').fill('40')
  await btn(p, '1단 1코 늘림').click()
  await btn(p, '1단부터 부분 반복').click()
  await tapPrinted(p, 2)
  await field('반복 횟수').fill('3')
  await expect(p.locator('.repeatDraft')).toContainText('한 바퀴 8단')
  await expect(btn(p, '뜨기 시작')).toBeDisabled()
  await p.locator('.repeatDraft .primary').click()
  await expect(p.locator('.pdfBracket')).toHaveText('×3')
  await expect(btn(p, '부분 반복')).toContainText('(1단 ~ 2단) × 3회')
  await btn(p, '전체 반복').click()
  await field('전체 반복 횟수').fill('5')
  await expect(p.locator('.repeatTotal')).toContainText('총 40단')
  await expect(p.locator('.lineGroups')).toContainText('40 → 55코')
  await tapPrinted(p, 1)
  await btn(p, '1단부터 부분 반복').click()
  await tapPrinted(p, 1)
  await p.locator('.repeatDraft .primary').click()
  await expect(p.locator('.repeatTotal')).toContainText('총 55단')
  await expect(p.locator('.lineGroups')).toContainText('40 → 70코')
  await expect(btn(p, '1단 반복 수정')).toBeVisible()
  await btn(p, '길이 도달').click()
  await field('목표 길이 (cm)').fill('12')
  await expect(p.locator('.repeatTotal')).toContainText('한 바퀴 11단')
  await btn(p, '한 줄씩 ↓').click()
  await expect(p.locator('.repeatTotal')).toContainText('총 55단')
  await btn(p, '진행 미리보기').click()
  await field('미리보기 단수').fill('12')
  await expect(p.locator('.orderPreview')).toContainText('원문 1단')
  await expect(p.locator('.orderPreview')).toContainText('전체 반복 2/5회 · 1~2단 1/3회 · 1단 1/2회')
  await btn(p, '뜨기 시작').click()
  await expect(p.locator('.saveStatus')).toHaveText('기기에 저장됨')
  await p.reload()
  for (let i = 1; i <= 11; i++) await btn(p, i + '단 완료').click()
  await expect(btn(p, '46코 → 47코')).toBeVisible()
  await expect(p.locator('.fine')).toContainText('원문 1단')
  await p.locator('.mode').click()
  await expect(p.locator('.repeatTotal')).toContainText('총 55단')
  await btn(p, '길이 도달').click()
  await btn(p, '저장').click()
  await expect(p.locator('.lengthLine')).toHaveText('1 / 11단')
  await btn(p, '12단 완료').click()
  await expect(btn(p, '47코 → 48코')).toBeVisible()
})

test('mobile PDF repeat shows the range, supports cancel and routes a full span to the goal', async ({
  page: p,
}, info) => {
  await p.setViewportSize({ width: 360, height: 800 })
  await selectWrappedText(p)
  await tapPrinted(p, 2)
  await btn(p, '2단부터 부분 반복').click()
  await tapPrinted(p, 3)
  const tools = p.locator('.repeatDraft')
  await expect(tools.getByLabel('반복 시작 단')).toHaveValue('2')
  await expect(tools.getByLabel('반복 끝 단')).toHaveValue('3')
  await tools.getByLabel('반복 횟수', { exact: true }).fill('3')
  await expect(tools).toContainText('한 바퀴 8단')
  await expect(tools).toBeInViewport({ ratio: 0.98 })
  await p.screenshot({ path: info.outputPath('preview.png') })
  await tools.getByText('취소').click()
  await expect(p.locator('.repeatTotal')).toContainText('총 4단')
  await tapPrinted(p, 1)
  await btn(p, '1단부터 부분 반복').click()
  await tapPrinted(p, 4)
  await tools.getByLabel('반복 횟수', { exact: true }).fill('3')
  await btn(p, '전체 반복으로 적용').click()
  await expect(btn(p, '전체 반복')).toHaveAttribute('aria-pressed', 'true')
  await expect(btn(p, '부분 반복')).toHaveAttribute('aria-pressed', 'false')
  await expect(p.locator('.repeatTotal')).toContainText('총 12단')
  await btn(p, '길이 도달').click()
  await btn(p, '한 번만').click()
  await expect(p.locator('.repeatTotal')).toContainText('총 4단')
})

test('a saved whole-span row repeat can be removed without changing the length goal', async ({
  page: p,
}, info) => {
  await selectWrappedText(p)
  // Chart mode can still create the same full-span range as older written sections.
  await btn(p, '차트 ↑').click()
  await p.getByLabel('단수', { exact: true }).fill('4')
  await btn(p, '부분 반복').click()
  await p.getByLabel('반복 시작 단', { exact: true }).selectOption('1')
  await p.getByLabel('반복 끝 단', { exact: true }).selectOption('4')
  await btn(p, '한 줄씩 ↓').click()
  await btn(p, '길이 도달').click()
  await p.getByLabel('목표 길이 (cm)').fill('9')
  await expect(p.locator('.cycleSummary')).toContainText('한 바퀴 8단')
  await btn(p, '뜨기 시작').click()
  await expect(p.locator('.saveStatus')).toHaveText('기기에 저장됨')
  await p.reload()
  await p.locator('.mode').click()
  await expect(p.locator('.cycleSummary')).toContainText('한 바퀴 8단')
  await btn(p, '부분 반복 해제').click()
  await expect(p.locator('.cycleSummary')).toContainText('한 바퀴 4단')
  await expect(p.getByLabel('목표 길이 (cm)')).toHaveValue('9')
  await btn(p, '1단부터 부분 반복').click()
  await tapPrinted(p, 4)
  await p.screenshot({ path: info.outputPath('goal.png') })
  await btn(p, '길이 목표 사용').click()
  await btn(p, '저장').click()
  await expect(p.locator('.lengthLine')).toContainText('1 / 4')
})
