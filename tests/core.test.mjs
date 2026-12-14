import test from 'node:test'
import assert from 'node:assert/strict'
import {
  makeBook,
  region,
  move,
  line,
  band,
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
