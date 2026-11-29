import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildRuleChange, websiteIssue } from './rule-change'
import type { EnrichTarget } from './export-targets'
import type { RuleFacts } from './extract-rules'

const SRC = { url: 'https://dales.example/', fetchedAt: '2026-11-29T10:00:00Z' }

function target(p: Partial<EnrichTarget> = {}, fs: Partial<EnrichTarget['factSheet']> = {}): EnrichTarget {
  return {
    id: 'farm-1', slug: 'dales', name: 'Dales Farm', website: SRC.url, scrape: true, hasDescription: false,
    factSheet: { name: 'Dales Farm', categories: [], phone: null, postcode: null, ...fs },
    ...p,
  } as EnrichTarget
}

const facts = (p: Partial<RuleFacts> = {}): RuleFacts => ({
  offers: [], nameMatched: true,
  summary: { value: 'We grow veg and sell it at the gate.', ...SRC },
  phone: { value: '01234 567890', ...SRC },
  postcode: { value: 'DL1 1AA', ...SRC },
  ...p,
})

test('fills only empty fields, each citing its page and fetch time', () => {
  const c = buildRuleChange(target(), facts())
  assert.ok(c)
  assert.deepEqual(c.fields.map((f) => f.field).sort(), ['description', 'phone', 'postcode'])
  assert.equal(c.targetId, 'farm-1')
  assert.equal(c.enriched, true) // routes through 07-load never-clobber + provenance merge
  assert.equal(c.provenanceNext.description?.url, SRC.url)
  assert.equal(c.provenanceNext.phone?.fetchedAt, SRC.fetchedAt)
})

test('never overwrites a description, phone or postcode we already hold', () => {
  const c = buildRuleChange(target({ hasDescription: true }, { phone: '0000', postcode: 'ZZ1 1ZZ' }), facts())
  assert.equal(c, null)
})

test('a page that failed the name check produces no change at all', () => {
  assert.equal(buildRuleChange(target(), facts({ nameMatched: false })), null)
})

test('website issues: dead DNS, bad certificate, and pages that never name the farm', () => {
  assert.equal(websiteIssue({ status: 'fetch_error', error: 'curl: (6) Could not resolve host: x.co.uk' }), 'dns')
  assert.equal(websiteIssue({ status: 'fetch_error', error: 'SSL: no alternative certificate subject name matches' }), 'tls')
  assert.equal(websiteIssue({ status: 'ok', error: null }, { offers: [], nameMatched: false }), 'name_mismatch')
  assert.equal(websiteIssue({ status: 'fetch_error', error: 'timeout' }), null) // transient: retry, do not flag
  assert.equal(websiteIssue({ status: 'ok', error: null }, facts()), null)
})

test('offers are written to facilities with their evidence and source page', () => {
  const offer = { value: 'pick-your-own', evidence: 'Pick your own strawberries in June.', ...SRC }
  const c = buildRuleChange(target({ hasDescription: true }, { phone: '0', postcode: 'X' }), facts({ offers: [offer] }))
  assert.ok(c)
  const f = c.fields.find((x) => x.field === 'facilities')
  assert.deepEqual(f?.to, [offer])
  assert.equal(c.provenanceNext.facilities?.url, SRC.url)
})
