import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
const require = createRequire(new URL('../../apps/web/package.json', import.meta.url))
const { chromium } = require('playwright')

const root = process.argv[2]
const url = readFileSync(`${root}/web.log`, 'utf8').match(/dsh web: (\S+)/)[1]

const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
await page.goto(url, { waitUntil: 'load', timeout: 30_000 })
await page.waitForTimeout(2200)

// The strip mask (._9WGK4G_mask) covers the opener — force click bypasses the
// hit-test and the sidebar expands.
await page.locator('[aria-label="Open right sidebar"]').first().click({ timeout: 8000, force: true })
await page.waitForTimeout(1000)
const openState = await page.evaluate(`(() => [...document.querySelectorAll('[data-sidebar-right-session]')].map(p => ({ open: p.getAttribute('data-sidebar-right-open'), w: Math.round(p.getBoundingClientRect().width) })))()`)
console.log('AFTER_EXPAND', JSON.stringify(openState))

// The Observability guide capsule sits directly inside the expanded panel.
const capsule = page.locator('button', { hasText: /Observability/i }).first()
await capsule.waitFor({ timeout: 15_000 })
console.log('CAPSULE_FOUND')
await capsule.click({ timeout: 10_000 })
await page.locator('.axioren-dashboard').first().waitFor({ timeout: 15_000 })
console.log('DASHBOARD_OPEN')

// Let the first bounded poll settle, then capture Dark and Light.
await page.waitForTimeout(1500)
await page.emulateMedia({ colorScheme: 'light' })
await page.waitForTimeout(400)
await page.screenshot({ path: `${root}/axioren-observability-light.png` })
await page.emulateMedia({ colorScheme: 'dark' })
await page.waitForTimeout(400)
await page.screenshot({ path: `${root}/axioren-observability-dark.png` })
console.log('SCREENSHOTS_SAVED')

const tabs = await page.locator('.axioren-tabs button').evaluateAll(nodes => nodes.map(n => n.textContent?.trim()))
console.log('TAB_NAMES', JSON.stringify(tabs))
await browser.close()
