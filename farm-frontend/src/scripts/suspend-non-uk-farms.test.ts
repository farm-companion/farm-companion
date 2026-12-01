import { test } from 'node:test'
import assert from 'node:assert/strict'
import { placeOf, shouldWithdraw, type Locatable } from './suspend-non-uk-farms'

const at = (lat: number, lon: number, postcode: string | null = null): Locatable =>
  ({ lat, lon, postcode })

test('an Eircode is Irish whatever the coordinates say', () => {
  assert.equal(placeOf(at(53.4283795, -6.30318, 'K67 HN70')), 'Republic of Ireland')
})

test('an IM postcode is the Isle of Man', () => {
  assert.equal(placeOf(at(54.2258591, -4.615479, 'IM4 3NP')), 'Isle of Man')
  assert.equal(placeOf(at(54.3212134, -4.3803361, 'IM8 1JW')), 'Isle of Man')
})

test('the Isle of Man is recognised without a postcode', () => {
  // Ballaleece, Sandygate, Egg Hut: no postcode, inside the island's box.
  assert.equal(placeOf(at(54.2058355, -4.6506046)), 'Isle of Man')
  assert.equal(placeOf(at(54.3469809, -4.5049855)), 'Isle of Man')
  assert.equal(placeOf(at(54.1967714, -4.41989)), 'Isle of Man')
})

test('the Dublin and Wicklow coast is the Republic', () => {
  assert.equal(placeOf(at(53.5803125, -6.1561225)), 'Republic of Ireland') // Skerries
  assert.equal(placeOf(at(52.7108094, -6.2593442)), 'Republic of Ireland') // Green's
  assert.equal(placeOf(at(53.1642323, -6.1922521)), 'Republic of Ireland') // Waterfall
})

test('the far side of the Channel is France', () => {
  assert.equal(placeOf(at(50.9063314, 1.6867968)), 'France')  // Ferme de Saint-Pô
  assert.equal(placeOf(at(49.9008868, 1.0341018)), 'France')  // Jardin des Loups
  assert.equal(placeOf(at(50.2401995, 1.6177475)), 'France')  // Moules de Bouchot
})

// The regression that matters most. An earlier draft of this rule classified
// every BT-postcode row as Irish, which would have withdrawn 99 live Northern
// Irish farms. Northern Ireland is in the United Kingdom.
test('Northern Ireland is the United Kingdom, not the Republic', () => {
  const ni: ReadonlyArray<Locatable> = [
    at(54.7877, -6.4923, 'BT45 6LJ'),  // Mid Ulster
    at(54.4, -5.55, 'BT22 2NG'),       // Ards and North Down
    at(54.5178, -6.0458, 'BT27 5PE'),  // Lisburn and Castlereagh
    at(54.18, -6.34, 'BT34 2QE'),      // Newry, Mourne and Down
    at(54.3503, -6.6528, 'BT62 1HX'),  // Armagh City, Banbridge and Craigavon
  ]
  for (const row of ni) {
    assert.equal(placeOf(row), 'United Kingdom', JSON.stringify(row))
    assert.equal(shouldWithdraw(row), false)
  }
})

test('Great Britain is not caught by any foreign rule', () => {
  const gb: ReadonlyArray<Locatable> = [
    at(51.1279, 1.3134, 'CT16 1QW'),   // Dover: east of 1.0 but north of 51.05
    at(50.8198, -0.1372, 'BN1 1AA'),   // Brighton
    at(57.4778, -4.2247, 'IV2 3BT'),   // Inverness
    at(50.2660, -5.0527, 'TR1 1AA'),   // Truro
    at(49.9166, -6.3166, 'TR21 0JG'),  // Isles of Scilly: south of 51.05, west of 1.0
    at(58.9809, -2.9605, 'KW17 2AA'),  // Orkney
  ]
  for (const row of gb) {
    assert.equal(placeOf(row), 'United Kingdom', JSON.stringify(row))
    assert.equal(shouldWithdraw(row), false)
  }
})

test('the Isle of Man is kept, not withdrawn', () => {
  // Abu Aaliyah's decision: Crown Dependency, IM postcodes, Royal Mail serves it.
  assert.equal(shouldWithdraw(at(54.2258591, -4.615479, 'IM4 3NP')), false)
  assert.equal(shouldWithdraw(at(54.2058355, -4.6506046)), false)
})

test('only Ireland and France are withdrawn', () => {
  assert.equal(shouldWithdraw(at(53.5803125, -6.1561225)), true)
  assert.equal(shouldWithdraw(at(50.9063314, 1.6867968)), true)
})

test('an unplaceable row is left alone rather than withdrawn', () => {
  // Conservative by design: if the evidence cannot place it abroad, it stays.
  assert.equal(placeOf(at(0, 0)), 'United Kingdom')
  assert.equal(shouldWithdraw(at(0, 0)), false)
})
