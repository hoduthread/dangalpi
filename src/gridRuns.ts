import type { Run } from './chartPath.ts'

// Estimate column pitch from long vertical strokes. Do not use visible ink
// inside the cell to decide whether a stitch exists.
export function detectRuns(image: ImageData, rows: number): Run[][] | undefined {
  const { width: w, height: h, data } = image
  const step = h / rows
  if (!Number.isInteger(rows) || rows < 1 || rows > 500 || step < 4 || w < 14) return
  const ink = (x: number, y: number) => {
    const i = (y * w + x) * 4
    return 255 - ((data[i] + data[i + 1] * 2 + data[i + 2]) >> 2)
  }
  const strength = new Float32Array(w)
  const walls: Uint8Array[] = []
  for (let r = 0; r < rows; r++) {
    const row = new Uint8Array(w)
    for (let x = 0; x < w; x++) {
      let min = 255
      for (let y = Math.round((r + 0.12) * step); y < Math.round((r + 0.88) * step); y++)
        min = Math.min(min, ink(x, y))
      // Ignore uniform backgrounds and broad bands of shading.
      row[x] = min
    }
    const raw = row.slice()
    const gap = Math.max(2, Math.round(step * 0.22))
    for (let x = 0; x < w; x++) {
      row[x] = Math.max(0, raw[x] - Math.min(raw[Math.max(0, x - gap)], raw[Math.min(w - 1, x + gap)]))
      strength[x] += row[x]
    }
    walls.push(row)
  }
  const peaks: number[] = []
  for (let x = 0; x < w; x++) {
    if (
      strength[x] < rows * 5 ||
      strength[x] < (strength[x - 1] ?? 0) ||
      strength[x] <= (strength[x + 1] ?? 0)
    )
      continue
    // A shaded motif can create a second peak along the same wall.
    const prev = peaks.at(-1)
    if (prev !== undefined && x - prev < Math.max(3, step * 0.35)) {
      if (strength[x] > strength[prev]) peaks[peaks.length - 1] = x
    } else peaks.push(x)
  }
  if (peaks.length < 3) return
  const hist = new Float32Array(Math.ceil(Math.min(w, step * 2.6)) + 2)
  for (let i = 1; i < peaks.length; i++) {
    const a = peaks[i - 1],
      b = peaks[i],
      dist = b - a
    if (dist < Math.max(3, step * 0.42) || dist >= hist.length - 1) continue
    hist[dist] += Math.min(strength[a], strength[b])
  }
  let pitch = 0
  for (let i = 3; i < hist.length - 1; i++) if (hist[i] > hist[pitch]) pitch = i
  if (!pitch) return
  // Fit a lattice to the dominant rules, allowing for fractional pixel pitch.
  const threshold = Math.max(...strength) * 0.14
  const strong = peaks.filter((x) => strength[x] >= threshold)
  if (strong.length < 3) return
  // Neighbouring raster gaps alternate between floor(pitch) and ceil(pitch).
  // A rounded seed can lose a stitch every few columns on a wide chart.
  const gaps = strong
    .slice(1)
    .map((x, i) => x - strong[i])
    .filter((d) => Math.abs(d - pitch) <= 1)
  if (gaps.length >= Math.max(3, strong.length * 0.5)) pitch = gaps.reduce((a, b) => a + b, 0) / gaps.length
  let origin = strong[0],
    bestSize = pitch
  let votes = 0
  for (let i = 0; i < Math.min(36, strong.length); i++) {
    const a = strong[i]
    for (let j = i + 1; j < strong.length; j += Math.max(1, Math.floor(strong.length / 60))) {
      const d = strong[j] - a
      const n = Math.round(d / pitch)
      if (n < 1) continue
      const size = d / n
      if (Math.abs(size - pitch) > 1.1) continue
      let score = 0
      for (const x of strong) {
        const error = Math.abs(x - a - size * Math.round((x - a) / size))
        if (error < Math.max(1, size * 0.15)) score += strength[x] * (1 - error / size)
      }
      if (score > votes) {
        votes = score
        origin = a
        bestSize = size
      }
    }
  }
  pitch = bestSize
  for (let pass = 0; pass < 3; pass++) {
    let sx = 0,
      sy = 0,
      xx = 0,
      xy = 0,
      total = 0
    for (const x of strong) {
      const k = Math.round((x - origin) / pitch)
      if (Math.abs(x - origin - k * pitch) > Math.max(1.25, pitch * 0.21)) continue
      const v = strength[x]
      sx += v * k
      sy += v * x
      xx += v * k * k
      xy += v * x * k
      total += v
    }
    if (xx * total - sx * sx <= 0) return
    pitch = (xy * total - sx * sy) / (xx * total - sx * sx)
    origin = (sy - pitch * sx) / total
  }
  if (!Number.isFinite(pitch) || pitch < 3) return
  const tol = Math.max(1.2, pitch * 0.16)
  origin -= pitch * Math.floor((origin + tol) / pitch)
  const xs: number[] = []
  for (let x = origin; x < w + tol; x += pitch) {
    // Only snap to a supported local wall, keeping the lattice in blank areas.
    let best = x,
      weight = 0
    for (let i = Math.max(0, Math.ceil(x - tol)); i <= Math.min(w - 1, Math.floor(x + tol)); i++) {
      const score = strength[i] * (1 - (0.5 * Math.abs(x - i)) / tol)
      if (strength[i] >= threshold && score > weight) {
        best = i
        weight = score
      }
    }
    xs.push(Math.max(0, Math.min(w, best + 0.5)))
  }
  const runs = walls.map((wall, r) => {
    const borders = xs.map((x) => {
      for (let i = Math.max(0, Math.floor(x - tol)); i <= Math.min(w - 1, Math.ceil(x + tol) - 1); i++)
        if (wall[i] >= 21) return true
      return false
    })
    const result: Run[] = []
    let active: Run | undefined
    for (let i = 0; i + 1 < xs.length; i++) {
      // Two walls alone could be the opposite sides of a one-cell gap.
      const a = xs[i],
        b = xs[i + 1]
      let supported = 0,
        both = 0,
        samples = 0
      for (let j = Math.floor(a + pitch * 0.22); j < b - pitch * 0.22; j++) {
        let matches = 0
        for (const edge of [r, r + 1]) {
          let best = 0
          const pos = edge * step
          for (let y = Math.max(0, Math.floor(pos - 1.5)); y < Math.min(h, pos + 1.5); y++)
            best = Math.max(best, ink(j, y))
          if (best >= 20) matches++
        }
        if (matches) supported++
        if (matches === 2) both++
        samples++
      }
      const left = borders[i],
        right = borders[i + 1]
      const outer = r === 0 || r === rows - 1
      if (
        (left && right && supported >= samples * 0.45 && (outer || both >= samples * 0.35)) ||
        ((left || right) && both >= samples * 0.85)
      ) {
        if (!active) {
          active = { left: a / w, right: b / w, cells: 0 }
          result.push(active)
        }
        active.cells++
        active.right = b / w
      } else active = undefined
    }
    return result
  })
  return runs.some((row) => row.length) ? runs : undefined
}
