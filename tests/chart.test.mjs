import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chartDirection, acrossProgress, countAcross } from '../src/chart.ts'
import { makeBook, region, move, line, status, validateRegion } from '../src/model.ts'

function chart() {
  return {
    ...region(0, [0, 0, 1, 1], 'chart', 3, 5),
    face: 1,
    times: 3,
    initial: 120,
    across: { stitches: 8, repeats: 12, single: false },
  }
}
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-10, a + ' != ' + b)

test('an odd chart repeats vertically without restarting flat knitting direction', () => {
  const r = chart()
  r.first = 42
  for (const [face, expected] of [
    [1, 'rlrlrl'],
    [2, 'lrlrlr'],
    [3, 'rrrrrr'],
  ]) {
    r.face = face
    for (let i = 0; i < 6; i++) {
      r.done = i
      assert.equal(line(r), 2 - (i % 3))
      assert.equal(chartDirection(r)[0], expected[i])
      assert.notEqual(chartDirection({ ...r, reverseChart: true })[0], expected[i])
    }
  }
  assert.equal(chartDirection({ ...r, face: 0 }), null)
  assert.equal(chartDirection({ ...r, mode: 2 }), null)
})

test('all repeats or just one printed repeat map each stitch to the correct cell in both directions', () => {
  for (const single of [true, false])
    for (const face of [1, 2]) {
      const r = chart()
      r.face = face
      r.across.single = single
      for (let n = 0; n < 96; n++) {
        const p = acrossProgress(r)
        const columns = single ? 8 : 96
        const offset = face === 1 ? columns - 1 - (n % columns) : n % columns
        near(p.x, offset / columns)
        near(p.cell, 1 / columns)
        near(p.left, (Math.floor(offset / 8) * 8) / columns)
        assert.equal(p.repeat, Math.floor(n / 8))
        assert.ok(!p.finished)
        countAcross(r, 1, false)
      }
      countAcross(r, 1, true)
      assert.equal(acrossProgress(r).finished, true)
      assert.equal(r.cursor, 96)
      assert.equal(r.done, 0)
      assert.equal(status(r).after, 120)
      countAcross(r, -1, true)
      assert.equal(r.cursor, 88)
    }
})

test('horizontal progress never carries forward and undo looks up the row even across sections', () => {
  const b = makeBook('test', 'sample', 'demo')
  const r = chart()
  b.regions = [r, chart()]
  r.done = 8
  countAcross(r, 1, true)
  countAcross(r, 1, false)
  b.log = [
    {
      point: {
        index: 0,
        rows: [
          [8, 9],
          [0, 0],
        ],
      },
    },
  ]
  move(b, 1)
  assert.equal(b.index, 1)
  assert.equal(r.cursor, 0)
  move(b, -1)
  assert.deepEqual([b.index, r.done, r.cursor], [0, 8, 9])
  countAcross(r, -1, true)
  countAcross(r, -1, true)
  assert.equal(r.cursor, 1)
  countAcross(r, -1, false)
  assert.equal(r.cursor, 0)
})

test('old charts are optional and invalid horizontal grids are rejected before restore', () => {
  const r = chart()
  assert.equal(validateRegion(region(0, [0, 0, 1, 1], 'old', 2, 5)), '')
  for (const bad of [
    null,
    {},
    { ...r.across, stitches: 0 },
    { ...r.across, stitches: 1.5 },
    { ...r.across, repeats: -1 },
    { ...r.across, repeats: 99999 },
    { ...r.across, single: 1 },
  ])
    assert.ok(validateRegion({ ...r, across: bad }))
  for (const change of [
    { mode: 2 },
    { face: 0 },
    { face: 8 },
    { cursor: 97 },
    { cursor: -2 },
    { reverseChart: 2 },
  ])
    assert.ok(validateRegion({ ...r, ...change }))
  assert.ok(!validateRegion({ ...r, cursor: 96 }))
})
