import { prisma } from '@/lib/prisma'

// RSS feed of farm shops with a real photo, for Pinterest "Auto-publish from RSS".
// AI-generated images (uploadedBy 'ai_*') are excluded: a pin must show the actual place.
const SITE = 'https://www.farmcompanion.co.uk'
const UTM = 'utm_source=pinterest&utm_medium=social&utm_campaign=rss'

export const revalidate = 86400

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export async function GET() {
  const farms = await prisma.farm.findMany({
    where: {
      status: 'active',
      images: { some: { status: 'approved', NOT: { uploadedBy: { startsWith: 'ai_' } } } },
    },
    select: {
      name: true,
      slug: true,
      county: true,
      description: true,
      createdAt: true,
      images: {
        where: { status: 'approved', NOT: { uploadedBy: { startsWith: 'ai_' } } },
        orderBy: [{ isHero: 'desc' }, { displayOrder: 'asc' }],
        take: 1,
        select: { url: true },
      },
    },
    orderBy: { createdAt: 'desc' },
    take: 500,
  })

  const items = farms
    .filter((f) => f.images[0]?.url.startsWith('https://'))
    .map((f) => {
      const title = f.county ? `${f.name}, ${f.county}` : f.name
      const link = `${SITE}/shop/${f.slug}?${UTM}`
      const img = f.images[0].url
      return `<item><title>${esc(title)}</title><link>${esc(link)}</link><guid isPermaLink="false">${esc(f.slug)}</guid><pubDate>${f.createdAt.toUTCString()}</pubDate><description>${esc(f.description?.slice(0, 400) || title)}</description><enclosure url="${esc(img)}" type="image/jpeg" length="0"/></item>`
    })
    .join('')

  const xml = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Farm Companion: UK farm shops</title><link>${SITE}</link><description>Farm shops across the UK</description>${items}</channel></rss>`

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/rss+xml; charset=utf-8',
      'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=3600',
    },
  })
}
