import { calendarRange, calendarTime, rowTotal, monthStart, type CalendarBook } from './calendar.ts'
import { dayStart, rowsToday, timeTotals, type Estimate } from './workTime.ts'
import type { LogEntry } from './log'
import { language, tr } from './i18n.ts'

export const periods = { day: '일간', week: '주간', month: '월간', season: '계절별', year: '연간' } as const
export type Period = keyof typeof periods
const titles = {
  day: '일간 뜨개 결산',
  week: '주간 뜨개 결산',
  month: '월간 뜨개 결산',
  year: '연간 뜨개 결산',
}
const seasonTitles = ['봄 뜨개 결산', '여름 뜨개 결산', '가을 뜨개 결산', '겨울 뜨개 결산']
export const metrics = {
  rows: '뜬 단수',
  ms: '작업 시간',
  projects: '작품 수',
  count: '작업한 날',
  streak: '최장 연속 기록',
  best: '가장 많이 뜬 날',
  span: '전체 기간',
  rest: '쉰 날',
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
  // December, January and February share the same December start.
  if (p === 'season') return monthStart(at, offset * 3 - ((d.getMonth() + 1) % 3))
  if (p === 'year') return new Date(d.getFullYear() + offset, 0, 1).getTime()
  if (p === 'week') d.setDate(d.getDate() - d.getDay() + 7 * offset)
  else d.setDate(d.getDate() + offset)
  return dayStart(d.getTime())
}
const fmt = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(language(), options)
function periodLabel(first: number, end: number, p: Period) {
  if (p === 'year') return fmt({ year: 'numeric' }).format(first)
  if (p === 'month') return fmt({ year: 'numeric', month: 'long' }).format(first)
  if (p === 'season') return fmt({ year: 'numeric', month: 'short' }).formatRange(first, end - 1)
  const date = fmt({ year: 'numeric', month: 'short', day: 'numeric' })
  return p === 'week' ? date.formatRange(first, end - 1) : date.format(first)
}

// Use the same local days, duplicate filters and completed-row accounting as the calendar.
// Only anonymous aggregates cross into the image renderer.
export function summarize(books: CalendarBook[], at: number, p: Period, now: number) {
  const first = periodStart(at, p),
    end = periodStart(at, p, 1)
  const { days, rows, ms, count, approximate } = calendarRange(books, first, end, now)
  const projects = new Set<string>()
  let streak = 0,
    run = 0,
    peak = 0,
    best = 0
  const firstMonth = new Date(first).getMonth()
  const monthly = Array<number>(p === 'season' ? 3 : 12).fill(0)
  for (const day of days) {
    for (const project of day.projects) projects.add(project.id)
    run = day.projects.length ? run + 1 : 0
    streak = Math.max(run, streak)
    if (day.rows > peak) {
      peak = day.rows
      best = day.at
    }
    if (p === 'season' || p === 'year')
      monthly[(new Date(day.at).getMonth() + 12 - firstMonth) % 12] += day.rows
  }
  const weekday = fmt({ weekday: 'short' })
  const weekLabels = Array.from({ length: 7 }, (_, i) => weekday.format(new Date(2023, 0, 1 + i)))
  const monthName = fmt({ month: 'short' })
  const barLabels =
    p === 'season'
      ? monthly.map((_, i) => monthName.format(monthStart(first, i)))
      : p === 'year'
        ? monthly.map((_, i) => String(i + 1))
        : weekLabels
  return {
    period: p,
    first,
    end,
    title: tr(p === 'season' ? seasonTitles[Math.floor(firstMonth / 3)] : titles[p]),
    date: periodLabel(first, end, p),
    count,
    rows,
    ms,
    projects: projects.size,
    streak,
    peak,
    values: {
      rows: rowTotal(rows),
      ms: calendarTime(ms, approximate),
      projects: projects.size.toLocaleString(language()),
      count: tr('{0}일', count),
      streak: tr('{0}일', streak),
      best: peak ? fmt({ month: 'short', day: 'numeric' }).format(best) : '—',
    },
    weekLabels,
    barLabels,
    through:
      p === 'season' && now < end
        ? tr('{0}까지 집계', fmt({ month: 'short', day: 'numeric' }).format(now))
        : '',
    series: p === 'year' || p === 'season' ? monthly : days.map((d) => d.rows),
    active: days.map((d) => !!d.projects.length),
    offset: new Date(first).getDay(),
  }
}

// Count days for this project only. Editing a note, restoring progress or changing
// a library status is not evidence that someone knitted on that date.
export function projectActivity(book: CalendarBook, now: number, timer?: Estimate) {
  let work = book.workTime
  if (
    timer &&
    work?.elapsed === undefined &&
    !work?.pausedEstimate &&
    timer.since < now &&
    now - timer.since < timer.limit
  ) {
    work = { spans: [], ...work, estimated: [...(work?.estimated ?? []), [timer.since, now]] }
  }
  const active = new Set<number>()
  const logs = new Map<number, LogEntry[]>()
  for (const entry of book.log ?? []) {
    if (entry.at > now) continue
    const day = dayStart(entry.at)
    if (/^(?:\d+단 완료|코잡기 완료|부위 완성|확인 완료)$/.test(entry.action)) active.add(day)
    if (!logs.has(day)) logs.set(day, [])
    logs.get(day)!.push(entry)
  }
  function addSpan(start: number, stop: number) {
    const until = Math.min(stop, now)
    if (start >= until) return
    for (let d = dayStart(start); d < until; d = periodStart(d, 'day', 1)) active.add(d)
  }
  for (const [a, b] of work?.spans ?? []) addSpan(a, b)
  for (const [a, b] of work?.estimated ?? []) addSpan(a, b)
  if (work?.since !== undefined) addSpan(work.since, now)
  for (const row of work?.rowEstimates ?? []) {
    if (row.ms && row.at <= now) active.add(dayStart(row.at))
  }
  const days = [...active].sort((a, b) => a - b)
  const first = days.length ? dateKey(days[0]) : ''
  const last = days.length ? dateKey(days[days.length - 1]) : ''
  return { days, logs, work, first, last, now }
}

// Local dates are inclusive. Number calendar days independently of DST and avoid
// allocating a day-by-day calendar for a project that spans many years.
function ordinal(at: number) {
  const d = new Date(at)
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000
}
export function summarizeProject(activity: ReturnType<typeof projectActivity>, co: string, fo: string) {
  const { days, logs, work, now } = activity
  const first = new Date(co + 'T00:00:00').getTime()
  const last = fo ? new Date(fo + 'T00:00:00').getTime() : dayStart(now)
  if (
    !Number.isFinite(first) ||
    !Number.isFinite(last) ||
    first > last ||
    last > now ||
    dateKey(first) !== co ||
    (fo && dateKey(last) !== fo)
  )
    return
  const end = periodStart(last, 'day', 1)
  const span = ordinal(last) - ordinal(first) + 1
  const active = span <= 366 ? Array<boolean>(span).fill(false) : []
  let count = 0,
    rows = 0,
    streak = 0,
    run = 0,
    previous = -2
  for (const day of days) {
    if (day < first || day >= end) continue
    const index = ordinal(day) - ordinal(first)
    if (active.length) active[index] = true
    run = index === previous + 1 ? run + 1 : 1
    previous = index
    streak = Math.max(streak, run)
    count++
    rows += rowsToday(logs.get(day) ?? [], Math.min(now, periodStart(day, 'day', 1) - 1))
  }
  const { ms, approximate } = timeTotals(work, Math.min(now, end), first, end)
  const stamp = (date: string) => date.replaceAll('-', '.')
  return {
    period: 'project' as const,
    first,
    count,
    active,
    title: tr('작품 결산'),
    date: 'CO ' + stamp(co) + '  →  ' + (fo ? 'FO ' + stamp(fo) : tr('{0}까지 집계', stamp(dateKey(now)))),
    values: {
      span: tr('{0}일', span),
      ms: calendarTime(ms, approximate),
      count: tr('{0}일', count),
      rest: count ? tr('{0}일', span - count) : '—',
      rows: rowTotal(rows),
      streak: tr('{0}일', streak),
    },
  }
}
export type Summary = (ReturnType<typeof summarize> | NonNullable<ReturnType<typeof summarizeProject>>) & {
  values: Partial<Record<Metric, string>>
}
