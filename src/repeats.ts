// Inclusive, one-based pattern rows. A pass count always includes the first pass.
export type RepeatRange = { from: number; to: number }
export type RepeatBlock = RepeatRange & { times: number; last?: number }
export type RepeatSpec = {
  rows: number
  times: number
  repeatRange?: RepeatRange // legacy single range, using times and links.last
  repeatRanges?: RepeatBlock[]
  links?: { last?: number }
}

export function partialRanges(s: RepeatSpec): RepeatBlock[] {
  if (s.repeatRanges) return s.repeatRanges
  return s.repeatRange ? [{ ...s.repeatRange, times: s.times, last: s.links?.last }] : []
}

export function hasPartial(s: RepeatSpec) {
  return !!(s.repeatRange || s.repeatRanges?.length)
}

export const blockLength = ({ from, to, times, last = to }: RepeatBlock) =>
  (to - from + 1) * times - (to - last)

// A gap is worked once. Keep only the ranges, never a row array proportional to total.
export function repeatPlan(s: RepeatSpec) {
  const blocks = partialRanges(s)
  const total = blocks.length
    ? blocks.reduce((n, b) => n + blockLength(b) - (b.to - b.from + 1), s.rows)
    : s.rows * (s.times - 1) + (s.links?.last ?? s.rows)
  return { blocks, total }
}

const positive = (v: number) => Number.isInteger(v) && v >= 1 && v <= 99999

export function validRepeat(s: RepeatSpec) {
  if (!positive(s.rows) || !positive(s.times) || s.repeatRange === null) return false
  if (
    s.repeatRanges !== undefined &&
    (!Array.isArray(s.repeatRanges) ||
      !s.repeatRanges.length ||
      s.repeatRanges.length > s.rows ||
      s.repeatRange !== undefined ||
      s.times !== 1 ||
      s.links?.last !== undefined)
  )
    return false
  let previous = 0
  for (const b of partialRanges(s)) {
    if (
      !b ||
      !positive(b.from) ||
      !positive(b.to) ||
      !positive(b.times) ||
      (s.repeatRanges && b.times < 2) ||
      b.from <= previous ||
      b.from > b.to ||
      b.to > s.rows ||
      (b.last !== undefined && (!positive(b.last) || b.last < b.from || b.last > b.to))
    )
      return false
    previous = b.to
  }
  if (s.links?.last !== undefined && (!positive(s.links.last) || s.links.last > s.rows)) return false
  return repeatPlan(s).total <= 999999
}

export function repeatSegments(s: RepeatSpec) {
  const blocks = partialRanges(s)
  if (!blocks.length) return [{ from: 1, to: s.rows, times: s.times, last: s.links?.last }]
  const segments: RepeatBlock[] = []
  let from = 1
  for (const b of blocks) {
    if (b.from > from) segments.push({ from, to: b.from - 1, times: 1 })
    segments.push(b)
    from = b.to + 1
  }
  if (from <= s.rows) segments.push({ from, to: s.rows, times: 1 })
  return segments
}

export function repeatStep(s: RepeatSpec, done: number) {
  const { blocks, total } = repeatPlan(s)
  let offset = Math.min(done, total - 1)
  let next = 1
  const once = (phase: 'before' | 'between' | 'after') => ({
    source: next + offset,
    pass: 0,
    times: 1,
    phase,
    finalBlock: false,
  })
  const ranges = blocks.length ? blocks : [{ from: 1, to: s.rows, times: s.times, last: s.links?.last }]
  for (const b of ranges) {
    if (offset < b.from - next) return once(next === 1 ? 'before' : 'between')
    offset -= b.from - next
    const length = blockLength(b)
    if (offset < length) {
      const width = b.to - b.from + 1
      return {
        source: b.from + (offset % width),
        pass: 1 + Math.floor(offset / width),
        times: b.times,
        phase: 'repeat' as const,
        finalBlock: b === ranges.at(-1),
      }
    }
    offset -= length
    next = b.to + 1
  }
  return once('after')
}
