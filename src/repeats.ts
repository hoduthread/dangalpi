// Inclusive, one-based pattern rows. A pass count always includes the first pass.
export type RepeatRange = { from: number; to: number }
export type RepeatBlock = RepeatRange & { times: number; last?: number }
export type RepeatSpec = {
  mode?: number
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

// The saved format stays flat. A parent precedes its children, and siblings
// never intersect. Compile a single pass without expanding large repeats.
export type Loop = RepeatBlock & {
  children: Loop[]
  width: number
  total: number
  offset: number
  depth: number
}
export const outerTimes = (s: RepeatSpec) => (s.repeatRange ? 1 : s.times)
export const orderBlocks = (a: RepeatBlock, b: RepeatBlock) => a.from - b.from || b.to - a.to
export function fitsRange(blocks: RepeatBlock[], from: number, to: number) {
  return blocks.every(
    (b) =>
      to < b.from ||
      from > b.to ||
      ((from !== b.from || to !== b.to) &&
        ((from <= b.from && to >= b.to) || (from >= b.from && to <= b.to))),
  )
}
const positive = (v: number) => Number.isInteger(v) && v >= 1 && v <= 99999

function loop(b: RepeatBlock, depth: number): Loop {
  return { ...b, depth, children: [], width: b.to - b.from + 1, total: 0, offset: 0 }
}
// A shortened pass stops after the requested row. At a child's end the
// whole child is complete, inside a child we stop in its first pass.
function through(q: Loop, last: number): number {
  let width = last - q.from + 1
  for (const b of q.children) {
    if (last < b.from) break
    if (last < b.to) return b.offset + through(b, last)
    width += b.total - (b.to - b.from + 1)
  }
  return width
}
function measure(q: Loop) {
  for (const b of q.children) {
    measure(b)
    b.offset = b.from - q.from + q.width - (q.to - q.from + 1)
    q.width += b.total - (b.to - b.from + 1)
  }
  q.total = q.width * (q.times - 1) + (q.last === undefined ? q.width : through(q, q.last))
}
export function repeatPlan(s: RepeatSpec) {
  const blocks = s.repeatRanges === undefined || Array.isArray(s.repeatRanges) ? partialRanges(s) : []
  const root = loop(
    { from: 1, to: s.rows, times: outerTimes(s), last: s.repeatRange ? undefined : s.links?.last },
    -1,
  )
  const stack = [root],
    nodes: Loop[] = []
  const invalid = () => ({ blocks, root, nodes, total: 0, valid: false })
  if (
    !positive(s.rows) ||
    !positive(s.times) ||
    s.repeatRange === null ||
    (s.repeatRanges !== undefined &&
      (!Array.isArray(s.repeatRanges) ||
        !blocks.length ||
        s.repeatRange !== undefined ||
        blocks.length > 2 * s.rows - 1)) ||
    (root.last !== undefined && (!positive(root.last) || root.last > s.rows || root.times < 2))
  )
    return invalid()
  for (const b of blocks) {
    if (
      !b ||
      !positive(b.from) ||
      !positive(b.to) ||
      b.from > b.to ||
      b.to > s.rows ||
      !positive(b.times) ||
      (s.repeatRanges && b.times < 2) ||
      (b.last !== undefined && (!positive(b.last) || b.last < b.from || b.last > b.to))
    )
      return invalid()
    while (stack.length > 1 && stack.at(-1)!.to < b.from) stack.pop()
    const parent = stack.at(-1)!
    // More than 19 nested doublings already exceed the million-row limit.
    if (
      stack.length > 20 ||
      b.from < parent.from ||
      b.to > parent.to ||
      (parent !== root && b.from === parent.from && b.to === parent.to)
    )
      return invalid()
    const child = loop(b, parent.depth + 1)
    parent.children.push(child)
    nodes.push(child)
    stack.push(child)
  }
  measure(root)
  return { blocks, root, nodes, total: root.total, valid: root.total <= 999999 }
}
export function validRepeat(s: RepeatSpec) {
  return repeatPlan(s).valid
}

export function repeatSegments(s: RepeatSpec) {
  const { nodes } = repeatPlan(s)
  if (!nodes.length) return [{ from: 1, to: s.rows, times: s.times, last: s.links?.last }]
  const segments: RepeatBlock[] = []
  let from = 1
  for (const b of nodes) {
    if (!b.depth) {
      if (b.from > from) segments.push({ from, to: b.from - 1, times: 1 })
      from = b.to + 1
    }
    segments.push(b)
  }
  if (from <= s.rows) segments.push({ from, to: s.rows, times: 1 })
  return segments
}

export function repeatStep(s: RepeatSpec, done: number) {
  const { root, total, nodes } = repeatPlan(s)
  let offset = s.mode === 3 && total > 0 ? done % total : Math.min(done, Math.max(0, total - 1))
  let q = root
  const path: { pass: number; times: number; from: number; to: number; outer: boolean }[] = []
  let phase: 'before' | 'between' | 'after' | 'repeat' = 'repeat'
  for (;;) {
    const pass = 1 + Math.floor(offset / Math.max(1, q.width))
    offset %= Math.max(1, q.width)
    if (q.times > 1) path.push({ pass, times: q.times, from: q.from, to: q.to, outer: q === root })
    let next = q.from
    let child: Loop | undefined
    for (const b of q.children) {
      if (offset < b.from - next) break
      offset -= b.from - next
      if (offset < b.total) {
        child = b
        break
      }
      offset -= b.total
      next = b.to + 1
    }
    if (child) {
      q = child
      continue
    }
    if (q === root && nodes.length && q.times === 1)
      phase = next === 1 ? 'before' : next > q.children.at(-1)!.to ? 'after' : 'between'
    return {
      source: next + offset,
      pass: phase === 'repeat' ? pass : 0,
      times: q.times,
      phase,
      path,
      finalBlock:
        q === root
          ? !nodes.length || q.times > 1
          : q === nodes.at(-1) && path.slice(0, -1).every((p) => p.pass === p.times),
    }
  }
}

// Visits of a printed row form nested progressions. Use mixed-radix
// indexing so a stitch rule can count past hits or find its next row
// without storing a list of every row in the project.
export function visits(s: RepeatSpec, row: number) {
  const { root } = repeatPlan(s)
  function locate(q: Loop): { count: number; at: (i: number) => number } {
    let base = row - q.from
    let inner: { count: number; at: (i: number) => number } | undefined
    for (const b of q.children) {
      if (row < b.from) break
      if (row <= b.to) {
        inner = locate(b)
        base = b.offset
        break
      }
      base += b.total - (b.to - b.from + 1)
    }
    const per = inner?.count ?? 1
    const at = (i: number): number => base + Math.floor(i / per) * q.width + (inner?.at(i % per) ?? 0)
    let count = per * q.times
    if (q.last !== undefined) {
      let lo = per * (q.times - 1),
        hi = count
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2)
        if (at(mid) < q.total) lo = mid + 1
        else hi = mid
      }
      count = lo
    }
    return { at, count }
  }
  const series = locate(root)
  const times = series.count
  const at = (i: number) => Math.floor(i / times) * root.total + series.at(i % times) + 1
  const countThrough = (row: number) => {
    if (row <= 0 || !root.total || !times) return 0
    if (row === Infinity) return Infinity
    const cycles = Math.floor(row / root.total)
    let lo = 0,
      hi = times
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2)
      if (series.at(mid) < row % root.total) lo = mid + 1
      else hi = mid
    }
    return cycles * times + lo
  }
  return { start: at(0), interval: times > 1 ? at(1) - at(0) : root.total, times, at, countThrough }
}
