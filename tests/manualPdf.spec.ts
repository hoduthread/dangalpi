import { allowRapidRows, openWorkspace } from './openWorkspace'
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
  const b = (await paper.boundingBox())!
  await p.mouse.move(b.x + 0.08 * b.width, b.y + 0.16 * b.height)
  await p.mouse.down()
  await p.mouse.move(b.x + 0.6 * b.width, b.y + 0.25 * b.height, { steps: 4 })
  await p.mouse.up()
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

test('tap a line on mobile, move or clear it without disturbing a bookmark', async ({ browser }) => {
  const p = await browser.newPage({
    locale: 'ko-KR',
    hasTouch: true,
    viewport: { width: 360, height: 780 },
  })
  try {
    await openWorkspace(p, 'http://127.0.0.1:4173/')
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
  const a = (await p.locator('.page canvas').boundingBox())!
  await p.mouse.move(a.x + 0.06 * a.width, a.y + 0.16 * a.height)
  await p.mouse.down()
  await p.mouse.move(a.x + 0.92 * a.width, a.y + 0.4 * a.height, { steps: 6 })
  await p.mouse.up()
  await btn(p, '단별 원문 지정').click()
  await p.locator('.linkPaper canvas').waitFor()
  await expect(p.locator('.linkRows .mapped, .sizeMark')).toHaveCount(0)
  await expect(btn(p, '선택 적용')).toBeDisabled()
  await p.getByLabel('한 번에 뜰 단수', { exact: true }).fill('2')
  const box = (await p.locator('.linkPaper').boundingBox())!
  for (const y of [0.3, 0.46]) {
    await p.mouse.click(box.x + box.width / 2, box.y + box.height * y)
  }
  await btn(p, '선택 적용').click()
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
  await expect(btn(p, '단별 원문 수정')).toBeVisible()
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
  const a = (await p.locator('.page .image canvas').boundingBox())!
  await p.mouse.move(a.x + 0.07 * a.width, a.y + 0.15 * a.height)
  await p.mouse.down()
  await p.mouse.move(a.x + 0.55 * a.width, a.y + 0.26 * a.height, { steps: 6 })
  await p.mouse.up()
  await btn(p, '길이 도달').click()
  await p.getByLabel('목표 길이 (cm)').fill('9')
  await p.getByLabel('첫 단의 면').selectOption('1')
  const lines = p.getByLabel('반복할 줄 수', { exact: true })
  await expect(lines).toHaveValue('1')
  await btn(p, '반복할 줄 수 늘리기').click()
  await expect(p.locator('.repeatBox')).toContainText('1 → 2 → 1')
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
  const a = (await p.locator('.page canvas').boundingBox())!
  await p.mouse.move(a.x + 0.07 * a.width, a.y + 0.15 * a.height)
  await p.mouse.down()
  await p.mouse.move(a.x + 0.85 * a.width, a.y + 0.34 * a.height, { steps: 6 })
  await p.mouse.up()
  await expect(p.locator('.lineHeading b')).toHaveText('4줄 → 4단')
}

test('a wrapped row stays together after switching modes, reloading and repeating', async ({ page: p }) => {
  await selectWrappedText(p)
  await btn(p, '2번째 줄과 다음 줄 합치기').click()
  await expect(p.locator('.lineHeading b')).toHaveText('4줄 → 3단')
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

test.describe('touch PDF groups', () => {
  test.use({ hasTouch: true, viewport: { width: 820, height: 1080 } })
  test('merge and split a wrapped row on a phone', async ({ page: p }) => {
    await p.setViewportSize({ width: 390, height: 844 })
    await selectWrappedText(p)
    await p.locator('.lineHeading').tap()
    await btn(p, '2번째 줄과 다음 줄 합치기').tap()
    await expect(p.locator('.lineHeading b')).toHaveText('4줄 → 3단')
    await btn(p, '2번째 줄 뒤에서 나누기').tap()
    await expect(p.locator('.lineHeading b')).toHaveText('4줄 → 4단')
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
    const a = (await p.locator('.page canvas').boundingBox())!
    await p.mouse.move(a.x + a.width * 0.06, a.y + a.height * 0.15)
    await p.mouse.down()
    await p.mouse.move(a.x + a.width * 0.56, a.y + a.height * 0.27, { steps: 6 })
    await p.mouse.up()
    await btn(p, '단별 원문 지정').tap()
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
    await btn(p, '단별 원문 수정').tap()
    await expect(p.locator('.linkTotal')).toHaveText('총 45단')
    await btn(p, '3단').tap()
    await tapLine(0.33)
    await expect(btn(p, '3단')).toHaveAttribute('data-tone', '0')
    await expect(btn(p, '2단')).toHaveAttribute('data-tone', '1')
    await btn(p, '지정 되돌리기').tap()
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
