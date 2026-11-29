import { Metadata } from 'next'
import { SITE_URL } from '@/lib/site'
import { notFound } from 'next/navigation'
import { MIN_FARMS_TO_INDEX } from '@/lib/seo-pages'
import Link from 'next/link'
import {
  getCachedFarmsByCounty,
  getCachedCountyStats,
  getCachedCountyHeroImageUrl,
  getCachedAllCounties,
} from '@/lib/server-cache-counties'
import { CountyFarmCard } from '@/components/counties/CountyFarmCard'
import type { FarmShop } from '@/types/farm'
import { CountyHero } from '@/components/CountyHero'
import { countyFAQs } from '@/data/county-faqs'
import { pittiCountyImageUrl } from '@/data/pitti-counties'

// Revalidate every 6 hours
export const revalidate = 21600

interface CountyPageProps {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ category?: string; page?: string }>
}

// Generate static params for all counties at build time
// Returns empty array if database is unreachable (allows dynamic rendering)
export async function generateStaticParams() {
  try {
    const counties = await getCachedAllCounties()
    return counties.map((county: { slug: string }) => ({
      slug: county.slug,
    }))
  } catch {
    // Database unreachable during build - pages will render dynamically
    return []
  }
}

// Generate metadata for SEO
export async function generateMetadata({ params }: CountyPageProps): Promise<Metadata> {
  const { slug } = await params
  const { countyName, total } = await getCachedFarmsByCounty(slug, { limit: 1 })

  if (!countyName) {
    return {
      title: 'County Not Found',
      description: 'The requested county could not be found.',
    }
  }

  const title = `Farm Shops & Local Producers in ${countyName} | Farm Companion`
  const description = `Discover ${total} farm shops, local producers, and agricultural businesses in ${countyName}, UK. Find fresh produce, organic farms, pick your own, and more.`

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: 'website',
      url: `${SITE_URL}/counties/${slug}`,
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
    },
    alternates: {
      canonical: `${SITE_URL}/counties/${slug}`,
    },
    robots: { index: total >= MIN_FARMS_TO_INDEX, follow: true },
  }
}

export default async function CountyPage({ params, searchParams }: CountyPageProps) {
  const { slug } = await params
  const { category, page = '1' } = await searchParams

  const currentPage = parseInt(page)
  const limit = 24
  const offset = (currentPage - 1) * limit

  // Fetch farms in this county
  const { farms, total, hasMore, countyName } = await getCachedFarmsByCounty(slug, {
    limit,
    offset,
    category: category || undefined,
  })

  if (!countyName) {
    notFound()
  }

  // Fetch county stats
  const stats = await getCachedCountyStats(slug)

  // Hero image: a dedicated Pitti county illustration when one exists,
  // otherwise reuse a representative image from the county's own farms so
  // every county page has a hero (no new image generation).
  const heroImageUrl = pittiCountyImageUrl(slug) ?? (await getCachedCountyHeroImageUrl(slug))

  const totalPages = Math.ceil(total / limit)
  const pageHref = (p: number) => `/counties/${slug}?page=${p}${category ? `&category=${category}` : ''}`

  return (
    <div className="min-h-screen bg-paper">
      {/* Structured Data - CollectionPage */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'CollectionPage',
            name: `Farm Shops & Local Producers in ${countyName}`,
            description: `Directory of ${total} farms and producers in ${countyName}, UK`,
            url: `${SITE_URL}/counties/${slug}`,
            about: {
              '@type': 'Place',
              name: countyName,
              '@id': `${SITE_URL}/counties/${slug}`,
            },
            numberOfItems: total,
          }),
        }}
      />

      {/* Structured Data - BreadcrumbList */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'BreadcrumbList',
            itemListElement: [
              {
                '@type': 'ListItem',
                position: 1,
                name: 'Home',
                item: SITE_URL,
              },
              {
                '@type': 'ListItem',
                position: 2,
                name: 'Counties',
                item: `${SITE_URL}/counties`,
              },
              {
                '@type': 'ListItem',
                position: 3,
                name: countyName,
                item: `${SITE_URL}/counties/${slug}`,
              },
            ],
          }),
        }}
      />

      {/* Structured Data - FAQPage */}
      {countyFAQs.length > 0 && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify({
              '@context': 'https://schema.org',
              '@type': 'FAQPage',
              mainEntity: countyFAQs.map((faq: { question: string; answer: string }) => ({
                '@type': 'Question',
                name: faq.question,
                acceptedAnswer: {
                  '@type': 'Answer',
                  text: faq.answer,
                },
              })),
            }),
          }}
        />
      )}

      {/* Breadcrumbs */}
      <nav aria-label="Breadcrumb" className="bg-paper border-b border-border">
        <ol className="max-w-7xl mx-auto px-4 md:px-6 py-3 flex items-center gap-2 text-caption text-ink-muted">
          <li><Link href="/" className="inline-flex items-center min-h-6 hover:text-ink">Home</Link></li>
          <li aria-hidden="true">/</li>
          <li><Link href="/counties" className="inline-flex items-center min-h-6 hover:text-ink">Counties</Link></li>
          <li aria-hidden="true">/</li>
          <li className="font-medium text-ink" aria-current="page">{countyName}</li>
        </ol>
      </nav>

      {/* Category strip: the /seasonal wayfinding pattern */}
      {stats && stats.topCategories.length > 0 && (
        <nav aria-label={`Farm types in ${countyName}`} className="bg-surface border-b border-border">
          <div className="max-w-7xl mx-auto px-3 md:px-6 overflow-x-auto scrollbar-hide text-[12px] md:text-[13px] font-medium uppercase tracking-[0.04em] whitespace-nowrap">
            <div className="flex items-center gap-1 w-max mx-auto py-1.5 md:py-2">
            <Link
              href={`/counties/${slug}`}
              aria-current={!category ? 'page' : undefined}
              className={`flex items-center gap-1.5 min-h-11 px-4 rounded-full shrink-0 ${!category ? 'bg-ink text-paper' : 'text-ink-muted hover:bg-surface-2'}`}
            >
              All farms <span className="opacity-70">{stats.total}</span>
            </Link>
            {stats.topCategories.map((c) => (
              <Link
                key={c.slug}
                href={`/counties/${slug}?category=${c.slug}`}
                aria-current={category === c.slug ? 'page' : undefined}
                className={`flex items-center gap-1.5 min-h-11 px-4 rounded-full shrink-0 ${category === c.slug ? 'bg-ink text-paper' : 'text-ink-muted hover:bg-surface-2'}`}
              >
                {c.name} <span className={category === c.slug ? 'opacity-70' : 'text-ink-subtle'}>{c.count}</span>
              </Link>
            ))}
            </div>
          </div>
        </nav>
      )}

      <CountyHero
        countyName={countyName}
        total={total}
        categories={stats?.topCategories ?? []}
        imageUrl={heroImageUrl}
      />

      {/* Farms band */}
      <section className="bg-paper py-8 md:py-20">
        <div className="max-w-7xl mx-auto px-4 md:px-6">
          <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4 mb-5 md:mb-10">
            <div>
              <h2 className="font-heading text-2xl md:text-[28px] md:leading-[34px] font-medium text-ink">
                {category ? `Farms in ${countyName}` : `All ${total} farms in ${countyName}`}
              </h2>
              <p className="mt-2 text-[15px] text-ink-muted">
                Showing {farms.length} of {total}
                {category && (
                  <> · <Link href={`/counties/${slug}`} className="text-accent hover:underline">Clear filter</Link></>
                )}
              </p>
            </div>
            <Link
              href={`/map?q=${encodeURIComponent(countyName)}`}
              className="inline-flex items-center justify-center gap-2 h-12 px-6 rounded-xl bg-brand text-brand-text font-semibold text-[15px] hover:bg-brand-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              Open on the map <span aria-hidden="true">&rarr;</span>
            </Link>
          </div>

          {farms.length > 0 ? (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 md:gap-6">
              {farms.map((farm: FarmShop) => (
                <CountyFarmCard key={farm.id} farm={farm} />
              ))}
            </div>
          ) : (
            <p className="py-12 text-center text-ink-muted">
              No farms found in {countyName}{category && ' with the selected category'}.{' '}
              {category && <Link href={`/counties/${slug}`} className="text-accent hover:underline">View all farms in {countyName}</Link>}
            </p>
          )}

          {totalPages > 1 && (
            <nav aria-label="Pagination" className="mt-10 flex items-center justify-center gap-2 text-[15px] font-medium">
              {currentPage > 1 && (
                <Link href={pageHref(currentPage - 1)} className="flex items-center min-h-11 px-4 text-accent font-semibold">
                  <span aria-hidden="true">&larr;</span>&nbsp;Previous
                </Link>
              )}
              <span className="flex items-center justify-center min-w-11 min-h-11 rounded-full bg-ink text-paper" aria-current="page">
                {currentPage}
              </span>
              <span className="text-ink-muted">of {totalPages}</span>
              {hasMore && (
                <Link href={pageHref(currentPage + 1)} className="flex items-center min-h-11 px-4 text-accent font-semibold">
                  Next&nbsp;<span aria-hidden="true">&rarr;</span>
                </Link>
              )}
            </nav>
          )}
        </div>
      </section>

      {/* FAQ band */}
      {countyFAQs.length > 0 && (
        <section className="bg-surface border-t border-border py-16 md:py-20">
          <div className="max-w-7xl mx-auto px-4 md:px-6">
            <h2 className="font-heading text-2xl md:text-[28px] md:leading-[34px] font-medium text-ink mb-6">
              Questions about farms in {countyName}
            </h2>
            <div className="max-w-3xl divide-y divide-border border-y border-border">
              {countyFAQs.map((faq: { question: string; answer: string }) => (
                <details key={faq.question} className="group">
                  <summary className="flex items-center justify-between gap-4 min-h-14 py-3 cursor-pointer list-none text-[17px] font-semibold text-ink">
                    {faq.question}
                    <span aria-hidden="true" className="font-normal text-ink-subtle group-open:rotate-45 transition-transform">+</span>
                  </summary>
                  <p className="pb-5 text-ink-muted leading-relaxed max-w-[65ch]">{faq.answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Closing band */}
      <section className="bg-ink py-16 md:py-20">
        <div className="max-w-3xl mx-auto px-6 flex flex-col items-center gap-8 text-center">
          <h2 className="font-heading text-[26px] md:text-[32px] leading-tight font-medium text-paper">
            Know a farm in {countyName} we&apos;ve missed?
          </h2>
          <Link
            href="/contact"
            className="inline-flex items-center gap-2 h-[52px] px-8 rounded-xl bg-surface text-ink font-semibold hover:bg-surface-2 transition-colors"
          >
            Tell us about it <span aria-hidden="true">&rarr;</span>
          </Link>
        </div>
      </section>
    </div>
  )
}
