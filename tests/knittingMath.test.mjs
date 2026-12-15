import assert from 'node:assert/strict'
import test from 'node:test'
import { distribute, convert } from '../src/knittingMath.ts'
test('a round of shaping consumes exactly the original stitches and makes the requested count', () => {
  for (let n = 2; n <= 100; n++)
    for (let m = 1; m <= 2 * n; m++)
      for (const edge of [0, 1, 3]) {
        const plan = distribute(n, m, edge)
        const inside = n - 2 * edge
        if (n === m) {
          assert.equal(plan, 'same')
          continue
        }
        if (m > n ? m - n >= inside : 2 * (n - m) > inside) {
          assert.equal(plan, 'impossible')
          continue
        }
        let worked = 0,
          made = 0
        for (const { plain, times } of plan.groups) {
          assert.ok(plain >= 0)
          if (m > n) assert.ok(plain > 0)
          worked += (plain + (m < n ? 2 : 0)) * times
          made += (plain + 1) * times
        }
        assert.ok(plan.tail >= 0)
        if (m > n) assert.ok(plan.tail > 0)
        assert.equal((worked + plan.tail) * plan.repeats + edge * 2, n)
        assert.equal((made + plan.tail) * plan.repeats + edge * 2, m)
      }
})
test('common repeats are short and invalid input stays out of the plan', () => {
  const p = distribute(100, 110)
  assert.equal(p.repeats, 10)
  assert.deepEqual(p.groups, [{ plain: 5, times: 1 }])
  assert.equal(p.tail, 5)
  assert.equal(distribute(10, 0), 'invalid')
  assert.equal(distribute(8, 12.5), 'invalid')
  assert.equal(distribute(3, 5, 1), 'impossible')
})
test('exact unit definitions work both ways', () => {
  for (const [index, value] of [2.54, 0.9144, 28.349523125, 453.59237].entries()) {
    assert.equal(convert(1, index, true), value)
    assert.equal(convert(value, index, false), 1)
  }
})
