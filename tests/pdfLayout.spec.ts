import { PDFDocument, rgb } from 'pdf-lib'
import { expect, test, type Page } from '@playwright/test'
import { openWorkspace } from './openWorkspace'

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const sheet = (p: Page, n: number) => p.locator(`.paperScroll [data-sheet="${n - 1}"]`)

async function open(p: Page, count: number) {
  const doc = await PDFDocument.create()
  for (let i = 0; i < count; i++) {
    const page = doc.addPage(i % 3 === 1 ? [620, 450] : [430, 615])
    for (let y = page.getHeight() - 45; y > 20; y -= 24) {
      page.drawText('Row ' + (i + 1) + '    K2, P2    Repeat to end of row', {
        x: 40,
        y,
        size: 13,
        color: rgb(0.15, 0.25, 0.2),
      })
    }
  }
  await openWorkspace(p, '/')
  await p.getByLabel('도안 파일').setInputFiles({
    name: 'sample.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await doc.save()),
  })
  await button(p, '도안 열기').click()
  await expect(sheet(p, 1).locator('.image canvas')).toBeVisible()
}
async function mode(p: Page, label: string) {
  await button(p, '페이지 보기 방식').click()
  await button(p, label).click()
}

async function portal(p: Page, name: string, target: number, another = false) {
  if (await button(p, '포탈').isHidden()) await button(p, '더보기').click()
  await button(p, '포탈').click()
  if (another) await button(p, '포탈 추가').click()
  await expect(p.locator('.page.portal')).toBeVisible()
  const view = (await p.locator('.paperScroll').boundingBox())!
  const source = p.locator('.page.portal')
  const bounds = (await source.boundingBox())!
  if (await p.evaluate(() => navigator.maxTouchPoints > 0))
    await source.tap({ position: { x: bounds.width * 0.86, y: 137 } })
  else
    await source.click({ position: { x: view.x + view.width / 2 - bounds.x, y: view.y + 148 - bounds.y } })
  await p.getByRole('spinbutton', { name: '쪽 번호' }).fill(String(target))
  await button(p, '쪽 이동').click()
  const crop = p.locator('.portalTarget')
  await expect(crop).toBeInViewport()
  const area = (await crop.boundingBox())!
  await p.mouse.move(area.x + area.width * 0.25, area.y + area.height * 0.32)
  await p.mouse.down()
  await p.mouse.move(area.x + area.width * 0.75, area.y + area.height * 0.56, { steps: 6 })
  await p.mouse.up()
  await p.getByLabel('포탈 이름').fill(name)
  await button(p, '저장').click()
  await expect(button(p, name + ' · ' + target + '쪽으로 이동')).toBeInViewport()
}

test('portals restore both zoomed views and preserve the active row across a PDF round trip', async ({
  page: p,
}, info) => {
  await open(p, 25)
  await button(p, '구간 지정').click()
  await p.getByRole('button', { name: '서술형', exact: true }).click()
  await selectArea(p, 1)
  await button(p, '영역 고정').click()
  await p.getByLabel('단수', { exact: true }).fill('12')
  await button(p, '뜨기 시작').click()
  await button(p, '1단 완료').click()
  for (let i = 0; i < 6; i++) await button(p, '확대').click()
  const view = p.locator('.paperScroll')
  const pos = () => view.evaluate((el) => [el.scrollLeft, el.scrollTop])
  await view.evaluate((el) => el.scrollTo(100, 203))
  await portal(p, '라글란', 22)
  await button(p, '라글란 · 22쪽으로 이동').click()
  await expect(sheet(p, 22).locator('.image canvas')).toBeInViewport()
  await expect(p.locator('.readerBar .zoom')).toHaveText('180%')
  await button(p, '확대').click()
  await view.evaluate((el) => el.scrollTo(85, 320))
  await button(p, '1쪽으로 돌아가기').click()
  await expect(sheet(p, 1).locator('.image canvas')).toBeInViewport()
  await expect.poll(pos).toEqual([100, 203])
  await expect(p.locator('.readerBar .zoom')).toHaveText('160%')
  await expect(button(p, '2단 완료')).toBeVisible()
  await button(p, '라글란 · 22쪽으로 이동').click()
  await expect(sheet(p, 22).locator('.image canvas')).toBeInViewport()
  await expect.poll(pos).toEqual([85, 320])
  await expect(p.locator('.readerBar .zoom')).toHaveText('190%')
  await button(p, '라글란 · 1쪽으로 이동').click()
  await expect(sheet(p, 1).locator('.image canvas')).toBeInViewport()
  await expect(p.locator('.saveStatus')).toHaveText('기기에 저장됨')
  await p.reload()
  await expect(p.locator('.portalPoint')).toHaveCount(1)
  await button(p, '설정 및 백업').click()
  await button(p, '백업 및 복원').click()
  const pending = p.waitForEvent('download')
  await button(p, '현재 도안 백업').click()
  const file = info.outputPath('portal.knit.zip')
  await (await pending).saveAs(file)
  await p.getByLabel('백업 파일').setInputFiles(file)
  await expect(p.locator('dialog')).toHaveCount(0)
  await button(p, '포탈').click()
  await button(p, '라글란 이름 변경').click()
  await p.getByLabel('포탈 이름').fill('소매')
  await button(p, '저장').click()
  await button(p, '소매 삭제').click()
  await button(p, '삭제').click()
  await expect(p.locator('.portalPoint')).toHaveCount(0)
})

test.describe('phone portals', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 740 } })
  test('two portal origins can share one chart and return to the right place', async ({ page: p }) => {
    await open(p, 25)
    await portal(p, '몸판', 22)
    await button(p, '다음 쪽').click()
    await expect(sheet(p, 2).locator('.image canvas')).toBeInViewport()
    await portal(p, '소매', 22, true)
    for (const [page, name] of [
      [2, '소매'],
      [1, '몸판'],
    ] as const) {
      await button(p, name + ' · 22쪽으로 이동').tap()
      await expect(sheet(p, 22).locator('.image canvas')).toBeInViewport()
      await expect(button(p, page + '쪽으로 돌아가기')).toBeInViewport()
      await expect(p.locator('.portalPoint[data-arrived] button')).toHaveAccessibleName(
        name + ' · ' + page + '쪽으로 이동',
      )
      await button(p, page + '쪽으로 돌아가기').tap()
      await expect(sheet(p, page).locator('.image canvas')).toBeInViewport()
      if (page === 2) await button(p, '이전 쪽').click()
    }
  })
})

test('a portal returns to the original position in continuous scroll', async ({ page: p }) => {
  await open(p, 25)
  await mode(p, '연속 스크롤')
  const view = p.locator('.paperScroll')
  const top = () => view.evaluate((el) => el.scrollTop)
  await view.evaluate((el) => el.scrollTo(0, 120))
  await portal(p, '배색', 22)
  const original = await top()
  await button(p, '배색 · 22쪽으로 이동').click()
  await expect(sheet(p, 22).locator('.image canvas')).toBeInViewport()
  await button(p, '1쪽으로 돌아가기').click()
  await expect(sheet(p, 1).locator('.image canvas')).toBeInViewport()
  await expect.poll(top).toBe(original)
  await expect(p.locator('.pdf-scroll')).toBeVisible()
})

test('split view keeps an independent chart page and can pin a crop without leaving the instructions', async ({
  page: p,
}) => {
  await open(p, 25)
  await mode(p, '다른 쪽 함께 보기')
  await p.getByRole('spinbutton', { name: '쪽 번호' }).fill('22')
  await button(p, '쪽 이동').click()
  const side = p.locator('.pdfSide')
  const chart = side.locator('.image canvas')
  await expect(chart).toBeInViewport()
  await expect(button(p, '함께 볼 쪽 선택')).toHaveText('22 / 25')
  expect((await side.boundingBox())!.x).toBeGreaterThan((await sheet(p, 1).boundingBox())!.x)
  await button(p, '참고 쪽 확대').click()
  const view = side.locator('.refScroll')
  const pan = () => view.evaluate((el) => [el.scrollLeft, el.scrollTop])
  await view.evaluate((el) => el.scrollTo(47, 65))
  await expect.poll(pan).toEqual([47, 65])
  await button(p, '다음 쪽').click()
  await expect(sheet(p, 2).locator('.image canvas')).toBeInViewport()
  expect(await pan()).toEqual([47, 65])
  await expect(side.locator('.sideFit')).toHaveText('125%')
  await expect(button(p, '함께 볼 쪽 선택')).toHaveText('22 / 25')
  await button(p, '다음 참고 쪽').click()
  await expect(button(p, '함께 볼 쪽 선택')).toHaveText('23 / 25')
  await expect(button(p, '쪽 선택')).toHaveText('2 / 25')
  await expect(p.locator('.saveStatus')).toHaveText('기기에 저장됨')
  await p.reload()
  await expect(chart).toBeInViewport()
  await expect(button(p, '함께 볼 쪽 선택')).toHaveText('23 / 25')
  await expect(sheet(p, 2).locator('.image canvas')).toBeInViewport()
  await button(p, '이전 참고 쪽').click()
  await expect(chart).toBeInViewport()
  await button(p, '영역 잘라 참고 고정').click()
  const frame = (await chart.boundingBox())!
  await p.mouse.move(frame.x + 25, frame.y + 60)
  await p.mouse.down()
  await p.mouse.move(frame.x + 240, frame.y + 275, { steps: 5 })
  await expect(side.locator('.selection')).toBeVisible()
  await p.mouse.up()
  await expect(side).toHaveCount(0)
  await expect(p.locator('.reference .image canvas')).toBeInViewport()
  await expect(p.locator('.reference b')).toContainText('22쪽')
  await expect(button(p, '쪽 선택')).toHaveText('2 / 25')
  const crop = p.locator('.reference .refScroll')
  expect(await crop.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1)
  await button(p, '참고 확대').click()
  expect(await crop.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeGreaterThan(1)
  await button(p, '다음 쪽').click()
  await expect(sheet(p, 3).locator('.image canvas')).toBeInViewport()
  await expect(p.locator('.reference b')).toContainText('22쪽')
  await p.locator('.paperScroll').evaluate((el) => el.scrollTo(0, el.scrollHeight))
  const paper = (await sheet(p, 3).boundingBox())!
  expect(paper.y + paper.height).toBeLessThan((await p.locator('.reference').boundingBox())!.y)
})

test('a phone docks the pinned chart below the reader and can fold it without losing the crop', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 390, height: 844 })
  await open(p, 4)
  await mode(p, '다른 쪽 함께 보기')
  await button(p, '4쪽').click()
  await button(p, '영역 잘라 참고 고정').click()
  const chart = (await p.locator('.sidePaper').boundingBox())!
  await p.mouse.move(chart.x + 20, chart.y + 12)
  await p.mouse.down()
  await p.mouse.move(chart.x + 155, chart.y + 147, { steps: 5 })
  await p.mouse.up()
  const ref = p.locator('.reference')
  const view = p.locator('.paperScroll')
  await expect(ref.locator('.image canvas')).toBeInViewport()
  for (const [width, height] of [
    [390, 844],
    [360, 740],
    [375, 667],
    [320, 568],
  ]) {
    await p.setViewportSize({ width, height })
    const paper = (await view.boundingBox())!
    const tools = (await p.locator('.toolbox').boundingBox())!
    const dock = (await ref.boundingBox())!
    expect(paper.height).toBeGreaterThan(80)
    expect(paper.y + paper.height).toBeLessThanOrEqual(tools.y + 1)
    expect(tools.y + tools.height).toBeLessThanOrEqual(dock.y + 1)
    expect(dock.height).toBeLessThan((await p.locator('.desk').boundingBox())!.height * 0.46)
    expect(await ref.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
    const original = await view.evaluate((el) => {
      el.scrollTop = el.scrollHeight
      return el.scrollTop
    })
    await button(p, '참고 창 접기').click()
    await expect(ref.locator('.refScroll')).toBeHidden()
    expect((await view.boundingBox())!.height).toBeGreaterThan(paper.height + 40)
    await button(p, '참고 창 펼치기').click()
    await expect(ref.locator('.image canvas')).toBeInViewport()
    await expect.poll(() => view.evaluate((el) => el.scrollTop)).toBe(original)
    await expect(ref.locator('b')).toContainText('4쪽')
  }
  await button(p, '참고 창 접기').click()
  await view.evaluate((el) => (el.scrollTop = 25))
  await button(p, '참고 창 펼치기').click()
  await expect.poll(() => view.evaluate((el) => el.scrollTop)).toBe(25)
  await mode(p, '다른 쪽 함께 보기')
  await button(p, '3쪽').click()
  await expect(ref).toHaveCount(0)
  await button(p, '함께 보기 닫기').click()
  await expect(ref.locator('.image canvas')).toBeInViewport()
})

test('phone split view stacks the panes and can show two parts of the same page', async ({ page: p }) => {
  await p.setViewportSize({ width: 390, height: 844 })
  await open(p, 4)
  await mode(p, '다른 쪽 함께 보기')
  await p.keyboard.press('Escape')
  await expect(p.locator('.pdfSide')).toHaveCount(0)
  await mode(p, '다른 쪽 함께 보기')
  await button(p, '1쪽').click()
  await expect(sheet(p, 1).locator('.image canvas')).toBeInViewport()
  await expect(p.locator('.pdfSide .image canvas')).toBeInViewport()
  await expect(button(p, '이전 참고 쪽')).toBeDisabled()
  await button(p, '함께 볼 쪽 선택').click()
  await button(p, '4쪽').click()
  await expect(button(p, '다음 참고 쪽')).toBeDisabled()
  await expect(p.locator('.pdfSide .image canvas')).toBeInViewport()
  const screen = await p.context().newCDPSession(p)
  const y = (await p.locator('.sidePaper').boundingBox())!.y + 80
  await screen.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [
      { x: 135, y },
      { x: 235, y },
    ],
  })
  await screen.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [
      { x: 85, y },
      { x: 285, y },
    ],
  })
  await screen.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(p.locator('.sideFit')).toHaveText('200%')
  await expect(p.locator('.readerBar .zoom')).toHaveText('100%')
  for (const width of [390, 320]) {
    await p.setViewportSize({ width, height: 844 })
    const top = (await p.locator('.paperScroll').boundingBox())!
    const bottom = (await p.locator('.pdfSide').boundingBox())!
    expect(bottom.y).toBeGreaterThanOrEqual(top.y + top.height - 1)
    expect(
      await p.locator('.sideBar').evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(1)
    await expect(button(p, '함께 보기 닫기')).toBeInViewport()
  }
  await button(p, '함께 보기 닫기').click()
  await expect(p.locator('.pdfSide')).toHaveCount(0)
  await expect(button(p, '쪽 선택')).toHaveText('1 / 4')
})

async function selectArea(p: Page, n: number) {
  const page = sheet(p, n).locator('.page.select')
  await expect(page.locator('.image canvas')).toBeInViewport()
  const box = (await page.boundingBox())!
  await p.mouse.click(box.x + box.width * 0.28, box.y + 150)
  await p.mouse.click(box.x + box.width * 0.7, box.y + 215)
  await expect(button(p, '편집 구간으로 이동')).toBeVisible()
}

test('the chart stays beside the active section during editing and row progress', async ({ page: p }) => {
  await open(p, 5)
  await mode(p, '다른 쪽 함께 보기')
  await button(p, '5쪽').click()
  await button(p, '구간 지정').click()
  await p.getByRole('button', { name: '서술형', exact: true }).click()
  await selectArea(p, 1)
  await expect(p.locator('.pdfSide .image canvas')).toBeInViewport()
  await button(p, '영역 고정').click()
  await p.getByLabel('단수', { exact: true }).fill('4')
  await button(p, '뜨기 시작').click()
  await button(p, '1단 완료').click()
  await expect(button(p, '함께 볼 쪽 선택')).toHaveText('5 / 5')
  await expect(sheet(p, 1).getByTestId('active-row')).toBeInViewport()
  await button(p, '집중 모드').click()
  await expect(p.locator('.pdfSide')).toHaveCount(0)
  await button(p, '원문 보기').click()
  await expect(button(p, '함께 볼 쪽 선택')).toHaveText('5 / 5')
  await expect(p.locator('.pdfSide .image canvas')).toBeInViewport()
})

test('a spread keeps both pages and draws the section only on the selected sheet', async ({ page: p }) => {
  await open(p, 4)
  await mode(p, '두 쪽 펼쳐보기')
  await button(p, '구간 지정').click()
  await p.getByRole('button', { name: '서술형', exact: true }).click()
  await sheet(p, 2)
    .locator('.page.select')
    .hover({ position: { x: 128, y: 130 } })
  await expect(sheet(p, 2).locator('.sectionGuide')).toBeVisible()
  await expect(p.locator('.selectionLens')).toHaveCount(1)
  await expect(p.locator('.sectionPoint')).toHaveCount(0)
  await selectArea(p, 2)
  await expect(button(p, '쪽 선택')).toHaveText('1–2 / 4')
  await expect(sheet(p, 2).locator('.editingBand')).toBeInViewport()
  await expect(p.locator('.editingBand')).toHaveCount(1)
  await button(p, '범위 다시 지정').click()
  await selectArea(p, 1)
  await expect(sheet(p, 1).locator('.editingBand')).toBeInViewport()
  await expect(p.locator('.editingBand')).toHaveCount(1)
  await button(p, '다음 쪽').click()
  await expect(button(p, '쪽 선택')).toHaveText('3–4 / 4')
  await expect(p.locator('.editingBand')).toHaveCount(0)
  await button(p, '편집 구간으로 이동').click()
  await expect(sheet(p, 1).locator('.editingBand')).toBeInViewport()
  await button(p, '뜨기 시작').click()
  await expect(sheet(p, 1).getByTestId('active-row')).toBeInViewport()
  await button(p, '구간 추가').click()
  await p.getByRole('button', { name: '서술형', exact: true }).click()
  await selectArea(p, 2)
  await expect(sheet(p, 2).locator('.editingBand')).toBeInViewport()
  await button(p, '구간 추가').click()
  await expect(button(p, '쪽 선택')).toHaveText('1–2 / 4')
  await expect(sheet(p, 1).getByTestId('active-row')).toBeInViewport()
})

test('continuous scroll stays available while adding and cancelling a section', async ({ page: p }) => {
  await p.setViewportSize({ width: 1080, height: 800 })
  await open(p, 4)
  await mode(p, '연속 스크롤')
  await button(p, '구간 지정').click()
  await p.getByRole('button', { name: '서술형', exact: true }).click()
  await selectArea(p, 1)
  await button(p, '뜨기 시작').click()
  await button(p, '다음 쪽').click()
  await expect(button(p, '쪽 선택')).toHaveText('2 / 4')
  const view = p.locator('.paperScroll')
  const top = () => view.evaluate((el) => el.scrollTop)
  await expect(sheet(p, 2).locator('.image canvas')).toBeInViewport()
  await view.evaluate((el) => (el.scrollTop += 55))
  const original = await top()
  await button(p, '구간 추가').click()
  await p.getByRole('button', { name: '서술형', exact: true }).click()
  await selectArea(p, 2)
  await expect(p.locator('.pdf-scroll .crop')).toHaveCount(4)
  await expect(sheet(p, 2).locator('.editingBand')).toBeInViewport()
  await expect(p.locator('.editingBand')).toHaveCount(1)
  await view.evaluate((el) => (el.scrollTop = el.scrollHeight))
  await expect(button(p, '쪽 선택')).toHaveText('4 / 4')
  await button(p, '편집 구간으로 이동').click()
  await expect(sheet(p, 2).locator('.editingBand')).toBeInViewport()
  await button(p, '편집 취소').click()
  await expect(button(p, '쪽 선택')).toHaveText('2 / 4')
  await expect(p.locator('.pdf-scroll .crop')).toHaveCount(4)
  await expect(sheet(p, 2).locator('.page.pan')).toBeInViewport()
  await expect.poll(top).toBe(original)
})

for (const layout of ['한 쪽씩 보기', '연속 스크롤', '두 쪽 펼쳐보기']) {
  test(`finishing the last section preserves the reading position in ${layout}`, async ({ page: p }) => {
    await open(p, 3)
    if (layout === '두 쪽 펼쳐보기') {
      await button(p, '책갈피').click()
      await sheet(p, 1)
        .locator('.page')
        .click({ position: { x: 230, y: 100 } })
      await expect(p.locator('.page .pin')).toBeVisible()
    }
    await button(p, '구간 지정').click()
    await p.getByRole('button', { name: '서술형', exact: true }).click()
    const page = (await sheet(p, 1).locator('.page.select').boundingBox())!
    await p.mouse.click(page.x + 180, page.y + 330)
    await p.mouse.click(page.x + 460, page.y + 400)
    const manual = layout === '연속 스크롤'
    if (manual) await button(p, '길이 도달').click()
    else {
      await button(p, '영역 고정').click()
      await p.getByLabel('단수', { exact: true }).fill('1')
    }
    await button(p, '뜨기 시작').click()
    if (layout !== '한 쪽씩 보기') await mode(p, layout)
    for (let i = 0; i < 6; i++) await button(p, '확대').click()
    const view = p.locator('.paperScroll')
    const position = () => view.evaluate((el) => [el.scrollLeft, el.scrollTop])
    await view.evaluate((el) => el.scrollTo(115, 300))
    await expect.poll(position).toEqual([115, 300])
    const finish = () => button(p, manual ? '구간 종료' : '1단 완료').click()
    await finish()
    await expect(button(p, '완료됨')).toBeVisible()
    expect(await position()).toEqual([115, 300])
    await button(p, '한 단 되돌리기').click()
    await expect(p.getByTestId('active-row')).toBeInViewport()
    const original = await position()
    await button(p, '집중 모드').click()
    await expect(button(p, '원문 보기')).toBeVisible()
    await finish()
    await expect(button(p, '완료됨')).toBeVisible()
    expect(await position()).toEqual(original)
    if (layout === '한 쪽씩 보기') {
      await button(p, '한 단 되돌리기').click()
      await button(p, '집중 모드').click()
      await expect(p.locator('.saveStatus')).toHaveText('기기에 저장됨')
      await p.reload()
      await expect(button(p, '원문 보기')).toBeVisible()
      await expect(p.getByTestId('active-row')).toBeInViewport()
      await finish()
      await expect(button(p, '완료됨')).toBeVisible()
      // After reload the viewer can only recover the row, not the original pan.
      const [left, top] = await position()
      expect(left).toBeGreaterThan(0)
      expect(top).toBeGreaterThan(0)
    }
    await button(p, '다음 쪽').click()
    await expect(sheet(p, layout === '두 쪽 펼쳐보기' ? 3 : 2)).toBeInViewport()
  })
}

test('spread edits either page on first contact, keeps individual marks, handles cover and odd tail', async ({
  page: p,
}) => {
  await open(p, 5)
  await mode(p, '두 쪽 펼쳐보기')
  await expect(button(p, '쪽 선택')).toHaveText('1–2 / 5')
  const a = sheet(p, 1),
    b = sheet(p, 2)
  await expect(b.locator('.image canvas')).toBeInViewport()
  const left = (await a.boundingBox())!,
    right = (await b.boundingBox())!
  expect(right.x).toBeGreaterThan(left.x + left.width)
  expect(right.y).toEqual(left.y)
  expect(right.height).toBeLessThan(left.height)
  await button(p, '체크').click()
  await b.click({ position: { x: 90, y: 70 } })
  await expect(b.locator('.marks circle')).toHaveCount(1)
  await expect(a.locator('.marks circle')).toHaveCount(0)
  await a.click({ position: { x: 105, y: 80 } })
  await expect(a.locator('.marks circle')).toHaveCount(1)
  await button(p, '필기 취소').click()
  await expect(a.locator('.marks circle')).toHaveCount(0)
  await button(p, '필기 끝').click()
  await b.click({ position: { x: 125, y: 90 } })
  await expect(b.locator('.readingLine')).toBeVisible()
  await button(p, '집중 모드').click()
  await expect(p.locator('.paperScroll .page')).toHaveCount(1)
  await button(p, '원문 보기').click()
  await expect(b.locator('.readingLine')).toBeInViewport()
  await button(p, '붙임 메모').click()
  await a.click({ position: { x: 130, y: 150 } })
  await a.getByLabel('붙임 메모 내용').fill('왼쪽 메모')
  await button(p, '붙임 메모 접기').click()
  await expect(a.locator('.stickyTab')).toHaveCount(1)
  await expect(b.locator('.stickyTab')).toHaveCount(0)
  await button(p, '이동').click()
  await button(p, '다음 쪽').click()
  await expect(button(p, '쪽 선택')).toHaveText('3–4 / 5')
  await button(p, '다음 쪽').click()
  await expect(button(p, '쪽 선택')).toHaveText('5 / 5')
  await expect(button(p, '다음 쪽')).toBeDisabled()
  await button(p, '이전 쪽').click()
  await button(p, '페이지 보기 방식').click()
  await p.getByLabel('표지 따로 보기').check()
  await p.keyboard.press('Escape')
  await expect(button(p, '쪽 선택')).toHaveText('2–3 / 5')
  await button(p, '이전 쪽').click()
  await expect(button(p, '쪽 선택')).toHaveText('1 / 5')
  await button(p, '다음 쪽').click()
  await p.reload()
  await expect(button(p, '쪽 선택')).toHaveText('2–3 / 5')
  await expect(b.locator('.marks circle')).toHaveCount(1)
  await mode(p, '한 쪽씩 보기')
  await expect(button(p, '쪽 선택')).toHaveText('2 / 5')
  await expect(b.locator('.marks circle')).toHaveCount(1)
})

test('continuous scroll updates the page, lazily releases canvases and restores a distant page', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 360, height: 740 })
  await open(p, 32)
  await mode(p, '연속 스크롤')
  const view = p.locator('.paperScroll')
  await expect(sheet(p, 2).locator('.image canvas')).toBeVisible()
  await expect(sheet(p, 32).locator('canvas')).toHaveCount(0)
  const frame = (await view.boundingBox())!
  // Move the top of page two into the upper quarter of the reader even
  // when the progress controls reduce the available height on phones.
  const start = frame.y + frame.height - 85
  const distance = (await sheet(p, 2).boundingBox())!.y - frame.y - frame.height / 4
  await p.mouse.move(frame.x + 180, start)
  await p.mouse.down()
  await p.mouse.move(frame.x + 180, start - distance, { steps: 12 })
  // Hold the finger in place beyond the debounce delay before release.
  await p.waitForTimeout(250)
  await p.mouse.up()
  await expect(button(p, '쪽 선택')).toHaveText('2 / 32')
  await view.evaluate((el) => (el.scrollTop = el.scrollHeight))
  await expect(button(p, '쪽 선택')).toHaveText('32 / 32')
  await expect(sheet(p, 32).locator('.image canvas')).toBeInViewport()
  await expect(sheet(p, 1).locator('canvas')).toHaveCount(0)
  await button(p, '쪽 선택').click()
  await p.getByRole('spinbutton', { name: '쪽 번호' }).fill('17')
  await button(p, '쪽 이동').click()
  await expect(sheet(p, 17).locator('.image canvas')).toBeInViewport()
  await button(p, '페이지 보기 방식').click()
  await button(p, '확대').click()
  await expect(sheet(p, 17)).toBeInViewport()
  await p.reload()
  await expect(sheet(p, 17).locator('.image canvas')).toBeInViewport()
  await expect(button(p, '쪽 선택')).toHaveText('17 / 32')
  await button(p, '페이지 보기 방식').click()
  await button(p, '전체화면').click()
  await expect(sheet(p, 17)).toBeInViewport()
  await button(p, '다음 쪽').click()
  await expect(sheet(p, 18).locator('.image canvas')).toBeInViewport()
  await expect(button(p, '쪽 선택')).toHaveText('18 / 32')
  await view.evaluate((el) => (el.scrollTop = 0))
  await expect(button(p, '쪽 선택')).toHaveText('1 / 32')
  await expect(sheet(p, 1).locator('.image canvas')).toBeInViewport()
  await mode(p, '두 쪽 펼쳐보기')
  for (const width of [320, 360, 390, 768, 1080]) {
    await p.setViewportSize({ width, height: 740 })
    await expect
      .poll(() => p.locator('.readerBar').evaluate((e) => e.scrollWidth - e.clientWidth))
      .toBeLessThanOrEqual(1)
    await expect(button(p, '페이지 보기 방식')).toBeInViewport()
    await expect(button(p, '전체화면 종료')).toBeInViewport()
  }
})

async function turnPage(p: Page, direction = '오른쪽으로 90° 회전') {
  await button(p, '페이지 회전').click()
  await button(p, direction).click()
}
test('page rotation preserves original ink, supports horizontal highlights and fits mixed spreads', async ({
  page: p,
}) => {
  await open(p, 3)
  const paper = sheet(p, 1).locator('.page')
  await button(p, '펜').click()
  await expect(sheet(p, 1).locator('.page.pen .image canvas')).toBeVisible()
  const first = (await paper.boundingBox())!
  await p.mouse.click(first.x + first.width * 0.3, first.y + first.height * 0.2)
  const dot = paper.locator('.marks circle')
  await expect(dot).toBeVisible()
  await turnPage(p)
  const rotated = (await paper.boundingBox())!
  expect(rotated.width / rotated.height).toBeCloseTo(615 / 430, 2)
  const ink = (await dot.boundingBox())!
  expect((ink.x + ink.width / 2 - rotated.x) / rotated.width).toBeCloseTo(0.8, 2)
  expect((ink.y + ink.height / 2 - rotated.y) / rotated.height).toBeCloseTo(0.3, 2)
  await button(p, '형광펜').click()
  await p.mouse.move(rotated.x + rotated.width * 0.24, rotated.y + rotated.height * 0.47)
  await p.mouse.down()
  await p.mouse.move(rotated.x + rotated.width * 0.66, rotated.y + rotated.height * 0.47)
  await p.mouse.up()
  const mark = (await paper.locator('.marks rect').boundingBox())!
  expect(mark.width / rotated.width).toBeCloseTo(0.42, 2)
  expect(mark.height).toBeLessThan(mark.width / 3)
  await button(p, '필기 끝').click()
  await button(p, '다음 쪽').click()
  await expect(sheet(p, 2).locator('.page')).toHaveCSS('transform', 'none')
  await mode(p, '두 쪽 펼쳐보기')
  await expect(paper).toHaveCSS('transform', 'matrix(0, 1, -1, 0, 0, 0)')
  await turnPage(p, '왼쪽으로 90° 회전')
  await expect(sheet(p, 2).locator('.page')).toHaveCSS('transform', 'matrix(0, -1, 1, 0, 0, 0)')
  await expect(p.locator('.saveStatus')).toHaveText('기기에 저장됨')
  await p.reload()
  await expect(paper).toHaveCSS('transform', 'matrix(0, 1, -1, 0, 0, 0)')
  await expect(dot).toBeVisible()
  await turnPage(p, '원래 방향으로')
  await expect(sheet(p, 2).locator('.page')).toHaveCSS('transform', 'none')
  await expect(paper).toHaveCSS('transform', 'matrix(0, 1, -1, 0, 0, 0)')
})
test('mobile rotation of an excerpt keeps the page upright and saves its own angle', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 360, height: 760 })
  await open(p, 3)
  await turnPage(p, '선택 영역만 회전')
  const page = sheet(p, 1).locator('.page')
  const box = (await page.boundingBox())!
  await p.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.09)
  await p.mouse.down()
  await p.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.44, { steps: 5 })
  await p.mouse.up()
  const ref = p.locator('aside.reference .refScroll > div')
  await expect(ref).toBeInViewport()
  const area = (await ref.boundingBox())!
  expect(area.width / area.height).toBeCloseTo(2, 1)
  await expect(page).toHaveCSS('transform', 'none')
  await button(p, '참고 영역 회전').click()
  await expect(ref.locator('> div')).toHaveCSS('transform', 'matrix(-1, 0, 0, -1, 0, 0)')
  await expect(p.locator('.saveStatus')).toHaveText('기기에 저장됨')
  await p.reload()
  await expect(ref.locator('> div')).toHaveCSS('transform', 'matrix(-1, 0, 0, -1, 0, 0)')
  await expect(page).toHaveCSS('transform', 'none')
  expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
})
test('a newly selected chart on a rotated sheet stays upright in focus', async ({ page: p }) => {
  await open(p, 2)
  await button(p, '도움말').click()
  await p.getByRole('searchbox').fill('가로 도안')
  await p
    .getByRole('article')
    .filter({ has: p.getByRole('heading', { name: '페이지 회전', exact: true }) })
    .getByText('바로 사용하기')
    .click()
  await button(p, '왼쪽으로 90° 회전').click()
  await button(p, '구간 지정').click()
  await p.getByRole('button', { name: '서술형', exact: true }).click()
  await selectArea(p, 1)
  await button(p, '차트 ↑').click()
  await p.getByLabel('단수', { exact: true }).fill('12')
  await p.setViewportSize({ width: 320, height: 740 })
  await button(p, '차트 조정').click()
  const actions = p.locator('.gridFitActions button')
  await expect(actions).toHaveCount(4)
  const rows = await actions.evaluateAll((buttons) =>
    buttons.map((el) => {
      const range = document.createRange()
      range.selectNodeContents(
        Array.from(el.childNodes).find((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim())!,
      )
      return {
        ...el.getBoundingClientRect().toJSON(),
        lines: range.getClientRects().length,
        overflow: el.scrollWidth - el.clientWidth,
      }
    }),
  )
  for (const [i, row] of rows.entries()) {
    expect(row.lines).toBe(1)
    expect(row.overflow).toBeLessThanOrEqual(1)
    if (i % 2) expect(row.left).toBeGreaterThanOrEqual(rows[i - 1].right)
    if (i >= 2) expect(row.top).toBeGreaterThanOrEqual(rows[i - 2].bottom)
  }
  await button(p, '차트 회전').click()
  await expect(button(p, '오른쪽으로 90° 회전')).toBeEnabled()
  await button(p, '적용').click()
  await button(p, '뜨기 시작').click()
  await button(p, '집중 모드').click()
  await expect(p.locator('.page')).toHaveCSS('transform', 'matrix(0, -1, 1, 0, 0, 0)')
  const row = (await p.getByTestId('active-row').boundingBox())!
  expect(row.width).toBeGreaterThan(row.height * 3)
})
