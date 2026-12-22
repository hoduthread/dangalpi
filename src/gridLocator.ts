import { colorFrame, steppedFrame } from './colorFrame.ts'
import type { Point } from './model.ts'
import { countRows, denseRows, traceRows } from './gridTrace.ts'

export type DetectedGrid = {
  corners: Point[]
  rows?: number
  traces?: Point[][]
  edges?: number[]
  lightBottom?: boolean
  stepped?: boolean
}
type BlobGrid = {
  c: number
  box: number[]
  rect: number[]
  inner: number[]
  q: number[]
}
export function findGrids(
  { data, width: w, height: h }: ImageData,
  [x0, y0, x1, y1]: number[],
): DetectedGrid[] {
  const L = Math.max(12, Math.round(x0)),
    R = Math.min(w - 12, Math.round(x1)),
    T = Math.max(12, Math.round(y0)),
    B = Math.min(h - 12, Math.round(y1))
  const g = new Uint8Array(w * h),
    mask = new Uint8Array(g.length)
  for (let i = 0; i < g.length; i++) g[i] = data[4 * i + 1]
  // A marker has to persist across the same line, not just be a dark pixel.
  const s = 5,
    W = Math.ceil(w / s),
    H = Math.ceil(h / s),
    tiles = new Uint8Array(W * H)
  for (const vertical of [0, 1]) {
    const a = vertical ? w : 1,
      b = vertical ? 1 : w
    const directions = [0, 1, -1, 2, -2, 3, -3].map((d) =>
      Array.from({ length: 11 }, (_, k) => (k - 5) * 2 * a + Math.round(((k - 5) * d) / 5) * b),
    )
    for (let y = T; y < B; y++)
      for (let x = L, i = y * w + x; x < R; x++, i++) {
        if (
          Math.max(
            Math.abs(g[i - b] - g[i + b]),
            Math.abs(g[i] - g[i + 2 * b]),
            Math.abs(g[i] - g[i - 2 * b]),
          ) < 17
        )
          continue
        for (const offsets of directions) {
          let miss = 0,
            k = 0
          for (; k < offsets.length; k++) {
            const p = i + offsets[k]
            if (
              Math.max(
                Math.abs(g[p - b] - g[p + b]),
                Math.abs(g[p] - g[p + 2 * b]),
                Math.abs(g[p] - g[p - 2 * b]),
              ) < 14 &&
              ++miss > 1
            )
              break
          }
          if (k === offsets.length) {
            mask[i] |= vertical + 1
            tiles[Math.floor(y / s) * W + Math.floor(x / s)] |= vertical + 1
            break
          }
        }
      }
  }
  const raw = tiles.slice()
  function clusters(loose: boolean) {
    tiles.set(raw)
    for (let i = 0; i < tiles.length; i++) {
      if (!raw[i]) continue
      let hcount = 0,
        vcount = 0,
        both = 0
      for (let j = -5; j <= 5; j++)
        for (let k = -5; k <= 5; k++) {
          if ((i % W) + k < 0 || (i % W) + k >= W) continue
          const v = raw[i + j * W + k]
          if (v & 1) hcount++
          if (v & 2) vcount++
          if (v === 3) both++
        }
      if (!loose && (hcount < 9 || vcount < 9 || both < 2)) tiles[i] = 0
    }
    const gap = loose ? 2 : 1
    const areas: BlobGrid[] = [],
      seen = new Uint8Array(W * H)
    for (let start = 0; start < tiles.length; start++) {
      if (!tiles[start] || seen[start]) continue
      let count = 0,
        hh = 0,
        vv = 0
      const q = [start]
      seen[start] = 1
      for (let j = 0; j < q.length; j++) {
        const p = q[j]
        if (tiles[p] === 3) count++
        if (tiles[p] & 1) hh++
        if (tiles[p] & 2) vv++
        for (let dy = -gap; dy <= gap; dy++)
          for (let dx = -gap; dx <= gap; dx++) {
            const u = p + dx + dy * W
            if (Math.abs((u % W) - (p % W)) > gap) continue
            if (!seen[u] && tiles[u]) {
              seen[u] = 1
              q.push(u)
            }
          }
      }
      if (count < 6 || Math.min(hh, vv) < 14) continue
      let l = w,
        t = h,
        r = 0,
        b = 0
      for (const p of q) {
        const x = (p % W) * s,
          y = Math.floor(p / W) * s
        l = Math.min(l, x)
        t = Math.min(t, y)
        r = Math.max(r, x + s)
        b = Math.max(b, y + s)
      }
      if (r - l < 45 || b - t < 45) continue
      const inner = q.filter((p) => tiles[p] === 3)
      const us = inner.map((p) => p % W).sort((a, b) => a - b),
        vs = inner.map((p) => Math.floor(p / W)).sort((a, b) => a - b)
      const n = Math.floor(count * 0.001)
      const rect = [us[n], vs[n], us[us.length - n - 1] + 1, vs[vs.length - n - 1] + 1].map((v, i) =>
        Math.max(i % 2 ? T : L, Math.min(i % 2 ? B : R, (v + (i < 2 ? -1 : 1)) * s)),
      )
      areas.push({ c: count, box: [l, t, r, b], inner, q, rect })
    }
    areas.sort((a, b) => b.c - a.c)
    return areas
  }
  let areas = clusters(false)
  if (areas.length) {
    const a = areas[0]
    const [l, t, r, b] = a.box
    if ((a.c * s * s) / ((r - l) * (b - t)) < 0.075 && areas[1]?.c > a.c * 0.08) {
      const loose = clusters(true)
      if (loose.length) areas = loose
    }
  }
  const candidates = areas
    .filter((a) => {
      const [l, t, r, b] = a.rect
      const area = (r - l) * (b - t)
      const fill = (a.c * s * s) / area
      const longStrip =
        Math.max(r - l, b - t) > 0.34 * Math.min(R - L, B - T) &&
        Math.max(r - l, b - t) > 3 * Math.min(r - l, b - t) &&
        fill > 0.085
      return (
        fill > 0.023 &&
        ((a.c >= Math.max(80, areas[0].c * 0.06) && area >= (R - L) * (B - T) * 0.025) ||
          (longStrip && a.c >= 85 && area > (R - L) * (B - T) * 0.012))
      )
    })
    .slice(0, 4)

  // Small grids and narrow striped panels have few junctions. Keep a
  // satellite only when separated from the main ink in the same rows
  // and its own rows can be counted. A bounding box alone overlaps the
  // empty side of a stepped chart and can also contain detached fill blocks.
  const main = candidates[0]
  if (main?.c >= 800) {
    const west = new Int32Array(H).fill(w),
      east = new Int32Array(H).fill(-1)
    for (const p of main.q) {
      const x = (p % W) * s,
        y = Math.floor(p / W)
      west[y] = Math.min(west[y], x)
      east[y] = Math.max(east[y], x + s)
    }
    // Disconnected pieces of a motif may be large enough to pass the
    // original filter. Suppress pieces enclosed on both sides by the main
    // component, but preserve a distinct table in a missing corner.
    const [left, top, right, bottom] = main.rect
    for (let i = candidates.length - 1; i > 0; i--) {
      const [l, t, r, b] = candidates[i].rect
      if (l <= left || r >= right || t < top - s || b > bottom + 3 * s) continue
      let enclosed = 0
      for (let y = Math.floor(t / s); y < b / s; y++) if (west[y] < l && east[y] > r) enclosed++
      if (enclosed * s > (b - t) * 0.25) candidates.splice(i, 1)
    }
    for (const other of areas) {
      if (candidates.length >= 4 || other.c < 85) break
      if (candidates.includes(other)) continue
      const [l, t, r, b] = other.rect
      const fill = (other.c * s * s) / ((r - l) * (b - t))
      if (Math.min(r - l, b - t) < 65 || fill < 0.04) continue
      let overlap = 0
      for (let y = Math.floor(t / s); y < b / s; y++) if (west[y] < r + 6 && east[y] > l - 6) overlap++
      if (overlap * s < (b - t) * 0.1) candidates.push(other)
    }
  }
  const results: DetectedGrid[] = []
  for (const a of candidates) {
    const fit = measure(a, mask, g, w, h, W, s)
    countRows(fit, g, w, h)
    if (results.length && !fit.rows && a.c < candidates[0].c * 0.06) continue
    if (fit.rows) traceRows(fit, g, w, h)
    else denseRows(fit, g, w, h, a.rect)
    const frame = !fit.rows && colorFrame(mask, g, w, h, a.rect, a.q, W, s)
    const partial =
      !fit.rows && !frame && fit.stepped && steppedFrame(g, w, h, fit.corners, a.rect, a.q, W, s)
    results.push(frame || partial || fit)
  }
  return results
}
// A stepped border can have parallel segments several stitches apart. A fit
// across the jump introduces false perspective. Estimate tilt inside continuous
// runs, then project their outermost supported position along the whole side.
function steppedEdge(
  values: Float64Array,
  lo: number,
  hi: number,
  sign: number,
  original: Point,
): Point | undefined {
  const runs = []
  for (let first = lo, end: number; first < hi; first = end) {
    end = first + 1
    while (end < hi && values[end] >= 0 && Math.abs(values[end] - values[end - 1]) <= 3) end++
    const size = end - first
    if (size < 12 || values[first] < 0) continue
    const cx = (first + end - 1) / 2
    let sum = 0,
      xx = 0,
      xy = 0
    for (let x = first; x < end; x++) {
      sum += values[x]
      xx += (x - cx) ** 2
      xy += (x - cx) * values[x]
    }
    const cy = sum / size,
      slope = xy / xx
    if (Math.abs(slope) > 0.35) continue
    let error = 0
    for (let x = first; x < end; x++) error += Math.abs(values[x] - cy - (x - cx) * slope)
    if (error / size <= 1.4) runs.push({ cx, cy, xx, xy, slope, size })
  }
  if (runs.length < 2) return
  runs.sort((a, b) => b.size - a.size)
  const main = runs[0]
  if (main.size < Math.max(20, (hi - lo) * 0.16)) return
  const parallel = runs.filter((r) => Math.abs(r.slope - main.slope) < 0.016 + 2 / r.size)
  if (parallel.length < 2) return
  const m = parallel.reduce((s, r) => s + r.xy, 0) / parallel.reduce((s, r) => s + r.xx, 0)
  const intercepts = parallel.map((r) => sign * (r.cy - m * r.cx))
  const outer = Math.min(...intercepts)
  // Ignore small waves and leave an already enclosing fit alone.
  if (Math.max(...intercepts) - outer < 6) return
  const clipped = parallel.some(
    ({ cx, cy, size }) =>
      sign * (original[0] * cx + original[1] - cy) + (Math.abs(m - original[0]) * size) / 2 > 7,
  )
  if (clipped) return [m, sign * (outer + 1.7)]
}
function measure(
  a: BlobGrid,
  mask: Uint8Array,
  g: Uint8Array,
  w: number,
  h: number,
  W: number,
  s: number,
): DetectedGrid {
  const [l, t, r, b] = a.rect
  const edges = [
    new Float64Array(w).fill(h),
    new Float64Array(h).fill(-1),
    new Float64Array(w).fill(-1),
    new Float64Array(h).fill(w),
  ]
  const [top, right, bottom, left] = edges
  for (const p of a.q) {
    const x0 = (p % W) * s,
      y0 = Math.floor(p / W) * s
    for (let y = y0; y < y0 + s; y++)
      for (let x = x0; x < x0 + s; x++) {
        const v = mask[y * w + x]
        if (v & 1) {
          top[x] = Math.min(top[x], y)
          bottom[x] = Math.max(bottom[x], y)
        }
        if (v & 2) {
          left[y] = Math.min(left[y], x)
          right[y] = Math.max(right[y], x)
        }
      }
  }
  // A one-row tab may have a shorter end than the 21px line detector.
  // Follow two protruding rules and require a printed edge joining their tips.
  function shortExtension(
    [m, c]: Point,
    vertical: number,
    sign: number,
    lo: number,
    hi: number,
    values: Float64Array,
  ) {
    const along = vertical ? w : 1,
      across = vertical ? 1 : w
    const bit = vertical ? 1 : 2
    const ends: Point[] = []
    const index = (x: number, d: number) => x * along + Math.round(m * x + c - sign * d) * across
    const onEdge = (x: number) => values[x] >= 0 && Math.abs(values[x] - m * x - c) < 5
    for (let x = lo; x < hi; x++) {
      if (!(mask[index(x, 1)] & bit)) continue
      let d = 1
      const span = sign > 0 ? m * x + c : (vertical ? w : h) - 1 - m * x - c
      while (d < Math.min(96, span - 1) && mask[index(x, d + 1)] & bit) d++
      if (d < 3) continue
      const prev = ends.at(-1)
      if (prev && x - prev[0] <= 5) {
        if (d > prev[1]) {
          prev[0] = x
          prev[1] = d
        }
      } else ends.push([x, d])
    }
    let extra = 0
    for (let i = 1; i < ends.length; i++) {
      const [x, d] = ends[i - 1],
        [y, e] = ends[i]
      if (y - x < 8 || y - x > 32 || Math.abs(d - e) > 4 || !onEdge(x - 6) || !onEdge(y + 6)) continue
      // The mask stops about eight pixels before a line ends.
      for (let k = Math.min(d, e) + 12; k >= Math.max(d, e) + 4 && k > extra; k--) {
        const u = m * x + c - sign * k,
          v = m * y + c - sign * k
        if (Math.min(u, v) < 4 || Math.max(u, v) >= (vertical ? w : h) - 4) continue
        let hits = 0
        for (let j = x + 2; j <= y - 2; j++) {
          const p = index(j, k)
          const ink =
            Math.min(g[p - 3 * across], g[p + 3 * across]) - Math.min(g[p - across], g[p], g[p + across])
          if (ink > 24) hits++
        }
        if (hits >= (y - x - 3) * 0.8) extra = k
      }
    }
    return extra
  }
  // Fit each outer rule independently. Discard outliers from text and leader lines.
  const corrected = new Set<number>()
  function edge(values: Float64Array, i: number): Point {
    const vertical = i % 2,
      sign = i === 0 || i === 3 ? 1 : -1
    const lo = vertical ? t : l,
      hi = vertical ? b : r,
      fallback = [t, r, b, l][i],
      span = vertical ? r - l : b - t
    const pts: Point[] = []
    const stride = Math.max(1, Math.floor((hi - lo) / 140))
    for (let x = lo; x < hi; x++) {
      const y = values[x]
      if (y < 0 || y >= (vertical ? w : h) || Math.abs(y - fallback) >= Math.max(30, span * 0.65))
        values[x] = -1
      else if ((x - lo) % stride === 0) pts.push([x, y])
    }
    const fit = fitLine(pts, hi - lo, sign, fallback)
    let outer = steppedEdge(values, lo, hi, sign, fit)
    const baseline = outer ?? fit
    // On a strongly bowed chart a straight line can cross adjacent rows.
    // Only extend a short tab from a boundary with broad linear support.
    const support = pts.filter(([x, y]) => Math.abs(y - baseline[0] * x - baseline[1]) < 5)
    const extra =
      support.length * stride >= (hi - lo) * 0.45
        ? shortExtension(baseline, vertical, sign, lo, hi, values)
        : 0
    if (extra) outer = [baseline[0], baseline[1] - sign * extra]
    if (!outer) return fit
    corrected.add(i)
    // Successive one-row steps can be shorter than a detectable border.
    // Keep the cluster's supported intersections inside the projected edge too.
    const offsets = a.inner
      .map((p) => {
        const x = ((p % W) + 0.5) * s,
          y = (Math.floor(p / W) + 0.5) * s
        return sign * (vertical ? x - outer[0] * y : y - outer[0] * x)
      })
      .sort((a, b) => a - b)
    const limit = offsets[Math.floor(offsets.length * 0.001)]
    if (limit < sign * outer[1] - s) outer[1] = sign * (limit - s)
    return outer
  }
  function fitLine(pts: Point[], length: number, sign: number, fallback: number): Point {
    let best = 0.25 * pts.length,
      fit: Point | null = null
    for (let j = 0; j < pts.length; j += 3)
      for (let k = j + 1; k < pts.length; k += 3) {
        const [x, y] = pts[j],
          [X, Y] = pts[k]
        if (X - x < length * 0.16) continue
        const m = (Y - y) / (X - x),
          c = y - m * x
        if (Math.abs(m) > 0.35) continue
        let score = 0
        for (const [u, v] of pts) {
          const d = (v - m * u - c) * sign
          score += Math.abs(d) < 4 ? 1 : d < -7 ? -0.7 : 0
        }
        if (score > best) {
          best = score
          fit = [m, c]
        }
      }
    if (!fit) return [0, fallback]
    const inliers = pts.filter(([x, y]) => Math.abs(y - fit![0] * x - fit![1]) < 5)
    let sx = 0,
      sy = 0,
      xx = 0,
      xy = 0
    for (const [x, y] of inliers) {
      sx += x
      sy += y
      xx += x * x
      xy += x * y
    }
    const n = inliers.length,
      m = (n * xy - sx * sy) / (n * xx - sx * sx)
    if (!Number.isFinite(m) || Math.abs(m) > 0.36) return [0, fallback]
    return [m, (sy - m * sx) / n + sign * 1.7]
  }
  const [u, v, d, z] = edges.map(edge)
  function cross([m, c]: Point, [k, e]: Point): Point {
    const x = (k * c + e) / (1 - m * k),
      y = m * x + c
    return [Math.max(0, Math.min(w, x)), Math.max(0, Math.min(h, y))]
  }
  const corners = [cross(u, z), cross(u, v), cross(d, v), cross(d, z)]
  // Don't lose stepped edges when only the middle of a side has support.
  for (const [axis, lo, hi] of [
    [0, l, r],
    [1, t, b],
  ]) {
    // Intersection tiles can be inset where the outer cell is only one row tall.
    if (axis === 0 ? corrected.has(1) || corrected.has(3) : corrected.has(0) || corrected.has(2)) continue
    const coords = corners.map((p) => p[axis])
    if (
      Math.max(Math.abs(Math.min(...coords) - lo), Math.abs(Math.max(...coords) - hi)) >
      Math.max(2.5 * s, (hi - lo) * 0.065)
    )
      corners.forEach((p, i) => (p[axis] = (axis === 0 ? i === 0 || i === 3 : i < 2) ? lo : hi))
  }
  const stepped = corrected.size > 0
  if (
    corners.some(
      ([x, y], i) =>
        Math.abs(x - (i === 0 || i === 3 ? l : r)) > (r - l) * 0.31 ||
        Math.abs(y - (i < 2 ? t : b)) > (b - t) * 0.64,
    )
  )
    return {
      corners: [
        [l, t],
        [r, t],
        [r, b],
        [l, b],
      ],
      stepped,
    }
  return { corners, stepped }
}
