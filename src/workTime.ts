import { tr } from './i18n.ts'
import type { Book } from './model'
import type { LogEntry } from './log'

export type WorkTime = {
  spans: [number, number][]
  since?: number
  elapsed?: number
}

export function validTime(work?: WorkTime) {
  if (work === undefined) return true
  const valid = (t: number) => Number.isSafeInteger(t) && t >= 0 && t <= 8640000000000000
  return (
    !!work &&
    Array.isArray(work.spans) &&
    work.spans.every((s) => Array.isArray(s) && s.length === 2 && s.every(valid) && s[1] >= s[0]) &&
    (work.elapsed === undefined || valid(work.elapsed)) &&
    (work.since === undefined || (work.elapsed !== undefined && valid(work.since)))
  )
}

export function startTimer(b: Book, now = Date.now()) {
  const work: WorkTime = (b.workTime ??= { spans: [] })
  work.since ??= now
  work.elapsed ??= 0
}

export function pauseTimer(b: Book, now = Date.now()) {
  const work = b.workTime
  if (work?.since === undefined) return
  if (now > work.since) {
    work.spans.push([work.since, now])
    work.elapsed = (work.elapsed ?? 0) + now - work.since
  }
  delete work.since
}

export function elapsed(work: WorkTime | undefined, now: number) {
  return (work?.elapsed ?? 0) + Math.max(0, now - (work?.since ?? now))
}

export function dayStart(now: number) {
  const date = new Date(now)
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}

export function worked(work: WorkTime | undefined, now: number, start = 0) {
  const overlap = (a: number, b: number) => Math.max(0, Math.min(now, b) - Math.max(start, a))
  if (!work) return 0
  return work.spans.reduce((sum, [a, b]) => sum + overlap(a, b), 0) + overlap(work.since ?? now, now)
}

export function clockTime(ms: number) {
  const seconds = Math.floor(ms / 1000)
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((v) => String(v).padStart(2, '0'))
    .join(':')
}

export function duration(ms: number, stored = false) {
  const unit = stored ? (key: string) => key : tr
  const s = Math.floor(ms / 1000)
  const h = Math.floor(s / 3600),
    m = Math.floor(s / 60) % 60
  return (
    [h && h + unit('시간'), m && m + unit('분'), !h && s % 60 && (s % 60) + unit('초')]
      .filter(Boolean)
      .join(' ') || unit('0초')
  )
}

// Use actual completed rows per piece, not page numbers or the printed starting row.
// A jump can't earn rows. Rewinding removes credit only for work done today.
export function dailyRows(entries: LogEntry[], now: number) {
  const day = dayStart(now)
  const parts = new Map<number, Set<number>>()
  let archived = 0
  for (const e of entries) {
    if (e.at < day || e.at > now) continue
    const complete = /^\d+단 완료$/.test(e.action)
    const point = e.point
    if (!point && e.archivedRows === undefined) {
      if (complete) archived++
      continue
    }
    const part = point && 'piece' in point ? point.piece : -1
    const rows = point
      ? 'piece' in point
        ? point.progress.completed_rows
        : point.rows.reduce((sum, [n]) => sum + n, point.freeRows ?? 0)
      : e.archivedRows!
    const tally = parts.get(part) ?? new Set<number>()
    if (e.restoredRows) parts.set(part, new Set(e.restoredRows))
    else {
      if (complete) tally.add(rows)
      else if (e.action === '되돌림' || e.action === '단수 변경' || e.action === '시점 복원')
        for (const n of tally) if (n > rows) tally.delete(n)
      parts.set(part, tally)
    }
  }
  return { parts, archived }
}
export function rowsToday(entries: LogEntry[], now: number) {
  const { parts, archived } = dailyRows(entries, now)
  let rows = archived
  for (const tally of parts.values()) rows += tally.size
  return rows
}
