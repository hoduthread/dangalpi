import type { Point, Region } from './model.ts'
import { partialRanges } from './repeats.ts'
import { regroupTasks, schedulePatternTasks } from './patternTasks.ts'

export const writtenMode = (mode: number) => mode === 0 || mode === 2 || mode === 3

// Keep the original printed lines only when some boundaries are joined.
// Readers and older backups continue to use one band per knitting row.
export function sourceLines(r: Region): Point[] {
  if (r.links || !writtenMode(r.mode)) return []
  if (r.sourceBands) return r.sourceBands
  if (r.bands.length) return r.bands.length === r.rows ? r.bands : []
  if (!Number.isInteger(r.rows) || r.rows < 2 || r.rows > 200) return []
  const [, y, , h] = r.rect
  return Array.from({ length: r.rows }, (_, i) => [y + (h * i) / r.rows, y + (h * (i + 1)) / r.rows])
}

export function validLineGroups(r: Region) {
  const source = r.sourceBands
  if (source === undefined) return true
  if (
    !Array.isArray(source) ||
    source.length > 99999 ||
    source.length <= r.rows ||
    r.links ||
    !writtenMode(r.mode) ||
    r.bands.length !== r.rows
  )
    return false
  let row = 0
  let start = true
  for (const [i, pair] of source.entries()) {
    const band = r.bands[row]
    if (
      !band ||
      !Array.isArray(pair) ||
      pair.length !== 2 ||
      !pair.every(Number.isFinite) ||
      pair[0] < r.rect[1] - 0.0001 ||
      pair[1] > r.rect[1] + r.rect[3] + 0.0001 ||
      pair[0] >= pair[1] ||
      (i > 0 && (pair[0] <= source[i - 1][0] || pair[1] <= source[i - 1][1])) ||
      (start && pair[0] !== band[0]) ||
      pair[1] > band[1]
    )
      return false
    start = pair[1] === band[1]
    if (start) row++
  }
  return row === r.rows
}

export function lineRows(r: Region, lines: Point[]) {
  let row = 1
  return lines.map(([, end]) => {
    const n = row
    if (!r.sourceBands || end === r.bands[row - 1][1]) row++
    return n
  })
}

export function canJoin(r: Region, row: number) {
  // A line printed once and a line inside a repeat cannot form one row.
  return !partialRanges(r).some((b) => b.from === row + 1 || b.to === row || b.last === row)
}

// Insert a missing printed boundary. Start with the two halves grouped so
// unjoining them uses exactly the same row/repeat remapping as a normal split.
export function splitLine(r: Region, index: number) {
  if (r.links || !writtenMode(r.mode)) return
  const [, y, , h] = r.rect
  const lines: Point[] = r.rows === 1 && !r.bands.length ? [[y, y + h]] : sourceLines(r)
  if (!lines[index] || lines.length >= 99999) return
  const [a, b] = lines[index]
  const mid = (a + b) / 2
  if (mid <= a || mid >= b) return
  const sourceBands = lines.slice()
  sourceBands.splice(index, 1, [a, mid], [mid, b])
  const counters = r.counters.map((t) =>
    t.pattern?.line !== undefined && t.pattern.line > index
      ? { ...t, pattern: { ...t.pattern, line: t.pattern.line + 1 } }
      : t,
  )
  return toggleBoundary({ ...r, counters, sourceBands, bands: r.bands.length ? r.bands : lines }, index)
}

export function toggleBoundary(r: Region, index: number): Partial<Region> | undefined {
  const lines = sourceLines(r)
  if (!Number.isInteger(index) || index < 0 || index >= lines.length - 1) return
  const numbers = lineRows(r, lines)
  const row = numbers[index]
  const split = row === numbers[index + 1]
  if (!split && !canJoin(r, row)) return
  const bands: Point[] = []
  let start = lines[0][0]
  for (let i = 0; i < lines.length; i++) {
    const joined = i === index ? !split : numbers[i] === numbers[i + 1]
    if (joined) continue
    bands.push([start, lines[i][1]])
    start = lines[i + 1]?.[0]
  }
  // On split the first line remains at the original row, the end of the row moves down.
  const shift = (n: number, end = false) =>
    n + (n > row || (end && split && n === row) ? (split ? 1 : -1) : 0)
  const ranges = partialRanges(r).map((b) => ({
    ...b,
    from: shift(b.from),
    to: shift(b.to, true),
    last: b.last === undefined ? undefined : shift(b.last, true),
  }))
  const patch: Partial<Region> = {
    rows: bands.length,
    bands,
    cursor: 0,
    sourceBands: bands.length === lines.length ? undefined : lines,
    ...(r.repeatRange
      ? { repeatRange: { from: ranges[0].from, to: ranges[0].to } }
      : r.repeatRanges
        ? { repeatRanges: ranges }
        : {}),
  }
  if (r.counters.some((t) => t.pattern)) {
    const next = { ...r, ...patch }
    next.counters = regroupTasks(r, numbers, lineRows(next, lines))
    patch.counters = schedulePatternTasks(next).counters
  }
  return patch
}
