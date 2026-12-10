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
await page.getByRole('button', { name: 'AXIOREN Orchestrate' }).first().click()
await page.waitForTimeout(1200)

const buttons = await page.evaluate(`(() => {
  const out = []
  for (const el of document.querySelectorAll('[aria-label="New tab"]')) {
    const r = el.getBoundingClientRect()
    const style = getComputedStyle(el)
    out.push({
      visible: r.width > 0 && r.height > 0 && style.visibility !== 'hidden' && style.display !== 'none',
      rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
      display: style.display,
    })
  }
  return out
})()`)
console.log('NEWTABS', JSON.stringify(buttons, null, 1))
await browser.close()
