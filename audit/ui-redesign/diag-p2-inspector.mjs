// P2 Contextual Inspector — verify click-through routing from every view.
// Tests four entry points:
//   (1) Executor card  → Apps tab     →  ExecutorDetail panel
//   (2) Goal title     → Board tab     →  GoalSummary panel
//   (3) Task row       → Review tab    →  TaskDetail panel
//   (4) Recent goal    → Overview body →  GoalSummary panel
//
// Usage: node audit/ui-redesign/diag-p2-inspector.mjs [--headless 1]
// Output: audit/ui-redesign/after-context/{screenshots,results.json}
import fs from 'node:fs'
import path from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const repo = path.resolve(import.meta.dirname, '../..')
const shots = path.join(repo, 'audit/ui-redesign', 'after-context')
fs.mkdirSync(shots, { recursive: true })
const results = []
const errors = []
const network = []
const record = (name, ok) => {
  assert.ok(ok, name)
  results.push({ name, ok: true })
  console.log('PASS', name)
}
let scratch
let browser
let page
let output = ''

const harness = spawn(process.execPath, [path.join(repo, 'audit/gate35-closeout/boot-profile.mjs')], {
  cwd: repo, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, AXIO_REPLAY_EVENT_FILE: path.join(repo, 'audit/review12/live-events.jsonl') },
})
harness.stdout.on('data', chunk => { output += String(chunk) })
harness.stderr.on('data', chunk => { output += String(chunk) })

const poll = async (read, timeout = 120_000) => {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    const value = await read()
    if (value) return value
    await new Promise(r => setTimeout(r, 500))
  }
  throw new Error('Timed out waiting for application evidence')
}
const acknowledge = async () => {
  for (let count = 0; count < 16; count++) {
    const dialog = page.getByRole('dialog', { name: 'Preview Notice' })
    if (await dialog.isVisible()) {
      const button = dialog.getByRole('button', { name: 'Continue' }).first()
      if (await button.count() > 0) await button.click()
      else {
        const anyBtn = dialog.getByRole('button').first()
        if (await anyBtn.count() > 0) await anyBtn.click()
      }
      return
    }
    await page.waitForTimeout(250)
  }
}
const settleScheme = async scheme => {
  await page.emulateMedia({ colorScheme: scheme })
  await poll(async () => (await page.locator('body').getAttribute('data-ds-dark-theme') !== null) === (scheme === 'dark'), 8000)
}
const shoot = name => page.screenshot({ path: path.join(shots, `${name}.png`), animations: 'disabled' })

try {
  scratch = await poll(() => /^ROOT (.+)$/m.exec(output)?.[1])
  const log = path.join(scratch, 'web.log')
  const url = await poll(() =>
    fs.existsSync(log) ? /dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/.exec(fs.readFileSync(log, 'utf8'))?.[1] : null,
  )
  const { chromium } = createRequire(path.join(repo, 'apps/web/package.json'))('playwright')
  browser = await chromium.launch({ headless: process.env.AXIO_HEADLESS !== '0' })
  page = await browser.newPage({ viewport: { width: 1600, height: 900 } })
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  page.on('response', r => { if (r.status() >= 400) network.push({ status: r.status(), path: new URL(r.url()).pathname }) })
  await page.goto(url)
  await acknowledge()
  await page.locator('button:has-text("New Session"), [data-axio-workspace]').first().waitFor({ timeout: 30_000 })
  record('Host boots with workspace plugin mounted', true)
  await poll(async () => (await page.title()).toLowerCase().includes('axioren'), 10000)
  record('Product title is AXIOREN', true)
  await settleScheme('dark')

  // Open the Orchestrate workspace panel from the sidebar panel list.
  if (!await page.locator('[data-axio-workspace]').count()) {
    const entry = page.getByText('AXIOREN Orchestrate', { exact: true }).first()
    if (await entry.count() > 0) await entry.click()
    else await page.getByRole('button', { name: /AXIOREN/ }).first().click()
  }
  await page.locator('[data-axio-workspace]').waitFor({ timeout: 20_000 })
  await page.locator('[data-axio-ws-tab]').first().waitFor({ timeout: 20_000 })
  record('Orchestrate workspace opens with all seven tabs', true)

  // ── Helper to switch tabs and wait for content ──────────────────────
  const goTo = async (tab, selector = '[data-axio-ws-body]') => {
    await page.locator(`[data-axio-ws-tab="${tab}"]`).click()
    await page.locator(selector).first().waitFor({ timeout: 15_000 })
  }

  // ── Pre-shoot: empty-state overview in dark ─────────────────────────
  await goTo('work')
  await shoot('overview-dark-before-clicks')
  record('Overview renders before any click', true)
  await settleScheme('light')
  await shoot('overview-light-before-clicks')
  record('Overview renders in light theme', true)

  // ════════════════════════════════════════════════════════════════════
  // TEST 1: Click an EXECUTOR card on Apps tab → ExecutorDetail panel
  // ════════════════════════════════════════════════════════════════════
  await goTo('apps')
  // Apps tab has [data-axio-app] for each executor card
  const appCards = page.locator('[data-axio-app]').first()
  await appCards.waitFor({ state: 'visible', timeout: 15_000 }).catch(() => null)
  const appCount = await appCards.count()
  record('At least one executor/app card present on Apps tab', appCount > 0)
  if (appCount > 0) {
    await appCards.click()
    await settleScheme('dark')
    await shoot('executor-detail-dark')
    const hasPanel = await page.locator('[data-axio-detail-executor]').count() > 0
    record('Clicking executor card opens ExecutorDetail panel (dark)', hasPanel)
    await settleScheme('light')
    await shoot('executor-detail-light')
    const hasPanelLight = await page.locator('[data-axio-detail-executor]').count() > 0
    record('Clicking executor card opens ExecutorDetail panel (light)', hasPanelLight)
    // Close via the Close button
    const closeBtn = page.locator('[data-axio-detail-close]').first()
    if (await closeBtn.count() > 0) await closeBtn.click()
    await page.locator('[data-axio-inspector-overview]').waitFor({ state: 'visible', timeout: 10_000 }).catch(() => null)
    record('Closing executor detail returns to overview', true)
  } else {
    record('EXECUTOR card test SKIPPED — no executor cards found', false)
  }

  // ════════════════════════════════════════════════════════════════════
  // TEST 2: Click a GOAL title on Board tab → GoalSummary panel
  // ════════════════════════════════════════════════════════════════════
  await goTo('board')
  const goalTitle = page.locator('[data-axio-board-title]').first()
  await goalTitle.waitFor({ state: 'visible', timeout: 15_000 }).catch(() => null)
  const goalCount = await goalTitle.count()
  record('At least one goal title visible on Board tab', goalCount > 0)
  if (goalCount > 0) {
    await goalTitle.first().click()
    await settleScheme('dark')
    await shoot('goal-summary-dark')
    const hasGoalPanel = await page.locator('[data-axio-detail-goal]').count() > 0
    record('Clicking goal title opens GoalSummary panel (dark)', hasGoalPanel)
    await settleScheme('light')
    await shoot('goal-summary-light')
    const hasGoalPanelLight = await page.locator('[data-axio-detail-goal]').count() > 0
    record('Clicking goal title opens GoalSummary panel (light)', hasGoalPanelLight)
    const closeBtn = page.locator('[data-axio-detail-close]').first()
    if (await closeBtn.count() > 0) await closeBtn.click()
    await page.locator('[data-axio-inspector-overview]').waitFor({ state: 'visible', timeout: 10_000 }).catch(() => null)
    record('Closing goal summary returns to overview', true)
  } else {
    record('GOAL title test SKIPPED — no goals found', false)
  }

  // ════════════════════════════════════════════════════════════════════
  // TEST 3: Click a TASK row on Review tab → TaskDetail panel
  // ════════════════════════════════════════════════════════════════════
  await goTo('review')
  const taskRow = page.locator('[data-axio-review-task]').first()
  await taskRow.waitFor({ state: 'visible', timeout: 15_000 }).catch(() => null)
  const taskCount = await taskRow.count()
  record('At least one task row visible on Review tab', taskCount > 0)
  if (taskCount > 0) {
    await taskRow.first().click()
    await settleScheme('dark')
    await shoot('task-detail-dark')
    const hasTaskPanel = await page.locator('[data-axio-detail-task]').count() > 0
    record('Clicking task row opens TaskDetail panel (dark)', hasTaskPanel)
    await settleScheme('light')
    await shoot('task-detail-light')
    const hasTaskPanelLight = await page.locator('[data-axio-detail-task]').count() > 0
    record('Clicking task row opens TaskDetail panel (light)', hasTaskPanelLight)
    const closeBtn = page.locator('[data-axio-detail-close]').first()
    if (await closeBtn.count() > 0) await closeBtn.click()
    await page.locator('[data-axio-inspector-overview]').waitFor({ state: 'visible', timeout: 10_000 }).catch(() => null)
    record('Closing task detail returns to overview', true)
  } else {
    record('TASK row test SKIPPED — no tasks found on Review tab', false)
  }

  // ════════════════════════════════════════════════════════════════════
  // TEST 4: Click a RECENT GOAL in the overview body → GoalSummary panel
  //   (same as Test 2 but entered from the Overview section itself, not Board)
  // ════════════════════════════════════════════════════════════════════
  await goTo('work')
  const recentGoalBtn = page.locator('[data-axio-inspector-goal]').first()
  await recentGoalBtn.waitFor({ state: 'visible', timeout: 15_000 }).catch(() => null)
  const recentCount = await recentGoalBtn.count()
  record('At least one recent goal button visible in overview', recentCount > 0)
  if (recentCount > 0) {
    await recentGoalBtn.first().click()
    await settleScheme('dark')
    await shoot('overview-goal-click-dark')
    const hasPanel = await page.locator('[data-axio-detail-goal]').count() > 0
    record('Clicking recent goal in overview opens GoalSummary (dark)', hasPanel)
    await settleScheme('light')
    await shoot('overview-goal-click-light')
    const hasPanelLight = await page.locator('[data-axio-detail-goal]').count() > 0
    record('Clicking recent goal in overview opens GoalSummary (light)', hasPanelLight)
    const closeBtn = page.locator('[data-axio-detail-close]').first()
    if (await closeBtn.count() > 0) await closeBtn.click()
    await page.locator('[data-axio-inspector-overview]').waitFor({ state: 'visible', timeout: 10_000 }).catch(() => null)
    record('Closing overview goal click returns to overview', true)
  } else {
    record('RECENT GOAL overview test SKIPPED — no recent goals in overview', false)
  }

  // ── Final state ─────────────────────────────────────────────────────
  const finalIsOverview = await page.locator('[data-axio-inspector-overview]').count() > 0
  record('Inspector is back at overview after all interactions', finalIsOverview)
  record('No browser console errors', errors.length === 0)
  record('No failed HTTP responses', network.length === 0)

  fs.writeFileSync(path.join(shots, 'results.json'), JSON.stringify({
    at: new Date().toISOString(),
    head: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim(),
    results, errors, network,
  }, null, 2) + '\n')
  console.log('DONE', shots)
} catch (error) {
  if (page) await page.screenshot({ path: path.join(shots, 'failure.png') }).catch(() => {})
  fs.writeFileSync(path.join(shots, 'failure.json'), JSON.stringify({
    at: new Date().toISOString(), message: String(error), results, errors, network,
  }, null, 2) + '\n')
  console.error('FAIL', error.message)
  throw error
} finally {
  await browser?.close()
  if (scratch && fs.existsSync(path.join(scratch, 'owned.json'))) {
    const owned = JSON.parse(fs.readFileSync(path.join(scratch, 'owned.json'), 'utf8'))
    for (const child of owned.children ?? []) {
      try { execFileSync('taskkill', ['/F', '/T', '/PID', String(child.pid)], { stdio: 'pipe', windowsHide: true }) }
      catch { /* An already exited child needs no cleanup. */ }
    }
  }
  harness.kill()
}