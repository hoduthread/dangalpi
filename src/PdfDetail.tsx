import { useEffect, useRef, useState } from 'react'
import { tr } from './i18n'
import type { SavedPlace } from './model'
import type { PDFDocumentLoadingTask, RenderTask } from 'pdfjs-dist'
import { pdf } from './render'
import { fileFor } from './storage'
import { turnBox } from './chartGeometry'

// Reuse the PDF worker while reading the main page and reference together.
const sources = new Map<string, { task: Promise<PDFDocumentLoadingTask>; uses: number }>()
export function acquire(id: string) {
  const source = sources.get(id) ?? {
    task: fileFor(id).then((file) => {
      if (!file) throw Error()
      return pdf(file)
    }),
    uses: 0,
  }
  sources.set(id, source)
  source.uses++
  return {
    doc: source.task.then((task) => task.promise),
    release() {
      if (--source.uses) return
      sources.delete(id)
      void source.task.then((task) => task.destroy()).catch(() => {})
    },
  }
}

// A stack of charts shares one document. Render just the three visible rows,
// never a full page per motif. Keep the document open between row changes.
export function usePdfStrip(
  id: string | undefined,
  chart: SavedPlace,
  rows: number,
  top: number,
  count: number,
) {
  const [x, y, w, h] = chart.rect
  const key = [id, chart.page, x, y, w, h, rows, top, count].join('/')
  const [state, set] = useState<{ key: string; canvas?: HTMLCanvasElement; error?: string }>()
  const source = useRef<ReturnType<typeof acquire> | undefined>(undefined)
  useEffect(() => {
    if (!id) return
    const current = acquire(id)
    source.current = current
    return () => {
      source.current = undefined
      current.release()
    }
  }, [id])
  useEffect(() => {
    if (!source.current) return
    let closed = false
    let render: RenderTask | undefined
    void source.current.doc
      .then(async (doc) => {
        if (closed) return
        const p = await doc.getPage(chart.page + 1)
        if (closed) return
        const base = p.getViewport({ scale: 1 })
        const scale = Math.min(6000 / (base.width * w), (72 * rows) / (base.height * h))
        const viewport = p.getViewport({ scale })
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(viewport.width * w))
        canvas.height = Math.max(1, Math.round((viewport.height * h * count) / rows))
        render = p.render({
          canvas,
          viewport,
          transform: [1, 0, 0, 1, -viewport.width * x, -viewport.height * (y + (h * top) / rows)],
        })
        await render.promise
        if (!closed) set({ key, canvas })
      })
      .catch(() => {
        if (!closed) set({ key, error: tr('이 쪽을 표시할 수 없어요. 원본 파일을 확인하세요.') })
      })
    return () => {
      closed = true
      render?.cancel()
    }
  }, [key])
  return state?.key === key ? state : undefined
}

// The base layer stays in place for hit testing, line detection and fast panning.
// Only repaint the visible area at screen resolution, even on a very large chart.
export function PdfDetail({
  id,
  page,
  image,
  turn = 0,
}: {
  id: string
  page: number
  image: HTMLCanvasElement
  turn?: number
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const layer = ref.current!
    const scroller = layer.closest('.paperScroll,.refScroll')!
    let source: ReturnType<typeof acquire> | undefined
    let pending: RenderTask | undefined
    let timer: number | undefined,
      version = 0
    async function paint(token: number) {
      const screen = layer.getBoundingClientRect()
      const view = scroller.getBoundingClientRect()
      if (!screen.width || !screen.height) return
      const box = turn % 2 ? { width: screen.height, height: screen.width } : screen
      const [u, v, du, dv] = turnBox(
        [
          (view.left - screen.left) / screen.width,
          (view.top - screen.top) / screen.height,
          view.width / screen.width,
          view.height / screen.height,
        ],
        -turn,
      )
      const x = Math.max(0, Math.floor(u * box.width) - 100)
      const y = Math.max(0, Math.floor(v * box.height) - 100)
      const w = Math.min(box.width, Math.ceil((u + du) * box.width) + 100) - x
      const h = Math.min(box.height, Math.ceil((v + dv) * box.height) + 100) - y
      if (w <= 0 || h <= 0) return
      const ratio = Math.min(devicePixelRatio || 1, 3, 4096 / w, 4096 / h, Math.sqrt(5500000 / (w * h)))
      if (box.width * ratio <= image.width) {
        layer.replaceChildren()
        source?.release()
        source = undefined
        return
      }
      source ??= acquire(id)
      const doc = await source.doc
      if (token !== version) return
      const p = await doc.getPage(page + 1)
      if (token !== version) return
      const canvas = document.createElement('canvas')
      canvas.width = Math.ceil(w * ratio)
      canvas.height = Math.ceil(h * ratio)
      const viewport = p.getViewport({ scale: (box.width * ratio) / p.getViewport({ scale: 1 }).width })
      const render = p.render({
        canvas,
        viewport,
        transform: [1, 0, 0, (box.height * ratio) / viewport.height, -x * ratio, -y * ratio],
      })
      pending = render
      await render.promise
      if (token !== version) return
      pending = undefined
      Object.assign(canvas.style, {
        position: 'absolute',
        left: (100 * x) / box.width + '%',
        top: (100 * y) / box.height + '%',
        width: (100 * canvas.width) / ratio / box.width + '%',
        height: (100 * canvas.height) / ratio / box.height + '%',
      })
      layer.replaceChildren(canvas)
    }
    function refresh() {
      const token = ++version
      pending?.cancel()
      clearTimeout(timer)
      timer = window.setTimeout(
        () =>
          void paint(token).catch(() => {
            /* Keep the base image. */
          }),
        100,
      )
    }
    const observer = new ResizeObserver(refresh)
    observer.observe(scroller)
    observer.observe(layer)
    scroller.addEventListener('scroll', refresh, { passive: true })
    window.addEventListener('resize', refresh)
    refresh()
    return () => {
      version++
      clearTimeout(timer)
      pending?.cancel()
      observer.disconnect()
      scroller.removeEventListener('scroll', refresh)
      window.removeEventListener('resize', refresh)
      layer.replaceChildren()
      source?.release()
    }
  }, [id, page, image, turn])
  return (
    <div
      aria-hidden="true"
      className="pdfDetail"
      ref={ref}
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden' }}
    />
  )
}
