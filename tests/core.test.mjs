import test from 'node:test'
import assert from 'node:assert/strict'
import {
  makeBook,
  toggleReadingLine,
  clearReadingLine,
  region,
  move,
  rowProgress,
  line,
  band,
  readingBand,
  markedRow,
  markerPoints,
  crop,
  status,
  parsePiece,
  step,
  sampleText,
  movePiece,
  phase,
  countAt,
  validateRegion,
  everyRow,
  shapingPreview,
  setRepeats,
  finalStitches,
  previousStitches,
  stitchesAfterStep,
  matchingRows,
  upcoming,
} from '../src/model.ts'
test('reuse known stitches explicitly, including the actual end of a length section', () => {
  const b = makeBook('rib', 'Test', 'pdf')
  assert.equal(previousStitches(b, -1), undefined)
  b.freeStitches = 109
  move(b, 1)
  assert.equal(stitchesAfterStep(b), 109)
  assert.equal(previousStitches(b, -1), 109)
  const r = region(0, [0, 0, 1, 1], 'A', 2, 3)
  b.regions.push(r)
  assert.equal(stitchesAfterStep(b), null)
  r.initial = previousStitches(b, 0)
  assert.equal(previousStitches(b, -1), undefined)
  r.counters.push({ start: 1, interval: 2, times: 0, delta: 2, label: 'Inc' })
  for (let n = 0; n < 5; n++) move(b, 1)
  move(b, 0)
  assert.equal(previousStitches(b, -1), 115)
  const next = region(0, [0, 0, 1, 1], 'B', 4)
  b.regions.push(next)
  assert.equal(stitchesAfterStep(b), null)
  next.initial = previousStitches(b, 1)
  assert.equal(previousStitches(b, -1), 115)
  for (let n = 0; n < 4; n++) {
    assert.equal(stitchesAfterStep(b), 115)
    move(b, 1)
  }
})
test('count without sections, keep a separate reading line, carry prior work into a section', () => {
  const b = makeBook('read', 'read', 'pdf', 'notes.pdf', 2)
  assert.deepEqual(rowProgress(b), { done: 0, row: 1, goal: null })
  move(b, -1)
  toggleReadingLine(b, [0.5, 0.21], [0.2, 0.22])
  const line = structuredClone(b.readingLine)
  move(b, 1)
  move(b, 1)
  assert.deepEqual(b.readingLine, line)
  assert.deepEqual(rowProgress(b), { done: 2, row: 3, goal: null })
  b.window = 0
  assert.deepEqual(crop(b), line.rect)
  b.page = 1
  assert.equal(crop(b), undefined)
  move(b, -1)
  assert.equal(b.page, 1)
  b.page = 0
  b.focus = true
  toggleReadingLine(b, [0.2, 0.21], [0.2, 0.22])
  assert.equal(b.readingLine, undefined)
  assert.equal(b.focus, false)
  b.pin = { page: 0, x: 0.5, rect: [0, 0.1, 1, 0.05] }
  toggleReadingLine(b, [0.5, 0.998], [0.996, 1.01])
  assert.equal(b.readingLine.rect[1] + b.readingLine.rect[3], 1)
  clearReadingLine(b)
  assert.deepEqual(crop(b), b.pin.rect)
  b.regions.push(region(0, [0, 0, 1, 1], 'cuff', 3))
  assert.deepEqual(rowProgress(b), { done: 1, row: 2, goal: 4 })
  for (let i = 0; i < 3; i++) move(b, 1)
  assert.deepEqual(rowProgress(b), { done: 4, row: null, goal: 4 })
})
test('stitch search starts before the first row, combines overlapping rules and respects limits', () => {
  const r = region(0, [0, 0, 1, 1], 'sleeve', 2, 2)
  r.first = 11
  r.times = 9
  r.initial = 34
  r.counters = [{ label: 'inc', start: 11, interval: 1, times: 0, delta: 2 }]
  assert.deepEqual(matchingRows(r, 34), [0])
  assert.deepEqual(matchingRows(r, 66), [16])
  assert.deepEqual(matchingRows(r, 70), [18])
  assert.deepEqual(matchingRows(r, 67), [])
  assert.deepEqual(matchingRows(r, 72), [])
  r.counters.push({ label: 'dec', start: 13, interval: 3, times: 3, delta: -4 })
  assert.deepEqual(upcoming(r), [{ label: 'dec', row: 13, away: 2 }])
  for (let count = 30; count <= 72; count++) {
    const rows = Array.from({ length: 19 }, (_, i) => i)
    assert.deepEqual(
      matchingRows(r, count),
      rows.filter((done) => status({ ...r, done }).before === count),
    )
  }
  r.done = 9
  assert.deepEqual(upcoming(r), [])
  r.mode = 3
  assert.deepEqual(matchingRows(r, 58), [])
  r.initial = 0
  assert.deepEqual(matchingRows(r, 2), [])
})
test('text guide adds vertical space without moving markers or crossing nearby rows', () => {
  const b = makeBook('guide', 'A', 'pdf')
  const r = region(0, [0.1, 0.1, 0.8, 0.036], 'A', 2, 2)
  r.bands = [
    [0.1, 0.116],
    [0.12, 0.136],
  ]
  b.regions = [r]
  const first = readingBand(r)
  const second = readingBand(r, 1)
  assert.ok(first[1] < 0.1 && first[1] + first[3] > 0.116)
  assert.ok(first[1] + first[3] <= second[1] + 1e-9)
  assert.deepEqual(markedRow(b, [0.4, 0.11]), [0.1, 0.116])
  for (const choice of [0, 1, 2, 3]) {
    b.window = choice
    for (const done of [0, 1]) {
      r.done = done
      const frame = crop(b),
        row = readingBand(r)
      assert.ok(frame[1] <= row[1] && frame[1] + frame[3] >= row[1] + row[3] - 1e-9)
    }
  }
  const chart = region(0, [0.1, 0.1, 0.8, 0.8], 'B', 24, 5)
  assert.deepEqual(readingBand(chart), band(chart))
})
test('regular shaping uses the printed first row and counts only scheduled changes', () => {
  const r = region(0, [0, 0, 1, 1], '진동', 4, 2)
  r.times = 4
  r.initial = 34
  const t = { label: '코늘림', start: 1, interval: 4, times: 0, delta: 2 }
  r.counters = [t]
  assert.deepEqual(shapingPreview(r, t), { rows: [1, 5, 9, 13], more: false, total: 4 })
  assert.equal(finalStitches(r), 42)
  for (r.done = 0; r.done < 16; r.done++) {
    assert.equal(status(r).delta, r.done % 4 === 0 ? 2 : 0)
  }
  r.first = 11
  t.start = 14
  t.delta = -2
  t.times = 2
  const longer = setRepeats(r, 8, everyRow(r))
  assert.deepEqual(shapingPreview(longer, t), { rows: [14, 18], more: false, total: 2 })
  assert.equal(finalStitches(longer), 30)
  r.mode = 3
  t.times = 0
  assert.deepEqual(shapingPreview(r, t), { rows: [14, 18, 22, 26], more: true, total: null })
})
test('two shoulder rows nine times: repeat both lines and count both increases until 70 stitches', () => {
  const b = makeBook('lulu', 'Lulu', 'pdf')
  const first = region(0, [0.1, 0.1, 0.8, 0.05], '어깨 코늘림', 2)
  first.face = 1
  first.bands = [
    [0.1, 0.12],
    [0.13, 0.15],
  ]
  first.initial = 34
  first.counters = [{ label: '어깨 코늘림', start: 1, interval: 1, times: 2, delta: 2 }]
  const r = setRepeats(first, 9, everyRow(first))
  b.regions.push(r)
  assert.equal(first.counters[0].times, 2)
  assert.equal(r.mode, 2)
  assert.equal(validateRegion(r), '')
  assert.equal(finalStitches(r), 70)
  for (let i = 0; i < 18; i++) {
    assert.equal(line(r), i % 2)
    assert.equal(status(r).after, 34 + 2 * (i + 1))
    assert.equal(status(r).due.length, 1)
    move(b, 1)
  }
  assert.equal(b.index, 1)
  move(b, -1)
  assert.equal(status(r).before, 68)
  assert.ok(validateRegion(setRepeats(r, 8, true)))
})
test('do not extend partial or unrelated reminders, keep chart direction', () => {
  const r = region(0, [0, 0, 1, 1], '아래부터', 4, 5)
  r.initial = 40
  r.counters = [{ label: '첫 두 단만', start: 1, interval: 1, times: 2, delta: -2 }]
  assert.equal(everyRow(r), false)
  const next = setRepeats(r, 3, everyRow(r))
  assert.equal(next.mode, 5)
  assert.equal(line(next), 3)
  assert.equal(finalStitches(next), 36)
  r.counters.push({ label: '마지막', start: 4, interval: 4, times: 0, delta: 0 })
  assert.equal(everyRow(r), false)
  assert.deepEqual(setRepeats(r, 3, false).counters, r.counters)
})
test('marker follows the starting chart row or detected text band, never a whole paragraph', () => {
  const b = makeBook('a', 'A', 'pdf', 'a.pdf', 2)
  const chart = region(0, [0.1, 0.25, 0.8, 0.5], 'A', 20, 5)
  const text = region(1, [0.1, 0.1, 0.8, 0.5], 'B', 2, 0)
  text.bands = [
    [0.12, 0.16],
    [0.38, 0.4],
  ]
  b.regions = [chart, text]
  assert.deepEqual(markedRow(b, [0.25, 0.26]), [0.25, 0.275])
  assert.equal(markedRow(b, [0.02, 0.26]), undefined)
  b.page = 1
  assert.deepEqual(markedRow(b, [0.2, 0.39]), [0.38, 0.4])
  text.mode = 1
  assert.equal(markedRow(b, [0.2, 0.39]), undefined)
})
test('reverse swipes, taps and oversized highlights respect the visible paper', () => {
  const clip = [0.125, 0.25, 0.5, 0.5]
  const row = [0.25, 0.375]
  assert.deepEqual(markerPoints(0.5, 0, row, 1, 1, clip), [
    [0.125, 0.25],
    [0.5, 0.375],
  ])
  assert.deepEqual(markerPoints(0.25, 0.25, row, 1, 1, clip), [
    [0.1875, 0.25],
    [0.3125, 0.375],
  ])
  assert.deepEqual(markerPoints(0.25, 0.75, row, 2, 1, clip), [
    [0.25, 0.25],
    [0.625, 0.4375],
  ])
})
test('focus fills the requested number of rows at both ends of charts and written sections', () => {
  const b = makeBook('focus', 'A', 'pdf')
  for (const mode of [0, 5]) {
    for (const rows of [1, 2, 3, 4, 5, 24]) {
      const r = region(0, [0, 0, 1, 1], 'A', rows, mode)
      b.regions = [r]
      for (r.done = 0; r.done < rows; r.done++) {
        for (const [win, size] of [1, 3, 5, rows].entries()) {
          b.window = win
          const [, y, , h] = crop(b)
          const count = Math.min(rows, size)
          const first = Math.round(y * rows)
          const end = Math.round((y + h) * rows)
          assert.equal(end - first, count)
          assert.ok(first >= 0 && end <= rows && first <= line(r) && line(r) < end)
          if (first > 0 && end < rows) assert.equal(line(r) - first, win)
        }
      }
    }
  }
})
test('focus keeps the same span for reading lines at the page edges, including rotated pages', () => {
  const b = makeBook('focus', 'A', 'pdf')
  b.window = 2
  b.readingLine = { page: 0, rect: [0, 0, 1, 0.125] }
  assert.deepEqual(crop(b), [0, 0, 1, 0.625])
  b.readingLine.rect = [0.875, 0, 0.125, 1]
  assert.deepEqual(crop(b), [0.375, 0, 0.625, 1])
})
test('chart bottom to top, repeat, page crossing, manual finish and rollback', () => {
  const b = makeBook('a', 'A', 'pdf', 'a.pdf', 2)
  const r = region(0, [0, 0, 1, 1], 'A', 24, 5)
  r.times = 2
  b.regions = [r, region(1, [0, 0, 1, 1], 'B', 2, 4)]
  for (let i = 0; i < 48; i++) {
    assert.equal(line(r), 23 - (i % 24))
    assert.equal(band(r)[1], (23 - (i % 24)) / 24)
    if (i === 12) assert.ok(Math.abs(crop(b)[3] - 5 / 24) < 1e-6)
    move(b, 1)
  }
  assert.equal(b.page, 1)
  move(b, 1)
  move(b, 0)
  assert.equal(b.index, 2)
  move(b, -1)
  assert.equal(b.regions[1].done, 1)
  move(b, -1)
  move(b, -1)
  assert.equal(b.index, 0)
  assert.equal(r.done, 47)
  assert.equal(b.page, 0)
})
test('finishing on a reference page keeps that page until the last row is reopened', () => {
  const b = makeBook('ref', 'Reference', 'pdf', 'ref.pdf', 3)
  b.regions = [region(0, [0, 0, 1, 1], 'Body', 1)]
  b.page = 2
  move(b, 1)
  assert.equal(b.index, 1)
  assert.equal(b.page, 2)
  move(b, -1)
  assert.equal(b.page, 0)
})
test('completion only shows a stitch total with a known starting count', () => {
  const b = makeBook('photo', 'A', 'image')
  const r = region(0, [0, 0, 1, 1], 'A', 2)
  b.regions = [r]
  r.counters = [{ label: '늘림', start: 1, interval: 1, times: 1, delta: 2 }]
  assert.equal(stitchesAfterStep(b), null)
  r.initial = 34
  assert.equal(stitchesAfterStep(b), 36)
  assert.equal(r.done, 0)
  move(b, 1)
  assert.equal(stitchesAfterStep(b), 36)
})
test('linked counts do not reset with chart repeat', () => {
  const r = region(0, [0, 0, 1, 1], 'A', 6, 2)
  r.times = 4
  r.initial = 80
  r.done = 11
  r.counters = [4, 6, 12].map((n) => ({
    label: 'task',
    start: n,
    interval: n,
    times: 0,
    delta: n === 6 ? -2 : 0,
  }))
  assert.equal(status(r).due.length, 3)
  assert.equal(status(r).before, 78)
  assert.equal(status(r).after, 76)
  assert.equal(validateRegion(r), '')
  r.initial = 2
  assert.ok(validateRegion(r))
})
test('progress counts repetitions, not the printed offset, and waits for open sections to close', () => {
  const b = makeBook('steps', 'A', 'pdf')
  const chart = region(0, [0, 0, 1, 1], 'chart', 4, 2)
  chart.first = 11
  chart.done = 7
  const length = region(0, [0, 0, 1, 1], 'body', 1, 3)
  b.regions = [chart, length, region(0, [0, 0, 1, 1], 'neck', 1)]
  assert.deepEqual(rowProgress(b), { done: 7, row: 8, goal: null })
  move(b, 1)
  move(b, 1)
  move(b, 1)
  assert.deepEqual(rowProgress(b), { done: 10, row: 11, goal: null })
  move(b, 0)
  assert.deepEqual(rowProgress(b), { done: 10, row: 11, goal: 11 })
  move(b, 1)
  assert.deepEqual(rowProgress(b), { done: 11, row: null, goal: 11 })
  move(b, -1)
  move(b, -1)
  assert.deepEqual(rowProgress(b), { done: 10, row: 11, goal: null })
})
test('text progress combines pieces and excludes setup, manual instructions and finishing', () => {
  const b = makeBook('text', 'A', 'text')
  const p = parsePiece('1단 겉뜨기\n확인', '소매')
  const body = parsePiece(sampleText, '몸판')
  body.setup_done = true
  body.completed_rows = 12
  b.pieces = [p, body]
  assert.deepEqual(rowProgress(b), { done: 12, row: null, goal: 51 })
  movePiece(p, true)
  assert.deepEqual(rowProgress(b), { done: 12, row: 13, goal: 51 })
  for (const next of ['manual', 'finish', 'done']) {
    movePiece(p, true)
    assert.equal(phase(p), next)
    assert.deepEqual(rowProgress(b), { done: 13, row: null, goal: 51 })
  }
})
test('Korean import, unknown work, measurement rollback', () => {
  const p = parsePiece(sampleText + '\n손으로 위치를 확인한다', '몸판')
  const b = makeBook('text', 'A', 'text')
  b.pieces = [p]
  assert.equal(stitchesAfterStep(b), 80)
  assert.equal(p.cast_on, 80)
  assert.equal(p.sections.length, 2)
  assert.equal(p.rules.length, 1)
  assert.equal(countAt(p, 50), 70)
  for (let i = 0; i < 50; i++) movePiece(p, true)
  assert.equal(stitchesAfterStep(b), 70)
  movePiece(p, true)
  assert.equal(phase(p), 'manual')
  assert.equal(stitchesAfterStep(b), null)
  movePiece(p, true)
  assert.equal(countAt(p, 50), null)
  assert.equal(stitchesAfterStep(b), null)
  p.corrections.push({ step: step(p), row: 50, manual: 1, count: 75 })
  assert.equal(stitchesAfterStep(b), 75)
  assert.equal(countAt(p, 50), 75)
  movePiece(p, false)
  assert.equal(countAt(p, 50), 70)
})
