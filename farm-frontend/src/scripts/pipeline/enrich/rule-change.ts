// Turn rules-extracted facts (extract-rules.ts) into a 07-load FarmChange, and
// classify websites that should be flagged rather than trusted. Pure.
//
// Fill-only: a fact is written only where the farm row has no value today, so
// nothing we already hold (curated, Google, FSA) is ever replaced by a scrape.
// Offer tags are not written here: Farm has no loadable field for them and the
// shop page does not show them yet (a design change, Paper first).
import type { EnrichTarget } from './export-targets'
import type { RuleFacts, SourcedFact } from './extract-rules'
import type { FarmChange, FarmFieldName, FieldDiff, Provenance } from '../types'

export function buildRuleChange(target: EnrichTarget, facts: RuleFacts): FarmChange | null {
  if (facts.nameMatched === false) return null
  const at = new Date().toISOString()
  const fields: FieldDiff[] = []
  const provenanceNext: Provenance = {}
  const add = (field: FarmFieldName, fact: SourcedFact | undefined, current: unknown): void => {
    if (!fact || (current !== null && current !== undefined && current !== '')) return
    fields.push({ field, from: null, to: fact.value, reason: 'enrich:rules' })
    provenanceNext[field] = { source: 'derived', at, url: fact.url, fetchedAt: fact.fetchedAt }
  }
  add('description', facts.summary, target.hasDescription ? 'held' : null)
  add('phone', facts.phone, target.factSheet.phone)
  add('postcode', facts.postcode, target.factSheet.postcode)
  if (fields.length === 0) return null
  return { action: 'update', matchKey: target.slug, slug: target.slug, targetId: target.id, enriched: true, fields, provenanceNext }
}

export type WebsiteIssue = 'dns' | 'tls' | 'name_mismatch'

/** A durable reason to stop trusting a farm's website; transient failures (timeouts) are not one. */
export function websiteIssue(art: { status: string; error?: string | null }, facts?: RuleFacts): WebsiteIssue | null {
  const err = art.error ?? ''
  if (art.status === 'fetch_error' && /Could not resolve host/i.test(err)) return 'dns'
  if (art.status === 'fetch_error' && /SSL|certificate/i.test(err)) return 'tls'
  if (facts?.nameMatched === false) return 'name_mismatch'
  return null
}
