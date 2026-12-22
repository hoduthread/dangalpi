import { test } from 'node:test'
import assert from 'node:assert/strict'
import { denseRows } from '../src/gridTrace.ts'
import { findGrids } from '../src/gridLocator.ts'
import { tracedFit } from '../src/scanGrids.ts'
import { gridMap } from '../src/chartGeometry.ts'

function sample() {
  const width = 840,
    height = 960,
    data = new Uint8ClampedArray(width * height * 4).fill(245)
  function ink(x, y) {
    const i = (Math.round(y) * width + x) * 4
    data[i] = data[i + 1] = data[i + 2] = 20
  }
  function grid(left, right, y0, rows, bend) {
    for (let x = left; x <= right; x++) {
      const u = (x - left) / (right - left)
      const y = Math.round(y0 + bend * u * u)
      for (let k = 0; k <= rows * 16; k++) {
        if ((x - left) % 16 === 0 || k % 16 === 0) ink(x, y + k)
        if ((x - left) % 16 === 8 && k % 16 > 4 && k % 16 < 12 && k < (rows - 1) * 16) ink(x, y + k)
      }
    }
  }
  grid(160, 672, 92, 5, 6)
  grid(100, 740, 260, 36, 20)
  return { width, height, data }
}
test('separate a short grid above a bowed chart and keep its bottom boundary after projection', () => {
  const image = sample()
  const found = findGrids(image, [40, 32, 791, 910])
  assert.equal(found.length, 2)
  const [lower, upper] = found
  assert.equal(upper.rows, 5)
  assert.equal(lower.rows, 36)
  for (const skip of [true, false]) {
    const fit = tracedFit(lower, image.width, image.height, skip)
    assert.equal(fit.rows, skip ? 35 : 36)
    assert.ok(fit.curves)
    const map = gridMap(fit.corners, fit.edges, fit.curves)
    for (const u of [0, 0.2, 0.5, 0.95, 1]) {
      for (const row of [0, 8, fit.rows - 1, fit.rows]) {
        const [x, y] = map.at(u, row / fit.rows)
        const expected = 260 + 20 * ((x * image.width - 100) / 640) ** 2 + row * 16
        assert.ok(Math.abs(y * image.height - expected) < 3)
      }
    }
  }
})
test('an empty area cannot become a chart', () => {
  const image = sample()
  assert.deepEqual(findGrids(image, [0, 0, 100, 120]), [])
})

function shapedGrid(transpose, drift, middle) {
  const width = 900,
    height = 900
  const data = new Uint8ClampedArray(width * height * 4).fill(245)
  const rows = 40,
    pitch = 16
  for (let row = 0; row < rows; row++) {
    // A missing lower corner or a short protruding band on either side.
    const l = middle ? (row >= 17 && row < 17 + middle ? 140 : 172) : row < 17 ? 140 : 172
    const r = middle && (row < 21 || row >= 21 + middle) ? 748 : 780
    for (let y = row * pitch; y <= (row + 1) * pitch; y++) {
      for (let x = l; x <= r; x++) {
        if (y % pitch && (x - l) % pitch) continue
        const u = x + Math.round(drift * y),
          v = 120 + y
        const i = (transpose ? u * width + v : v * width + u) * 4
        data[i] = data[i + 1] = data[i + 2] = 25
      }
    }
  }
  return { data, width, height }
}

for (const [name, transpose, drift, middle] of [
  ['only one row protrudes', false, 0.055, 1],
  ['only one column protrudes', true, -0.045, 1],
  ['missing lower corner', false, 0, 0],
  ['middle extends on both sides', false, 0.055, 4],
  ['upper and lower edges extend in the middle', true, -0.045, 4],
]) {
  test('enclose full projected grid when ' + name, () => {
    const [grid] = findGrids(shapedGrid(transpose, drift, middle), [50, 50, 860, 860])
    const corners = grid.corners
    const expected = [
      [140, 120],
      [780, 120],
      [780 + 640 * drift, 760],
      [140 + 640 * drift, 760],
    ]
    for (const [x, y] of expected) {
      const distance = Math.min(
        ...corners.map(([a, b]) => (transpose ? Math.hypot(a - y, b - x) : Math.hypot(a - x, b - y))),
      )
      assert.ok(distance < 4, JSON.stringify({ x, y, corners }))
    }
  })
}

test('recover a dense grid with opposite bows and no shared straight baseline', () => {
  const width = 980,
    height = 1350,
    rows = 96
  const g = new Uint8Array(width * height).fill(225)
  function rule(u, row) {
    const v = row / rows
    return 93 + row * 12 + Math.sin(Math.PI * u) * (2 * v - 1) * 39
  }
  for (let x = 60; x <= 920; x++) {
    for (let k = 0; k <= rows; k++) {
      const y = Math.round(rule((x - 60) / 860, k))
      if (k % 12 !== 4 || x < 370 || x > 390) g[y * width + x] = 35
      if (k < rows && Math.floor(x / 8) % 5 === 0) g[(y + 6) * width + x] = 40
    }
  }
  const grid = {
    corners: [
      [60, 93],
      [920, 93],
      [920, 1245],
      [60, 1245],
    ],
  }
  denseRows(grid, g, width, height, [60, 54, 920, 1284])
  assert.equal(grid.rows, rows)
  assert.equal(grid.lightBottom, false)
  for (const [k, line] of grid.traces.entries()) {
    for (const [x, y] of line) assert.ok(Math.abs(y - rule((x - 60) / 860, k)) < 2)
  }
})
