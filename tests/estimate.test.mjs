import test from 'node:test'
import assert from 'node:assert/strict'
import {
  estimateLimit,
  rowCompleted,
  rowRewound,
  pauseEstimate,
  finishEstimate,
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

test('first row and timeout use only the median of timed rows, without adding the idle gap', () => {
  const pace = [7, 5, 9, 8, 20].map((n) => n * m)
  const book = { workTime: { spans: [], pace: [...pace] } }
  let timer = rowCompleted(book, undefined, 50 * m)
  assert.equal(timer.elapsed, 8 * m)
  timer = rowCompleted(book, timer, 160 * m)
  assert.equal(timer.elapsed, 16 * m)
  assert.equal(worked(book.workTime, 160 * m), 16 * m)
  assert.deepEqual(book.workTime.pace, pace)
  pauseEstimate(book, timer, 163 * m)
  timer = rowCompleted(book, undefined, 300 * m)
  assert.equal(timer.elapsed, 24 * m)
  assert.equal(worked(book.workTime, 300 * m), 24 * m)
  assert.deepEqual(book.workTime.pace, pace)
  assert.equal(book.workTime.pausedEstimate, undefined)
  timer = rowCompleted(book, timer, 307 * m)
  assert.equal(timer.elapsed, 31 * m)
  assert.deepEqual(book.workTime.pace, [...pace.slice(1), 7 * m])
})

test('deferred estimates survive reload and belong to the completion date, including midnight', () => {
  const at = new Date(2026, 11, 14).getTime()
  let book = { id: 'A', title: 'A' }
  rowCompleted(book, undefined, at - 45 * m)
  assert.equal(worked(book.workTime, at), 0)
  book = JSON.parse(JSON.stringify(book))
  let timer = rowCompleted(book, undefined, at)
  timer = rowCompleted(book, timer, at + 5 * m)
  assert.equal(timer.elapsed, 10 * m)
  assert.deepEqual(book.workTime.pace, [5 * m])
  assert.equal(worked(book.workTime, at + 5 * m), 15 * m)
  const days = calendarMonth([book], at, at + 5 * m).days
  assert.equal(days[12].ms, 5 * m)
  assert.equal(days[13].ms, 10 * m)
  rowCompleted(book, timer, at + 15 * m)
  assert.equal(worked(book.workTime, at + 15 * m), 25 * m)
  assert.equal(validTime(book.workTime), true)
  assert.equal(validTime({ spans: [], rowEstimates: [{ at, partial: 0, ms: -1 }] }), false)
})

test('explicit pauses checkpoint the visible clock once and combine active parts of one row', () => {
  let book = {}
  let timer = rowCompleted(book, undefined, 0)
  timer = rowCompleted(book, timer, 5 * m)
  pauseEstimate(book, timer, 7 * m)
  pauseEstimate(book, timer, 8 * m)
  book = JSON.parse(JSON.stringify(book))
  assert.equal(validTime(book.workTime), true)
  assert.equal(book.workTime.pausedEstimate.elapsed, 12 * m)
  assert.equal(worked(book.workTime, 50 * m), 12 * m)
  timer = resumeEstimate(book, undefined, 50 * m)
  assert.equal(timer.elapsed, 12 * m)
  pauseEstimate(book, timer, 54 * m)
  timer = resumeEstimate(book, undefined, 85 * m)
  timer = rowCompleted(book, timer, 86 * m)
  assert.deepEqual(book.workTime.pace, [5 * m, 7 * m])
  assert.equal(timer.elapsed, 17 * m)
  assert.equal(worked(book.workTime, 86 * m), 17 * m)
  pauseEstimate(book, timer, 87 * m)
  finishEstimate(book)
  assert.equal(book.workTime.pausedEstimate, undefined)
  assert.equal(worked(book.workTime, 90 * m), 18 * m)
  assert.equal(validTime({ spans: [], pausedEstimate: { elapsed: 1, partial: 2 } }), false)
  assert.equal(validTime({ spans: [], elapsed: 1, pausedEstimate: { elapsed: 1, partial: 0 } }), false)
})

test('time around repeated rewinds counts once without changing pace until the next full interval', () => {
  const pace = [5, 6, 7, 8, 9].map((n) => n * m)
  const book = { workTime: { spans: [], pace: [...pace] } }
  let timer = rowCompleted(book, undefined, 0)
  timer = rowRewound(book, timer, 4 * m)
  timer = rowRewound(book, timer, 6 * m)
  timer = rowRewound(book, timer, 6 * m)
  assert.equal(worked(book.workTime, 6 * m), 13 * m)
  timer = rowCompleted(book, timer, 24 * m)
  assert.deepEqual(book.workTime.estimated, [[0, 24 * m]])
  assert.deepEqual(book.workTime.pace, pace)
  assert.equal(timer.limit, 21 * m)
  timer = rowCompleted(book, timer, 34 * m)
  assert.deepEqual(book.workTime.pace, [...pace.slice(1), 10 * m])
  assert.equal(timer.limit, 24 * m)
  assert.equal(timer.elapsed, 41 * m)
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
  assert.equal(worked(book.workTime, 186 * m), 7 * 31 * m)
  assert.deepEqual(book.workTime.pace, [31 * m])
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
  assert.equal(worked(book.workTime, 29 * m), 0)
  timer = resumeEstimate(book, timer, 44 * m)
  timer = resumeEstimate(book, timer, 44 * m)
  assert.equal(worked(book.workTime, 44 * m), 30 * m)
  timer = rowCompleted(book, timer, 47 * m)
  assert.deepEqual(book.workTime.pace, [33 * m])
  assert.equal(timer.elapsed, 66 * m)
  timer = rowCompleted(book, timer, 77 * m)
  assert.equal(timer.elapsed, 96 * m)
  timer = rowCompleted(book, timer, 800 * m)
  assert.deepEqual(book.workTime.pace, [33 * m])
  assert.equal(worked(book.workTime, 800 * m), 129 * m)
})

test('a paused manual session resumes at confirmation even from zero, without adding a row estimate', () => {
  const book = { workTime: { spans: [], pace: [8 * m] } }
  startManual(book, undefined, 0)
  pauseTimer(book, 0)
  assert.equal(rowCompleted(book, undefined, 90 * m), undefined)
  assert.equal(book.workTime.since, 90 * m)
  rowCompleted(book, undefined, 92 * m)
  assert.equal(book.workTime.since, 90 * m)
  pauseTimer(book, 95 * m)
  assert.equal(book.workTime.elapsed, 5 * m)
  rowCompleted(book, undefined, 125 * m)
  assert.deepEqual(timeTotals(book.workTime, 128 * m), { ms: 8 * m, approximate: false })
  assert.deepEqual(book.workTime.pace, [8 * m])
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
