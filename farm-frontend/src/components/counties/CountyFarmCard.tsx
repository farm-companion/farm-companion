'use client'

// Compact farm card for the county index grid (DESIGN.md /seasonal pattern:
// illustration, name, one honest status line, one Sea Ink text link).
import { useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import type { FarmShop } from '@/types/farm'
import { getImageUrl } from '@/types/farm'
import { pittiFarmImageUrl } from '@/data/pitti-farms'
import { canClaimVisitable } from '@/lib/farm-claims'

export function CountyFarmCard({ farm }: { farm: FarmShop }) {
  const [imageError, setImageError] = useState(false)
  const photo = farm.images?.[0] ? getImageUrl(farm.images[0]) : undefined
  const src = photo ?? pittiFarmImageUrl(farm.slug)
  const town = farm.location?.city && farm.location.city !== farm.location.county ? farm.location.city : null

  return (
    <Link
      href={`/shop/${farm.slug}`}
      className="group flex flex-col bg-surface border border-border rounded-lg overflow-hidden hover:shadow-md transition-shadow duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="relative aspect-[4/3] bg-surface-2">
        {src && !imageError && (
          <Image
            src={src}
            alt=""
            fill
            sizes="(min-width: 1024px) 220px, 50vw"
            className="object-cover"
            onError={() => setImageError(true)}
          />
        )}
      </div>
      <div className="flex flex-col gap-1.5 p-3 md:px-4 md:pt-3.5 md:pb-4">
        <h3 className="font-heading font-medium text-[15px] leading-5 md:text-[17px] md:leading-[22px] text-ink min-h-10 md:min-h-11">
          {farm.name}
        </h3>
        <p className="text-[12px] leading-4 md:text-[13px] md:leading-[18px] text-ink-subtle">
          {canClaimVisitable(farm) ? (town ?? 'Open to visitors') : 'Visiting not yet confirmed'}
        </p>
        <span className="hidden md:block pt-1.5 text-[13px] font-semibold text-accent group-hover:underline">
          View farm &rarr;
        </span>
      </div>
    </Link>
  )
}
