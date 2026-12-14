import {
  countAt,
  current,
  phase,
  status,
  stitchesAfterStep,
  total,
  limit,
  openEnd,
  type Book,
  type Piece,
} from './model'

// Only progress is rewindable. Keep annotations, notes, and the pattern itself live.
type Point =
  | { index: number; rows: [number, number][] }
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
  text?: string
}

function point(b: Book): Point {
  const p = b.pieces[b.active]
  if (!p) return { index: b.index, rows: b.regions.map((r) => [r.done, r.cursor]) }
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

function position(b: Book) {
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

export function sectionChanged(b: Book, index: number, removed = false) {
  // Updating a future section doesn't invalidate earlier progress.
  for (const entry of b.log ?? []) {
    const target = entry.point
    if (!target || !('rows' in target) || index >= target.rows.length) continue
    if (target.index >= index || target.rows[index].some(Boolean)) delete entry.point
    else if (removed) target.rows.splice(index, 1)
  }
}

export function canRestore(b: Book, entry: LogEntry) {
  const target = entry.point
  if (!target) return false
  if ('piece' in target) return !!b.pieces[target.piece]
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

export function restoreProgress(b: Book, entry: LogEntry) {
  if (canRestore(b, entry)) track(b, '시점 복원', () => applyPoint(b, entry.point!))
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
        Array.isArray(t.rows) &&
        t.index <= t.rows.length &&
        t.rows.length <= b.regions.length &&
        t.rows.every(
          (pair, i) =>
            Array.isArray(pair) &&
            pair.length === 2 &&
            pair.every(natural) &&
            (openEnd(b.regions[i]) ||
              (i < t.index ? pair[0] === limit(b.regions[i]) : pair[0] < limit(b.regions[i]))),
        )
      )
    })
  )
}

const dateFormat = new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' })
const timeFormat = new Intl.DateTimeFormat('ko-KR', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
export const logDay = (at: number) => dateFormat.format(at)
export const logTime = (at: number) => timeFormat.format(at)
export const logCount = (e: LogEntry) => (e.stitches && e.stitches > 0 ? e.stitches + '코' : '')
export function logText(title: string, entries: LogEntry[]) {
  let day = ''
  const lines = [title + ' · 작업 로그']
  for (const e of entries) {
    const date = logDay(e.at)
    if (day !== date) {
      day = date
      lines.push('', date)
    }
    lines.push(
      [
        logTime(e.at) + '  ' + e.part,
        e.action,
        e.action.endsWith('완료') || e.action === '부위 완성' ? '' : e.position,
        logCount(e),
      ]
        .filter(Boolean)
        .join(' · '),
    )
    if (e.text) lines.push(e.text)
  }
  return lines.join('\n')
}
