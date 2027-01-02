import test from 'node:test'
import assert from 'node:assert/strict'
import { band, crop, locate, markedRow, makeBook, region, validateRegion } from '../src/model.ts'
import {
  gridBounds,
  gridContains,
  gridMap,
  gridPin,
  chartView,
  fromView,
  inView,
  validChartCorners,
} from '../src/chartGeometry.ts'

const make = () => ({
  ...region(0, [0.4, 0.58, 0.24, 0.18], 'A', 24, 5),
  face: 1,
  chartCorners: [
    [0.403, 0.59],
    [0.639, 0.594],
    [0.641, 0.76],
    [0.396, 0.754],
  ],
})
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' vs ' + b)
test('a small photo chart has its own scale and reversible projective coordinates', () => {
  const r = make(),
    grid = gridMap(r.chartCorners)
  assert.ok(validChartCorners(r))
  assert.ok(!validateRegion(r))
  for (let i = 0; i < 24; i++) {
    const [x, y, w, h] = band(r, i)
    for (const u of [0, 0.15, 0.5, 0.9, 1]) {
      const v = (i + 0.5) / 24
      const p = grid.at(u, v)
      assert.ok(gridContains(r, p))
      const [s, t] = grid.inverse(p)
      near(s, u)
      near(t, v)
      assert.equal(locate(r, p[1], p[0]), i)
      assert.ok(p[0] >= x - 1e-9 && p[0] <= x + w + 1e-9 && p[1] > y && p[1] < y + h)
      const g = gridPin(r, { page: 0, x: p[0], rect: [x, y, w, h] })
      near(g.u, u)
    }
  }
  assert.equal(gridContains(r, [0.4, 0.58]), false)
  const view = chartView(r.rect)
  const points = fromView(view, inView(view, r.chartCorners))
  points.flat().forEach((x, i) => near(x, r.chartCorners.flat()[i]))
})
test('chart window covers the outer ends of each visible row through bottom-up repeats', () => {
  const b = makeBook('id', 'test', 'image')
  const r = make()
  r.times = 2
  b.regions = [r]
  const grid = gridMap(r.chartCorners)
  for (const done of [0, 1, 11, 22, 23, 24, 47]) {
    r.done = done
    const i = 23 - (done % 24)
    b.window = 0
    assert.deepEqual(crop(b), gridBounds(r, i, i + 1))
    b.window = 1
    const middle3 = Math.min(22, Math.max(1, i))
    assert.deepEqual(crop(b), gridBounds(r, middle3 - 1, middle3 + 2))
    b.window = 2
    const middle5 = Math.min(21, Math.max(2, i))
    assert.deepEqual(crop(b), gridBounds(r, middle5 - 2, middle5 + 3))
    b.window = 3
    assert.deepEqual(crop(b), gridBounds(r))
    const p = grid.at(0.33, (i + 0.5) / 24)
    const row = markedRow(b, p)
    near(row[0], grid.at(0.33, i / 24)[1])
    near(row[1], grid.at(0.33, (i + 1) / 24)[1])
  }
})
test('reject invalid, crossed, misplaced and reversed chart boundaries on restore', () => {
  const r = make()
  for (const chartCorners of [
    null,
    [],
    [null, null, null, null],
    [[1], [2], [3], [4]],
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
    [r.chartCorners[0], r.chartCorners[2], r.chartCorners[1], r.chartCorners[3]],
    r.chartCorners.slice().reverse(),
  ]) {
    assert.ok(validateRegion({ ...r, chartCorners }))
  }
  assert.ok(validateRegion({ ...r, mode: 0 }))
  assert.ok(!validateRegion({ ...r, chartCorners: undefined }))
})
