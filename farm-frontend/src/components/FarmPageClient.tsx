'use client'

// Shop detail page, built from the approved Paper design "Shop detail,
// seasonal pattern" (Slice 4.17): hero, ring-ahead band with actions,
// details, more farms in the county, ink closing band.
//
// Operator ruling, 29 Nov 2026: with no submitted photo, the farm's Pitti
// illustration heroes the page (this supersedes the 27 May 2026 photo-only
// imagery rule), and the map action reads "Directions" for every farm.
// Visitability claims stay gated on canClaim: unverified farms get the
// ring-ahead warning, and offerings and the description stay hidden.
import Link from 'next/link'
import Image from 'next/image'
import { Globe, ExternalLink } from 'lucide-react'
import type { FarmShop } from '@/types/farm'
import { getImageUrl } from '@/types/farm'
import { ObfuscatedEmail, ObfuscatedPhone } from './ObfuscatedContact'
import { CountyFarmCard } from './counties/CountyFarmCard'
import { hoursStatus, mapAction } from '@/lib/farm-page-actions'
import { slugifyCounty } from '@/lib/county-slug'
import { pittiFarmImageUrl } from '@/data/pitti-farms'

interface FarmPageClientProps {
  shop: FarmShop
  cleanDescription: string
  issueUrl: string
  /** Task 7 gate result, computed server-side from farm-claims.ts; not the legacy shop.verified field. */
  canClaim: boolean
  nearby: FarmShop[]
  countyTotal: number
  /** Server-rendered "in their own words" sections (FarmOwnWords); slotted after About. */
  ownWords?: React.ReactNode
}

const OUTLINE =
  'inline-flex items-center justify-center gap-2 min-h-12 px-5 rounded-xl border border-border-strong bg-surface text-[15px] font-semibold text-ink hover:bg-surface-2 transition-colors'
const LABEL = 'text-[12px] md:text-[13px] font-semibold uppercase tracking-[0.04em] text-ink-subtle'

export function FarmPageClient({ shop, cleanDescription, issueUrl, canClaim, nearby = [], countyTotal = 0, ownWords }: FarmPageClientProps) {
  const { name, location, contact, offerings, hours } = shop
  const openingHours = hoursStatus({ canClaim, hours })
  const map = mapAction({ canClaim, lat: location.lat, lng: location.lng })
  const countySlug = location.county ? slugifyCounty(location.county) : null
  const town = location.city && location.city !== location.county ? location.city : null
  const placeLine = [town, location.county].filter(Boolean).join(', ')
  const heroUrl = shop.heroImage?.style === 'photo' ? shop.heroImage.url : pittiFarmImageUrl(shop.slug)
  const gallery = (shop.images ?? [])
    .map((img) => getImageUrl(img))
    .filter((u): u is string => !!u && !u.includes('maps.googleapis.com/maps/api/place/photo'))

  return (
    <>
      <nav aria-label="Breadcrumb" className="bg-paper border-b border-border">
        <ol className="max-w-7xl mx-auto px-4 md:px-6 py-3 flex flex-wrap items-center gap-2 text-caption text-ink-muted">
          <li><Link href="/" className="inline-flex items-center min-h-6 hover:text-ink">Home</Link></li>
          <li aria-hidden="true">/</li>
          <li><Link href="/counties" className="inline-flex items-center min-h-6 hover:text-ink">Counties</Link></li>
          {countySlug && (
            <>
              <li aria-hidden="true">/</li>
              <li><Link href={`/counties/${countySlug}`} className="inline-flex items-center min-h-6 hover:text-ink">{location.county}</Link></li>
            </>
          )}
          <li aria-hidden="true">/</li>
          <li className="font-medium text-ink" aria-current="page">{name}</li>
        </ol>
      </nav>

      <section className={`relative w-full overflow-hidden ${heroUrl ? 'h-[300px] md:h-[480px]' : 'bg-paper'}`}>
        {heroUrl && (
          <>
            <Image src={heroUrl} alt="" fill priority sizes="100vw" className="object-cover object-[65%_center] md:object-center" />
            <div className="absolute inset-0 bg-gradient-to-t from-[rgba(15,14,12,0.8)] via-[rgba(15,14,12,0.25)] to-transparent" />
          </>
        )}
        <div className={`relative h-full max-w-7xl mx-auto px-5 md:px-6 flex flex-col justify-end gap-2 md:gap-3 ${heroUrl ? 'pb-6 md:pb-14' : 'py-12 md:py-20'}`}>
          <h1 className={`font-heading text-[36px] leading-10 md:text-[64px] md:leading-[68px] font-semibold tracking-tight text-balance ${heroUrl ? 'text-white' : 'text-ink'}`}>
            {name}
          </h1>
          {placeLine && (
            <p className={`text-base md:text-[22px] md:leading-[30px] font-medium ${heroUrl ? 'text-white/90' : 'text-ink-muted'}`}>
              {canClaim ? 'Farm shop' : 'Registered food producer'} in {placeLine}.
            </p>
          )}
          {location.address && (
            <p className={`hidden md:block text-[15px] ${heroUrl ? 'text-white/75' : 'text-ink-subtle'}`}>
              {location.address}{location.postcode ? ` ${location.postcode}` : ''}
            </p>
          )}
        </div>
      </section>

      <section className="bg-surface border-b border-border">
        <div className="max-w-7xl mx-auto px-4 md:px-6 py-6 md:py-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 md:gap-8">
          <div className="max-w-[620px]">
            <h2 className="font-heading text-xl md:text-[22px] md:leading-7 font-medium text-ink">
              {canClaim ? 'Open to visitors' : 'Ring ahead before you travel'}
            </h2>
            <p className="mt-1.5 text-[15px] md:text-base leading-[23px] md:leading-[25px] text-ink-muted">
              {canClaim
                ? 'We have confirmed this farm welcomes visitors. Check the hours below before you set off.'
                : `${name} is on the food register, but we have not yet confirmed it is open to visitors, or its opening hours.`}
            </p>
          </div>
          <div className="grid grid-cols-2 sm:flex gap-3 shrink-0">
            {map && (
              <a
                href={map.href}
                target="_blank"
                rel="noreferrer"
                className="col-span-2 inline-flex items-center justify-center gap-2 min-h-12 px-6 rounded-xl bg-brand text-brand-text text-[15px] font-semibold hover:bg-brand-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                {map.label} <span aria-hidden="true">&rarr;</span>
              </a>
            )}
            {contact?.phone && <ObfuscatedPhone phone={contact.phone} className={OUTLINE} />}
            {contact?.website && (
              <a href={contact.website} target="_blank" rel="nofollow ugc noopener noreferrer" className={OUTLINE}>
                Website <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            )}
          </div>
        </div>
      </section>

      <section className="bg-paper">
        <div className="max-w-7xl mx-auto px-4 md:px-6 py-8 md:py-16 grid gap-8 md:grid-cols-3 md:gap-16">
          <div className="flex flex-col gap-2.5">
            <h2 className={LABEL}>Where</h2>
            <p className="text-base md:text-[17px] leading-[27px] text-ink">
              {location.address}
              {location.postcode && <><br />{location.postcode}</>}
            </p>
            <Link href={`/map?q=${encodeURIComponent(name)}`} className="inline-flex items-center min-h-6 text-[15px] font-semibold text-accent hover:underline">
              Show on our map &rarr;
            </Link>
          </div>
          <div className="flex flex-col gap-2.5">
            <h2 className={LABEL}>Opening hours</h2>
            {openingHours.kind === 'known' ? (
              <dl className="text-[15px] text-ink">
                {openingHours.hours.map((h) => (
                  <div key={h.day} className="flex justify-between py-1.5 border-b border-border last:border-0">
                    <dt className="font-medium">{h.day}</dt>
                    <dd className="text-ink-muted tabular-nums">{h.open} - {h.close}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <>
                <p className="text-base md:text-[17px] leading-[27px] text-ink">Not confirmed yet.</p>
                <p className="text-[15px] leading-[23px] text-ink-muted">Check the farm&apos;s own website, or ring before you set off.</p>
              </>
            )}
          </div>
          <div className="flex flex-col gap-2.5 items-start">
            <h2 className={LABEL}>Contact</h2>
            {contact?.email && <ObfuscatedEmail email={contact.email} />}
            {contact?.website && (
              <a href={contact.website} target="_blank" rel="nofollow ugc noopener noreferrer" className="inline-flex items-center gap-2 min-h-6 text-base md:text-[17px] text-accent hover:underline break-all">
                <Globe className="h-4 w-4 shrink-0" aria-hidden="true" />
                {contact.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}
              </a>
            )}
            {!contact?.email && !contact?.website && !contact?.phone && (
              <p className="text-[15px] text-ink-muted">No contact details on file.</p>
            )}
          </div>
        </div>
      </section>

      {canClaim && (cleanDescription || (offerings && offerings.length > 0)) && (
        <section className="bg-paper border-t border-border">
          <div className="max-w-7xl mx-auto px-4 md:px-6 py-12 md:py-16">
            <h2 className="font-heading text-2xl md:text-[28px] font-medium text-ink mb-5">About {name}</h2>
            {cleanDescription && cleanDescription.split('\n\n').map((p, i) => (
              <p key={i} className="mb-4 max-w-[65ch] text-base leading-relaxed text-ink-muted">{p}</p>
            ))}
            {offerings && offerings.length > 0 && (
              <ul className="mt-2 flex flex-wrap gap-2">
                {offerings.map((o) => (
                  <li key={o} className="px-3 py-1.5 rounded-full border border-border text-caption text-ink-muted">{o}</li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}

      {ownWords}

      {gallery.length > 0 && (
        <section className="bg-paper border-t border-border">
          <div className="max-w-7xl mx-auto px-4 md:px-6 py-12 grid grid-cols-1 md:grid-cols-3 gap-4">
            {gallery.map((src, i) => (
              <div key={src} className="relative aspect-[4/3] overflow-hidden rounded-lg border border-border bg-surface-2">
                <Image src={src} alt={`${name}, photo ${i + 1}`} fill sizes="(min-width: 768px) 33vw, 100vw" className="object-cover" />
              </div>
            ))}
          </div>
        </section>
      )}

      {nearby.length > 0 && countySlug && (
        <section className="bg-surface border-t border-border">
          <div className="max-w-7xl mx-auto px-4 md:px-6 py-12 md:py-[72px]">
            <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-3 mb-6 md:mb-8">
              <h2 className="font-heading text-2xl md:text-[28px] md:leading-[34px] font-medium text-ink">
                More farms in {location.county}
              </h2>
              <Link href={`/counties/${countySlug}`} className="inline-flex items-center min-h-6 text-[15px] font-semibold text-accent hover:underline">
                All {countyTotal} in {location.county} &rarr;
              </Link>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 md:gap-6">
              {nearby.map((farm) => <CountyFarmCard key={farm.id} farm={farm} />)}
            </div>
          </div>
        </section>
      )}

      <section className="bg-ink">
        <div className="max-w-3xl mx-auto px-6 py-14 md:py-[72px] flex flex-col items-center gap-6 md:gap-7 text-center">
          <h2 className="font-heading text-[26px] md:text-[32px] leading-tight font-medium text-paper">Is this your farm?</h2>
          <p className="max-w-[560px] text-base md:text-[17px] leading-relaxed text-[rgba(242,235,218,0.8)]">
            Tell us your opening hours and that you welcome visitors, and we will mark the listing as confirmed.
          </p>
          <Link href="/contact" className="inline-flex items-center gap-2 h-[52px] px-8 rounded-xl bg-surface text-ink font-semibold hover:bg-surface-2 transition-colors">
            Confirm your details <span aria-hidden="true">&rarr;</span>
          </Link>
          <p className="text-sm text-[rgba(242,235,218,0.7)]">
            Spotted something wrong?{' '}
            <a href={issueUrl} target="_blank" rel="nofollow ugc noopener noreferrer" className="inline-flex items-center min-h-6 underline hover:no-underline">
              Report a fix
            </a>
          </p>
        </div>
      </section>
    </>
  )
}
