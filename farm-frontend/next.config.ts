import type { NextConfig } from "next"
// The county fold: 280 free-text county values became 108 canonical counties,
// so 179 /counties/<slug> pages that were live and indexable stop existing.
// These redirects and the data migration read the SAME map, so the URL fold and
// the data fold cannot drift apart.
import { COUNTY_ALIASES } from "./src/data/county-aliases"
import { slugifyCounty } from "./src/lib/county-slug"

const isProd = process.env.NODE_ENV === "production"

// Bundle analyzer configuration
const withBundleAnalyzer = require('@next/bundle-analyzer')({
  enabled: process.env.ANALYZE === 'true',
})

// Two public surfaces carry a county slug, and BOTH move when the fold lands:
//   /counties/<county>              the county page       (179 URLs removed)
//   /find/<county>/<category>       the SEO landing pages (287 of 747 removed)
// Both are listed in the sitemap, so both are indexed. The /find rules are
// parameterised on :category so one rule per county covers every category,
// including categories added later.
// Note: Next emits 308 for `permanent: true`, not 301. Google documents the two
// as equivalent permanent redirects and consolidates signals identically.
const countyFoldRedirects = Object.entries(COUNTY_ALIASES)
  .map(([from, to]) => ({ from: slugifyCounty(from), to: slugifyCounty(to) }))
  // A duplicate spelling can slugify to its canonical form; that URL does not move.
  .filter(({ from, to }) => from !== to)
  .flatMap(({ from, to }) => [
    {
      source: `/counties/${from}`,
      destination: `/counties/${to}`,
      permanent: true,
    },
    {
      source: `/find/${from}/:category`,
      destination: `/find/${to}/:category`,
      permanent: true,
    },
  ])

const headersCommon = [
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
  { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
  // Geolocation allowed on self for map functionality
  { key: "Permissions-Policy", value: "geolocation=(self), camera=(), microphone=(), payment=(), fullscreen=(self), autoplay=(self)" },
  // COOP re-enabled: only restricts window.opener, does NOT block resources
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  // CORP and COEP remain disabled - these block cross-origin CSS/fonts/images
  // { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  // { key: "Cross-Origin-Embedder-Policy", value: "credentialless" },
  { key: "Origin-Agent-Cluster", value: "?1" },
  // CSP is now set in middleware (consent-aware)
]

// Note: Geolocation is now allowed site-wide in headersCommon for map functionality

const nextConfig: NextConfig = {
  // Dev-only: disable React Strict Mode's double-invoke, which trips
  // framer-motion's useScroll "target ref not hydrated" error and blanks
  // the page in local dev. No effect on production builds (which never
  // double-invoke). See homepage-redesign spec 2026-05-26.
  reactStrictMode: false,
  // Self-contained server bundle for Docker / Coolify deploys.
  // Produces .next/standalone with a minimal node_modules and server.js.
  output: 'standalone',
  // Domain redirects - canonical domain is www.farmcompanion.co.uk
  async redirects() {
    return [
      {
        source: '/:path*',
        has: [{ type: 'host', value: 'farmcompanion.uk' }],
        destination: 'https://www.farmcompanion.co.uk/:path*',
        permanent: true,
      },
      {
        source: '/:path*',
        has: [{ type: 'host', value: 'www.farmcompanion.uk' }],
        destination: 'https://www.farmcompanion.co.uk/:path*',
        permanent: true,
      },
      {
        source: '/:path*',
        has: [{ type: 'host', value: 'farmcompanion.co.uk' }],
        destination: 'https://www.farmcompanion.co.uk/:path*',
        permanent: true,
      },
      // Redirect acquired farm directory domains to canonical origin
      {
        source: '/:path*',
        has: [{ type: 'host', value: 'localfarmshops.co.uk' }],
        destination: 'https://www.farmcompanion.co.uk/:path*',
        permanent: true,
      },
      {
        source: '/:path*',
        has: [{ type: 'host', value: 'www.localfarmshops.co.uk' }],
        destination: 'https://www.farmcompanion.co.uk/:path*',
        permanent: true,
      },
      {
        source: '/:path*',
        has: [{ type: 'host', value: 'farmshopfinder.co.uk' }],
        destination: 'https://www.farmcompanion.co.uk/:path*',
        permanent: true,
      },
      {
        source: '/:path*',
        has: [{ type: 'host', value: 'www.farmshopfinder.co.uk' }],
        destination: 'https://www.farmcompanion.co.uk/:path*',
        permanent: true,
      },
      // County fold. Host redirects stay first so they keep winning.
      ...countyFoldRedirects,
    ]
  },
  // Environment variables
  env: { 
    NEXT_PUBLIC_ADD_FORM_ENABLED: process.env.ADD_FORM_ENABLED,
    NEXT_PUBLIC_CONTACT_FORM_ENABLED: process.env.CONTACT_FORM_ENABLED,
    NEXT_PUBLIC_GA_MEASUREMENT_ID: process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID,
    NEXT_PUBLIC_GA_MEASUREMENT_ID_DEV: process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID_DEV,
    NEXT_PUBLIC_GA_ENABLED: process.env.NEXT_PUBLIC_GA_ENABLED
  },
  // Performance optimizations
  experimental: {
    optimizePackageImports: [
      'lucide-react',
      'framer-motion',
      '@radix-ui/react-accordion',
      '@radix-ui/react-dialog',
      '@radix-ui/react-dropdown-menu',
      '@radix-ui/react-popover',
      '@radix-ui/react-select',
      '@radix-ui/react-tabs',
      '@radix-ui/react-tooltip',
    ],
  },
  // Configure image domains for external images
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'lh3.googleusercontent.com',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'images.unsplash.com',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'upload.wikimedia.org',
        port: '',
        pathname: '/wikipedia/commons/**',
      },
      {
        protocol: 'https',
        hostname: 'cdn.farmcompanion.co.uk',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: '*.s3.amazonaws.com',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: '*.public.blob.vercel-storage.com',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'blob.vercel-storage.com',
        port: '',
        pathname: '/**',
      },
      // Supabase Storage (hosted)
      {
        protocol: 'https',
        hostname: '*.supabase.co',
        port: '',
        pathname: '/storage/**',
      },
      // Supabase Storage (self-hosted) - from env var
      ...(process.env.NEXT_PUBLIC_SUPABASE_URL ? [{
        protocol: new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).protocol.replace(':', '') as 'http' | 'https',
        hostname: new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname,
        port: new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).port,
        pathname: '/storage/**',
      }] : []),
      // Fallback: explicit self-hosted Supabase
      {
        protocol: 'http',
        hostname: '134.122.102.159',
        port: '8000',
        pathname: '/storage/**',
      },
      // Runware AI-generated images (temporary CDN; we self-host via Hetzner now)
      {
        protocol: 'https',
        hostname: 'im.runware.ai',
        port: '',
        pathname: '/**',
      },
      // Hetzner Object Storage, production blob backend for Pitti Press
      // and Apothecary self-hosted illustrations. Wildcard form so any
      // <bucket>.<region>.your-objectstorage.com is whitelisted. Per
      // Next.js 16 syntax `**.x` matches any number of subdomain
      // segments at the beginning. The exact-match form was silently
      // rejected by Vercel's edge image optimizer in Slice 1.1.3a
      // (returned INVALID_IMAGE_OPTIMIZE_REQUEST despite being present
      // in the committed config and surviving a no-cache rebuild).
      {
        protocol: 'https',
        hostname: '**.your-objectstorage.com',
        port: '',
        pathname: '/**',
      },
    ],
    // AVIF first: 30-50% smaller than WebP at equivalent quality. WebP fallback for older browsers.
    formats: ['image/avif', 'image/webp'],
    // Optimize image loading
    minimumCacheTTL: 31536000, // 1 year for better caching
    // Device sizes for responsive images
    deviceSizes: [640, 750, 828, 1080, 1200, 1920, 2048, 3840],
    // Image sizes for responsive images
    imageSizes: [16, 32, 48, 64, 96, 128, 256, 384],
  },
  // Configure API routes for larger file uploads
  // External packages that should not be bundled (helps with ESM/CommonJS issues)
  serverExternalPackages: ['isomorphic-dompurify', 'jsdom'],
  // Enable compression
  compress: true,
  // Add strong headers for every route
  async headers() {
    const base = [
      {
        source: "/:path*",
        headers: [
          ...headersCommon,
          // HSTS and Expect-CT only in prod on HTTPS
          ...(isProd
            ? [
                { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
                { key: "Expect-CT", value: "max-age=86400, enforce" }
              ]
            : []),
        ],
      },
      // Note: Geolocation is now allowed site-wide in headersCommon
      // Cross-origin headers for fonts
      {
        source: '/:all*(woff2)',
        headers: [
          { key: 'Access-Control-Allow-Origin', value: '*' },
          { key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' },
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        ],
      },
      // Cross-origin headers for images
      {
        source: '/:all*(png|jpg|jpeg|webp|avif|svg|ico)',
        headers: [
          { key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' },
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        ],
      },
      // Clear-Site-Data headers for logout and sensitive endpoints
      {
        source: '/api/admin/logout',
        headers: [
          { key: 'Clear-Site-Data', value: '"cache", "cookies", "storage", "executionContexts"' },
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Pragma', value: 'no-cache' },
          { key: 'Expires', value: '0' },
        ],
      },
      // Additional security headers for admin endpoints
      {
        source: '/api/admin/:path*',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Pragma', value: 'no-cache' },
          { key: 'Expires', value: '0' },
        ],
      },
    ]
    return base
  },
}

export default withBundleAnalyzer(nextConfig)
