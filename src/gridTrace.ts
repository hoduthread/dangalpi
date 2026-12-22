import type { Point } from './model.ts'
import type { DetectedGrid } from './gridLocator.ts'
// Sample independent columns along the slant of the chart. Peak spacing, not
// the height of either neighbour, determines each chart's own row count.
export function countRows(a: DetectedGrid, g: Uint8Array, w: number, h: number) {
  const [tl, tr, br, bl] = a.corners
  const strips = [],
    votes = new Float64Array(160)
  for (let j = 1; j < 38; j++) {
    const u = j / 38
    const x0 = tl[0] + (tr[0] - tl[0]) * u,
      x1 = bl[0] + (br[0] - bl[0]) * u
    const y0 = tl[1] + (tr[1] - tl[1]) * u,
      y1 = bl[1] + (br[1] - bl[1]) * u
    const peaks: number[] = [],
      len = y1 - y0
    if (len < 20) continue
    let mass = 0,
      sum = 0
    for (let y = Math.max(5, Math.floor(y0) - 10); y < Math.min(h - 5, y1 + 11); y++) {
      const x = Math.round(x0 + ((x1 - x0) * (y - y0)) / len)
      let score = 0
      for (let k = Math.max(-7, 1 - x); k <= Math.min(7, w - 2 - x); k++) {
        const i = y * w + x + k
        score += Math.min(
          100,
          Math.max(
            0,
            Math.min(g[i - 4 * w], g[i + 4 * w]) - g[i] - 7,
            g[i] - Math.max(g[i - 4 * w], g[i + 4 * w]) - 9,
          ),
        )
      }
      if (score > 135) {
        mass += score
        sum += score * y
      } else if (mass) {
        const p = sum / mass
        if (p >= y0 - 6 && p <= y1 + 6) {
          const diff = Math.round(p - peaks[peaks.length - 1])
          if (diff >= 7 && diff < votes.length) votes[diff]++
          peaks.push(p)
        }
        mass = sum = 0
      }
    }
    strips.push({ peaks, y0, len, x0, x1 })
  }
  let pitch = 0,
    best = 0
  for (let k = 7; k < votes.length - 1; k++) {
    const v = votes[k] * 2 + votes[k - 1] + votes[k + 1]
    if (v > best) {
      best = v
      pitch = k
    }
  }
  if (!pitch) return
  const counts = []
  for (const { peaks, y0, len, x0, x1 } of strips) {
    let prev: number | null = null,
      steps = 0,
      hits = 0,
      first: number | undefined
    const lines = []
    for (const p of peaks) {
      if (p < y0 - pitch * 0.45 || p > y0 + len + pitch * 0.45) continue
      if (prev != null) {
        const n = (p - prev) / pitch
        if (n < 0.72 || (Math.abs(n - Math.round(n)) > 0.29 && n < 1.7)) continue
        steps += Math.round(n)
        if (Math.round(n) === 1) hits++
      }
      first ??= p
      prev = p
      lines.push((p - y0) / len)
    }
    if (hits < (0.59 * len) / pitch || hits < 3) continue
    const raw = steps + (first! - y0 + y0 + len - prev!) / pitch
    counts.push({ raw, lines, x0, x1, y0, len })
  }
  if (counts.length < 7) return
  const med = (xs: number[]) => xs.sort((a, b) => a - b)[xs.length >> 1]
  const n = Math.round(med(counts.map((c) => c.raw)))
  if (n < 3 || n > 500 || counts.filter((c) => Math.abs(c.raw - n) < 0.65).length < counts.length * 0.55)
    return
  a.rows = n
  const runs = counts.filter((c) => c.lines.length === n + 1 && Math.abs(c.raw - n) < 0.65)
  if (runs.length >= 4) {
    // Compare ink in cell interiors across the bottom four rows, away from horizontal rules.
    // A notably lighter bottom band suggests an unnumbered row. Allow explicit inclusion.
    if (n >= 5 && runs.length >= 10) {
      const ink = [0, 0, 0, 0]
      for (const { lines, x0, x1, y0, len } of runs) {
        for (let k = 0; k < 4; k++) {
          const v = (lines[n - k] + lines[n - k - 1]) / 2
          const x = Math.round(x0 + (x1 - x0) * v),
            y = Math.round(y0 + len * v)
          if (x < 7 || x >= w - 7 || y < 0 || y >= h) continue
          const vals = g.subarray(y * w + x - 7, y * w + x + 8)
          const ref = Math.max(...vals)
          for (const val of vals) if (ref - val > 38) ink[k]++
        }
      }
      const typical = Math.min(...ink.slice(1))
      a.lightBottom = ink[0] < typical * 0.77 && typical - ink[0] > 0.45 * runs.length
    }
    const ys = Array.from({ length: n + 1 }, (_, i) => med(runs.map((c) => c.lines[i])))
    a.edges = ys.map((y) => (y - ys[0]) / (ys[n] - ys[0]))
  }
}

// Follow the phase of the printed rules outward from the middle of the chart.
// Offsets are relative to the perspective estimate at each column, in source pixels.
export function traceRows(a: DetectedGrid, g: Uint8Array, w: number, h: number) {
  const n = a.rows
  if (!n) return
  const [tl, tr, br, bl] = a.corners
  const width = (tr[0] - tl[0] + (br[0] - bl[0])) / 2
  const pitch = (bl[1] + br[1] - tl[1] - tr[1]) / (2 * n)
  if (width < 60 || pitch < 7) return
  const nodes = Math.min(100, Math.max(8, 2 * Math.round(width / 34)))
  const mid = nodes / 2,
    limit = pitch * 0.44
  const line = Array.from({ length: n + 1 }, (_, k) => {
    const v = a.edges?.[k] ?? k / n
    const l = tl[0] + (bl[0] - tl[0]) * v,
      r = tr[0] + (br[0] - tr[0]) * v
    const t = tl[1] + (bl[1] - tl[1]) * v,
      b = tr[1] + (br[1] - tr[1]) * v
    return { l, t, dx: r - l, dy: b - t, slope: (b - t) / (r - l) }
  })
  // Narrow striped charts need samples from both sides of a solid cell.
  const narrow = width < 14 * pitch
  const radius = narrow ? Math.round(pitch * 1.35) : 9
  const gap = Math.min(5, Math.round(pitch * 0.27)) * w
  function ridge(rule: (typeof line)[number], j: number, offset: number) {
    const { l, t, dx, dy, slope } = rule,
      u = j / nodes
    const x = Math.round(l + u * dx),
      y = t + u * dy + offset
    const lo = Math.max(0, x - radius, Math.ceil(l)),
      hi = Math.min(w - 1, x + radius, Math.floor(l + dx))
    let best = 0,
      center = 0
    for (let v = Math.ceil(y - limit); v <= Math.floor(y + limit); v++) {
      if (v < 10 || v >= h - 10) continue
      let score = 0
      for (let k = lo; k <= hi; k++) {
        const idx = Math.round(v + (k - x) * slope) * w + k
        score += Math.max(0, Math.min(110, Math.min(g[idx - gap], g[idx + gap]) - g[idx] - 9))
      }
      score /= hi - lo + 1
      if (score < 10) continue
      if (score > best) {
        best = score
        center = v
      }
    }
    if (!best) return null
    // Subpixel centroid of the line at the strongest local response.
    let sum = 0,
      total = 0
    for (let k = lo; k <= hi; k++)
      for (let d = -1; d <= 1; d++) {
        const idx = Math.round(center + (k - x) * slope + d) * w + k
        const z = Math.max(0, Math.min(110, Math.min(g[idx - gap], g[idx + gap]) - g[idx] - 9))
        sum += z * d
        total += z
      }
    return offset + center + 0.5 + sum / total - y
  }
  const offsets: number[][] = []
  function scan(j: number, prev: ArrayLike<number>) {
    const found = line.map((r, k) => ridge(r, j, narrow ? 0 : prev[k]))
    offsets[j] = found.map((o, k) => {
      const neighbors = found
        .slice(Math.max(0, k - 4), k + 5)
        .filter((v) => v !== null)
        .sort((a, b) => a - b)
      if (neighbors.length < 3) return prev[k]
      const m = neighbors[neighbors.length >> 1]
      const local = neighbors.filter((v) => Math.abs(v - m) < pitch * 0.2)
      const mean = local.reduce((s, v) => s + v, 0) / local.length
      return o !== null && Math.abs(o - mean) < pitch * 0.14 ? mean * 0.65 + o * 0.35 : mean
    })
  }
  scan(mid, new Float64Array(n + 1))
  for (const dir of [-1, 1])
    for (let j = mid + dir; j >= 0 && j <= nodes; j += dir) scan(j, offsets[j - dir])
  // A faint or missing rule can attract two neighbouring traces to the
  // same line. Interpolate only their local displacements, never the row count.
  for (const col of offsets) {
    if (!col.some((d, i) => i > 0 && Math.abs(d - col[i - 1]) > pitch * 0.3)) continue
    const raw = col.slice()
    for (let i = 0; i <= n; i++) {
      const local = raw.slice(Math.max(0, i - 3), i + 4)
      col[i] = local.reduce((a, b) => a + b, 0) / local.length
    }
  }
  // Smooth short spikes without moving the endpoints. Never let adjacent rows cross.
  const lines: Point[][] = line.map(({ l, t, dx, dy }, k) =>
    offsets.map((column, j): Point => {
      const d =
        j === 0 || j === nodes ? column[k] : (offsets[j - 1][k] + 2 * column[k] + offsets[j + 1][k]) / 4
      return [l + (dx * j) / nodes, Math.max(0, Math.min(h, t + (dy * j) / nodes + d))]
    }),
  )
  if (lines.some((row, k) => k > 0 && row.some((p, j) => p[1] - lines[k - 1][j][1] < pitch * 0.48))) return
  a.traces = lines
}

// A tightly printed, curled page can move both outer rules several rows
// away from the corner chords. Match whole sequences of dark rules instead.
export function denseRows(a: DetectedGrid, g: Uint8Array, w: number, h: number, box: number[]) {
  const [tl, tr, br, bl] = a.corners
  const parts = 64
  if (Math.min(tr[0] - tl[0], br[0] - bl[0]) < 240 || Math.min(bl[1] - tl[1], br[1] - tr[1]) < 320) return
  const strips = []
  for (let j = 1; j < parts; j++) {
    const u = j / parts
    const x0 = tl[0] + u * (tr[0] - tl[0]),
      x1 = bl[0] + u * (br[0] - bl[0])
    const y0 = tl[1] + u * (tr[1] - tl[1]),
      y1 = bl[1] + u * (br[1] - bl[1])
    const len = y1 - y0
    const peaks: number[] = []
    let mass = 0,
      sum = 0
    for (
      let y = Math.max(5, box[1] - 14, Math.floor(y0 - len * 0.1));
      y < Math.min(h - 5, box[3] + 14, y1 + len * 0.1);
      y++
    ) {
      const x = Math.round(x0 + ((x1 - x0) * (y - y0)) / len)
      let score = 0
      for (let k = Math.max(0, x - 7); k <= Math.min(w - 1, x + 7); k++) {
        const i = y * w + k
        score += Math.min(100, Math.max(0, Math.min(g[i - 4 * w], g[i + 4 * w]) - g[i] - 7))
      }
      if (score > (j < 6 || j > parts - 6 ? 145 : 280)) {
        mass += score
        sum += score * y
      } else if (mass) {
        peaks.push(sum / mass)
        sum = mass = 0
      }
    }
    if (peaks.length < 25) continue
    const gaps = peaks
      .slice(1)
      .map((y, i) => y - peaks[i])
      .filter((d) => d >= 7 && d <= 42)
      .sort((a, b) => a - b)
    if (gaps.length < peaks.length * 0.55) continue
    const pitch = gaps[gaps.length >> 1]
    const { lines, score } = regularRun(peaks, pitch)
    if (
      score < lines.length * 0.66 ||
      lines.length < 25 ||
      lines.length > 501 ||
      Math.abs(lines[0] - y0) > len * 0.085 ||
      Math.abs(lines.at(-1)! - y1) > len * 0.085
    )
      continue
    strips.push({ j, lines, pitch })
  }
  const frequencies = new Map<number, number>()
  for (const { lines } of strips) frequencies.set(lines.length, (frequencies.get(lines.length) ?? 0) + 1)
  const mode = [...frequencies].sort((a, b) => b[1] - a[1])[0]
  if (!mode || mode[1] < Math.max(parts * 0.38, strips.length * 0.6)) return
  const n = mode[0] - 1
  const runs = strips.filter((s) => s.lines.length === n + 1)
  if (runs[0].j > 3 || parts - runs.at(-1)!.j > 3 || runs.some((s, i) => i > 0 && s.j - runs[i - 1].j > 6))
    return
  // Fill short gaps between reliable strips and extrapolate to both edges.
  // Keep the sample x on its original slanted scan line at each actual y.
  const traces: Point[][] = Array.from({ length: n + 1 }, () => [])
  let next = 1
  for (let j = 0; j <= parts; j++) {
    while (next < runs.length - 1 && runs[next].j < j) next++
    const left = runs[next - 1],
      right = runs[next]
    const f = (j - left.j) / (right.j - left.j),
      u = j / parts
    const x0 = tl[0] + u * (tr[0] - tl[0]),
      x1 = bl[0] + u * (br[0] - bl[0])
    const y0 = tl[1] + u * (tr[1] - tl[1]),
      y1 = bl[1] + u * (br[1] - bl[1])
    for (let k = 0; k <= n; k++) {
      const y = left.lines[k] + f * (right.lines[k] - left.lines[k])
      const x = x0 + ((x1 - x0) * (y - y0)) / (y1 - y0)
      if (x < 0 || y < 0 || x >= w || y >= h || (k && y - traces[k - 1][j][1] < left.pitch * 0.45)) return
      traces[k].push([x, y + 0.5])
    }
  }
  // A bold frame followed by one thinner strip often encloses row numbers.
  // Offer the same reversible trim as for charts with a blank lower band.
  function weight(k: number) {
    let ink = 0
    for (const { j } of runs) {
      const [x, y] = traces[k][j]
      if (x < 8 || x > w - 9 || y < 5 || y > h - 6) continue
      for (let i = -7; i <= 7; i++) {
        const p = Math.floor(y) * w + Math.round(x) + i
        for (let d = -2; d <= 2; d++)
          ink += Math.max(0, Math.min(g[p + 4 * w], g[p - 4 * w]) - g[p + d * w])
      }
    }
    return ink
  }
  const typical = (weight(n - 2) + weight(n - 3) + weight(n - 4)) / 3
  a.lightBottom = weight(n - 1) > 1.4 * Math.max(typical, weight(n)) && weight(0) > typical * 1.25
  a.rows = n
  a.traces = traces
}

export function regularRun(peaks: number[], pitch: number) {
  // A symbol may be stronger than a horizontal line. Keep the longest
  // regularly spaced chain, bridging at most two missing rules.
  const scores = new Float64Array(peaks.length)
  const prev = new Int32Array(peaks.length).fill(-1)
  let end = 0
  for (let i = 0; i < peaks.length; i++) {
    for (let j = i - 1; j >= 0; j--) {
      const gap = (peaks[i] - peaks[j]) / pitch
      if (gap > 3.3) break
      const n = Math.round(gap)
      if (!n || Math.abs(gap - n) > 0.26) continue
      const score = scores[j] + 1 - 0.55 * (n - 1) - 10 * (gap - n) ** 2
      if (score > scores[i]) {
        scores[i] = score
        prev[i] = j
      }
    }
    if (scores[i] > scores[end]) end = i
  }
  const lines = [peaks[end]]
  for (let k = end; prev[k] >= 0; k = prev[k]) {
    const dy = peaks[k] - peaks[prev[k]]
    const n = Math.round(dy / pitch)
    for (let q = 1; q <= n; q++) lines.push(peaks[k] - (dy * q) / n)
  }
  lines.reverse()
  return { lines, score: scores[end] }
}
