import test from 'node:test'
import assert from 'node:assert/strict'
import { region, validateRegion } from '../src/model.ts'
import { pathRun, pathRange, pickPath, cellAt } from '../src/chartPath.ts'
import { chartDirection } from '../src/chart.ts'
import { detectColumns, detectRuns } from '../src/gridRuns.ts'

function sample() {
  const r = region(0, [0, 0, 1, 1], 'Branch', 5, 5)
  r.face = 1
  const left = { left: 0, right: 0.375, cells: 3 },
    right = { left: 0.625, right: 1, cells: 3 }
  const all = { left: 0, right: 1, cells: 8 }
  r.path = {
    runs: [[left, right], [left, right], [all], [left, right], [left, right]],
    picks: { 0: { x: 0.81, flip: false } },
  }
  return r
}
test('start inside a run, follow one connected area and require a choice at a fork', () => {
  const r = sample()
  assert.equal(validateRegion(r), '')
  assert.deepEqual(pathRange(r, true), { left: 0.625, right: 0.875 })
  assert.deepEqual(pathRange(r, false), { left: 0.75, right: 1 })
  assert.equal(cellAt(r.path.runs[0], 0.45), undefined)
  r.done++
  assert.deepEqual(pathRange(r, false), { left: 0.625, right: 1 })
  r.done++
  assert.deepEqual(pathRange(r, true), { left: 0, right: 1 })
  r.done++
  assert.equal(pathRun(r), undefined)
  r.path = pickPath(r.path, r.done, { x: 0.31, flip: true })
  assert.equal(chartDirection(r), 'rtl')
  r.done++
  assert.equal(chartDirection(r), 'ltr')
  assert.deepEqual(pathRange(r, false), { left: 0, right: 0.375 })
  r.done = 1
  assert.equal(chartDirection(r), 'ltr')
  r.path = pickPath(r.path, r.done, { x: 0.1, flip: false })
  assert.equal(r.path.picks[3], undefined)
  r.face = 3
  assert.equal(chartDirection(r), 'rtl')
  r.done++
  assert.equal(chartDirection(r), 'rtl')
})
test('a disconnected row cannot silently switch sides, repeated rows follow their source', () => {
  const r = sample()
  r.done = 1
  r.path.runs[3] = [r.path.runs[3][0]]
  assert.equal(pathRun(r), undefined)
  r.done = 5
  r.times = 2
  assert.deepEqual(pathRange(r, true), { left: 0.625, right: 0.875 })
  r.times = 1
  r.repeatRanges = [{ from: 1, to: 2, times: 3 }]
  r.done = 2
  assert.deepEqual(pathRange(r, true), { left: 0.625, right: 0.875 })
})
test('inconsistent path backups are invalid', () => {
  const r = sample()
  for (const path of [
    null,
    {},
    { ...r.path, runs: [] },
    { ...r.path, picks: { 0: { x: 5, flip: true } } },
    { ...r.path, runs: r.path.runs.map(() => [{ left: 0.8, right: 0.6, cells: 2 }]) },
  ]) {
    assert.ok(validateRegion({ ...r, path }))
  }
  assert.ok(validateRegion({ ...r, mode: 1 }))
})
test('blank cells and dash symbols count as grid, separated areas stay separate', () => {
  const width = 241,
    height = 161
  const data = new Uint8ClampedArray(width * height * 4).fill(255)
  for (let i = 0; i < 8; i++)
    for (let j = 0; j < 12; j++) {
      if (i < 6 && j >= 4 && j < 8) continue
      for (let y = 0; y <= 20; y++)
        for (let x = 0; x <= 20; x++) {
          if (y === 0 || y === 20 || x === 0 || x === 20 || (i % 2 && y === 10 && x > 3 && x < 17)) {
            const k = ((20 * i + y) * width + 20 * j + x) * 4
            data.fill(30, k, k + 3)
          }
        }
    }
  const runs = detectRuns({ data, width, height }, 8)
  assert.equal(detectColumns({ data, width, height }, 8), 12)
  assert.deepEqual(
    runs.map((row) => row.map((r) => r.cells)),
    [[4, 4], [4, 4], [4, 4], [4, 4], [4, 4], [4, 4], [12], [12]],
  )
  data.fill(255)
  assert.equal(detectColumns({ data, width, height }, 8), undefined)
  assert.equal(detectRuns({ data, width, height }, 8), undefined)
})
