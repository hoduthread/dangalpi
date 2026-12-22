import { bounds, chartView, gridMap, inView, validGrid } from './chartGeometry.ts'
import type { Point } from './model.ts'
import { printedGrid } from './printedGrid.ts'
import { canFitRows } from './rowEdges.ts'

type Peak = { p: number; strength: number }
export type GridFit = { corners: Point[]; edges: number[]; matched: number }

// A rule is darker than both neighbours in many sections of a row. Score
// the local contrast, not the total ink, so coloured blocks don't become rules.
function peaks(
  ink: Uint8Array,
  w: number,
  h: number,
  vertical: boolean,
  margin: number,
  radius: number,
  colour = false,
) {
  const length = vertical ? w : h,
    span = vertical ? h : w,
    step = vertical ? 1 : w,
    stride = vertical ? w : 1
  const scores = new Float32Array(length)
  const skip = Math.max(1, Math.floor(span / 700))
  for (let i = 1; i < length - 1; i++) {
    const r = Math.min(radius, i, length - 1 - i) * step
    let score = 0
    for (let j = margin; j < span - margin; j += skip) {
      const k = i * step + j * stride
      if (colour) {
        // White separators and adjacent coloured squares may have no dark stroke.
        const jump = Math.abs(ink[k - step] - ink[k + step])
        const light = Math.min(ink[k - r], ink[k + r]) - ink[k]
        score += Math.min(120, Math.max(jump, light))
        continue
      }
      const d = ink[k] - Math.max(Math.min(ink[k - step], ink[k - r]), Math.min(ink[k + step], ink[k + r]))
      if (d > 3) score += Math.min(d, 120)
    }
    scores[i] = (score * skip) / (span - 2 * margin)
  }
  const found: Peak[] = []
  let max = 0
  for (let i = 1; i < length - 1; i++) {
    const v = scores[i]
    if (v < 2 || v <= scores[i - 1] || v < scores[i + 1]) continue
    const l = scores[i - 1],
      r = scores[i + 1]
    let p = i + 0.5 + (r - l) / (v + l + r)
    while (i + 1 < length - 1 && scores[i + 1] === v) i++
    if (r === v) p = (p + i + 0.5) / 2
    max = Math.max(max, v)
    found.push({ p, strength: v })
  }
  return found.filter((a) => a.strength >= max * (colour ? 0.035 : 0.08))
}

function nearest(list: Peak[], target: number, tolerance: number) {
  let best: Peak | undefined,
    score = 0
  for (const f of list) {
    const d = Math.abs(f.p - target)
    if (!tolerance || d > tolerance) continue
    const s = Math.sqrt(f.strength) * (1 - 0.7 * (d / tolerance) ** 2)
    if (s > score) {
      score = s
      best = f
    }
  }
  return best
}

// Start at the selected edge and follow neighbouring lines. A small change
// in pitch is fine; do not jump over an entire row to make the count fit.
function trace(list: Peak[], top: number, bottom: number, n: number) {
  const step = (bottom - top) / n
  if (step < 3.5 || list.length < n * 0.74) return
  let best: { lines: number[]; score: number; hits: number } | undefined
  const starts = list.filter((f) => Math.abs(f.p - top) <= step * (n >= 6 ? 1.8 : 0.92)).map((f) => f.p)
  if (!starts.length) starts.push(top)
  for (const start of starts) {
    const lines = [start]
    let hits = 0,
      score = 0,
      last = 0
    for (let i = 1; i <= n; i++) {
      const target = lines[last] + (i - last) * step
      const f = nearest(
        list,
        target,
        Math.min(0.44 * step, Math.max(1.3, step * 0.24) * (1 + 0.12 * (i - last - 1))),
      )
      if (!f) continue
      const pitch = (f.p - lines[last]) / (i - last)
      if (pitch < step * 0.62 || pitch > step * 1.38) continue
      for (let j = last + 1; j <= i; j++) lines[j] = lines[last] + (j - last) * pitch
      last = i
      hits++
      score += Math.sqrt(f.strength)
    }
    if (hits < Math.ceil(n * 0.76) || n - last > Math.max(1, Math.ceil(n * 0.04))) continue
    if (
      last < n &&
      (Math.abs(lines[last] - top - step * last) > 0.22 * step || Math.abs(start - top) > 0.22 * step)
    )
      continue
    for (let j = last + 1; j <= n; j++) lines[j] = lines[last] + step * (j - last)
    const endDiff = Math.abs(lines[n] - bottom) / step
    // A tiny drag error can exceed a whole row. Accept a wider correction
    // only for dense grids with both rules found and the cast-on edge locked.
    const startDiff = Math.abs(start - top) / step
    const extra =
      startDiff > 0.92 || endDiff > 0.95 || Math.abs(lines[n] - start - (bottom - top)) > step * 0.97
    if (
      extra &&
      (n < 6 || endDiff > 0.15 || last !== n || hits < n * 0.95 || !list.some((f) => f.p === start))
    )
      continue
    if (endDiff > 0.45) continue
    const error = Math.abs(start - top) / step + endDiff
    score = score * (1 - 0.22 * error) + (last === n ? 2 : 0)
    if (extra) score *= 0.75
    if (!best || score > best.score) best = { lines, score, hits }
  }
  return best
}

export function fitGrid(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  points: Point[],
  rows: number,
  photo = false,
) {
  if (!canFitRows(rows)) return
  const [x, y, w, h] = bounds(points)
  const width = Math.round(w * canvas.width),
    height = Math.round(h * canvas.height)
  if (width < 24 || height < rows * 3.5) return
  const padX = Math.ceil(width * 0.1),
    padY = Math.ceil(height * 0.1)
  const W = width + 2 * padX,
    H = height + 2 * padY
  // For an upright selection, sample at pixel centres. Floating-point
  // roundoff on a pixel boundary can skip an entire one-pixel rule.
  const upright = points.every(([a, b]) => (a === x || a === x + w) && (b === y || b === y + h))
  const map = gridMap(
    upright
      ? points.map(([a, b]): Point => [
          (Math.round(x * canvas.width) + (a === x ? 0 : width)) / canvas.width,
          (Math.round(y * canvas.height) + (b === y ? 0 : height)) / canvas.height,
        ])
      : points,
  )
  const left = Math.max(0, Math.floor((x - w * 0.24) * canvas.width)),
    top = Math.max(0, Math.floor((y - h * 0.24) * canvas.height))
  const right = Math.min(canvas.width, Math.ceil((x + w * 1.24) * canvas.width)),
    bottom = Math.min(canvas.height, Math.ceil((y + h * 1.24) * canvas.height))
  const src = canvas.getContext('2d')?.getImageData(left, top, right - left, bottom - top)
  if (!src) return
  const pixels = new Uint8Array(W * H)
  for (let i = 0; i < H; i++) {
    const v = (i + 0.5 - padY) / height
    for (let j = 0; j < W; j++) {
      const [u1, v1] = map.at((j + 0.5 - padX) / width, v)
      const px = Math.floor(u1 * canvas.width) - left,
        py = Math.floor(v1 * canvas.height) - top
      if (px < 0 || py < 0 || px >= src.width || py >= src.height) continue
      const k = (py * src.width + px) * 4
      pixels[i * W + j] = 255 - ((src.data[k] + src.data[k + 1] * 2 + src.data[k + 2]) >> 2)
    }
  }
  if (photo && height / rows >= 14) {
    const grid = printedGrid(width, height, (x, y) => pixels[(y + padY) * W + x + padX])
    if (grid && grid.rows === rows) {
      const corners = [
        map.at(0, grid.top(0) / height),
        map.at(1, grid.top(1) / height),
        map.at(1, grid.bottom(1) / height),
        map.at(0, grid.bottom(0) / height),
      ]
      if (
        corners.every((p) => p.every((v) => v >= 0 && v <= 1)) &&
        validGrid(inView(chartView(bounds(points)), corners))
      )
        return { corners, edges: Array.from({ length: rows + 1 }, (_, i) => i / rows), matched: rows }
    }
  }
  const radiusPx = Math.max(3, Math.round((height / rows) * 0.17))
  const horizontal = peaks(pixels, W, H, false, padX, radiusPx)
  const vertical = peaks(pixels, W, H, true, padY, radiusPx)
  if (vertical.length < 3) return
  let result = trace(horizontal, padY, padY + height, rows)
  if (!result) {
    const transitions = peaks(pixels, W, H, false, padX, radiusPx, true)
    const channels = trace(transitions, padY, padY + height, rows)
    if (
      !channels ||
      Math.abs(channels.lines[0] - padY) > (0.35 * height) / rows ||
      Math.abs(channels.lines[rows] - padY - height) > (0.35 * height) / rows
    )
      return
    // Colour transitions are valid only if they agree on one uniform period.
    if (
      channels.lines.some(
        (v, i) =>
          Math.abs(v - channels.lines[0] - ((channels.lines[rows] - channels.lines[0]) * i) / rows) >
          (0.16 * height) / rows,
      )
    )
      return
    result = channels
  }
  const { lines, hits } = result
  // A dash or heading close to an endpoint can displace the first rule by
  // half a row. Trust a consensus of long interior spans on regular grids.
  if (rows >= 8) {
    const half = Math.floor(rows / 2)
    const median = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)]
    const step = median(lines.slice(half).map((v, i) => (v - lines[i]) / half))
    const origin = median(lines.map((v, i) => v - step * i))
    const errors = lines.map((v, i) => Math.abs(v - origin - i * step) / step)
    if (errors.filter((e) => e < 0.12).length >= (rows + 1) * 0.78) {
      if (Math.abs(origin + rows * step - padY - height) > step * 0.48) return
      for (let i = 0; i <= rows; i++) {
        if (errors[i] <= 0.23) continue
        if (i > 2 && i < rows - 2) return
        const target = origin + i * step
        lines[i] = nearest(horizontal, target, step * 0.14)?.p ?? target
      }
    }
  }
  const pitch = (lines[rows] - lines[0]) / rows
  // A partial match with sudden jumps often follows the symbols instead of
  // the grid. Keep the original handles rather than offering an unsafe fit.
  if (hits < rows * 0.88 && lines.some((v, i) => Math.abs(v - lines[0] - i * pitch) > pitch * 0.12)) return
  if (
    hits < rows * 0.94 &&
    lines.some((value, i) => i && Math.abs(value - lines[i - 1] - pitch) > pitch * 0.18)
  )
    return
  const distances = vertical
    .slice(1)
    .map((f, i) => f.p - vertical[i].p)
    .filter((v) => v >= pitch * 0.4 && v <= pitch * 2.6)
    .sort((a, b) => a - b)
  if (distances.length < 2 && (hits < rows * 0.95 || vertical.length < 4)) return
  // Do not adjust the horizontal limits when symbol strokes hide the column pitch.
  const radius = distances.length < 2 ? 0 : distances[Math.floor(distances.length / 2)] * 0.46
  const x0 = ((nearest(vertical, padX, radius)?.p ?? padX) - padX) / width
  const x1 = ((nearest(vertical, padX + width, radius)?.p ?? padX + width) - padX) / width
  const corners = map.area((lines[0] - padY) / height, (lines[rows] - padY) / height, x0, x1)
  if (
    corners.some((p) => p.some((c) => !Number.isFinite(c) || c < 0 || c > 1)) ||
    !validGrid(inView(chartView(bounds(points)), corners))
  )
    return
  const edges = lines.map((y) => (y - lines[0]) / (lines[rows] - lines[0]))
  return { corners, edges, matched: hits }
}
