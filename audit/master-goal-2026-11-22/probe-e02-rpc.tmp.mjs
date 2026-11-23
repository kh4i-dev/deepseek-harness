// P4 E02 decisive probe: live goal → rpc spans.list cho session của task đó.
// Nếu spans trả về với session khớp ⇒ service ĐÃ quan sát live execution
// (E02) bất kể client UI registration; correlation khớp sessionId (E03).
import fs from 'node:fs'
import os from 'node:os'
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
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } })
await page.goto(url, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(20_000)
for (let count = 0; count < 40; count += 1) {
  const dialog = page.getByRole('dialog', { name: 'Preview Notice' })
  if (await dialog.isVisible().catch(() => false)) { await dialog.getByRole('button', { name: 'Continue', exact: true }).click(); break }
  await page.waitForTimeout(250)
}
await page.locator('[data-axio-workspace]').waitFor({ timeout: 60_000 }).catch(() => {})
for (let ackRetry = 0; ackRetry < 10; ackRetry += 1) {
  const dialog = page.getByRole('dialog', { name: 'Preview Notice' })
  if (!(await dialog.isVisible().catch(() => false))) break
  await dialog.getByRole('button', { name: 'Continue', exact: true }).click().catch(() => {})
  await page.waitForTimeout(1000)
}
let tabClicked = false
for (let attempt = 0; attempt < 5 && !tabClicked; attempt += 1) {
  tabClicked = await page.locator('[data-axio-ws-tab="work"]').click({ timeout: 5000 }).then(() => true).catch(() => false)
  if (!tabClicked) await page.waitForTimeout(2000)
}
if (!tabClicked) throw new Error('work tab never clickable')
await page.locator('[data-axio-goal-complexity]').selectOption('focused')
const marker = `e02${Date.now().toString(36)}`
await page.locator('[data-axio-goal-text]').fill(`E02 rpc probe ${marker}`)
await page.locator('[data-axio-goal-artifact]').fill(`e02-${marker}.md`)
await page.locator('[data-axio-goal-create]').click()
await page.locator('[data-axio-goal-ack="ok"]').waitFor({ timeout: 30_000 })
const ackText = await page.locator('[data-axio-goal-ack="ok"]').textContent()
const goalId = /axio-goal-[\w-]+/.exec(ackText ?? '')?.[0] ?? null
console.log('goal:', goalId)
const deadline = Date.now() + 180_000
let verdict = null
while (Date.now() < deadline) {
  verdict = await page.evaluate(async (id) => {
    const body = await (await fetch('/axio-bridge/orchestration', { cache: 'no-store', credentials: 'same-origin' })).json()
    return body.projection?.goals?.find(g => g.goalId === id)?.verdict ?? null
  }, goalId)
  if (verdict === 'verified' || verdict === 'failed' || verdict === 'blocked') break
  await new Promise(r => setTimeout(r, 2000))
}
console.log('verdict:', verdict)
// E03 data plane: sessionId của task từ Graph V2 payload.
const graph = await page.evaluate(async () => (await fetch('/axio-bridge/orchestration', { cache: 'no-store', credentials: 'same-origin' })).json().then(b => b.graphV2))
const taskEntry = Object.entries(graph.tasks ?? {}).find(([id]) => id.startsWith(`axio-${goalId}`))
const sessionId = taskEntry?.[1]?.sessionId ?? null
console.log('task sessionId (Graph V2):', sessionId)
if (sessionId === null) { console.log('RESULT: no native session for this task type — cannot probe rpc'); process.exit(1) }
// E02 decisive: gọi rpc spans.list cho session đó qua wire HTTP chuẩn.
const rpcResult = await page.evaluate(async (sid) => {
  const rpcId = crypto.randomUUID()
  const response = await fetch('/axioren-observability/spans.list', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify({ type: 'client-request', rpcId, method: 'spans.list', payload: { sessionId: sid, sinceSeq: -1 } }),
  })
  const body = await response.json().catch(() => null)
  return { status: response.status, body: body === null ? 'unparseable' : body }
}, sessionId)
console.log('RPC status:', rpcResult.status)
const result = rpcResult.body
if (result && typeof result === 'object' && 'result' in result) {
  const spans = result.result?.spans ?? []
  console.log('SPANS:', JSON.stringify(spans.slice(0, 3), null, 1))
  console.log('SPAN COUNT:', spans.length)
  console.log('E02:', spans.length > 0 ? 'PASS — observability holds spans of the live execution' : 'FAIL — no spans for the live session')
  console.log('E03:', spans.every(s => s.sessionId === sessionId) ? 'session correlation consistent' : 'session id mismatch')
} else {
  console.log('RPC BODY:', JSON.stringify(result).slice(0, 300))
}
await page.screenshot({ path: path.join(repo, 'audit/master-goal-2026-11-22/e02-rpc-probe.png') })
await browser.close()
harness.kill()
