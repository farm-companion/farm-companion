import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { offerLabel, parseSourced, stockArtFor } from './farm-sourced'

const AT = '2026-11-29T16:26:45Z'
const URL = 'http://www.brocksbushes.co.uk/'

describe('parseSourced', () => {
  it('quotes the description only when its provenance names the page it came from', () => {
    const s = parseSourced({ description: 'Local produce and a cafe.', provenance: { description: { source: 'derived', at: AT, url: URL, fetchedAt: AT } }, facilities: null })
    assert.deepEqual(s.quote, { text: 'Local produce and a cafe.', url: URL, fetchedAt: AT })
  })

  it('never presents an unsourced description as the farm\'s own words', () => {
    const s = parseSourced({ description: 'Nestled in rolling countryside.', provenance: { description: { source: 'derived', at: AT } }, facilities: null })
    assert.equal(s.quote, undefined)
  })

  it('keeps well-formed offers with evidence and drops malformed or unsafe ones', () => {
    const s = parseSourced({
      description: null, provenance: null,
      facilities: [
        { value: 'pick-your-own', url: URL, fetchedAt: AT, evidence: 'Pick Your Own booking alerts.' },
        { value: 'unknown-tag', url: URL, fetchedAt: AT, evidence: 'x' },
        { value: 'cafe', url: 'javascript:alert(1)', fetchedAt: AT, evidence: 'Tea room.' },
        { value: 'butchery', url: URL, fetchedAt: AT },
        'not an object',
      ],
    })
    assert.deepEqual(s.offers.map((o) => o.value), ['pick-your-own'])
  })

  it('returns nothing for rows that were never enriched', () => {
    assert.deepEqual(parseSourced({ description: null, provenance: null, facilities: null }), { offers: [] })
  })
})

describe('stockArtFor', () => {
  it('picks art from the most specific offer', () => {
    assert.ok(stockArtFor(['farm-shop', 'pick-your-own']).cutout.includes('73602531'))
    assert.ok(stockArtFor(['veg-box']).cutout.includes('21785470'))
    assert.ok(stockArtFor([]).cutout.includes('75842489'))
    assert.ok(stockArtFor(['cafe']).cutout.includes('12863791'))
    assert.ok(stockArtFor(['eggs-at-gate']).cutout.includes('84807055'))
  })

  it('frames a cut-out that has its own background, and blends one shot on white', () => {
    assert.equal(stockArtFor(['cafe']).cutoutMode, 'framed')
    assert.equal(stockArtFor(['veg-box']).cutoutMode, 'white')
    assert.equal(stockArtFor(['pick-your-own']).cutoutMode, 'transparent')
  })
})

describe('offerLabel', () => {
  it('names each tag in plain words', () => {
    assert.equal(offerLabel('pick-your-own'), 'Pick your own')
    assert.equal(offerLabel('eggs-at-gate'), 'Eggs at the gate')
  })
})
