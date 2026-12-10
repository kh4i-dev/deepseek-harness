// G4 visual acceptance: drive the booted web host, open the Observability
// sidebar page, and capture Dark/Light screenshots. Probe-based: if the
// Observability entry is missing, the script dumps the candidate buttons so
// the failure is diagnosable instead of a bare timeout.
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
// playwright resolves from apps/web's dependency tree, not audit/.
const require = createRequire(new URL('../../apps/web/package.json', import.meta.url))
const { chromium } = require('playwright')

const root = process.argv[2]
if (root === undefined) { console.log('usage: node shoot-observability.mjs <harness-root>'); process.exit(1) }
const owned = JSON.parse(readFileSync(path.join(root, 'owned.json'), 'utf8'))
const url = `http://127.0.0.1:${owned.ports.web}/?token=${new URL(readFileSync(path.join(root, 'web.log'), 'utf8').match(/dsh web: (\S+)/)?.[1] ?? '', 'http://x').searchParams.get('token') ?? ''}`
// The web.log line already carries the token query; rebuild from it directly.
const entry = readFileSync(path.join(root, 'web.log'), 'utf8').match(/dsh web: (\S+)/)?.[1]
if (entry === undefined) { console.log('no dsh web URL in web.log'); process.exit(1) }

const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
const consoleErrors = []
page.on('pageerror', (error) => consoleErrors.push(`pageerror: ${error.message}`))
page.on('console', (message) => { if (message.type() === 'error' || message.type() === 'warning') consoleErrors.push(`${message.type()}: ${message.text().slice(0, 200)}`) })

await page.goto(entry, { waitUntil: 'load', timeout: 30_000 })
await page.waitForTimeout(3000)
// Module-loader registry: did the observability module materialize and apply?
const moduleState = await page.evaluate(`(() => {
  const loader = window.__ModuleLoader__
  const resources = performance.getEntriesByType('resource').map(r => r.name).filter(n => n.includes('axioren') || n.includes('jev-hub'))
  const pending = loader !== undefined && Array.isArray(loader.pendingQueue) ? loader.pendingQueue.length : null
  return { resources, pendingCount: pending }
})()`)
console.log('MODULE_STATE', JSON.stringify(moduleState, null, 1))
const shot = (name) => page.screenshot({ path: path.join(root, name) })

// Dismiss the preview notice if it mounts.
const notice = page.getByRole('dialog', { name: 'Preview Notice' })
if (await notice.count() > 0) {
  const ack = notice.getByRole('button', { name: 'Continue' })
  await (await ack.count() > 0 ? ack : notice.getByRole('button').last()).click().catch(() => {})
  await page.waitForTimeout(800)
}

// Open the AXIOREN workspace from the sidebar entry.
const axio = page.getByRole('button', { name: /AXIOREN/ }).first()
await axio.click({ timeout: 15_000 })
await page.locator('[data-axio-workspace]').waitFor({ timeout: 15_000 })
await shot('axioren-workspace-on.png')

// Find the Observability sidebar entry: probe by accessible name, then by any
// button whose text mentions observ (case-insensitive) as a fallback.
let opened = false
for (const namePattern of [/^Observability$/i, /Observability/i, /可观测性/]) {
  const candidate = page.getByRole('button', { name: namePattern }).first()
  if (await candidate.count() > 0) {
    await candidate.click({ timeout: 10_000 }).catch(() => {})
    opened = await page.locator('.axioren-dashboard').count() > 0
    if (opened) break
  }
}
if (!opened) {
  // Last resort: list every button label so the real entry name is visible.
  const labels = await page.locator('button').evaluateAll(nodes => nodes.map(n => n.textContent?.trim()).filter(t => t && t.length > 0).slice(0, 60))
  console.log('OBSERVABILITY_ENTRY_NOT_FOUND; buttons:', JSON.stringify(labels))
  await shot('axioren-observability-missing.png')
} else {
  await page.waitForTimeout(1500)
  await page.emulateMedia({ colorScheme: 'light' })
  await page.waitForTimeout(400)
  await shot('axioren-observability-light.png')
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.waitForTimeout(400)
  await shot('axioren-observability-dark.png')
  console.log('OBSERVABILITY_DASHBOARD_RENDERED')
}

console.log('CONSOLE_ERRORS', JSON.stringify(consoleErrors.slice(-6)))
await browser.close()
