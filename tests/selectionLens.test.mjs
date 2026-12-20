import test from 'node:test'
import assert from 'node:assert/strict'
import { lensPosition, lensSize } from '../src/selectionLens.ts'

test('the lens stays on screen and clear of every corner, even beside a viewport edge', () => {
  for (const [w, h] of [
    [320, 640],
    [375, 812],
    [812, 375],
    [1280, 800],
  ]) {
    const points = []
    for (const x of [8, 60, 120, w / 2, w - 120, w - 60, w - 8])
      for (const y of [8, 60, 164, h / 2, h - 164, h - 60, h - 8]) points.push([x, y])
    for (const origin of points) {
      for (const end of points) {
        const { left, top } = lensPosition(origin, end, w, h)
        assert.ok(left >= 8 && left + lensSize <= w - 8)
        assert.ok(top >= 8 && top + lensSize <= h - 8)
        for (const [x] of [origin, end]) {
          for (const [, y] of [origin, end]) {
            const gap = Math.hypot(x - left - lensSize / 2, y - top - lensSize / 2)
            assert.ok(gap >= lensSize / 2 + 12, `${w}×${h} drag ${origin} to ${end}`)
          }
        }
      }
    }
  }
})
