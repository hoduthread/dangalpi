import test from 'node:test'
import assert from 'node:assert/strict'
import { makeSticky, shiftSticky, stickyLine, tabPosition, validStickies } from '../src/stickies.ts'

test('folded tabs can reach page edges without moving the linked stitch or losing the full note', () => {
  const n = { ...makeSticky(0, [0, 0], 400, 500), linked: true, folded: true }
  const moved = { ...n, ...shiftSticky(n, 'tab', 1, 1, 400, 500) }
  assert.deepEqual(tabPosition(moved, 400, 500), [360, 460])
  assert.deepEqual(tabPosition(moved, 200, 250), [160, 210])
  assert.deepEqual(moved.target, [0, 0])
  assert.deepEqual(moved.rect.slice(2), n.rect.slice(2))
  assert.ok(validStickies([moved], 1))
  assert.equal(shiftSticky(moved, 'move', -0.5, 0, 400, 500).tab, undefined)
})

test('paper and targets stay on the original page at edges and inside the visible area', () => {
  const n = makeSticky(2, [0.58, 0.55], 1200, 1600, [0.3, 0.2, 0.3, 0.4])
  const [x, y, w, h] = n.rect
  assert.ok(x >= 0.3 && y >= 0.2 && x + w <= 0.60001 && y + h <= 0.60001)
  assert.deepEqual(shiftSticky(n, 'move', -1, -1, 1200, 1600).rect, [0, 0, w, h])
  assert.deepEqual(shiftSticky(n, 'resize', 1, 1, 1200, 1600).rect, [x, y, 1 - x, 1 - y])
  assert.deepEqual(shiftSticky(n, 'target', 4, -2, 1200, 1600).target, [1, 0])
  assert.deepEqual(n.target, [0.58, 0.55])
  n.rect = [0.25, 0.25, 0.5, 0.5]
  assert.equal(stickyLine(n), null)
  n.target = [0.8, 0.4]
  assert.deepEqual(stickyLine(n), [0.75, 0.4])
  n.target = [0, 0]
  assert.deepEqual(stickyLine(n), [0.25, 0.25])
})
test('blank notes and folded linked notes survive serialization, invalid imports are rejected', () => {
  const note = makeSticky(0, [0.1, 0.1], 600, 800)
  const next = {
    ...makeSticky(1, [0.5, 0.2], 350, 430),
    text: '소매',
    color: 5,
    fontSize: 24,
    linked: true,
    folded: true,
    transparent: true,
  }
  assert.ok(validStickies(JSON.parse(JSON.stringify([note, next])), 2))
  assert.ok(!validStickies([note, note], 2))
  for (const change of [
    { id: '' },
    { page: 2 },
    { color: 6 },
    { color: 1.5 },
    { fontSize: '20' },
    { fontSize: 42 },
    { fontSize: null },
    { text: null },
    { text: 'a'.repeat(2001) },
    { folded: 'true' },
    { target: [1.5, 0] },
    { tab: [0.5, -1] },
    { tab: null },
    { rect: [-1, 0.4, 1, 1] },
  ])
    assert.ok(!validStickies([{ ...note, ...change }], 2))
})
