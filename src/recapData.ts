import { calendarRange, calendarTime, rowTotal, monthStart, type CalendarBook } from './calendar.ts'
import { dayStart } from './workTime.ts'
import { language, tr } from './i18n.ts'

export const periods = { day: '일간', week: '주간', month: '월간', year: '연간' } as const
export type Period = keyof typeof periods
const titles = {
  day: '일간 뜨개 결산',
  week: '주간 뜨개 결산',
  month: '월간 뜨개 결산',
  year: '연간 뜨개 결산',
}
export const metrics = {
  rows: '뜬 단수',
  ms: '작업 시간',
  projects: '작품 수',
  count: '작업한 날',
  streak: '최장 연속 기록',
  best: '가장 많이 뜬 날',
} as const
export type Metric = keyof typeof metrics

export function dateKey(at: number) {
  const d = new Date(at)
  return [
    String(d.getFullYear()).padStart(4, '0'),
    ...[d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')),
  ].join('-')
}
export function periodStart(at: number, p: Period, offset = 0) {
  const d = new Date(at)
  if (p === 'month') return monthStart(at, offset)
  if (p === 'year') return new Date(d.getFullYear() + offset, 0, 1).getTime()
  if (p === 'week') d.setDate(d.getDate() - d.getDay() + 7 * offset)
  else d.setDate(d.getDate() + offset)
  return dayStart(d.getTime())
}
const fmt = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(language(), options)
function periodLabel(first: number, end: number, p: Period) {
  if (p === 'year') return fmt({ year: 'numeric' }).format(first)
  if (p === 'month') return fmt({ year: 'numeric', month: 'long' }).format(first)
  const date = fmt({ year: 'numeric', month: 'short', day: 'numeric' })
  return p === 'week' ? date.formatRange(first, end - 1) : date.format(first)
}

// Use the same local days, duplicate filters and completed-row accounting as the calendar.
// Only anonymous aggregates cross into the image renderer.
export function summarize(books: CalendarBook[], at: number, p: Period, now: number) {
  const first = periodStart(at, p),
    end = periodStart(at, p, 1)
  const { days, rows, ms, count } = calendarRange(books, first, end, now)
  const projects = new Set<string>()
  let streak = 0,
    run = 0,
    peak = 0,
    best = 0
  const monthly = Array<number>(12).fill(0)
  for (const day of days) {
    for (const project of day.projects) projects.add(project.id)
    run = day.projects.length ? run + 1 : 0
    streak = Math.max(run, streak)
    if (day.rows > peak) {
      peak = day.rows
      best = day.at
    }
    monthly[new Date(day.at).getMonth()] += day.rows
  }
  const weekday = fmt({ weekday: 'short' })
  const weekLabels = Array.from({ length: 7 }, (_, i) => weekday.format(new Date(2023, 0, 1 + i)))
  return {
    period: p,
    first,
    end,
    title: tr(titles[p]),
    date: periodLabel(first, end, p),
    count,
    rows,
    ms,
    projects: projects.size,
    streak,
    peak,
    values: {
      rows: rowTotal(rows),
      ms: calendarTime(ms),
      projects: projects.size.toLocaleString(language()),
      count: tr('{0}일', count),
      streak: tr('{0}일', streak),
      best: peak ? fmt({ month: 'short', day: 'numeric' }).format(best) : '—',
    },
    weekLabels,
    series: p === 'year' ? monthly : days.map((d) => d.rows),
    active: days.map((d) => !!d.projects.length),
    offset: new Date(first).getDay(),
  }
}
export type Summary = ReturnType<typeof summarize>
