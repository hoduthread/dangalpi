import { clamp, type Point } from './model.ts'

export const lensSize = 112

// Work in viewport pixels, independently of the document zoom and page layout.
export function lensPosition([sx, sy]: Point, [x, y]: Point, width: number, height: number) {
  const radius = lensSize / 2
  const inset = radius + 8
  const offset = radius + 44
  const left = Math.min(sx, x),
    right = Math.max(sx, x)
  const top = Math.min(sy, y),
    bottom = Math.max(sy, y)
  // Small sideways movements during a vertical drag shouldn't flip the lens.
  const towardRight = Math.abs(x - sx) < 10 ? sx < width / 2 : x > sx
  const side = towardRight ? offset : -offset
  const candidates: Point[] = [
    [x + side, y - radius],
    [x, y - offset],
    [x, y + offset],
    [x - side, y - radius],
    [x + side, y + offset],
    [x - side, y + offset],
    // A small selection in a screen corner can block every nearby position.
    [x, top - offset],
    [x, bottom + offset],
    [left - offset, y],
    [right + offset, y],
    [(left + right) / 2, (top + bottom) / 2],
  ]
  let best = { left: 0, top: 0 }
  let clearance = -1
  for (const [cx, cy] of candidates) {
    const u = clamp(cx, inset, width - inset)
    const v = clamp(cy, inset, height - inset)
    if (Math.hypot(u - x, v - y) > 3 * offset) continue
    const position = { left: u - radius, top: v - radius }
    // Prefer a position completely outside the selection, with room for a finger.
    const gap = Math.hypot(u - clamp(u, left, right), v - clamp(v, top, bottom))
    if (gap >= radius + 24) return position
    // Near two screen edges the lens may have to sit inside a large selection.
    const distance = Math.hypot(
      Math.min(Math.abs(u - left), Math.abs(u - right)),
      Math.min(Math.abs(v - top), Math.abs(v - bottom)),
    )
    if (distance > clearance) {
      clearance = distance
      best = position
    }
  }
  return best
}
