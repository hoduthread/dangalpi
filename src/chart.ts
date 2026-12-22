import type { Book, Region } from './model.ts'
import { pathFlip } from './chartPath.ts'

export type Across = {
  stitches: number
  repeats: number
  // Some patterns print just one copy of a motif, regardless of the number to knit.
  single: boolean
  // A motif selected inside a wider chart, in normalized, rectified coordinates.
  span?: [number, number]
}

export function validAcross(a: Across) {
  return (
    !!a &&
    typeof a.single === 'boolean' &&
    (a.span === undefined ||
      (a.single &&
        Array.isArray(a.span) &&
        a.span.length === 2 &&
        a.span.every(Number.isFinite) &&
        a.span[0] >= 0 &&
        a.span[1] <= 1 &&
        a.span[0] < a.span[1])) &&
    [a.stitches, a.repeats].every((n) => Number.isInteger(n) && n >= 1 && n <= 99999) &&
    a.stitches * a.repeats <= 99999
  )
}

// Use rows actually worked, even when a chart with an odd row count wraps.
export function chartDirection(r: Region) {
  if (r.mode !== 5 || !r.face) return null
  const rightToLeft = r.face === 3 || (r.done + r.face) % 2 === 1
  return (rightToLeft !== !!r.reverseChart) !== pathFlip(r) ? 'rtl' : 'ltr'
}

// Region.cursor is a line index in manual mode and the number of stitches
// completed in this row in chart mode. Both are part of existing log snapshots.
export function acrossProgress(r: Region) {
  const a = r.across
  if (r.mode !== 5 || !a || !validAcross(a)) return null
  const total = a.stitches * a.repeats
  const done = r.cursor
  const finished = done === total
  const repeat = Math.min(a.repeats - 1, Math.floor(done / a.stitches))
  const width = a.span ? a.span[1] - a.span[0] : a.single ? 1 : 1 / a.repeats
  const rtl = chartDirection(r) === 'rtl'
  const left = a.single ? (a.span?.[0] ?? 0) : (rtl ? a.repeats - repeat - 1 : repeat) * width
  const cell = width / a.stitches
  const next = finished ? a.stitches - 1 : done - repeat * a.stitches
  const x = left + (rtl ? a.stitches - 1 - next : next) * cell
  return { done, total, finished, repeat, left, width, cell, x }
}

export function countAcross(r: Region, step: 1 | -1, byRepeat: boolean) {
  const p = acrossProgress(r)
  if (!p || !r.across) return
  const amount = byRepeat ? r.across.stitches : 1
  const next = p.done + amount * step
  if (next >= 0 && next <= p.total) r.cursor = next
}

export function setChartRow(r: Region, done: number) {
  if (r.mode === 5 && r.done !== done) r.cursor = 0
  if (r.done !== done) r.counters.forEach((t) => delete t.count)
  r.done = done
}

export function restoreCounts(r: Region, counts?: [number, number][]) {
  r.counters.forEach((t) => delete t.count)
  for (const [i, n] of counts ?? []) {
    const task = r.counters[i]
    if (task?.within && task.within >= n) task.count = n
  }
}

export function undoChartRow(b: Book, r: Region) {
  setChartRow(r, r.done - 1)
  if ((r.mode !== 5 || !r.across) && !r.counters.some((t) => t.within)) return
  // track() saves a point just before advancing if any part of the row changed.
  const previous = b.log?.findLast((e) => {
    const p = e.point
    return p && 'rows' in p && p.index === b.index && p.rows[b.index]?.[0] === r.done
  })?.point
  if (previous && 'rows' in previous) {
    if (r.mode === 5 && r.across) r.cursor = previous.rows[b.index][1]
    restoreCounts(r, previous.counts)
  }
}
