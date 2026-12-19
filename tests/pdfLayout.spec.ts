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
  await p.mouse.move(frame.x + 180, frame.y + frame.height - 85)
  await p.mouse.down()
  await p.mouse.move(frame.x + 180, frame.y + 10, { steps: 12 })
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
  await button(p, '확대').click()
  await expect(sheet(p, 17)).toBeInViewport()
  await p.reload()
  await expect(sheet(p, 17).locator('.image canvas')).toBeInViewport()
  await expect(button(p, '쪽 선택')).toHaveText('17 / 32')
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
