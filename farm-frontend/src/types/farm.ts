import type { FarmHeroImage } from '@/lib/farm-hero-image'
export type { FarmHeroImage }

export interface FarmImage {
  url: string
  alt?: string
  /** Provenance: owner/admin/user = real submitted photo; pipeline/other = CC/illustration. */
  uploadedBy?: string
  /** CC BY attribution string (CC images only). */
  attribution?: string
  /** Original source URL for the CC image (Geograph/Wikimedia). */
  sourceUrl?: string
  /** License identifier, e.g. "CC BY-SA 2.0" (CC images only). */
  license?: string
}

export interface FarmShop {
  id: string
  name: string
  slug: string
  images?: (string | FarmImage)[] // Support both string URLs and {url, alt} objects
  /**
   * Pre-selected hero image (Slice 1.1.3b) used by /shop/[slug] for the
   * full-bleed editorial hero. Null when no admin photo and no
   * Apothecary illustration exist for the farm; the client then
   * renders a typography-led hero instead.
   */
  heroImage?: FarmHeroImage | null
  location: {
    lat: number
    lng: number
    // Nullable because the database is. Commit 9497627 made address,
    // postcode and county optional in the pipeline, since FSA data
    // legitimately has sparse rows: 1,381 creates lacked an address, 544 a
    // postcode, 666 a county. Declaring them `string` here made every
    // consumer assume a string it would not always get, and /map crashed on
    // every search for nine months as a result.
    address: string | null
    city?: string
    county: string | null
    postcode: string | null
  }
  hours?: any[] // Allow any hours format
  offerings?: string[]
  /** Amenity IDs for facilities (wheelchair, cafe, pyo, organic, etc.) */
  amenities?: string[]
  contact?: {
    phone?: string
    email?: string
    website?: string
  }
  verified?: boolean | string // Allow both boolean and string
  description?: string
  /** The farm's own words and offers, each citing its source page (farm-sourced.ts). */
  sourced?: import('@/lib/farm-sourced').FarmSourced
  /** Venue classification (2026-08-15): admitted values are 'shop' | 'pyo' | 'market_stall'; null/unset means unknown. */
  venueType?: string | null
  /** Human verification timestamp gating visitability claims; null means unverified. */
  venueVerifiedAt?: Date | string | null
  /** Raw OSM-parsed opening hours JSON (Task 7 gate input); parsed shape is OpeningHours[] when present, distinct from the legacy `hours` field above. */
  openingHours?: unknown
  updatedAt?: string
  distance?: number // Distance in kilometers from user location
  rating?: number | null
}

/**
 * Helper to extract image URL from FarmShop images
 * Handles both string URLs and {url, alt} objects
 */
export function getImageUrl(image: string | FarmImage | undefined): string | undefined {
  if (!image) return undefined
  if (typeof image === 'string') return image
  return image.url
}

