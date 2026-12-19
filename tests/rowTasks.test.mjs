import test from 'node:test'
import assert from 'node:assert/strict'
import {
  partCounts,
  withinRow,
  status,
  validateRegion,
  region,
  duplicateRegion,
  move,
  makeBook,
} from '../src/model.ts'
import { pdfSizes } from '../src/pdfSizes.ts'
import { sizeHits } from '../src/sizeHighlights.ts'

function example() {
  const r = region(0, [0, 0, 1, 1], 'Test', 10)
  r.first = 3
  r.parts = [
    { name: 'A', initial: 12 },
    { name: 'B', initial: 20 },
  ]
  r.initial = 32
  r.counters = [
    { label: 'add', start: 3, times: 3, interval: 2, delta: 2, part: 0 },
    { label: 'bind off', start: 3, times: 2, interval: 3, delta: -1, part: 1, within: 4 },
  ]
  return r
}

test('piece deltas add up, including simultaneous changes, across row jumps', () => {
  const r = example()
  assert.equal(validateRegion(r), '')
  for (let done = 0; done < 10; done++) {
    r.done = done
    const totals = status(r)
    for (const key of ['before', 'after'])
      assert.equal(
        partCounts(r).reduce((sum, p) => sum + p[key], 0),
        totals[key],
      )
  }
  r.done = 3
  assert.deepEqual(partCounts(r), [
    { name: 'A', before: 16, after: 16 },
    { name: 'B', before: 19, after: 18 },
  ])
  for (const data of [{ part: 2 }, { part: undefined }, { delta: -12 }, { within: 1.3 }, { count: 5 }]) {
    const bad = example()
    Object.assign(bad.counters[1], data)
    assert.ok(validateRegion(bad))
  }
  assert.ok(validateRegion({ ...r, initial: 2 }))
})

test('a within-row count never multiplies shaping, advances the chart, or transfers to a new row', () => {
  const b = makeBook('sample', 'Test', 'pdf', 'sample.pdf', 1)
  const r = example()
  b.regions.push(r)
  r.counters[1].count = 3
  assert.equal(withinRow(r)[0].count, 3)
  assert.equal(status(r).after, 33)
  assert.equal(withinRow(duplicateRegion(r))[0].count, 0)
  b.log = [{ point: { index: 0, rows: [[0, 0]], counts: [[1, 3]] } }]
  move(b, 1)
  assert.deepEqual(withinRow(r), [])
  move(b, -1)
  assert.equal(withinRow(r)[0].count, 3)
  for (let i = 0; i < 3; i++) move(b, 1)
  assert.equal(withinRow(r)[0].count, 0)
})

test('known sample annotations do not mask sizes or turn arbitrary suffixes into sizes', () => {
  const labels = ['XS', 'S', 'M', 'L']
  for (const line of [
    '사이즈: XS (S) M (L) / 샘플 사이즈 - S',
    'Sizes: XS S M L | Sample size: L',
    'サイズ XS S M L／着用サイズ：M',
  ])
    assert.deepEqual(pdfSizes(line), labels)
  assert.equal(pdfSizes('Sizes: XS S M L / Sample size: XL'), undefined)
  assert.equal(pdfSizes('Sizes: XS S M L / unknown'), undefined)
  const text = '7 (7) 8 (8) sts'
  assert.deepEqual(sizeHits(text, { labels, index: 1, position: 2 }), [{ start: 3, value: '7' }])
})
