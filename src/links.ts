import type { Box, Region } from './model.ts'

// Each rectangle is relative to the selected passage. A repeat is indexed by
// knitting order, so the rectangles need not be sorted or even distinct.
export type Links = {
  rows: Box[]
  last?: number
  partner?: { page: number; rect: Box; rows: Box[] }
}

export function inPassage([x, y, w, h]: Box, [left, top, width, height]: Box): Box {
  return [x + w * left, y + h * top, w * width, h * height]
}
export function validBox(x: Box) {
  return (
    Array.isArray(x) &&
    x.length === 4 &&
    x.every((v) => Number.isFinite(v) && v >= 0) &&
    x[2] > 0 &&
    x[3] > 0 &&
    x[0] + x[2] <= 1.0001 &&
    x[1] + x[3] <= 1.0001
  )
}
export function validLinks(r: Region) {
  const links = r.links
  if (links === undefined) return true
  const valid = (rows: Box[]) => Array.isArray(rows) && rows.length === r.rows && rows.every(validBox)
  if (!links || ![0, 2, 3].includes(r.mode) || !valid(links.rows)) return false
  const { partner, last } = links
  if (last !== undefined && (!Number.isInteger(last) || last < 1 || last > r.rows || r.times < 2))
    return false
  return (
    partner === undefined ||
    (!!partner &&
      Number.isInteger(partner.page) &&
      partner.page >= 0 &&
      validBox(partner.rect) &&
      valid(partner.rows))
  )
}

// Accept lists and inclusive ranges without interpreting the written instructions.
export function parseRows(input: string, count: number): number[] {
  if (!Number.isInteger(count) || count < 1 || count > 99999) return []
  const rows = new Set<number>()
  for (const token of input.normalize('NFKC').trim().split(/[,、]/)) {
    const match = token.trim().match(/^(\d+)(?:\s*[-~–—]\s*(\d+))?$/)
    if (!match) return []
    const a = Number(match[1]),
      b = Number(match[2] ?? a)
    if (a < 1 || a > b || b > count) return []
    for (let n = a; n <= b; n++) {
      if (rows.has(n)) return []
      rows.add(n)
    }
  }
  return [...rows]
}
