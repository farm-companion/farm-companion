// farm-frontend/src/scripts/suspend-non-uk-farms.ts
// Suspend the active listings that are not in the United Kingdom.
//
// Found while looking for a county to backfill onto the 23 active farms that
// had none. They had none because none of them is in the UK: 9 in France, 7 in
// the Republic of Ireland, 7 on the Isle of Man. A UK county cannot be assigned
// to a farm outside the UK, so the backfill was the wrong fix.
//
// Scope, decided by Abu Aaliyah on 29 November 2026: suspend France and the
// Republic of Ireland, which are foreign states and plainly outside a directory
// that calls itself "The UK's independent guide to farm shops". KEEP the Isle
// of Man: it is a Crown Dependency rather than part of the UK, but it uses IM
// postcodes, Royal Mail serves it, and UK directories commonly include it.
// Those 7 keep no county until that is settled separately.
//
// TWO STEPS, and the second is not optional. All 16 URLs return 200 today, so
// they are indexable. Suspending a row alone would turn its indexed
// /shop/<slug> into a 404; the slug must also be in GONE_FARM_SLUGS so
// middleware answers 410 Gone. This script REFUSES to suspend a farm whose
// slug is not registered there, because getting that order wrong is an SEO
// regression that is invisible until a crawl finds it.
//
// Dry-run by default; --apply writes. Prior rows are backed up to disk first
// and --revert replays the backup.
//   pnpm tsx src/scripts/suspend-non-uk-farms.ts
//   pnpm tsx src/scripts/suspend-non-uk-farms.ts --apply
//   pnpm tsx src/scripts/suspend-non-uk-farms.ts --revert <backup.json> --apply
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { GONE_FARM_SLUGS } from '@/data/gone-farm-slugs'

/** A row's location, as far as its own evidence can place it. */
export type Place = 'United Kingdom' | 'Isle of Man' | 'Republic of Ireland' | 'France'

export interface Locatable {
  readonly postcode: string | null
  readonly lat: number
  readonly lon: number
}

/** Isle of Man postcodes. The island is not part of the UK. */
const ISLE_OF_MAN_POSTCODE = /^IM\d/i
/** Eircode: one letter, two digits, then four characters. Definitively Irish. */
const EIRCODE = /^[A-Z]\d{2}\s?[A-Z0-9]{4}$/i

/**
 * Where a row actually is. Postcode format decides it when there is one,
 * because a format is proof; coordinates decide the rest.
 *
 * Deliberately conservative: anything this cannot place as clearly foreign
 * returns 'United Kingdom' and is therefore left alone. Northern Ireland is UK
 * and must never be caught here — an earlier draft of this rule classified all
 * 99 BT-postcode rows as Irish, which is why the latitude bound below stops at
 * 54.0 and why canonical-county rows are excluded by the caller.
 *
 * Exported and tested: this function decides what gets suspended, so it is the
 * whole risk surface of the script.
 */
export function placeOf(row: Locatable): Place {
  const postcode = (row.postcode ?? '').trim()

  if (ISLE_OF_MAN_POSTCODE.test(postcode)) return 'Isle of Man'
  if (EIRCODE.test(postcode)) return 'Republic of Ireland'

  // Isle of Man bounding box.
  if (row.lat > 54.0 && row.lat < 54.45 && row.lon > -4.85 && row.lon < -4.28) {
    return 'Isle of Man'
  }
  // West of the Irish Sea and south of Northern Ireland, which begins near 54.0.
  if (row.lon < -5.4 && row.lat > 51.3 && row.lat < 54.0) return 'Republic of Ireland'
  // Across the Channel: east of 1.0 and south of Dover, which sits at 51.13.
  if (row.lon > 1.0 && row.lat < 51.05) return 'France'

  return 'United Kingdom'
}

/** The places this slice withdraws. The Isle of Man is deliberately absent. */
export const WITHDRAWN_PLACES: ReadonlySet<Place> = new Set<Place>([
  'Republic of Ireland',
  'France',
])

export function shouldWithdraw(row: Locatable): boolean {
  return WITHDRAWN_PLACES.has(placeOf(row))
}

interface Row {
  id: string
  slug: string
  name: string
  postcode: string | null
  lat: number
  lon: number
  status: string
}

async function candidates(): Promise<Row[]> {
  // Only rows with NO county. A row carrying a canonical county is in the UK by
  // construction, so it is never a candidate and never needs classifying.
  return prisma.$queryRaw<Row[]>`
    SELECT id, slug, name, postcode,
           latitude::float8 AS lat, longitude::float8 AS lon, status
    FROM farms
    WHERE status = 'active' AND county IS NULL
    ORDER BY slug`
}

async function revert(file: string, apply: boolean): Promise<void> {
  const saved = JSON.parse(readFileSync(file, 'utf8')) as Row[]
  console.log(`${saved.length} rows in ${file}.`)
  if (!apply) {
    console.log('\nDRY RUN. Re-run with --apply to restore them.')
    return
  }
  const ids = Prisma.join(saved.map((r) => Prisma.sql`${r.id}`))
  const n = await prisma.$executeRaw(Prisma.sql`
    UPDATE "farms" SET "status" = 'active' WHERE "id" IN (${ids})`)
  console.log(`Restored ${n} rows to active.`)
  console.log('Remove their slugs from src/data/gone-farm-slugs.ts too, or they still answer 410.')
}

async function main(): Promise<void> {
  const apply = process.argv.includes('--apply')
  const revertAt = process.argv.indexOf('--revert')
  if (revertAt !== -1) {
    const file = process.argv[revertAt + 1]
    if (!file) {
      console.error('--revert needs the backup file path.')
      process.exitCode = 1
    } else {
      await revert(file, apply)
    }
    await prisma.$disconnect()
    return
  }

  const rows = await candidates()
  const byPlace = new Map<Place, Row[]>()
  for (const r of rows) {
    const place = placeOf(r)
    const list = byPlace.get(place) ?? []
    list.push(r)
    byPlace.set(place, list)
  }

  console.log(`${rows.length} active farms carry no county. Where they actually are:`)
  for (const [place, list] of byPlace) console.log(`  ${place}: ${list.length}`)

  const withdraw = rows.filter(shouldWithdraw)
  const keep = rows.filter((r) => !shouldWithdraw(r))
  console.log(`\n${withdraw.length} to withdraw, ${keep.length} kept:`)
  for (const r of withdraw) console.log(`  ${placeOf(r).padEnd(20)} ${r.slug}`)
  if (keep.length > 0) {
    console.log(`kept: ${keep.map((r) => `${r.slug} (${placeOf(r)})`).join(', ')}`)
  }

  // The guard that makes the two steps one change.
  const unregistered = withdraw.filter((r) => !GONE_FARM_SLUGS.has(r.slug))
  if (unregistered.length > 0) {
    console.error(`\n${unregistered.length} slug(s) are NOT in GONE_FARM_SLUGS:`)
    for (const r of unregistered) console.error(`  ${r.slug}`)
    console.error('\nREFUSING TO APPLY. These URLs return 200 today, so suspending them')
    console.error('without a 410 entry would turn indexed pages into 404s. Add them to')
    console.error('src/data/gone-farm-slugs.ts in the same change, then re-run.')
    await prisma.$disconnect()
    process.exitCode = 1
    return
  }

  if (!apply) {
    console.log('\nDRY RUN. Re-run with --apply to back up and suspend these rows.')
    await prisma.$disconnect()
    return
  }

  // Backup first, synchronously, so a filesystem failure exits before the write.
  const dir = resolve(process.cwd(), '.cleanup-backups')
  mkdirSync(dir, { recursive: true })
  const file = resolve(dir, `non-uk-farms-${new Date().toISOString().replace(/[:.]/g, '-')}.json`)
  writeFileSync(file, JSON.stringify(withdraw, null, 2))
  console.log(`\nBacked up ${withdraw.length} rows -> ${file}`)

  // One statement: 16 ids in a single UPDATE rather than a loop in a
  // transaction, which is what timed out on the county fold (P2028).
  const ids = Prisma.join(withdraw.map((r) => Prisma.sql`${r.id}`))
  const n = await prisma.$executeRaw(Prisma.sql`
    UPDATE "farms" SET "status" = 'suspended' WHERE "id" IN (${ids})`)
  console.log(`Suspended ${n} rows.`)
  console.log(`Revert with: pnpm tsx src/scripts/suspend-non-uk-farms.ts --revert ${file} --apply`)
  await prisma.$disconnect()
}

// Ends-with, so the test can import placeOf without running this against the
// live database: the test file's path contains this script's name too.
if (/suspend-non-uk-farms\.ts$/.test(process.argv[1] ?? '')) {
  main().catch((e) => { console.error(e); process.exit(1) })
}
