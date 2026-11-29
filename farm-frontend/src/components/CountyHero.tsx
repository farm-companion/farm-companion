// CountyHero: full-bleed illustration hero for /counties/[slug], following
// the /seasonal reference pattern in DESIGN.md (one display word, one lede
// line, one muted detail line). Counties without imagery get the same text
// on the paper ground.
import Image from 'next/image'

interface CountyHeroProps {
  countyName: string
  total: number
  categories: Array<{ name: string; count: number }>
  imageUrl: string | null
}

function detailLine(categories: CountyHeroProps['categories']): string | null {
  const parts = categories.filter((c) => c.count > 1).slice(0, 3).map((c) => `${c.count} ${c.name.toLowerCase()}`)
  return parts.length ? parts.join(', ') : null
}

export function CountyHero({ countyName, total, categories = [], imageUrl }: CountyHeroProps) {
  const lede = `${total} ${total === 1 ? 'farm and producer' : 'farms and producers'} in ${countyName}.`
  const detail = detailLine(categories)

  if (!imageUrl) {
    return (
      <section className="bg-paper border-b border-border">
        <div className="max-w-7xl mx-auto px-6 py-16 md:py-20">
          <h1 className="font-heading text-5xl md:text-6xl font-semibold tracking-tight text-ink mb-4">{countyName}</h1>
          <p className="text-xl md:text-2xl font-medium text-ink-muted">{lede}</p>
          {detail && <p className="mt-3 text-[15px] text-ink-subtle">{detail}</p>}
        </div>
      </section>
    )
  }

  return (
    <section className="relative h-[340px] md:h-[520px] w-full overflow-hidden">
      <Image
        src={imageUrl}
        alt={`Farms and local producers in ${countyName}`}
        fill
        priority
        sizes="100vw"
        className="object-cover"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-[rgba(15,14,12,0.75)] via-[rgba(15,14,12,0.25)] to-transparent" />
      <div className="relative h-full max-w-7xl mx-auto px-5 md:px-6 flex flex-col justify-end gap-3 md:gap-4 pb-7 md:pb-16">
        <h1 className="font-heading text-[44px] leading-[48px] md:text-[64px] md:leading-[68px] font-semibold tracking-tight text-white">
          {countyName}
        </h1>
        <p className="text-[17px] leading-6 md:text-[22px] md:leading-[30px] font-medium text-white/90 max-w-2xl">{lede}</p>
        {detail && <p className="hidden md:block text-[15px] text-white/75">{detail}</p>}
      </div>
    </section>
  )
}
