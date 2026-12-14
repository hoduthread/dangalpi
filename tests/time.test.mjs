import test from 'node:test'
import assert from 'node:assert/strict'
import {
  clockTime,
  dayStart,
  elapsed,
  pauseTimer,
  rowsToday,
  startTimer,
  validTime,
  worked,
} from '../src/workTime.ts'

test('timer splits at local midnight, excludes pauses and does not double count repeated controls', () => {
  const b = {}
  const midnight = new Date(2026, 11, 15).getTime()
  startTimer(b, midnight - 90000)
  startTimer(b, midnight - 10000)
  const now = midnight + 35000
  assert.equal(dayStart(now), midnight)
  assert.equal(worked(b.workTime, now, midnight), 35000)
  pauseTimer(b, now)
  pauseTimer(b, now + 10000)
  startTimer(b, now + 20000)
  assert.equal(worked(b.workTime, now + 45000, midnight), 60000)
  assert.equal(elapsed(b.workTime, now + 45000), 150000)
  assert.equal(clockTime(worked(b.workTime, now + 45000)), '00:02:30')
  assert.equal(validTime(b.workTime), true)
  assert.equal(validTime({ spans: [[20, 0]] }), false)
})

test('daily count distinguishes pieces, setup, skipped rows and work completed yesterday', () => {
  const at = new Date(2026, 11, 15, 11).getTime()
  const row = (piece, n, action = n + '단 완료') => ({
    point: { piece, progress: { completed_rows: n } },
    at,
    action,
  })
  const entries = [
    { ...row(0, 1), at: dayStart(at) - 1 },
    row(0, 2),
    row(0, 3),
    row(0, 2, '되돌림'),
    row(0, 10, '단수 변경'),
    row(1, 0, '코잡기 완료'),
    row(1, 1),
    row(1, 2),
    row(1, 2, '부위 완성'),
  ]
  assert.equal(rowsToday(entries, at), 3)
  assert.equal(rowsToday(entries, at + 86400000), 0)
})
