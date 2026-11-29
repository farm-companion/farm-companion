// What a farm says about itself, read from its own website by the rules-only
// pipeline (Slices 2.3 to 2.5). The DB JSON is scraped content, so it is
// parsed defensively: anything not of the expected shape is dropped.
//
// A description is presented as the farm's own words ONLY when its provenance
// cites the page it came from; generated or template prose never qualifies.

export interface SourcedQuote { text: string; url: string; fetchedAt: string }
export interface SourcedOffer { value: OfferTag; url: string; fetchedAt: string; evidence: string }
export interface FarmSourced { quote?: SourcedQuote; offers: SourcedOffer[] }

const LABELS = {
  'pick-your-own': 'Pick your own',
  'farm-shop': 'Farm shop',
  'butchery': 'Butchery',
  'cafe': 'Café',
  'veg-box': 'Veg boxes',
  'play-area': 'Play area',
  'eggs-at-gate': 'Eggs at the gate',
} as const
export type OfferTag = keyof typeof LABELS

export function offerLabel(tag: OfferTag): string {
  return LABELS[tag]
}

function isTag(v: unknown): v is OfferTag {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(LABELS, v)
}

function httpUrl(v: unknown): v is string {
  return typeof v === 'string' && /^https?:\/\/[^\s]+$/i.test(v)
}

function text(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0
}

export function parseSourced(row: { description: string | null; provenance: unknown; facilities: unknown }): FarmSourced {
  const out: FarmSourced = { offers: [] }
  const prov = (row.provenance as { description?: { url?: unknown; fetchedAt?: unknown } } | null)?.description
  if (text(row.description) && prov && httpUrl(prov.url) && text(prov.fetchedAt)) {
    out.quote = { text: row.description.trim(), url: prov.url, fetchedAt: prov.fetchedAt }
  }
  if (Array.isArray(row.facilities)) {
    for (const f of row.facilities as Array<Record<string, unknown> | null>) {
      if (!f || typeof f !== 'object') continue
      if (isTag(f.value) && httpUrl(f.url) && text(f.fetchedAt) && text(f.evidence)) {
        out.offers.push({ value: f.value, url: f.url, fetchedAt: f.fetchedAt, evidence: f.evidence.trim() })
      }
    }
  }
  return out
}

// Licensed stock art (public/images/stock, Vecteezy commercial, no attribution
// required). Chosen by offer, never presented as this farm's own produce.
export type CutoutMode = 'transparent' | 'white' | 'framed'
export interface StockArt { texture: string; cutout: string; cutoutMode: CutoutMode }
// Most specific offer first. 'white' cut-outs blend away their white ground;
// 'framed' ones carry their own background, so they sit in a rounded frame.
const ART: Array<[OfferTag | null, string, string, CutoutMode]> = [
  ['pick-your-own', 'vecteezy_86980068', 'vecteezy_73602531', 'transparent'],
  ['cafe', 'vecteezy_8121092', 'vecteezy_12863791', 'framed'],
  ['veg-box', 'vecteezy_17021100', 'vecteezy_21785470', 'white'],
  ['eggs-at-gate', 'vecteezy_82937646', 'vecteezy_84807055', 'white'],
  ['farm-shop', 'vecteezy_82937646', 'vecteezy_49801843', 'white'],
  [null, 'vecteezy_55069443', 'vecteezy_75842489', 'transparent'],
]

export function stockArtFor(tags: OfferTag[]): StockArt {
  const [, texture, cutout, cutoutMode] = ART.find(([tag]) => tag === null || tags.includes(tag))!
  return { texture: `/images/stock/${texture}.webp`, cutout: `/images/stock/${cutout}.webp`, cutoutMode }
}
