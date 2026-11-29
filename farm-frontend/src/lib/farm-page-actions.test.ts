import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hoursStatus, mapAction } from './farm-page-actions'

const HOURS = [{ day: 'Mon', open: '09:00', close: '17:00' }]

// --- hours: the reader must be able to tell "closed" from "we don't know" ---
// No row in the database holds parsed opening hours, so today every farm page
// takes the unconfirmed branch. Rendering nothing leaves the reader unable to
// distinguish a shop with no hours from a page that never had them.

test('a verified farm with hours reports them', () => {
  const s = hoursStatus({ canClaim: true, hours: HOURS })
  assert.equal(s.kind, 'known')
  assert.deepEqual(s.kind === 'known' ? s.hours : null, HOURS)
})

test('an unverified farm never reports hours, even holding them', () => {
  // The claim gate governs here too: an hour range asserts the public may turn
  // up and be served. This is the existing canClaim gate on the hours block,
  // moved somewhere it can be tested.
  assert.equal(hoursStatus({ canClaim: false, hours: HOURS }).kind, 'unconfirmed')
})

test('absent, empty and malformed hours all read as unconfirmed', () => {
  for (const hours of [undefined, null, [], 'Mon 9-5', {}] as unknown[]) {
    assert.equal(hoursStatus({ canClaim: true, hours: hours as never }).kind, 'unconfirmed', String(hours))
  }
})

test('unconfirmed says so rather than rendering nothing', () => {
  const s = hoursStatus({ canClaim: true, hours: [] })
  assert.equal(s.kind, 'unconfirmed')
  assert.match(s.kind === 'unconfirmed' ? s.label : '', /not confirmed/i)
})

// --- the map link: locational, not an invitation --------------------------
// The postal address is already in plain text on the page, so withholding a
// map link protects nobody. The claim lives in the label, not the link.

test('every farm with coordinates gets a Directions route link (operator ruling, Slice 4.17)', () => {
  for (const canClaim of [true, false]) {
    const a = mapAction({ canClaim, lat: 51.7, lng: -4.3 })
    assert.ok(a)
    assert.equal(a.label, 'Directions')
    assert.match(a.href, /maps\/dir/)
  }
})

test('a farm with no coordinates offers no map link at all', () => {
  assert.equal(mapAction({ canClaim: true, lat: null, lng: null }), null)
  assert.equal(mapAction({ canClaim: false, lat: undefined, lng: undefined }), null)
})
