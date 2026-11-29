import { test } from 'node:test'
import assert from 'node:assert/strict'
import { extractRuleFacts } from './extract-rules'

const SRC = { url: 'https://dales.example/', fetchedAt: '2026-11-29T10:00:00Z' }

function page(head: string, body: string): { html: string; text: string } {
  return { html: `<html><head>${head}</head><body>${body}</body></html>`, text: body.replace(/<[^>]+>/g, '') }
}

test('quotes the farm\'s own meta description, decoded, with its source page', () => {
  const p = page('<meta name="description" content="We grow organic veg &amp; sell it at the gate, as we have for 40 years.">', '')
  const f = extractRuleFacts({ ...p, ...SRC })
  assert.equal(f.summary?.value, 'We grow organic veg & sell it at the gate, as we have for 40 years.')
  assert.equal(f.summary?.url, SRC.url)
  assert.equal(f.summary?.fetchedAt, SRC.fetchedAt)
})

test('falls back to og:description and ignores summaries too short to say anything', () => {
  const og = page('<meta property="og:description" content="Family farm shop selling beef, lamb and seasonal vegetables.">', '')
  assert.match(extractRuleFacts({ ...og, ...SRC }).summary?.value ?? '', /Family farm shop/)
  const tiny = page('<meta name="description" content="Home">', '')
  assert.equal(extractRuleFacts({ ...tiny, ...SRC }).summary, undefined)
})

test('tags offers only from visible text, each with the sentence that proves it', () => {
  const p = page('<script>var cafe = "pick your own"</script>', '<p>Our tea room is open daily. Pick your own strawberries in June.</p>')
  const f = extractRuleFacts({ ...p, ...SRC })
  const tags = f.offers.map((o) => o.value).sort()
  assert.deepEqual(tags, ['cafe', 'pick-your-own'])
  const pyo = f.offers.find((o) => o.value === 'pick-your-own')
  assert.match(pyo?.evidence ?? '', /Pick your own strawberries/)
  assert.equal(pyo?.url, SRC.url)
})

test('a page that never mentions an offer yields no offer (no guessing from the name)', () => {
  const p = page('', '<p>Welcome to Butcher Lane Farm.</p>')
  // "Butcher Lane" is a place name, not a butchery counter: bare-noun matches need a service word.
  assert.deepEqual(extractRuleFacts({ ...p, ...SRC }).offers.map((o) => o.value), [])
})

test('reads phone and postcode from schema.org LocalBusiness data', () => {
  const ld = JSON.stringify({ '@context': 'https://schema.org', '@type': 'LocalBusiness', telephone: '01234 567890', address: { '@type': 'PostalAddress', postalCode: 'BN6 9XX' } })
  const p = page(`<script type="application/ld+json">${ld}</script>`, '')
  const f = extractRuleFacts({ ...p, ...SRC })
  assert.equal(f.phone?.value, '01234 567890')
  assert.equal(f.postcode?.value, 'BN6 9XX')
})

test('malformed structured data is skipped, not fatal', () => {
  const p = page('<script type="application/ld+json">{ not json</script>', '')
  assert.doesNotThrow(() => extractRuleFacts({ ...p, ...SRC }))
})

test('a page that never names the farm yields no facts (lapsed or hijacked domain)', () => {
  const p = page('<meta name="description" content="Puas69 is the number one link for online gaming players across Asia, play now.">', '<p>Play now. Cafe bonus.</p>')
  const f = extractRuleFacts({ ...p, ...SRC, name: 'Beeston Farm Shop' })
  assert.equal(f.nameMatched, false)
  assert.equal(f.summary, undefined)
  assert.deepEqual(f.offers, [])
})

test('a page that names the farm by its distinctive word passes the check', () => {
  const p = page('<title>Beeston Farm | Home</title>', '<p>Welcome to Beeston.</p>')
  assert.equal(extractRuleFacts({ ...p, ...SRC, name: 'Beeston Farm Shop' }).nameMatched, true)
})

test('a summary carrying markup is dropped, never passed on', () => {
  const p = page('<meta name="description" content="Fresh veg daily &lt;/script&gt;&lt;script&gt;alert(1)&lt;/script&gt; at our farm gate.">', '')
  assert.equal(extractRuleFacts({ ...p, ...SRC }).summary, undefined)
})

test('phone and postcode must match a strict UK shape', () => {
  const ld = JSON.stringify({ '@type': 'LocalBusiness', telephone: '<img src=x onerror=alert(1)>', address: { postalCode: 'not a postcode' } })
  const f = extractRuleFacts({ ...page(`<script type="application/ld+json">${ld}</script>`, ''), ...SRC })
  assert.equal(f.phone, undefined)
  assert.equal(f.postcode, undefined)
  const ok = JSON.stringify({ '@type': 'LocalBusiness', telephone: '+44 1234 567890', address: { postalCode: 'sw1a 1aa' } })
  const g = extractRuleFacts({ ...page(`<script type="application/ld+json">${ok}</script>`, ''), ...SRC })
  assert.equal(g.phone?.value, '+44 1234 567890')
  assert.equal(g.postcode?.value, 'SW1A 1AA')
})
