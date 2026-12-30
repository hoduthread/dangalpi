import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'
import { clamp, type Box, type Point } from './model'
import { turnPoint } from './chartGeometry'

type Viewport = ReturnType<PDFPageProxy['getViewport']>
export type PdfTarget = { page: number; x?: number; y?: number }
type Action = { href: string; label: string } | { target: PdfTarget }
export type PdfLink = { rect: Box } & Action

// Keep PDF coordinates until the destination sheet is loaded. Its size, crop
// and rotation can all differ from the sheet containing the link.
export function pdfPoint(view: Viewport, target: PdfTarget, turn: number): Point {
  if (target.x === undefined && target.y === undefined) return [0, 0]
  const [x, y] = view.convertToViewportPoint(target.x ?? view.viewBox[0], target.y ?? view.viewBox[3])
  return turnPoint([clamp(x / view.width, 0, 1), clamp(y / view.height, 0, 1)], turn)
}

async function destination(doc: PDFDocumentProxy, dest: unknown): Promise<PdfTarget | undefined> {
  const value = typeof dest === 'string' ? await doc.getDestination(dest) : dest
  if (!Array.isArray(value) || value.length < 2) return
  const [ref, mode, a, b, , top] = value
  const page = Number.isInteger(ref) ? ref : await doc.getPageIndex(ref)
  if (!Number.isInteger(page) || page < 0 || page >= doc.numPages) return
  const coord = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
  switch (mode?.name) {
    case 'XYZ':
      return { page, x: coord(a), y: coord(b) }
    case 'FitR':
      return { page, x: coord(a), y: coord(top) }
    case 'FitH':
    case 'FitBH':
      return { page, y: coord(a) }
    case 'FitV':
    case 'FitBV':
      return { page, x: coord(a) }
    default:
      return { page }
  }
}

export async function readPdfLinks(doc: PDFDocumentProxy, page: PDFPageProxy, view: Viewport) {
  const annotations = await page.getAnnotations({ intent: 'display' })
  const links = await Promise.all(
    annotations.map(async (item): Promise<PdfLink[]> => {
      if (item.subtype !== 'Link' || item.noHTML || item.hidden) return []
      try {
        let action: Action
        if (item.url) {
          // Only use PDF.js's parsed URL, never unsafeUrl, launch actions or scripts.
          const url = new URL(item.url)
          if (!['http:', 'https:', 'mailto:', 'tel:'].includes(url.protocol)) return []
          action = { href: url.href, label: url.host || url.pathname }
        } else {
          const target = await destination(doc, item.dest)
          if (!target) return []
          action = { target }
        }
        const boxes = []
        const q = item.quadPoints
        // Multi-line links should leave the rest of each line available for reading.
        for (let i = 0; q && i + 7 < q.length; i += 8) boxes.push([q[i], q[i + 1], q[i + 6], q[i + 7]])
        if (!boxes.length) boxes.push(item.rect)
        const result: PdfLink[] = []
        for (const area of boxes) {
          const [a, b] = view.convertToViewportPoint(area[0], area[1])
          const [c, d] = view.convertToViewportPoint(area[2], area[3])
          const x = clamp(Math.min(a, c) / view.width, 0, 1)
          const y = clamp(Math.min(b, d) / view.height, 0, 1)
          const w = Math.min(Math.max(a, c) / view.width, 1) - x
          const h = Math.min(Math.max(b, d) / view.height, 1) - y
          if (w > 0 && h > 0) result.push({ ...action, rect: [x, y, w, h] })
        }
        return result
      } catch {
        // A broken destination must not disable the other links on the page.
        return []
      }
    }),
  )
  return links.flat()
}
