// Dispatcher UI evidence: a REAL dispatcher goal (live NIM) ends on the board,
// the operator clicks the task and the detail shows the loop's real numbers.
// Asserts the DOM values before every capture (no byte-identical screenshots).
import { spawn, execFileSync } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const { chromium } = await import('file:///E:/Workspace/Projects/Axioren/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs')

const REPO = 'E:/Workspace/Projects/Axioren'
const OUT = join(REPO, 'audit/gate35-closeout/screenshots')
mkdirSync(OUT, { recursive: true })
const key = process.env.AXIO_NIM_KEY ?? null
if (!key) { console.log('SKIP: AXIO_NIM_KEY not provided'); process.exit(2) }

const startedAt = Date.now()
const harness = spawn(process.execPath, [join(REPO, 'audit/gate35-closeout/boot-profile.mjs')], {
  cwd: REPO, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  env: { ...process.env, AXIO_NIM_KEY: key },
})
let harnessOut = ''
harness.stdout.on('data', (d) => { harnessOut += String(d) })
harness.stderr.on('data', (d) => { harnessOut += String(d) })
let root = null
for (let i = 0; i < 120 && root === null; i += 1) {
  root = /^ROOT (.+)$/m.exec(harnessOut)?.[1] ?? null
  if (root === null) await new Promise((r) => setTimeout(r, 1000))
}
if (root === null) { console.log('no boot'); harness.kill(); process.exit(1) }
const owned = JSON.parse(fs.readFileSync(join(root, 'owned.json'), 'utf8'))
const bridgePort = owned.ports.bridge
// The page token (web.log) and the bridge API token (bridge-auth.json) are two
// different credentials; each appears once its own component is up.
let webUrl = null
for (let i = 0; i < 150 && webUrl === null; i += 1) {
  const log = join(root, 'web.log')
  webUrl = fs.existsSync(log) ? /dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/.exec(fs.readFileSync(log, 'utf8'))?.[1] ?? null : null
  if (webUrl === null) await new Promise((r) => setTimeout(r, 1000))
}
if (webUrl === null) { console.log('host never announced its URL'); process.exit(1) }
let token = null
for (let i = 0; i < 60 && token === null; i += 1) {
  const authPath = join(root, 'bridge-home', 'bridge-auth.json')
  token = fs.existsSync(authPath) ? JSON.parse(fs.readFileSync(authPath, 'utf8')).token : null
  if (token === null) await new Promise((r) => setTimeout(r, 1000))
}
if (token === null) { console.log('bridge auth never appeared'); process.exit(1) }
const authed = { Authorization: `Bearer ${token}`, 'content-type': 'application/json' }
const request = (method, urlPath, body) => new Promise((resolve, reject) => {
  const payload = body === undefined ? null : Buffer.from(JSON.stringify(body), 'utf8')
  const req = http.request(`http://127.0.0.1:${bridgePort}${urlPath}`, {
    method, headers: payload ? { ...authed, 'content-length': payload.length } : { Authorization: `Bearer ${token}` },
  }, (res) => {
    const chunks = []
    res.on('data', (c) => chunks.push(c))
    res.on('end', () => { let parsed = null; try { parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { parsed = null } resolve({ status: res.statusCode, body: parsed }) })
  })
  req.on('error', reject)
  if (payload) req.write(payload)
  req.end()
})
const waitTerminal = async (taskId) => {
  const journal = join(root, 'bridge-home', 'events.jsonl')
  for (let i = 0; i < 210; i += 1) {
    if (existsSync(journal)) {
      const types = readFileSync(journal, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((e) => e.taskId === taskId).map((e) => e.type)
      if (types.includes('done') || types.includes('blocked') || types.includes('failed')) return types
    }
    await new Promise((r) => setTimeout(r, 2000))
  }
  return []
}
function readJournal() {
  const journal = join(root, 'bridge-home', 'events.jsonl')
  return existsSync(journal) ? readFileSync(journal, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []
}

const run = 'ui' + Date.now().toString(36)
const artifactPath = `ui-${run}.md`
const goal = await request('POST', '/goal', {
  text: `Ghi file ${artifactPath} với một đoạn ngắn về vai trò dispatcher`,
  goalId: `${run}-goal`,
  parts: [{
    name: `step-${run}`,
    kind: 'analysis-dag',
    complexity: 'focused',
    spec: {
      description: 'dispatcher UI probe',
      dispatcher: { maxTurns: 6, maxTokens: 3072 },
      writes: [{ path: artifactPath, content: 'AXIOREN dispatcher UI probe' }],
      verifyChecks: [{ type: 'file-exists', path: artifactPath }, { type: 'contains', path: artifactPath, text: 'AXIOREN dispatcher' }],
    },
  }],
})
const taskId = goal.body?.tasks?.[0]?.taskId
console.log('goal created, task:', taskId)
const types = await waitTerminal(taskId)
console.log('terminal types:', types.slice(-4).join(','))
const runEvent = readJournal().find((e) => e.type === 'axio.dispatcher.run' && e.taskId === taskId)
console.log('run payload:', JSON.stringify({ usedTokens: runEvent?.payload?.usedTokens, turns: runEvent?.payload?.turns, toolCalls: runEvent?.payload?.toolCalls, stoppedBy: runEvent?.payload?.stoppedBy }))
writeFileSync(join(root, 'ui-results.json'), JSON.stringify({ at: new Date().toISOString(), taskId, usedTokens: runEvent?.payload?.usedTokens ?? null }, null, 2))

// --- the REAL UI: open the workspace, click the task, read the detail ---
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1680, height: 1000 } })
let pageErrors = 0
page.on('pageerror', (e) => { pageErrors += 1; console.log('PAGEERROR:', String(e).slice(0, 160)) })
await page.goto(webUrl, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(12000)
for (let i = 0; i < 12; i += 1) {
  const notice = page.getByRole('dialog', { name: 'Preview Notice' })
  if (await notice.count() === 0) break
  await notice.getByRole('button').last().click({ timeout: 5000 }).catch(() => undefined)
  await page.waitForTimeout(400)
}
const nav = page.getByRole('button', { name: /AXIOREN/ })
for (let i = 0; i < await nav.count(); i += 1) {
  const text = (await nav.nth(i).textContent()) ?? ''
  if (!/·/.test(text)) { await nav.nth(i).click({ timeout: 10_000 }).catch(() => undefined); break }
}
await page.waitForTimeout(2500)
await page.locator('[data-axio-ws-tab="board"]').click()
await page.locator(`[data-axio-task="${taskId}"]`).waitFor({ timeout: 20_000 })
await page.locator(`[data-axio-task="${taskId}"]`).click()
await page.locator('[data-axio-detail-dispatcher]').waitFor({ timeout: 15_000 })
const line = (await page.locator('[data-axio-detail-dispatcher]').textContent()) ?? ''
console.log('DETAIL LINE:', line.trim())
const ok = line.includes(String(runEvent?.payload?.usedTokens ?? '∅')) && line.includes(String(runEvent?.payload?.toolCalls ?? '∅')) && line.includes(String(runEvent?.payload?.stoppedBy ?? '∅'))
console.log('UI MATCHES JOURNAL:', ok)
if (!ok) process.exitCode = 1
await page.screenshot({ path: join(OUT, 'dispatcher-detail-light.png') })
await page.emulateMedia({ colorScheme: 'dark' })
await page.waitForTimeout(500)
await page.screenshot({ path: join(OUT, 'dispatcher-detail-dark.png') })
console.log('PAGEERRORS_TOTAL:', pageErrors)
if (pageErrors > 0) process.exitCode = 1
await browser.close()
try { for (const c of owned.children) { try { execFileSync('taskkill', ['/F', '/T', '/PID', String(c.pid)], { stdio: 'pipe' }) } catch { /* gone */ } } } catch { /* gone */ }
harness.kill()
process.exit(process.exitCode ?? 0)
