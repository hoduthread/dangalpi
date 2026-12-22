import { test } from 'node:test'
import assert from 'node:assert/strict'
import { region } from '../src/model.ts'
import { acrossProgress, validAcross } from '../src/chart.ts'
import { adjustChartRule, chartRepeat, motifSpan, patternRow } from '../src/chartEdit.ts'
import { repeatPlan } from '../src/repeats.ts'
import { cornersOf } from '../src/chartGeometry.ts'

const chart = () => region(0, [0.15, 0.15, 0.7, 0.7], 'grid', 4, 5)
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9)

test('chart hit testing counts from below and clamps drags outside the picture', () => {
  assert.deepEqual(
    [-0.1, 0, 0.23, 0.5, 0.99, 1, 1.5].map((y) => patternRow(4, y)),
    [4, 4, 4, 2, 1, 1, 1],
  )
})

test('moving one rule interpolates the original curve at every column without moving its neighbours', () => {
  const r = chart()
  r.chartCorners = cornersOf(r.rect)
  r.chartCurves = [
    [0, 0.25, 0.5, 0.75, 1],
    [-0.05, 0.2, 0.45, 0.7, 0.95],
    [0, 0.25, 0.5, 0.75, 1],
  ]
  const patch = adjustChartRule(r, 2, 0.625)
  assert.equal(r.chartCurves[1][2], 0.45)
  near(patch.chartCurves[1][2], 0.575)
  near(patch.chartCurves[2][2], 0.625)
  assert.equal(patch.chartCurves[1][3], 0.7)
  assert.equal(adjustChartRule(r, 0, 0.1), undefined)
  assert.equal(adjustChartRule({ ...r, path: {} }, 1, 0.2), undefined)
  assert.deepEqual(adjustChartRule(chart(), 1, 1).chartEdges, [0, 0.4375, 0.5, 0.75, 1])
})

test('a horizontal motif snaps to cells, repeats inside its span, and respects direction', () => {
  const runs = [{ left: 0, right: 1, cells: 8 }]
  const motif = motifSpan(runs, 0.72, 0.26)
  assert.deepEqual(motif, { stitches: 4, span: [0.25, 0.75] })
  const a = { ...motif, single: true, repeats: 3 }
  assert.equal(validAcross(a), true)
  const r = { ...chart(), face: 1, across: a }
  near(acrossProgress(r).x, 0.625)
  near(acrossProgress({ ...r, cursor: 4 }).x, 0.625)
  near(acrossProgress({ ...r, done: 1 }).x, 0.25)
  for (const span of [[0.6, 0.5], [0, 1.2], [NaN, 0.4], [0], null])
    assert.equal(validAcross({ ...a, span }), false)
  assert.equal(validAcross({ ...a, single: false }), false)
  assert.deepEqual(motifSpan([], 0.12, 0.59), { span: [0.12, 0.59], stitches: 0 })
})

test('chart repeats can nest but cannot partially overlap or discard the outer count', () => {
  const r = { ...chart(), times: 2 }
  r.repeatRanges = chartRepeat(r, 1, 3, 2)
  assert.equal(chartRepeat(r, 2, 4, 2), undefined)
  r.repeatRanges = chartRepeat(r, 2, 2, 3)
  assert.equal(repeatPlan(r).total, 22)
  assert.equal(chartRepeat(r, 2, 2, 1), undefined)
  assert.equal(chartRepeat(r, 1, 3, 3).length, 2)
})
