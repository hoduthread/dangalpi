import type { Run } from './chartPath.ts'

// Estimate column pitch from long vertical strokes. Symbols alone are never
// enough to establish a stitch: they must sit inside a ruled span.
function lattice(image: ImageData, rows: number) {
  const { width: w, height: h, data } = image
  const step = h / rows
  if (!Number.isInteger(rows) || rows < 1 || rows > 500 || step < 4 || w < 14) return
  const ink = (x: number, y: number) => {
    const i = (y * w + x) * 4
    return 255 - ((data[i] + data[i + 1] * 2 + data[i + 2]) >> 2)
  }
  // A printed line is darker than the paper on either side. An absolute ink
  // threshold also counts grey no-stitch areas and shadows as solid lines.
  const gap = Math.max(2, Math.round(step * 0.2))
  const strength = new Float32Array(w)
  const walls: Uint8Array[] = []
  for (let r = 0; r < rows; r++) {
    const row = new Uint8Array(w)
    for (let x = 0; x < w; x++) {
      let hits = 0,
        sum = 0
      const top = Math.round((r + 0.15) * step),
        bottom = Math.round((r + 0.85) * step)
      for (let y = top; y < bottom; y++) {
        const bg = Math.max(x >= gap ? ink(x - gap, y) : 0, x + gap < w ? ink(x + gap, y) : 0)
        const contrast = ink(x, y) - bg
        if (contrast >= 18) {
          hits++
          sum += contrast
        }
      }
      if (hits >= (bottom - top) * 0.48) row[x] = sum / hits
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
  const tol = Math.max(1.2, pitch * 0.32)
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
  return { xs, pitch, ink, walls, step, gap, tol }
}

// Count the entire chart, including unprinted gaps between separate runs.
// Reject partial cells at the crop edges instead of numbering a shifted grid.
export function detectColumns(image: ImageData, rows: number) {
  const grid = lattice(image, rows)
  if (!grid) return
  const { xs, pitch, tol } = grid
  const count = xs.length - 1
  if (
    count >= 2 &&
    xs[0] <= tol &&
    image.width - xs[count] <= tol &&
    Math.abs(image.width / pitch - count) < 0.45
  )
    return count
}

export function detectRuns(image: ImageData, rows: number): Run[][] | undefined {
  const grid = lattice(image, rows)
  if (!grid) return
  const { xs, pitch, ink, walls, step, gap, tol } = grid
  const { width: w, height: h } = image
  // Search around each expected boundary separately. A photographed grid
  // may bend by several pixels across a row, even after perspective fitting.
  function rail(a: number, b: number, edge: number) {
    const start = Math.floor(a + (b - a) * 0.18)
    const end = Math.ceil(b - (b - a) * 0.18)
    const pos = edge * step
    const radius = Math.max(1.5, step * 0.29)
    for (let y = Math.max(0, Math.floor(pos - radius)); y < Math.min(h, pos + radius); y++) {
      let count = 0
      for (let x = start; x < end; x++) {
        const bg = Math.max(y >= gap ? ink(x, y - gap) : 0, y + gap < h ? ink(x, y + gap) : 0)
        if (ink(x, y) - bg >= 17) count++
      }
      if (count >= (end - start) * 0.58) return true
    }
    return false
  }
  const rails = Array.from({ length: rows + 1 }, (_, r) => xs.slice(1).map((b, i) => rail(xs[i], b, r)))
  const runs = walls.map((wall, r) => {
    const borders = xs.map((x) => {
      for (let i = Math.max(0, Math.floor(x - tol)); i <= Math.min(w - 1, Math.ceil(x + tol) - 1); i++)
        if (wall[i] >= 21) return true
      return false
    })
    // Cables and decreases can replace several interior dividers with one
    // symbol. Require two real end walls, continuous rules and a marking
    // spanning the interior. Never bridge an unprinted gap between branches.
    const cells = xs
      .slice(1)
      .map(
        (_, i) =>
          borders[i] &&
          borders[i + 1] &&
          ((rails[r][i] && rails[r + 1][i]) || (r === 0 && rails[1][i]) || (r === rows - 1 && rails[r][i])),
      )
    let first = -1
    for (let i = 0; i < xs.length; i++) {
      if (!borders[i]) continue
      if (first >= 0 && i - first >= 2 && i - first <= 12) {
        let ruled = true
        for (let j = first; j < i; j++) {
          if (!rails[r][j] || !rails[r + 1][j]) ruled = false
        }
        if (ruled) {
          let marked = 0
          const start = Math.ceil(xs[first] + pitch * 0.2),
            end = Math.floor(xs[i] - pitch * 0.2)
          for (let x = start; x < end; x++) {
            let lo = 255,
              hi = 0
            for (let y = Math.round((r + 0.2) * step); y < Math.round((r + 0.8) * step); y++) {
              const v = ink(x, y)
              lo = Math.min(lo, v)
              hi = Math.max(hi, v)
            }
            if (hi - lo >= 32) marked++
          }
          if (marked >= (end - start) * 0.38) cells.fill(true, first, i)
        }
      }
      first = i
    }
    const result: Run[] = []
    let active: Run | undefined
    for (let i = 0; i + 1 < xs.length; i++) {
      const a = xs[i],
        b = xs[i + 1]
      if (cells[i]) {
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
