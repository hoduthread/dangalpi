import test from 'node:test'
import assert from 'node:assert/strict'
import {
  estimateLimit,
  rowCompleted,
  rowRewound,
  resumeEstimate,
  startManual,
  pauseTimer,
  worked,
  validTime,
  timeTotals,
} from '../src/workTime.ts'
import { calendarMonth, calendarText } from '../src/calendar.ts'
import { summarize } from '../src/recapData.ts'

const m = 60000
const limit = (...minutes) => estimateLimit(minutes.map((t) => t * m)) / m

test('time around repeated rewinds counts once without changing pace until the next full interval', () => {
  const pace = [5, 6, 7, 8, 9].map((n) => n * m)
  const book = { workTime: { spans: [], pace: [...pace] } }
  let timer = rowCompleted(book, undefined, 0)
  timer = rowRewound(book, timer, 4 * m)
  timer = rowRewound(book, timer, 6 * m)
  timer = rowRewound(book, timer, 6 * m)
  assert.equal(worked(book.workTime, 6 * m), 6 * m)
  timer = rowCompleted(book, timer, 24 * m)
  assert.deepEqual(book.workTime.estimated, [[0, 24 * m]])
  assert.deepEqual(book.workTime.pace, pace)
  assert.equal(timer.limit, 21 * m)
  timer = rowCompleted(book, timer, 34 * m)
  assert.deepEqual(book.workTime.pace, [...pace.slice(1), 10 * m])
  assert.equal(timer.limit, 24 * m)
  assert.equal(timer.elapsed, 34 * m)
})

test('rewinding respects automatic timeouts, resume and manual pauses', () => {
  const book = {}
  assert.equal(rowRewound(book, undefined, 0), undefined)
  let timer = rowCompleted(book, undefined, 0)
  timer = rowRewound(book, timer, 40 * m)
  assert.equal(worked(book.workTime, 40 * m), 0)
  timer = resumeEstimate(book, timer, 80 * m)
  timer = rowCompleted(book, timer, 85 * m)
  assert.equal(worked(book.workTime, 85 * m), 35 * m)
  assert.equal(book.workTime.pace, undefined)
  timer = rowRewound(book, timer, 86 * m)
  timer = rowCompleted(book, timer, 120 * m)
  assert.equal(worked(book.workTime, 120 * m), 36 * m)
  assert.equal(book.workTime.pace, undefined)
  startManual(book, timer, 120 * m)
  assert.equal(rowRewound(book, timer, 123 * m), undefined)
  pauseTimer(book, 125 * m)
  assert.equal(rowRewound(book, timer, 130 * m), undefined)
  assert.equal(worked(book.workTime, 130 * m), 41 * m)
})

test('per-project median of the previous five intervals sets the next cutoff, not the current one', () => {
  assert.equal(limit(1, 2, 3, 4), 30)
  assert.equal(limit(3, 5, 2, 1, 4), 15)
  assert.equal(limit(8, 10, 12, 2, 9), 27)
  assert.equal(limit(50, 40, 50, 60, 80), 120)
  const book = {}
  let timer = rowCompleted(book, undefined, 0)
  for (let i = 1; i <= 5; i++) timer = rowCompleted(book, timer, i * 31 * m)
  assert.equal(worked(book.workTime, 155 * m), 0)
  assert.equal(timer.limit, 93 * m)
  timer = rowCompleted(book, timer, 186 * m)
  assert.equal(worked(book.workTime, 186 * m), 31 * m)
  assert.equal(rowCompleted({}, undefined, 186 * m).limit, 30 * m)
  for (let i = 1; i <= 5; i++) timer = rowCompleted(book, timer, (186 + i) * m)
  assert.equal(timer.limit, 15 * m)
  assert.equal(book.workTime.pace.length, 5)
  assert.deepEqual(book.workTime.estimated, [[155 * m, 191 * m]])
  assert.ok(validTime(book.workTime))
  assert.equal(validTime({ spans: [], pace: [1, 2, 3, 4, 5, 6] }), false)
  assert.equal(validTime({ spans: [], estimated: [[2, 1]] }), false)
})

test('resume credits exactly the frozen part. The next row is one sample, never two', () => {
  const book = {}
  let timer = rowCompleted(book, undefined, 0)
  timer = resumeEstimate(book, timer, 29 * m)
  assert.equal(book.workTime, undefined)
  timer = resumeEstimate(book, timer, 44 * m)
  timer = resumeEstimate(book, timer, 44 * m)
  assert.equal(worked(book.workTime, 44 * m), 30 * m)
  timer = rowCompleted(book, timer, 47 * m)
  assert.deepEqual(book.workTime.pace, [33 * m])
  assert.equal(timer.elapsed, 33 * m)
  timer = rowCompleted(book, timer, 77 * m)
  assert.equal(timer.elapsed, 0)
  timer = rowCompleted(book, timer, 800 * m)
  assert.deepEqual(book.workTime.pace, [33 * m, 30 * m])
  assert.equal(worked(book.workTime, 800 * m), 33 * m)
})

test('manual takeover, midnight and approximate calendar totals stay consistent', () => {
  const day = new Date(2026, 11, 13).getTime()
  const book = { id: 'A', title: 'A' }
  const timer = rowCompleted(book, undefined, day - 3 * m)
  startManual(book, timer, day + 2 * m)
  assert.equal(rowCompleted(book, timer, day + 5 * m), undefined)
  pauseTimer(book, day + 12 * m)
  assert.equal(rowCompleted(book, undefined, day + 13 * m), undefined)
  assert.deepEqual(timeTotals(book.workTime, day + 13 * m, day), { ms: 12 * m, approximate: true })
  assert.deepEqual(timeTotals(book.workTime, day + 13 * m, day + 2 * m), { ms: 10 * m, approximate: false })
  const month = calendarMonth([book], day, day + 13 * m)
  assert.equal(month.ms, 15 * m)
  assert.match(calendarText(month.days[11], '12일'), /약 3분/)
  assert.match(calendarText(month.days[12], '13일'), /약 12분/)
  assert.equal(summarize([book], day, 'year', day + 13 * m).values.ms, '약 15분')
})
