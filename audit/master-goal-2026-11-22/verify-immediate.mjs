// Verify: the immediately flag makes the client bundle load and the tab register.
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
const repo = path.resolve(import.meta.dirname, '../..')
const { chromium } = createRequire(path.join(repo, 'apps/web/package.json'))('playwright')
const harness = spawn(process.execPath, [path.join(repo, 'audit/gate35-closeout/boot-profile.mjs')], {
  cwd: repo, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, AXIO_HARNESS_OBSERVABILITY: '1', AXIO_NIM_KEY: process.env.AXIO_NIM_KEY ?? '' },
})
let scratchRoot = null
harness.stdout.on('data', c => { const m = /ROOT (.+)/.exec(String(c)); if (m) scratchRoot = m[1].trim() })
const wait = ms => new Promise(r => setTimeout(r, ms))
let url = null
for (let i = 0; i < 90 && !url; i++) {
  if (scratchRoot) {
    const p = path.join(scratchRoot, 'web.log')
    if (fs.existsSync(p)) { const m = /dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/.exec(fs.readFileSync(p, 'utf8')); if (m) url = m[1] }
  }
  await wait(500)
}
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1680, height: 1000 } })
const consoleLines = []
page.on('console', msg => { consoleLines.push(`[${msg.type()}] ${msg.text().slice(0, 200)}`) })
page.on('pageerror', err => { consoleLines.push(`[PAGEERROR] ${String(err).slice(0, 300)}`) })
await page.goto(url, { waitUntil: 'domcontentloaded' })
await wait(20_000)
// 1. Bundle fetch check.
const resources = await page.evaluate(() => performance.getEntriesByType('resource').filter(e => e.name.includes('axioren-observability')).map(e => e.name.slice(-70)))
console.log('AXIOREN CLIENT RESOURCES:', JSON.stringify(resources))
// 2. Dismiss dialog + mở workspace.
for (let i = 0; i < 12; i += 1) {
  const dialog = page.getByRole('dialog', { name: 'Preview Notice' })
  if (!(await dialog.isVisible().catch(() => false))) break
  await dialog.getByRole('button', { name: 'Continue', exact: true }).click().catch(() => {})
  await wait(1200)
}
const wsButton = page.getByRole('button', { name: 'AXIOREN Orchestrate', exact: true })
if (await wsButton.count()) await wsButton.click({ timeout: 5000 }).catch(() => {})
await wait(4000)
// 3. Tab check TOÀN CỘ (mọi button/tab có liên quan obs).
const tabCheck = await page.evaluate(() => {
  const els = [...document.querySelectorAll('button, [role="tab"]')]
  const matches = els.map(el => ({ aria: el.getAttribute('aria-label'), text: (el.textContent ?? '').trim().slice(0, 30) })).filter(e => ((e.aria ?? '') + (e.text ?? '')).toLowerCase().match(/axioren|observab/))
  return { matches: matches.slice(0, 8), consoleErrorCount: 0 }
})
console.log('TAB CHECK:', JSON.stringify(tabCheck))
// 4. Screenshot.
await page.screenshot({ path: path.join(repo, 'audit/master-goal-2026-11-22/immediate-verify.png') })
console.log('CONSOLE ERRORS:', JSON.stringify(consoleLines.filter(l => l.startsWith('[PAGEERROR]') || l.includes('[error]')).slice(0, 8)))
console.log('screenshot saved')
await browser.close()
harness.kill()
process.exit(0)
