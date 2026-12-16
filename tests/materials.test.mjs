import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readAmount, totals, validMaterials, matchesMaterials } from '../src/materials.ts'
import { metricSize, orderSizes, needleForBook, yarnForBook } from '../src/kit.ts'

test('custom tips are normalized, deduplicated and sorted by diameter', () => {
  assert.equal(metricSize(' ４,２５ mm '), '4.25 mm')
  for (const raw of ['0', '-2', '101', '4.255', 'abc', '']) assert.equal(metricSize(raw), undefined)
  assert.deepEqual(orderSizes(['10 mm', metricSize('4.50'), '4.5 mm', '3 mm']), ['3 mm', '4.5 mm', '10 mm'])
})
test('the project snapshot includes the selected material but no kit photo, purchase details or inventory', () => {
  const item = {
    id: 'id',
    name: 'Wool',
    brand: 'A',
    store: 'private',
    cost: '100',
    photo: true,
    stock: '10',
    note: 'private',
    color: '01',
    sizes: ['3 mm', '4 mm'],
  }
  assert.deepEqual(yarnForBook(item), { kitId: 'id', name: 'A Wool', color: '01', unit: 'g' })
  assert.deepEqual(needleForBook(item, '4 mm'), {
    kitId: 'id',
    brand: 'A',
    model: 'Wool',
    size: '4 mm',
    use: '',
  })
})

test('yarn totals respect units, decimal separators and blank amounts', () => {
  assert.equal(readAmount('  '), undefined)
  assert.equal(readAmount('１，２５'), 1.25)
  for (const n of ['-1', '1e3', '3.064', '1000000', '12 g']) assert.ok(Number.isNaN(readAmount(n)))
  assert.deepEqual(
    totals([
      { unit: 'g', amount: 0.1 },
      { unit: 'ball', amount: 2.5 },
      { unit: 'm' },
      { unit: 'g', amount: 0.2 },
    ]),
    [
      { unit: 'g', amount: 0.3 },
      { unit: 'ball', amount: 2.5 },
    ],
  )
})
test('backup validation and material searches handle missing and malformed records', () => {
  const yarn = { name: 'Merino', color: 'A47', unit: 'yd', amount: 80 }
  const details = { yarns: [yarn], needles: [{ size: '3.5 mm', use: '몸통' }] }
  assert.ok(validMaterials(details))
  assert.ok(!matchesMaterials(details, 'chiaogoo'))
  assert.ok(validMaterials({ yarns: [], needles: [{ size: '', use: '', brand: 'ChiaoGoo' }] }))
  assert.ok(!matchesMaterials(undefined, 'a47'))
  for (const term of ['merino', 'a47', '3.5', '몸통']) assert.ok(matchesMaterials(details, term))
  for (const value of [
    null,
    {},
    { ...details, needles: [null] },
    { ...details, needles: [{ ...details.needles[0], brand: 42 }] },
    { ...details, needles: [{ size: 2 }] },
    ...[
      { amount: '12' },
      { amount: Infinity },
      { name: 7 },
      { color: 'a'.repeat(121) },
      { unit: 'kg' },
    ].map((p) => ({ ...details, yarns: [{ ...yarn, ...p }] })),
  ])
    assert.ok(!validMaterials(value))
})
