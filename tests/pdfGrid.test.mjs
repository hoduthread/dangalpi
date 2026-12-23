import test from 'node:test'
import assert from 'node:assert/strict'
import { straightPdfGrid } from '../src/pdfGrid.ts'
import { cornersOf } from '../src/chartGeometry.ts'

function sheet({ step = false, ruled = false, colour = false, gap = false, bow = false } = {}) {
  const width = 640,
    height = 800
  const data = new Uint8ClampedArray(width * height * 4).fill(255)
  for (let x = 80; x <= 560; x++) {
    const shift = bow ? Math.round(65 * Math.sin((Math.PI * (x - 80)) / 480)) : 0
    for (let y = 64; y <= 724; y++) {
      if (gap && y > 364 && y < 424) continue
      if (step && x < 80 + 12 * Math.floor(Math.abs(y - 394) / 30)) continue
      if ((y - 64) % 15 && (ruled || (x - 80) % 12)) continue
      const i = ((y + shift) * width + x) * 4
      if (colour) data[i] = 10
      else data.fill(25, i, i + 3)
    }
  }
  const canvas = { width, height, getContext: () => ({ getImageData: () => ({ width, height, data }) }) }
  return (pad = 0) =>
    straightPdfGrid(
      canvas,
      cornersOf([
        (80 - pad) / width,
        (64 - pad) / height,
        (480 + pad * 2) / width,
        (660 + pad * 2) / height,
      ]),
    )
}

test('snaps straight PDF rows and columns back to the ink across small selection errors', () => {
  const scan = sheet()
  for (const pad of [0, 4, 22]) {
    const fit = scan(pad)
    assert.equal(fit?.rows, 44)
    assert.equal(fit.curves, undefined)
    const corners = cornersOf([80.5 / 640, 64.5 / 800, 480 / 640, 660 / 800])
    fit.corners.forEach(([x, y], i) => {
      assert.ok(Math.abs(x - corners[i][0]) * 640 < 1)
      assert.ok(Math.abs(y - corners[i][1]) * 800 < 1)
    })
  }
})

test('keeps the short end rows of a stepped chart with a partial row of margin', () => {
  assert.equal(sheet({ step: true })(4.5)?.rows, 44)
})
test('recognizes colored rules even without a green-channel contrast', () => {
  assert.equal(sheet({ colour: true })(3)?.rows, 44)
})

test('accepts both outer rules of a two-column chart with a clipped right edge', () => {
  const width = 128,
    height = 800
  const data = new Uint8ClampedArray(width * height * 4).fill(255)
  for (let y = 40; y <= 760; y++) {
    for (let x = 20; x <= 100; x++) {
      if ((y - 40) % 40 && (x - 20) % 40) continue
      const i = (y * width + x) * 4
      data.fill(25, i, i + 3)
    }
  }
  const canvas = { width, height, getContext: () => ({ getImageData: () => ({ width, height, data }) }) }
  assert.equal(
    straightPdfGrid(canvas, cornersOf([16 / width, 40 / height, 76 / width, 720 / height]))?.rows,
    18,
  )
})

test('leaves ruled paper, distinct charts and bowed rows to the existing search', () => {
  for (const kind of ['ruled', 'gap', 'bow']) assert.equal(sheet({ [kind]: true })(), undefined, kind)
})
