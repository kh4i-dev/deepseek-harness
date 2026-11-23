// THE dashboard evidence: boot, run a goal, reload (client loads), check the
// observability tab, screenshot the dashboard with live spans.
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
const url = await (async () => { for (let i = 0; i < 90; i++) { if (scratchRoot) { const p = path.join(scratchRoot, 'web.log'); if (fs.existsSync(p)) { const m = /dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/.exec(fs.readFileSync(p, 'utf8')); if (m) return m[1] } } await new Promise(r => setTimeout(r, 500)) } throw new Error('no web url') })()
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1680, height: 1000 } })
// CHẠY GOAL TRƯỚC (trên page đầu — client chưa load, chỉ cần goal chạy).
await page.goto(url, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(15_000)
for (let count = 0; count < 16; count += 1) {
  const dialog = page.getByRole('dialog', { name: 'Preview Notice' })
  if (await dialog.isVisible().catch(() => false)) { await dialog.getByRole('button', { name: 'Continue', exact: true }).click(); break }
  await page.waitForTimeout(250)
}
await page.locator('[data-axio-workspace]').waitFor({ timeout: 60_000 }).catch(() => {})
let clicked = false
for (let attempt = 0; attempt < 5 && !clicked; attempt += 1) {
  clicked = await page.locator('[data-axio-ws-tab="work"]').click({ timeout: 5000 }).then(() => true).catch(() => false)
  if (!clicked) await page.waitForTimeout(2000)
}
let selected = false
for (let attempt = 0; attempt < 6 && !selected; attempt += 1) {
  selected = await page.locator('[data-axio-goal-complexity]').selectOption('focused', { timeout: 5000 }).then(() => true).catch(() => false)
  if (!selected) await page.waitForTimeout(2000)
}
const marker = `e16${Date.now().toString(36)}`
await page.locator('[data-axio-goal-text]').fill(`dashboard evidence ${marker}`)
await page.locator('[data-axio-goal-artifact]').fill(`e16-${marker}.md`)
await page.locator('[data-axio-goal-create]').click()
await page.locator('[data-axio-goal-ack="ok"]').waitFor({ timeout: 30_000 })
const ackText = await page.locator('[data-axio-goal-ack="ok"]').textContent()
const goalId = /axio-goal-[\w-]+/.exec(ackText ?? '')?.[0] ?? null
console.log('goal:', goalId)
const deadline = Date.now() + 180_000
let verdict = null
while (Date.now() < deadline) {
  verdict = await page.evaluate(async (id) => (await (await fetch('/axio-bridge/orchestration', { cache: 'no-store', credentials: 'same-origin' })).json()).projection?.goals?.find(g => g.goalId === id)?.verdict ?? null, goalId)
  if (verdict === 'verified' || verdict === 'failed' || verdict === 'blocked') break
  await new Promise(r => setTimeout(r, 2000))
}
console.log('verdict:', verdict)
// RELOAD — client giờ load qua boot wire (spans đã trong memory retention).
await page.reload({ waitUntil: 'domcontentloaded' })
await page.waitForTimeout(18_000)
// Acknowledge dialog nếu lại xuất hiện.
for (let count = 0; count < 10; count += 1) {
  const dialog = page.getByRole('dialog', { name: 'Preview Notice' })
  if (!(await dialog.isVisible().catch(() => false))) break
  await dialog.getByRole('button', { name: 'Continue', exact: true }).click().catch(() => {})
  await page.waitForTimeout(500)
}
// Check: tab Observability trong UI (sidebar right tab registration).
const tabCheck = await page.evaluate(() => {
  const text = document.body.innerText
  const buttons = [...document.querySelectorAll('button')].map(b => b.getAttribute('aria-label') ?? b.textContent.trim()).filter(l => l && (l.toLowerCase().includes('axioren') || l.toLowerCase().includes('observab')))
  return { hasAxiorenButtons: buttons.slice(0, 5), bodyHasObservability: /observability|observab/i.test(text) }
})
console.log('TAB CHECK:', JSON.stringify(tabCheck))
// Mở tab Observability nếu có, rồi screenshot.
const obsButton = page.getByRole('button', { name: /observability/i }).first()
if (await obsButton.count()) {
  await obsButton.click({ timeout: 5000 }).catch(() => {})
  await page.waitForTimeout(3000)
}
await page.screenshot({ path: path.join(repo, 'audit/master-goal-2026-11-22/dashboard-evidence.png'), fullPage: false })
console.log('screenshot saved')
await browser.close()
harness.kill()
process.exit(0)
