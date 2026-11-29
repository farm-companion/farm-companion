import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderToStaticMarkup } from 'react-dom/server'
import { FarmOwnWords } from './FarmOwnWords'

const AT = '2026-11-29T16:26:45Z'
const URL = 'http://www.brocksbushes.co.uk/'

test('renders nothing for a farm with no sourced words or offers', () => {
  assert.equal(renderToStaticMarkup(<FarmOwnWords name="X" sourced={{ offers: [] }} />), '')
  assert.equal(renderToStaticMarkup(<FarmOwnWords name="X" />), '')
})

test('quotes the farm, cites the page and date, and labels the stock photo', () => {
  const html = renderToStaticMarkup(
    <FarmOwnWords name="Brocksbushes" sourced={{ quote: { text: 'Local produce, soft play, café.', url: URL, fetchedAt: AT }, offers: [] }} />,
  )
  assert.match(html, /In their own words/)
  assert.match(html, /Local produce, soft play, café\./)
  assert.match(html, /From brocksbushes\.co\.uk, read 29 November 2026/)
  assert.match(html, /not taken at Brocksbushes/)
  assert.match(html, /rel="nofollow noopener noreferrer"/)
})

test('lists offers with the sentence that supports each, and escapes scraped text', () => {
  const html = renderToStaticMarkup(
    <FarmOwnWords name="Brocksbushes" sourced={{ offers: [{ value: 'pick-your-own', url: URL, fetchedAt: AT, evidence: 'Pick Your Own <b>alerts</b>.' }] }} />,
  )
  assert.match(html, /What Brocksbushes says it has/)
  assert.match(html, /Pick your own/)
  assert.match(html, /&lt;b&gt;alerts&lt;\/b&gt;/) // React escapes; no raw markup from a scraped page
  assert.match(html, /From brocksbushes\.co\.uk/)  // source shown when there is no quote
  assert.doesNotMatch(html, /In their own words/)
})
