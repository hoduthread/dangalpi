import test from 'node:test'
import assert from 'node:assert/strict'
import { importKit, mergeKit, readKit, tick } from '../src/kitData.ts'
import { newItem } from '../src/kit.ts'

const item = { ...newItem('yarn'), name: '울' }
const id = item.id
const a = crypto.randomUUID(),
  b = crypto.randomUUID()
const base = { id, item, clock: { [id]: 1 } }
const edit = (writer, name) => ({ ...base, item: { ...item, name }, clock: tick(base.clock, writer) })

test('a stale snapshot cannot resurrect an item, but an offline edit survives concurrent deletion', async () => {
  const removed = { id, clock: tick(base.clock, a) }
  assert.equal((await mergeKit([removed, base]))[0].item, undefined)
  const other = edit(b, '새 실')
  const merged = await mergeKit([base, other, removed])
  assert.equal(merged[0].item.name, '새 실')
  assert.equal(merged[0].clock[a], 1)
  assert.equal(merged[0].clock[b], 1)
  assert.deepEqual(await mergeKit([...merged, removed, base]), merged)
  const restored = await importKit([removed], [base], a)
  assert.equal(restored.rows[0].clock[a], 2)
})
test('concurrent edits converge in either order and repeated merges keep one copy per version', async () => {
  const x = edit(a, 'A'),
    y = edit(b, 'B')
  const merged = await mergeKit([x, y])
  assert.equal(merged.length, 2)
  assert.deepEqual(merged, await mergeKit([y, x]))
  assert.deepEqual(merged, await mergeKit([...merged, x, y]))
  const copy = merged.find((r) => r.id !== id)
  const edited = { ...copy, item: { ...copy.item, name: 'C' }, clock: tick(copy.clock, a) }
  const restored = await importKit([merged.find((r) => r.id === id), edited], [y], a)
  assert.deepEqual(restored.rows.map((r) => r.item.name).sort(), ['A', 'B', 'C'])
  assert.equal((await importKit(restored.rows, [y], a)).added, 0)
})
test('kit manifests reject malformed rows, duplicate IDs, invalid photo references and bad clocks', () => {
  const parse = (rows) => readKit(JSON.stringify({ version: 1, rows }))
  assert.equal(parse([base])[0].item.name, '울')
  for (const rows of [
    [base, base],
    [{ ...base, id: 'bad' }],
    [{ ...base, clock: { [a]: -1 } }],
    [{ ...base, item: { ...item, photo: true } }],
    [{ ...base, sha: 'a'.repeat(64) }],
    [{ ...base, item: { ...item, sizes: ['1'] } }],
  ]) {
    assert.throws(() => parse(rows))
  }
})
