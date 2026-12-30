import { tr, language } from './i18n.ts'
import { useEffect, useState, type RefObject } from 'react'
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from 'pdfjs-dist'
import { pdfSizes, type SizeList } from './pdfSizes'
import { readPdfLinks, type PdfLink } from './pdfLinks'
import { hasSizeList } from './patternSize'
import { markBoxes, type SizeRun } from './sizeHighlights'
import { strokeLines, strokeSizes } from './strokeSizes'
import { fileFor } from './storage'
import { inspectPages, isPagePack, unpackPages } from './photoPages'
import { applyScan, drawSource } from './photoScan'
import { sheet } from './sample'
import { clamp, type Book, type Box, type Point } from './model'
const root = new URL(import.meta.env.DEV ? './node_modules/pdfjs-dist/' : './pdf/', document.baseURI).href
export async function pdf(file: Blob) {
  const [lib, worker] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
  ])
  lib.GlobalWorkerOptions.workerSrc = worker.default
  return lib.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    cMapUrl: root + 'cmaps/',
    cMapPacked: true,
    standardFontDataUrl: root + 'standard_fonts/',
    wasmUrl: root + 'wasm/',
    iccUrl: root + 'iccs/',
    disableWorkerRendering: true,
  })
}
export async function inspect(file: Blob, isPDF: boolean) {
  return (await inspectFile(file, isPDF, false)).pages
}
export async function inspectFile(
  file: Blob,
  isPDF: boolean,
  lookForSizes: boolean,
): Promise<{ pages: number; sizes?: SizeList }> {
  if (!isPDF) {
    if (await isPagePack(file)) return { pages: await inspectPages(file) }
    const url = URL.createObjectURL(file)
    try {
      const image = new Image()
      image.src = url
      await image.decode()
      return { pages: 1 }
    } finally {
      URL.revokeObjectURL(url)
    }
  }
  const task = await pdf(file)
  try {
    const doc = await task.promise
    const pages = doc.numPages
    if (lookForSizes) {
      for (let page = 1; page <= Math.min(3, pages); page++) {
        try {
          const p = await doc.getPage(page)
          const content = await p.getTextContent()
          const labels = !content.items.length
            ? strokeSizes(await strokeLines(p))
            : pdfSizes(
                content.items.map((t) => ('str' in t ? t.str + (t.hasEOL ? '\n' : ' ') : '')).join(''),
              )
          if (labels) return { pages, sizes: { page, labels } }
        } catch {
          // Missing or unreadable text must not prevent importing a viewable PDF.
        }
      }
    }
    return { pages }
  } finally {
    await task.destroy()
  }
}
// Decode the archive once while flipping pages. Keep the compressed image
// files, never full-size canvases for the other pages.
let activePhotos: { id: string; pages: Promise<Blob[]> } | undefined
export async function renderPage(
  b: Book,
  page: number,
  signal: AbortSignal,
  cover = false,
  shared?: PDFDocumentProxy,
  maxWidth = 2100,
) {
  let task: PDFDocumentLoadingTask | undefined
  try {
    async function original() {
      const blob = b.kind === 'demo' ? sheet(page) : await fileFor(b.id)
      if (!blob) throw Error(tr('원본을 찾지 못했습니다.'))
      return blob
    }
    async function source() {
      if (b.kind !== 'image' || b.pages === 1) {
        if (!cover) activePhotos = undefined
        return original()
      }
      let pack = activePhotos?.id === b.id ? activePhotos.pages : undefined
      if (!pack) {
        if (cover && page === 0) return (await unpackPages(await original(), true))[0]
        pack = original().then(unpackPages)
        if (!cover) activePhotos = { id: b.id, pages: pack }
      }
      try {
        const pages = await pack
        if (pages.length !== b.pages || !pages[page]) throw Error()
        return pages[page]
      } catch (e) {
        if (activePhotos?.pages === pack) activePhotos = undefined
        throw e
      }
    }
    const canvas = document.createElement('canvas'),
      ctx = canvas.getContext('2d', { willReadFrequently: !cover })!
    let sizeMarks: Box[] = []
    let links: PdfLink[] = []
    let pdfView
    if (b.kind === 'pdf') {
      let doc = shared
      if (!doc) {
        const blob = await source()
        if (signal.aborted) return
        task = await pdf(blob)
        doc = await task.promise
      }
      if (signal.aborted) return
      const p = await doc.getPage(page + 1)
      if (signal.aborted) return
      const base = p.getViewport({ scale: 1 })
      pdfView = base
      const viewport = p.getViewport({
        scale: Math.min((cover ? 320 : maxWidth) / base.width, (cover ? 400 : 3400) / base.height),
      })
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      const render = p.render({ canvas, canvasContext: ctx, viewport })
      const cancel = () => render.cancel()
      signal.addEventListener('abort', cancel)
      try {
        const annotations = cover ? [] : readPdfLinks(doc, p, base).catch(() => [])
        await render.promise
        links = await annotations
        const size = b.sizeChoice
        if (!cover && !signal.aborted && hasSizeList(size) && size.highlight !== false) {
          try {
            const content = await p.getTextContent()
            const runs: SizeRun[] = []
            for (const t of content.items) {
              if (!('str' in t) || !t.width || !t.height || !t.str.trim()) continue
              const [a, b, , , x, y] = t.transform
              const [left, baseline] = base.convertToViewportPoint(x, y)
              const [right, end] = base.convertToViewportPoint(x + a, y + b)
              if (right <= left || Math.abs(end - baseline) > 0.1) continue
              runs.push({ text: t.str, x: left, y: baseline, width: t.width, height: t.height })
            }
            const ruler = document.createElement('canvas').getContext('2d')!
            ruler.font = '100px Arial, Pretendard, sans-serif'
            const groups = content.items.length ? [runs] : await strokeLines(p)
            sizeMarks = groups
              .flatMap((group) => markBoxes(group, size, (s) => ruler.measureText(s).width))
              .map(([x, y, w, h]) => [x / base.width, y / base.height, w / base.width, h / base.height])
          } catch {
            // A missing text layer must not hide the original page.
          }
        }
      } finally {
        signal.removeEventListener('abort', cancel)
        if (shared) p.cleanup()
      }
    } else {
      const blob = await source()
      if (signal.aborted) return
      const url = URL.createObjectURL(blob)
      try {
        const im = new Image()
        im.src = url
        await im.decode()
        if (signal.aborted) return
        const scan = b.scans?.[page]
        drawSource(canvas, im, scan?.turn ?? 0, cover ? 400 : 4096)
        if (scan) await applyScan(canvas, scan, signal)
        if (!cover && b.contrast) enhance(canvas)
      } finally {
        URL.revokeObjectURL(url)
      }
    }
    if (!signal.aborted) return { canvas, sizeMarks, links, pdfView }
  } finally {
    await task?.destroy()
  }
}

// Keep one document open for the picker and only retain canvases near the viewport.
export function observePagePreviews(book: Book, grid: HTMLElement) {
  let task: PDFDocumentLoadingTask | undefined
  let closed = false
  const visible = new Map<HTMLElement, AbortController>()
  let queue = Promise.resolve()
  async function draw(frame: HTMLElement, signal: AbortSignal) {
    if (signal.aborted) return
    try {
      if (book.kind === 'pdf' && !task) {
        const file = await fileFor(book.id)
        if (!file) throw Error(tr('원본을 찾지 못했습니다.'))
        if (closed) return
        task = await pdf(file)
        if (closed) {
          await task.destroy()
          return
        }
      }
      const doc = await task?.promise
      if (signal.aborted) return
      const result = await renderPage(book, Number(frame.dataset.page), signal, true, doc)
      if (result && !signal.aborted) {
        const turn = book.pageTurns?.[Number(frame.dataset.page)]
        frame.replaceChildren(turn ? turnedCanvas(result.canvas, turn) : result.canvas)
      }
    } catch {
      if (!signal.aborted) frame.textContent = tr('미리보기 없음')
    }
  }
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        const frame = entry.target as HTMLElement
        if (entry.isIntersecting && !visible.has(frame)) {
          const controller = new AbortController()
          visible.set(frame, controller)
          queue = queue.then(() => draw(frame, controller.signal))
        } else if (!entry.isIntersecting && visible.has(frame)) {
          visible.get(frame)?.abort()
          visible.delete(frame)
          frame.replaceChildren()
        }
      }
    },
    { root: grid, rootMargin: '140px 0px' },
  )
  grid.querySelectorAll('[data-page]').forEach((frame) => observer.observe(frame))
  return () => {
    closed = true
    observer.disconnect()
    visible.forEach((controller) => controller.abort())
    void task?.destroy()
  }
}

// Serialize thumbnail decoding so opening a large library never loads every PDF at once.
let coverQueue = Promise.resolve()
export function renderCover(book: Book, signal: AbortSignal) {
  const result = coverQueue.then(async () => {
    if (signal.aborted) return
    const result = await renderPage(book, 0, signal, true)
    if (!result) return
    return new Promise<Blob | null>((resolve) => result.canvas.toBlob(resolve, 'image/jpeg', 0.83))
  })
  coverQueue = result.then(
    () => {},
    () => {},
  )
  return result
}

// Read-only chart crops can draw from the mounted page. A second Surface would
// reparent that DOM canvas, so ordinary readers must always get their own.
let readerSource: { key: string; canvas: HTMLCanvasElement } | undefined
function sourceKey(b: Book, page: number) {
  return [
    b.id,
    page,
    b.contrast,
    JSON.stringify(b.scans?.[page]),
    b.kind === 'demo' ? language() : '',
  ].join(':')
}
export function useReaderSource(b: Book, canvas?: HTMLCanvasElement) {
  const key = sourceKey(b, b.page)
  useEffect(() => {
    if (!canvas) return
    const source = { key, canvas }
    readerSource = source
    return () => {
      if (readerSource === source) readerSource = undefined
    }
  }, [key, canvas])
}
export type Sheet = Partial<NonNullable<Awaited<ReturnType<typeof renderPage>>>> & { error?: string }

export function useCanvas(
  b: Book,
  page: number,
  usage: 'crop' | 'surface' = 'surface',
  shared?: RefObject<{ doc: Promise<PDFDocumentProxy> } | null>,
) {
  useEffect(
    () => () => {
      if (activePhotos?.id === b.id) activePhotos = undefined
    },
    [b.id],
  )
  const key = sourceKey(b, page)
  const sizeKey =
    b.kind === 'pdf' && hasSizeList(b.sizeChoice) && b.sizeChoice.highlight !== false
      ? JSON.stringify(b.sizeChoice)
      : ''
  const [state, set] = useState<Sheet & { key: string; sizeKey?: string }>({ key: '' })
  useEffect(() => {
    if (page < 0 || b.kind === 'text') return
    if (usage === 'crop' && readerSource?.key === key) {
      set({ key, canvas: readerSource.canvas, sizeKey })
      return
    }
    const controller = new AbortController()
    const { signal } = controller
    const source = shared?.current
    const job = source
      ? source.doc.then((doc) => (!signal.aborted ? renderPage(b, page, signal, false, doc) : undefined))
      : renderPage(b, page, signal)
    job
      .then((result) => {
        if (result && !signal.aborted) set({ ...result, key, sizeKey })
      })
      .catch(() => {
        if (!signal.aborted) set({ key, error: tr('이 쪽을 표시할 수 없어요. 원본 파일을 확인하세요.') })
      })
    return () => controller.abort()
  }, [key, sizeKey, usage, shared])
  if (state.key !== key) return { key }
  return state.sizeKey === sizeKey ? state : { ...state, sizeMarks: undefined }
}
// Normalize uneven lighting with a local estimate of paper brightness.
export function enhance(canvas: HTMLCanvasElement) {
  const w = canvas.width,
    h = canvas.height,
    ctx = canvas.getContext('2d')!
  const small = document.createElement('canvas')
  small.width = Math.ceil(w / 48)
  small.height = Math.ceil(h / 48)
  const low = small.getContext('2d')!
  low.imageSmoothingQuality = 'high'
  low.drawImage(canvas, 0, 0, small.width, small.height)
  const a = ctx.getImageData(0, 0, w, h)
  ctx.drawImage(small, 0, 0, w, h)
  const bg = ctx.getImageData(0, 0, w, h).data
  for (let i = 0; i < a.data.length; i += 4) {
    const c = (a.data[i] + 2 * a.data[i + 1] + a.data[i + 2]) / 4
    const paper = Math.max(120, (bg[i] + 2 * bg[i + 1] + bg[i + 2]) / 4)
    const v = 255 * ((1.7 * c) / paper - 0.61)
    a.data[i] = a.data[i + 1] = a.data[i + 2] = v
  }
  ctx.putImageData(a, 0, 0)
}
// Sample only the neighborhood of the initial contact. Wide dark runs indicate
// printed grid rules, while shorter runs form the glyphs of a text line.
function turnedCanvas(source: HTMLCanvasElement, turn: number) {
  const canvas = document.createElement('canvas')
  canvas.width = turn % 2 ? source.height : source.width
  canvas.height = turn % 2 ? source.width : source.height
  const ctx = canvas.getContext('2d')!
  ctx.translate(canvas.width / 2, canvas.height / 2)
  ctx.rotate((turn * Math.PI) / 2)
  ctx.drawImage(source, -source.width / 2, -source.height / 2)
  return canvas
}

// Only sample the neighborhood of the pointer. A horizontal line on a
// sideways page runs along the source Y axis, with bounds on source X.
export function nearbyRow(canvas: HTMLCanvasElement, [x, y]: Point, sideways = false): Point {
  if (sideways) {
    const sample = document.createElement('canvas')
    sample.width = Math.min(480, canvas.height)
    sample.height = Math.min(480, canvas.width)
    const top = Math.round(clamp(x * canvas.width - sample.height / 2, 0, canvas.width - sample.height))
    const left = Math.round(clamp(y * canvas.height - sample.width / 2, 0, canvas.height - sample.width))
    const ctx = sample.getContext('2d')!
    ctx.translate(sample.width, 0)
    ctx.rotate(Math.PI / 2)
    ctx.drawImage(canvas, -top, -left)
    const [a, b] = nearbyRow(sample, [
      1 - (y * canvas.height - left) / sample.width,
      (x * canvas.width - top) / sample.height,
    ])
    const mid = (top + ((a + b) * sample.height) / 2) / canvas.width
    const half = Math.max(0.008, ((b - a) * sample.height) / 2 / canvas.width)
    return [mid - half, mid + half]
  }
  const w = Math.min(canvas.width, Math.max(48, Math.round(canvas.width * 0.14)))
  const h = Math.min(canvas.height, Math.max(48, Math.round(canvas.height * 0.12)))
  const left = clamp(Math.round(x * canvas.width - w / 2), 0, canvas.width - w)
  const top = clamp(Math.round(y * canvas.height - h / 2), 0, canvas.height - h)
  const data = canvas.getContext('2d')!.getImageData(left, top, w, h).data
  const rules: number[] = []
  let first = -1
  for (let j = 0; j <= h; j++) {
    let ink = 0
    if (j < h) for (let i = 0; i < w; i++) if (data[(j * w + i) * 4 + 1] < 155) ink++
    if (ink > w * 0.65) {
      if (first < 0) first = j
    } else if (first >= 0) {
      if (j - first <= Math.max(4, h * 0.04)) rules.push((top + (j + first) / 2) / canvas.height)
      first = -1
    }
  }
  const idx = rules.findIndex((v) => v > y)
  if (idx > 0) {
    const gap = rules[idx] - rules[idx - 1]
    const similar = (n: number) => Math.abs(n - gap) < gap * 0.25
    if (similar(rules[idx - 1] - rules[idx - 2]) || similar(rules[idx + 1] - rules[idx]))
      return [rules[idx - 1], rules[idx]]
  }
  const lines = detect(canvas, [
    left / canvas.width,
    top / canvas.height,
    w / canvas.width,
    h / canvas.height,
  ])
  const found = lines.find(([a, b]) => a <= y && b >= y && b - a <= 0.045)
  return found ?? [y - 0.008, y + 0.008]
}
export function detect(canvas: HTMLCanvasElement, [x, y, w, h]: Box): Point[] {
  const sample = document.createElement('canvas')
  const scale = Math.min(1, 900 / canvas.width, 1800 / canvas.height)
  const W = (sample.width = Math.max(1, Math.round(w * canvas.width * scale))),
    H = (sample.height = Math.max(1, Math.round(h * canvas.height * scale)))
  const ctx = sample.getContext('2d')!
  ctx.drawImage(
    canvas,
    x * canvas.width,
    y * canvas.height,
    w * canvas.width,
    h * canvas.height,
    0,
    0,
    W,
    H,
  )
  const data = ctx.getImageData(0, 0, W, H).data
  const bands: Point[] = []
  for (let j = 0; j < H; j++) {
    let ink = 0
    for (let i = 0; i < W; i++) if (data[(j * W + i) * 4 + 1] < 165 && ++ink >= 3) break
    if (ink < 3) continue
    const last = bands.at(-1)
    if (!last || j - last[1] > 3) bands.push([j, j])
    else last[1] = j
  }
  return bands
    .filter(([a, b]) => b - a >= 3)
    .map(([a, b]) => [y + h * clamp((a - 2) / H, 0, 1), y + h * clamp((b + 2) / H, 0, 1)])
}
