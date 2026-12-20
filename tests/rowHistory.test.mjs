import test from 'node:test'
import assert from 'node:assert/strict'
import { averageRow, recentRows, repeatPress } from '../src/rowHistory.ts'

test('only real row completions have a repeat window, using wall time', () => {
  const b = {
    log: [
      { action: '22단 완료', at: 100 },
      { action: '작업 메모', at: 102 },
    ],
  }
  const next = '23단 완료'
  assert.equal(repeatPress(b, next, 99), undefined)
  assert.equal(repeatPress(b, next, 100), 'ignore')
  assert.equal(repeatPress(b, next, 1099), 'ignore')
  assert.deepEqual(repeatPress(b, next, 1100), { row: '22' })
  assert.deepEqual(repeatPress(b, next, 10099), { row: '22' })
  assert.equal(repeatPress(b, next, 10100), undefined)
  assert.equal(repeatPress(b, '부위 완성', 101), undefined)
  for (const action of ['단수 변경', '되돌림', '시점 복원', '구간 종료']) {
    b.log.push({ action, at: 120 })
    assert.equal(repeatPress(b, next, 123), undefined)
  }
})

test('history keeps actual gaps across notes, skips other pieces and stops at corrections', () => {
  const b = {
    active: 0,
    log: [
      { action: '1단 완료', at: 100 },
      { action: '되돌림', at: 200 },
      { action: '1단 완료', at: 400 },
      { action: '변경 전', at: 500 },
      { action: '작업 종료 · 3분', at: 600 },
      { action: '2단 완료', at: 6400 },
      { action: '1단 완료', at: 6500, point: { piece: 1 } },
    ],
  }
  assert.deepEqual(
    recentRows(b).map((x) => x.gap),
    [6000, undefined, undefined, undefined],
  )
  assert.equal(recentRows(b, 1)[0].gap, 6000)
  assert.equal(averageRow(b), undefined)
  assert.equal(averageRow({ workTime: { pace: [12000, 1000, 18000] } }), 15000)
})
