import test from 'node:test'
import assert from 'node:assert/strict'
import { summarize, dateKey, periodStart, projectActivity, summarizeProject } from '../src/recapData.ts'
import { calendarMonth } from '../src/calendar.ts'
const at = (month, day) => +new Date(2026, month - 1, day)
const rows = (date, n) =>
  Array.from({ length: n }, (_, i) => ({ at: date + i, action: i + 1 + '단 완료', archivedRows: i + 1 }))
const jan = at(13, 1)
const now = jan + 3600000
test('project card counts inclusive dates, midnight, corrections and note-only rest days', () => {
  const start = at(12, 29)
  const project = {
    title: 'private name',
    log: [
      { at: start - 500, action: '작업 메모', text: 'private' },
      ...rows(start + 5000, 4),
      { at: start + 10000, action: '되돌림', archivedRows: 3 },
      { at: at(12, 30), action: '작업 메모' },
      { at: at(12, 30) + 500, action: '단수 변경' },
      ...rows(now + 1, 8),
    ],
    workTime: { spans: [[jan - 60000, jan + 120000]] },
  }
  const a = projectActivity(project, now)
  assert.equal(a.first, '2026-12-29')
  assert.equal(a.last, '2027-01-01')
  const card = summarizeProject(a, a.first, a.last)
  assert.deepEqual(card.active, [true, false, true, true])
  assert.deepEqual(card.values, {
    span: '4일',
    count: '3일',
    rest: '1일',
    ms: '3분',
    streak: '2일',
    rows: '3단',
  })
  assert.doesNotMatch(JSON.stringify(card), /private/)
  const cropped = summarizeProject(a, '2026-12-31', '2026-12-31')
  assert.equal(cropped.values.ms, '1분')
  assert.equal(cropped.values.rest, '0일')
  assert.equal(cropped.values.rows, '0단')
  assert.equal(summarizeProject(a, a.last, a.first), undefined)
  assert.equal(summarizeProject(a, a.first, '2027-01-02'), undefined)
  assert.equal(summarizeProject(a, '', ''), undefined)
  assert.equal(summarizeProject(a, '2026-02-29', ''), undefined)
})

test('project dates support open ends, leap days and live estimates without mutating work', () => {
  const t = +new Date(2024, 2, 1, 12)
  const start = +new Date(2024, 1, 28, 23, 59)
  const book = { workTime: { spans: [[start, start + 60000]] } }
  const before = JSON.stringify(book)
  const activity = projectActivity(book, t, { since: t - 120000, limit: 1800000, elapsed: 0, partial: 0 })
  const card = summarizeProject(activity, activity.first, '')
  assert.deepEqual(card.active, [true, false, true])
  assert.equal(card.values.ms, '약 3분')
  assert.doesNotMatch(card.date, /FO/)
  assert.equal(JSON.stringify(book), before)
  const past = projectActivity(book, t)
  assert.equal(past.last, '2024-02-28')
  assert.equal(summarizeProject(past, '2022-01-01', '').values.span, '791일')
  assert.equal(projectActivity({}, t).first, '')
  assert.equal(summarizeProject(past, '2024-02-29', '').values.rest, '—')
})
const books = [
  {
    id: 'private-id',
    title: 'private project',
    log: [
      ...rows(at(12, 31), 5),
      { action: '되돌림', archivedRows: 3, at: jan - 1 },
      ...rows(jan, 7),
      { action: '작업 메모', text: 'private note', at: jan + 500, photos: ['private photo'] },
      ...rows(jan + 7200000, 9),
    ],
    workTime: { spans: [[jan - 60000, jan + 60000]], since: jan + 1800000 },
  },
  { id: 'second', log: [...rows(at(12, 28), 1), ...rows(jan, 3)] },
]
test('daily and cross-year weekly recaps reuse local calendar accounting, including live time', () => {
  const daily = summarize(books, now, 'day', now)
  assert.equal(daily.ms, 31 * 60000)
  assert.equal(daily.rows, 10)
  assert.equal(daily.projects, 2)
  assert.equal(daily.count, 1)
  assert.doesNotMatch(JSON.stringify(daily), /private/)
  const week = summarize(books, now, 'week', now)
  assert.equal(dateKey(week.first), '2026-12-27')
  assert.equal(dateKey(week.end), '2027-01-03')
  assert.equal(week.ms, 32 * 60000)
  assert.equal(week.projects, 2)
  assert.equal(week.count, 3)
  assert.equal(week.streak, 2)
  assert.deepEqual(week.series, [0, 1, 0, 0, 3, 10, 0])
  assert.equal(week.peak, 10)
})
test('winter groups December to February in order across the year boundary', () => {
  const winter = summarize(books, now, 'season', now)
  assert.equal(winter.title, '겨울 뜨개 결산')
  assert.equal(dateKey(winter.first), '2026-12-01')
  assert.equal(dateKey(winter.end), '2027-03-01')
  assert.deepEqual(winter.barLabels, ['12월', '1월', '2월'])
  assert.deepEqual(winter.series, [4, 10, 0])
  assert.equal(winter.count, 3)
  assert.equal(winter.streak, 2)
  assert.equal(winter.projects, 2)
  assert.equal(winter.ms, 32 * 60000)
  assert.equal(winter.through, '1월 1일까지 집계')
  assert.deepEqual(summarize(books, jan - 1, 'season', now), winter)
  assert.equal(dateKey(periodStart(at(14, 28), 'season', 1)), '2027-03-01')
  assert.equal(dateKey(periodStart(at(15, 1), 'season', -1)), '2026-12-01')
})

test('each month belongs to one season and leap day belongs to winter', () => {
  for (let m = 3; m < 15; m++) {
    const data = summarize([], at(m, 20), 'season', at(16, 1))
    const i = Math.floor(m / 3) - 1
    assert.equal(data.title, ['봄', '여름', '가을', '겨울'][i] + ' 뜨개 결산')
    assert.equal(data.first, at(i * 3 + 3, 1))
    assert.equal(data.end, at(i * 3 + 6, 1))
    assert.equal(data.through, '')
  }
  const march = +new Date(2024, 2, 1)
  const book = { id: 'test', log: [...rows(march - 1, 1), ...rows(march, 2)] }
  const winter = summarize([book], march - 1, 'season', march + 500)
  assert.equal(winter.active.length, 91)
  assert.deepEqual(winter.series, [0, 0, 1])
  assert.deepEqual(summarize([book], march, 'season', march + 500).series, [2, 0, 0])
})

test('month, year and leap-day navigation do not overflow or double count', () => {
  const moon = summarize(books, jan - 1, 'month', now)
  const calendar = calendarMonth(books, jan - 1, now)
  for (const key of ['count', 'ms', 'rows']) assert.equal(moon[key], calendar[key])
  const year = summarize(books, jan - 1, 'year', now)
  assert.equal(year.series.length, 12)
  assert.equal(year.series[11], 4)
  assert.equal(year.ms, 60000)
  assert.equal(year.rows, 4)
  assert.equal(dateKey(periodStart(at(1, 31), 'month', 1)), '2026-02-01')
  const leap = +new Date(2024, 1, 29)
  assert.equal(summarize([], leap, 'year', now).active.length, 366)
  assert.equal(summarize([], leap, 'month', now).active.length, 29)
  assert.equal(dateKey(periodStart(leap, 'year', 1)), '2025-01-01')
  assert.equal(summarize([], jan, 'week', now).values.best, '—')
})
