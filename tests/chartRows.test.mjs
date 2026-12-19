import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chartRowEstimate } from '../src/chartRows.ts'

// Synthetic line work only. Keep the reader's overlays out of the source.
function sample(rows, pitch, shape = 'full') {
  const width = 480,
    height = Math.round(rows * pitch)
  const data = new Uint8ClampedArray(width * height * 4).fill(255)
  for (let y = 0; y < height; y++) {
    const margin = shape === 'stair' ? Math.floor((y / height) * 14) * 12 : 0
    for (let x = margin; x < width - margin; x++) {
      const grid = shape !== 'ruled' && x % 12 === 0
      const line = shape !== 'vertical' && Math.abs(y / pitch - Math.round(y / pitch)) * pitch <= 0.5
      const dash =
        shape !== 'ruled' && x % 12 >= 4 && x % 12 <= 8 && Math.abs((y % pitch) - pitch / 2) < 0.55
      if (grid || line || dash) {
        const i = (y * width + x) * 4
        data.fill(dash ? 18 : 85, i, i + 3)
      }
    }
  }
  return { width, height, getContext: () => ({ getImageData: () => ({ data }) }) }
}

test('the grid suggests cell count, independent of short dashes and tapering edges', () => {
  for (const [rows, pitch] of [
    [6, 24],
    [24, 12],
    [48, 7.25],
    [88, 9.6],
    [136, 5.25],
  ]) {
    for (const shape of ['full', 'stair'])
      assert.equal(chartRowEstimate(sample(rows, pitch, shape), [0, 0, 1, 1]), rows, rows + ' ' + shape)
  }
})
test('alternating thick and thin raster rules count as one line each', () => {
  const width = 360,
    height = 480
  const data = new Uint8ClampedArray(width * height * 4).fill(255)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const thickness = Math.round(y / 24) % 2 ? 5 : 2
      if (x % 24 < 2 || (y + Math.floor(thickness / 2)) % 24 < thickness) {
        const k = (y * width + x) * 4
        data.fill(24, k, k + 3)
      }
    }
  const source = { width, height, getContext: () => ({ getImageData: () => ({ data }) }) }
  assert.equal(chartRowEstimate(source, [0, 0, 1, 1]), 20)
})

test('one direction of lines or insufficient resolution gives no suggestion', () => {
  for (const data of [sample(24, 12, 'vertical'), sample(24, 12, 'ruled'), sample(48, 2)])
    assert.equal(chartRowEstimate(data, [0, 0, 1, 1]), undefined)
})
