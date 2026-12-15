import { test } from 'node:test'
import assert from 'node:assert/strict'
import { supportUrl } from '../src/supportLinks.ts'

test('hide support when the creator URL is missing', () => {
  assert.equal(supportUrl(), null)
  assert.equal(supportUrl('  '), null)
})

test('accept a single direct public Buy Me a Coffee URL', () => {
  for (const url of ['https://buymeacoffee.com/dangalpi', 'https://www.buymeacoffee.com/test-creator/']) {
    assert.equal(supportUrl(' ' + url + ' '), url)
  }
})

test('reject other providers, unsafe URLs and checkout links', () => {
  for (const url of [
    'https://toon.at/donate/test',
    'https://buymeacoffee.com/test?key=test',
    'https://buymeacoffee.com/test/checkout',
    'https://buymeacoffee.com@example.org/test',
    'https://buymeacoffee.com.example.org/test',
    'http://buymeacoffee.com/test',
    'javascript:alert(1)',
  ])
    assert.equal(supportUrl(url), null)
})
