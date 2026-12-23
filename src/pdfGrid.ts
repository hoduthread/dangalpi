import { bounds, cornersOf, validGrid } from './chartGeometry.ts'
import type { Point } from './model.ts'
import type { AutoFit } from './autoChart.ts'

// A blank strip across the selection can separate two aligned tables.
// Leave such crops to the component search so both remain selectable.
function hasGap(line: Float32Array, first: number, last: number, pitch: number) {
  let gap = 0
  for (let i = Math.ceil(first); i < last; i++) {
    gap = line[i] < 1 ? gap + 1 : 0
    if (gap > pitch * 1.75) return true
  }
  return false
}

// Score straight rules by contrast across the stroke. Cap the sample count
// on large PDF crops and keep narrow strokes in the original resolution.
function ruleProfile(image: ImageData, vertical: boolean, lo: number, hi: number, colour = false) {
  const { width, height, data } = image
  const length = vertical ? width : height
  const stride = vertical ? 4 : 4 * width
  const across = vertical ? 4 * width : 4
  const skip = Math.max(1, Math.floor((hi - lo) / 640))
  const line = new Float32Array(length)
  for (let i = 1; i < length - 1; i++) {
    const radius = Math.min(24, i, length - 1 - i) * stride
    const near = Math.min(3 * stride, radius)
    const mid = Math.min(8 * stride, radius)
    let sum = 0
    for (let j = Math.ceil(lo); j < hi; j += skip) {
      const k = i * stride + j * across + 1
      if (colour) {
        const d = Math.max(
          Math.abs(data[k - stride] - data[k + stride]),
          Math.abs(data[k - stride - 1] - data[k + stride - 1]),
          Math.abs(data[k - stride + 1] - data[k + stride + 1]),
        )
        if (d > 5) sum += Math.min(100, d * 2)
        continue
      }
      const shade = data[k]
      const left = Math.max(data[k - mid], data[k - near], data[k - stride])
      const right = Math.max(data[k + mid], data[k + near], data[k + stride])
      const contrast =
        Math.min(
          Math.max(data[k - radius] * 0.8 + left * 0.2, left),
          Math.max(data[k + radius] * 0.8 + right * 0.2, right),
        ) - shade
      if (contrast > 6) sum += Math.min(100, contrast)
    }
    line[i] = (sum * skip) / (hi - lo)
  }
  return line
}
type Rule = { p: number; weight: number }
function peaks(line: Float32Array, lo: number, hi: number): Rule[] {
  const peaks: Rule[] = []
  let high = 0
  for (let i = Math.max(1, Math.floor(lo)); i <= Math.min(line.length - 2, hi); i++)
    high = Math.max(high, line[i])
  const cut = Math.max(3, high * 0.065)
  for (let i = 1; i < line.length - 1; i++) {
    if (line[i] < cut || line[i] <= line[i - 1] || line[i] < line[i + 1]) continue
    const weight = line[i]
    let a = i,
      b = i
    while (a > 0 && i - a < 24 && line[a - 1] >= weight * 0.55) a--
    while (b + 1 < line.length && b - i < 24 && line[b + 1] >= weight * 0.55) b++
    let p = (a + b + 1) / 2
    if (a === b) p += (line[i + 1] - line[i - 1]) / (line[i + 1] + line[i - 1] + weight)
    if (!peaks.length || p - peaks.at(-1)!.p > 2.4) peaks.push({ p, weight })
    else if (weight > peaks.at(-1)!.weight) peaks[peaks.length - 1] = { p, weight }
    i = b
  }
  return peaks
}
function fitAxis(line: Float32Array, lo: number, hi: number, trim = false) {
  const span = hi - lo
  const rules = peaks(line, lo, hi).filter(
    ({ p }) => p >= lo - Math.max(3, span * 0.01) && p <= hi + Math.max(3, span * 0.01),
  )
  if (rules.length < 4) return
  const high = Math.max(...rules.map((r) => r.weight))
  if (high < 12) return
  const strong = rules.filter((r) => r.weight >= high * 0.24)
  if (strong.length < 4) return
  const tau = Math.PI * 2
  let best = 0,
    pitch = 0,
    origin = 0
  // A regularly printed rule repeats at the same phase across the crop.
  // Weigh continuous strokes more than the short dashes between them.
  const limit = Math.min(510, span / 4, strong.length * 1.8)
  for (let count = Math.max(3.5, Math.floor(strong.length * 0.33)); count <= limit; count += 0.125) {
    const frequency = (tau * count) / span
    let x = 0,
      y = 0
    for (const rule of strong) {
      const phase = (rule.p - lo) * frequency
      const w = rule.weight ** 2
      x += Math.cos(phase) * w
      y += Math.sin(phase) * w
    }
    const score = (x * x + y * y) / count ** 0.2
    if (score > best) {
      best = score
      pitch = span / count
      origin = lo + Math.atan2(y, x) / frequency
    }
  }
  if (!pitch) return
  // Short stitch symbols lined up between rules can mimic a second grid.
  const typical = strong.map((r) => r.weight).sort((a, b) => b - a)[Math.floor(strong.length * 0.2)]
  const bands = [0, 0]
  for (const { p, weight } of strong) {
    const i = Math.round((p - origin) / pitch)
    if (Math.abs(p - origin - i * pitch) < pitch * 0.16)
      bands[Math.abs(i % 2)] += Math.min(weight, 1.2 * typical) ** 4
  }
  if (Math.min(...bands) < 0.27 * Math.max(...bands) && span / pitch > 9) {
    if (bands[1] > bands[0]) origin += pitch
    pitch *= 2
  }
  // Refine the spacing and origin with a least-squares line through the peaks.
  for (let k = 0; k < 2; k++) {
    let n = 0,
      x = 0,
      y = 0,
      xx = 0,
      xy = 0
    for (const { p, weight } of strong) {
      const i = Math.round((p - origin) / pitch)
      if (Math.abs(p - origin - i * pitch) > Math.max(1.2, pitch * 0.13)) continue
      n += weight
      x += i * weight
      y += p * weight
      xx += i * i * weight
      xy += i * p * weight
    }
    if (n * xx <= x * x) return
    pitch = (n * xy - x * y) / (n * xx - x * x)
    origin = (y - pitch * x) / n
  }
  if (!(pitch >= 3.5)) return
  const start = Math.round((lo - origin) / pitch),
    end = Math.round((hi - origin) / pitch)
  if (end - start < 4 || end - start > 510) return
  const hits = new Float32Array(end - start + 1)
  let energy = 0,
    aligned = 0
  for (const { p, weight } of rules) {
    energy += weight ** 2
    const i = Math.round((p - origin) / pitch)
    if (i >= start && i <= end && Math.abs(p - origin - i * pitch) <= Math.max(1.1, 0.11 * pitch)) {
      aligned += weight ** 2
      hits[i - start] = Math.max(hits[i - start], weight)
    }
  }
  if (aligned < energy * 0.54) return
  let a = 0,
    b = end - start
  if (
    trim ||
    Math.abs(origin + start * pitch - lo) > 0.39 * pitch ||
    Math.abs(origin + end * pitch - hi) > 0.39 * pitch
  ) {
    // Ignore isolated marks in a margin, but keep the gradually fading
    // rules at the narrow tip of a stepped chart.
    function weak(i: number, d: number) {
      const local = Math.max(hits[i + d], hits[i + 2 * d])
      const p = Math.floor(origin + (i + start) * pitch)
      const centre = Math.max(line[p - 1] || 0, line[p] || 0, line[p + 1] || 0)
      return Math.min(hits[i], centre) < local * 0.42 || hits[i] < high * 0.07
    }
    while (a + 3 < b && (origin + (a + start) * pitch < lo - 0.35 * pitch || weak(a, 1))) a++
    while (b - 3 > a && (origin + (b + start) * pitch > hi + 0.35 * pitch || weak(b, -1))) b--
  }
  const steps = b - a
  // Dense fine rules can alias into a much coarser motif. Retry on colour edges.
  if (steps < 4 || steps > 500 || (rules.length > 4 * (steps + 1) && span / rules.length < 16)) return
  // Do not snap to an inner block when the ends taper to a few stitches.
  if (Math.max(a, end - start - b) > 3) return
  const matches = hits.slice(a, b + 1).filter((v) => v > 0).length
  const mean = hits.slice(a, b + 1).reduce((acc, v) => acc + v, 0) / (steps + 1)
  if (Math.abs(span / pitch - steps) > Math.max(6, steps * 0.5) || matches < (steps + 1) * 0.7 || mean < 15)
    return
  return {
    n: steps,
    first: origin + (start + a) * pitch,
    last: origin + (start + b) * pitch,
    mean,
    matches,
    pitch,
  }
}
export function straightPdfGrid(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  points: Point[],
): AutoFit | undefined {
  const { width: w, height: h } = canvas
  const [x, y, width, height] = bounds(points)
  const l = x * w,
    t = y * h,
    r = (x + width) * w,
    b = (y + height) * h
  if (r - l < 30 || b - t < 16 || w * h > 18000000) return
  const image = canvas.getContext('2d')!.getImageData(0, 0, w, h)
  let tentative: AutoFit | undefined
  for (const colour of [false, true]) {
    const horizontal = ruleProfile(image, false, l, r, colour)
    const rows = fitAxis(horizontal, t, b)
    if (!rows) continue
    const columnProfile = ruleProfile(image, true, t, b, colour)
    const loose = Math.max(Math.abs(t - rows.first), Math.abs(b - rows.last)) > 0.39 * rows.pitch
    const columns = fitAxis(columnProfile, l, r, loose)
    // A slightly clipped edge may be the third and final rule in a two-column key.
    const tolerance = Math.max(3, rows.pitch * 0.35)
    const verticals = peaks(columnProfile, l, r).filter(
      ({ p, weight }) => p >= l - tolerance && p <= r + tolerance && weight > 9,
    )
    if (verticals.length < 3 || verticals.at(-1)!.p - verticals[0].p < (r - l) * 0.38) continue
    if (!columns && rows.mean < 24) continue
    const { first, last, n, pitch } = rows
    if (first < 0 || last > h) continue
    if (
      hasGap(horizontal, first, last, pitch) ||
      (columns && hasGap(columnProfile, columns.first, columns.last, columns.pitch))
    )
      continue
    // A stepped edge can leave a large part of the first row empty.
    // Do not replace a precise selection with the inner rectangular block.
    const snap =
      columns &&
      Math.max(columns.first - l, r - columns.last) <= (loose ? pitch * 3 : columns.pitch * 0.42) &&
      Math.max(l - columns.first, columns.last - r) <= columns.pitch * 0.16
    const left = snap ? columns.first : l,
      right = snap ? columns.last : r
    const corners = cornersOf([
      Math.max(0, left / w),
      first / h,
      Math.min(1, right / w) - Math.max(0, left / w),
      (last - first) / h,
    ])
    if (!validGrid(corners)) continue
    const review = rows.matches < n || loose || !snap
    // Alternating dark and light rules can hide every second row.
    // Prefer a two-axis colour fit if the dark strokes alone are ambiguous.
    if (!colour && loose && !columns) {
      tentative = { corners, rows: n, review }
      continue
    }
    if (tentative && (!columns || n < tentative.rows * 1.5)) return tentative
    return { corners, rows: n, review }
  }
  return tentative
}
