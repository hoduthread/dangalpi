import { regularRun } from './gridTrace.ts'
import type { Point } from './model.ts'

const median = (xs: number[]) => xs.sort((a, b) => a - b)[xs.length >> 1]

// A solid block may hide several boundaries. Compare the phase of the visible
// transitions with each candidate row count. The vertical perspective can vary
// from strip to strip on a curved page. Require the same count across the page.
type Strip = { j: number; y0: number; y1: number; samples: number[] }
function agree(strips: Strip[], height: number) {
  const votes = []
  const wave = Array.from({ length: 256 }, (_, i) => Math.cos((2 * Math.PI * i) / 256))
  for (let n = Math.max(6, Math.floor(height / 65)); n <= Math.min(160, height / 12); n++) {
    const matches: Strip[] = []
    for (const strip of strips) {
      const { samples } = strip
      if (samples.length < n * 0.48 || samples.length > n * 2) continue
      let best = 0
      for (let k = -32; k <= 40; k += 2) {
        const q = k / 100
        let sum = 0
        for (const v of samples) sum += wave[Math.round((256 * n * v * (1 + q)) / (1 + v * q)) & 255]
        best = Math.max(sum, best)
      }
      if (best / n > 0.48 && best / samples.length > 0.58) matches.push(strip)
    }
    votes.push({ n, matches })
  }
  const [first, second] = votes.sort((a, b) => b.matches.length - a.matches.length)
  if (!first || first.matches.length < 25 || first.matches.length < (second?.matches.length ?? 0) * 1.5)
    return
  return first
}

export function colorFrame(
  mask: Uint8Array,
  g: Uint8Array,
  w: number,
  h: number,
  rect: number[],
  tiles: number[],
  W: number,
  s: number,
) {
  const [l, t, r, b] = rect
  if (Math.min(b - t, r - l) < 180) return
  const top = new Int32Array(w).fill(h),
    bottomEdge = new Int32Array(w).fill(-1)
  const perp = [
    new Int32Array(w).fill(h),
    new Int32Array(h).fill(-1),
    new Int32Array(w).fill(-1),
    new Int32Array(h).fill(w),
  ]
  for (const p of tiles) {
    const x0 = (p % W) * s,
      y0 = Math.floor(p / W) * s
    for (let y = y0; y < y0 + s; y++)
      for (let x = x0; x < x0 + s; x++) {
        const v = mask[y * w + x]
        if (v & 2) {
          perp[0][x] = Math.min(y, perp[0][x])
          perp[2][x] = Math.max(y, perp[2][x])
        }
        if (v & 1) {
          top[x] = Math.min(y, top[x])
          bottomEdge[x] = Math.max(y, bottomEdge[x])
          perp[3][y] = Math.min(x, perp[3][y])
          perp[1][y] = Math.max(x, perp[1][y])
        }
      }
  }
  // Dimension brackets can look just like a frame. Locate the sides where
  // many perpendicular rules end. The line mask stops about 8 px short.
  function line(k: 1 | 3) {
    const sign = k === 3 ? 1 : -1
    const pts: Point[] = []
    for (let x = t + 12; x < b - 12; x += 8) {
      const vals = Array.from(perp[k].subarray(x - 14, x + 15)).sort((u, v) => sign * (u - v))
      const y = vals[2] - sign * 8
      if (Math.abs(y - (k === 3 ? l : r)) < (r - l) * 0.18) pts.push([x, y])
    }
    const slopes = []
    for (const [x, y] of pts)
      for (const [u, v] of pts) if (u - x > (b - t) * 0.25) slopes.push((v - y) / (u - x))
    const m = median(slopes),
      c = median(pts.map(([x, y]) => y - m * x))
    return [m, c]
  }
  const left = line(3),
    right = line(1)

  const [ml, cl] = left,
    [mr, cr] = right
  if (!Number.isFinite(ml + cl + mr + cr)) return
  const strips: Strip[] = []
  for (let j = 1; j < 48; j++) {
    const u = j / 48,
      m = ml + (mr - ml) * u,
      c = cl + (cr - cl) * u
    const { peaks, score } = transitions(g, w, h, m, c, t, b)
    const frameY = (bottom: boolean) => {
      const k = bottom ? 2 : 0
      const target = bottom ? b : t
      let best = -Infinity,
        yy = 0
      for (const y of peaks) {
        if (score[y] < 40 || Math.abs(y - target) > 0.17 * (b - t)) continue
        const x = Math.round(m * y + c)
        if (x < 18 || x >= w - 19) continue
        const outer = (bottom ? bottomEdge : top)[x] + (bottom ? -2 : 2)
        const d = Array.from(perp[k].subarray(x - 18, x + 19))
          .map((v) => Math.abs(v + (bottom ? 8 : -8) - y))
          .sort((a, b) => a - b)[2]
        const z =
          score[y] * 0.45 +
          Math.max(0, 36 - 3 * d) +
          Math.max(0, 14 - Math.abs(y - outer)) +
          (bottom ? y - target : target - y) * 0.22
        if (z > best) {
          best = z
          yy = y
        }
      }
      return yy
    }
    const y0 = frameY(false),
      y1 = frameY(true)

    if (!y0 || !y1 || y1 - y0 < (b - t) * 0.75) continue
    const samples = peaks.filter((p) => p > y0 + 6 && p < y1 - 6).map((p) => (p - y0) / (y1 - y0))
    strips.push({ j, y0, y1, samples })
  }
  if (strips.length < 25) return
  const result = agree(strips, b - t)
  if (!result) return
  const { n, matches } = result
  if (matches[0].j > 5 || matches.at(-1)!.j < 43) return
  // Extrapolate the nearest reliable strips, excluding the dim outermost
  // cells where the frame and printed symbols often touch.
  function corner(end: number, key: 'y0' | 'y1'): Point {
    const anchor = end === 0 ? matches[0] : matches[matches.length - 1]
    const nearby = strips.filter(
      (p) => Math.abs(p[key] - anchor[key]) < (b - t) * 0.009 * Math.abs(p.j - anchor.j) + 4,
    )
    const pts = end === 0 ? nearby.slice(0, 5) : nearby.slice(-5)
    if (pts.length < 3) return [NaN, NaN]
    const slopes = []
    for (const p of pts) for (const q of pts) if (q.j > p.j) slopes.push((q[key] - p[key]) / (q.j - p.j))
    const slope = median(slopes)
    const y = median(pts.map((p) => p[key] + (end - p.j) * slope))
    return [end === 0 ? ml * y + cl : mr * y + cr, y]
  }
  const corners = [corner(0, 'y0'), corner(48, 'y0'), corner(48, 'y1'), corner(0, 'y1')]
  if (corners.some(([x, y]) => !Number.isFinite(x + y) || x < 0 || x > w || y < 0 || y > h)) return
  return { corners, rows: n }
}

function transitions(g: Uint8Array, w: number, h: number, m: number, c: number, t: number, b: number) {
  const score = new Float32Array(h)
  for (let y = Math.max(6, t - 55); y < Math.min(h - 6, b + 55); y++) {
    const x = Math.round(m * y + c)
    for (let i = Math.max(0, x - 10); i <= Math.min(w - 1, x + 10); i++) {
      const p = y * w + i
      score[y] +=
        Math.min(
          100,
          Math.max(
            0,
            Math.min(g[p - 5 * w], g[p + 5 * w]) - g[p] - 6,
            g[p] - Math.max(g[p - 5 * w], g[p + 5 * w]) - 6,
            Math.abs(g[p + 2 * w] - g[p - 2 * w]) * 0.7 - 8,
          ),
        ) / 21
    }
  }
  const peaks: number[] = []
  for (let y = Math.max(6, t - 55); y < Math.min(h - 6, b + 55); y++) {
    if (score[y] < 7 || score[y] < score[y - 1] || score[y] <= score[y + 1]) continue
    if (peaks.length && y - peaks.at(-1)! < 8) {
      if (score[y] <= score[peaks.at(-1)!]) continue
      peaks.pop()
    }
    peaks.push(y)
  }

  return { peaks, score }
}

// A stepped chart can have different first and last visible rows at every
// column. Anchor a long uninterrupted run, then follow the same row indices
// through adjoining shorter runs. Keep a separate table out of empty corners.
export function steppedFrame(
  g: Uint8Array,
  w: number,
  h: number,
  corners: Point[],
  rect: number[],
  tiles: number[],
  W: number,
  s: number,
) {
  const [l, t, r, b] = rect
  if (r - l < 260 || b - t < 380) return
  const [tl, tr, br, bl] = corners
  const top = new Int32Array(W).fill(h)
  for (const p of tiles) top[p % W] = Math.min(top[p % W], Math.floor(p / W) * s)
  const count = Math.min(128, Math.ceil((r - l) / 13))
  const strips = Array.from({ length: count + 1 }, (_, j) => {
    const u = j / count
    const ml = (bl[0] - tl[0]) / (bl[1] - tl[1]),
      mr = (br[0] - tr[0]) / (br[1] - tr[1])
    const m = ml * (1 - u) + mr * u,
      c = (tl[0] - ml * tl[1]) * (1 - u) + (tr[0] - mr * tr[1]) * u
    const { peaks } = transitions(g, w, h, m, c, t, b)
    const ys = peaks.filter((y) => {
      const x = Math.floor((m * y + c) / s)
      return y >= Math.min(...top.subarray(Math.max(0, x - 3), x + 4)) - 9
    })
    const pitch = median(
      ys
        .slice(1)
        .map((v, i) => v - ys[i])
        .filter((v) => v >= 10 && v < 46),
    )
    return { m, c, ys, pitch, j }
  })
  const seeds = strips
    .filter((a) => a.ys.length >= 22 && a.pitch >= 12)
    .map((a) => ({ ...a, ...regularRun(a.ys, a.pitch) }))
    .filter((a) => a.lines.at(-1)! - a.lines[0] > (b - t) * 0.8 && a.score > a.lines.length * 0.62)
    .sort((a, b) => b.score - a.score)
  const seed = seeds[0]
  if (!seed || seeds.length < count * 0.2) return
  const { pitch, lines } = seed
  if (lines.length < 20 || lines.length > 501) return
  // Extend the seed at both ends so a shorter portion cannot crop the chart.
  const extra = Math.ceil(lines.length * 0.23)
  const extrapolate = (k: number) => {
    if (k >= 0 && k < lines.length) return lines[k]
    const end = k < 0 ? 0 : lines.length - 1,
      d = k < 0 ? 6 : -6
    return lines[end] + ((k - end) * (lines[end + d] - lines[end])) / d
  }
  const initial = Array.from({ length: lines.length + extra * 2 }, (_, k) => extrapolate(k - extra))
  const columns: number[][] = []
  const votes = initial.map(() => 0)
  function follow(j: number, prev: number[]) {
    const { ys } = strips[j]
    let p = 0
    const shifts = prev.map((y) => {
      while (p + 1 < ys.length && Math.abs(ys[p + 1] - y) < Math.abs(ys[p] - y)) p++
      return Math.abs(ys[p] - y) < 0.35 * pitch ? ys[p] - y : NaN
    })
    const hits = shifts.flatMap((v, i) => (Number.isFinite(v) ? [i] : []))
    // Estimate the change in row spacing from widely separated pairs.
    const slopes = []
    const half = Math.ceil(hits.length / 2)
    for (let k = half; k < hits.length; k++) {
      const a = hits[k - half],
        b = hits[k]
      if (b - a > lines.length * 0.2) slopes.push((shifts[b] - shifts[a]) / (b - a))
    }
    const slope = median(slopes) ?? 0
    const common = median(hits.map((i) => shifts[i] - i * slope)) ?? 0
    const predicted = prev.map((y, i) => {
      const delta = common + slope * i
      if (Math.abs(shifts[i] - delta) < 0.16 * pitch) votes[i]++
      return y + delta
    })
    // Limit local corrections to prevent a symbol dragging its neighbours
    // off the lattice. Freeze the pitch in blank areas.
    columns[j] = predicted.map((y, i) => {
      const residuals = []
      for (let k = Math.max(0, i - 6); k <= Math.min(prev.length - 1, i + 6); k++) {
        const error = shifts[k] - common - slope * k
        if (Math.abs(error) < 0.23 * pitch) residuals.push(error)
      }
      const drift = residuals.length >= 3 ? median(residuals) : 0
      const anchored = y - initial[i]
      const local = predicted
        .slice(Math.max(0, i - 4), i + 5)
        .map((z, k) => z - initial[k + Math.max(0, i - 4)])
      return y + 0.38 * drift + 0.55 * (local.reduce((a, b) => a + b) / local.length - anchored)
    })
  }
  follow(seed.j, initial)
  for (const d of [-1, 1]) for (let j = seed.j + d; j >= 0 && j <= count; j += d) follow(j, columns[j - d])
  const visible = (v: number) => v >= Math.max(5, count * 0.14)
  const start = votes.findIndex(visible),
    end = votes.findLastIndex(visible)
  if (start < 1 || end >= initial.length - 1 || end - start < 20 || end - start > 500) return
  const support = votes.slice(start, end + 1)
  if (support.some((n) => !visible(n)) || median(support) < count * 0.48) return
  const traces: Point[][] = []
  for (let k = start; k <= end; k++) {
    const row: Point[] = []
    for (const { m, c, j } of strips) {
      const y = columns[j][k] + 0.5
      const x = m * y + c
      if (x < 0 || x >= w || y < 0 || y >= h || (k > start && y - traces.at(-1)![j][1] < pitch * 0.5))
        return
      row.push([x, y])
    }
    traces.push(row)
  }
  return { corners, rows: end - start, traces, stepped: true }
}
