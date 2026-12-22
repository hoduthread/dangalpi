import { bounds, gridMap, curvesInView, validGrid } from './chartGeometry.ts'
import type { Point } from './model.ts'
import { fitCurves } from './chartCurves.ts'
import { fitGrid } from './chartFit.ts'
import { chartRowEstimate } from './chartRows.ts'
import { canFitRows } from './rowEdges.ts'

export type AutoFit = {
  rows: number
  corners: Point[]
  edges?: number[]
  curves?: number[][]
  review?: boolean
}

// Check multiple short vertical strokes so ruled paper and rows of prose
// cannot qualify on the strength of their horizontal spacing alone.
function hasColumns(image: ImageData, points: Point[]) {
  const { width: w, height: h, data } = image
  const [x, y, bw, bh] = bounds(points)
  let bands = 0
  for (let j = 1; j <= 12; j++) {
    const cy = Math.floor(h * (y + (bh * j) / 13))
    let hits = 0
    for (let i = Math.max(4, Math.floor(x * w)); i < Math.min(w - 4, (x + bw) * w); i++) {
      let length = 0
      for (let k = cy - 6; k <= cy + 6; k++) {
        if (k < 0 || k >= h) continue
        const p = (k * w + i) * 4 + 1,
          v = data[p]
        if (
          Math.min(data[p - 16], data[p + 16]) - v >= 12 ||
          v - Math.max(data[p - 16], data[p + 16]) >= 12 ||
          Math.abs(data[p - 8] - data[p + 8]) > 35
        )
          length++
      }
      if (length >= 9) {
        hits++
        i += 5
      }
    }
    if (hits >= 3) bands++
  }
  return bands >= 4
}

type Peak = { y: number; weight: number }
type Strip = { peaks: Peak[] }
const median = (a: number[]) => a.sort((a, b) => a - b)[a.length >> 1]
// Vote on row spacing in overlapping vertical strips. Short neighbourhoods
// keep bowed rules sharp even when a whole-page projection blurs them.
function signals(image: ImageData, points: Point[]) {
  const { width: w, height: h, data } = image
  const [x, y, bw, bh] = bounds(points)
  const height = bh * h,
    width = bw * w,
    left = x * w,
    top = y * h,
    bottom = top + height
  const strips: Strip[] = []
  const votes = new Float64Array(Math.min(220, Math.ceil(height / 3)))
  const parts = Math.max(6, Math.round(width / 11))
  const radius = Math.min(11, Math.floor(width / 10))
  for (let j = 0; j <= parts; j++) {
    const cx = Math.round(left + (j * width) / parts)
    const profile = new Float32Array(h)
    for (let k = 5; k < h - 5; k++) {
      let sum = 0
      for (let u = Math.max(0, cx - radius); u <= cx + radius && u < w; u += 2) {
        const i = (k * w + u) * 4 + 1
        const a = data[i - 20 * w],
          b = data[i + 20 * w],
          v = data[i]
        sum += Math.min(
          100,
          Math.max(
            0,
            Math.min(a, b) - v - 6,
            v - Math.max(a, b) - 8,
            Math.abs(data[i - 8 * w] - data[i + 8 * w]) * 0.5 - 9,
          ),
        )
      }
      profile[k] = sum / (radius + 1)
    }
    const peaks: Peak[] = []
    for (let k = 5; k < h - 5; k++) {
      const a = profile[k]
      if (a < 7 || a < profile[k - 1] || a <= profile[k + 1] || a < profile[k - 2] || a < profile[k + 2])
        continue
      let s = 0,
        m = 0
      for (let d = -2; d <= 2; d++) {
        s += profile[k + d]
        m += d * profile[k + d]
      }
      const y = k + m / s,
        weight = Math.min(1, s / 115)
      if (peaks.length && y - peaks.at(-1)!.y < 6) {
        if (peaks.at(-1)!.weight >= weight) continue
        peaks.pop()
      }
      peaks.push({ y, weight })
    }
    for (let i = 0; i < peaks.length; i++) {
      const a = peaks[i]
      if (a.y < top - 10 || a.y > bottom + 10) continue
      for (let k = i + 1; k < Math.min(peaks.length, i + 6); k++) {
        const b = peaks[k],
          gap = Math.round(b.y - a.y)
        if (gap >= votes.length) break
        if (gap >= 10) votes[gap] += (a.weight * b.weight) / Math.sqrt(k - i)
      }
    }
    strips.push({ peaks })
  }
  let score = 0,
    pitch = 0
  for (let i = 10; i < votes.length; i++) {
    let s = 0
    for (let j = -2; j <= 2; j++) s += (votes[i + j] || 0) * (3 - Math.abs(j))
    if (s > score) {
      score = s
      pitch = i
    }
  }
  if (!pitch) return
  return { strips, pitch, top, bottom, height, parts }
}
// Estimate how the top and bottom move between neighbouring strips.
// Reweight matches to suppress spurious peaks from cables and colour blocks.
function offset(a: Strip, b: Strip, top: number, height: number, pitch: number) {
  const radius = Math.min(6, pitch * 0.33)
  let start = 0
  const pairs: number[][] = []
  for (let p of a.peaks) {
    while (start < b.peaks.length && b.peaks[start].y < p.y - radius) start++
    const q = b.peaks[start]
    if (q && Math.abs(q.y - p.y) <= radius)
      pairs.push([(p.y - top) / height, q.y - p.y, p.weight * q.weight])
  }
  let shift = median(pairs.map((p) => p[1])) || 0,
    tilt = 0
  for (let i = 0; i < 3; i++) {
    let s = 0,
      sx = 0,
      sy = 0,
      xx = 0,
      xy = 0
    for (const [x, y, a] of pairs) {
      const r = (shift + x * tilt - y) / (i === 0 ? 1.5 : 0.75)
      const w = a / (1 + r * r)
      s += w
      sx += w * x
      sy += w * y
      xx += w * x * x
      xy += w * x * y
    }
    if (!s) return [0, 0]
    tilt = (xy - (sx * sy) / s) / (xx - (sx * sx) / s + 0.025)
    shift = (sy - tilt * sx) / s
  }
  return [shift, shift + tilt]
}

function estimate(image: ImageData, points: Point[], flip: boolean, pinned = false) {
  const h = image.height
  const a = signals(image, points)
  if (!a) return
  const { strips, pitch, top, bottom, height, parts } = a
  // Measure relative drift between strips. With four confirmed corners,
  // constrain each edge to both endpoints while retaining the local bow.
  const drift = [[0, 0]]
  for (let i = 1; i <= parts; i++) {
    const [u, v] = offset(strips[i - 1], strips[i], top, height, pitch)
    const [p, q] = drift[i - 1]
    drift.push([p + u, q + v])
  }
  const dt = drift[parts][0],
    db = drift[parts][1]
  const ys = pinned
    ? points.map((p) => p[1] * h)
    : [top - (flip ? dt : 0), top + (flip ? 0 : dt), bottom + (flip ? db : 0), bottom - (flip ? 0 : db)]
  const corners = pinned ? points : points.map(([x], i): Point => [x, ys[i] / h])
  const counts: number[] = []
  const intervals: number[] = []
  for (let j = 0; j <= parts; j++) {
    const { peaks } = strips[j]
    const u = j / parts
    const y0 = ys[0] + drift[j][0] + (ys[1] - ys[0] - dt) * u,
      y1 = ys[3] + drift[j][1] + (ys[2] - ys[3] - db) * u
    let hits = 0
    let last: Peak | undefined, first: Peak | undefined
    let steps = 0
    for (let p of peaks) {
      if (p.y < y0 - pitch * 0.5 || p.y > y1 + pitch * 0.5) continue
      if (last) {
        const gap = p.y - last.y
        if (gap < pitch * 0.76) continue
        const n = Math.round(gap / pitch)
        if (Math.abs(gap / pitch - n) > 0.24 && gap / pitch < 1.75) continue
        if (n === 1) hits++
        steps += n
      }
      first ??= p
      last = p
    }
    if (first && last && hits > ((y1 - y0) / pitch) * 0.54) {
      const value = steps + (first.y - y0 + (y1 - last.y)) / pitch
      counts.push(value)
      intervals.push(steps)
    }
  }

  if (counts.length < strips.length * 0.35) return
  const raw = median(counts)
  // With just a few rows, two slight tap errors can round up to an
  // extra row. Prefer the observed intervals if most strips agree.
  const visible = median(intervals)
  const rows =
    raw < 12 &&
    Math.abs(visible - raw) < 0.7 &&
    intervals.filter((n) => n === visible).length > counts.length * 0.65
      ? visible
      : Math.round(raw)
  const agreement = counts.filter((n) => Math.abs(n - raw) < 0.65).length / counts.length
  if (!canFitRows(rows) || agreement < 0.55) return
  const bend =
    Math.max(
      Math.abs(dt) * 0.25,
      Math.abs(db) * 0.25,
      ...drift.map(([u, v], j) => Math.max(Math.abs(u - (dt * j) / parts), Math.abs(v - (db * j) / parts))),
    ) / pitch
  return { corners, rows, strips, pitch, bend, review: agreement < 0.72 || Math.abs(rows - raw) > 0.37 }
}

// Verify the traced mesh against the image, including the tapped diagonal.
// A regular outline alone can be a false positive over text or a border.
function trace(
  image: ImageData,
  measurement: NonNullable<ReturnType<typeof estimate>>,
  flip: boolean,
  pinned = false,
): AutoFit | undefined {
  const { pitch, strips, review } = measurement
  let { rows, corners } = measurement
  const h = image.height
  function traceAt(ps: Point[], count: number) {
    if (!canFitRows(count) || !validGrid(ps)) return
    const curves = fitCurves(image, ps, count)
    if (!curves || !curvesInView(ps, curves)) return
    if (pinned) {
      const error =
        Math.max(
          ...[curves[0], curves[curves.length - 1]].flatMap((col) => [
            Math.abs(col[0]),
            Math.abs(col[count] - 1),
          ]),
        ) * count
      return { curves, delta: 0, error }
    }
    const top = curves[flip ? curves.length - 1 : 0][0] * count
    const bottom = (curves[flip ? 0 : curves.length - 1][count] - 1) * count
    return { curves, delta: Math.round(top - bottom), error: Math.max(Math.abs(top), Math.abs(bottom)) }
  }
  let match = traceAt(corners, rows)
  // A stepped chart may have insufficient evidence at one edge.
  if (!match) {
    if (pinned) return
    const parallel = corners.map(([x, y], i): Point => {
      if (i === (flip ? 0 : 1)) return [x, corners[flip ? 3 : 2][1] - (rows * pitch) / h]
      if (i === (flip ? 2 : 3)) return [x, corners[flip ? 1 : 0][1] + (rows * pitch) / h]
      return [x, y]
    })
    match = traceAt(parallel, rows)
    if (!match) return
    corners = parallel
  }
  // If tracking landed a whole row away from a selected end, try one
  // neighbouring count. Accept it only when both endpoints improve overall.
  if (Math.abs(match.delta) === 1 && match.error > 0.47) {
    const shift = (match.delta * pitch) / h
    const adjusted = corners.map(([x, y], i): Point => [
      x,
      y + (i === (flip ? 0 : 1) ? -shift : i === (flip ? 2 : 3) ? shift : 0),
    ])
    const next = traceAt(adjusted, rows + match.delta)
    if (next && next.error < match.error) {
      rows += match.delta
      corners = adjusted
      match = next
    }
  }
  if (match.error > 0.55) return
  const { curves } = match
  const map = gridMap(corners, undefined, curves)
  let hits = 0
  for (const [j, { peaks }] of strips.entries()) {
    let k = 0
    for (let i = 0; i <= rows; i++) {
      const y = map.at(j / (strips.length - 1), i / rows)[1] * h
      while (k < peaks.length && peaks[k].y < y - pitch * 0.13) k++
      if (k < peaks.length && Math.abs(peaks[k].y - y) <= pitch * 0.13) hits++
    }
  }
  const support = hits / (strips.length * (rows + 1))
  if (support < 0.54) return
  return { rows, corners, curves, review: review || rows <= 6 || match.error > 0.3 || support < 0.68 }
}

export function autoChart(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  points: Point[],
  flip: boolean,
  photo: boolean,
  pinned?: { previousRows?: number; rows?:number },
): AutoFit | undefined {
  const { width: w, height: h } = canvas
  const rect = bounds(points)
  if (w * rect[2] < 30 || h * rect[3] < 16 || w * h > 18000000) return
  const image = canvas.getContext('2d')!.getImageData(0, 0, w, h)
  // A corrected quadrilateral is authoritative. Estimate pitch in its own
  // perspective, without snapping the corners back to a neighbouring grid.
  if (pinned) {
    if (!validGrid(points)) return
    const direct = pinned.rows ?? chartRowEstimate(canvas, rect, points, photo)
    if (!direct && hasColumns(image, points)) {
      const measured = estimate(image, points, flip, true)
      if (measured) {
        const fit = trace(image, measured, flip, true)
        if (fit) return { ...fit, review: true }
      }
    }
    const rows = direct ?? pinned.previousRows
    if (!rows) return
    const curves = fitCurves(image, points, rows)
    return {
      rows,
      corners: points,
      review: true,
      curves: curves && curvesInView(points, curves) ? curves : undefined,
    }
  }
  if (!hasColumns(image, points)) return
  const measured = estimate(image, points, flip)
  // A diagonal that clips the outer rows can look like a smaller, straight
  // grid. Don't replace strong evidence of clipping with that shorter count.
  if (measured && !validGrid(measured.corners)) return
  if (measured && measured.bend > 0.12) {
    const result = trace(image, measured, flip)
    if (result) return result
  }
  const rows = chartRowEstimate(canvas, rect, undefined, photo)
  if (rows) {
    if (measured && measured.bend > 0.5 && Math.abs(measured.rows - rows) > 1) return
    const fit = fitGrid(canvas, points, rows, photo)
    if (fit && validGrid(fit.corners))
      return {
        rows,
        corners: fit.corners,
        edges: fit.edges,
        review: rows <= 6 || fit.matched < rows * 0.9 || (!!measured && measured.rows !== rows),
      }
  }
  if (measured && measured.bend <= 0.12) return trace(image, measured, flip)
}
