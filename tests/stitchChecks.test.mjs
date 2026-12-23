import test from 'node:test'
import assert from 'node:assert/strict'
import { makeBook, move, region, status, duplicateRegion, parsePiece, sampleText } from '../src/model.ts'
import { newWork } from '../src/projects.ts'
import { stitchCheckStatus, toggleStitchCheck, trimStitchChecks, validChecks } from '../src/stitchChecks.ts'

test('checks use completed rows and the count before the next row across chart repeats', () => {
  const b = makeBook('a', 'A', 'pdf')
  const r = region(0, [0, 0, 1, 1], 'A', 4, 5)
  b.regions = [r]
  r.times = 3
  r.initial = 120
  r.first = 21
  r.counters = [{ label: 'inc', start: 22, interval: 4, times: 2, delta: 2 }]
  const state = () => stitchCheckStatus(b, status(r).before)
  toggleStitchCheck(b, 120)
  b.stitchReminder = { interval: 0, shaping: true }
  move(b, 1)
  assert.equal(status(r).after, 122)
  assert.equal(state().due, false)
  for (let i = 0; i < 5; i++) move(b, 1)
  assert.deepEqual(state(), { last: { done: 0, count: 120 }, checked: false, due: true, rows: 6, delta: 4 })
  toggleStitchCheck(b, 124)
  assert.equal(state().due, false)
  move(b, -1)
  trimStitchChecks(b)
  assert.equal(state().delta, 2)
  move(b, 1)
  assert.equal(state().checked, false)
  assert.equal(duplicateRegion(r).stitchChecks, undefined)
  assert.equal(newWork(b).regions[0].stitchChecks, undefined)
})

test('periodic checks can be undone and separate sections and free counts are independent', () => {
  const b = makeBook('a', 'A', 'image')
  b.freeRows = 30
  assert.equal(stitchCheckStatus(b, 20).due, false)
  toggleStitchCheck(b, 20)
  b.stitchReminder = { interval: 2, shaping: false }
  move(b, 1)
  assert.equal(stitchCheckStatus(b, 20).due, false)
  move(b, 1)
  assert.equal(stitchCheckStatus(b, 20).due, true)
  toggleStitchCheck(b, 20)
  assert.equal(stitchCheckStatus(b, 20).checked, true)
  toggleStitchCheck(b, 20)
  assert.equal(stitchCheckStatus(b, 20).rows, 2)
  b.regions = [region(0, [0, 0, 1, 1], 'A'), region(0, [0, 0, 1, 1], 'B')]
  assert.equal(stitchCheckStatus(b, 20).last, undefined)
  toggleStitchCheck(b, 20)
  move(b, 1)
  assert.equal(stitchCheckStatus(b, 20).last, undefined)
  assert.equal(newWork(b).stitchChecks, undefined)
})

test('text pieces and corrected counts do not reuse another check', () => {
  const b = makeBook('a', 'A', 'text')
  b.pieces = [parsePiece(sampleText, 'A'), parsePiece(sampleText, 'B')]
  toggleStitchCheck(b, 80)
  assert.equal(stitchCheckStatus(b, 81).checked, false)
  toggleStitchCheck(b, 81)
  assert.deepEqual(b.pieces[0].stitchChecks, [{ done: 0, count: 81 }])
  b.active = 1
  assert.equal(stitchCheckStatus(b, 81).last, undefined)
  assert.equal(newWork(b).pieces[0].stitchChecks, undefined)
})

test('invalid, out-of-order or future checks are rejected', () => {
  const c = { done: 5, count: 100 }
  assert.equal(validChecks(undefined, 0), true)
  assert.equal(validChecks([c], 5), true)
  assert.equal(validChecks([c], 4), false)
  assert.equal(validChecks([c, c], 6), false)
  assert.equal(validChecks([{ ...c, count: 0 }], 5), false)
})
