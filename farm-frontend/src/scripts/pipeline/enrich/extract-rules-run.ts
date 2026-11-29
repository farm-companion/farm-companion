// Run the rules extractor over scrape artifacts and write _rule-facts.json for
// review, plus _rule-changeset.json (07-load input) and _website-issues.json.
// Read-only: no DB access, no network, no model.
//   pnpm tsx src/scripts/pipeline/enrich/extract-rules-run.ts [--dir=.enrichment]
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { extractRuleFacts, type RuleFacts } from './extract-rules'
import { buildRuleChange, websiteIssue } from './rule-change'
import type { EnrichTarget } from './export-targets'
import type { ChangeSet } from '../types'

interface Artifact { slug: string; website?: string; error?: string | null; status: string; html?: string | null; markdown?: string; finalUrl?: string; fetchedAt?: string }

const dirArg = process.argv.find((a) => a.startsWith('--dir='))
const dir = resolve(process.cwd(), dirArg ? dirArg.slice(6) : '.enrichment')

// Artifacts carry no farm name or row id, so take both from the targets file the scrape ran on.
const targets = new Map<string, EnrichTarget>(
  (JSON.parse(readFileSync(resolve(dir, '_targets.json'), 'utf8')) as EnrichTarget[]).map((t) => [t.slug, t]),
)
const changes: ChangeSet = []
const issues: Array<{ slug: string; website?: string; issue: string; error?: string | null }> = []
const out: Array<{ slug: string } & RuleFacts> = []
const counts = { artifacts: 0, usable: 0, summary: 0, offers: 0, phone: 0, postcode: 0, noHtml: 0, nameMismatch: 0 }
for (const file of readdirSync(dir).filter((f) => f.endsWith('.json') && !f.startsWith('_'))) {
  const art = JSON.parse(readFileSync(resolve(dir, file), 'utf8')) as Artifact
  counts.artifacts++
  const target = targets.get(art.slug)
  const early = websiteIssue(art)
  if (early) issues.push({ slug: art.slug, website: art.website, issue: early, error: art.error })
  if (!target || art.status !== 'ok' || !art.finalUrl || !art.fetchedAt) continue
  if (!art.html) { counts.noHtml++; continue } // pre-Scrapling artifact: re-scrape it
  counts.usable++
  const facts = extractRuleFacts({ name: target.name, html: art.html, text: art.markdown ?? '', url: art.finalUrl, fetchedAt: art.fetchedAt })
  if (facts.nameMatched === false) counts.nameMismatch++
  if (facts.summary) counts.summary++
  if (facts.offers.length) counts.offers++
  if (facts.phone) counts.phone++
  if (facts.postcode) counts.postcode++
  out.push({ slug: art.slug, ...facts })
  const late = websiteIssue(art, facts)
  if (late && !early) issues.push({ slug: art.slug, website: art.website, issue: late })
  const change = buildRuleChange(target, facts)
  if (change) changes.push(change)
}
writeFileSync(resolve(dir, '_rule-facts.json'), JSON.stringify(out, null, 2))
writeFileSync(resolve(dir, '_rule-changeset.json'), JSON.stringify(changes, null, 2))
writeFileSync(resolve(dir, '_website-issues.json'), JSON.stringify(issues, null, 2))
const byField: Record<string, number> = {}
for (const c of changes) for (const f of c.fields) byField[f.field] = (byField[f.field] ?? 0) + 1
console.log(JSON.stringify({ ...counts, changes: changes.length, byField, websiteIssues: issues.length }))
