// Probe: open the guide page (the + / More view) and look for the
// Observability capsule; click it to open the dashboard, then screenshot.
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

// The right sidebar is closed on a fresh boot: open the AXIOREN workspace,
// which opens the sidebar with the tab strip and the New-tab control.
const axio = page.getByRole('button', { name: /AXIOREN/ }).first()
await axio.click({ timeout: 15_000 })
await page.locator('[data-axio-workspace]').waitFor({ timeout: 15_000 })
await page.waitForTimeout(800)

const addTab = page.locator('[aria-label="New tab"]')
if (await addTab.count() > 0) {
  await addTab.first().click()
  await page.waitForTimeout(1000)
  const capsule = page.locator('button', { hasText: /Observability/i }).first()
  const capsuleCount = await capsule.count()
  console.log('CAPSULE_COUNT', capsuleCount)
  if (capsuleCount > 0) {
    await capsule.click()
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
    const labels = await page.locator('button').evaluateAll(nodes => nodes.map(n => n.textContent?.trim()).filter(Boolean).slice(0, 50))
    console.log('NO_CAPSULE; buttons:', JSON.stringify(labels))
    await page.screenshot({ path: `${root}/guide-page.png` })
  }
} else {
  console.log('NO_MORE_BUTTON')
}
await browser.close()
