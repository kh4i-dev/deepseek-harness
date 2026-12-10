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
await page.locator('[aria-label="Open right sidebar"]').first().click({ timeout: 10_000, force: true }).catch(async () => {
  await page.keyboard.press('Control+Shift+B')
  await page.waitForTimeout(1200)
})
await page.waitForTimeout(1500)
const state = await page.evaluate(`(() => {
  const panels = [...document.querySelectorAll('[data-sidebar-right-session]')]
  const open = panels.find(p => p.getAttribute('data-sidebar-right-open') === 'true')
  const buttons = open !== undefined ? [...open.querySelectorAll('button')].map(b => (b.textContent ?? '').trim().slice(0, 30) || b.getAttribute('aria-label')).slice(0, 25) : []
  return { openW: open !== undefined ? Math.round(open.getBoundingClientRect().width) : null, buttons }
})()`)
console.log('AFTER_EXPAND', JSON.stringify(state, null, 1).slice(0, 1400))
await page.screenshot({ path: `${root}/after-expand.png` })
await browser.close()
