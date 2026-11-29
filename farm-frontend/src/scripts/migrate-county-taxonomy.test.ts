import { test } from 'node:test'
import assert from 'node:assert/strict'
import { planFold, type CountyTally } from './migrate-county-taxonomy'

const tally = (county: string, rows = 1): CountyTally => ({ county, rows })

test('a district folds into its ceremonial county', () => {
  const plan = planFold([tally('Mole Valley', 2)])
  assert.deepEqual(plan.moves, [{ from: 'Mole Valley', to: 'Surrey', rows: 2 }])
  assert.equal(plan.unchanged.length, 0)
  assert.equal(plan.unknown.length, 0)
  assert.equal(plan.rowsToRewrite, 2)
})

test('a London borough folds into Greater London', () => {
  const plan = planFold([tally('Tower Hamlets', 3)])
  assert.deepEqual(plan.moves, [{ from: 'Tower Hamlets', to: 'Greater London', rows: 3 }])
})

test('an already-canonical county is left alone', () => {
  const plan = planFold([tally('Devon', 73)])
  assert.deepEqual(plan.moves, [])
  assert.deepEqual(plan.unchanged, [{ county: 'Devon', rows: 73 }])
  assert.equal(plan.rowsToRewrite, 0)
})

test('an unknown value is quarantined, never folded on a guess', () => {
  // This is the case that must block --apply: a value that arrived after the
  // alias map was built has no redirect covering its county page.
  const plan = planFold([tally('Atlantis', 4)])
  assert.deepEqual(plan.moves, [])
  assert.deepEqual(plan.unchanged, [])
  assert.deepEqual(plan.unknown, [{ county: 'Atlantis', rows: 4 }])
  assert.equal(plan.rowsToRewrite, 0)
})

test('duplicate spellings converge on one county', () => {
  const plan = planFold([tally('Bristol City', 3), tally('Bristol', 4)])
  assert.equal(plan.moves.length, 1)
  assert.deepEqual(plan.moves[0], { from: 'Bristol City', to: 'Bristol', rows: 3 })
  assert.deepEqual(plan.unchanged, [{ county: 'Bristol', rows: 4 }])
})

test('rowsToRewrite counts only rows that actually move', () => {
  const plan = planFold([
    tally('Bolton', 3),        // -> Greater Manchester
    tally('Greater Manchester', 16), // canonical
    tally('Atlantis', 9),      // unknown
  ])
  assert.equal(plan.rowsToRewrite, 3)
})

test('every fold target is canonical, so the plan can never write junk', () => {
  const plan = planFold([
    tally('Cumberland'), tally('Westmorland and Furness'), tally('Cymru'),
    tally('Perthshire'), tally('Comhairle nan Eilean Siar (Western Isles)'),
    tally('Wrexham Principal Area'), tally("King's Lynn and West Norfolk"),
  ])
  assert.equal(plan.unknown.length, 0)
  for (const m of plan.moves) {
    assert.notEqual(m.to, m.from)
    assert.equal(planFold([tally(m.to)]).moves.length, 0, `${m.to} folds again`)
  }
})

test('the plan is idempotent: folding the result moves nothing', () => {
  const first = planFold([tally('Pendle', 17), tally('Bolton', 3)])
  const second = planFold(first.moves.map((m) => tally(m.to, m.rows)))
  assert.deepEqual(second.moves, [])
  assert.equal(second.unknown.length, 0)
})

test('an empty table is handled rather than throwing', () => {
  const plan = planFold([])
  assert.deepEqual(plan.moves, [])
  assert.equal(plan.rowsToRewrite, 0)
})
