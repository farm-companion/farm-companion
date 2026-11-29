import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { ChangeSet, FieldDiff } from '../types'
import { applyChangeSet } from './07-load'

function mockPrisma(
  existingImages: { url: string }[] = [],
  existingFarm: { provenance?: unknown; description?: string | null } | null = null,
) {
  const calls: { op: string; args: unknown }[] = []
  return {
    calls,
    farm: {
      create: async (args: unknown) => { calls.push({ op: 'create', args }); return { id: 'new-id' } },
      update: async (args: unknown) => { calls.push({ op: 'update', args }); return { id: 'upd' } },
      findUnique: async (args: unknown) => { calls.push({ op: 'find', args }); return existingFarm },
    },
    category: {
      findMany: async () => [
        { id: 'cat-farm-shops', slug: 'farm-shops' },
        { id: 'cat-organic', slug: 'organic' },
      ],
    },
    farmCategory: {
      upsert: async (args: unknown) => { calls.push({ op: 'fc-upsert', args }); return {} },
    },
    image: {
      findMany: async () => existingImages,
      create: async (args: unknown) => { calls.push({ op: 'img-create', args }); return {} },
    },
  }
}

// A valid create now requires coordinates (map-first gate in applyChangeSet).
const COORDS: FieldDiff[] = [
  { field: 'latitude', from: null, to: 51.5, reason: 'create' },
  { field: 'longitude', from: null, to: -0.12, reason: 'create' },
]

const changeSet: ChangeSet = [
  { action: 'create', matchKey: null, slug: 'a', osmId: 'node:1', fields: [{ field: 'name', from: null, to: 'A', reason: 'create' }, ...COORDS], provenanceNext: { name: { source: 'osm', at: 'x' } } },
  { action: 'update', matchKey: 'b', slug: 'b', targetId: 'row-b', fields: [{ field: 'address', from: 'old', to: 'new', reason: 'r' }], provenanceNext: {} },
  { action: 'noop', matchKey: 'c', slug: 'c', targetId: 'row-c', fields: [], provenanceNext: {} },
]

test('dry-run performs ZERO writes', async () => {
  const prisma = mockPrisma()
  const report = await applyChangeSet(changeSet, prisma as never, { apply: false })
  assert.equal(prisma.calls.length, 0)
  assert.equal(report.created, 1)
  assert.equal(report.updated, 1)
  assert.equal(report.noop, 1)
})

test('apply performs create+update but never touches noop rows', async () => {
  const prisma = mockPrisma()
  await applyChangeSet(changeSet, prisma as never, { apply: true })
  const ops = prisma.calls.map((c) => c.op).sort()
  assert.deepEqual(ops, ['create', 'update'])
})

test('update is located by primary-key id (targetId), not slug', async () => {
  const prisma = mockPrisma()
  await applyChangeSet(changeSet, prisma as never, { apply: true })
  const updateCall = prisma.calls.find((c) => c.op === 'update')
  assert.deepEqual((updateCall?.args as { where: unknown }).where, { id: 'row-b' })
})

test('create persists slug and osmId', async () => {
  const prisma = mockPrisma()
  await applyChangeSet(changeSet, prisma as never, { apply: true })
  const createCall = prisma.calls.find((c) => c.op === 'create')
  const data = (createCall?.args as { data: Record<string, unknown> }).data
  assert.equal(data.slug, 'a')
  assert.equal(data.osmId, 'node:1')
  assert.equal(data.name, 'A')
})

test('idempotent re-run: an all-noop change set writes nothing even with --apply', async () => {
  const prisma = mockPrisma()
  const allNoop: ChangeSet = changeSet.map((c) => ({ ...c, action: 'noop' as const, fields: [] }))
  await applyChangeSet(allNoop, prisma as never, { apply: true })
  assert.equal(prisma.calls.length, 0)
})

test('update missing targetId is recorded as an error, not a crash', async () => {
  const prisma = mockPrisma()
  const bad: ChangeSet = [{ action: 'update', matchKey: 'x', slug: 'x', fields: [{ field: 'name', from: 'a', to: 'b', reason: 'r' }], provenanceNext: {} }]
  const report = await applyChangeSet(bad, prisma as never, { apply: true })
  assert.equal(report.errors, 1)
  assert.equal(prisma.calls.length, 0)
})

test('create with no slug (unnamed candidate) is a skip, not an error', async () => {
  const prisma = mockPrisma()
  const cs: ChangeSet = [{ action: 'create', matchKey: null, fields: [{ field: 'website', from: null, to: 'https://x', reason: 'c' }], provenanceNext: {} }]
  const report = await applyChangeSet(cs, prisma as never, { apply: true })
  assert.equal(report.skipped, 1)
  assert.equal(report.errors, 0)
  assert.equal(report.created, 0)
  assert.equal(prisma.calls.filter((c) => c.op === 'create').length, 0)
})

test('create with no coordinates is a skip, not an error (map-first: no pin without lat/lng)', async () => {
  const prisma = mockPrisma()
  const cs: ChangeSet = [{
    action: 'create', matchKey: null, slug: 'a',
    fields: [{ field: 'name', from: null, to: 'A', reason: 'c' }, { field: 'postcode', from: null, to: 'SN10', reason: 'c' }],
    provenanceNext: {},
  }]
  const report = await applyChangeSet(cs, prisma as never, { apply: true })
  assert.equal(report.skipped, 1)
  assert.equal(report.errors, 0)
  assert.equal(report.created, 0)
  assert.equal(prisma.calls.filter((c) => c.op === 'create').length, 0)
})

test('create with latitude but no longitude is still skipped (both required)', async () => {
  const prisma = mockPrisma()
  const cs: ChangeSet = [{
    action: 'create', matchKey: null, slug: 'a',
    fields: [{ field: 'name', from: null, to: 'A', reason: 'c' }, { field: 'latitude', from: null, to: 51.5, reason: 'c' }],
    provenanceNext: {},
  }]
  const report = await applyChangeSet(cs, prisma as never, { apply: true })
  assert.equal(report.skipped, 1)
  assert.equal(report.created, 0)
})

test('apply: create links its categories (known slugs only) and counts them', async () => {
  const prisma = mockPrisma()
  const cs: ChangeSet = [{
    action: 'create', matchKey: null, slug: 'a', osmId: 'node:1',
    categories: ['farm-shops', 'organic', 'unknown-slug'],
    fields: [{ field: 'name', from: null, to: 'A', reason: 'create' }, ...COORDS],
    provenanceNext: {},
  }]
  const report = await applyChangeSet(cs, prisma as never, { apply: true })
  const links = prisma.calls.filter((c) => c.op === 'fc-upsert')
  // farm-shops + organic resolve; unknown-slug is skipped
  assert.equal(links.length, 2)
  assert.equal(report.categoriesLinked, 2)
})

test('apply: update links categories against the existing row id (targetId)', async () => {
  const prisma = mockPrisma()
  const cs: ChangeSet = [{
    action: 'update', matchKey: 'b', slug: 'b', targetId: 'row-b',
    categories: ['farm-shops'],
    fields: [{ field: 'address', from: 'old', to: 'new', reason: 'r' }],
    provenanceNext: {},
  }]
  await applyChangeSet(cs, prisma as never, { apply: true })
  const link = prisma.calls.find((c) => c.op === 'fc-upsert')
  assert.ok(link)
  // the link must target the existing row id, and the resolved category id
  assert.deepEqual((link?.args as { where: { farmId_categoryId: unknown } }).where.farmId_categoryId, { farmId: 'row-b', categoryId: 'cat-farm-shops' })
})

test('dry-run: categories are counted but NO farmCategory.upsert calls happen', async () => {
  const prisma = mockPrisma()
  const cs: ChangeSet = [{
    action: 'create', matchKey: null, slug: 'a', categories: ['farm-shops', 'organic'],
    fields: [{ field: 'name', from: null, to: 'A', reason: 'c' }, ...COORDS], provenanceNext: {},
  }]
  const report = await applyChangeSet(cs, prisma as never, { apply: false })
  assert.equal(prisma.calls.filter((c) => c.op === 'fc-upsert').length, 0)
  assert.equal(prisma.calls.filter((c) => c.op === 'create').length, 0)
  assert.equal(report.categoriesLinked, 2)
})

const ccImg = (url: string) => ({ url, source: 'geograph' as const, license: 'CC-BY-SA-2.0', attribution: 'Jane Doe', sourceUrl: 'https://geograph/1', score: 5 })

test('apply create: CC images are created as pending/cc/non-hero and counted', async () => {
  const prisma = mockPrisma()
  const cs: ChangeSet = [{
    action: 'create', matchKey: null, slug: 'a', osmId: 'node:1',
    images: [ccImg('https://img/1.jpg'), ccImg('https://img/2.jpg')],
    fields: [{ field: 'name', from: null, to: 'A', reason: 'c' }, ...COORDS], provenanceNext: {},
  }]
  const report = await applyChangeSet(cs, prisma as never, { apply: true })
  const creates = prisma.calls.filter((c) => c.op === 'img-create')
  assert.equal(creates.length, 2)
  assert.equal(report.imagesAttached, 2)
  const data = (creates[0].args as { data: Record<string, unknown> }).data
  assert.equal(data.uploadedBy, 'cc')
  assert.equal(data.status, 'pending')
  assert.equal(data.isHero, false)
  assert.equal(data.source, 'geograph')
  assert.equal(data.license, 'CC-BY-SA-2.0')
  assert.equal(data.farmId, 'new-id')
})

test('apply update: only NEW image urls are created (dedupe vs existing)', async () => {
  const prisma = mockPrisma([{ url: 'https://img/1.jpg' }]) // already present
  const cs: ChangeSet = [{
    action: 'update', matchKey: 'b', slug: 'b', targetId: 'row-b',
    images: [ccImg('https://img/1.jpg'), ccImg('https://img/2.jpg')],
    fields: [{ field: 'address', from: 'old', to: 'new', reason: 'r' }], provenanceNext: {},
  }]
  const report = await applyChangeSet(cs, prisma as never, { apply: true })
  const creates = prisma.calls.filter((c) => c.op === 'img-create')
  assert.equal(creates.length, 1) // only img/2
  assert.equal((creates[0].args as { data: { url: string; farmId: string } }).data.url, 'https://img/2.jpg')
  assert.equal((creates[0].args as { data: { farmId: string } }).data.farmId, 'row-b')
  assert.equal(report.imagesAttached, 1)
})

test('dry-run: images counted but NO img-create calls', async () => {
  const prisma = mockPrisma()
  const cs: ChangeSet = [{
    action: 'create', matchKey: null, slug: 'a', images: [ccImg('https://img/1.jpg')],
    fields: [{ field: 'name', from: null, to: 'A', reason: 'c' }, ...COORDS], provenanceNext: {},
  }]
  const report = await applyChangeSet(cs, prisma as never, { apply: false })
  assert.equal(prisma.calls.filter((c) => c.op === 'img-create').length, 0)
  assert.equal(report.imagesAttached, 1)
})

// --- enrich content (stage 08 -> 07-load): lastEnrichedAt + never-clobber ---

const enrichChange = (to: string): ChangeSet => [{
  action: 'update', matchKey: 's', slug: 's', targetId: 'row-s', enriched: true,
  fields: [{ field: 'description', from: null, to, reason: 'enrich:validated' }],
  provenanceNext: { description: { source: 'derived', at: 'x' } },
}]

test('enriched update stamps lastEnrichedAt and writes the description when not curated', async () => {
  const prisma = mockPrisma([], { provenance: null, description: null })
  const report = await applyChangeSet(enrichChange('A grounded line about the shop.'), prisma as never, { apply: true })
  assert.equal(report.updated, 1)
  assert.equal(report.skipped, 0)
  const data = (prisma.calls.find((c) => c.op === 'update')?.args as { data: Record<string, unknown> }).data
  assert.ok(data.lastEnrichedAt instanceof Date)
  assert.equal(data.description, 'A grounded line about the shop.')
})

test('enriched update is skipped (never-clobber) when an existing curated description is present', async () => {
  const prisma = mockPrisma([], { provenance: { description: { source: 'owner', at: 'x' } }, description: 'Owner wrote this.' })
  const report = await applyChangeSet(enrichChange('machine prose'), prisma as never, { apply: true })
  assert.equal(report.skipped, 1)
  assert.equal(report.updated, 0)
  assert.equal(prisma.calls.filter((c) => c.op === 'update').length, 0)
})

test('enriched update proceeds when curated provenance is stale but the description is empty', async () => {
  const prisma = mockPrisma([], { provenance: { description: { source: 'owner', at: 'x' } }, description: '' })
  const report = await applyChangeSet(enrichChange('machine prose here'), prisma as never, { apply: true })
  assert.equal(report.updated, 1)
  assert.equal(report.skipped, 0)
})

test('dry-run enriched update still reports the never-clobber skip and writes nothing', async () => {
  const prisma = mockPrisma([], { provenance: { description: { source: 'admin', at: 'x' } }, description: 'Admin text.' })
  const report = await applyChangeSet(enrichChange('machine prose'), prisma as never, { apply: false })
  assert.equal(report.skipped, 1)
  assert.equal(prisma.calls.filter((c) => c.op === 'update').length, 0)
})

test('enriched update merges into existing provenance instead of wiping other fields', async () => {
  const prisma = mockPrisma([], { provenance: { phone: { source: 'google', at: 'p' }, description: { source: 'fsa', at: 'old' } }, description: null })
  await applyChangeSet(enrichChange('A grounded line about the shop.'), prisma as never, { apply: true })
  const data = (prisma.calls.find((c) => c.op === 'update')?.args as { data: { provenance: Record<string, { source: string; at: string }> } }).data
  assert.equal(data.provenance.phone?.source, 'google') // untouched field keeps its source
  assert.equal(data.provenance.description?.at, 'x')    // the enriched field is replaced
})

test('enriched update drops any field the row already holds and keeps that field\'s provenance', async () => {
  const prisma = mockPrisma([], { provenance: { phone: { source: 'google', at: 'p' } }, description: null, phone: '01111 111111' } as never)
  const change: ChangeSet = [{
    action: 'update', matchKey: 's', slug: 's', targetId: 'row-s', enriched: true,
    fields: [
      { field: 'description', from: null, to: 'Quoted summary.', reason: 'enrich:rules' },
      { field: 'phone', from: null, to: '02222 222222', reason: 'enrich:rules' },
    ],
    provenanceNext: { description: { source: 'derived', at: 'x' }, phone: { source: 'derived', at: 'x' } },
  }]
  await applyChangeSet(change, prisma as never, { apply: true })
  const data = (prisma.calls.find((c) => c.op === 'update')?.args as { data: Record<string, any> }).data
  assert.equal(data.description, 'Quoted summary.')
  assert.equal('phone' in data, false)               // held value is never overwritten
  assert.equal(data.provenance.phone.source, 'google') // and its provenance is untouched
})

test('enriched update with nothing left to fill is skipped', async () => {
  const prisma = mockPrisma([], { provenance: null, description: 'Already here.' })
  const change = enrichChange('New text')
  const report = await applyChangeSet(change, prisma as never, { apply: true })
  assert.equal(report.skipped, 1)
  assert.equal(prisma.calls.filter((c) => c.op === 'update').length, 0)
})
