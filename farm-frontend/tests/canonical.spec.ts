import { test, expect } from '@playwright/test'

// Each indexable page must name itself as canonical. The root layout used to
// set canonical '/' and every page without its own inherited it (audit 2026-12-19).
for (const path of ['/seasonal/strawberries', '/site-map', '/data-attributions', '/about', '/counties/devon']) {
  test(`canonical of ${path} is itself`, async ({ page }) => {
    await page.goto(path)
    const href = await page.locator('link[rel=canonical]').getAttribute('href')
    expect(new URL(href!, 'https://x').pathname).toBe(path)
  })
}
