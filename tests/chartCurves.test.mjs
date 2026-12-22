import test from 'node:test'
import assert from 'node:assert/strict'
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
