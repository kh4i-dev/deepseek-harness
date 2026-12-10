import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
const require = createRequire(new URL('../../apps/web/package.json', import.meta.url))
const { chromium } = require('playwright')

const root = process.argv[2]
const url = readFileSync(`${root}/web.log`, 'utf8').match(/dsh web: (\S+)/)[1]

const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
await page.goto(url, { waitUntil: 'load', timeout: 30_000 })
await page.waitForTimeout(2500)
await page.locator('[aria-label="Open right sidebar"]').first().click({ timeout: 10_000, force: true }).catch(async () => {
  // Click actionability can stall while the workspace animates; the sidebar
  // exposes Control+Shift+B as the expand shortcut — keyboard bypasses overlays.
  await page.keyboard.press('Control+Shift+B')
  await page.waitForTimeout(1200)
})
await page.waitForTimeout(1200)

// The guide capsule renders inside the expanded sidebar; click it by title.
const capsule = page.locator('button', { hasText: /Observability/i }).first()
await capsule.waitFor({ timeout: 15_000 })
await capsule.click({ timeout: 10_000 })
await page.locator('.axioren-dashboard').first().waitFor({ timeout: 15_000 })
console.log('DASHBOARD_OPEN')

// Let the first bounded poll fetch (empty store → honest empty state).
await page.waitForTimeout(1500)
await page.emulateMedia({ colorScheme: 'light' })
await page.waitForTimeout(400)
await page.screenshot({ path: `${root}/axioren-observability-light.png` })
await page.emulateMedia({ colorScheme: 'dark' })
await page.waitForTimeout(400)
await page.screenshot({ path: `${root}/axioren-observability-dark.png` })
console.log('SCREENSHOTS_SAVED')

// Tabs sanity: five tabs render inside the dashboard.
const tabs = await page.locator('.axioren-tabs button').count()
console.log('DASHBOARD_TABS', tabs)
const tabNames = await page.locator('.axioren-tabs button').evaluateAll(nodes => nodes.map(n => n.textContent?.trim()))
console.log('TAB_NAMES', JSON.stringify(tabNames))
await browser.close()
