import { test } from 'node:test'
import assert from 'node:assert/strict'
import { prisma } from './prisma'
import { getFarmBySlug } from './farm-data'

function stubFindFirst(fn: () => Promise<unknown>) {
  Object.defineProperty(prisma, 'farm', { value: { findFirst: fn }, configurable: true })
}

// A database outage must surface as an error (5xx, stale ISR page kept),
// never as "farm not found" (404 cached and seen by crawlers).
test('getFarmBySlug rethrows database errors instead of returning null', async () => {
  stubFindFirst(async () => {
    throw new Error('FATAL: too many connections for role "farm_app"')
  })
  await assert.rejects(getFarmBySlug('any-farm'), /too many connections/)
})

test('getFarmBySlug returns null for a farm that does not exist', async () => {
  stubFindFirst(async () => null)
  assert.equal(await getFarmBySlug('missing-farm'), null)
})
