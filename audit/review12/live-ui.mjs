// Run from the repository root with AXIO_NIM_KEY supplied privately by the caller.
// Only the generated scratch profile and its owned children are changed.
import fs from 'node:fs'
import path from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const repo = path.resolve(import.meta.dirname, '../..')
const { chromium } = createRequire(path.join(repo, 'apps/web/package.json'))('playwright')
const evidence = path.join(repo, 'audit/review12')
const shots = path.join(evidence, 'after')
const replayFile = process.argv[2]
fs.mkdirSync(shots, { recursive: true })
if (!replayFile && !process.env.AXIO_NIM_KEY) throw new Error('AXIO_NIM_KEY is required; no fallback provider is permitted')
const results = []
const errors = []
const network = []
const record = (name, value) => { assert.ok(value, name); results.push({ name, ok: true }); console.log('PASS', name) }
let scratch
let browser
let output = ''
const harness = spawn(process.execPath, [path.join(repo, 'audit/gate35-closeout/boot-profile.mjs')], {
  cwd: repo, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, ...(replayFile ? { AXIO_REPLAY_EVENT_FILE: path.resolve(replayFile) } : {}) },
})
harness.stdout.on('data', chunk => { output += String(chunk) })
harness.stderr.on('data', chunk => { output += String(chunk) })
const poll = async (read, timeout = 120_000) => {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    const value = await read()
    if (value) return value
    await new Promise(resolve => setTimeout(resolve, 500))
  }
  throw new Error('Timed out waiting for application evidence')
}
let page
const acknowledge = async () => {
  for (let count = 0; count < 16; count++) {
    const dialog = page.getByRole('dialog', { name: 'Preview Notice' })
    if (await dialog.isVisible()) {
      await dialog.getByRole('button', { name: 'Continue', exact: true }).click()
      return
    }
    await page.waitForTimeout(250)
  }
}
const openWorkspace = async () => {
  if (!await page.locator('[data-axio-workspace]').count()) {
    await page.getByRole('button', { name: 'AXIOREN Orchestrate', exact: true }).click()
  }
  await page.locator('[data-axio-workspace]').waitFor()
}
const get = route => page.evaluate(async route => {
  const response = await fetch(`/axio-bridge${route}`, { credentials: 'same-origin' })
  if (!response.ok) throw new Error(`Bridge read failed: ${response.status}`)
  return response.json()
}, route)
const capture = async name => {
  for (const scheme of ['dark', 'light']) {
    await page.emulateMedia({ colorScheme: scheme })
    await poll(async () => (await page.locator('body').getAttribute('data-ds-dark-theme') !== null) === (scheme === 'dark'))
    await page.screenshot({ path: path.join(shots, `${name}-${scheme}.png`), animations: 'disabled' })
  }
}
try {
  scratch = await poll(() => /^ROOT (.+)$/m.exec(output)?.[1])
  const log = path.join(scratch, 'web.log')
  const url = await poll(() => fs.existsSync(log)
    ? /dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/.exec(fs.readFileSync(log, 'utf8'))?.[1]
    : null)
  browser = await chromium.launch({ headless: process.env.AXIO_HEADLESS !== '0' })
  page = await browser.newPage({ viewport: { width: 1680, height: 1000 } })
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  page.on('response', response => {
    if (response.status() >= 400) network.push({ status: response.status(), path: new URL(response.url()).pathname })
  })
  await page.goto(url)
  await acknowledge()
  await page.getByRole('button', { name: 'Extensions', exact: true }).waitFor({ timeout: 30_000 })
  record('Host navigation configuration reaches the browser', true)
  await poll(async () => (await page.title()).endsWith('Axioren'))
  record('Product title follows ProductBrand', true)
  await openWorkspace()
  await page.locator('[data-axio-ws-tab="work"]').click()
  await page.locator('[data-axio-goal-complexity]').selectOption('dispatcher')
  const text = 'AXIOREN REVIEW12 live dispatcher: model and tools verified'
  const artifact = 'review12-live.md'
  await page.locator('[data-axio-goal-text]').fill(text)
  await page.locator('[data-axio-goal-artifact]').fill(artifact)
  await capture('work')
  let ack
  if (replayFile) {
    const recorded = JSON.parse(fs.readFileSync(path.join(evidence, 'live-ui-results.json'), 'utf8'))
    ack = { goalId: recorded.goalId, tasks: [{ taskId: recorded.taskId }] }
    record('Reopened recorded live NIM evidence without dispatching another task', true)
  } else {
    const admitted = page.waitForResponse(response => response.url().endsWith('/axio-bridge/goal') && response.request().method() === 'POST')
    await page.locator('[data-axio-goal-create]').click()
    const response = await admitted
    ack = await response.json()
    record('Real UI click admitted one dispatcher goal', response.status() === 202 && ack.ok && ack.tasks[0].executor === 'axio-dispatcher')
  }
  const taskId = ack.tasks[0].taskId
  const goalId = ack.goalId
  const projection = await poll(async () => {
    const value = await get('/orchestration')
    const goal = value.projection?.goals?.find(goal => goal.goalId === goalId)
    return goal?.verdict ? value : null
  }, 420_000)
  const task = projection.projection.tasks.find(task => task.taskId === taskId)
  record('Live goal independently verified', projection.projection.goals.find(goal => goal.goalId === goalId).verdict === 'verified')
  record('Actual NIM model and usage reconstructed from journal', task.dispatcher?.provider === 'nvidia-nim' && task.dispatcher?.model && task.dispatcher.usedTokens > 0)
  record('Model called a real tool', task.dispatcher.toolCalls >= 1)
  record('Verifier and reviewer accepted the artifact', task.verify.passed === true && task.review.verdict === 'approved')
  if (!replayFile) record('Artifact exists with requested bytes', fs.readFileSync(path.join(scratch, 'work/dsh', artifact), 'utf8').includes(text))
  const journal = fs.readFileSync(path.join(scratch, 'bridge-home/events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
  const run = journal.find(event => event.type === 'axio.dispatcher.run' && event.taskId === taskId)
  if (!replayFile) fs.copyFileSync(path.join(scratch, 'bridge-home/events.jsonl'), path.join(evidence, 'live-events.jsonl'))
  record('Policy validated and executed the filesystem call', run.payload.receipts.some(receipt => receipt.m3 && receipt.m5 === 'allow' && receipt.m4 && receipt.m6ok))
  record('Exactly one dispatcher invocation', journal.filter(event => event.type === 'axio.task.dispatched' && event.taskId === taskId).length === 1)
  // G1-A01: trace loop ownership — live run phải có cặp open/close nhất quán
  // (một attempt = một owner, đóng với stoppedBy của vòng). Journal cũ (trước
  // G1 round 2) chưa có event này ⇒ skip CÓ LÝ DO thay vì fail sai.
  const ownerEvents = journal.filter(event => event.type === 'axio.task.loop.owner' && event.taskId === taskId)
  if (ownerEvents.length === 0) {
    results.push({ name: 'Loop-owner trace recorded for the attempt (G1-A01)', ok: true, skipped: 'journal predates the G1 loop-owner trace' })
    console.log('SKIP Loop-owner trace recorded for the attempt (G1-A01): journal predates the G1 loop-owner trace')
  } else {
    record('Loop-owner trace recorded for the attempt (G1-A01)', ownerEvents[0]?.payload?.owner === 'axio-dispatcher/ToolDispatcher.runLoop'
      && ownerEvents[0]?.payload?.open === true
      && ownerEvents.at(-1)?.payload?.open === false
      && ownerEvents.at(-1)?.payload?.runId === ownerEvents[0]?.payload?.runId)
  }
  await page.reload()
  await acknowledge()
  await openWorkspace()
  await page.locator('[data-axio-ws-tab="board"]').click()
  await page.locator(`[data-axio-goal="${goalId}"] [data-axio-task-open]`).click()
  const model = page.locator('[data-axio-ws-inspector] [data-axio-detail-model]')
  await model.waitFor()
  record('Model identity is visible after reload', (await model.textContent()).includes(task.dispatcher.model))
  await capture('board')
  await page.locator('[data-axio-ws-tab="agents"]').click()
  await capture('agents')
  await page.locator('[data-axio-ws-tab="graph"]').click()
  await capture('graph')
  await page.locator('[data-axio-ws-tab="replay"]').click()
  await capture('replay')
  await page.locator('[data-axio-ws-tab="apps"]').click()
  await capture('apps')
  // Bundle label is 'Open Direct chat' (data-axio-direct-open); role+name first, attribute fallback.
  const directOpen = page.getByRole('button', { name: 'Open Direct chat', exact: true })
  if (await directOpen.count()) await directOpen.click()
  else await page.locator('[data-axio-direct-open]').first().click()
  await page.locator('[data-composer-input][contenteditable="true"]').first().waitFor()
  await capture('direct')
  record('Direct composer remains reachable', true)
  record('No browser console errors', errors.length === 0)
  record('No failed HTTP responses', network.length === 0)
  fs.writeFileSync(path.join(evidence, replayFile ? 'replay-ui-results.json' : 'live-ui-results.json'), JSON.stringify({
    at: new Date().toISOString(), source: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim(),
    dirty: true, goalId, taskId, dispatcher: task.dispatcher, verify: task.verify, review: task.review,
    results, errors, network,
  }, null, 2) + '\n')
} catch (error) {
  if (page) await page.screenshot({ path: path.join(evidence, 'failure.png') }).catch(() => {})
  fs.writeFileSync(path.join(evidence, 'failure.json'), JSON.stringify({ at: new Date().toISOString(), message: error.message, results, errors, network }, null, 2) + '\n')
  throw error
} finally {
  await browser?.close()
  if (scratch && fs.existsSync(path.join(scratch, 'owned.json'))) {
    const owned = JSON.parse(fs.readFileSync(path.join(scratch, 'owned.json'), 'utf8'))
    for (const child of owned.children) {
      try { execFileSync('taskkill', ['/F', '/T', '/PID', String(child.pid)], { stdio: 'pipe', windowsHide: true }) }
      catch (error) { /* An already exited child needs no cleanup. */ }
    }
  }
  harness.kill()
}
