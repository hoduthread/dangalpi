import { tr } from './i18n.ts'
import type { Box } from './model.ts'

export type PhotoPage = {
  id: string
  file: File
  turn: number
  crop: Box
}
export const fullPage = (): Box => [0, 0, 1, 1]
export const isPhotoFile = (file: File) =>
  /^image\/(jpeg|png)$/i.test(file.type) || /\.(jpe?g|png)$/i.test(file.name)
const maxBytes = 300 * 1024 * 1024
const tooLarge = () => Error(tr('사진 도안은 합계 300MB까지 열 수 있어요.'))
const invalid = () => Error(tr('사진을 열 수 없어요.'))
export const photoDraft = (file: File): PhotoPage => ({
  id: crypto.randomUUID(),
  file,
  turn: 0,
  crop: fullPage(),
})
export function rotatePage(p: PhotoPage): PhotoPage {
  const [x, y, w, h] = p.crop
  return { ...p, turn: (p.turn + 1) % 4, crop: [Math.max(0, 1 - y - h), x, h, w] }
}
// Only accept actual raster images. File providers may omit the MIME type.
async function format(file: Blob) {
  const bytes = new Uint8Array(await file.slice(0, 8).arrayBuffer())
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'jpg'
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => bytes[i] === v)) return 'png'
  throw invalid()
}
async function decode(file: Blob) {
  return createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => {
    throw invalid()
  })
}
// The crop is normalized in the rotated image, after EXIF orientation.
export async function drawPhoto(p: PhotoPage, canvas: HTMLCanvasElement, limit = Infinity) {
  const ext = await format(p.file)
  const image = await decode(p.file)
  try {
    const [x, y, w, h] = p.crop
    const width = p.turn % 2 ? image.height : image.width
    const height = p.turn % 2 ? image.width : image.height
    const ratio = Math.min(1, limit / Math.max(width * w, height * h))
    canvas.width = Math.max(1, Math.round(width * w * ratio))
    canvas.height = Math.max(1, Math.round(height * h * ratio))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw invalid()
    ctx.scale(ratio, ratio)
    ctx.translate((0.5 - x) * width, (0.5 - y) * height)
    ctx.rotate((p.turn * Math.PI) / 2)
    ctx.drawImage(image, -image.width / 2, -image.height / 2)
    return ext
  } finally {
    image.close()
  }
}
async function pageFile(p: PhotoPage) {
  const full = fullPage()
  if (!p.turn && p.crop.every((v, i) => Math.abs(v - full[i]) < 1e-9)) {
    const ext = await format(p.file)
    const image = await decode(p.file)
    image.close()
    return { ext, blob: p.file }
  }
  const canvas = document.createElement('canvas')
  try {
    const ext = await drawPhoto(p, canvas)
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, ext === 'jpg' ? 'image/jpeg' : 'image/png', 0.97),
    )
    if (!blob) throw invalid()
    return { ext, blob }
  } finally {
    canvas.width = canvas.height = 0
  }
}
// A regular ZIP of numbered images travels through the same single-original
// path as a PDF. Fixed timestamps make re-opening the same set deterministic.
export async function packPages(pages: PhotoPage[]) {
  if (!pages.length) throw invalid()
  if (pages.reduce((n, p) => n + p.file.size, 0) > maxBytes) throw tooLarge()
  const { zipSync } = await import('fflate')
  const entries: Record<string, Uint8Array> = {}
  let size = 0
  for (const [i, p] of pages.entries()) {
    const { blob, ext } = await pageFile(p)
    if (pages.length === 1) return { blob, ext }
    size += blob.size
    if (size > maxBytes) throw tooLarge()
    entries[String(i + 1).padStart(5, '0') + '.' + ext] = new Uint8Array(await blob.arrayBuffer())
  }
  const bytes = zipSync(entries, { level: 0, mtime: new Date(2000, 0, 1) })
  if (bytes.length > maxBytes) throw tooLarge()
  return { blob: new Blob([new Uint8Array(bytes)], { type: 'application/zip' }), ext: 'photos.zip' }
}
export async function isPagePack(file: Blob) {
  return (await file.slice(0, 4).text()) === 'PK\x03\x04'
}
export async function unpackPages(file: Blob, coverOnly = false) {
  if (file.size > maxBytes) throw tooLarge()
  const { unzipSync } = await import('fflate')
  let count = 0,
    total = 0
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: (entry) => {
      total += entry.originalSize
      if (
        !/^\d{5}\.(jpg|png)$/.test(entry.name) ||
        Number(entry.name.slice(0, 5)) !== ++count ||
        entry.compression !== 0 ||
        !entry.size ||
        entry.originalSize !== entry.size ||
        total > file.size
      )
        throw invalid()
      return !coverOnly || count === 1
    },
  })
  if (count < 2) throw invalid()
  return Object.entries(files).map(
    ([name, data]) =>
      new Blob([new Uint8Array(data)], {
        type: name.endsWith('.jpg') ? 'image/jpeg' : 'image/png',
      }),
  )
}
export async function inspectPages(file: Blob) {
  const pages = await unpackPages(file)
  for (const page of pages) {
    await format(page)
    const image = await decode(page)
    image.close()
  }
  return pages.length
}
