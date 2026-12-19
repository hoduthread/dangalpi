import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sizeName, validSize } from '../src/patternSize.ts'
import { pdfSizes } from '../src/pdfSizes.ts'
import { markBoxes, sizeHits } from '../src/sizeHighlights.ts'

test('PDF size highlights follow exact positions, including repeated numbers and wrapped ranges', () => {
  const choice = { labels: ['XS', 'S', 'M', 'L'], index: 2, position: 3 }
  const text = 'XS (S) M (L)\n9 (9) 9 (10)회, 60 (62)\n64 (68)코, 80-85 (85-90) 90-95 (95-100) cm'
  const hits = sizeHits(text, choice)
  assert.deepEqual(
    hits.map((h) => h.value),
    ['M', '9', '64', '90-95'],
  )
  assert.equal(hits[1].start, text.indexOf('9 (10)'))
  for (const [line, value] of [
    ['22 [23, 24.5, 26] cm', '24.5'],
    ['rows 1-2 a total of 2 (3, 4, 5) times', '4'],
    ['1,440 (1,600) 1,760 (1,920) m', '1,760'],
    ['10 12 14 16 sts', '14'],
    ['50-54-58-62코', '58'],
  ])
    assert.deepEqual(
      sizeHits(line, choice).map((h) => h.value),
      [value],
    )
  for (const line of ['4-1-2단', '8 (9) 10코', '1 (2) 3 (4) 5코', '3 (4) 5 (6', '1 2 3 4']) {
    assert.deepEqual(sizeHits(line, choice), [])
  }
  assert.deepEqual(sizeHits(text, { ...choice, highlight: false }), [])
  assert.deepEqual(sizeHits(text, { ...choice, position: undefined }), [])
  assert.deepEqual(sizeHits(text, { labels: ['M'], index: 0, position: 3 }), [])
})

test('size series wrap after a hyphen and stitch verbs can supply the unit', () => {
  const choice = { labels: ['XS', 'S', 'M', 'L'], index: 2, position: 3 }
  for (const line of [
    '28-30-\n32-34 cm',
    'Purl 28-30-32-34, knit 1',
    'K28-30-\n32-34.',
    'knit 28-30-32-34',
  ]) {
    assert.deepEqual(sizeHits(line, choice), [{ start: line.indexOf('32'), value: '32' }])
  }
  for (const line of [
    '28-30\n32-34 cm',
    '28-30-|32-34 cm',
    '28-30-32-34,',
    'Purl 28-30-32-34-36,',
    'Purl 28 30 32 34,',
    'Purl 28-30-\n\n32-34 sts',
  ]) {
    assert.deepEqual(sizeHits(line, choice), [])
  }
})

test('only a complete centered size table extends the selected column to its numeric rows', () => {
  const labels = ['XS', 'S', 'M', 'L']
  const row = (y, values) =>
    values.map((text, i) => ({
      x: 60 + i * 55 - text.length * 3,
      y,
      width: text.length * 6,
      height: 10,
      text,
    }))
  const header = row(10, labels)
  const a = row(27, ['7', '8', '9', '10'])
  const b = row(44, ['12', '12', '14', '14'])
  const runs = [...header, ...a, ...b, ...row(61, ['1', '2', '3']), ...row(78, ['1', '2', '3', '4'])]
  const selected = (cells, index = 1, highlight = true) =>
    markBoxes(cells, { labels, index, position: index + 1, highlight }, (s) => s.length)
  for (let i = 0; i < labels.length; i++) {
    const boxes = selected(runs, i)
    assert.equal(boxes.length, 3)
    assert.ok(boxes.every(([x, , w]) => Math.abs(x + w / 2 - (60 + i * 55)) < 0.1))
  }
  assert.deepEqual(selected(runs, 1, false), [])
  assert.deepEqual(selected([...row(10, ['XS', 'M', 'S', 'L']), ...a, ...b]), [])
  assert.deepEqual(selected([...header, ...a, ...b.map((v) => ({ ...v, x: v.x + 15 }))]), [])
  assert.deepEqual(selected([...header, ...a, ...b.map((v) => ({ ...v, y: v.y + 100 }))]), [])
})

test('numbered sizes do not bridge separate section headings and instructions', () => {
  const choice = { labels: ['1', '2'], index: 1, position: 2 }
  assert.deepEqual(
    sizeHits('サイズ 1(2)\nk11(13), slm\n(サイズ1)\n2つのマーカー', choice).map((h) => h.value),
    ['2', '13'],
  )
  assert.deepEqual(sizeHits('Row 1 (2) note', choice), [])
})

test('split PDF runs use their own baselines and never join separate columns', () => {
  const runs = [
    { text: '12 (14)', x: 90, y: 30, width: 70, height: 10 },
    { text: '１６ (18) 코', x: 20, y: 46, width: 90, height: 10 },
  ]
  const choice = { labels: ['XS', 'S', 'M', 'L'], index: 2, position: 3 }
  const boxes = markBoxes(runs, choice, (s) => s.length)
  assert.equal(boxes.length, 1)
  assert.ok(boxes[0][0] < 20 && boxes[0][0] + boxes[0][2] > 40 && boxes[0][1] > 30)
  assert.deepEqual(
    markBoxes([runs[0], { ...runs[1], x: 220, y: 30 }], choice, (s) => s.length),
    [],
  )
})

test('size lists preserve printed order and normalize local separators', () => {
  for (const [line, names] of [
    ['사이즈 :\n게이지 :\nXXS (XS) S (M) L (XL) 2XL', 'XXS XS S M L XL 2XL'],
    ['사이즈: 1 (2) 3 (4)', '1 2 3 4'],
    ['・サイズ：１［２］', '1 2'],
    ['尺码：S（M，L）', 'S M L'],
    ['Tallas S – M – L – XL', 'S M L XL'],
    ['Sizes: XS[S, M, L, 1X]', 'XS S M L 1X'],
  ])
    assert.deepEqual(pdfSizes(line), names.split(' '))
})

test('wrapped sizes include child and adult positions before the last line', () => {
  assert.deepEqual(
    pdfSizes('Sizing:\n0-6 mo (6-12 mo, 1-2 yrs,\nAdult XS, S, M,\nL, XL, XXL). More info'),
    ['0-6 mo', '6-12 mo', '1-2 yrs', 'Adult XS', 'S', 'M', 'L', 'XL', 'XXL'],
  )
  assert.deepEqual(pdfSizes('S I Z I N G\nBaby[Toddler, Child/Adult S, M, L]'), [
    'Baby',
    'Toddler',
    'Child/Adult S',
    'M',
    'L',
  ])
})

test('incomplete and conflicting size lists, measurements and counts stay manual', () => {
  for (const text of [
    '',
    'Sizes: S S M',
    'Sizes: M (L, XL',
    'Sizes: 3.5 mm / 4 mm',
    'Sizes: XS (S) M\nSizes: S M L',
    'Size A: US 7 / 4mm',
    '가슴둘레: 100 (102) 104 cm',
    '1 (2) 3 (4)',
    'Sizes: unknown,\nS M L',
    'Sizes: XS, S, M,',
    'Row 1: K20 (24) 26',
    'S M L XL sts',
  ])
    assert.equal(pdfSizes(text), undefined, text)
})

test('manual labels and earlier multi-size backups keep the selected name', () => {
  const manual = { labels: ['6–12 months'], index: 0 }
  const saved = { labels: ['S', 'M', 'L'], index: 1 }
  assert.ok(validSize(manual))
  assert.equal(sizeName(manual), '6–12 months')
  assert.ok(validSize(saved))
  assert.equal(sizeName(saved), 'M')
  assert.ok(validSize({ ...manual, position: 5 }))
  for (const position of [null, 0, -1, 1.5, 100000, '5']) {
    assert.ok(!validSize({ ...manual, position }))
  }
  for (const labels of [[], [' '], ['A'.repeat(25)], ['M', 'M'], [null]]) {
    assert.ok(!validSize({ labels, index: 0 }))
  }
  for (const index of [-1, 1.5, 3]) assert.ok(!validSize({ ...saved, index }))
})
