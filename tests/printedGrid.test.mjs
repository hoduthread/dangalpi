import test from 'node:test'
import assert from 'node:assert/strict'
import { chartRowEstimate } from '../src/chartRows.ts'
import { fitGrid } from '../src/chartFit.ts'
import { cornersOf } from '../src/chartGeometry.ts'
import { detectRuns } from '../src/gridRuns.ts'

// Synthetic chart, with shading, repeat markers, a fork and merged cells.
function swatch(slope = 0, omitWalls = false) {
  const cols = 16,
    rows = 10,
    step = 24
  const width = cols * step + 1,
    height = rows * step + slope + 1
  const data = new Uint8ClampedArray(width * height * 4).fill(255)
  for (let x = 0; x < width; x++)
    for (let y = 0; y < height; y++) {
      const v = y - Math.round((slope * x) / width)
      if (v < 0 || v > rows * step) continue
      const r = Math.floor(v / step)
      const fork = v > step * 3 && x > step * 6 && x < step * 10
      const merged =
        (r === 2 && x > step * 2 && x < step * 8) || (r === 5 && x > step * 12 && x < step * 16)
      const rule = v % step === 0 || (!omitWalls && !merged && x % step === 0)
      const paper = (fork ? 151 : 216) - Math.round((24 * x) / width)
      let value = !fork && rule ? 44 : paper
      if (merged && Math.abs((v % step) - 5 - (x % step) * 0.5) < 1.5) value = 32
      if (!omitWalls && Math.abs(x - step * 8) <= 1) value = 72
      const offset = (y * width + x) * 4
      data.fill(value, offset, offset + 3)
    }
  return { width, height, data, getContext: () => ({ getImageData: () => ({ width, height, data }) }) }
}

test('symbols spanning multiple stitches stay connected but a shaded fork stays open', () => {
  const runs = detectRuns(swatch(), 10)
  assert.deepEqual(
    runs.map((row) => row.map((run) => run.cells)),
    Array.from({ length: 10 }, (_, i) => (i < 3 ? [16] : [6, 6])),
  )
})

test('no-stitch gaps remain open even between two full horizontal rules', () => {
  const image = swatch()
  const { width, data } = image
  for (let y = 5 * 24 + 1; y < 6 * 24; y++)
    for (let x = 24 + 1; x < 5 * 24; x++) {
      const offset = (y * width + x) * 4
      data.fill(180, offset, offset + 3)
    }
  const runs = detectRuns(image, 10)
  assert.deepEqual(
    runs[5].map((run) => run.cells),
    [1, 1, 6],
  )
})

test('photo estimates and fits track sloping rules, without interpreting plain ruled paper as a grid', () => {
  const image = swatch(13),
    rect = [0, 0, 1, 1]
  assert.equal(chartRowEstimate(image, rect, undefined, true), 10)
  assert.equal(chartRowEstimate(swatch(13, true), rect, undefined, true), undefined)
  const fit = fitGrid(image, cornersOf(rect), 10, true)
  assert.ok(fit)
  assert.ok(Math.abs(fit.corners[1][1] * image.height - 13) < 3)
  assert.ok(Math.abs(fit.corners[3][1] * image.height - 240) < 3)
})
