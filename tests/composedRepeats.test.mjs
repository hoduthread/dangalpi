import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  region,
  limit,
  validateRegion,
  matchingRows,
  upcoming,
  finalStitches,
  status,
  partCounts,
  line,
  band,
  face,
  duplicateRegion,
} from '../src/model.ts'
import { repeatStep, validRepeat, visits, fitsRange } from '../src/repeats.ts'
import { editRowTask } from '../src/patternTasks.ts'
import { toggleBoundary, splitLine } from '../src/groupBands.ts'

const build = (rows, times, ...blocks) => ({
  ...region(0, [0, 0, 1, 1], 'written', rows, times === 1 ? 0 : 2),
  initial: 40,
  times,
  face: 1,
  repeatRanges: blocks.map(([from, to, times, last]) => ({ from, to, times, last })),
})
function verify(r, expected) {
  assert.equal(validateRegion(r), '')
  assert.equal(limit(r), expected.length)
  assert.deepEqual(
    expected.map((_, i) => repeatStep(r, i).source),
    expected,
  )
  for (let row = 1; row <= r.rows; row++) {
    const v = visits(r, row)
    const pos = expected.flatMap((x, i) => (x === row ? [i + 1] : []))
    assert.equal(v.times, pos.length)
    assert.deepEqual(
      pos.map((_, i) => v.at(i)),
      pos,
    )
    for (let i = 0; i <= expected.length; i++)
      assert.equal(v.countThrough(i), pos.filter((a) => a <= i).length)
  }
}
test('a 4-row cycle with 1–2 three times is 40 rows in five cycles', () => {
  const r = build(4, 5, [1, 2, 3])
  r.first = 11
  r.counters = editRowTask(r, 1, undefined, 2)
  r.counters = editRowTask(r, 2, undefined, -1, 'last')
  r.counters = editRowTask(r, 4, undefined, -2, 'first')
  verify(r, Array(5).fill([1, 2, 1, 2, 1, 2, 3, 4]).flat())
  assert.equal(finalStitches(r), 67)
  assert.equal(status({ ...r, done: 37 }).delta, -1)
  assert.equal(status({ ...r, done: 39 }).delta, 0)
  assert.equal(status({ ...r, done: 8 }).before, 44)
  assert.equal(upcoming({ ...r, done: 7 })[0].row, 19)
  assert.deepEqual(matchingRows(r, 67), [38, 39, 40])
  assert.deepEqual(
    repeatStep(r, 10).path.map(({ pass, times }) => ({ pass, times })),
    [
      { pass: 2, times: 5 },
      { pass: 2, times: 3 },
    ],
  )
})
test('nested loops may share one endpoint and truncate the outer pass', () => {
  const r = build(6, 1, [2, 5, 2], [3, 4, 2])
  verify(r, [1, 2, 3, 4, 3, 4, 5, 2, 3, 4, 3, 4, 5, 6])
  const q = build(6, 2, [1, 5, 2, 3], [1, 2, 2], [3, 4, 2], [6, 6, 2])
  q.links = { rows: Array(6).fill([0, 0, 1, 1]), last: 2 }
  verify(q, [1, 2, 1, 2, 3, 4, 3, 4, 5, 1, 2, 1, 2, 3, 6, 6, 1, 2, 1, 2])
  assert.ok(!validRepeat(build(6, 1, [1, 4, 2], [3, 5, 3])))
  assert.ok(!fitsRange(r.repeatRanges, 1, 3))
  assert.ok(!fitsRange(r.repeatRanges, 2, 5))
  assert.ok(fitsRange(r.repeatRanges, 3, 3))
  assert.ok(!validRepeat(build(10, 500, [2, 6, 2000])))
})
test('shared rows and inner repeats cycle indefinitely until measured', () => {
  const r = { ...build(5, 1, [2, 3, 2]), mode: 3, targetCm: 15, parts: [{ name: 'A', initial: 40 }] }
  r.links = { rows: [0, 1, 2, 3, 0].map((i) => [0, i / 4, 1, 0.25]) }
  r.counters = editRowTask(r, 2, 0, 2)
  r.counters = editRowTask(r, 4, 0, -1, 'first')
  assert.equal(validateRegion(r), '')
  assert.equal(finalStitches(r), null)
  for (let i = 0; i < 100; i++) {
    r.done = i
    const k = i % 7,
      n = [1, 2, 3, 2, 3, 4, 5][k]
    assert.equal(line(r) + 1, n)
    assert.deepEqual(band(r), r.links.rows[n - 1])
    assert.equal(
      status(r).before,
      40 + 4 * Math.floor(i / 7) + 2 * Number(k > 1) + 2 * Number(k > 3) - Number(i > 5),
    )
    assert.equal(partCounts(r)[0].before, status(r).before)
    assert.match(face(r), i % 2 ? /WS/ : /RS/)
  }
})
test('merge and split shift both repeat levels and preserve the source for shaping', () => {
  let r = build(6, 3, [2, 5, 2], [3, 4, 2])
  r.counters = editRowTask(r, 4, undefined, 1)
  assert.equal(toggleBoundary(r, 1), undefined)
  r = { ...r, ...toggleBoundary(r, 2) }
  assert.equal(finalStitches(r), 52)
  assert.equal(limit(r), 30)
  r = { ...r, ...toggleBoundary(r, 2) }
  assert.equal(limit(r), 42)
  assert.equal(finalStitches(duplicateRegion(r)), 52)
  r = { ...r, ...splitLine(r, 2) }
  assert.equal(limit(r), 54)
  assert.equal(validateRegion(r), '')
})
