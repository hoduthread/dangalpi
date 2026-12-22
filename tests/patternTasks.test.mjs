import assert from 'node:assert/strict'
import test from 'node:test'
import { region, finalStitches, status, limit, validateRegion, everyRow } from '../src/model.ts'
import { editRowTask, occurrences, schedulePatternTasks } from '../src/patternTasks.ts'
import { toggleBoundary, splitLine } from '../src/groupBands.ts'
import { repeatStep } from '../src/repeats.ts'

test('length rows repeat indefinitely with first-only changes and follow regrouping', () => {
  let r = { ...region(0, [0, 0, 1, 1], 'rib', 3, 3), initial: 40, first: 7 }
  r.counters = editRowTask(r, 1, undefined, 2, 'first')
  r.counters = editRowTask(r, 3, undefined, -1)
  assert.equal(status(r).delta, 2)
  assert.equal(status({ ...r, done: 3 }).delta, 0)
  assert.equal(status({ ...r, done: 8 }).delta, -1)
  r = { ...r, ...toggleBoundary(r, 1) }
  assert.equal(r.rows, 2)
  assert.equal(status({ ...r, done: 7 }).delta, -1)
  assert.equal(status({ ...r, done: 8 }).before, 38)
  assert.ok(!validateRegion(r))
  r = { ...r, ...toggleBoundary(r, 1) }
  assert.equal(status({ ...r, done: 8 }).delta, -1)
  assert.equal(status({ ...r, done: 9 }).delta, 0)
})

test('printed row schedules match actual steps including a short last pass and multiple ranges', () => {
  const r = region(0, [0, 0, 1, 1], 'sleeve', 10)
  for (const plan of [
    { times: 3, links: { last: 4 } },
    {
      repeatRanges: [
        { from: 2, to: 5, times: 5, last: 3 },
        { from: 7, to: 9, times: 2 },
      ],
    },
  ]) {
    const spec = { ...r, ...plan }
    for (let n = 1; n <= 10; n++) {
      const positions = []
      for (let i = 0; i < limit(spec); i++) if (repeatStep(spec, i).source === n) positions.push(i + 1)
      const o = occurrences(spec, n)
      assert.deepEqual(
        Array.from({ length: o.times }, (_, i) => o.start + o.interval * i),
        positions,
      )
    }
  }
})
test('shaping follows printed rows and leaves manually scheduled tasks alone', () => {
  let r = {
    ...region(0, [0, 0, 1, 1], 'body', 10, 2),
    first: 5,
    initial: 40,
    times: 1,
    repeatRanges: [{ from: 3, to: 5, times: 5 }],
  }
  r.counters = [{ start: 5, delta: 0, interval: 1, times: 1, label: 'Marker' }]
  r.counters = editRowTask(r, 3, undefined, 2)
  r.counters = editRowTask(r, 8, undefined, -2)
  assert.equal(finalStitches(r), 48)
  assert.equal(status({ ...r, done: 5 }).delta, 2)
  r = schedulePatternTasks({ ...r, repeatRanges: [{ from: 2, to: 6, times: 4 }] })
  assert.equal(finalStitches(r), 46)
  assert.equal(r.counters[0].start, 5)
  r.counters = editRowTask(r, 3, undefined, 2, 'last')
  assert.equal(finalStitches(r), 40)
  assert.equal(status({ ...r, done: 17 }).delta, 2)
  assert.ok(!validateRegion(r))
})
test('merge, split, and restore independent stitch changes in the same printed row', () => {
  let r = { ...region(0, [0, 0, 1, 1], 'body', 4, 2), initial: 30 }
  r.counters = editRowTask(r, 2, undefined, 2)
  r.counters = editRowTask(r, 3, undefined, -1)
  r = { ...r, ...toggleBoundary(r, 1) }
  assert.equal(status({ ...r, done: 1 }).delta, 1)
  assert.equal(finalStitches(r), 32)
  r = JSON.parse(JSON.stringify(r))
  r = { ...r, ...toggleBoundary(r, 1) }
  assert.equal(status({ ...r, done: 2 }).delta, -1)
  r = { ...r, ...splitLine(r, 0) }
  assert.equal(status({ ...r, done: 3 }).delta, -1)
  assert.equal(r.rows, 5)
  assert.ok(!validateRegion(r))
})
test('one printed line can split in half, and per-part changes keep their own scope', () => {
  let r = { ...region(0, [0, 0, 1, 1], 'body', 1, 2), initial: 40 }
  r.counters = editRowTask(r, 1, undefined, 2)
  assert.equal(everyRow(r), false)
  r = { ...r, ...splitLine(r, 0) }
  assert.equal(r.rows, 2)
  assert.equal(finalStitches(r), 44)
  r.counters = []
  r.parts = [
    { name: 'front', initial: 20 },
    { name: 'back', initial: 20 },
  ]
  r.counters = editRowTask(r, 1, 0, 2, 'first')
  r.counters = editRowTask(r, 1, 1, -2)
  assert.equal(finalStitches(r), 38)
  assert.ok(!validateRegion(r))
})
