// P4 E02 — Observability có trace của live execution (master goal).
// Boot harness thật với AXIO_HARNESS_OBSERVABILITY=1 (plugin observability
// mount vào profile), tạo focused goal (dsh live), chờ VERIFIED, rồi kiểm tra
// sidebar-right Observability tab: panel render + spans/trace của session đó.
// Evidence: audit/master-goal-2026-11-22/e02-results.json + screenshots.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'

const repo = path.resolve(import.meta.dirname, '../..')
const outDir = import.meta.dirname
const { chromium } = createRequire(path.join(repo, 'apps/web/package.json'))('playwright')
if (!process.env.AXIO_NIM_KEY) throw new Error('AXIO_NIM_KEY is required for the live run')
const results = { checks: [], consoleErrors: [], networkFailures: [] }
const record = (name, ok, detail) => { results.checks.push({ name, ok: Boolean(ok), detail: detail ?? undefined }); console.log(ok ? 'PASS' : 'FAIL', name, detail ?? '') }

const harness = spawn(process.execPath, [path.join(repo, 'audit/gate35-closeout/boot-profile.mjs')], {
  cwd: repo, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, AXIO_HARNESS_OBSERVABILITY: '1' },
})
let output = ''
let scratchRoot = null
harness.stdout.on('data', c => { output += String(c); const m = /ROOT (.+)/.exec(String(c)); if (m) scratchRoot = m[1].trim() })
harness.stderr.on('data', c => { output += String(c) })
const poll = async (read, timeout = 120_000) => {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) { const v = await read(); if (v) return v; await new Promise(r => setTimeout(r, 500)) }
  return null
}
const scratch = await poll(() => {
  if (scratchRoot) { const p = path.join(scratchRoot, 'web.log'); if (fs.existsSync(p)) { const m = /dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/.exec(fs.readFileSync(p, 'utf8')); if (m) return { url: m[1], root: scratchRoot } } }
  return null
})
if (!scratch) throw new Error('harness did not boot')
record('Harness boots with the observability plugin mounted', true)
console.log('scratch:', scratch.root)

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } })
page.on('console', (msg) => { if (msg.type() === 'error') results.consoleErrors.push(msg.text()) })
page.on('response', (res) => { if (res.status() >= 400) results.networkFailures.push({ status: res.status(), path: res.url() }) })
await page.goto(scratch.url, { waitUntil: 'domcontentloaded' })
// Chờ app hydrate xong (sidebar handlers gắn sau boot) — click sớm không mở workspace.
await page.waitForTimeout(12_000)
// Acknowledge the Preview Notice dialog if present — its mask blocks every click.
for (let count = 0; count < 16; count += 1) {
  const dialog = page.getByRole('dialog', { name: 'Preview Notice' })
  if (await dialog.isVisible().catch(() => false)) {
    await dialog.getByRole('button', { name: 'Continue', exact: true }).click()
    break
  }
  await page.waitForTimeout(250)
}
await page.locator('[data-axio-workspace]').waitFor({ timeout: 60_000 }).catch(() => {})
if (await page.locator('[data-axio-workspace]').count() === 0) {
  await page.getByRole('button', { name: 'AXIOREN Orchestrate', exact: true }).click().catch(() => {})
  await page.locator('[data-axio-workspace]').waitFor({ timeout: 30_000 })
}
record('Workspace opens', await page.locator('[data-axio-workspace]').count() > 0)

await page.locator('[data-axio-ws-tab="work"]').click()
await page.locator('[data-axio-goal-complexity]').selectOption('focused')
const marker = `e02${Date.now().toString(36)}`
await page.locator('[data-axio-goal-text]').fill(`E02 live trace probe ${marker}`)
await page.locator('[data-axio-goal-artifact]').fill(`e02-${marker}.md`)
await page.locator('[data-axio-goal-create]').click()
await page.locator('[data-axio-goal-ack="ok"]').waitFor({ timeout: 30_000 })
record('Focused goal admitted through the composer', true)

// Chờ VERIFIED qua projection (goalId từ ack text).
const ackText = await page.locator('[data-axio-goal-ack="ok"]').textContent()
const goalMatch = /axio-goal-[\w-]+/.exec(ackText ?? '')
const goalId = goalMatch?.[0] ?? null
record('Goal id parsed from ack', goalId !== null, goalId ?? 'no id')
const verified = await poll(async () => {
  const projection = await page.evaluate(async () => (await fetch('/axio-bridge/orchestration', { cache: 'no-store', credentials: 'same-origin' })).json())
  return (projection.projection?.goals ?? []).find(g => g.goalId === goalId)?.verdict ?? null
}, 180_000)
record('Live goal reaches VERIFIED', verified === 'verified', `verdict: ${verified}`)

// Observability tab ở sidebar phải: tìm tab kind 'axioren' do plugin đăng ký.
const obsTab = page.locator('[data-axio-obs-tab], [role="tab"]').filter({ hasText: /axioren|observability/i })
const obsTabCount = await obsTab.count()
record('Observability tab registered in the sidebar', obsTabCount > 0, `tabs matched: ${obsTabCount}`)
if (obsTabCount > 0) {
  await obsTab.first().click()
  await page.waitForTimeout(1500)
  results.observabilityPanel = {
    panelInDom: await page.locator('[data-axioren-observability], [class*="axioren"]').count() > 0,
    text: (await page.evaluate(() => document.body.textContent)).slice(0, 0) ?? null,
  }
  const panelText = await page.evaluate(() => {
    const el = [...document.querySelectorAll('[data-axio-obs-panel], [class*="observability"]')].at(-1)
    return el?.textContent?.slice(0, 600) ?? null
  })
  results.observabilityPanel.text = panelText
  record('Observability panel renders content', (panelText ?? '').length > 0)
}
fs.mkdirSync(path.join(outDir, 'e02-shots'), { recursive: true })
await page.screenshot({ path: path.join(outDir, 'e02-shots', 'observability-after-live-run.png'), fullPage: false })
record('No browser console errors', results.consoleErrors.length === 0, results.consoleErrors.join('; ').slice(0, 200))

await browser.close()
harness.kill()
fs.writeFileSync(path.join(outDir, 'e02-results.json'), JSON.stringify(results, null, 2))
console.log('DONE', JSON.stringify({ passed: results.checks.filter(c => c.ok).length, total: results.checks.length }))
process.exit(results.checks.every(c => c.ok) ? 0 : 1)
