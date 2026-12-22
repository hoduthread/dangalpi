import { useEffect, useState } from 'react'
import type { PDFPageProxy } from 'pdfjs-dist'
import { chartView, inView } from './chartGeometry'
import { rectify } from './photoScan'
import type { Book, Box, Region, Point } from './model'
import { useCanvas } from './render'
import { acquire } from './PdfDetail'
import { tr } from './i18n'

// Spend the pixel budget on the selected grid. Never allocate the enlarged full page.
export async function detailCrop(
  page: PDFPageProxy,
  [x, y, w, h]: Box,
  source: HTMLCanvasElement,
  signal: AbortSignal,
) {
  const width = w * source.width,
    height = h * source.height
  const factor = Math.min(4096 / Math.max(width, height), Math.sqrt(6000000 / (width * height)), 8)
  if (factor < 1.1) return
  const base = page.getViewport({ scale: 1 })
  const scale = Math.min(source.width / base.width, source.height / base.height)
  const viewport = page.getViewport({ scale })
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * factor))
  canvas.height = Math.max(1, Math.round(height * factor))
  const sx = canvas.width / width,
    sy = canvas.height / height
  const job = page.render({
    canvas,
    canvasContext: canvas.getContext('2d')!,
    viewport,
    transform: [sx, 0, 0, sy, -x * source.width * sx, -y * source.height * sy],
  })
  const cancel = () => job.cancel()
  signal.addEventListener('abort', cancel)
  try {
    await job.promise
    return canvas
  } finally {
    signal.removeEventListener('abort', cancel)
  }
}

async function crop(book: Book, page: number, view: Box, source: HTMLCanvasElement, signal: AbortSignal) {
  if (book.kind === 'pdf') {
    const handle = acquire(book.id)
    try {
      const p = await (await handle.doc).getPage(page + 1)
      signal.throwIfAborted()
      const detail = await detailCrop(p, view, source, signal)
      if (detail) return detail
    } catch {
      /* The existing reader raster remains usable on low-memory devices. */
    } finally {
      handle.release()
    }
  }
  if (signal.aborted) return
  const [x, y, w, h] = view
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(w * source.width))
  canvas.height = Math.max(1, Math.round(h * source.height))
  canvas
    .getContext('2d')!
    .drawImage(
      source,
      x * source.width,
      y * source.height,
      w * source.width,
      h * source.height,
      0,
      0,
      canvas.width,
      canvas.height,
    )
  return canvas
}

export function uprightChart(original: HTMLCanvasElement, turn: number) {
  if (!turn) return original
  const c = document.createElement('canvas')
  c.width = turn % 2 ? original.height : original.width
  c.height = turn % 2 ? original.width : original.height
  const ctx = c.getContext('2d')!
  ctx.translate(c.width / 2, c.height / 2)
  ctx.rotate((turn * Math.PI) / 2)
  ctx.drawImage(original, -original.width / 2, -original.height / 2)
  return c
}

export function useChartSource(book: Book, r: Region, margin = true) {
  const { canvas: source, error, key } = useCanvas(book, r.page, 'crop')
  const view = margin ? chartView(r.rect) : r.rect
  const id = key + '-' + view.join(',')
  const [state, set] = useState<{ id: string; canvas?: HTMLCanvasElement; error?: string }>()
  useEffect(() => {
    if (!source) return
    const controller = new AbortController()
    const signal = controller.signal
    void crop(book, r.page, view, source, signal)
      .then((canvas) => {
        if (canvas && !signal.aborted) set({ id, canvas })
      })
      .catch(() => {
        if (!signal.aborted) set({ id, error: tr('이 쪽을 표시할 수 없어요. 원본 파일을 확인하세요.') })
      })
    return () => controller.abort()
  }, [id, source])
  return {
    canvas: state?.id === id ? state.canvas : undefined,
    view,
    error: error ?? (state?.id === id ? state.error : undefined),
  }
}

export async function flatChart(
  source: HTMLCanvasElement,
  view: Box,
  signal: AbortSignal,
  corners?: Point[],
  edges?: number[],
  curves?: number[][],
) {
  const image = source.getContext('2d')!.getImageData(0, 0, source.width, source.height)
  return corners ? rectify(image, inView(view, corners), signal, edges, curves) : image
}
