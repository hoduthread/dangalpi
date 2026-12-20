import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fitGrid } from '../src/chartFit.ts'
import { adjustEdge, validEdges } from '../src/rowEdges.ts'
import { cornersOf, gridMap, validChartCorners } from '../src/chartGeometry.ts'
import { region, locate, band } from '../src/model.ts'
import { detectRuns } from '../src/gridRuns.ts'

test('snap uses real boundaries through a full row of drift and rejects blank charts', () => {
  const width = 300,
    height = 1200,
    n = 120
  const data = new Uint8ClampedArray(width * height * 4).fill(255)
  const canvas = {
    width,
    height,
    getContext: () => ({
      getImageData: (x, y, w, h) => {
        assert.equal(x, 0)
        assert.equal(y, 0)
        assert.equal(w, width)
        assert.equal(h, height)
        return { width, height, data }
      },
    }),
  }
  const points = cornersOf([0.105, 117 / height, 0.79, 963 / height])
  assert.equal(fitGrid(canvas, points, n), undefined)
  const y = (i) => Math.round(120 + 8 * i + 8 * Math.sin((i * Math.PI) / n))
  for (let i = 0; i <= n; i++) data.fill(20, (y(i) * width + 30) * 4, (y(i) * width + 271) * 4)
  for (let j = 30; j <= 270; j += 10)
    for (let i = 120; i <= 1080; i++) data.fill(20, (i * width + j) * 4, (i * width + j) * 4 + 3)
  const fit = fitGrid(canvas, points, n)
  assert.ok(fit)
  assert.ok(Math.abs(fit.corners[0][0] * width - 30.5) < 1)
  const r = {
    ...region(0, [0.105, 117 / height, 0.79, 963 / height], 'test', n, 5),
    chartCorners: fit.corners,
    chartEdges: fit.edges,
  }
  assert.equal(validChartCorners(r), true)
  for (let i = 0; i < n; i++) {
    const [, top, , h] = band(r, i)
    assert.ok(Math.abs(top * height - y(i) - 0.5) < 1)
    assert.equal(locate(r, top + h / 2), i)
  }
  assert.equal(validChartCorners({ ...r, rows: n + 1 }), false)
  assert.equal(validChartCorners({ ...r, chartCorners: undefined }), false)
  assert.equal(fitGrid(canvas, points, 90), undefined)
  // A heading line just above the grid must not steal the cast-on row.
  data.fill(20, (111 * width + 30) * 4, (111 * width + 271) * 4)
  for (const top of [111, 130]) {
    const rect = [0.1, top / height, 0.8, (1080 - top) / height]
    const fitted = fitGrid(canvas, cornersOf(rect), n)
    assert.ok(fitted)
    assert.ok(Math.abs(fitted.corners[0][1] * height - 120.5) < 1)
    assert.ok(Math.abs(fitted.corners[3][1] * height - 1080.5) < 1)
  }
})

test('manual corrections keep previously pinned boundaries and invert under perspective', () => {
  const edges = adjustEdge([0, 0.2, 0.4, 0.6, 0.8, 1], 2, 0.49, [])
  const next = adjustEdge(edges, 4, 0.73, [2])
  assert.equal(next[2], 0.49)
  assert.ok(validEdges(next, 5))
  assert.ok(validEdges(adjustEdge(next, 3, 2, [2, 4]), 5))
  assert.equal(validEdges([0, 0.25, 0.25, 1], 3), false)
  assert.equal(validEdges([0, NaN, 1], 2), false)
  const map = gridMap(
    [
      [0.12, 0.1],
      [0.92, 0.14],
      [0.8, 0.9],
      [0.15, 0.75],
    ],
    next,
  )
  for (const x of [0.04, 0.25, 0.96])
    for (const y of [0.01, 0.2, 0.42, 0.79, 0.95]) {
      const [u, v] = map.inverse(map.at(x, y))
      assert.ok(Math.abs(x - u) < 1e-9 && Math.abs(y - v) < 1e-9)
    }
})

test('fractional column pitch stays aligned across 240 stitches', () => {
  const width = 1614,
    height = 85,
    cols = 240,
    rows = 14
  const data = new Uint8ClampedArray(width * height * 4).fill(255)
  for (let i = 0; i <= rows; i++) data.fill(0, i * 6 * width * 4, (i * 6 + 1) * width * 4)
  for (let i = 0; i <= cols; i++)
    for (let j = 0; j < height; j++) {
      const k = (j * width + Math.round(((width - 1) * i) / cols)) * 4
      data.fill(0, k, k + 3)
    }
  const runs = detectRuns({ width, height, data }, rows)
  assert.deepEqual(
    runs.map((row) => row.map((run) => run.cells)),
    Array.from({ length: rows }, () => [cols]),
  )
})
