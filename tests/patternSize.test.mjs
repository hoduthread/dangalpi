import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sizeDefaults, sizeValues, validSize, findLabels } from '../src/patternSize.ts'
const size = { labels: ['S', 'M', 'L', 'XL'], index: 2 }
const run = (text, y = 0.5) => ({ text, x: 0.1, y, width: 0.75, height: 0.02 })
test('label detection keeps the printed order and rejects repeats or out-of-bounds choices', () => {
  assert.deepEqual(findLabels('사이즈: XS (S) M (L) XL'), ['XS', 'S', 'M', 'L', 'XL'])
  assert.deepEqual(findLabels('Tallas S – M – L – XL'), size.labels)
  assert.deepEqual(findLabels('XS[S, M, L, 1X]'), ['XS', 'S', 'M', 'L', '1X'])
  assert.deepEqual(findLabels('尺寸 S（M，L，XL）'), size.labels)
  assert.equal(findLabels('S S M'), undefined)
  assert.ok(!validSize({ labels: ['X', 'S'], index: 2 }))
  assert.ok(!validSize({ labels: ['X', 'X'], index: 0 }))
})
test('sizes with exact-length numeric lists and units can be highlighted across lines', () => {
  for (const s of [
    '80 (82) 84 (86)코',
    '80 [82, 84, 86] sts',
    '80（82，84，86）针',
    '80–82–84–86 puntos',
    '80 (82, 84, 86) 目',
  ]) {
    assert.deepEqual(
      sizeValues([run(s)], size).values.map((v) => v.number),
      [84],
      s,
    )
  }
  const wrapped = sizeValues([run('12 (15)', 0.2), run(' 22 (24) 회', 0.3)], size)
  assert.equal(wrapped.values[0].number, 22)
  assert.equal(wrapped.values[0].top, 0.3)
  for (const s of [
    '80 (82) 84 (86) 88코',
    '2-1-3단',
    '7(8)9코',
    '4-5-6-7',
    '10.5 (11) 12 (13) cm',
    '반복 (2코가 늘어납니다)',
  ])
    assert.equal(sizeValues([run(s)], size).values.length, 0, s)
})
test('shaping requires the previous count and repeat range to agree with the selected total', () => {
  const rect = [0, 0.2, 1, 0.12]
  const pattern = (end) => [
    run('바늘에 총 20 (24) 26 (28)코', 0.1),
    run('Row(평면단) 1(겉): k (2코가 늘어납니다)', 0.22),
    run('Row(평면단) 2(안): p', 0.25),
    run('Row(평면단) 1-2를 총 0 (4) 6 (8) 번 뜹니다.', 0.34),
    run('바늘에 총 20 (32) ' + end + ' (44)코', 0.36),
  ]
  assert.deepEqual(sizeDefaults(pattern(38), size, rect, 2), {
    times: 6,
    target: 38,
    initial: 26,
    delta: 2,
  })
  assert.deepEqual(sizeDefaults(pattern(39), size, rect, 2), { times: 6, target: 39 })
  assert.equal(sizeDefaults(pattern(38), size, rect, 3), undefined)
  assert.deepEqual(sizeDefaults(pattern(38), { ...size, index: 0 }, rect, 2), { times: 0, target: 20 })
  assert.equal(
    sizeDefaults([run('Repeat rows 1-2 another 3 (5) 7 (8) times', 0.25)], size, rect, 2),
    undefined,
  )
})
