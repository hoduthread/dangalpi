import { test } from 'node:test'
import assert from 'node:assert/strict'
import { repeatPlan, repeatStep, validRepeat } from '../src/repeats.ts'
import {
  band,
  crop,
  duplicateRegion,
  face,
  finalStitches,
  limit,
  line,
  makeBook,
  move,
  region,
  rowProgress,
  status,
  validateRegion,
} from '../src/model.ts'

function sleeve() {
  const r = region(0, [0, 0, 1, 1], '소매', 12, 2)
  r.repeatRange = { from: 3, to: 10 }
  r.times = 5
  r.face = 1
  return r
}

test('two independent blocks keep their gaps, pass counts and actual row numbers in both directions', () => {
  const r = region(0, [0, 0, 1, 1], 'sample', 10, 2)
  r.times = 1
  r.repeatRanges = [
    { from: 3, to: 5, times: 5 },
    { from: 8, to: 10, times: 3 },
  ]
  r.face = 1
  r.first = 31
  const b = makeBook('sample', 'sample', 'pdf')
  b.regions = [r]
  const rows = [1, 2, ...Array(5).fill([3, 4, 5]).flat(), 6, 7, ...Array(3).fill([8, 9, 10]).flat()]
  assert.equal(validateRegion(r), '')
  assert.equal(limit(r), 28)
  assert.equal(rowProgress(b).goal, 28)
  for (const [i, source] of rows.entries()) {
    assert.equal(line(r) + 1, source)
    assert.equal(status(r).row, 31 + i)
    const step = repeatStep(r, i)
    const middle = i >= 2 && i < 17
    assert.equal(
      step.pass,
      middle ? 1 + Math.floor((i - 2) / 3) : i >= 19 ? 1 + Math.floor((i - 19) / 3) : 0,
    )
    assert.equal(step.times, middle ? 5 : i >= 19 ? 3 : 1)
    if (i === 17 || i === 18) assert.equal(step.phase, 'between')
    move(b, 1)
  }
  assert.equal(b.index, 1)
  for (const source of rows.reverse()) {
    move(b, -1)
    assert.equal(line(r) + 1, source)
  }
  const copy = duplicateRegion(r)
  copy.mode = 5
  copy.done = 22
  assert.equal(line(copy), 2)
  copy.repeatRanges[1].times = 4
  assert.equal(limit(copy), 31)
  assert.equal(limit(r), 28)
})

test('range validation rejects conflicting, overlapping, fractional or out-of-bounds blocks', () => {
  const s = { rows: 10, times: 1 }
  const a = { from: 1, to: 3, times: 2 }
  const b = { from: 4, to: 4, times: 7 }
  for (const repeatRanges of [
    null,
    [],
    {},
    [null],
    [a, a],
    [b, a],
    [a, { ...b, from: 3 }],
    [{ ...a, to: 11 }],
    [{ ...a, times: 1 }],
    [{ ...a, times: 2.1 }],
    [{ ...a, last: 4 }],
    [{ ...a, from: 0 }],
  ])
    assert.equal(validRepeat({ ...s, repeatRanges }), false)
  assert.ok(validRepeat({ ...s, times: 4, repeatRanges: [a] }))
  assert.equal(repeatPlan({ ...s, times: 4, repeatRanges: [a] }).total, 52)
  assert.ok(!validRepeat({ ...s, repeatRange: a, repeatRanges: [a] }))
  const spec = { ...s, repeatRanges: [{ ...a, last: 2 }, b] }
  assert.ok(validRepeat(spec))
  assert.equal(repeatPlan(spec).total, 18)
  assert.deepEqual(
    Array.from({ length: 18 }, (_, i) => repeatStep(spec, i).source),
    [1, 2, 3, 1, 2, 4, 4, 4, 4, 4, 4, 4, 5, 6, 7, 8, 9, 10],
  )
})

test('intro, five middle passes and outro across focus, shaping, undo and section boundaries', () => {
  const r = sleeve()
  r.first = 21
  r.initial = 50
  r.counters = [{ label: 'inc', start: 21, interval: 4, times: 0, delta: 2 }]
  const b = makeBook('sleeve', 'sleeve', 'pdf')
  b.window = 0
  b.regions = [r, region(0, [0, 0, 1, 1], 'next')]
  assert.equal(validateRegion(r), '')
  assert.equal(limit(r), 44)
  assert.equal(rowProgress(b).goal, 45)
  assert.equal(finalStitches(r), 72)
  const expected = [1, 2, ...Array(5).fill([3, 4, 5, 6, 7, 8, 9, 10]).flat(), 11, 12]
  for (const [done, n] of expected.entries()) {
    assert.equal(line(r), n - 1)
    const step = repeatStep(r, done)
    assert.equal(step.pass, done < 2 || done >= 42 ? 0 : 1 + Math.floor((done - 2) / 8))
    assert.equal(status(r).row, 21 + done)
    assert.equal(status(r).delta, done % 4 === 0 ? 2 : 0)
    // The first and last rows have padding on just one side at the edge of the page.
    const [, top, , height] = crop(b)
    assert.ok(Math.abs(top - Math.max(0, (n - 1) / 12 - 0.004)) < 1e-8)
    assert.ok(Math.abs(top + height - Math.min(1, n / 12 + 0.004)) < 1e-8)
    move(b, 1)
  }
  assert.equal(b.index, 1)
  for (const n of expected.reverse()) {
    move(b, -1)
    assert.equal(line(r), n - 1)
  }
})

test('short final pass stops at the chosen source row and still plays the ending', () => {
  const r = sleeve()
  const rows = Array.from({ length: r.rows }, (_, i) => [0, i / 12, 1, 1 / 12])
  r.links = { rows, last: 6, partner: { page: 1, rect: [0, 0, 1, 1], rows: rows.slice().reverse() } }
  assert.equal(validateRegion(r), '')
  assert.equal(limit(r), 40)
  const sources = []
  for (r.done = 34; r.done < 40; r.done++) {
    sources.push(line(r) + 1)
    assert.deepEqual(band(r), rows[line(r)])
  }
  assert.deepEqual(sources, [3, 4, 5, 6, 11, 12])
  assert.equal(validateRegion(r, true), '')
  r.links.last = 2
  assert.ok(validateRegion(r, true))
})

test('chart direction follows actual rows across an odd-length repeat', () => {
  const r = sleeve()
  r.mode = 5
  r.repeatRange = { from: 3, to: 5 }
  r.times = 2
  r.done = 2
  const first = face(r)
  assert.equal(line(r), 9)
  r.done = 5
  assert.equal(line(r), 9)
  assert.notEqual(face(r), first)
  r.done = 8
  assert.equal(line(r), 6)
  assert.equal(limit(r), 15)
})

test('validates repeat bounds, supports a single repeated row and keeps large plans bounded', () => {
  const r = sleeve()
  for (const repeatRange of [
    null,
    {},
    { from: 0, to: 4 },
    { from: 2.5, to: 3 },
    { from: 4, to: 3 },
    { from: 2, to: 13 },
  ]) {
    assert.ok(validateRegion({ ...r, repeatRange }))
  }
  assert.ok(validateRegion({ ...r, mode: 3 }))
  assert.ok(!validRepeat({ ...r, rows: 99999, repeatRange: undefined, times: 99999 }))
  r.repeatRange = { from: 1, to: 1 }
  assert.equal(repeatPlan(r).total, 16)
  assert.equal(repeatStep(r, 4).source, 1)
  assert.equal(repeatStep(r, 5).source, 2)
  r.repeatRange = { from: 12, to: 12 }
  assert.equal(repeatStep(r, 15).pass, 5)
})

test('section copies keep their own notes, tasks, links and range, and reset both cursors', () => {
  const r = sleeve()
  r.done = 44
  r.cursor = 9
  r.notes[3] = 'note'
  r.counters = [{ label: 'inc', start: 1, times: 0, interval: 3, delta: 1 }]
  r.links = { rows: Array.from({ length: 12 }, () => [0, 0, 1, 1]) }
  const copy = duplicateRegion(r)
  assert.equal(copy.done, 0)
  assert.equal(copy.cursor, 0)
  assert.equal(copy.notes[3], 'note')
  assert.equal(limit(copy), 44)
  assert.equal(validateRegion(copy), '')
  copy.notes[3] = 'new'
  copy.counters[0].delta = 4
  copy.repeatRange.from = 2
  copy.links.rows[0][1] = 0.2
  assert.equal(r.done, 44)
  assert.equal(r.cursor, 9)
  assert.equal(r.notes[3], 'note')
  assert.equal(r.counters[0].delta, 1)
  assert.equal(r.repeatRange.from, 3)
  assert.equal(r.links.rows[0][1], 0)
})
