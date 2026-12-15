import { tr, language } from './i18n.ts'
import { useEffect, useState } from 'react'
import type { PDFDocumentLoadingTask, PDFPageProxy } from 'pdfjs-dist'
import { findLabels, sizeValues, sizeDefaults, type SizeChoice } from './patternSize'
import { fileFor } from './storage'
import { sheet } from './sample'
import { suggestRows, type Suggestion, type Run } from './suggest'
import { clamp, type Book, type Box, type Point } from './model'
const root = new URL(import.meta.env.DEV ? './node_modules/pdfjs-dist/' : './pdf/', document.baseURI).href
async function pdf(file: Blob) {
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
export async function readSizeLabels(id: string, signal: AbortSignal) {
  const file = await fileFor(id)
  if (!file || signal.aborted) return
  const task = await pdf(file)
  try {
    const doc = await task.promise
    for (let n = 1; n <= Math.min(3, doc.numPages) && !signal.aborted; n++) {
      const content = await (await doc.getPage(n)).getTextContent()
      const found = findLabels(
        content.items.map((t) => ('str' in t ? t.str + (t.hasEOL ? '\n' : ' ') : '')).join(''),
      )
      if (found) return found
    }
  } finally {
    await task.destroy()
  }
}
async function pageRuns(p: PDFPageProxy) {
  const vp = p.getViewport({ scale: 1 })
  const data = await p.getTextContent()
  const runs: Run[] = []
  for (const t of data.items) {
    if (!('str' in t) || !t.str.trim()) continue
    const [a, b] = vp.convertToViewportPoint(t.transform[4], t.transform[5])
    runs.push({
      text: t.str,
      x: a / vp.width,
      y: (b - 0.35 * t.height) / vp.height,
      width: t.width / vp.width,
      height: t.height / vp.height,
    })
  }
  return runs
}
// Keep text in memory only. Store just the reviewed choices and coordinates.
async function analyzePassage(
  id: string,
  page: number,
  [x, y, w, h]: Box,
  signal: AbortSignal,
  choice?: SizeChoice,
) {
  const blob = await fileFor(id)
  if (!blob || signal.aborted) return
  const task = await pdf(blob)
  try {
    if (signal.aborted) return
    const doc = await task.promise
    if (signal.aborted) return
    const p = await doc.getPage(page + 1)
    const data = await pageRuns(p)
    if (signal.aborted) return
    const runs: Run[] = []
    for (const t of data) {
      const width = t.width / w,
        height = t.height / h
      const left = (t.x - x) / w,
        center = (t.y - y) / h
      if (left + width / 2 >= 0 && left + width / 2 <= 1 && center >= 0 && center <= 1)
        runs.push({ text: t.text, x: left, y: center, width, height })
    }
    const suggestion = suggestRows(runs)
    if (choice && suggestion)
      suggestion.size = sizeDefaults(data, choice, [x, y, w, h], suggestion.rows.length)
    return suggestion
  } finally {
    await task.destroy()
  }
}
export function useSuggestion(book: Book, source?: { page: number; rect: Box }) {
  const key =
    source && book.kind === 'pdf'
      ? [book.id, source.page, ...source.rect, book.sizeChoice?.index, book.sizeChoice?.labels.length].join(
          ':',
        )
      : ''
  const [result, setResult] = useState<{ key: string; value?: Suggestion }>()
  useEffect(() => {
    if (!key || !source) return
    const controller = new AbortController()
    const timer = setTimeout(() => {
      analyzePassage(book.id, source.page, source.rect, controller.signal, book.sizeChoice)
        .catch(() => undefined)
        .then((value) => {
          if (!controller.signal.aborted) setResult({ key, value })
        })
    }, 120)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [key])
  return {
    checking: !!key && result?.key !== key,
    unavailable: !!key && result?.key === key && !result.value,
    suggestion: result?.key === key ? result.value : undefined,
  }
}
export async function inspect(file: Blob, isPDF: boolean) {
  if (!isPDF) {
    const url = URL.createObjectURL(file)
    try {
      const image = new Image()
      image.src = url
      await image.decode()
      return 1
    } finally {
      URL.revokeObjectURL(url)
    }
  }
  const task = await pdf(file)
  try {
    return (await task.promise).numPages
  } finally {
    await task.destroy()
  }
}
const sizeMarks = new WeakMap<HTMLCanvasElement, Box[]>()
async function renderPage(b: Book, page: number, signal: AbortSignal, cover = false) {
  let task: PDFDocumentLoadingTask | undefined
  try {
    const blob = b.kind === 'demo' ? sheet(page) : await fileFor(b.id)
    if (signal.aborted) return
    if (!blob) throw Error(tr('원본을 찾지 못했습니다.'))
    const canvas = document.createElement('canvas'),
      ctx = canvas.getContext('2d', { willReadFrequently: !cover })!
    if (b.kind === 'pdf') {
      task = await pdf(blob)
      const doc = await task.promise
      if (signal.aborted) return
      const p = await doc.getPage(page + 1)
      const base = p.getViewport({ scale: 1 })
      const viewport = p.getViewport({
        scale: Math.min((cover ? 320 : 2100) / base.width, (cover ? 400 : 3400) / base.height),
      })
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      await p.render({ canvas, canvasContext: ctx, viewport }).promise
      if (!cover && b.sizeChoice && !signal.aborted) {
        const runs = await pageRuns(p).catch(() => [])
        sizeMarks.set(
          canvas,
          sizeValues(runs, b.sizeChoice).values.map((v) => v.rect),
        )
      }
    } else {
      const url = URL.createObjectURL(blob)
      try {
        const im = new Image()
        im.src = url
        await im.decode()
        if (signal.aborted) return
        const ratio = Math.min(1, (cover ? 400 : 4096) / Math.max(im.width, im.height))
        canvas.width = Math.max(1, Math.round(im.width * ratio))
        canvas.height = Math.max(1, Math.round(im.height * ratio))
        ctx.fillStyle = 'white'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.drawImage(im, 0, 0, canvas.width, canvas.height)
        if (!cover && b.contrast) enhance(canvas)
      } finally {
        URL.revokeObjectURL(url)
      }
    }
    if (!signal.aborted) return canvas
  } finally {
    await task?.destroy()
  }
}

// Serialize thumbnail decoding so opening a large library never loads every PDF at once.
let coverQueue = Promise.resolve()
export function renderCover(book: Book, signal: AbortSignal) {
  const result = coverQueue.then(async () => {
    if (signal.aborted) return
    const canvas = await renderPage(book, 0, signal, true)
    if (!canvas) return
    return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.83))
  })
  coverQueue = result.then(
    () => {},
    () => {},
  )
  return result
}

export function useCanvas(
  b: Book,
  page: number,
): { key: string; canvas?: HTMLCanvasElement; error?: string; sizeMarks?: Box[] } {
  const key = [
    b.id,
    page,
    b.contrast,
    b.kind === 'demo' ? language() : '',
    b.sizeChoice?.index,
    b.sizeChoice?.labels.length,
  ].join(':')
  const [state, set] = useState<{ key: string; canvas?: HTMLCanvasElement; error?: string }>({ key: '' })
  useEffect(() => {
    if (page < 0 || b.kind === 'text') return
    const controller = new AbortController()
    const { signal } = controller
    renderPage(b, page, signal)
      .then((canvas) => {
        if (canvas && !signal.aborted) set({ canvas, key })
      })
      .catch(() => {
        if (!signal.aborted) set({ key, error: tr('이 쪽을 표시할 수 없어요. 원본 파일을 확인하세요.') })
      })
    return () => controller.abort()
  }, [key])
  return state.key === key
    ? { ...state, sizeMarks: state.canvas ? sizeMarks.get(state.canvas) : undefined }
    : { key }
}
// Normalize uneven lighting with a local estimate of paper brightness.
function enhance(canvas: HTMLCanvasElement) {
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
export function nearbyRow(canvas: HTMLCanvasElement, [x, y]: Point): Point {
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
