import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cornersOf, gridMap, turnPoint, turnBox, validChartCorners, gridPin } from '../src/chartGeometry.ts'
import { band, crop, locate, region } from '../src/model.ts'
import { tooDense } from '../src/chartRows.ts'
import { fitGrid } from '../src/chartFit.ts'

test('quarter turns preserve the chart, tap position, marker and focus crop on each row', () => {
  const rect = [0.11, 0.15, 0.61, 0.54],
    corners = cornersOf(rect)
  for (let i = 0; i < 4; i++) {
    const ordered = corners.map((_, j) => corners[(j - i + 4) % 4])
    const r = {
      ...region(0, rect, 'grid', 4, 5),
      chartTurn: i,
      chartCorners: ordered,
      chartEdges: [0, 0.2, 0.5, 0.75, 1],
    }
    assert.ok(validChartCorners(r))
    assert.equal(validChartCorners({ ...r, chartTurn: (i + 1) % 4 }), false)
    const map = gridMap(ordered, r.chartEdges)
    for (let row = 0; row < 4; row++) {
      const p = map.at(0.73, (row + 0.5) / 4)
      assert.equal(locate(r, p[1], p[0]), row)
      const pin = gridPin(r, { page: 0, rect: band(r, row), x: p[0], chartU: 0.73 })
      assert.ok(pin)
      assert.equal(pin.u, 0.73)
      const [a, b] = pin.column.map((p) => turnPoint(p, i))
      assert.ok(Math.abs(a[0] - b[0]) < 1e-10 && b[1] > a[1])
      r.done = 3 - row
      const box = turnBox(crop({ regions: [r], page: 0, index: 0, window: 0 }), i)
      const grid = turnBox(rect, i)
      assert.ok(Math.abs(grid[2] - box[2]) < 1e-10)
    }
  }
})

test('withhold suggestions when a 3px touch movement can change the row count', () => {
  assert.equal(tooDense(20, 120), true)
  assert.equal(tooDense(20, 360), false)
})

test('a drag above the grid does not move the cast-on edge onto the next row', () => {
  const width = 400,
    height = 400
  const data = new Uint8ClampedArray(width * height * 4).fill(255)
  const canvas = {
    width,
    height,
    getContext: () => ({
      getImageData: (x, y, w, h) => {
        const part = new Uint8ClampedArray(w * h * 4)
        for (let i = 0; i < h; i++)
          part.set(data.subarray(((y + i) * width + x) * 4, ((y + i) * width + x + w) * 4), i * w * 4)
        return { width: w, height: h, data: part }
      },
    }),
  }
  for (let i = 0; i <= 20; i++) {
    const y = 60 + i * 14
    data.fill(60, (y * width + 60) * 4, (y * width + 341) * 4)
    for (let j = 60; j <= 340; j++) data.fill(60, (j * width + y) * 4, (j * width + y) * 4 + 3)
  }
  const adjusted = fitGrid(canvas, cornersOf([0.15, 42 / 400, 0.7, 298 / 400]), 20)
  assert.ok(adjusted)
  assert.ok(Math.abs(adjusted.corners[0][1] - 0.15) < 0.004)
  assert.ok(Math.abs(adjusted.corners[3][1] - 0.85) < 0.004)
})
