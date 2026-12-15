import { tr } from './i18n.ts'
import type { Book } from './model'

export type PhotoFiles = Map<string, Blob>
export const photoLimit = 1536 * 1024
export const photoId = /^[a-f0-9]{64}$/
export function photoIds(b: Pick<Book, 'log'>) {
  return [...new Set(b.log?.flatMap((e) => e.photos ?? []))]
}
export async function digest(file: Blob) {
  const bytes = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  return Array.from(new Uint8Array(bytes), (n) => n.toString(16).padStart(2, '0')).join('')
}

// Render the oriented pixels into a new image. Don't carry over the filename or EXIF.
export async function compressPhoto(file: File) {
  const image = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const canvas = document.createElement('canvas')
  try {
    const scale = Math.min(1, 1600 / Math.max(image.width, image.height))
    canvas.width = Math.max(1, Math.round(image.width * scale))
    canvas.height = Math.max(1, Math.round(image.height * scale))
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    for (const quality of [0.84, 0.72, 0.56]) {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', quality),
      )
      if (blob && blob.size <= photoLimit) return blob
    }
    throw Error()
  } finally {
    image.close()
    canvas.width = canvas.height = 0
  }
}

export function photoError() {
  return Error(tr('작업 사진이 없거나 손상됐어요. 원본 기록을 확인하세요.'))
}
export async function verifyPhoto(sha: string, blob: Blob) {
  if (!blob || blob.size > photoLimit || (await digest(blob)) !== sha) throw photoError()
  const bytes = new Uint8Array(await blob.slice(0, 3).arrayBuffer())
  if (bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255) throw photoError()
  const jpeg = blob.slice(0, blob.size, 'image/jpeg')
  const img = await createImageBitmap(jpeg).catch(() => {
    throw photoError()
  })
  const valid = img.width <= 1600 && img.height <= 1600
  img.close()
  if (!valid) throw photoError()
  return jpeg
}
