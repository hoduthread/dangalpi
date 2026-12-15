import test from 'node:test'
import assert from 'node:assert/strict'
import { parseRows, validLinks } from '../src/links.ts'
import {
  region,
  makeBook,
  limit,
  move,
  band,
  crop,
  markedRow,
  validateRegion,
  finalStitches,
  matchingRows,
  rowProgress,
  setRepeats,
} from '../src/model.ts'

test('parse repeat-local lists, ranges and international punctuation without partial assignments', () => {
  assert.deepEqual(parseRows('1, 3-5、７～８', 8), [1, 3, 4, 5, 7, 8])
  for (const s of ['', '0', '1, 2,', '2-1', '1, 3-7', 'a', '1.2', '3-4,4', '9e3'])
    assert.deepEqual(parseRows(s, 6), [])
})
test('links follow knitting order across columns and cycle boundaries in every focus window', () => {
  const b = makeBook('book', 'book', 'pdf')
  const r = region(0, [0, 0, 1, 1], 'piece', 4, 2)
  const left = [0, 0, 0.5, 0.25],
    right = [0.5, 0, 0.5, 0.125],
    both = [0, 0.75, 1, 0.25]
  r.links = { rows: [left, both, right, both] }
  b.regions = [r]
  assert.equal(validateRegion(r), '')
  for (const expected of [left, both, right, both, left, both, right, both]) {
    assert.deepEqual(band(r), expected)
    for (b.window = 0; b.window < 4; b.window++) {
      const [x, y, w, h] = crop(b)
      assert.ok(
        x <= expected[0] &&
          y <= expected[1] &&
          x + w >= expected[0] + expected[2] &&
          y + h >= expected[1] + expected[3],
      )
    }
    move(b, 1)
  }
  assert.equal(b.index, 1)
  move(b, -1)
  move(b, -1)
  assert.deepEqual(band(r), right)
  assert.deepEqual(markedRow(b, [0.8, 0.05]), [0, 0.125])
})
test('short final repeat drives counts, search, progress, completion and undo', () => {
  const r = region(0, [0, 0, 1, 1], 'shawl', 24, 2)
  r.times = 5
  r.initial = 63
  r.first = 7
  r.counters = [{ label: 'inc', start: 7, interval: 4, delta: 8, times: 0 }]
  r.links = { rows: Array.from({ length: 24 }, (_, i) => [0, i / 24, 1, 1 / 24]), last: 20 }
  const b = makeBook('book', 'shawl', 'pdf')
  b.regions = [r]
  assert.equal(limit(r), 116)
  assert.equal(validateRegion(r), '')
  assert.equal(finalStitches(r), 295)
  assert.deepEqual(matchingRows(r, 295), [113, 114, 115, 116])
  assert.equal(rowProgress(b).goal, 116)
  for (let i = 0; i < 116; i++) move(b, 1)
  assert.equal(b.index, 1)
  move(b, -1)
  assert.equal(r.done, 115)
  assert.deepEqual(band(r), r.links.rows[19])
  assert.equal(limit(setRepeats(r, 1, false)), 24)
})
test('invalid linked geometry and incomplete pairs fail validation', () => {
  const r = region(0, [0, 0, 1, 1], 'example')
  const rows = [[0, 0, 1, 1]]
  for (const links of [
    null,
    { rows: [] },
    { rows: [null] },
    { rows: [[0, 0, 0.5, 0]] },
    { rows: [[0.75, 0, 1, 1]] },
    { rows, last: 1 },
    { rows, partner: { page: 0, rect: rows[0], rows: [] } },
  ]) {
    r.links = links
    assert.ok(validateRegion(r))
  }
  r.links = { rows, partner: { page: 0, rect: rows[0], rows } }
  assert.ok(validLinks(r))
  r.mode = 5
  assert.ok(!validLinks(r))
})
