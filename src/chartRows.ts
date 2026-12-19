import { bounds, cornersOf } from './chartGeometry.ts'
import { projection } from './photoScan.ts'
import type { Box, Point } from './model.ts'

// Find evenly spaced horizontal rules, not rows of text. A tapered chart may
// have very short or missing rules, especially towards the cast-on edge.
export function chartRowEstimate(canvas: HTMLCanvasElement, rect: Box, corners?: Point[]) {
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
  // Sample the original, unmarked page. Rectify tilted grids using the same
  // projection as the row highlight. Limit the work on large photographs.
  const cols = Math.min(m.width, 1000)
  const row = new Uint8Array(cols)
  const vertical = new Uint16Array(cols)
  const longRuns = new Uint16Array(cols)
  const profile = new Float32Array(m.height)
  for (let i = 0; i < m.height; i++) {
    const v = (i + 0.5) / m.height
    for (let j = 0; j < cols; j++) {
      const u = (j + 0.5) / cols
      const z = 1 + m.g * u + m.k * v
      const px = Math.floor((m.ax + m.bx * u + m.dx * v) / z) - left
      const py = Math.floor((m.ay + m.by * u + m.dy * v) / z) - top
      const k = 4 * (py * srcW + px)
      const ink = 255 - ((data[k] + 2 * data[k + 1] + data[k + 2]) >> 2)
      row[j] = ink
      vertical[j] = ink >= 24 ? vertical[j] + 1 : 0
      if (vertical[j] >= 8) longRuns[j]++
    }
    // Short dashes and crossing symbols should contribute very little.
    let sum = 0
    const span = Math.min(17, Math.ceil(cols / 4))
    for (let j = 0; j <= cols - span; j += 3) {
      let darkestRun = row[j]
      for (let k = 1; k < span && darkestRun; k++) darkestRun = Math.min(darkestRun, row[j + k])
      sum += darkestRun
    }
    profile[i] = (sum * 3) / (cols - span + 1)
  }
  // Ruled paper and rows of text without a vertical grid are not charts.
  let rules = 0
  for (let x = 1; x < cols; x++)
    if (longRuns[x] >= m.height * 0.08 && longRuns[x - 1] < m.height * 0.08) rules++
  if (rules < 2) return
  return spacing(profile)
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
