// Rules-only fact extraction (Slice 2.3). No model: every fact is either the
// farm's own words quoted verbatim or a keyword hit with the sentence that
// proves it, and each carries the page URL and fetch time so a reviewer can
// check it. Input is one scraped page: raw HTML (head metadata, JSON-LD) and
// visible text (from scrape_sidecar.py html_to_text, chrome and code removed).

export interface SourcedFact<T = string> {
  value: T
  url: string
  fetchedAt: string
  evidence?: string // the passage on the page that supports the value
}

export interface RuleFacts {
  summary?: SourcedFact
  offers: SourcedFact[]
  phone?: SourcedFact
  postcode?: SourcedFact
  // false = the page never names the farm, so nothing on it is trusted
  // (lapsed domain resold to a spammer, parked page, wrong site in our data).
  nameMatched?: boolean
}

export interface PageInput {
  name?: string
  html: string
  text: string
  url: string
  fetchedAt: string
}

const MIN_SUMMARY = 40
const MAX_SUMMARY = 400
// Scraped values are untrusted: anything that is not plain text of the expected shape is dropped.
const PHONE = /^\+?[\d\s()-]{7,20}$/
const UK_POSTCODE = /^([A-Z]{1,2}\d[A-Z\d]?) ?(\d[A-Z]{2})$/

// A bare noun ("butcher") also appears in names and addresses, so each rule
// needs wording that only a real offer would use.
const OFFER_RULES: ReadonlyArray<[string, RegExp]> = [
  ['pick-your-own', /\b(pick[- ]your[- ]own|PYO)\b/i],
  ['cafe', /\b(caf[eé]|tea ?room|coffee shop)\b/i],
  ['butchery', /\b(butchery|butcher'?s counter|in-house butcher|our butchers?)\b/i],
  ['veg-box', /\b(veg(etable)? box(es)?|box scheme)\b/i],
  ['farm-shop', /\bfarm shop\b/i],
  ['play-area', /\b(play area|playground|soft play)\b/i],
  ['eggs-at-gate', /\b(honesty box|eggs? (for sale|at the gate))\b/i],
]

const ENTITIES: Record<string, string> = { '&amp;': '&', '&quot;': '"', '&#39;': "'", '&rsquo;': '’', '&nbsp;': ' ', '&lt;': '<', '&gt;': '>' }

function decode(s: string): string {
  return s.replace(/&(amp|quot|#39|rsquo|nbsp|lt|gt);/g, (m) => ENTITIES[m] ?? m).replace(/\s+/g, ' ').trim()
}

function metaContent(html: string, attr: 'name' | 'property', key: string): string | undefined {
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    if (!new RegExp(`${attr}=["']${key}["']`, 'i').test(tag)) continue
    const m = /content=(["'])([\s\S]*?)\1/i.exec(tag)
    if (m) return decode(m[2])
  }
  return undefined
}

/** The sentence around a match, so the evidence reads as the page said it. */
function sentenceAround(text: string, index: number): string {
  const start = Math.max(text.lastIndexOf('.', index) + 1, text.lastIndexOf('\n', index) + 1, index - 160)
  const ends = [text.indexOf('.', index), text.indexOf('\n', index)].filter((i) => i >= 0)
  const end = Math.min(ends.length ? Math.min(...ends) + 1 : text.length, index + 200)
  return text.slice(start, end).replace(/\s+/g, ' ').trim()
}

function jsonLdNodes(html: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = []
  const re = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  for (let m = re.exec(html); m; m = re.exec(html)) {
    try {
      const data = JSON.parse(m[1]) as unknown
      const stack = [data]
      while (stack.length) {
        const n = stack.pop()
        if (Array.isArray(n)) stack.push(...n)
        else if (n && typeof n === 'object') {
          out.push(n as Record<string, unknown>)
          const graph = (n as Record<string, unknown>)['@graph']
          if (graph) stack.push(graph)
        }
      }
    } catch {
      // A broken JSON-LD block says nothing; skip it.
    }
  }
  return out
}

const GENERIC = new Set(['the', 'and', 'farm', 'farms', 'shop', 'shops', 'store', 'ltd', 'limited', 'cafe', 'pick', 'your', 'own', 'pyo', 'fresh', 'produce', 'country', 'village', 'organic', 'market', 'butchers', 'nursery', 'garden', 'centre', 'company', 'family'])

function squash(s: string): string {
  return s.toLowerCase().replace(/[\u2019']/g, '').replace(/[^a-z0-9]+/g, ' ')
}

/** Does the page name this farm? Distinctive words only; all-generic names need the whole name. */
export function pageNamesFarm(name: string, html: string, text: string): boolean {
  const hay = ` ${squash(`${(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html) ?? [])[1] ?? ''} ${text}`)} `
  const words = squash(name).split(' ').filter((w) => w.length >= 3 && !GENERIC.has(w))
  if (words.length === 0) return hay.includes(` ${squash(name).trim()} `)
  return words.some((w) => hay.includes(` ${w} `))
}

export function extractRuleFacts(page: PageInput): RuleFacts {
  const src = { url: page.url, fetchedAt: page.fetchedAt }
  const facts: RuleFacts = { offers: [] }
  if (page.name !== undefined) {
    facts.nameMatched = pageNamesFarm(page.name, page.html, page.text)
    if (!facts.nameMatched) return facts
  }

  const summary = metaContent(page.html, 'name', 'description') ?? metaContent(page.html, 'property', 'og:description')
  if (summary && !/[<>]/.test(summary) && summary.length >= MIN_SUMMARY && summary.length <= MAX_SUMMARY) facts.summary = { value: summary, ...src }

  for (const [tag, rule] of OFFER_RULES) {
    const m = rule.exec(page.text)
    if (m) facts.offers.push({ value: tag, ...src, evidence: sentenceAround(page.text, m.index) })
  }

  for (const node of jsonLdNodes(page.html)) {
    const tel = typeof node.telephone === 'string' ? node.telephone.trim() : ''
    if (!facts.phone && PHONE.test(tel) && (tel.match(/\d/g) ?? []).length >= 7) facts.phone = { value: tel, ...src }
    const addr = node.address as Record<string, unknown> | undefined
    const pc = addr && typeof addr.postalCode === 'string' ? UK_POSTCODE.exec(addr.postalCode.trim().toUpperCase()) : null
    if (!facts.postcode && pc) facts.postcode = { value: `${pc[1]} ${pc[2]}`, ...src }
  }
  return facts
}
