// Probe the running AXIOREN web host: what is mounted, which selectors exist.
import { createRequire } from 'node:module'
import path from 'node:path'

const repo = path.resolve(import.meta.dirname, '../..')
const url = process.argv[2]
if (!url) throw new Error('usage: node probe.mjs <url>')

const { chromium } = createRequire(path.join(repo, 'apps/web/package.json'))('playwright')
const browser = await chromium.launch({ headless: process.env.AXIO_HEADLESS !== '0' })
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } })
const errors = []
page.on('pageerror', e => errors.push('pageerror: ' + e.message))
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()) })
await page.goto(url, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(4000)

// Dismiss the preview notice if it is up.
const notice = page.getByRole('dialog', { name: 'Preview Notice' })
if (await notice.isVisible().catch(() => false)) {
  const cont = notice.getByRole('button', { name: 'Continue' })
  if (await cont.count() > 0) await cont.first().click()
  else await notice.getByRole('button').first().click()
  await page.waitForTimeout(1500)
}

// Open the Orchestrate workspace panel from the sidebar panel list.
if (!await page.locator('[data-axio-workspace]').count()) {
  const entry = page.getByText('AXIOREN Orchestrate', { exact: true }).first()
  console.log('sidebar entry count:', await entry.count())
  if (await entry.count() > 0) await entry.click()
  else console.log('sidebar buttons:', await page.locator('button').allInnerTexts())
  await page.waitForTimeout(3000)
}

const probes = [
  '[data-axio-workspace]',
  '[data-axio-ws-tab]',
  '[data-axio-ws-tab="apps"]',
  '[data-axio-ws-tab="board"]',
  '[data-axio-ws-tab="review"]',
  '[data-axio-ws-inspector]',
  '[data-axio-inspector-overview]',
  '[data-axio-executor-card]',
  '[data-axio-goal]',
  '[data-axio-review-task]',
  '[data-axio-detail]',
  '[data-axio-inspector-goal]',
  '[data-axio-task-open]',
]
for (const sel of probes) {
  let n = -1
  try { n = await page.locator(sel).count() } catch (e) { n = 'ERR ' + e.message.slice(0, 80) }
  console.log(sel.padEnd(36), n)
}
const ws = await page.locator('[data-axio-workspace]').count()
const tabs = await page.locator('[data-axio-ws-tab]').count()
const inspector = await page.locator('[data-axio-inspector-overview]').count()
console.log('workspace mounted:', !!ws, '| tabs visible:', tabs, '| inspector overview:', !!inspector)
console.log('title:', await page.title())
console.log('body text head:', (await page.locator('body').innerText()).slice(0, 600).replace(/\n+/g, ' | '))
if (errors.length === 0) { console.log('no errors') } else { console.log('errors:', errors.slice(0, 10)) }
await page.screenshot({ path: path.join(repo, 'audit/ui-redesign/after-context/probe-opened.png'), fullPage: false })
console.log('PROBE DONE')
await browser.close()
