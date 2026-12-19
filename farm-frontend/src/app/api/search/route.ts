import { NextRequest, NextResponse } from 'next/server'
import { searchFarms } from '@/lib/farm-search-pg'
import { createRouteLogger } from '@/lib/logger'

/**
 * GET /api/search: Postgres farm search.
 * Params: q, county, city, category, verified, limit, offset, suggest.
 * A database failure returns 503 with empty results, never a 500.
 */
const CACHE = { 'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300' }

export async function GET(request: NextRequest) {
  const logger = createRouteLogger('api/search', request)
  const p = request.nextUrl.searchParams
  const q = p.get('q') || ''
  const suggest = p.get('suggest') === 'true'

  try {
    if (suggest) {
      const { hits } = q.trim().length < 2 ? { hits: [] } : await searchFarms(q, { limit: 5 })
      return NextResponse.json({
        suggestions: hits.map((h) => ({
          id: h.id,
          name: h.name,
          slug: h.slug,
          location: { city: h.location.city, county: h.location.county },
          highlight: h.name,
        })),
      }, { headers: CACHE })
    }

    const results = await searchFarms(q, {
      county: p.get('county') || undefined,
      city: p.get('city') || undefined,
      category: p.get('category') || undefined,
      verified: p.get('verified') === 'true' ? true : undefined,
      limit: Number(p.get('limit')) || 20,
      offset: Number(p.get('offset')) || 0,
    })
    logger.info('Search completed', { hits: results.hits.length, ms: results.processingTimeMs })
    return NextResponse.json(results, { headers: CACHE })
  } catch (error) {
    logger.error('Search failed', {}, error as Error)
    return NextResponse.json(
      suggest ? { suggestions: [] } : { hits: [], query: q, estimatedTotalHits: 0 },
      { status: 503, headers: { 'Retry-After': '30' } }
    )
  }
}
