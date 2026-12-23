import { pinnedCurves } from './pinnedCurves.ts'
import { straightPdfGrid } from './pdfGrid.ts'
import { autoChart, type AutoFit } from './autoChart.ts'
import { bounds, curvesInView, gridMap, validGrid } from './chartGeometry.ts'
import { findGrids, type DetectedGrid } from './gridLocator.ts'
import { fitCurves } from './chartCurves.ts'
import type { Point } from './model.ts'
import { validCurves } from './rowEdges.ts'

export type GridOption = { fit: AutoFit; trimmed?: AutoFit; lightBottom?: boolean; unknown?: boolean }
type Surface = HTMLCanvasElement | OffscreenCanvas

// Re-sample each traced rule in the viewer's projective coordinates so the
// preview, unwarped chart and stored overlay all share exactly the same map.
export function tracedFit(grid: DetectedGrid, w: number, h: number, skip = false): AutoFit | undefined {
  const rows = (grid.rows ?? 0) - Number(skip)
  if (rows < 1) return
  const normalize = ([x, y]: Point): Point => [x / w, y / h]
  const lines = grid.traces?.slice(0, rows + 1)
  const [tl, tr, br, bl] = grid.corners
  const v = skip ? (grid.edges?.[rows] ?? rows / (rows + 1)) : 1
  const corners = (
    lines
      ? [lines[0][0], lines[0].at(-1)!, lines[rows].at(-1)!, lines[rows][0]]
      : [
          tl,
          tr,
          [tr[0] + (br[0] - tr[0]) * v, tr[1] + (br[1] - tr[1]) * v] as Point,
          [tl[0] + (bl[0] - tl[0]) * v, tl[1] + (bl[1] - tl[1]) * v] as Point,
        ]
  ).map(normalize)
  const fit: AutoFit = { corners, rows, review: true }
  if (!lines) return fit
  const map = gridMap(corners)
  const rules = lines.map((row) => row.map((p) => map.inverse(normalize(p))))
  const cols = Math.min(65, lines[0].length)
  const curves = Array.from({ length: cols }, (_, i) => {
    const u = i / (cols - 1)
    return rules.map((rule) => {
      let k = 1
      while (k < rule.length - 1 && rule[k][0] < u) k++
      const [x, y] = rule[k - 1],
        [X, Y] = rule[k]
      return Math.round((y + ((u - x) * (Y - y)) / (X - x)) * 1e6) / 1e6
    })
  })
  if (validCurves(curves, rows) && curvesInView(corners, curves)) fit.curves = curves
  return fit
}

function photoPixels(canvas: Surface) {
  const { width, height } = canvas
  const scale = Math.min(1, 2064 / Math.max(width, height))
  if (scale === 1) return canvas.getContext('2d')!.getImageData(0, 0, width, height)
  const w = Math.round(width * scale),
    h = Math.round(height * scale)
  const target =
    typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : document.createElement('canvas')
  target.width = w
  target.height = h
  const ctx = target.getContext('2d')!
  ctx.drawImage(canvas, 0, 0, w, h)
  return ctx.getImageData(0, 0, w, h)
}

export type PinnedGrid = { previousRows?: number; rows?: number; prior?: AutoFit }

export function scanGrids(
  canvas: Surface,
  points: Point[],
  flip: boolean,
  photo: boolean,
  pinned?: PinnedGrid,
): GridOption[] {
  const legacy = () => {
    const fit = autoChart(canvas, points, flip, photo, pinned)
    return fit ? [{ fit }] : []
  }
  if (pinned) {
    const detected = legacy()[0]?.fit
    const rows = pinned.rows ?? detected?.rows
    if (!rows) return []
    const prior = pinned.prior?.rows === rows ? pinned.prior : undefined
    const curves = pinnedCurves(points, rows, detected?.curves) ?? pinnedCurves(points, rows, prior?.curves)
    return [
      { fit: { corners: points, rows, curves, edges: curves ? undefined : prior?.edges, review: true } },
    ]
  }
  // Preserve native PDF resolution for straight rules, including very thin
  // and stepped grids. Scans without a regular lattice use the photo search.
  if (!photo) {
    const fit = straightPdfGrid(canvas, points)
    if (fit) return [{ fit }]
  }
  const pixels = photoPixels(canvas)
  const { width: w, height: h } = pixels
  const [x, y, width, height] = bounds(points)
  const box = [x * w, y * h, (x + width) * w, (y + height) * h]
  // Two precise taps on printed rules are stronger evidence than the
  // component detector, which can split very narrow charts at blank bands.
  const inkAt = (cx: number, cy: number) => {
    let lo = 255,
      hi = 0
    for (let j = Math.max(0, Math.round(cy) - 5); j <= Math.min(h - 1, Math.round(cy) + 5); j++)
      for (let i = Math.max(0, Math.round(cx) - 5); i <= Math.min(w - 1, Math.round(cx) + 5); i++) {
        const p = pixels.data[4 * (j * w + i) + 1]
        lo = Math.min(lo, p)
        hi = Math.max(hi, p)
      }
    return hi - lo > 65
  }
  if (inkAt(box[0], box[flip ? 3 : 1]) && inkAt(box[2], box[flip ? 1 : 3])) {
    const result = legacy()
    if (result.length) return result
  }
  const found = findGrids(pixels, box)
  if (!found.length) return legacy()
  // A precise-looking bounding box can still cut through a wider middle.
  if (found.length === 1 && !found[0].stepped) {
    const corners = found[0].corners
    // Preserve the original full-resolution diagonal fit when the selected
    // corners are already on the grid, especially on clipped or bowed photos.
    const atEdge = corners.every(
      ([u, v], i) =>
        Math.abs(u - box[i === 0 || i === 3 ? 0 : 2]) < Math.max(9, width * w * 0.035) &&
        Math.abs(v - box[i < 2 ? 1 : 3]) < Math.max(9, height * h * 0.075),
    )
    if (atEdge || !found[0].rows) {
      const result = legacy()
      if (result.length) return result
    }
  }
  // Filled cells often conceal the finer rules at scan resolution. Trace on
  // the original image, then reuse the same mesh for both trim choices.
  let full: ImageData | undefined
  return found.map((grid): GridOption => {
    const corners = grid.corners.map(([x, y]): Point => [x / w, y / h])
    if (grid.rows && !grid.traces && validGrid(corners) && canvas.width * canvas.height <= 18000000) {
      full ??= canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
      const curves = fitCurves(full, corners, grid.rows)
      if (curves && curvesInView(corners, curves)) {
        const rows = grid.rows
        const map = gridMap(corners, undefined, curves)
        grid.traces = Array.from({ length: rows + 1 }, (_, k) =>
          curves.map((_, j): Point => {
            const [u, v] = map.at(j / (curves.length - 1), k / rows)
            return [u * w, v * h]
          }),
        )
      }
    }
    const fit = tracedFit(grid, w, h)
    if (fit) {
      const trimmed = tracedFit(grid, w, h, true)
      for (const item of [fit, trimmed]) {
        if (!item || item.curves || !validGrid(item.corners)) continue
        const curves = fitCurves(pixels, item.corners, item.rows)
        if (curves && curvesInView(item.corners, curves)) item.curves = curves
      }
      return { fit, trimmed, lightBottom: grid.lightBottom }
    }
    const estimated = validGrid(corners) ? autoChart(canvas, corners, flip, photo, {}) : undefined
    return estimated ? { fit: estimated } : { fit: { corners, rows: 1, review: true }, unknown: true }
  })
}
