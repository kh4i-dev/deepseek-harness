import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
const require = createRequire(new URL('../../apps/web/package.json', import.meta.url))
const { chromium } = require('playwright')

const root = process.argv[2]
const url = readFileSync(`${root}/web.log`, 'utf8').match(/dsh web: (\S+)/)[1]

// reducedMotion: 'reduce' disables CSS animations/transitions app-wide.
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
await page.goto(url, { waitUntil: 'load', timeout: 30_000 })
await page.waitForTimeout(2200)

// What animates on the Open-sidebar button?
const anim = await page.evaluate(`(() => {
  const btn = document.querySelector('[aria-label="Open right sidebar"]')
  if (btn === null) return { found: false }
  const r1 = btn.getBoundingClientRect()
  const animations = btn.getAnimations({ subtree: true }).map(a => ({ state: a.playState, target: a.effect?.target?.tagName ?? null }))
  const r2 = btn.getBoundingClientRect()
  return { found: true, stable: r1.x === r2.x && r1.y === r2.y, animations: animations.slice(0, 5) }
})()`)
console.log('ANIM_PROBE', JSON.stringify(anim))

// With reduced motion the button should now be stable — click it.
const hit = await page.evaluate(`(() => {
  const btn = document.querySelector('[aria-label="Open right sidebar"]')
  const r = btn.getBoundingClientRect()
  const el = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
  return { isButton: el === btn || btn.contains(el), at: el ? { tag: el.tagName, cls: String(el.className).slice(0, 60) } : null }
})()`)
console.log('HIT_TEST', JSON.stringify(hit))
await page.locator('[aria-label="Open right sidebar"]').first().click({ timeout: 8000, force: hit.isButton === false })
await page.waitForTimeout(1000)
const openState = await page.evaluate(`(() => [...document.querySelectorAll('[data-sidebar-right-session]')].map(p => ({ open: p.getAttribute('data-sidebar-right-open'), w: Math.round(p.getBoundingClientRect().width) })))()`)
console.log('AFTER_OPEN', JSON.stringify(openState))

const addTab = page.locator('[aria-label="New tab"]').first()
if (await addTab.isVisible()) {
  await addTab.click({ timeout: 8000 })
  await page.waitForTimeout(1000)
  const capsule = page.locator('button', { hasText: /Observability/i }).first()
  console.log('CAPSULE', await capsule.count())
  if (await capsule.count() > 0) {
    await capsule.click({ timeout: 8000 })
    await page.locator('.axioren-dashboard').first().waitFor({ timeout: 15_000 })
    console.log('DASHBOARD_OPEN')
    await page.emulateMedia({ colorScheme: 'light' })
    await page.waitForTimeout(300)
    await page.screenshot({ path: `${root}/axioren-observability-light.png` })
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.waitForTimeout(300)
    await page.screenshot({ path: `${root}/axioren-observability-dark.png` })
    console.log('SCREENSHOTS_SAVED')
  }
}
await browser.close()
