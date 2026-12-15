import { test } from 'node:test'
import assert from 'node:assert/strict'
import { supportLinks } from '../src/supportLinks.ts'

const toon = 'https://toon.at/donate/test_creator'
const coffee = 'https://buymeacoffee.com/testcreator'

test('show only configured creator links, keeping the public URLs intact', () => {
  assert.deepEqual(supportLinks(), [])
  assert.deepEqual(
    supportLinks(' ', coffee).map((item) => item.url),
    [coffee],
  )
  assert.deepEqual(
    supportLinks(toon).map((item) => item.url),
    [toon],
  )
  assert.deepEqual(
    supportLinks(toon, coffee).map((item) => item.url),
    [toon, coffee],
  )
})

test('lead with global support in English', () => {
  assert.deepEqual(
    supportLinks(toon, coffee, true).map((item) => item.name),
    ['Buy Me a Coffee', 'Toonation'],
  )
})

test('ignore misplaced links, foreign domains, checkout sessions and query strings', () => {
  assert.deepEqual(supportLinks(coffee, toon), [])
  assert.deepEqual(supportLinks(toon + '?key=test', coffee + '/checkout'), [])
  assert.deepEqual(
    supportLinks('https://toon.at.example.org/donate/test', 'https://buymeacoffee.com@example.org/test'),
    [],
  )
  assert.deepEqual(supportLinks('http://toon.at/donate/test', 'javascript:alert(1)'), [])
})
