import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

// One page per template, mobile viewport: no serious or critical axe
// violations (site audit 2026-12-19 found scroll regions, contrast and
// label-in-name failures on these).
const PAGES = ['/', '/about', '/best', '/counties', '/counties/devon', '/seasonal', '/seasonal/strawberries',
  '/shop/vine-house-farm-shop-cafe', '/shop', '/map']

for (const path of PAGES) {
  test(`no serious axe violations on ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await page.goto(path, { waitUntil: 'networkidle' })
    const { violations } = await new AxeBuilder({ page }).analyze()
    const bad = violations.filter(v => v.impact === 'serious' || v.impact === 'critical')
      .map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(', ')}`)
    expect(bad).toEqual([])
  })
}
