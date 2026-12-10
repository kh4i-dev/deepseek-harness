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

// Expand: the strip mask may or may not cover the opener on any given frame —
// force click each attempt and wait for the journalled open state to confirm.
let expanded = false
for (let attempt = 1; attempt <= 4 && !expanded; attempt += 1) {
  // DOM click on the element itself: the event fires on the button regardless
  // of what overlay hit-testing would pick — same technique as the bridge send.
  await page.evaluate(`(() => {
    const btn = document.querySelector('[aria-label="Open right sidebar"]')
    if (btn !== null && !btn.disabled) { btn.click(); return true }
    return false
  })()`)
  await page.waitForTimeout(900)
  expanded = await page.evaluate(`(() => [...document.querySelectorAll('[data-sidebar-right-session]')].some(p => p.getAttribute('data-sidebar-right-open') === 'true' && p.getBoundingClientRect().width > 100))()`)
  console.log(`attempt ${attempt}: expanded=${expanded}`)
}
if (!expanded) { console.log('EXPAND_FAILED'); process.exit(1) }

const capsule = page.locator('button', { hasText: /Observability/i }).first()
await capsule.waitFor({ timeout: 15_000 })
console.log('CAPSULE_FOUND')
// The same mask covers the guide panel — DOM click on the capsule element.
await page.evaluate(`(() => {
  const caps = [...document.querySelectorAll('button')].filter(b => /Observability/i.test(b.textContent ?? ''))
  if (caps.length > 0) { caps[0].click(); return true }
  return false
})()`)
await page.locator('.axioren-dashboard').first().waitFor({ timeout: 15_000 })
console.log('DASHBOARD_OPEN')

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
