import { tr } from './i18n.ts'
import type { Book } from './model'
import type { LogEntry } from './log'

export type WorkTime = {
  spans: [number, number][]
  estimated?: [number, number][]
  pace?: number[]
  since?: number
  elapsed?: number
}

export function validTime(work?: WorkTime) {
  if (work === undefined) return true
  const valid = (t: number) => Number.isSafeInteger(t) && t >= 0 && t <= 8640000000000000
  const spans = (list: [number, number][]) =>
    Array.isArray(list) &&
    list.every((s) => Array.isArray(s) && s.length === 2 && s.every(valid) && s[1] >= s[0])
  return (
    !!work &&
    spans(work.spans) &&
    (work.estimated === undefined || spans(work.estimated)) &&
    (work.pace === undefined ||
      (Array.isArray(work.pace) && work.pace.length <= 5 && work.pace.every((t) => valid(t) && t > 0))) &&
    (work.elapsed === undefined || valid(work.elapsed)) &&
    (work.since === undefined || (work.elapsed !== undefined && valid(work.since)))
  )
}

// The open interval belongs to this tab only. Only confirmed spans and the
// project's recent row durations travel with the book.
export type Estimate = {
  since: number
  elapsed: number
  partial: number
  limit: number
  afterRewind?: boolean
}
const minute = 60000
export function estimateLimit(pace: number[] = []) {
  if (pace.length < 5) return 30 * minute
  const median = [...pace].sort((a, b) => a - b)[2]
  return Math.max(15 * minute, Math.min(120 * minute, median * 3))
}

function credit(b: Book, since: number, end: number) {
  if (end <= since) return 0
  const work: WorkTime = (b.workTime ??= { spans: [] })
  const spans = (work.estimated ??= [])
  const last = spans.at(-1)
  if (last && last[1] === since) last[1] = end
  else spans.push([since, end])
  return end - since
}

// Confirm only the time visible on the stopped clock. Do not learn a partial
// row as if it were a separate, unusually quick row.
export function resumeEstimate(b: Book, timer: Estimate, now = Date.now()) {
  const stop = timer.since + timer.limit
  if (now < stop || b.workTime?.elapsed !== undefined) return timer
  const ms = credit(b, timer.since, stop)
  return { ...timer, since: now, elapsed: timer.elapsed + ms, partial: timer.partial + ms }
}

function creditInterval(b: Book, timer: Estimate, now: number) {
  const gap = now - timer.since
  return gap >= 0 && gap < timer.limit ? timer.elapsed + credit(b, timer.since, now) : 0
}

// A rewind can happen before or after unravelling. Credit both sides as work,
// but neither is a reliable measurement of a complete row.
export function rowRewound(b: Book, timer: Estimate | undefined, now: number): Estimate | undefined {
  if (!timer || b.workTime?.elapsed !== undefined) return
  const elapsed = creditInterval(b, timer, now)
  return { since: now, elapsed, partial: 0, limit: timer.limit, afterRewind: true }
}

export function rowCompleted(b: Book, timer: Estimate | undefined, now: number): Estimate | undefined {
  if (b.workTime?.elapsed !== undefined) return
  if (timer && !timer.afterRewind && now === timer.since) return timer
  const elapsed = timer ? creditInterval(b, timer, now) : 0
  if (timer && !timer.afterRewind && now > timer.since) {
    // Long rows still teach us the knitter's pace. Ignore overnight gaps.
    const sample = now - timer.since + timer.partial
    if (sample <= 120 * minute) {
      const work: WorkTime = (b.workTime ??= { spans: [] })
      work.pace = [...(work.pace ?? []), sample].slice(-5)
    }
  }
  return { since: now, elapsed, partial: 0, limit: estimateLimit(b.workTime?.pace) }
}

export function startManual(b: Book, timer?: Estimate, now = Date.now()) {
  if (timer && b.workTime?.elapsed === undefined && now < timer.since + timer.limit)
    credit(b, timer.since, now)
  startTimer(b, now)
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

export function timeTotals(work: WorkTime | undefined, now: number, start = 0) {
  const overlap = (a: number, b: number) => Math.max(0, Math.min(now, b) - Math.max(start, a))
  const sum = (spans?: [number, number][]) =>
    spans?.reduce((total, [a, b]) => total + overlap(a, b), 0) ?? 0
  const auto = sum(work?.estimated)
  return { ms: auto + sum(work?.spans) + overlap(work?.since ?? now, now), approximate: auto > 0 }
}
export function worked(work: WorkTime | undefined, now: number, start = 0) {
  return timeTotals(work, now, start).ms
}
export function timeLabel(text: string, approximate = false) {
  return approximate ? tr('약 {0}', text) : text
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
