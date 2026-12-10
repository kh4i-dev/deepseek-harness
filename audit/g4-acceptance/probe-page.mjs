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

const dump = async (label) => {
  const buttons = await page.locator('button').evaluateAll(nodes => nodes.map(n => ({
    t: (n.textContent ?? '').trim().slice(0, 40),
    aria: n.getAttribute('aria-label'),
  })).filter(b => (b.t ?? '').length > 0 || (b.aria ?? '').length > 0).slice(0, 45))
  console.log(label, JSON.stringify(buttons, null, 0).slice(0, 2400))
  const dashboard = await page.locator('.axioren-dashboard').count()
  console.log(`${label}: axioren-dashboard count=${dashboard}`)
}

await dump('FRESH')
// Try opening the workspace and dumping again.
const axio = page.getByRole('button', { name: /AXIOREN/ }).first()
if (await axio.count() > 0) {
  await axio.click()
  await page.locator('[data-axio-workspace]').waitFor({ timeout: 15_000 }).catch(() => {})
  await page.waitForTimeout(1200)
  await dump('WORKSPACE')
}
// Look for the inspector pane and its strip controls.
const inspector = await page.locator('[data-axio-inspector-overview], [data-axio-inspector-section]').count()
console.log('inspector sections:', inspector)
await browser.close()
