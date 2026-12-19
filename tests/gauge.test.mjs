import assert from 'node:assert/strict'
import test from 'node:test'
import { countFor, decimal, lengthEstimate, validGauge } from '../src/gauge.ts'
import {
  band,
  crop,
  face,
  line,
  makeBook,
  markedRow,
  move,
  readingBand,
  region,
  rowProgress,
  validateRegion,
} from '../src/model.ts'

const section = () => ({ ...region(0, [0, 0, 1, 1], 'body', 1, 3), first: 51, done: 11, targetCm: 18.5 })
const swatch = { stitches: 11, widthCm: 5, rows: 14, heightCm: 5 }
test('length goals cycle the selected lines until manually closed, independent of side and gauge', () => {
  const b = makeBook('rib', 'Rib', 'pdf')
  const r = region(0, [0.1, 0.2, 0.8, 0.3], 'Rib', 1, 3)
  b.regions = [r]
  b.window = 0
  r.face = 1
  r.targetCm = 9
  assert.deepEqual(crop(b), r.rect)
  assert.deepEqual(readingBand(r), r.rect)
  assert.equal(markedRow(b, [0.5, 0.3]), undefined)
  r.rows = 3
  r.bands = [
    [0.22, 0.28],
    [0.31, 0.4],
    [0.44, 0.48],
  ]
  for (let i = 0; i < 30; i++) {
    assert.equal(line(r), i % 3)
    assert.equal(band(r)[1], r.bands[i % 3][0])
    assert.deepEqual(
      crop(b).map((x) => x.toFixed(6)),
      readingBand(r).map((x) => x.toFixed(6)),
    )
    assert.equal(face(r), i % 2 ? '안면 WS' : '겉면 RS')
    move(b, 1)
  }
  assert.deepEqual(rowProgress(b), { row: 31, goal: null, done: 30 })
  assert.equal(lengthEstimate(r, swatch).left, 0)
  assert.equal(validateRegion(r), '')
  move(b, -1)
  assert.equal(line(r), 2)
  move(b, 0)
  assert.deepEqual(rowProgress(b), { row: null, goal: 29, done: 29 })
  move(b, -1)
  assert.equal(line(r), 2)
})
test('gauge scales the actual swatch and rounds fractional targets up', () => {
  assert.equal(countFor(45, swatch.stitches / swatch.widthCm), 99)
  assert.equal(countFor(18.5, swatch.rows / swatch.heightCm), 52)
  assert.equal(countFor(3, 0.4 / 0.1), 12)
  assert.equal(countFor(3, 31 / 3), 31)
  assert.equal(countFor(0.1, 0.2), 1)
  assert.equal(countFor(12.01, 1), 13)
  assert.equal(countFor(20, Infinity), undefined)
  assert.equal(decimal(' 18,5 '), 18.5)
  assert.equal(decimal(''), undefined)
  for (const bad of ['0xff', '-1', '1.0.1', '1e3', '2,1.5', 'cm']) assert.ok(Number.isNaN(decimal(bad)))
})
test('length uses completed rows, independent of printed row numbers and project total', () => {
  const r = section()
  assert.deepEqual(lengthEstimate(r, swatch), { total: 52, cm: 11 / 2.8, left: 41 })
  r.startCm = 8.5
  assert.deepEqual(lengthEstimate(r, swatch), { total: 28, cm: 8.5 + 11 / 2.8, left: 17 })
  r.rowGauge = 12
  assert.equal(lengthEstimate(r, swatch).left, 1)
  r.done = 12
  assert.equal(lengthEstimate(r, swatch).left, 0)
  r.done = 13
  assert.equal(lengthEstimate(r, swatch).left, 0)
  assert.ok(lengthEstimate(r, swatch).cm > 18.5)
  r.rowGauge = null
  assert.equal(lengthEstimate(r, swatch), undefined)
})
test('old sections and optional inputs remain valid, bad saved gauges are rejected', () => {
  const r = section()
  assert.ok(!validateRegion(r, false))
  assert.equal(lengthEstimate(r), undefined)
  assert.equal(lengthEstimate({ ...r, mode: 1 }, swatch), undefined)
  assert.equal(lengthEstimate({ ...r, targetCm: undefined }, swatch).total, undefined)
  assert.equal(validGauge({ ...swatch, stitches: undefined }), true)
  assert.equal(validGauge({ ...swatch, rows: undefined }), true)
  for (const value of [0, -1, NaN, Infinity, '28', {}]) {
    assert.ok(validateRegion({ ...r, rowGauge: value }, false))
    assert.equal(validGauge({ ...swatch, rows: value }), false)
    assert.equal(validGauge({ ...swatch, widthCm: value }), false)
  }
  for (const startCm of [-1, '1', Infinity, 18.5, 19]) assert.ok(validateRegion({ ...r, startCm }, false))
})
