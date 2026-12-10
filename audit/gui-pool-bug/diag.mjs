import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const repo = path.resolve(import.meta.dirname, '../..')
const { chromium } = createRequire(path.join(repo, 'apps/web/package.json'))('playwright')

const BASE = 'http://127.0.0.1:3081'
const TOKEN = process.argv[2] ?? ''
const SHOTS = 'C:/Users/My PC/AppData/Local/Temp/opencode/axio-gui-shots'
fs.mkdirSync(SHOTS, { recursive: true })

const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1500, height: 900 } })
page.setDefaultTimeout(8000)
const errs = []
page.on('pageerror', (e) => errs.push(`pageerror: ${e.message}`))
page.on('console', (m) => { if (m.type() === 'error') errs.push(`console: ${m.text()}`) })

await page.goto(`${BASE}/?token=${TOKEN}`, { waitUntil: 'domcontentloaded' })
await page.locator('[data-composer-input]').first().waitFor({ state: 'visible', timeout: 30000 })
await page.waitForTimeout(1500)
await page.screenshot({ path: `${SHOTS}/D1-home.png` })

const probe = async (label) => {
  const info = await page.evaluate(() => {
    const out = {}
    const tb = document.querySelector('[data-axio-inline-toolbar]')
    out.toolbarCount = document.querySelectorAll('[data-axio-inline-toolbar]').length
    if (tb) {
      const r = tb.getBoundingClientRect()
      const cs = getComputedStyle(tb)
      out.toolbar = {
        rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
        display: cs.display, visibility: cs.visibility, opacity: cs.opacity,
        pointerEvents: cs.pointerEvents, position: cs.position, zIndex: cs.zIndex,
      }
      const cx = r.x + r.width / 2, cy = r.y + r.height / 2
      const at = document.elementFromPoint(cx, cy)
      out.toolbar.elementAtCenter = at ? `${at.tagName}.${at.className}`.slice(0, 120) : null
    }
    const ci = document.querySelector('[data-composer-input][contenteditable="true"]')
    out.composerInputCount = document.querySelectorAll('[data-composer-input][contenteditable="true"]').length
    if (ci) {
      const r = ci.getBoundingClientRect()
      const cs = getComputedStyle(ci)
      out.composer = {
        rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
        display: cs.display, visibility: cs.visibility, opacity: cs.opacity, pointerEvents: cs.pointerEvents,
      }
      const at = document.elementFromPoint(r.x + 10, r.y + 10)
      out.composer.elementAt = at ? `${at.tagName}.${at.className}`.slice(0, 120) : null
    }
    out.dialogs = [...document.querySelectorAll('[role="dialog"], [aria-modal="true"]')].map((d) => {
      const r = d.getBoundingClientRect()
      return { cls: String(d.className).slice(0, 80), w: Math.round(r.width), h: Math.round(r.height), text: (d.textContent ?? '').trim().slice(0, 80) }
    })
    out.backdrops = [...document.querySelectorAll('[class*="backdrop"], [class*="overlay"], [class*="mask"]')]
      .map((d) => { const cs = getComputedStyle(d); const r = d.getBoundingClientRect(); return { cls: String(d.className).slice(0, 70), display: cs.display, z: cs.zIndex, w: Math.round(r.width), h: Math.round(r.height) } })
      .filter((x) => x.w > 200 && x.h > 200)
    out.bodyClass = document.body.className.slice(0, 200)
    out.htmlDataset = { ...document.documentElement.dataset }
    return out
  })
  console.log(`\n=== ${label} ===`)
  console.log(JSON.stringify(info, null, 2))
}

await probe('D1 HOME (sau boot)')

// Click New Session (nếu có) rồi probe lại
const ns = page.getByRole('button', { name: 'New session', exact: true }).filter({ hasText: 'New Session' }).first()
if (await ns.count() > 0) {
  console.log('\n> click New Session')
  await ns.click({ force: true })
  await page.waitForTimeout(1500)
  await page.screenshot({ path: `${SHOTS}/D2-after-new-session.png` })
  await probe('D2 SAU New Session')
}

// Thử click trực tiếp vào toolbar bằng JS (bỏ qua overlay) để xem state
const jsClick = await page.evaluate(() => {
  const b = document.querySelector('[data-axio-orchestrate-toggle]')
  if (!b) return 'no toggle button'
  b.click()
  return 'clicked via JS'
})
console.log(`\n> JS click swarm toggle: ${jsClick}`)
await page.waitForTimeout(1200)
await page.screenshot({ path: `${SHOTS}/D3-after-js-swarm.png` })
await probe('D3 SAU JS click Swarm toggle')

console.log('\nERRORS:', errs.length ? errs.slice(0, 8) : 'none')
await browser.close()
