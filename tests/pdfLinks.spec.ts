import { PDFDocument, PDFName, PDFString } from 'pdf-lib'
import { expect, test, type Page } from '@playwright/test'
import { openWorkspace } from './openWorkspace'

async function openLinks(p: Page) {
  const doc = await PDFDocument.create()
  const first = doc.addPage([400, 600])
  const second = doc.addPage([400, 900])
  const ctx = doc.context
  const link = (y: number, fields: object) =>
    ctx.register(
      ctx.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [80, y, 220, y + 24],
        ...fields,
      }),
    )
  const url = (s: string) => ({ A: { S: 'URI', URI: PDFString.of(s) } })
  first.drawText('Video', { x: 80, y: 525, size: 16 })
  first.drawText('See chart', { x: 80, y: 455, size: 16 })
  first.node.set(
    PDFName.of('Annots'),
    ctx.obj([
      link(520, url('https://example.com/videos/1')),
      link(450, { Dest: PDFString.of('chart') }),
      link(370, url('javascript:alert(1)')),
      link(300, { Dest: PDFString.of('missing') }),
    ]),
  )
  doc.catalog.set(PDFName.of('Dests'), ctx.obj({ chart: [second.ref, 'XYZ', 0, 230, null] }))
  second.drawText('Return', { x: 80, y: 180, size: 16 })
  second.node.set(PDFName.of('Annots'), ctx.obj([link(175, { Dest: [first.ref, 'Fit'] })]))
  await openWorkspace(p, '/')
  await p.getByLabel('도안 파일').setInputFiles({
    name: 'links.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from(await doc.save()),
  })
  await p.getByRole('button', { name: '도안 열기', exact: true }).click()
  await expect(p.locator('.page .pdfLink')).toHaveCount(2)
}

test('PDF links show the destination immediately, respect panning and use a separate tab', async ({
  page: p,
}) => {
  await p.context().route('https://example.com/**', (route) => route.fulfill({ body: 'Video' }))
  await openLinks(p)
  const video = p.getByRole('link', { name: 'example.com으로 이동합니다' })
  await video.hover()
  await expect(video).toHaveCSS('cursor', 'pointer')
  await expect(p.getByRole('tooltip')).toHaveText('example.com으로 이동합니다', { timeout: 400 })
  await expect(p.getByRole('tooltip')).toHaveCSS('animation-name', 'none')
  const pos = (await video.boundingBox())!
  await p.mouse.down()
  await p.mouse.move(pos.x + pos.width / 2, pos.y - 42, { steps: 6 })
  await p.mouse.up()
  await expect.poll(() => p.locator('.paperScroll').evaluate((el) => el.scrollTop)).toBeGreaterThan(25)
  expect(p.context().pages()).toHaveLength(1)
  await expect(p.getByRole('tooltip')).toHaveCount(0)
  const popup = p.waitForEvent('popup')
  await video.click()
  const newTab = await popup
  await expect(newTab).toHaveURL('https://example.com/videos/1')
  await newTab.close()
  await expect(p.locator('.readingLine')).toHaveCount(0)
  await p.getByRole('button', { name: '형광펜', exact: true }).click()
  await expect(video).toHaveCount(0)
})

test('internal PDF links follow the named location after zoom and rotation', async ({ page: p }) => {
  await openLinks(p)
  for (const name of ['확대', '페이지 회전', '오른쪽으로 90° 회전'])
    await p.getByRole('button', { name, exact: true }).click()
  const chart = p.getByRole('link', { name: '2쪽으로 이동합니다' })
  await chart.hover()
  await expect(p.getByRole('tooltip')).toHaveText('2쪽으로 이동합니다')
  await chart.click()
  const back = p.getByRole('link', { name: '1쪽으로 이동합니다' })
  await expect(back).toBeInViewport()
  await back.focus()
  await back.press('Enter')
  await expect(chart).toBeVisible()
})

test('a link in the side pane respects crop mode and moves only that pane', async ({ page: p }) => {
  await openLinks(p)
  const button = (name: string) => p.getByRole('button', { name, exact: true })
  await button('페이지 보기 방식').click()
  await button('다른 쪽 함께 보기').click()
  await button('1쪽').click()
  const side = p.locator('.pdfSide')
  const chart = side.getByRole('link', { name: '2쪽으로 이동합니다' })
  await expect(chart).toBeVisible()
  await button('영역 잘라 참고 고정').click()
  await expect(chart).toHaveCount(0)
  await button('영역 잘라 참고 고정').click()
  await button('참고 쪽 확대').click()
  await chart.click()
  await expect(side.getByRole('link', { name: '1쪽으로 이동합니다' })).toBeInViewport()
  await expect(p.locator('.paperScroll [data-sheet="0"]')).toBeInViewport()
})

test.describe('touch', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 810 } })
  test('tapping an internal PDF link on a phone goes to the other page', async ({ page: p }) => {
    await openLinks(p)
    await p.getByRole('link', { name: '2쪽으로 이동합니다' }).tap()
    await expect(p.getByRole('link', { name: '1쪽으로 이동합니다' })).toBeInViewport()
  })
})
