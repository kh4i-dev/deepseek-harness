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
await page.getByRole('button', { name: /AXIOREN/ }).first().click({ timeout: 15_000 })
await page.locator('[data-axio-workspace]').waitFor({ timeout: 15_000 })
await page.waitForTimeout(1000)

const panels = await page.evaluate(`(() => {
  const panels = []
  for (const panel of document.querySelectorAll('[data-sidebar-right-session]')) {
    const r = panel.getBoundingClientRect()
    const tab = panel.querySelector('[aria-label="New tab"]')
    const tr = tab !== null ? tab.getBoundingClientRect() : null
    panels.push({
      session: panel.getAttribute('data-sidebar-right-session')?.slice(0, 20),
      open: panel.getAttribute('data-sidebar-right-open'),
      rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
      newTab: tr === null ? null : { w: Math.round(tr.width), h: Math.round(tr.height), x: Math.round(tr.x) },
    })
  }
  return panels
})()`)
console.log('PANELS', JSON.stringify(panels, null, 1))

// Click the OUTSIDE expander ('Open right sidebar' lives outside the collapsed
// panel, so it receives clicks even at zero panel width).
const toggle = page.locator('[aria-label="Open right sidebar"]').first()
if (await toggle.count() > 0) {
  await toggle.click({ timeout: 5000 }).catch((e) => console.log('TOGGLE_FAIL', e.message.slice(0, 100)))
  await page.waitForTimeout(900)
  const after = await page.evaluate(`(() => [...document.querySelectorAll('[data-sidebar-right-session]')].map(p => ({ open: p.getAttribute('data-sidebar-right-open'), w: Math.round(p.getBoundingClientRect().width) })))()`)
  console.log('AFTER_TOGGLE', JSON.stringify(after))
} else {
  console.log('NO_OPEN_TOGGLE')
}
await browser.close()
