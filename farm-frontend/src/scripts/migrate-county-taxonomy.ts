// farm-frontend/src/scripts/migrate-county-taxonomy.ts
// Fold farms.county from 280 free-text values down to the 108 canonical
// counties in src/data/uk-counties.ts, using the map in county-aliases.ts.
//
// ORDERING MATTERS. The redirects in next.config.ts must already be deployed
// when this runs. 13 of the 358 redirect rules point at a county slug that no
// row carries until this script writes it (cumbria, cheshire, bedfordshire,
// northamptonshire, city-of-edinburgh, isle-of-anglesey, na-h-eileanan-siar),
// so between that deploy and this run those 13 URLs answer 308 into a 404.
// Run this immediately after the deploy, not the next day.
//
// All rows are folded, not just active ones: an inactive row left holding
// "Mole Valley" would reintroduce a 281st value the moment it is reactivated.
//
// Dry-run by default; --apply writes inside one transaction. Each row's prior
// value goes to countyOriginal first, so --revert undoes the whole fold.
//   pnpm tsx src/scripts/migrate-county-taxonomy.ts
//   pnpm tsx src/scripts/migrate-county-taxonomy.ts --apply
//   pnpm tsx src/scripts/migrate-county-taxonomy.ts --revert --apply
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { isCanonicalCounty } from '@/data/uk-counties'
import { canonicalCounty } from '@/data/county-aliases'

export interface CountyTally {
  readonly county: string
  readonly rows: number
}

export interface FoldPlan {
  /** from -> to, only where the value actually changes. */
  readonly moves: ReadonlyArray<{ from: string; to: string; rows: number }>
  /** Values already canonical; left alone. */
  readonly unchanged: ReadonlyArray<CountyTally>
  /**
   * Values that are neither canonical nor in the alias map. A row like this
   * arrived after the map was built, so no redirect covers its county page.
   * Its presence blocks --apply rather than being folded on a guess.
   */
  readonly unknown: ReadonlyArray<CountyTally>
  readonly rowsToRewrite: number
}

/**
 * Work out the fold from a county tally. Pure, and exported for the test: this
 * is the entire decision surface of the script, so it is testable without a
 * database.
 */
export function planFold(tallies: ReadonlyArray<CountyTally>): FoldPlan {
  const moves: { from: string; to: string; rows: number }[] = []
  const unchanged: CountyTally[] = []
  const unknown: CountyTally[] = []

  for (const tally of tallies) {
    const to = canonicalCounty(tally.county)
    if (to !== tally.county) {
      // The alias map resolved it. Its target is canonical by the invariant
      // test in uk-counties.test.ts, so this is safe to write.
      moves.push({ from: tally.county, to, rows: tally.rows })
    } else if (isCanonicalCounty(tally.county)) {
      unchanged.push(tally)
    } else {
      unknown.push(tally)
    }
  }

  return {
    moves,
    unchanged,
    unknown,
    rowsToRewrite: moves.reduce((sum, m) => sum + m.rows, 0),
  }
}

async function countyTallies(): Promise<CountyTally[]> {
  const grouped = await prisma.farm.groupBy({
    by: ['county'],
    where: { county: { not: null } },
    _count: { id: true },
  })
  return grouped
    .filter((g): g is typeof g & { county: string } => g.county !== null)
    .map((g) => ({ county: g.county, rows: g._count.id }))
}

/**
 * Whether the undo column exists yet. Checked before both --apply and
 * --revert: without it the fold is irreversible, and a --revert without it
 * otherwise dies in a Prisma stack trace, which is the last thing anyone
 * reaching for --revert needs to read.
 */
async function hasUndoColumn(): Promise<boolean> {
  const rows = await prisma.$queryRaw<{ n: bigint }[]>`
    SELECT COUNT(*)::bigint AS n FROM information_schema.columns
    WHERE table_name = 'farms' AND column_name = 'countyOriginal'`
  return Number(rows[0]?.n ?? 0) > 0
}

const MIGRATION_MISSING =
  'farms.countyOriginal does not exist. Apply the migration in\n' +
  'prisma/migrations/20261129000000_add_county_original first.'

async function revert(apply: boolean): Promise<void> {
  if (!(await hasUndoColumn())) {
    console.error(MIGRATION_MISSING)
    console.error('Without that column nothing was ever folded, so there is nothing to revert.')
    process.exitCode = 1
    return
  }
  // Raw, not prisma.farm.count: countyOriginal is intentionally absent from
  // schema.prisma (see the comment there), so the typed client cannot see it.
  const rows = await prisma.$queryRaw<{ n: bigint }[]>`
    SELECT COUNT(*)::bigint AS n FROM "farms" WHERE "countyOriginal" IS NOT NULL`
  const folded = Number(rows[0]?.n ?? 0)
  console.log(`${folded} rows carry a countyOriginal and would be restored.`)
  if (folded === 0) {
    console.log('Nothing to revert.')
    return
  }
  if (!apply) {
    console.log('\nDRY RUN. Re-run with --revert --apply to restore them.')
    return
  }
  // Raw, because Prisma cannot set one column from another.
  const count = await prisma.$executeRaw`
    UPDATE "farms" SET "county" = "countyOriginal", "countyOriginal" = NULL
    WHERE "countyOriginal" IS NOT NULL`
  console.log(`Restored ${count} rows to their pre-fold county.`)
}

async function main(): Promise<void> {
  const apply = process.argv.includes('--apply')

  if (process.argv.includes('--revert')) {
    await revert(apply)
    await prisma.$disconnect()
    return
  }

  const tallies = await countyTallies()
  const plan = planFold(tallies)

  console.log(`${tallies.length} distinct county values across ${tallies.reduce((s, t) => s + t.rows, 0)} rows.`)
  console.log(`${plan.unchanged.length} already canonical, ${plan.moves.length} to fold.`)
  console.log(`${plan.rowsToRewrite} rows will have their county rewritten.`)

  const after = new Set([...plan.unchanged.map((u) => u.county), ...plan.moves.map((m) => m.to)])
  console.log(`${after.size} canonical counties will be in use afterwards.`)

  if (plan.unknown.length > 0) {
    console.log(`\n${plan.unknown.length} value(s) are neither canonical nor mapped:`)
    for (const u of plan.unknown) console.log(`  ${u.county} (${u.rows} rows)`)
    console.log('\nREFUSING TO APPLY. These arrived after the alias map was built, so')
    console.log('no redirect covers their county pages and folding them would be a')
    console.log('guess. Add each to COUNTY_ALIASES or UK_COUNTIES, then re-run.')
    await prisma.$disconnect()
    process.exitCode = 1
    return
  }

  console.log('\nLargest folds:')
  for (const m of [...plan.moves].sort((a, b) => b.rows - a.rows).slice(0, 10)) {
    console.log(`  ${m.rows.toString().padStart(4)}  ${m.from} -> ${m.to}`)
  }

  if (!apply) {
    console.log('\nDRY RUN. Re-run with --apply to write.')
    console.log('Deploy the redirects in next.config.ts FIRST: 13 of them point at a')
    console.log('county slug that no row carries until this script runs.')
    await prisma.$disconnect()
    return
  }

  if (!(await hasUndoColumn())) {
    console.error(`\n${MIGRATION_MISSING}`)
    console.error('Applying the fold without it would be irreversible.')
    await prisma.$disconnect()
    process.exitCode = 1
    return
  }

  // ONE statement, not 179. The first version of this ran an UPDATE per fold
  // inside prisma.$transaction, and against the production database that took
  // longer than Prisma's 5s interactive-transaction limit: it died with P2028
  // ("Transaction not found ... refers to an old closed transaction") and
  // rolled back, correctly but uselessly. Raising the timeout would have been
  // the smaller change and the worse one; a single statement cannot time out
  // partway and is atomic in Postgres without an interactive transaction at all.
  //
  // COALESCE keeps the ORIGINAL value when a row already carries one, so
  // re-running can never overwrite the true prior value.
  const pairs = Prisma.join(
    plan.moves.map((m) => Prisma.sql`(${m.from}, ${m.to})`),
  )
  const written = await prisma.$executeRaw(Prisma.sql`
    UPDATE "farms" AS f
    SET "countyOriginal" = COALESCE(f."countyOriginal", f."county"),
        "county" = m.to_county
    FROM (VALUES ${pairs}) AS m(from_county, to_county)
    WHERE f."county" = m.from_county::text`)

  console.log(`\nRewrote ${written} rows.`)
  console.log('Revert the whole fold with:')
  console.log('  pnpm tsx src/scripts/migrate-county-taxonomy.ts --revert --apply')
  await prisma.$disconnect()
}

// Ends-with, so importing this from the test does not run it against the live
// database: the test file's path contains this script's name too.
if (/migrate-county-taxonomy\.ts$/.test(process.argv[1] ?? '')) {
  main().catch((e) => { console.error(e); process.exit(1) })
}
