import type { Bookmark, Box, Point, Region } from './model.ts'
import { projection, validCorners } from './photoScan.ts'
import {
  rowPosition,
  rowFraction,
  validEdges,
  validCurves,
  curvedPosition,
  curvedFraction,
} from './rowEdges.ts'

// Keep the original drag rectangle so reset, switching modes and cancelling a draft are lossless.
// Saved corners are page coordinates. A small margin lets handles reach beyond the initial drag.
export function chartView([x, y, w, h]: Box): Box {
  // A sloping, shallow band can extend past both ends of the selected diagonal.
  const marginY = Math.max(h * 0.12, Math.min(h * 0.5, w * 0.2))
  const left = Math.max(0, x - w * 0.12),
    top = Math.max(0, y - marginY)
  return [left, top, Math.min(1, x + w * 1.12) - left, Math.min(1, y + h + marginY) - top]
}
export function cornersOf([x, y, w, h]: Box): Point[] {
  return [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ]
}
export function inView([x, y, w, h]: Box, points: Point[]): Point[] {
  return points.map(([a, b]) => [(a - x) / w, (b - y) / h])
}
export function fromView([x, y, w, h]: Box, points: Point[]): Point[] {
  return points.map(([a, b]) => [Math.min(1, x + a * w), Math.min(1, y + b * h)])
}
export function turnPoint([x, y]: Point, turn: number): Point {
  switch (((turn % 4) + 4) % 4) {
    case 1:
      return [1 - y, x]
    case 2:
      return [1 - x, 1 - y]
    case 3:
      return [y, 1 - x]
    default:
      return [x, y]
  }
}
export function turnBox(box: Box, turn: number): Box {
  return turn ? bounds(cornersOf(box).map((p) => turnPoint(p, turn))) : box
}
export function validGrid(points: Point[]) {
  if (!validCorners(points)) return false
  const [a, b, c, d] = points
  return b[0] - a[0] > 0.12 && c[0] - d[0] > 0.12 && d[1] - a[1] > 0.12 && c[1] - b[1] > 0.12
}
export function validChartCorners(r: Region) {
  if (
    r.chartColumns !== undefined &&
    (!Number.isInteger(r.chartColumns) || r.chartColumns < 1 || r.chartColumns > 99999)
  )
    return false
  if (r.hideChartGrid !== undefined && typeof r.hideChartGrid !== 'boolean') return false
  const p = r.chartCorners
  if (r.chartTurn !== undefined && (!p || ![0, 1, 2, 3].includes(r.chartTurn))) return false
  if (r.chartEdges !== undefined && (!p || !validEdges(r.chartEdges, r.rows))) return false
  if (r.chartCurves !== undefined && (!p || r.chartEdges || !validCurves(r.chartCurves, r.rows)))
    return false
  if (p === undefined) return true
  if (
    r.mode !== 5 ||
    !Array.isArray(p) ||
    p.length !== 4 ||
    !p.every(
      (pair) =>
        Array.isArray(pair) &&
        pair.length === 2 &&
        pair.every((v) => Number.isFinite(v) && v >= 0 && v <= 1),
    )
  )
    return false
  const local = inView(chartView(r.rect), p).map((q) => turnPoint(q, r.chartTurn ?? 0))
  // Allow roundoff when a handle is exactly on the crop boundary.
  return (
    local.every((pair) => pair.every((v) => v >= -1e-8 && v <= 1 + 1e-8)) &&
    validGrid(local.map(([x, y]) => [unit(x), unit(y)])) &&
    (!r.chartCurves || curvesInView(local, r.chartCurves))
  )
}
export const fitted = (r?: Region): r is Region & { chartCorners: Point[] } =>
  r?.mode === 5 && !!r.chartCorners
// The top and bottom can bow beyond the corners, but must stay on the source.
export function curvesInView(points: Point[], curves: number[][]) {
  return gridMap(points, undefined, curves)
    .area(0, 1)
    .every((pair) => pair.every((v) => v >= -1e-8 && v <= 1 + 1e-8))
}
const unit = (v: number) => Math.max(0, Math.min(v, 1))
export function bounds(points: Point[]): Box {
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1])
  const x = Math.min(...xs),
    y = Math.min(...ys)
  return [x, y, Math.max(...xs) - x, Math.max(...ys) - y]
}
export function gridMap(points: Point[], edges?: number[], curves?: number[][]) {
  const { ax, ay, bx, by, dx, dy, g, k } = projection(points, 1, 1)
  function at(u: number, v: number): Point {
    v = curves ? curvedPosition(u, v, curves) : rowPosition(v, edges)
    const z = 1 + g * u + k * v
    return [(ax + bx * u + dx * v) / z, (ay + by * u + dy * v) / z]
  }
  function inverse([x, y]: Point): Point {
    const a = bx - g * x,
      b = dx - k * x,
      c = by - g * y,
      d = dy - k * y
    const det = a * d - b * c
    if (Math.abs(det) < 1e-14) return [-1, -1]
    const u = ((x - ax) * d - (y - ay) * b) / det,
      v = ((y - ay) * a - (x - ax) * c) / det
    return [u, curves ? curvedFraction(u, v, curves) : rowFraction(v, edges)]
  }
  function rule(v: number, left = 0, right = 1) {
    const line = [at(left, v)]
    if (curves) {
      const n = curves.length - 1
      for (let j = Math.floor(left * n) + 1; j < right * n; j++) line.push(at(j / n, v))
    }
    line.push(at(right, v))
    return line
  }
  function area(start: number, end: number, left = 0, right = 1) {
    return rule(start, left, right).concat(rule(end, left, right).reverse())
  }
  return { at, inverse, area, rule }
}
export function gridContains(r: Region, p: Point) {
  if (fitted(r))
    return gridMap(r.chartCorners, r.chartEdges, r.chartCurves)
      .inverse(p)
      .every((v) => v >= -1e-9 && v <= 1 + 1e-9)
  const [x, y, w, h] = r.rect
  return p[0] >= x && p[0] <= x + w && p[1] >= y && p[1] <= y + h
}
export function gridBounds(r: Region, first = 0, last = r.rows): Box {
  return fitted(r)
    ? bounds(gridMap(r.chartCorners, r.chartEdges, r.chartCurves).area(first / r.rows, last / r.rows))
    : r.rect
}
// Pin rectangles stay compatible with older backups. Recover the column from its
// x position on the midline only if the saved bounds match an actual chart row.
export function gridPin(r: Region | undefined, pin: Bookmark | undefined) {
  if (!pin || !fitted(r)) return
  const map = gridMap(r.chartCorners, r.chartEdges, r.chartCurves)
  const [x, y, w, h] = pin.rect
  let i = Math.floor(map.inverse([x + w / 2, y + h / 2])[1] * r.rows)
  if (r.chartCurves) {
    // A bowed row's bounding-box centre can fall on a different row.
    i =
      Array.from({ length: r.rows }, (_, k) => k).find((k) =>
        bounds(map.area(k / r.rows, (k + 1) / r.rows)).every((v, j) => Math.abs(v - pin.rect[j]) < 1e-8),
      ) ?? -1
  }
  if (i < 0 || i >= r.rows) return
  const top = i / r.rows,
    bottom = (i + 1) / r.rows,
    mid = (top + bottom) / 2
  const row = map.area(top, bottom)
  if (!bounds(row).every((v, j) => Math.abs(v - pin.rect[j]) < 1e-8)) return
  const a = map.at(0, mid),
    b = map.at(1, mid)
  const f = unit((pin.x - a[0]) / (b[0] - a[0]))
  const u = pin.chartU ?? map.inverse([a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1])])[0]
  function contains(p: Point) {
    const [x, y] = map.inverse(p)
    return x >= 0 && x <= 1 && y >= top && y <= bottom
  }
  return { row, mid, map, u, contains, column: [map.at(u, 0), map.at(u, 1)], dot: map.at(u, bottom) }
}
