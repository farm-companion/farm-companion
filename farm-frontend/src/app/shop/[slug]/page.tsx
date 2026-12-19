import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import type { FarmShop } from '@/types/farm'
import { processFarmDescription } from '@/lib/seo-utils'
import { hasPlate } from '@/lib/map-plate'
import FarmAnalytics from '@/components/FarmAnalytics'
import { FarmPageClient } from '@/components/FarmPageClient'
import { FarmOwnWords } from '@/components/farm/FarmOwnWords'
import { getFarmBySlug } from '@/lib/farm-data'
import { getCachedFarmsByCounty } from '@/lib/server-cache-counties'
import { slugifyCounty } from '@/lib/county-slug'
import { canClaimVisitable, isIndexable, unverifiedDescription, type ClaimInput } from '@/lib/farm-claims'

// Revalidate every 6 hours for fresh farm data
export const revalidate = 21600

// Empty list: no farm pages at build time, each one rendered on first request
// and then served from the ISR cache instead of hitting Postgres per view.
export function generateStaticParams() {
  return []
}

// Task 7 (region-first-verified-listings): gate input shared by
// generateMetadata and the page body so both agree on whether this page may
// claim visitability, and on whether it is a usable directory entry.
function buildClaimInput(farm: FarmShop): ClaimInput {
  return {
    venueType: farm.venueType ?? null,
    venueVerifiedAt: farm.venueVerifiedAt ?? null,
    postcode: farm.location?.postcode ?? null,
    address: farm.location?.address ?? null,
    county: farm.location?.county ?? null,
  }
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const shop = await getFarmBySlug(slug)
  if (!shop) return { title: 'Farm shop not found' }
  const base = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3001'
  const url = `/shop/${encodeURIComponent(shop.slug)}`
  const claimInput = buildClaimInput(shop)
  const canClaim = canClaimVisitable(claimInput)
  // Process farm description to extract keywords and clean for SEO
  const { cleanDescription, seoDescription } = processFarmDescription(shop.description || '')
  // Unverified snippet: lead with the facts the page has, not the caveat. The
  // "not confirmed open to visitors" sentence still appears on the page itself,
  // and nothing here claims the business can be visited.
  const place = [shop.location.address, shop.location.county, shop.location.postcode]
    .map((s) => (s ?? '').trim())
    .filter((s) => s && s !== 'UK')
    .join(', ')
  const hasContact = Boolean(shop.contact?.phone || shop.contact?.website)
  const description = !canClaim
    ? place
      ? `${shop.name}, ${place}. Address, map location${hasContact ? ' and contact details' : ''}.`
      : unverifiedDescription(shop.location.county ?? '')
    : cleanDescription
      ? `${seoDescription.substring(0, 160)}...`
      : `${shop.location.address}, ${shop.location.county} ${shop.location.postcode}`
  const imageAlt = canClaim
    ? `${shop.name} - Farm shop in ${shop.location.county}`
    : `${shop.name} in ${shop.location.county}`
  // canClaim=1 is the only thing that unlocks the "Farm Shop" label on the
  // shared /og card (see og/route.tsx); absent, the card names the farm and
  // county only.
  // Only ask for a plate when one has been generated. Sending it for every
  // farm meant roughly 3,500 of 3,508 card renders fetched a file that does
  // not exist and waited for the 404 before drawing the sunrise fallback.
  const plateParam = hasPlate(shop.slug) ? `&plate=${encodeURIComponent(shop.slug)}` : ''
  const ogImageUrl = `${base}/og?farmName=${encodeURIComponent(shop.name)}&county=${encodeURIComponent(shop.location.county ?? '')}&type=farm${plateParam}${canClaim ? '&canClaim=1' : ''}`

  return {
    // Just the name. The root layout's title.template appends
    // ' · Farm Companion', so writing it here rendered
    // "Morfa Farm Shop · Farm Companion · Farm Companion" on all 3,504 farm
    // pages, which carry 374 of the site's 431 clicks.
    title: shop.name,
    description: description,
    alternates: { canonical: url },
    robots: isIndexable(claimInput)
      ? { index: true, follow: true }
      : { index: false, follow: true },
    openGraph: {
      type: 'website',
      url: `${base}${url}`,
      title: shop.name,
      description: description,
      images: [
        {
          url: ogImageUrl,
          width: 1200,
          height: 630,
          alt: imageAlt,
          type: 'image/png',
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: shop.name,
      description: description,
      images: [ogImageUrl],
    },
  }
}

export default async function ShopPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const shop = await getFarmBySlug(slug)
  if (!shop) notFound()

  const { location, contact, offerings } = shop
  const claimInput = buildClaimInput(shop)
  const canClaim = canClaimVisitable(claimInput)
  const { cleanDescription: rawDescription, keywords } = processFarmDescription(shop.description || '')
  // Gate: an unverified page renders only the producer sentence, never the
  // raw description or any "farm shop" claim derived from it (JSON-LD
  // description and the on-page About section below both read this).
  const cleanDescription = canClaim ? rawDescription : unverifiedDescription(location.county ?? '')
  const county = location.county ? await getCachedFarmsByCounty(slugifyCounty(location.county), { limit: 6 }) : null
  const countyFarms: FarmShop[] = county?.farms ?? []
  const nearby = countyFarms.filter((f) => f.slug !== shop.slug).slice(0, 5)
  const base = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3001'
  const ghOwner = process.env.NEXT_PUBLIC_GH_OWNER || 'farm-companion'
  const ghRepo  = process.env.NEXT_PUBLIC_GH_REPO  || 'farm-frontend'
  const pageUrl = `${base}/shop/${encodeURIComponent(shop.slug)}`
  // Include page URL in the title so it's captured even when using forms
  const issueTitle = `Data fix: ${shop.name} (${shop.slug}) — ${pageUrl}`
  const issueUrl =
    `https://github.com/${ghOwner}/${ghRepo}/issues/new?` +
    `title=${encodeURIComponent(issueTitle)}` +
    `&labels=${encodeURIComponent('data,report')}` +
    `&template=data_fix.yml`

  // Enhanced JSON-LD (GroceryStore + BreadcrumbList)
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      // A machine claim mirrors the prose claim: GroceryStore asserts public
      // retail access, so it is only used once that access is verified.
      '@type': canClaim ? 'GroceryStore' : 'Organization',
      '@id': `${base}/shop/${encodeURIComponent(shop.slug)}#store`,
      name: shop.name,
      url: `${base}/shop/${encodeURIComponent(shop.slug)}`,
      description: cleanDescription || `${shop.name} - Farm shop in ${shop.location.county}`,
      image: (() => {
        // Prefer the selected hero (real photo or Apothecary illustration)
        // first so search engines associate the canonical visual with the
        // page; fall back to gallery URLs when no hero exists yet (Slice 1.1.3b).
        const heroUrl = shop.heroImage?.url
        const galleryUrls = Array.isArray(shop.images)
          ? shop.images
              .map(img => typeof img === 'string' ? img : img.url)
              .filter((u): u is string => !!u && u !== heroUrl)
          : []
        const combined = heroUrl ? [heroUrl, ...galleryUrls] : galleryUrls
        return combined.length > 0 ? combined.slice(0, 3) : undefined
      })(),
      address: {
        '@type': 'PostalAddress',
        streetAddress: shop.location?.address || '',
        addressLocality: shop.location?.county || '',
        addressRegion: shop.location?.county || '',
        postalCode: shop.location?.postcode || '',
        addressCountry: 'GB'
      },
      geo: shop.location.lat && shop.location.lng ? {
        '@type': 'GeoCoordinates',
        latitude: shop.location.lat,
        longitude: shop.location.lng
      } : undefined,
      telephone: contact?.phone || undefined,
      email: contact?.email || undefined,
      sameAs: contact?.website ? [contact.website] : undefined,
      // Opening hours, if provided. Gated on canClaim: shop.hours is a dead
      // field today (getFarmBySlug never populates it), but this stays
      // gated so the moment that mapping is wired up, unverified pages do
      // not start rendering real hour ranges (Task 7 fix round 2). Follow-up:
      // this reads the legacy `hours` field, not the newly-wired
      // `openingHours`; switching which field it reads is a separate,
      // out-of-scope change.
      openingHoursSpecification:
        canClaim && Array.isArray(shop.hours) && shop.hours.length
          ? shop.hours
              .filter(h => h.open && h.close && h.day)
              .map(h => ({
                '@type': 'OpeningHoursSpecification',
                dayOfWeek: dayToSchema(h.day),
                opens: h.open,
                closes: h.close
              }))
          : undefined,
      // What they offer (keywords help discovery). Gated: PYO/Butcher/etc
      // are themselves assertions of public retail access.
      keywords: canClaim && Array.isArray(offerings) && offerings.length ? offerings.join(', ') : undefined,
      // Additional keywords from description. processFarmDescription always
      // appends 13 hardcoded "farm shop near me" style phrases whenever the
      // raw description is non-empty, so this is gated here rather than in
      // the shared helper: an unverified page must not repeat that claim.
      ...(canClaim && keywords.length > 0 && { additionalKeywords: keywords.join(', ') }),
      // Business type and verification. Gated on the claim gate, not the
      // legacy `verified` flag: `verified` is reserved for owner
      // confirmation of listing accuracy and is deliberately not read by
      // the claim gate (see venueVerifiedAt's schema comment).
      ...(canClaim && {
        hasCredential: {
          '@type': 'EducationalOccupationalCredential',
          credentialCategory: 'Verification',
          name: 'Verified Farm Shop'
        }
      }),
      // Commerce fields: only assert cuisine, price, payment and currency
      // once the page can claim visitability. Absent, not empty, when it
      // cannot.
      ...(canClaim && {
        servesCuisine: 'British',
        priceRange: '££',
        paymentAccepted: 'Cash, Credit Card, Debit Card',
        currenciesAccepted: 'GBP'
      })
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      '@id': `${base}/shop/${encodeURIComponent(shop.slug)}#breadcrumb`,
      itemListElement: [
        {
          '@type': 'ListItem',
          position: 1,
          name: 'Home',
          item: base
        },
        {
          '@type': 'ListItem',
          position: 2,
          name: 'Farm Shops',
          item: `${base}/shop`
        },
        {
          '@type': 'ListItem',
          position: 3,
          name: shop.name,
          item: `${base}/shop/${encodeURIComponent(shop.slug)}`
        }
      ]
    }
  ]

  return (
    <main className="min-h-screen bg-paper">
      {/* SEO: LocalBusiness JSON-LD + Breadcrumbs */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
      <FarmAnalytics slug={shop.slug} name={shop.name} />

      <FarmPageClient
        shop={shop}
        cleanDescription={cleanDescription}
        issueUrl={issueUrl}
        canClaim={canClaim}
        nearby={nearby}
        countyTotal={county?.total ?? 0}
        ownWords={<FarmOwnWords name={shop.name} sourced={shop.sourced} />}
      />
    </main>
  )
}

function dayToSchema(day: string) {
  // Map our "Mon" → "Monday" etc., fallback to undefined
  switch (day) {
    case 'Mon': return 'https://schema.org/Monday'
    case 'Tue': return 'https://schema.org/Tuesday'
    case 'Wed': return 'https://schema.org/Wednesday'
    case 'Thu': return 'https://schema.org/Thursday'
    case 'Fri': return 'https://schema.org/Friday'
    case 'Sat': return 'https://schema.org/Saturday'
    case 'Sun': return 'https://schema.org/Sunday'
    default: return undefined
  }
}
