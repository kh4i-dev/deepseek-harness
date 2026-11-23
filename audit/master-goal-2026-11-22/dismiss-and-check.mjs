// Dismiss the Preview Notice, check the Observability tab, screenshot.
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
await page.goto(url, { waitUntil: 'domcontentloaded' })
await wait(15_000)
// Dismiss dialog (retry đến khi biến mất).
for (let i = 0; i < 12; i += 1) {
  const dialog = page.getByRole('dialog', { name: 'Preview Notice' })
  if (!(await dialog.isVisible().catch(() => false))) break
  await dialog.getByRole('button', { name: 'Continue', exact: true }).click().catch(() => {})
  await wait(1200)
}
// Vào workspace.
const wsButton = page.getByRole('button', { name: 'AXIOREN Orchestrate', exact: true })
if (await wsButton.count()) await wsButton.click({ timeout: 5000 }).catch(() => {})
await wait(4000)
// Check tab Observability.
const tabCheck = await page.evaluate(() => {
  const buttons = [...document.querySelectorAll('button')].map(b => b.getAttribute('aria-label') ?? b.textContent.trim()).filter(l => l && (l.toLowerCase().includes('axioren') || l.toLowerCase().includes('observab')))
  return { buttons: buttons.slice(0, 6) }
})
console.log('TAB CHECK:', JSON.stringify(tabCheck))
// Mở tab nếu có.
const obs = page.getByRole('button', { name: /observability/i }).first()
if (await obs.count()) { await obs.click({ timeout: 5000 }).catch(() => {}); await wait(3000) }
await page.screenshot({ path: path.join(repo, 'audit/master-goal-2026-11-22/dashboard-evidence2.png') })
console.log('screenshot2 saved')
await browser.close()
harness.kill()
process.exit(0)
