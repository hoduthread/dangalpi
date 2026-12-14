import test from 'node:test'
import assert from 'node:assert/strict'
import {
  makeBook,
  region,
  move,
  line,
  band,
  markedRow,
  markerPoints,
  crop,
  status,
  parsePiece,
  step,
  sampleText,
  movePiece,
  phase,
  countAt,
  validateRegion,
} from '../src/model.ts'
test('marker follows the starting chart row or detected text band, never a whole paragraph', () => {
  const b = makeBook('a', 'A', 'pdf', 'a.pdf', 2)
  const chart = region(0, [0.1, 0.25, 0.8, 0.5], 'A', 20, 5)
  const text = region(1, [0.1, 0.1, 0.8, 0.5], 'B', 2, 0)
  text.bands = [
    [0.12, 0.16],
    [0.38, 0.4],
  ]
  b.regions = [chart, text]
  assert.deepEqual(markedRow(b, [0.25, 0.26]), [0.25, 0.275])
  assert.equal(markedRow(b, [0.02, 0.26]), undefined)
  b.page = 1
  assert.deepEqual(markedRow(b, [0.2, 0.39]), [0.38, 0.4])
  text.mode = 1
  assert.equal(markedRow(b, [0.2, 0.39]), undefined)
})
test('reverse swipes, taps and oversized highlights respect the visible paper', () => {
  const clip = [0.125, 0.25, 0.5, 0.5]
  const row = [0.25, 0.375]
  assert.deepEqual(markerPoints(0.5, 0, row, 1, 1, clip), [
    [0.125, 0.25],
    [0.5, 0.375],
  ])
  assert.deepEqual(markerPoints(0.25, 0.25, row, 1, 1, clip), [
    [0.1875, 0.25],
    [0.3125, 0.375],
  ])
  assert.deepEqual(markerPoints(0.25, 0.75, row, 2, 1, clip), [
    [0.25, 0.25],
    [0.625, 0.4375],
  ])
})
test('chart bottom to top, repeat, page crossing, manual finish and rollback', () => {
  const b = makeBook('a', 'A', 'pdf', 'a.pdf', 2)
  const r = region(0, [0, 0, 1, 1], 'A', 24, 5)
  r.times = 2
  b.regions = [r, region(1, [0, 0, 1, 1], 'B', 2, 4)]
  for (let i = 0; i < 48; i++) {
    assert.equal(line(r), 23 - (i % 24))
    assert.equal(band(r)[1], (23 - (i % 24)) / 24)
    if (i === 12) assert.ok(Math.abs(crop(b)[3] - 5 / 24) < 1e-6)
    move(b, 1)
  }
  assert.equal(b.page, 1)
  move(b, 1)
  move(b, 0)
  assert.equal(b.index, 2)
  move(b, -1)
  assert.equal(b.regions[1].done, 1)
  move(b, -1)
  move(b, -1)
  assert.equal(b.index, 0)
  assert.equal(r.done, 47)
  assert.equal(b.page, 0)
})
test('linked counts do not reset with chart repeat', () => {
  const r = region(0, [0, 0, 1, 1], 'A', 6, 2)
  r.times = 4
  r.initial = 80
  r.done = 11
  r.counters = [4, 6, 12].map((n) => ({
    label: 'task',
    start: n,
    interval: n,
    times: 0,
    delta: n === 6 ? -2 : 0,
  }))
  assert.equal(status(r).due.length, 3)
  assert.equal(status(r).before, 78)
  assert.equal(status(r).after, 76)
  assert.equal(validateRegion(r), '')
  r.initial = 2
  assert.ok(validateRegion(r))
})
test('Korean import, unknown work, measurement rollback', () => {
  const p = parsePiece(sampleText + '\n손으로 위치를 확인한다', '몸판')
  assert.equal(p.cast_on, 80)
  assert.equal(p.sections.length, 2)
  assert.equal(p.rules.length, 1)
  assert.equal(countAt(p, 50), 70)
  for (let i = 0; i < 51; i++) movePiece(p, true)
  assert.equal(phase(p), 'manual')
  movePiece(p, true)
  assert.equal(countAt(p, 50), null)
  p.corrections.push({ step: step(p), row: 50, manual: 1, count: 75 })
  assert.equal(countAt(p, 50), 75)
  movePiece(p, false)
  assert.equal(countAt(p, 50), 70)
})
