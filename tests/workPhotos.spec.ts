import { test, expect, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { unzipSync, zipSync, strFromU8 } from 'fflate'
import { openWorkspace } from './openWorkspace'

const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
const add = (p: Page, files: string[]) => p.getByLabel('작업 사진 선택').setInputFiles(files)
const photo1 = 'public/icon-512.png',
  photo2 = 'public/icon-192.png'
test('an aborted photo save keeps the draft for retry and leaves no partial entry', async ({ page: p }) => {
  await openWorkspace(p, '/')
  await btn(p, '작업 로그').click()
  await btn(p, '기록 남기기').click()
  await p.getByLabel('작업 내용').fill('몸판 끝')
  await add(p, [photo1])
  await expect(p.locator('.draftPhotos img')).toBeVisible()
  await p.evaluate(() => {
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (value, key) {
      const result = put.call(this, value, key)
      if (this.name === 'files' && String(key).startsWith('photo:')) {
        IDBObjectStore.prototype.put = put
        const tx = this.transaction
        queueMicrotask(() => tx.abort())
      }
      return result
    }
  })
  await btn(p, '저장').click()
  await expect(p.getByRole('alert')).toContainText('기록을 저장하지 못했어요')
  await expect(p.getByLabel('작업 내용')).toHaveValue('몸판 끝')
  await expect(p.locator('.draftPhotos img')).toBeVisible()
  await btn(p, '저장').click()
  await expect(p.locator('.logList .photoStrip img')).toHaveCount(1)
  await p.reload()
  await btn(p, '작업 로그').click()
  await expect(p.locator('.logText')).toHaveText('몸판 끝')
  await expect(p.locator('.logList .photoStrip img')).toHaveCount(1)
})
test('photo-only logs and captions persist in the calendar, gallery and a fresh browser backup', async ({
  page: p,
  browser,
}, info) => {
  const click = (name: string) => btn(p, name).click()
  await openWorkspace(p, '/')
  await click('작업 로그')
  await click('기록 남기기')
  await expect(btn(p, '저장')).toBeDisabled()
  await add(p, [photo1, photo2, photo1])
  await expect(p.locator('.draftPhotos img')).toHaveCount(2)
  await expect(p.getByRole('alert')).toContainText('1장')
  const size = p.locator('.photoSize b')
  await expect(size).toHaveText(/^사진 2장 · 압축 후 약 [\d.]+ KB$/)
  await expect(p.locator('.photoSize')).toContainText('Google 계정의 저장 공간')
  const total = await size.innerText()
  await click('저장')
  await expect(p.locator('.logList .photoStrip img')).toHaveCount(2)
  await expect(p.locator('.todayStats b').first()).toHaveText('0단')
  await click('내 글만')
  await click('기록 수정')
  await expect(size).toHaveText(total)
  await click('사진 1 빼기')
  await expect(size).toHaveText(/^사진 1장 · 압축 후 약 [\d.]+ KB$/)
  await click('사진 1 빼기')
  await expect(size).toHaveCount(0)
  await click('취소')
  await expect(p.locator('.logList .photoStrip img')).toHaveCount(2)
  await click('기록 수정')
  await p.getByLabel('작업 내용').fill('소매까지 떴어요')
  await click('저장')
  await click('사진')
  await expect(p.locator('.photoGrid img')).toHaveCount(2)
  await click('사진 1 크게 보기')
  await expect(p.locator('.photoViewer p')).toHaveText('소매까지 떴어요')
  await click('다음 사진')
  await expect(p.locator('.photoViewer small')).toContainText('2 / 2')
  await p.keyboard.press('ArrowLeft')
  await expect(p.locator('.photoViewer small')).toContainText('1 / 2')
  await p.keyboard.press('Escape')
  await expect(p.locator('.photoViewer')).toHaveCount(0)
  await click('사진 2 크게 보기')
  await click('기록 수정')
  await expect(p.getByLabel('작업 내용')).toHaveValue('소매까지 떴어요')
  await click('취소')
  await expect(p.locator('.photoGrid img')).toHaveCount(2)
  await click('달력')
  await expect(p.locator('.calGrid .workPhoto img')).toBeVisible()
  await expect(p.locator('.calProject .photoStrip img')).toHaveCount(2)
  await p.locator('.calProject .photoStrip button').first().click()
  await expect(p.locator('.fullPhoto img')).toBeVisible()
  await p.keyboard.press('Escape')
  await click('닫기')
  await expect(btn(p, '12단 완료')).toBeVisible()
  await click('설정 및 백업')
  await click('백업 및 복원')
  const download = p.waitForEvent('download')
  await click('현재 도안 백업')
  const path = info.outputPath('photos.knit.zip')
  await (await download).saveAs(path)
  const data = unzipSync(readFileSync(path))
  const json = strFromU8(data['book.json'])
  const hashes = JSON.parse(json).book.log[0].photos
  expect(hashes).toHaveLength(2)
  expect(json).not.toContain('data:image')
  for (const sha of hashes)
    expect(Array.from(data['photos/' + sha + '.jpg'].slice(0, 3))).toEqual([255, 216, 255])
  const fresh = await browser.newPage({ locale: 'ko-KR', viewport: { width: 390, height: 800 } })
  try {
    await openWorkspace(fresh, '/')
    await btn(fresh, '설정 및 백업').click()
    await btn(fresh, '백업 및 복원').click()
    const broken = { ...data }
    delete broken['photos/' + hashes[0] + '.jpg']
    await fresh.getByLabel('백업 파일').setInputFiles({
      name: 'broken.knit.zip',
      mimeType: 'application/zip',
      buffer: Buffer.from(zipSync(broken)),
    })
    await expect(fresh.getByText(/작업 사진이 없거나/).first()).toBeVisible()
    await fresh.getByLabel('백업 파일').setInputFiles(path)
    await expect(fresh.locator('dialog')).toHaveCount(0)
    await fresh.reload()
    await btn(fresh, '작업 로그').click()
    await btn(fresh, '사진').click()
    await expect(fresh.locator('.photoGrid img')).toHaveCount(2)
    await expect
      .poll(() =>
        fresh
          .locator('.photoGrid img')
          .evaluateAll((imgs) => imgs.every((img) => (img as HTMLImageElement).naturalWidth > 0)),
      )
      .toBe(true)
  } finally {
    await fresh.close()
  }
})
test('photo edits keep copies intact and remove local files once unused', async ({ page: p }) => {
  const click = (name: string) => btn(p, name).click()
  const count = () =>
    p.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve) => {
        const op = indexedDB.open('knit:/')
        op.onsuccess = () => resolve(op.result)
      })
      const list = await new Promise<IDBValidKey[]>((resolve) => {
        const op = db.transaction('files').objectStore('files').getAllKeys()
        op.onsuccess = () => resolve(op.result)
      })
      db.close()
      return list.filter((x) => String(x).startsWith('photo:')).length
    })
  await openWorkspace(p, '/')
  await click('작업 로그')
  await click('사진')
  await click('사진 추가')
  await add(p, [photo1, photo2])
  await click('저장')
  await expect(p.locator('.photoGrid img')).toHaveCount(2)
  await click('닫기')
  await click('내 도안')
  await p.locator('.shelfCard').click({ button: 'right' })
  await p.getByRole('menuitem', { name: '사본 생성' }).click()
  await expect(p.locator('.shelfCard')).toHaveCount(2)
  await click('닫기')
  await click('작업 로그')
  await click('기록 수정')
  await click('사진 1 빼기')
  await click('저장')
  await expect(p.locator('.logList .photoStrip img')).toHaveCount(1)
  await click('기록 수정')
  await click('기록 삭제')
  await click('삭제')
  await expect(p.locator('.logEntry')).toHaveCount(0)
  await click('닫기')
  await click('내 도안')
  await p.locator('.shelfCard').filter({ hasText: '사본' }).click()
  await click('작업 로그')
  await expect(p.locator('.logList .photoStrip img')).toHaveCount(2)
  expect(await count()).toBe(2)
  await click('기록 수정')
  await click('기록 삭제')
  await click('삭제')
  await expect.poll(count).toBe(0)
})
test('a large camera image is resized in the browser and survives offline on a narrow screen', async ({
  page: p,
  context,
}) => {
  await p.setViewportSize({ width: 320, height: 740 })
  await openWorkspace(p, '/')
  await p.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await context.setOffline(true)
  await btn(p, '작업 로그').click()
  await btn(p, '기록 남기기').click()
  const image = await p.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 3000
    c.height = 2000
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#e07946'
    ctx.fillRect(0, 0, c.width, c.height)
    return c.toDataURL().split(',')[1]
  })
  await p.getByLabel('작업 사진 선택').setInputFiles([
    { name: 'camera.png', mimeType: 'image/png', buffer: Buffer.from(image, 'base64') },
    { name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not a photo') },
  ])
  await expect(p.getByRole('alert')).toBeVisible()
  await expect
    .poll(() => p.locator('.draftPhotos img').evaluate((el) => (el as HTMLImageElement).naturalWidth))
    .toBe(1600)
  await btn(p, '저장').click()
  await expect(p.locator('.logList .photoStrip img')).toBeVisible()
  await p.reload()
  await btn(p, '작업 로그').click()
  for (const name of ['목록', '사진', '달력']) {
    await btn(p, name).click()
    await expect(p.locator('.workPhoto img').first()).toBeVisible()
    expect(await p.locator('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  }
})
