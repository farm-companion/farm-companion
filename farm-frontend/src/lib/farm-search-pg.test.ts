import { test } from 'node:test'
import assert from 'node:assert/strict'
import { typoTokens, normalise } from './farm-search-pg'

test('typoTokens: short words skipped, 5+ letters get two edits', () => {
  assert.deepEqual(typoTokens('Pick of Strawberries'), [
    { word: 'pick', maxEdits: 1 },
    { word: 'strawberries', maxEdits: 2 },
  ])
})

test('normalise collapses whitespace and caps length', () => {
  assert.equal(normalise('  farm   shop '), 'farm shop')
  assert.equal(normalise('x'.repeat(300)).length, 100)
})
