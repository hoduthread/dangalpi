import assert from 'node:assert/strict'
import test from 'node:test'
import { region, band, limit, validateRegion } from '../src/model.ts'
import { lineRows, sourceLines, toggleBoundary, validLineGroups } from '../src/groupBands.ts'

function sample() {
  const r = region(0, [0, 0, 1, 1], 'wrap', 4, 2)
  r.bands = [
    [0, 0.1],
    [0.2, 0.3],
    [0.4, 0.5],
    [0.6, 0.7],
  ]
  return r
}
const toggle = (r, i) => ({ ...r, ...toggleBoundary(r, i) })

test('one wrapped instruction counts once in every pass, even after saving', () => {
  const r = sample()
  const joined = JSON.parse(JSON.stringify(toggle(r, 1)))
  assert.ok(!validateRegion(joined))
  assert.equal(limit(joined), 6)
  assert.deepEqual(lineRows(joined, sourceLines(joined)), [1, 2, 2, 3])
  assert.deepEqual(joined.bands, [
    [0, 0.1],
    [0.2, 0.5],
    [0.6, 0.7],
  ])
  assert.deepEqual(band({ ...joined, done: 4 }), [0, 0.2, 1, 0.3])
  const split = toggle(joined, 1)
  assert.deepEqual(split.bands, r.bands)
  assert.equal(split.sourceBands, undefined)
  assert.equal(limit(split), 8)
})

test('a longer group can be split in the middle, including evenly divided images', () => {
  const r = sample()
  r.bands = []
  const joined = toggle(toggle(toggle(r, 0), 2), 1)
  assert.equal(joined.rows, 1)
  assert.ok(validLineGroups(joined))
  const split = toggle(joined, 1)
  assert.deepEqual(split.bands, [
    [0, 0.5],
    [0.5, 1],
  ])
  assert.deepEqual(lineRows(split, sourceLines(split)), [1, 1, 2, 2])
})

test('keep partial repeat and last-pass edges intact', () => {
  const r = sample()
  r.times = 1
  r.repeatRanges = [{ from: 2, to: 4, times: 3, last: 3 }]
  assert.equal(toggleBoundary(r, 0), undefined)
  assert.equal(toggleBoundary(r, 2), undefined)
  const joined = toggle(r, 1)
  assert.deepEqual(joined.repeatRanges, [{ from: 2, to: 3, times: 3, last: 2 }])
  assert.ok(!validateRegion(joined))
  assert.deepEqual(toggle(joined, 1).repeatRanges, r.repeatRanges)
  delete r.repeatRanges
  r.repeatRange = { from: 3, to: 4 }
  assert.deepEqual(toggle(r, 0).repeatRange, { from: 2, to: 3 })
  assert.ok(!validateRegion(toggle(r, 0)))
})

test('reject invalid group metadata and skip manual mappings or charts', () => {
  const r = sample()
  const joined = toggle(r, 1)
  assert.ok(
    validateRegion({
      ...joined,
      sourceBands: [
        [0, 0.1],
        [0.2, 0.3],
        [0.4, 0.6],
        [0.6, 0.7],
      ],
    }),
  )
  assert.ok(validateRegion({ ...joined, sourceBands: [...r.bands, null] }))
  assert.equal(toggleBoundary({ ...r, mode: 5 }, 1), undefined)
  assert.equal(toggleBoundary({ ...r, links: { rows: [] } }, 1), undefined)
  assert.equal(toggleBoundary(r, 3), undefined)
})
