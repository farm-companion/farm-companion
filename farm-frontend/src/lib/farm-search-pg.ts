import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'

/**
 * Farm search on Postgres (replaces Meilisearch, which was never provisioned).
 * ~3.3k active rows: the weighted tsvector is computed per query, no index or
 * extension needed. Typo tolerance comes from fuzzystrmatch (already installed).
 */

export interface SearchFilters {
  county?: string
  city?: string
  category?: string
  verified?: boolean
  limit?: number
  offset?: number
}

/** Words of 4+ letters are typo-checked: 1 edit, 2 from 5 letters (a swapped pair costs 2). */
export function typoTokens(q: string): { word: string; maxEdits: number }[] {
  return q
    .toLowerCase()
    .split(/[^a-z0-9']+/)
    .filter((w) => w.length >= 4)
    .map((word) => ({ word, maxEdits: word.length >= 5 ? 2 : 1 }))
}

export function normalise(q: string): string {
  return q.replace(/\s+/g, ' ').trim().slice(0, 100)
}

const VECTOR = Prisma.sql`(
  setweight(to_tsvector('english', coalesce(f.name, '')), 'A') ||
  setweight(to_tsvector('english', coalesce(f.city, '') || ' ' || coalesce(f.county, '')), 'B') ||
  setweight(to_tsvector('english', coalesce(f.description, '')), 'C'))`

function filterSql(o: SearchFilters): Prisma.Sql {
  const parts: Prisma.Sql[] = [Prisma.sql`f.status = 'active'`]
  if (o.county) parts.push(Prisma.sql`f.county ILIKE ${o.county}`)
  if (o.city) parts.push(Prisma.sql`f.city ILIKE ${o.city}`)
  if (o.verified !== undefined) parts.push(Prisma.sql`f.verified = ${o.verified}`)
  if (o.category) {
    parts.push(Prisma.sql`EXISTS (SELECT 1 FROM farm_categories fc JOIN categories c ON c.id = fc."categoryId"
      WHERE fc."farmId" = f.id AND (c.slug = ${o.category} OR c.name ILIKE ${o.category}))`)
  }
  return Prisma.join(parts, ' AND ')
}

interface Row {
  id: string
  name: string
  slug: string
  description: string | null
  city: string | null
  county: string | null
  postcode: string | null
  googleRating: Prisma.Decimal | null
  verified: boolean
  total: number
}

async function run(q: string, o: SearchFilters): Promise<Row[]> {
  const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`
  const prefix = like.slice(1)
  const compactPrefix = `${q.replace(/\s+/g, '').replace(/[\\%_]/g, '\\$&')}%`
  const tokens = typoTokens(q)
  // Count of query words that appear, within typo distance, in name/town/county.
  const fuzzy = tokens.length
    ? Prisma.join(
        tokens.map((t) => Prisma.sql`(EXISTS (SELECT 1 FROM regexp_split_to_table(lower(f.name || ' ' || coalesce(f.city, '') || ' ' || coalesce(f.county, '')), '[^a-z0-9'']+') w
          WHERE length(w) >= 3 AND levenshtein(w, ${t.word}) <= ${t.maxEdits}))::int`),
        ' + '
      )
    : Prisma.sql`0`
  const match = Prisma.sql`(${VECTOR} @@ websearch_to_tsquery('english', ${q})
        OR f.name ILIKE ${like} OR f.city ILIKE ${prefix} OR f.county ILIKE ${prefix}
        OR replace(f.postcode, ' ', '') ILIKE ${compactPrefix}
        OR (${fuzzy}) * 2 >= ${Math.max(tokens.length, 1)})`

  return prisma.$queryRaw<Row[]>`
    SELECT f.id, f.name, f.slug, f.description, f.city, f.county, f.postcode,
           f."googleRating", f.verified, count(*) OVER ()::int AS total
    FROM farms f
    WHERE ${filterSql(o)} AND ${match}
    ORDER BY
      (CASE WHEN f.name ILIKE ${prefix} THEN 3 WHEN f.name ILIKE ${like} THEN 2 ELSE 0 END)
      + ts_rank(${VECTOR}, websearch_to_tsquery('english', ${q})) * 4
      + (CASE WHEN f.city ILIKE ${prefix} OR f.county ILIKE ${prefix} THEN 1 ELSE 0 END)
      + (${fuzzy}) * 1.5 DESC,
      f."googleRating" DESC NULLS LAST, f.name
    LIMIT ${o.limit ?? 20} OFFSET ${o.offset ?? 0}`
}

export async function searchFarms(rawQuery: string, o: SearchFilters = {}) {
  const started = Date.now()
  const q = normalise(rawQuery)
  const limit = Math.min(Math.max(o.limit ?? 20, 1), 50)
  const offset = Math.max(o.offset ?? 0, 0)
  const opts = { ...o, limit, offset }

  let rows: Row[] = []
  if (q) rows = await run(q, opts)

  return {
    hits: rows.map((r) => ({
      id: r.id,
      name: r.name,
      slug: r.slug,
      description: r.description ?? '',
      location: { city: r.city, county: r.county, postcode: r.postcode },
      googleRating: r.googleRating ? Number(r.googleRating) : null,
      verified: r.verified,
    })),
    query: q,
    processingTimeMs: Date.now() - started,
    estimatedTotalHits: rows[0]?.total ?? 0,
    limit,
    offset,
  }
}
