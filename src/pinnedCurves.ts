import { validCurves } from './rowEdges.ts'
import { curvesInView } from './chartGeometry.ts'
import type { Point } from './model.ts'

// Constrained quartic. The three basis functions vanish at both ends.
// Fit the whole line so a number next to the grid can't bend just its tip.
function smoothRow(ys: number[]) {
  const last = ys.length - 1
  const base = (j: number) => ys[0] + ((ys[last] - ys[0]) * j) / last
  const basis = ys.map((_, j) => {
    const t = (2 * j) / last - 1,
      b = 1 - t * t
    return [b, b * t, b * t * t]
  })
  const m = [
    [0.001, 0, 0, 0],
    [0, 0.003, 0, 0],
    [0, 0, 0.01, 0],
  ]
  for (let j = 1; j < last; j++) {
    const b = basis[j]
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) m[r][c] += b[r] * b[c]
      m[r][3] += b[r] * (ys[j] - base(j))
    }
  }
  for (let i = 0; i < 3; i++) {
    const pivot = m[i][i]
    for (let c = i; c <= 3; c++) m[i][c] /= pivot
    for (let r = 0; r < 3; r++)
      if (r !== i) {
        const factor = m[r][i]
        for (let c = i; c <= 3; c++) m[r][c] -= factor * m[i][c]
      }
  }
  return ys.map((y, j) =>
    j === 0 || j === last ? y : base(j) + basis[j].reduce((s, b, i) => s + b * m[i][3], 0),
  )
}

// fitCurves returns measured boundaries in the quadrilateral's projective
// coordinates. Remove the side drift so the four handles remain authoritative.
export function pinnedCurves(points: Point[], rows: number, curves?: number[][]) {
  if (!curves || !validCurves(curves, rows)) return
  const end = curves.length - 1
  const delta = (i: number, k: number) => curves[i][0] * (1 - k / rows) + ((curves[i][rows] - 1) * k) / rows
  const anchored = curves.map((col, j) =>
    col.map((v, k) => {
      if ((j === 0 || j === end) && (k === 0 || k === rows)) return k / rows
      return v - delta(0, k) * (1 - j / end) - (delta(end, k) * j) / end
    }),
  )
  const out = anchored.map(() => [] as number[])
  for (let k = 0; k <= rows; k++) {
    const measured = anchored.map((col) => col[k])
    const smooth = smoothRow(measured)
    // Keep local bends on strongly curled pages when one polynomial cannot
    // represent them. Apply a symmetric filter with fixed boundary values.
    const local = measured.some((v, j) => Math.abs(v - smooth[j]) * rows > 0.28)
    for (let j = 0; j <= end; j++) {
      out[j].push(
        local && j > 0 && j < end ? (measured[j - 1] + 2 * measured[j] + measured[j + 1]) / 4 : smooth[j],
      )
    }
  }
  for (const candidate of [out, anchored])
    if (validCurves(candidate, rows) && curvesInView(points, candidate)) return candidate
}
