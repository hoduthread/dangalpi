import type { Region, Task } from './model.ts'
import { visits, validRepeat, type RepeatSpec } from './repeats.ts'
import { tr } from './i18n.ts'

export const occurrences = visits

export function schedulePatternTasks(r: Region): Region {
  if (![0, 2, 3, 5].includes(r.mode) || !r.counters.some((t) => t.pattern) || !validRepeat(r)) return r
  const counters = r.counters.map((t) => {
    const a = t.pattern
    if (!a || a.row > r.rows) return t
    const { start, interval, times, at } = occurrences(r, a.row)
    const offset = a.scope === 'last' ? at(times - 1) - start : 0
    // An open-ended length section repeats the whole passage until manually ended.
    return {
      ...t,
      start: r.first + start - 1 + offset,
      interval,
      times: a.scope ? 1 : r.mode === 3 ? 0 : times,
    }
  })
  return { ...r, counters }
}

export function rowTasks(r: Region, row: number, part?: number) {
  return r.counters.filter((t) => t.pattern?.row === row && t.part === part)
}

export function editRowTask(
  r: Region,
  row: number,
  part: number | undefined,
  delta: number,
  scope?: 'first' | 'last',
) {
  const tasks = rowTasks(r, row, part)
  const counters = r.counters.filter((t) => !tasks.includes(t))
  if (delta)
    counters.push({
      label: tr(delta > 0 ? '코늘림' : '코줄임'),
      start: r.first,
      interval: 1,
      times: 1,
      delta,
      part,
      pattern: { row, scope },
    })
  return schedulePatternTasks({ ...r, counters }).counters
}

// Preserve the source line within a wrapped row, so splitting restores the
// original adjustments unless the user edited the combined row.
export function regroupTasks(r: Region, before: number[], after: number[]): Task[] {
  return r.counters.map((t) => {
    if (!t.pattern) return t
    const { row, line } = t.pattern
    const index = line !== undefined && before[line] === row ? line : before.indexOf(row)
    if (index < 0) return t
    return { ...t, pattern: { ...t.pattern, row: after[index], line: index } }
  })
}
