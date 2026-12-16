import test from 'node:test'
import assert from 'node:assert/strict'
import {
  needsCopy,
  originalScan,
  projection,
  rotateScan,
  setScan,
  tone,
  validCorners,
  validScans,
} from '../src/photoScan.ts'
import { makeBook } from '../src/model.ts'

test('projective sampling maps a skewed page back to its four corners and preserves straight rows', () => {
  const corners = [
    [0.2, 0.1],
    [0.81, 0.18],
    [0.94, 0.85],
    [0.08, 0.9],
  ]
  assert.ok(validCorners(corners))
  const m = projection(corners, 1200, 1600)
  const project = ([u, v]) => {
    const z = 1 + m.g * u + m.k * v
    return [(m.ax + m.bx * u + m.dx * v) / (1200 * z), (m.ay + m.by * u + m.dy * v) / (1600 * z)]
  }
  originalScan().corners.forEach((p, i) =>
    project(p).forEach((v, j) => assert.ok(Math.abs(v - corners[i][j]) < 1e-10)),
  )
  const [a, b, c] = [0, 0.5, 1].map((x) => project([x, 0.5]))
  assert.ok(Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) < 1e-10)
  let s = { ...originalScan(), corners }
  for (let i = 0; i < 4; i++) s = rotateScan(s)
  assert.equal(s.turn, 0)
  corners.forEach((p, i) => p.forEach((v, j) => assert.ok(Math.abs(v - s.corners[i][j]) < 1e-10)))
})
test('reject invalid scans, crossed or collapsed corners and nonexistent pages', () => {
  const s = originalScan()
  assert.ok(validScans({ 1: s }, 2))
  for (const corners of [
    null,
    [],
    [
      [0, 0],
      [1, 1],
      [0, 1],
      [1, 0],
    ],
    [
      [0, 0],
      [1, 0],
      [0.1, 0.1],
      [0, 1],
    ],
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 0],
    ],
    [
      [0, 0],
      [2, 0],
      [1, 1],
      [0, 1],
    ],
  ]) {
    assert.equal(validScans({ 0: { ...s, corners } }, 1), false)
  }
  for (const params of [{ turn: -1 }, { sharp: 101 }, { light: NaN }, { turn: 1.5 }])
    assert.equal(validScans({ 0: { ...s, ...params } }, 1), false)
  assert.equal(validScans({ 1: s }, 1), false)
})
test('paper lighting evens out a cast shadow without erasing ink or colour', async () => {
  const a = new Uint8ClampedArray(64 * 32 * 4)
  for (let i = 0; i < a.length; i += 4) {
    const v = (i / 4) % 64 < 32 ? 160 : 235
    a.set([v, v, v, 255], i)
  }
  a.set([15, 15, 15, 255, 180, 61, 45, 255], 0)
  const untouched = a.slice()
  await tone(a, 64, 32, 0, 0)
  assert.deepEqual(a, untouched)
  await tone(a, 64, 32, 90, 32)
  assert.ok(a[40] > 235 && Math.abs(a[40] - a[216]) < 15)
  assert.ok(a[0] < 30 && a[4] - a[5] > 90 && a[7] === 255)
})
test('only a change of coordinates on a marked page needs a fresh pattern', () => {
  const b = makeBook('id', 'sample', 'image', 'x.zip', 2)
  const rotated = rotateScan(originalScan())
  b.regions = [{ page: 1, links: { partner: { page: 0 } } }]
  assert.equal(needsCopy(b, rotated), true)
  assert.equal(needsCopy(b, { ...originalScan(), light: 80 }), false)
  b.regions = []
  b.stickies = [{ page: 1 }]
  assert.equal(needsCopy(b, rotated), false)
  setScan(b, rotated)
  b.ink[0] = [{}]
  assert.equal(needsCopy(b, { ...rotated, sharp: 30 }), false)
  assert.equal(needsCopy(b, originalScan()), true)
  setScan(b, originalScan())
  assert.ok(!b.scans)
})
