import test from 'node:test'
import assert from 'node:assert/strict'
import { browserLanguage, chooseLanguage, logLabel, tr } from '../src/i18n.ts'
import { messages } from '../src/messages.ts'
import { duration, rowsToday } from '../src/workTime.ts'

test('uses the first supported browser preference, simplified Chinese and English fallback', () => {
  assert.equal(browserLanguage(['fr-FR', 'ko-KR', 'en-US']), 'ko')
  assert.equal(browserLanguage(['zh-TW']), 'zh-Hans')
  assert.equal(browserLanguage(['es-AR']), 'es')
  assert.equal(browserLanguage(['it-IT']), 'en')
})

test('translations preserve all substitution slots and complete Korean keys', () => {
  const placeholders = (s) => (s.match(/\{\d+\}/g) || []).sort()
  for (const [key, translations] of Object.entries(messages)) {
    assert.equal(translations.length, 4)
    for (const text of translations) {
      assert.ok(text.trim(), key)
      assert.deepEqual(placeholders(text), placeholders(key), key)
    }
  }
})

test('stored log actions and timer units remain readable after changing languages', () => {
  const now = Date.now()
  const entries = [{ at: now, action: '12단 완료', archivedRows: 12, archivedPart: 'test' }]
  try {
    chooseLanguage('en')
    assert.equal(tr('{0}단 완료', 12), 'Complete row 12')
    assert.equal(logLabel(entries[0].action), 'Row 12 done')
    assert.equal(duration(65000, true), '1분 5초')
    assert.equal(logLabel('작업 종료 · 1분 5초'), 'Session ended · 1 min 5 s')
    assert.equal(rowsToday(entries, now), 1)
    chooseLanguage('ja')
    assert.equal(logLabel('13단 뜰 차례'), '次は13段目')
    assert.equal(rowsToday(entries, now), 1)
    assert.equal(entries[0].action, '12단 완료')
  } finally {
    chooseLanguage('ko')
  }
})
