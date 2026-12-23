import { pinnedCurves } from '../src/pinnedCurves.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { autoChart } from '../src/autoChart.ts'
import { chartRowEstimate } from '../src/chartRows.ts'
import { fitCurves } from '../src/chartCurves.ts'
import { cornersOf, gridMap, gridPin, validChartCorners, turnPoint } from '../src/chartGeometry.ts'
import { region, band, locate } from '../src/model.ts'

const rect = [0.1, 0.1, 0.8, 0.8],
  points = cornersOf(rect)
function chart(light) {
  const width = 900,
    height = 600
  const data = new Uint8ClampedArray(width * height * 4).fill(light ? 47 : 225)
  for (let x = 90; x <= 810; x++) {
    const bend = Math.round(35 * Math.sin((Math.PI * (x - 90)) / 720))
    for (let i = 0; i <= 20; i++) {
      const y = 60 + 24 * i - bend
      const index = 4 * (width * y + x)
      data.fill(light ? 88 : 50, index, index + 3)
    }
  }
  return { data, width, height }
}
test('confirmed corners keep their positions when only curved tracing can count the rows', () => {
  const { width, height, data } = chart(false)
  const getImageData = (x, y, w, h) => {
    const pixels = new Uint8ClampedArray(w * h * 4)
    for (let j = 0; j < h; j++) {
      const start = 4 * ((y + j) * width + x)
      pixels.set(data.subarray(start, start + w * 4), j * w * 4)
    }
    return { data: pixels, width: w, height: h }
  }
  const canvas = { width, height, getContext: () => ({ getImageData }) }
  assert.equal(autoChart(canvas, points, true, true, {}), undefined)
  for (let x = 90; x <= 810; x += 24) {
    const top = 60 - Math.round(35 * Math.sin((Math.PI * (x - 90)) / 720))
    for (let y = top; y <= top + 480; y++) {
      const i = 4 * (y * width + x)
      data.fill(50, i, i + 3)
    }
  }
  assert.equal(chartRowEstimate(canvas, rect, points, true), undefined)
  for (const flip of [false, true]) {
    const result = autoChart(canvas, points, flip, true, { previousRows: 19 })
    assert.equal(result?.rows, 20)
    assert.deepEqual(result.corners, cornersOf(rect))
    assert.ok(result.curves)
    assert.equal(result.review, true)
  }
})

for (const light of [false, true])
  test(
    'tracking ' + (light ? 'pale rules on ink' : 'dark rules on paper') + ' with no reference column',
    () => {
      const cols = fitCurves(chart(light), points, 20)
      assert.ok(cols)
      const m = gridMap(points, undefined, cols)
      for (let row = 0; row <= 20; row++)
        for (const u of [0.1, 0.32, 0.5, 0.75, 0.92]) {
          const y = m.at(u, row / 20)[1] * 600
          assert.ok(Math.abs(y - (60 + 24 * row - 35 * Math.sin(Math.PI * u))) < 2)
        }
    },
  )
test('blank selection, dense rows and malformed saved curves are rejected', () => {
  const im = chart(true)
  im.data.fill(200)
  assert.equal(fitCurves(im, points, 20), undefined)
  assert.equal(fitCurves(im, points, 100), undefined)
  const r = { ...region(0, rect, 'A', 2, 5), chartCorners: points }
  for (const col of [
    [0, 0.5, 0.4],
    [0, 1],
    [0, NaN, 1],
    [0, 0.5, 3],
  ]) {
    assert.equal(validChartCorners({ ...r, chartCurves: [col, col, col] }), false)
  }
})
test('curved rows round trip through taps, pins and quarter turns even when box centre misses row', () => {
  const cols = Array.from({ length: 11 }, (_, j) =>
    Array.from({ length: 21 }, (_, i) => i / 20 - 0.09 * Math.sin((Math.PI * j) / 10)),
  )
  for (let turn = 0; turn < 4; turn++) {
    const corners = points.map((p) => turnPoint(p, -turn))
    const r = { ...region(0, rect, 'A', 20, 5), chartTurn: turn, chartCorners: corners, chartCurves: cols }
    assert.ok(validChartCorners(r))
    const m = gridMap(corners, undefined, cols)
    for (let i = 0; i < 20; i++) {
      const p = m.at(0.47, (i + 0.5) / 20)
      assert.equal(locate(r, p[1], p[0]), i)
      const pin = gridPin(r, { rect: band(r, i), chartU: 0.47, x: p[0] })
      assert.ok(pin.contains(p))
      assert.equal(pin.contains(m.at(0.47, (i + 1.5) / 20)), false)
    }
  }
})

test('refitting takes the four endpoints literally and removes a sharp tip near the row labels', () => {
  const n = 32
  const rough = Array.from({ length: 49 }, (_, i) =>
    Array.from({ length: n + 1 }, (_, k) => {
      const u = i / 48
      return k / n - 0.1 * u * (1 - u) + 0.003 * u + (i === 46 ? 0.005 : 0)
    }),
  )
  const fit = pinnedCurves(points, n, rough)
  const edge = gridMap(points, undefined, fit).area(0, 1)
  assert.ok(fit)
  for (const [j, i] of [
    [0, 0],
    [48, 1],
    [49, 2],
    [97, 3],
  ]) {
    assert.ok(Math.hypot(edge[j][0] - points[i][0], edge[j][1] - points[i][1]) < 1e-10)
  }
  assert.ok(fit[24][0] < -0.02)
  for (let i = 1; i < 48; i++) {
    assert.ok(Math.abs(fit[i - 1][0] - 2 * fit[i][0] + fit[i + 1][0]) < 0.0003)
  }
  for (const col of fit) assert.ok(col.every((y, k) => !k || y > col[k - 1]))
})
