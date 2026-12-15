import { test } from 'node:test'
import assert from 'node:assert/strict'
import { suggestRows } from '../src/suggest.ts'
import { validBox } from '../src/links.ts'
function run(text, y, x = 0.01) {
  return { text, x, y, height: 0.04, width: 0.25 }
}
const fixture = (...lines) => suggestRows(lines.map((t, i) => run(t, 0.05 + i * 0.066)))
test('references resolve only full matching instructions, including ranges and shared rows', () => {
  const r = fixture(
    'Rows 1 and 5: knit',
    'the last two together.',
    'Rows 2 and 4: purl',
    'Row 3: k3',
    'Row 6: Repeat Row 2.',
  )
  assert.deepEqual(r.sources, [1, 2, 3, 2, 1, 2])
  assert.ok(r.rows.every(validBox))
  assert.ok(r.rows[0][3] > r.rows[1][3] * 2)
  const s = fixture(
    'CC rnd 1: knit',
    'CC rnd 2: purl',
    'CC rnds 3 to 4: like rnds 1 to 2',
    'MC rnd 5: like rnd 1',
    'rnd 6: repeat row 1, except the last stitch.',
  )
  assert.deepEqual(s.sources, [1, 2, 1, 2, 5, 6])
})
test('common instructions, starred prefixes, inline stop and separate repeat end', () => {
  const r = fixture(
    'Row 1 - k2',
    'Row 2 and all wrong side rows - purl',
    '**Row 3 - k4',
    '**Stop here on the final repeat (after WS Row 4)**',
    '**Row 5 - k6',
  )
  assert.deepEqual(r.sources, [1, 2, 3, 2, 5, 2])
  assert.equal(r.inferred, true)
  assert.equal(r.last, 4)
  assert.ok(r.rows[2][1] + r.rows[2][3] < 0.24)
})
test('two columns are read independently and even-row instructions can wrap', () => {
  const r = suggestRows([
    run('rnd 1: k', 0.1),
    run('rnd 2 and all even rnds: k', 0.2),
    run('to end', 0.26),
    run('rnd 3: p', 0.1, 0.52),
    run('rnd 5: k', 0.25, 0.52),
  ])
  assert.deepEqual(r.sources, [1, 2, 3, 2, 5, 2])
  assert.ok(r.rows[1][3] > r.rows[0][3])
  assert.ok(r.rows[2][0] > 0.45 && r.rows[2][0] >= r.rows[0][2])
})
test('join PDF fragments in x order, accept Korean labels, and do not confuse counts with ranges', () => {
  const r = suggestRows([
    run('Row(평면단)\x00', 0.1),
    run(': k4', 0.1, 0.45),
    run('1(겉)', 0.101, 0.32),
    run('Row(평면단) 2(안) : p4', 0.22),
  ])
  assert.deepEqual(r.sources, [1, 2])
  assert.deepEqual(fixture('1단: 겉뜨기', '2단: 안뜨기', '3단: 1단과 같이 뜬다.').sources, [1, 2, 1])
  assert.deepEqual(fixture('Row 1 - 5 stitches', 'Row 2: p5').sources, [1, 2])
})
test('missing, duplicated and unresolved labels need explicit correction, and unsupported passages stay manual', () => {
  assert.deepEqual(
    fixture('Row 1: knit', 'Row 3: knit', 'Row 3: purl', 'Row 4: Repeat Row 8.', 'Row 5: knit').sources,
    [1, 0, 0, 0, 5],
  )
  assert.equal(fixture('Row 11 - knit', 'Row 12 - purl'), undefined)
  assert.equal(fixture('cast on 60', 'knit 30'), undefined)
  assert.equal(fixture('Row 1: k', 'Rows 2 to 9999999: p'), undefined)
})
