import test from 'node:test'
import assert from 'node:assert/strict'
import { calendarMonth, calendarText, monthStart, calendarTime } from '../src/calendar.ts'
import { rowsToday, worked, dayStart } from '../src/workTime.ts'

const noon = new Date(2026, 11, 12, 12).getTime()
const minute = 60000
const rows = (n, at = noon) =>
  Array.from({ length: n }, (_, i) => ({ action: i + 1 + '단 완료', at: at + i, archivedRows: i + 1 }))
test('calendar combines different projects once per local day and keeps notes in the copy', () => {
  const projects = [12, 8].map((n, i) => ({
    id: String(i),
    title: ['루루 슬립오버', '덴덴후드티'][i],
    log: [
      ...rows(n),
      { at: noon + 99, text: i ? '왼쪽 소매 시작' : '어깨 코늘림 끝', action: '작업 메모' },
    ],
    workTime: { spans: [[noon, noon + (i ? 35 : 50) * minute]] },
  }))
  const original = structuredClone(projects)
  const month = calendarMonth(projects, noon, noon + 60 * minute)
  assert.equal(month.days.length, 31)
  assert.equal(month.count, 1)
  assert.equal(month.ms, 85 * minute)
  assert.equal(month.rows, 20)
  assert.equal(month.days[11].projects.length, 2)
  const text = calendarText(month.days[11], '12월 12일')
  for (const s of [
    '12월 12일',
    '20단',
    '1시간 25분',
    '루루 슬립오버',
    '12단',
    '어깨 코늘림 끝',
    '덴덴후드티',
    '8단',
    '왼쪽 소매 시작',
  ])
    assert.ok(text.includes(s), s)
  assert.equal(calendarMonth([projects[0]], noon, noon + minute).rows, 12)
  assert.deepEqual(projects, original)
})
test('midnight split includes running timers, skips pauses and separates months and years', () => {
  const midnight = monthStart(noon, 1)
  const now = midnight + 20 * minute
  const book = {
    log: [...rows(1, midnight - 1), ...rows(2, midnight)],
    workTime: { spans: [[midnight - 10 * minute, midnight + 5 * minute]], since: midnight + 8 * minute },
  }
  const dec = calendarMonth([book], monthStart(now, -1), now)
  const jan = calendarMonth([book], now, now)
  assert.equal(dec.ms, 10 * minute)
  assert.equal(dec.days[30].rows, 1)
  assert.equal(jan.ms, 17 * minute)
  assert.equal(jan.days[0].rows, 2)
  assert.equal(jan.ms, worked(book.workTime, now, dayStart(now)))
  assert.equal(jan.count, 1)
  assert.equal(calendarMonth([book], new Date(2024, 1, 1).getTime(), now).days.length, 29)
})
test('calendar uses daily undo and restore rules, ignores future entries and shows untimed notes', () => {
  const now = noon + minute
  const log = [
    { action: '작업 메모', text: '어제', at: dayStart(noon) - 1 },
    ...rows(3),
    { action: '되돌림', at: noon + 3, archivedRows: 1 },
    { action: '단수 변경', at: noon + 4, archivedRows: 17 },
    { action: '시점 복원', at: noon + 5, restoredRows: [1, 2], archivedRows: 2 },
    ...rows(5, now + 1),
  ]
  const month = calendarMonth([{ log }], now, now)
  assert.equal(month.rows, rowsToday(log, now))
  assert.equal(month.rows, 2)
  assert.equal(month.count, 2)
  assert.equal(month.days[10].projects[0].entries[0].text, '어제')
  assert.equal(month.days[10].rows, 0)
  assert.equal(calendarTime(month.ms), '미기록')
  assert.equal(month.days[9].projects.length, 0)
  assert.equal(month.days[11].projects[0].entries.length, 6)
})
test('timer-only days persist even without a log entry and a midnight end adds no extra day', () => {
  const end = dayStart(noon)
  const month = calendarMonth([{ workTime: { spans: [[end - 90000, end]] } }], noon, noon)
  assert.equal(month.count, 1)
  assert.equal(month.days[10].ms, 90000)
  assert.equal(month.days[11].projects.length, 0)
})
