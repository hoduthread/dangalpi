import type { Book } from './model'
import type { LogEntry } from './log'
import { language, tr } from './i18n.ts'
import { dayStart, duration, rowsToday, worked } from './workTime.ts'

export type CalendarBook = Pick<Book, 'id' | 'title' | 'log' | 'workTime' | 'folder' | 'updated'>
export type ProjectDay = {
  id: string
  title: string
  rows: number
  ms: number
  entries: LogEntry[]
}
export type CalendarDay = { at: number; projects: ProjectDay[]; rows: number; ms: number }

export function monthStart(at: number, offset = 0) {
  const d = new Date(at)
  return new Date(d.getFullYear(), d.getMonth() + offset, 1).getTime()
}

// Use local calendar dates instead of adding 24 hours across DST transitions.
export function calendarMonth(books: CalendarBook[], month: number, now: number) {
  return calendarRange(books, monthStart(month), monthStart(month, 1), now)
}

export function calendarRange(books: CalendarBook[], first: number, end: number, now: number) {
  const days: CalendarDay[] = []
  const d = new Date(first)
  while (d.getTime() < end) {
    days.push({ at: d.getTime(), projects: [], rows: 0, ms: 0 })
    d.setDate(d.getDate() + 1)
    d.setHours(0, 0, 0, 0)
  }
  const index = new Map(days.map((day, i) => [day.at, i]))
  for (const book of books) {
    const logs = days.map((): LogEntry[] => [])
    for (const e of book.log ?? []) {
      if (e.at >= first && e.at < end && e.at <= now) logs[index.get(dayStart(e.at))!].push(e)
    }
    for (const [i, day] of days.entries()) {
      if (day.at > now) break
      const until = days[i + 1]?.at ?? end
      const ms = worked(book.workTime, Math.min(until, now), day.at)
      const entries = logs[i]
      if (!entries.length && !ms) continue
      const rows = rowsToday(entries, Math.min(until - 1, now))
      day.projects.push({ id: book.id, title: book.title, ms, rows, entries })
      day.rows += rows
      day.ms += ms
    }
  }
  const active = days.filter((day) => day.projects.length)
  return {
    days,
    count: active.length,
    rows: active.reduce((sum, d) => sum + d.rows, 0),
    ms: active.reduce((sum, d) => sum + d.ms, 0),
  }
}

export const calendarTime = (ms: number) => (ms ? duration(ms) : tr('미기록'))
export const rowUnit = (rows: number) => (rows === 1 && language() === 'en' ? ' row' : tr('단'))
export const rowTotal = (rows: number) => rows + rowUnit(rows)

export function calendarText(day: CalendarDay, date: string) {
  const summary = (item: { rows: number; ms: number }) =>
    rowTotal(item.rows) + ' · ' + tr('작업 시간') + ' ' + calendarTime(item.ms)
  const lines = ['🧶 ' + date + ' ' + tr('뜨개 기록'), summary(day)]
  for (const project of day.projects) {
    lines.push('', project.title, summary(project))
    for (const e of project.entries) if (e.text) lines.push(e.text)
  }
  return lines.join('\n')
}
