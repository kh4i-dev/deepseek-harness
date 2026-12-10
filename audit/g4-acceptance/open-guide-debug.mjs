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

const axio = page.getByRole('button', { name: /AXIOREN/ }).first()
await axio.click({ timeout: 15_000 })
await page.locator('[data-axio-workspace]').waitFor({ timeout: 15_000 })
await page.waitForTimeout(800)

// Expand the right sidebar: the panel boots collapsed (data-sidebar-right-open
// unset); the header toggle expands it so the strip and its New-tab control
// become visible.
const expand = page.locator('[aria-label="Open right sidebar"], [aria-label="Collapse right sidebar"]').first()
if (await expand.count() > 0) {
  await expand.click()
  await page.waitForTimeout(800)
}
const openState = await page.evaluate(`document.querySelector('[data-sidebar-right-session]')?.getAttribute('data-sidebar-right-open') ?? null`)
console.log('SIDEBAR_OPEN', openState)

const addTab = page.locator('[aria-label="New tab"]').first()
const box = await addTab.boundingBox().catch(() => null)
console.log('NEWTAB_BOX', JSON.stringify(box))
const at = box !== null ? await page.evaluate(([x, y]) => {
  const el = document.elementFromPoint(x, y)
  return el ? { tag: el.tagName, aria: el.getAttribute('aria-label'), cls: String(el.className).slice(0, 60) } : null
}, [box.x + box.width / 2, box.y + box.height / 2]) : null
console.log('ELEMENT_AT_POINT', JSON.stringify(at))
await addTab.click({ timeout: 10_000, force: true }).catch((error) => console.log('CLICK_FAIL', error.message.slice(0, 120)))
await page.waitForTimeout(1200)
const capsule = page.locator('button', { hasText: /Observability/i }).first()
console.log('CAPSULE_COUNT', await capsule.count())
if (await capsule.count() > 0) {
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
  await page.screenshot({ path: `${root}/guide-state.png` })
}
await browser.close()
