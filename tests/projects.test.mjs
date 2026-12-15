import assert from 'node:assert/strict'
import test from 'node:test'
import { projects, version, includesClock, newWork } from '../src/projects.ts'
import { makeBook, region } from '../src/model.ts'
const a = crypto.randomUUID(),
  b = crypto.randomUUID()
function entry(auto, clock) {
  return {
    id: auto,
    ownedByMe: true,
    appProperties: {
      auto,
      project: a,
      ...Object.fromEntries(Object.entries(clock).map(([id, n]) => ['v_' + id, String(n)])),
    },
  }
}
test('a lower row after undo can be newer, while concurrent versions both survive', () => {
  const old = entry(a, { [a]: 2 }),
    next = entry(b, { [a]: 2, [b]: 1 })
  const branches = entry(a, { [a]: 3 })
  assert.deepEqual(projects([old, next])[0].heads, [next])
  assert.equal(projects([branches, next])[0].heads.length, 2)
  const merged = entry(a, { [a]: 4, [b]: 1 })
  assert.deepEqual(projects([merged, next])[0].heads, [merged])
  assert.ok(includesClock(version(merged), version(branches)))
})
test('legacy slots remain separate, backups and shared files stay outside the project graph', () => {
  const old = { ownedByMe: true, appProperties: { auto: a } }
  assert.deepEqual(version(old), { [a]: 1 })
  assert.equal(
    projects([
      old,
      { ...old, appProperties: { auto: b } },
      { ...old, shared: true },
      { ownedByMe: true, appProperties: {} },
    ]).length,
    2,
  )
})
test('new work keeps instructions but does not inherit counters, log or markers', () => {
  const source = makeBook('sample', 'test', 'demo')
  source.regions = [{ ...region(0, [0, 0, 1, 1], 'body', 12), done: 8, cursor: 1 }]
  source.log = [{}]
  source.independent = [{ value: 10 }]
  source.pin = { page: 0, x: 0.2, rect: [0, 0, 1, 1] }
  const b = newWork(source)
  assert.notEqual(b.id, source.id)
  assert.equal(b.independent[0].value, 0)
  assert.equal(b.regions[0].done, 0)
  assert.equal(b.regions[0].rows, 12)
  assert.equal(b.log, undefined)
  assert.equal(b.pin, undefined)
  assert.equal(source.regions[0].done, 8)
})
