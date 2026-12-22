// On a photographed page a single horizontal rule can span more than one
// row in the image. Measure short sections of the rules before combining
// them. Work in selection pixels; never change the source photograph.
type Trace = { x: number; start: number; end: number; rows: number }

export function printedGrid(w: number, h: number, ink: (x: number, y: number) => number) {
  if (w < 100 || h < 72 || w * h > 5000000) return
  const parts = Math.max(4, Math.min(24, Math.floor(w / 34)))
  const strips: number[][] = []
  const gaps = new Map<number, number>()
  const vertical = new Uint32Array(w)
  for (let j = 0; j < parts; j++) {
    const start = Math.floor((w * j) / parts),
      end = Math.floor((w * (j + 1)) / parts)
    const peaks: number[] = []
    let mass = 0,
      pos = 0
    for (let y = 0; y <= h; y++) {
      let hits = 0
      if (y < h)
        for (let x = start; x < end; x++) {
          const v = ink(x, y)
          if (v < 25) continue
          if (v - Math.max(y >= 6 ? ink(x, y - 6) : 0, y + 6 < h ? ink(x, y + 6) : 0) >= 25) hits++
          if (x >= 6 && x + 6 < w && v - Math.max(ink(x - 6, y), ink(x + 6, y)) >= 25) vertical[x]++
        }
      if (hits > (end - start) * 0.38) {
        mass += hits
        pos += hits * (y + 0.5)
      } else if (mass) {
        const p = pos / mass
        const d = Math.round(p - (peaks.at(-1) ?? p))
        if (d >= 14) gaps.set(d, (gaps.get(d) ?? 0) + 1)
        peaks.push(p)
        mass = pos = 0
      }
    }
    strips.push(peaks)
  }
  let walls = 0
  for (let x = 1; x < w; x++) if (vertical[x] > h * 0.12 && vertical[x - 1] <= h * 0.12) walls++
  if (walls < 3) return
  const pitch = [...gaps].sort((a, b) => b[1] - a[1])[0]?.[0]
  if (!pitch || pitch > h / 3.8) return
  const traces: Trace[] = []
  // A diagonal inside a cable can produce extra peaks. Follow only
  // successive rules that agree with the majority pitch.
  for (const [j, peaks] of strips.entries()) {
    let best: Trace | undefined
    for (const start of peaks) {
      if (start > pitch * 1.25) break
      let end = start,
        rows = 0
      for (const p of peaks) {
        if (p - end > pitch * 1.15) break
        if (p - end < pitch * 0.85) continue
        end = p
        rows++
      }
      if (rows >= 2 && (!best || rows > best.rows)) best = { x: (j + 0.5) / parts, start, end, rows }
    }
    if (best) traces.push(best)
  }
  const rows = Math.max(...traces.map((t) => t.rows))
  const full = traces.filter((t) => t.rows === rows && h - t.end < pitch * 1.8)
  if (rows < 4 || rows > 500 || full.length < 2 || traces.length < parts * 0.45) return
  const samples = traces.filter((t) => t.rows >= rows * 0.45)
  if (samples.length < 3 || samples.at(-1)!.x - samples[0].x < 0.35) return
  // Extrapolate from the printed part of stepped charts. The short rows
  // may occupy only a few columns at the cast-on edge.
  function line(value: (t: Trace) => number, points = samples) {
    let sx = 0,
      sy = 0,
      xx = 0,
      xy = 0
    for (const t of points) {
      const x = t.x,
        y = value(t)
      sx += x
      sy += y
      xx += x * x
      xy += x * y
    }
    const n = points.length
    const slope = (n * xy - sx * sy) / (n * xx - sx * sx)
    const intercept = (sy - sx * slope) / n
    return (x: number) => intercept + x * slope
  }
  const fitTop = line((t) => t.start, traces)
  // Don't extrapolate a curved outer edge far beyond its visible endpoints.
  const low = Math.min(...traces.map((t) => t.start)) - pitch * 0.1
  const high = Math.max(...traces.map((t) => t.start)) + pitch * 0.1
  const top = (x: number) => Math.max(low, Math.min(high, fitTop(x)))
  const bottom = line((t) => t.start + ((t.end - t.start) * rows) / t.rows)
  if (
    samples.some(
      (t) =>
        Math.abs(top(t.x) - t.start) > pitch * 0.22 ||
        Math.abs(top(t.x) + ((bottom(t.x) - top(t.x)) * t.rows) / rows - t.end) > pitch * 0.22,
    )
  )
    return
  for (const x of [0, 1]) {
    if (Math.abs(top(x)) > pitch * 1.3 || Math.abs(h - bottom(x)) > pitch * 1.8) return
  }
  if (Math.min(h - bottom(0), h - bottom(1)) > pitch * 0.55 || Math.min(top(0), top(1)) > pitch * 0.55)
    return
  return { rows, top, bottom }
}
