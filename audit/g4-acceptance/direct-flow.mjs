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

// The Direct view carries the visible 'Open right sidebar' toggle.
const opener = page.locator('[aria-label="Open right sidebar"]').first()
console.log('OPENER_COUNT', await opener.count())
await opener.click({ timeout: 10_000 })
await page.waitForTimeout(1000)
const openState = await page.evaluate(`(() => [...document.querySelectorAll('[data-sidebar-right-session]')].map(p => ({ open: p.getAttribute('data-sidebar-right-open'), w: Math.round(p.getBoundingClientRect().width) })))()`)
console.log('AFTER_OPEN', JSON.stringify(openState))

const addTab = page.locator('[aria-label="New tab"]').first()
if (await addTab.count() > 0 && await addTab.isVisible()) {
  await addTab.click({ timeout: 10_000 })
  await page.waitForTimeout(1000)
  const capsule = page.locator('button', { hasText: /Observability/i }).first()
  console.log('CAPSULE_COUNT', await capsule.count())
  if (await capsule.count() > 0) {
    await capsule.click({ timeout: 10_000 })
    await page.locator('.axioren-dashboard').first().waitFor({ timeout: 15_000 })
    console.log('DASHBOARD_OPEN')
    await page.emulateMedia({ colorScheme: 'light' })
    await page.waitForTimeout(400)
    await page.screenshot({ path: `${root}/axioren-observability-light.png` })
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.waitForTimeout(400)
    await page.screenshot({ path: `${root}/axioren-observability-dark.png` })
    console.log('SCREENSHOTS_SAVED')
  } else {
    await page.screenshot({ path: `${root}/guide-state.png` })
    console.log('NO_CAPSULE_IN_GUIDE')
  }
} else {
  console.log('NEWTAB_NOT_VISIBLE')
}
await browser.close()
