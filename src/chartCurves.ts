import { gridMap } from './chartGeometry.ts'
import type { Point } from './model.ts'
import { validCurves } from './rowEdges.ts'

const median = (a: number[]) => a.sort((a, b) => a - b)[a.length >> 1]
type Seed = { seed: number[]; xAt: (y: number) => number; score: number; xt: number; xb: number }

// Find a nearly continuous run of horizontal rules. A bent page may put
// the middle of its top and bottom several pitches away from the chord.
function candidates(
  points: Point[],
  rows: number,
  strength: (x: number, y: number, r: number) => number,
  color: boolean,
  vertical = false,
) {
  const found: Seed[] = []
  const [tl, tr, br, bl] = points
  const parts = vertical ? 101 : 26
  for (let j = 1; j < parts; j++) {
    const u = j / parts
    const xt = tl[0] + (tr[0] - tl[0]) * u,
      xb = vertical ? xt : bl[0] + (br[0] - bl[0]) * u
    const bottomU = vertical ? (xb - bl[0]) / (br[0] - bl[0]) : u
    if (bottomU < 0 || bottomU > 1) continue
    const yt = tl[1] + (tr[1] - tl[1]) * u,
      yb = bl[1] + (br[1] - bl[1]) * bottomU
    const xAt = (y: number) => xt + ((xb - xt) * (y - yt)) / (yb - yt)
    const pitch = (yb - yt) / rows,
      margin = Math.min(4, 0.09 * rows + 0.5) * pitch
    let sum = 0,
      mass = 0
    const peaks: number[] = []
    for (let y = Math.floor(yt - margin); y <= yb + margin; y++) {
      const a = strength(xAt(y), y, color ? 44 : 13)
      if (a >= (color ? 6 : 12)) {
        sum += y * a
        mass += a
      } else if (mass) {
        peaks.push(sum / mass)
        sum = mass = 0
      }
    }
    for (let start = 0; start < peaks.length && peaks[start] < yt + margin; start++) {
      const seed = [peaks[start]]
      let skip = 0,
        error = 0
      for (let k = start + 1; k < peaks.length && seed.length <= rows; k++) {
        const y = peaks[k],
          d = (y - seed[seed.length - 1]) / pitch
        if (d < 0.77) continue
        if (d > 1.23) {
          if (d < 1.72 || d > 2.28 || skip >= Math.floor(rows / 12) || seed.length === rows) break
          skip++
          seed.push((y + seed[seed.length - 1]) / 2)
        }
        error += Math.abs(d - Math.round(d))
        seed.push(y)
      }
      if (seed.length !== rows + 1 || Math.abs(seed[rows] - yb) > margin) continue
      const score =
        (Math.abs(seed[0] - yt) + Math.abs(seed[rows] - yb)) / pitch + skip * 0.45 + (error * 8) / rows
      found.push({ seed, xAt, score, xt, xb })
    }
  }
  return found.sort((a, b) => a.score - b.score)
}

export function fitCurves(
  image: Pick<ImageData, 'width' | 'height' | 'data'>,
  points: Point[],
  rows: number,
) {
  const { width: w, height: h, data } = image
  if (!Number.isInteger(rows) || rows < 4 || rows > 500 || w * h > 18000000) return
  const corners = points.map(([x, y]): Point => [x * w, y * h])
  const [tl, tr, br, bl] = corners
  const left = Math.min(tl[0], bl[0]),
    right = Math.max(tr[0], br[0])
  const pitch = (bl[1] + br[1] - tl[1] - tr[1]) / (2 * rows)
  if (pitch < 13 || right - left < 80) return
  const map = gridMap(points)
  const signal = new Uint8Array(w * h)
  function strength(x: number, y: number, r: number) {
    const j = Math.round(x)
    if (y < 0 || y >= h || j - r < 0 || j + r >= w) return 0
    let sum = 0
    for (let i = y * w + j - r, end = i + 2 * r; i <= end; i++) sum += signal[i]
    return sum / (2 * r + 1)
  }
  for (const color of [false, true]) {
    // Look for thin dark rules or a fill transition. With faint colourwork,
    // also pick up light rules on dark yarn in any one of the RGB channels.
    for (let i = w * 6; i < w * (h - 6); i++) {
      let best = 0
      for (let j = 4 * i + (color ? 0 : 1); j < 4 * i + (color ? 3 : 2); j++) {
        const a = data[j - 24 * w],
          b = data[j + 24 * w],
          v = data[j]
        best = Math.max(
          best,
          Math.min(a, b) - v - 6,
          color ? v - Math.max(a, b) - 9 : 0,
          Math.abs(data[j - 8 * w] - data[j + 8 * w]) * 0.68 - 10,
        )
      }
      signal[i] = Math.min(100, best)
    }
    let options = candidates(corners, rows, strength, color)
    if (!options.length) options = candidates(corners, rows, strength, color, true)
    const narrow = right - left < 14 * pitch
    if (narrow) {
      const middle = options.filter((o) => Math.abs((o.xt - tl[0]) / (tr[0] - tl[0]) - 0.5) < 0.25)
      if (middle.length) options = middle
    }
    let best: number[][] | undefined,
      loss = Infinity
    for (const { seed, xAt, xt, xb, score } of options.slice(0, 4)) {
      if (narrow) {
        const u = (xt - tl[0]) / (tr[0] - tl[0])
        const yb = bl[1] + (br[1] - bl[1]) * u
        const predicted = 2 * seed[rows - 1] - seed[rows - 2]
        if (Math.abs(yb - predicted) < Math.abs(seed[rows] - predicted)) seed[rows] = yb
        // Solid vertical stripes can hide entire sections on narrow charts.
        // Use the selected ends and measured central rule to bridge them.
        const center = seed.map((y) => map.inverse([xAt(y) / w, y / h]))
        const cols = Array.from({ length: 13 }, (_, j) =>
          center.map(([x0, y0]) => {
            const v = (y0 - center[0][1]) / (center[rows][1] - center[0][1])
            const arc = ((j / 12) * (1 - j / 12)) / (x0 * (1 - x0))
            return Math.round((v + (y0 - v) * arc) * 1e6) / 1e6
          }),
        )
        if (validCurves(cols, rows)) return cols
        continue
      }
      const step = 10,
        columns = [{ x: 0, ys: seed.slice() }]
      for (const direction of [-1, 1]) {
        let prev = seed,
          drift = seed.map(() => 0)
        for (
          let offset = direction * step;
          direction < 0
            ? Math.max(xt, xb) + offset >= left - step
            : Math.min(xt, xb) + offset <= right + step;
          offset += step * direction
        ) {
          const moves = prev.map((v, i) => {
            const y0 = v + drift[i]
            const x = xAt(v) + offset
            let peak = 0,
              loc = 0
            const radius = Math.round(pitch * 0.29)
            for (let y = Math.round(y0) - radius; y <= Math.round(y0) + radius; y++) {
              let a = strength(x, y, 7) + 0.55 * (strength(x, y - 1, 7) + strength(x, y + 1, 7))
              a *= 1 - 0.4 * ((y - y0) / radius) ** 2
              if (a > peak) {
                peak = a
                loc = y
              }
            }
            if (peak < (color ? 12 : 18)) return NaN
            let mass = 0,
              pos = 0
            for (let d = -2; d <= 2; d++) {
              const weight = strength(x, loc + d, 7)
              mass += weight
              pos += weight * d
            }
            return loc + pos / mass - v
          })
          let common = median(moves.filter(Number.isFinite)) || 0
          const rough = prev.map((v, i) => {
            let local = median(moves.slice(Math.max(0, i - 5), i + 6).filter(Number.isFinite)) ?? common
            let move = Math.abs(moves[i] - local) < 2.6 ? 0.75 * moves[i] + 0.25 * local : local
            drift[i] = 0.45 * drift[i] + 0.55 * move
            return v + move
          })
          // Adjacent rules on the page bend together. Reject isolated jumps to symbols.
          const ys = rough.map((y, i) => {
            const a = Math.max(0, Math.min(i - 5, seed.length - 11)),
              b = Math.min(seed.length, a + 11)
            const disp = (j: number) => rough[j] - seed[j]
            const gap = Math.floor((b - a) / 2)
            const slopes = []
            for (let j = a; j + gap < b; j++) slopes.push((disp(j + gap) - disp(j)) / gap)
            const slope = median(slopes)
            let shift = median(rough.slice(a, b).map((v, j) => v - seed[a + j] + (i - j - a) * slope))
            let predicted = seed[i] + shift
            const nextY = Math.abs(predicted - y) < 2.8 ? 0.55 * y + 0.45 * predicted : predicted
            drift[i] = 0.5 * drift[i] + 0.5 * (nextY - prev[i])
            return nextY
          })
          prev = ys
          const col = { x: offset, ys }
          if (direction < 0) columns.unshift(col)
          else columns.push(col)
        }
      }

      // Intersect each traced boundary with equally spaced projective columns.
      // Storing this small mesh keeps taps, crop previews and rotated pages aligned.
      const count = Math.max(8, Math.min(48, Math.round((right - left) / 36)))
      const cols = Array.from({ length: count + 1 }, () => [] as number[])
      for (let i = 0; i <= rows; i++) {
        const line = columns.map(({ x, ys }) => map.inverse([(xAt(ys[i]) + x) / w, ys[i] / h]))
        let k = 1
        for (let j = 0; j <= count; j++) {
          const u = j / count
          while (k < line.length - 1 && line[k][0] < u) k++
          const [a, b] = line[k - 1],
            [c, d] = line[k]
          const v = b + ((d - b) * (u - a)) / (c - a)
          cols[j].push(Math.round(v * 1e6) / 1e6)
        }
      }
      if (!validCurves(cols, rows)) continue
      const ends = [cols[0], cols[count]].flatMap((c) => [Math.abs(c[0]), Math.abs(c[rows] - 1)])
      const err = ends.reduce((a, b) => a + b) * rows
      if (err > 4 || Math.max(...ends) * rows > 1.8) continue
      const cost = err + score * 0.12
      if (cost < loss) {
        best = cols
        loss = cost
      }
      if (cost < 0.45) break
    }
    if (best) return best
  }
}
