// Dashboard evidence v2: goal via API, reload for the client, check the tab, screenshot.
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
// LẦN 1: goal qua command API trực tiếp (tránh UI flakiness).
await page.goto(url, { waitUntil: 'domcontentloaded' })
await wait(15_000)
const goalCreated = await page.evaluate(async () => {
  const response = await fetch('/axio-bridge/command', {
    method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin',
    body: JSON.stringify({ type: 'goal.create', payload: { text: 'dashboard evidence goal', complexity: 'focused', artifact: 'e16-dash.md' } }),
  })
  return response.status
})
console.log('goal create via api:', goalCreated)
await wait(120_000)
// RELOAD — client load qua boot wire.
await page.reload({ waitUntil: 'domcontentloaded' })
await wait(20_000)
const tabCheck = await page.evaluate(() => {
  const text = document.body.innerText
  const buttons = [...document.querySelectorAll('button')].map(b => b.getAttribute('aria-label') ?? b.textContent.trim()).filter(l => l && (l.toLowerCase().includes('axioren') || l.toLowerCase().includes('observab')))
  return { buttons: buttons.slice(0, 5), hasObs: /observability/i.test(text) }
})
console.log('TAB CHECK:', JSON.stringify(tabCheck))
const obsButton = page.getByRole('button', { name: /observability/i }).first()
if (await obsButton.count()) {
  await obsButton.click({ timeout: 5000 }).catch(() => {})
  await wait(3000)
}
await page.screenshot({ path: path.join(repo, 'audit/master-goal-2026-11-22/dashboard-evidence.png') })
console.log('screenshot saved')
await browser.close()
harness.kill()
process.exit(0)
