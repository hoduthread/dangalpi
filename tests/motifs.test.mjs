import test from 'node:test'
import assert from 'node:assert/strict'
import { motifRow, validMotifs } from '../src/motifs.ts'
import { duplicateRegion, line, region, status, validateRegion } from '../src/model.ts'

test('motifs advance by knitted rows through partial repeats independently of shaping', () => {
  const r = region(0, [0, 0, 1, 1], 'Sample', 5, 2)
  r.first = 11
  r.times = 1
  r.repeatRanges = [{ from: 2, to: 3, times: 3 }]
  r.initial = 40
  r.counters = [{ label: 'inc', start: 12, interval: 3, times: 2, delta: 2 }]
  r.motifs = [
    { name: 'Wave', first: 2, rows: 3 },
    { name: 'Leaf', first: 1, rows: 4 },
  ]
  assert.ok(!validateRegion(r))
  const steps = [0, 1, 2, 3, 4, 5, 6, 7, 8].map((done) => ({ ...r, done }))
  assert.deepEqual(
    steps.map((s) => line(s)),
    [0, 1, 2, 1, 2, 1, 2, 3, 4],
  )
  assert.deepEqual(
    steps.map((s) => motifRow(s.motifs[0], s.done)),
    [2, 3, 1, 2, 3, 1, 2, 3, 1],
  )
  assert.deepEqual(
    steps.map((s) => motifRow(s.motifs[1], s.done)),
    [1, 2, 3, 4, 1, 2, 3, 4, 1],
  )
  assert.deepEqual(
    steps.map((s) => status(s).after),
    [40, 42, 42, 42, 44, 44, 44, 44, 44],
  )
  const copy = duplicateRegion(steps[7])
  assert.equal(motifRow(copy.motifs[0], copy.done), 2)
  assert.equal(motifRow(copy.motifs[1], copy.done), 1)
})
test('validate optional motif settings and chart crops from backups', () => {
  const r = region(0, [0, 0, 1, 1], 'Test', 12, 1)
  const chart = { page: 1, rect: [0, 0, 0.8, 0.5] }
  const m = { name: 'Diamond', first: 4, rows: 4, chart }
  assert.ok(validMotifs(undefined))
  assert.ok(validMotifs([m], 2))
  assert.equal(validMotifs([m], 1), false)
  for (const motifs of [
    null,
    {},
    [null],
    [{ ...m, rows: 1.5 }],
    [{ ...m, name: ' ' }],
    [{ ...m, first: 5 }],
    [{ ...m, first: 0 }],
    [{ ...m, chart: { ...chart, rect: [0.5, 0, 1, 0.2] } }],
  ]) {
    assert.ok(validateRegion({ ...r, motifs }))
  }
})
