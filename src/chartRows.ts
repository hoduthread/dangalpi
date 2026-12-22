import { bounds, cornersOf } from './chartGeometry.ts'
import { projection } from './photoScan.ts'
import type { Box, Point } from './model.ts'
import { printedGrid } from './printedGrid.ts'

// A 3 CSS pixel drag error must be smaller than half a row. Use the
// on-screen height at selection time, never the PDF's backing resolution.
export function tooDense(rows: number, height: number) {
  return height <= rows * 6
}

// Find evenly spaced horizontal rules, not rows of text. A tapered chart may
// have very short or missing rules, especially towards the cast-on edge.
export function chartRowEstimate(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  rect: Box,
  corners?: Point[],
  photo = false,
) {
  const points = corners ?? cornersOf(rect)
  const { width: w, height: h } = canvas
  const m = projection(points, w, h)
  const [x, y, width, height] = bounds(points)
  const left = Math.floor(x * w),
    top = Math.floor(y * h)
  const srcW = Math.min(w - left, Math.ceil(width * w) + 1),
    srcH = Math.min(h - top, Math.ceil(height * h) + 1)
  if (m.width < 30 || m.height < 16 || srcW <= 0 || srcH <= 0) return
  const data = canvas.getContext('2d')?.getImageData(left, top, srcW, srcH).data
  if (!data) return
  const projectedInk = (u: number, v: number) => {
    const z = 1 + m.g * u + m.k * v
    const px = Math.floor((m.ax + m.bx * u + m.dx * v) / z) - left
    const py = Math.floor((m.ay + m.by * u + m.dy * v) / z) - top
    const k = 4 * (py * srcW + px)
    return 255 - ((data[k] + 2 * data[k + 1] + data[k + 2]) >> 2)
  }
  if (photo) {
    const grid = printedGrid(m.width, m.height, (x, y) =>
      projectedInk((x + 0.5) / m.width, (y + 0.5) / m.height),
    )
    if (grid) return grid.rows
  }
  // Sample the original, unmarked page. Rectify tilted grids using the same
  // projection as the row highlight. Limit the work on large photographs.
  const cols = Math.min(m.width, 1000)
  const row = new Uint8Array(cols)
  const vertical = new Uint16Array(cols)
  const longRuns = new Uint16Array(cols)
  const profile = new Float32Array(m.height)
  const long = new Float32Array(m.height)
  for (let i = 0; i < m.height; i++) {
    const v = (i + 0.5) / m.height
    for (let j = 0; j < cols; j++) {
      const u = (j + 0.5) / cols
      const ink = projectedInk(u, v)
      row[j] = ink
      vertical[j] = ink >= 24 ? vertical[j] + 1 : 0
      if (vertical[j] >= 8) longRuns[j]++
    }
    // Short dashes and crossing symbols should contribute very little.
    let sum = 0,
      extended = 0
    const span = Math.min(17, Math.ceil(cols / 4))
    const wide = Math.min(cols, Math.max(span, Math.ceil(cols * 0.16)))
    for (let j = 0; j <= cols - span; j += 3) {
      let darkestRun = row[j]
      for (let k = 1; k < span && darkestRun; k++) darkestRun = Math.min(darkestRun, row[j + k])
      sum += darkestRun
      if (j + wide <= cols && darkestRun) {
        for (let k = span; k < wide && darkestRun; k++) darkestRun = Math.min(darkestRun, row[j + k])
        extended += darkestRun
      }
    }
    profile[i] = (sum * 3) / (cols - span + 1)
    long[i] = (extended * 3) / (cols - wide + 1)
  }
  // Ruled paper and rows of text without a vertical grid are not charts.
  let rules = 0
  for (let x = 1; x < cols; x++)
    if (longRuns[x] >= m.height * 0.08 && longRuns[x - 1] < m.height * 0.08) rules++
  if (rules < 2) return
  const count = spacing(profile)
  const corroboration = spacing(long)
  if (count && corroboration && count !== corroboration) return
  const n = count ?? corroboration
  if (!n) return
  const pitch = m.height / n
  const trim = Math.floor(pitch * 0.09)
  if (trim) {
    const inner = spacing((count ? profile : long).subarray(trim, m.height - trim))
    if (inner && inner !== n) return
  }
  // Check the ends against the original page, including ink outside the
  // selection. A periodic interior alone can fabricate an extra edge.
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const margin = Math.ceil(pitch * 1.7) + 2
  const l = Math.max(0, left - margin),
    t = Math.max(0, top - margin)
  const sw = Math.min(w - l, left + srcW + margin - l),
    sh = Math.min(h - t, top + srcH + margin - t)
  const pixels = ctx.getImageData(l, t, sw, sh).data
  function sample(u: number, v: number) {
    const z = 1 + m.g * u + m.k * v
    const px = Math.floor((m.ax + m.bx * u + m.dx * v) / z) - l,
      py = Math.floor((m.ay + m.by * u + m.dy * v) / z) - t
    if (px < 0 || py < 0 || px >= sw || py >= sh) return -1
    const k = 4 * (py * sw + px)
    return (pixels[k] + pixels[k + 1] * 2 + pixels[k + 2]) * 0.25
  }
  function evidence(edge: number) {
    const samples = Math.min(144, cols)
    const gap = Math.max(1.5, pitch * 0.18) / m.height
    const radius = Math.max(1, Math.round(pitch * 0.4))
    let best = 0,
      delta = 0
    for (let q = -radius; q <= radius; q++) {
      const v = edge + q / m.height
      let hits = 0,
        valid = 0
      for (let j = 0; j < samples; j++) {
        const u = (j + 0.5) / samples
        const value = sample(u, v),
          a = sample(u, v - gap),
          b = sample(u, v + gap)
        if (value < 0 || a < 0 || b < 0) continue
        valid++
        if (Math.min(a, b) - value > 8) hits++
      }
      if (q === 0 && !valid && (edge === 0 || edge === 1)) return { strength: 1, delta: 0 }
      const weight = (hits / samples) * (1 - (0.15 * Math.abs(q)) / radius)
      if (weight > best) {
        best = weight
        delta = q / pitch
      }
    }
    return { strength: best, delta }
  }
  const first = evidence(0),
    last = evidence(1)
  if (Math.min(first.strength, last.strength) < 0.025) return
  if (Math.abs(first.delta + last.delta) > 0.36 && pitch >= 9) return
  // An equally strong rule beyond one end makes the intended range ambiguous.
  const before = evidence(-1 / n),
    after = evidence(1 + 1 / n)
  if (
    (before.strength > 0.2 || after.strength > 0.2) &&
    (Math.abs(first.delta + last.delta) > 0.1 || Math.abs(first.delta) > 0.13)
  )
    return
  if (before.strength > 0.42 && after.strength < 0.05 && first.strength > 0.45 && pitch < 24) return
  return n
}

function spacing(profile: Float32Array) {
  const h = profile.length
  const peaks: Point[] = []
  let mass = 0
  for (let i = 1; i < h - 1; i++) {
    if (profile[i] <= profile[i - 1]) continue
    // A raster grid scaled up in a PDF may repeat its darkest scanline
    // several times. Measure contrast outside the entire flat peak.
    const start = i
    while (i + 1 < h && profile[i + 1] === profile[start]) i++
    if (i === h - 1 || profile[i] < profile[i + 1]) continue
    const strength =
      profile[i] -
      Math.max(
        Math.min(profile[start - 1], profile[start - 2] ?? 255),
        Math.min(profile[i + 1], profile[i + 2] ?? 255),
      )
    if (strength < 3) continue
    const weight = Math.min(80, strength)
    peaks.push([(start + i + 1) / 2, weight])
    mass += weight
  }
  // Fit the chosen bounds to within roughly a quarter of a cell at either
  // edge. Score both the number of supported rules and their share of ink.
  const offsets = [-0.24, -0.12, 0, 0.12, 0.24]
  const limit = Math.min(500, h / 3.5, peaks.length * 1.4 + 1)
  let best = 0,
    second = 0,
    rows = 0
  for (let n = 4; n <= limit; n++) {
    let score = 0
    for (const start of offsets)
      for (const end of offsets) {
        const pitch = h / (n + start + end)
        const tolerance = Math.max(0.72, pitch * 0.14)
        let sum = 0,
          hits = 0,
          last = 0
        for (const [i, v] of peaks) {
          const k = Math.round(i / pitch - start)
          if (k <= 0 || k >= n) continue
          const off = Math.abs(i - (k + start) * pitch)
          if (off > tolerance) continue
          if (k !== last) hits++
          last = k
          sum += v * (1 - 0.35 * (off / tolerance) ** 2)
        }
        const coverage = hits / (n - 1)
        if (coverage >= 0.76)
          score = Math.max(score, ((coverage * sum) / mass) * (1 - 0.3 * (Math.abs(start) + Math.abs(end))))
      }
    if (score > best) {
      second = best
      best = score
      rows = n
    } else second = Math.max(second, score)
  }
  if (best >= 0.54 && best - second > 0.09) return rows
}
