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
await page.waitForTimeout(800)

const state = await page.evaluate(`(() => {
  const panel = document.querySelector('[data-sidebar-right-session]')
  if (panel === null) return { panel: null }
  const r = panel.getBoundingClientRect()
  return {
    session: panel.getAttribute('data-sidebar-right-session'),
    open: panel.getAttribute('data-sidebar-right-open'),
    mode: panel.getAttribute('data-sidebar-right-panel'),
    ariaHidden: panel.getAttribute('aria-hidden'),
    rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
    newTabVisible: (() => { const b = document.querySelector('[aria-label="New tab"]'); if (b === null) return null; const br = b.getBoundingClientRect(); return { w: Math.round(br.width), h: Math.round(br.height) } })(),
  }
})()`)
console.log('PANEL_STATE', JSON.stringify(state, null, 1))
await browser.close()
