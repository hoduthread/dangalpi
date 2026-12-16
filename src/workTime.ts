import { tr } from './i18n.ts'
import type { Book } from './model'
import type { LogEntry } from './log'

type PausedEstimate = { elapsed: number; partial: number; skipPace?: boolean; pendingFrom?: number }
type RowEstimate = { at: number; partial: number; available?: number; ms?: number }

export type WorkTime = {
  spans: [number, number][]
  estimated?: [number, number][]
  pace?: number[]
  limitPace?: number[]
  rowEstimates?: RowEstimate[]
  pausedEstimate?: PausedEstimate
  since?: number
  elapsed?: number
}

export function validTime(work?: WorkTime) {
  if (work === undefined) return true
  const valid = (t: number) => Number.isSafeInteger(t) && t >= 0 && t <= 8640000000000000
  const pace = (values?: number[]) =>
    values === undefined ||
    (Array.isArray(values) && values.length <= 5 && values.every((t) => valid(t) && t > 0))
  const spans = (list: [number, number][]) =>
    Array.isArray(list) &&
    list.every((s) => Array.isArray(s) && s.length === 2 && s.every(valid) && s[1] >= s[0])
  return (
    !!work &&
    spans(work.spans) &&
    (work.estimated === undefined || spans(work.estimated)) &&
    pace(work.pace) &&
    pace(work.limitPace) &&
    (work.rowEstimates === undefined ||
      (Array.isArray(work.rowEstimates) &&
        work.rowEstimates.every(
          (row) =>
            row &&
            valid(row.at) &&
            valid(row.partial) &&
            (row.available === undefined || valid(row.available)) &&
            (row.ms === undefined || (valid(row.ms) && row.ms <= 120 * minute)),
        ))) &&
    (work.pausedEstimate === undefined ||
      (!!work.pausedEstimate &&
        work.elapsed === undefined &&
        valid(work.pausedEstimate.elapsed) &&
        valid(work.pausedEstimate.partial) &&
        (work.pausedEstimate.pendingFrom === undefined || valid(work.pausedEstimate.pendingFrom)) &&
        work.pausedEstimate.partial <= work.pausedEstimate.elapsed &&
        (work.pausedEstimate.skipPace === undefined ||
          typeof work.pausedEstimate.skipPace === 'boolean'))) &&
    (work.elapsed === undefined || valid(work.elapsed)) &&
    (work.since === undefined || (work.elapsed !== undefined && valid(work.since)))
  )
}

// The open interval belongs to this tab only. An explicit pause stores
// durations, never a running clock that could count time while closed.
export type Estimate = PausedEstimate & { since: number; limit: number }
const minute = 60000
function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b)
  return Math.round(
    (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2,
  )
}
export function estimateLimit(pace: number[] = []) {
  if (pace.length < 5) return 30 * minute
  return Math.max(15 * minute, Math.min(120 * minute, median(pace) * 3))
}

// Assign inferred work to the completed row's date. It has no known start
// time, so inventing a span could overlap real work or cross midnight.
function fillRow(row: RowEstimate, typical: number) {
  row.ms = Math.max(0, Math.min(typical - row.partial, row.available ?? Infinity))
  return row.ms
}

function addMissingRow(work: WorkTime, now: number, partial: number) {
  const last = Math.max(
    work.spans.at(-1)?.[1] ?? -1,
    work.estimated?.at(-1)?.[1] ?? -1,
    work.rowEstimates?.at(-1)?.at ?? -1,
  )
  const row: RowEstimate = { at: now, partial }
  if (last >= 0) row.available = Math.max(0, now - last)
  if (work.pace?.length) fillRow(row, Math.min(120 * minute, median(work.pace)))
  ;(work.rowEstimates ??= []).push(row)
  return row.ms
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

// Commit just the visible part. Multiple pauses in one row still produce
// a single pace sample, with the actual breaks excluded.
export function pauseEstimate(b: Book, timer: Estimate, now = Date.now()) {
  const work: WorkTime = (b.workTime ??= { spans: [] })
  if (work.elapsed !== undefined || work.pausedEstimate) return
  const ms = credit(b, timer.since, Math.min(now, timer.since + timer.limit))
  work.pausedEstimate = {
    elapsed: timer.elapsed + ms,
    partial: timer.partial + ms,
    skipPace: timer.skipPace,
    pendingFrom: timer.pendingFrom,
  }
}

export function resumeEstimate(
  b: Book,
  timer: Estimate | undefined,
  now = Date.now(),
): Estimate | undefined {
  if (b.workTime?.elapsed !== undefined) return
  if (timer && now >= timer.since + timer.limit) pauseEstimate(b, timer, now)
  const work = b.workTime
  if (!work?.pausedEstimate) return timer
  const paused = work.pausedEstimate
  delete work.pausedEstimate
  return { ...paused, since: now, limit: estimateLimit(work.limitPace ?? work.pace) }
}

export function finishEstimate(b: Book) {
  if (b.workTime) delete b.workTime.pausedEstimate
}

function creditInterval(b: Book, timer: Estimate, now: number) {
  const gap = now - timer.since
  return gap >= 0 && gap < timer.limit ? timer.elapsed + credit(b, timer.since, now) : 0
}

// A rewind can happen before or after unravelling. Credit both sides as work,
// but neither is a reliable measurement of a complete row.
export function rowRewound(b: Book, timer: Estimate | undefined, now: number): Estimate | undefined {
  if (!timer || b.workTime?.elapsed !== undefined || b.workTime?.pausedEstimate) return
  const elapsed = creditInterval(b, timer, now)
  return {
    since: now,
    elapsed,
    partial: 0,
    limit: timer.limit,
    skipPace: true,
    pendingFrom: timer.pendingFrom,
  }
}

export function rowCompleted(b: Book, timer: Estimate | undefined, now: number): Estimate | undefined {
  if (b.workTime?.elapsed !== undefined) {
    // Resume at confirmation without counting the break or estimating the same row.
    if (b.workTime.since === undefined) startTimer(b, now)
    return
  }
  if (timer && !timer.skipPace && now === timer.since) return timer
  const work: WorkTime = (b.workTime ??= { spans: [] })
  const previous = timer ?? work.pausedEstimate
  delete work.pausedEstimate
  let elapsed = previous?.elapsed ?? 0
  let pendingFrom = previous?.pendingFrom
  const gap = timer ? now - timer.since : 0
  const missing = !timer || gap >= timer.limit
  if (missing && !previous?.skipPace) {
    const added = addMissingRow(work, now, previous?.partial ?? 0)
    if (added === undefined) pendingFrom ??= now
    else elapsed += added
  }
  if (timer && gap > 0) {
    if (!missing) elapsed = creditInterval(b, timer, now)
    const sample = gap + timer.partial
    if (!timer.skipPace && sample <= 120 * minute) {
      // Keep the old adaptive cutoff for slow knitters. Unconfirmed long
      // gaps and inferred values never enter the typical row duration.
      if (missing || work.limitPace)
        work.limitPace = [...(work.limitPace ?? work.pace ?? []), sample].slice(-5)
      if (!missing) {
        if (!work.pace?.length) {
          for (const row of work.rowEstimates ?? []) {
            if (row.ms !== undefined) continue
            const added = fillRow(row, sample)
            if (pendingFrom !== undefined && row.at >= pendingFrom) elapsed += added
          }
          pendingFrom = undefined
        }
        work.pace = [...(work.pace ?? []), sample].slice(-5)
      }
    }
  }
  return { since: now, elapsed, partial: 0, limit: estimateLimit(work.limitPace ?? work.pace), pendingFrom }
}

export function startManual(b: Book, timer?: Estimate, now = Date.now()) {
  if (timer && b.workTime?.elapsed === undefined && now < timer.since + timer.limit)
    credit(b, timer.since, now)
  startTimer(b, now)
}

export function startTimer(b: Book, now = Date.now()) {
  const work: WorkTime = (b.workTime ??= { spans: [] })
  delete work.pausedEstimate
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

export function timeTotals(work: WorkTime | undefined, now: number, start = 0, until = Infinity) {
  const overlap = (a: number, b: number) => Math.max(0, Math.min(now, b) - Math.max(start, a))
  const sum = (spans?: [number, number][]) =>
    spans?.reduce((total, [a, b]) => total + overlap(a, b), 0) ?? 0
  const inferred =
    work?.rowEstimates?.reduce(
      (total, row) => (row.at >= start && row.at <= now && row.at < until ? total + (row.ms ?? 0) : total),
      0,
    ) ?? 0
  const auto = sum(work?.estimated) + inferred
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
