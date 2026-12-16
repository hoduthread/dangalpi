import { test, expect, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { unzipSync, zipSync } from 'fflate'
import { openWorkspace } from './openWorkspace'

const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
test('photo picker and editing fit narrow screens in all supported languages', async ({ page: p }) => {
  await p.setViewportSize({ width: 320, height: 740 })
  await openWorkspace(p, '/')
  for (const lang of ['en', 'ja', 'zh-Hans', 'es', 'ko']) {
    await p.locator('.openSettings').click()
    await p.locator('.languageChoice select').selectOption(lang)
    await p.locator('dialog .modalHead .ico').click()
    await p
      .locator('input[accept="image/jpeg,image/png"][multiple]')
      .first()
      .setInputFiles(['public/icon-192.png', 'public/icon-512.png'])
    const dialog = p.locator('dialog[open]')
    for (const view of ['.photoOrder', '.photoCrop']) {
      await expect(p.locator(view)).toBeVisible()
      expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBeTruthy()
      if (lang !== 'ko') await expect(dialog).not.toContainText(/[가-힣]/)
      if (view === '.photoOrder') await p.locator('.photoThumb').first().click()
    }
    await p.keyboard.press('Escape')
    await expect(p.locator('.photoOrder')).toBeVisible()
    await p.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
  }
})
async function sheet(p: Page, n: number) {
  const url = await p.evaluate((n) => {
    const c = document.createElement('canvas')
    c.width = 600 + n * 40
    c.height = 900
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#fffdf8'
    ctx.fillRect(0, 0, c.width, c.height)
    ctx.fillStyle = ['', '#bb5b3e', '#396c56', '#5a628c'][n]
    ctx.fillRect(28, 28, c.width - 56, 96)
    ctx.fillStyle = '#fff'
    ctx.font = 'bold 38px sans-serif'
    ctx.fillText('모스 스웨터    |    0' + n, 56, 88)
    ctx.fillStyle = '#635f54'
    ctx.font = 'bold 32px sans-serif'
    ctx.fillText(['', '01  몸판', '02  소매', '03  목둘레'][n], 48, 200)
    ctx.font = '24px sans-serif'
    for (let y = 0; y < 5; y++) ctx.fillText(y + 1 + '단   겉뜨기 2코, 안뜨기 2코 반복', 48, 270 + y * 54)
    for (let x = 0; x < 12; x++)
      for (let y = 0; y < 6; y++) {
        ctx.strokeRect(48 + x * 44, 560 + y * 44, 44, 44)
        if ((x + y + n) % 4 < 2) ctx.fillRect(60 + x * 44, 580 + y * 44, 20, 4)
      }
    return c.toDataURL(n === 2 ? 'image/jpeg' : 'image/png')
  }, n)
  return {
    name: ['', '몸판.png', '소매.jpg', '목둘레.png'][n],
    mimeType: n === 2 ? 'image/jpeg' : 'image/png',
    buffer: Buffer.from(url.split(',')[1], 'base64'),
  }
}
test('order, rotate, crop and restore a multi-photo pattern with independent pages', async ({
  page: p,
  browser,
}, info) => {
  await p.setViewportSize({ width: 390, height: 844 })
  await openWorkspace(p, '/')
  const [one, two, three] = await Promise.all([1, 2, 3].map((n) => sheet(p, n)))
  const click = (s: string) => btn(p, s).click()
  await click('도안 추가')
  const pending = p.waitForEvent('filechooser')
  await click('사진 열기')
  const chooser = await pending
  expect(chooser.isMultiple()).toBeTruthy()
  await chooser.setFiles([two, one, one])
  const rows = p.locator('.photoOrder li')
  await rows.last().getByRole('button', { name: '사진 빼기' }).click()
  await p.locator('.photoSetup input[type=file]').setInputFiles(three)
  await rows.nth(1).getByRole('button', { name: '앞으로 이동' }).click()
  await expect(rows.locator('small')).toHaveText(['몸판.png', '소매.jpg', '목둘레.png'])
  await p.getByLabel('도안 이름', { exact: true }).fill('모스 스웨터')
  await expect(rows.last().locator('canvas')).toHaveAttribute('height', '220')
  await p.screenshot({ path: info.outputPath('photo-setup.png') })
  expect(await p.locator('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBeTruthy()
  await rows.nth(1).locator('.photoThumb').click()
  await click('90° 회전')
  const canvas = p.locator('.photoCrop canvas')
  await expect(canvas).toHaveAttribute('width', '900')
  const rect = (await canvas.boundingBox())!
  await p.mouse.move(rect.x, rect.y)
  await p.mouse.down()
  await p.mouse.move(rect.x + rect.width * 0.15, rect.y + rect.height * 0.1, { steps: 6 })
  await p.mouse.up()
  await p.screenshot({ path: info.outputPath('photo-crop.png') })
  await click('적용')
  await click('도안 열기')
  await expect(btn(p, '쪽 선택')).toHaveText('1 / 3')
  const paper = p.locator('.page canvas')
  await expect(paper).toHaveAttribute('width', '640')
  await click('다음 쪽')
  await expect(paper).toHaveAttribute('width', /^76[3-8]$/)
  await expect(paper).toHaveAttribute('height', /^61[0-5]$/)
  await click('책갈피')
  await p.locator('.page').click({ position: { x: 98, y: 110 } })
  await click('쪽 선택')
  await expect(p.locator('.pageGrid canvas')).toHaveCount(3)
  await expect(btn(p, '2쪽')).toHaveAccessibleDescription(/책갈피/)
  await click('3쪽')
  await expect(paper).toHaveAttribute('width', '720')
  await p.reload()
  await expect(btn(p, '쪽 선택')).toHaveText('3 / 3')
  await expect(paper).toHaveAttribute('width', '720')
  await click('설정 및 백업')
  await click('백업 및 복원')
  const pendingDownload = p.waitForEvent('download')
  await click('현재 도안 백업')
  const path = info.outputPath('book.knit.zip')
  await (await pendingDownload).saveAs(path)
  const data = unzipSync(readFileSync(path))
  const photos = unzipSync(data.original)
  expect(Object.keys(photos)).toEqual(['00001.png', '00002.jpg', '00003.png'])
  expect(Buffer.from(photos['00001.png']).equals(one.buffer)).toBeTruthy()
  const q = await browser.newPage({ locale: 'ko-KR' })
  try {
    await openWorkspace(q, '/')
    await q.getByLabel('백업 파일').setInputFiles(path)
    await expect(q.locator('.bookName')).toContainText('모스 스웨터')
    await expect(btn(q, '쪽 선택')).toHaveText('3 / 3')
    await btn(q, '쪽 선택').click()
    await expect(btn(q, '2쪽')).toHaveAccessibleDescription(/책갈피/)
    await btn(q, '2쪽').click()
    await expect(q.locator('.page canvas')).toHaveAttribute('width', /^76[3-8]$/)
    delete photos['00002.jpg']
    data.original = zipSync(photos, { level: 0 })
    await q
      .getByLabel('백업 파일')
      .setInputFiles({
        name: 'broken.knit.zip',
        mimeType: 'application/zip',
        buffer: Buffer.from(zipSync(data)),
      })
    await expect(q.getByText('사진을 열 수 없어요.')).toBeVisible()
    await expect(btn(q, '쪽 선택')).toHaveText('2 / 3')
  } finally {
    await q.close()
  }
})

test('multi-file drop rejects mixed files, allows removing a broken page and resumes an identical set', async ({
  page: p,
}) => {
  await openWorkspace(p, '/')
  async function drop(mixed: boolean) {
    const transfer = await p.evaluateHandle(async (mixed) => {
      const data = new DataTransfer()
      for (const name of mixed
        ? ['icon-192.png', 'file.pdf']
        : ['icon-192.png', 'icon-512.png', 'broken.png']) {
        const blob = name.startsWith('icon') ? await (await fetch('/' + name)).blob() : new Blob(['broken'])
        data.items.add(
          new File([blob], name, { type: name.endsWith('pdf') ? 'application/pdf' : 'image/png' }),
        )
      }
      return data
    }, mixed)
    await p.locator('.app').dispatchEvent('drop', { dataTransfer: transfer })
    await transfer.dispose()
  }
  await drop(true)
  await expect(p.getByText('JPG와 PNG 사진만 함께 묶을 수 있어요.')).toBeVisible()
  await drop(false)
  await expect(p.locator('.photoThumb [role=alert]')).toBeVisible()
  await btn(p, '도안 열기').click()
  await expect(p.locator('.toast')).toHaveText('사진을 열 수 없어요.')
  await btn(p, '사진 빼기').last().click()
  await btn(p, '도안 열기').click()
  await expect(btn(p, '쪽 선택')).toHaveText('1 / 2')
  await btn(p, '다음 쪽').click()
  await p.getByLabel('도안 사진').setInputFiles(['public/icon-192.png', 'public/icon-512.png'])
  await btn(p, '도안 열기').click()
  await expect(p.locator('.toast')).toHaveText('저장된 도안을 이어서 열었어요.')
  await expect(btn(p, '쪽 선택')).toHaveText('2 / 2')
})
