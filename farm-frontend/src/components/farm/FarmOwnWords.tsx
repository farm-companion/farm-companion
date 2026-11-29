// "In their own words" plate and "What X says it has" list, built from the
// approved Paper designs (Shop / in their words; Farm quote cards; Shop /
// offers section, 29 Nov 2026). Server component: no client state.
//
// Everything shown is attributed to the farm's own website with the page and
// the date it was read. Nothing here asserts we confirmed the farm is open to
// visitors; the copy tells the reader to check first. Stock art is labelled.
import Image from 'next/image'
import type { FarmSourced } from '@/lib/farm-sourced'
import { offerLabel, stockArtFor } from '@/lib/farm-sourced'

// How each kind of stock cut-out sits on the plate (farm-sourced.ts CutoutMode).
const FRAME = { transparent: '', white: '', framed: 'md:h-[280px] md:top-[140px] overflow-hidden rounded-xl shadow-[0_18px_32px_rgb(15_14_12/0.28)]' } as const
const IMG = { transparent: 'object-contain object-bottom', white: 'object-contain object-bottom mix-blend-multiply', framed: 'object-cover' } as const

const DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' })

function host(url: string): string {
  return new URL(url).hostname.replace(/^www\./, '')
}

function readOn(at: string): string {
  const d = new Date(at)
  return Number.isNaN(d.getTime()) ? '' : `, read ${DATE.format(d)}`
}

export function FarmOwnWords({ name, sourced }: { name: string; sourced?: FarmSourced }) {
  if (!sourced || (!sourced.quote && sourced.offers.length === 0)) return null
  const { quote, offers } = sourced
  const art = stockArtFor(offers.map((o) => o.value))
  const source = quote ?? offers[0]

  return (
    <>
      {quote && (
        <section aria-labelledby="own-words" className="bg-ink border-t border-ink">
          <div className="max-w-[1200px] mx-auto px-4 md:px-0 py-12 md:py-20 flex flex-col items-center gap-6 md:gap-8">
            <h2 id="own-words" className="self-start md:self-center font-heading text-[28px] leading-[32px] md:text-4xl font-semibold tracking-tight text-white">
              In their own words
            </h2>

            <figure className="relative w-full overflow-hidden pb-6 md:pb-0 md:h-[500px]">
              <Image src={art.texture} alt="" fill sizes="(min-width: 768px) 1200px, 100vw" className="object-cover" />
              <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-16 md:h-[100px] bg-white" />
              <div className="relative px-5 pt-5 md:px-20 md:pt-14">
                <div className="rounded-2xl md:rounded-3xl bg-white/90 px-6 pt-6 pb-[112px] md:min-h-[300px] md:pb-14 md:pl-[500px] md:pr-16">
                  <blockquote cite={quote.url} className="font-ui font-bold uppercase text-center md:text-left text-[18px] leading-[20px] md:text-[30px] md:leading-[32px] text-ink">
                    “{quote.text}”
                  </blockquote>
                  <figcaption className="mt-4 md:mt-5 text-center md:text-left text-sm text-ink-muted">
                    From {host(quote.url)}{readOn(quote.fetchedAt)}
                  </figcaption>
                </div>
                <div className={`relative mx-auto -mt-[100px] w-[220px] h-[150px] md:absolute md:mt-0 md:left-[150px] md:top-[110px] md:w-[400px] md:h-[340px] ${FRAME[art.cutoutMode]}`}>
                  <Image src={art.cutout} alt="" fill sizes="(min-width: 768px) 400px, 220px" className={IMG[art.cutoutMode]} />
                </div>
              </div>
            </figure>

            <p className="text-xs text-white/70">Photos are stock images, not taken at {name}.</p>
            <a
              href={quote.url}
              target="_blank"
              rel="nofollow noopener noreferrer"
              className="inline-flex items-center min-h-12 font-ui font-medium uppercase tracking-[0.02em] text-[20px] md:text-[26px] text-white underline underline-offset-4 hover:text-white/80"
            >
              Visit {host(quote.url)} <span aria-hidden="true">&nbsp;↗</span>
            </a>
          </div>
        </section>
      )}

      {offers.length > 0 && (
        <section aria-labelledby="says-it-has" className="bg-surface border-t border-border">
          <div className="max-w-7xl mx-auto px-4 md:px-6 py-12 md:py-24 flex flex-col gap-8 md:gap-12">
            <div className="flex flex-col gap-3 max-w-[920px]">
              <h2 id="says-it-has" className="font-heading text-[28px] leading-[32px] md:text-4xl font-semibold tracking-tight text-ink">
                What {name} says it has
              </h2>
              <p className="text-base leading-relaxed text-ink-muted">
                Taken from the farm&apos;s own website. Things change with the season, so check with them before a special trip.
              </p>
            </div>
            <dl className="border-t border-ink">
              {offers.map((o) => (
                <div key={o.value} className="flex flex-col gap-1.5 py-[18px] md:grid md:grid-cols-[200px_1fr] md:gap-8 md:py-6 border-b border-border">
                  <dt className="font-bold text-[17px] md:text-lg text-ink">{offerLabel(o.value)}</dt>
                  <dd className="text-base leading-relaxed text-ink-muted">“{o.evidence}”</dd>
                </div>
              ))}
            </dl>
            {!quote && source && (
              <p className="text-sm text-ink-muted">From {host(source.url)}{readOn(source.fetchedAt)}</p>
            )}
          </div>
        </section>
      )}
    </>
  )
}
