import type { Book } from './model'
import type { LogEntry } from './log'

const rowDone = /^(\d+)단 완료$/
const corrections = new Set([
  '되돌림',
  '단수 변경',
  '시점 복원',
  '구간 종료',
  '코잡기 완료',
  '확인 완료',
  '부위 완성',
])
export const rapidMs = 10_000

// Keep corrections visible and break the interval there. Notes, timer stops and
// the log's automatic "before" snapshots don't change the row.
export function recentRows(b: Book, limit = 5) {
  const rows: { entry: LogEntry; row?: string; gap?: number }[] = []
  const entries = b.log ?? []
  for (let i = entries.length - 1; i >= 0; i--) {
    const entry = entries[i]
    if (entry.point && 'piece' in entry.point && entry.point.piece !== b.active) continue
    const row = rowDone.exec(entry.action)?.[1]
    if (!row && !corrections.has(entry.action)) continue
    const later = rows.at(-1)
    if (later?.row && row && later.entry.at >= entry.at) later.gap = later.entry.at - entry.at
    if (rows.length === limit) break
    rows.push({ entry, row })
  }
  return rows
}

export function repeatPress(b: Book, action: string, now = Date.now()) {
  if (!rowDone.test(action)) return
  const last = recentRows(b, 1)[0]
  if (!last?.row) return
  const gap = now - last.entry.at
  if (gap < 0 || gap >= rapidMs) return
  return gap < 1000 ? 'ignore' : { row: last.row }
}

export function averageRow(b: Book) {
  // Use the timer's recent measured samples. Don't count rapid corrections as pace.
  const samples = b.workTime?.pace?.filter((ms) => ms >= rapidMs)
  return samples?.length ? samples.reduce((sum, ms) => sum + ms, 0) / samples.length : undefined
}
