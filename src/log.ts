import { setChartRow } from './chart.ts'
import { tr, language, logLabel } from './i18n.ts'
import {
  countAt,
  current,
  freeReading,
  phase,
  status,
  stitchesAfterStep,
  total,
  limit,
  openEnd,
  type Book,
  type Piece,
} from './model'
import { dailyRows, dayStart, duration, pauseTimer, rowsToday, worked } from './workTime'

// Only progress is rewindable. Keep annotations, notes, and the pattern itself live.
type Point =
  | { index: number; rows: [number, number][]; freeRows?: number }
  | {
      piece: number
      progress: Pick<Piece, 'completed_rows' | 'manual_done' | 'setup_done' | 'finished' | 'corrections'>
    }

export type LogEntry = {
  at: number
  action: string
  part: string
  position: string
  stitches: number | null
  point?: Point
  restoredRows?: number[]
  archivedRows?: number
  text?: string
}

function point(b: Book): Point {
  const p = b.pieces[b.active]
  if (!p)
    return {
      index: b.index,
      rows: b.regions.map((r) => [r.done, r.cursor]),
      freeRows: freeReading(b) || b.freeRows ? (b.freeRows ?? 0) : undefined,
    }
  const { completed_rows, manual_done, setup_done, finished, corrections } = p
  return {
    piece: b.active,
    progress: {
      completed_rows,
      manual_done,
      setup_done,
      finished,
      corrections: structuredClone(corrections),
    },
  }
}

export function position(b: Book) {
  const p = b.pieces[b.active]
  if (p) {
    const label = {
      setup: '코잡기 전',
      manual: '직접 확인',
      row: p.completed_rows + 1 + '단 뜰 차례',
      finish: '마무리 확인',
      done: '부위 완성',
    }
    return {
      part: p.name,
      position: label[phase(p)],
      stitches: p.setup_done ? countAt(p, p.completed_rows) : null,
    }
  }
  const r = current(b)
  if (freeReading(b))
    return { part: tr('단수 카운터'), position: (b.freeRows ?? 0) + 1 + '단 뜰 차례', stitches: null }
  if (!r) {
    const last = b.regions.at(-1)
    return {
      part: last?.title ?? b.page + 1 + '쪽',
      position: last ? '모든 구간 완료' : '구간 시작 전',
      stitches: last?.initial ? status(last).before : null,
    }
  }
  return {
    part: r.title,
    position: r.first + r.done + '단 뜰 차례',
    stitches: r.initial ? status(r).before : null,
  }
}

export function workNote(b: Book, text: string): LogEntry {
  return { at: Date.now(), action: '작업 메모', ...position(b), point: point(b), text }
}

export function finishTimer(b: Book) {
  const at = Date.now()
  pauseTimer(b, at)
  const work = b.workTime
  if (work?.elapsed === undefined) return
  const action = '작업 종료 · ' + duration(work.elapsed, true)
  delete work.elapsed
  ;(b.log ??= []).push({ at, action, ...position(b), point: point(b) })
}

export function todayText(b: Book, now = Date.now()) {
  const entries = b.log ?? [],
    start = dayStart(now)
  const current = position(b)
  const notes = entries.filter((e) => e.at >= start && e.at <= now && e.text).map((e) => e.text)
  const lines = [
    '🧶 ' + logDay(now) + ' ' + tr('뜨개 기록'),
    '',
    b.title,
    current.part + ' · ' + logLabel(current.position),
    '',
    tr('오늘 뜬 단수') + '  ' + rowsToday(entries, now) + tr('단'),
  ]
  const count = logCount(current)
  if (count) lines.push(tr('현재 코 수') + '  ' + count)
  lines.push(tr('작업 시간') + '  ' + duration(worked(b.workTime, now, start)))
  if (notes.length) lines.push('', ...notes.map((n) => n!))
  return lines.join('\n')
}

export function track(b: Book, action: string, change: () => void, completing = false) {
  const before = { ...position(b), point: point(b) }
  const count = completing ? stitchesAfterStep(b) : null
  change()
  const after = { ...position(b), point: point(b) }
  if (JSON.stringify(before.point) === JSON.stringify(after.point)) return
  const entries = (b.log ??= [])
  const at = Date.now()
  if (JSON.stringify(entries.at(-1)?.point) !== JSON.stringify(before.point))
    entries.push({ at, action: '변경 전', ...before })
  entries.push({
    at,
    action,
    ...after,
    ...(completing ? { part: before.part, stitches: count } : {}),
  })
}

// Changing the horizontal grid invalidates stitch offsets, but the row history still applies.
export function clearChartOffsets(b: Book, index: number) {
  for (const e of b.log ?? []) {
    const p = e.point
    if (p && 'rows' in p && p.rows[index]) p.rows[index][1] = 0
  }
}

export function sectionChanged(b: Book, index: number, removed = false) {
  // Updating a future section doesn't invalidate earlier progress.
  for (const entry of b.log ?? []) {
    const target = entry.point
    if (!target || !('rows' in target) || index >= target.rows.length) continue
    if (target.index >= index || target.rows[index].some(Boolean)) {
      entry.archivedRows = target.rows.reduce((sum, [n]) => sum + n, target.freeRows ?? 0)
      delete entry.point
    } else if (removed) target.rows.splice(index, 1)
  }
}

export function canRestore(b: Book, entry: LogEntry) {
  const target = entry.point
  if (!target) return false
  if ('piece' in target) return !!b.pieces[target.piece]
  if (!target.rows.length) return freeReading(b) && target.freeRows !== undefined
  return b.kind !== 'text' && target.rows.length > 0 && target.rows.length <= b.regions.length
}

function applyPoint(b: Book, target: Point) {
  if ('piece' in target) {
    b.active = target.piece
    const p = b.pieces[b.active]
    const { completed_rows, manual_done, setup_done, finished, corrections } = target.progress
    Object.assign(p, {
      completed_rows,
      manual_done,
      setup_done,
      finished,
      corrections: structuredClone(corrections),
    })
  } else {
    b.index = target.index
    if (target.freeRows !== undefined) b.freeRows = target.freeRows
    if (freeReading(b)) return
    b.regions.forEach((r, i) => {
      const [done, cursor] = target.rows[i] ?? [0, 0]
      r.done = done
      r.cursor = cursor
    })
    b.page = (current(b) ?? b.regions.at(-1)!).page
    if (!current(b)) b.focus = false
  }
}

export function previewProgress(b: Book, entry: LogEntry) {
  const temp = { ...b, pieces: b.pieces.map((p) => ({ ...p })), regions: b.regions.map((r) => ({ ...r })) }
  applyPoint(temp, entry.point!)
  return position(temp)
}

export function restoreProgress(b: Book, index: number) {
  const entries = b.log!
  const entry = entries[index]
  if (!canRestore(b, entry)) return
  const previousLength = entries.length
  track(b, '시점 복원', () => applyPoint(b, entry.point!))
  if (entries.length === previousLength) return
  // Only count rows actually completed on the selected history branch.
  const restored = entries.at(-1)!
  const part = b.kind === 'text' ? b.active : -1
  restored.restoredRows = Array.from(
    dailyRows(entries.slice(0, index + 1), restored.at).parts.get(part) ?? [],
  )
}

// Only reuse a checkpoint when the rest of the project would stay unchanged.
export function matchingCheckpoint(b: Book, index: number, done: number) {
  const r = b.regions[index]
  const next = index + Number(!openEnd(r) && done === limit(r))
  return (
    b.log?.findLastIndex((e) => {
      const p = e.point
      if (!p || !('rows' in p) || p.index !== next || !p.rows[index]) return false
      return b.regions.every((other, i) => {
        const [n, cursor] = p.rows[i] ?? [0, 0]
        return (
          n === (i === index ? done : other.done) &&
          (i === index && other.across && done !== other.done ? cursor === 0 : cursor === other.cursor)
        )
      })
    }) ?? -1
  )
}

export function applyMatch(b: Book, index: number, done: number) {
  const checkpoint = matchingCheckpoint(b, index, done)
  if (checkpoint >= 0) restoreProgress(b, checkpoint)
  else
    track(b, '단수 변경', () => {
      const r = b.regions[index]
      setChartRow(r, done)
      b.index = index + Number(!openEnd(r) && done === limit(r))
      b.page = (current(b) ?? r).page
      if (!current(b)) b.focus = false
    })
}

const natural = (n: number) => Number.isSafeInteger(n) && n >= 0
export function validLog(b: Book) {
  if (b.log === undefined) return true
  return (
    Array.isArray(b.log) &&
    b.log.every((e) => {
      if (
        !natural(e.at) ||
        !Number.isFinite(new Date(e.at).getTime()) ||
        ![e.action, e.part, e.position].every((s) => typeof s === 'string') ||
        (e.text !== undefined && typeof e.text !== 'string') ||
        (e.archivedRows !== undefined && !natural(e.archivedRows)) ||
        (e.restoredRows !== undefined &&
          (!Array.isArray(e.restoredRows) || !e.restoredRows.every(natural))) ||
        (e.stitches !== null && !Number.isSafeInteger(e.stitches))
      )
        return false
      const t = e.point
      if (!t) return true
      if ('piece' in t) {
        const p = b.pieces[t.piece],
          s = t.progress
        return (
          b.kind === 'text' &&
          natural(t.piece) &&
          !!p &&
          natural(s.completed_rows) &&
          s.completed_rows <= total(p) &&
          natural(s.manual_done) &&
          s.manual_done <= p.manual.length &&
          typeof s.setup_done === 'boolean' &&
          typeof s.finished === 'boolean' &&
          Array.isArray(s.corrections) &&
          s.corrections.every((c) => [c.step, c.row, c.manual, c.count].every(natural))
        )
      }
      return (
        b.kind !== 'text' &&
        natural(t.index) &&
        (t.freeRows === undefined || (natural(t.freeRows) && t.freeRows <= 999999)) &&
        Array.isArray(t.rows) &&
        t.index <= t.rows.length &&
        t.rows.length <= b.regions.length &&
        t.rows.every(
          (pair, i) =>
            Array.isArray(pair) &&
            pair.length === 2 &&
            pair.every(natural) &&
            (!b.regions[i].across ||
              pair[1] <= b.regions[i].across!.stitches * b.regions[i].across!.repeats) &&
            (openEnd(b.regions[i]) ||
              (i < t.index ? pair[0] === limit(b.regions[i]) : pair[0] < limit(b.regions[i]))),
        )
      )
    })
  )
}

const dateFormat = () =>
  new Intl.DateTimeFormat(language(), { year: 'numeric', month: 'long', day: 'numeric' })
const timeFormat = () =>
  new Intl.DateTimeFormat(language(), {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  })
export const logDay = (at: number) => dateFormat().format(at)
export const logTime = (at: number) => timeFormat().format(at)
export const logCount = (e: Pick<LogEntry, 'stitches'>) =>
  e.stitches && e.stitches > 0 ? e.stitches + tr('코') : ''
export function logText(title: string, entries: LogEntry[]) {
  let day = ''
  const lines = [title + ' ' + tr('· 작업 로그')]
  for (const e of entries) {
    const date = logDay(e.at)
    if (day !== date) {
      day = date
      lines.push('', date)
    }
    lines.push(
      [
        logTime(e.at) + '  ' + e.part,
        logLabel(e.action),
        e.action.endsWith('완료') || e.action === '부위 완성' ? '' : logLabel(e.position),
        logCount(e),
      ]
        .filter(Boolean)
        .join(' · '),
    )
    if (e.text) lines.push(e.text)
  }
  return lines.join('\n')
}
