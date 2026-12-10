// AXIOREN UI redesign capture: boot the REAL isolated profile with the
// recorded live-NIM journal (replay, no new model call), then screenshot every
// workspace tab, the narrow layout, and Direct in both themes.
// Usage: node audit/ui-redesign/capture-v2.mjs <outDirName>
// Only the generated scratch profile and the audit output directory change.
import fs from 'node:fs'
import path from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const repo = path.resolve(import.meta.dirname, '../..')
const outName = process.argv[2]
if (!outName) throw new Error('usage: node capture-v2.mjs <outDirName>')
const shots = path.join(repo, 'audit/ui-redesign', outName)
const replayFile = path.join(repo, 'audit/review12/live-events.jsonl')
fs.mkdirSync(shots, { recursive: true })
const results = []
const errors = []
const network = []
const record = (name, ok) => { assert.ok(ok, name); results.push({ name, ok: true }); console.log('PASS', name) }
let scratch
let browser
let output = ''
const harness = spawn(process.execPath, [path.join(repo, 'audit/gate35-closeout/boot-profile.mjs')], {
  cwd: repo, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, AXIO_REPLAY_EVENT_FILE: replayFile },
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
      const button = dialog.getByRole('button', { name: 'Continue' })
      await (await button.count() > 0 ? button : dialog.getByRole('button').last()).click()
      return
    }
    await page.waitForTimeout(250)
  }
}
const openWorkspace = async () => {
  if (!await page.locator('[data-axio-workspace]').count()) {
    await page.getByRole('button', { name: /AXIOREN/ }).first().click()
  }
  await page.locator('[data-axio-workspace]').waitFor()
}
const settleScheme = async scheme => {
  await page.emulateMedia({ colorScheme: scheme })
  await poll(async () => (await page.locator('body').getAttribute('data-ds-dark-theme') !== null) === (scheme === 'dark'))
}
const shoot = name => page.screenshot({ path: path.join(shots, `${name}.png`), animations: 'disabled' })
const captureTab = async (tab, view) => {
  await page.locator(`[data-axio-ws-tab="${tab}"]`).click()
  if (view) await page.locator(`[data-axio-view="${view}"]`).first().waitFor({ timeout: 15_000 })
  await settleScheme('dark')
  await shoot(`${tab}-dark-1600x900`)
  await settleScheme('light')
  await shoot(`${tab}-light-1600x900`)
}
try {
  scratch = await poll(() => /^ROOT (.+)$/m.exec(output)?.[1])
  const log = path.join(scratch, 'web.log')
  const url = await poll(() => fs.existsSync(log)
    ? /dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/.exec(fs.readFileSync(log, 'utf8'))?.[1]
    : null)
  const { chromium } = createRequire(path.join(repo, 'apps/web/package.json'))('playwright')
  browser = await chromium.launch({ headless: process.env.AXIO_HEADLESS !== '0' })
  page = await browser.newPage({ viewport: { width: 1600, height: 900 } })
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
  page.on('response', response => {
    if (response.status() >= 400) network.push({ status: response.status(), path: new URL(response.url()).pathname })
  })
  await page.goto(url)
  await acknowledge()
  await page.locator('button:has-text("New Session"), [data-axio-workspace]').first().waitFor({ timeout: 30_000 })
  record('Host boots with the workspace plugin mounted', true)
  await poll(async () => (await page.title()).toLowerCase().includes('axioren'))
  record('Product title follows the deployment brand', true)
  await openWorkspace()
  // Board with recorded data: select the goal's task so the inspector shows evidence.
  await page.locator('[data-axio-ws-tab="board"]').click()
  const taskOpen = page.locator('[data-axio-goal] [data-axio-task-open]').first()
  if (await taskOpen.count() > 0) await taskOpen.click()
  await page.locator('[data-axio-ws-inspector] [data-axio-detail], [data-axio-inspector-overview]').first().waitFor({ timeout: 15_000 })
  await captureTab('board')
  for (const [tab, view] of [['work', 'goal'], ['graph', 'graph'], ['review', 'review'], ['agents', 'agents'], ['replay', 'replay'], ['apps', 'apps']]) {
    await captureTab(tab, view)
  }
  // Responsive review of the densest view at the common desktop widths.
  await page.locator('[data-axio-ws-tab="board"]').click()
  for (const [width, height] of [[1366, 768], [1920, 1080]]) {
    await page.setViewportSize({ width, height })
    await settleScheme('dark')
    await shoot(`board-dark-${width}x${height}`)
  }
  await page.setViewportSize({ width: 1600, height: 900 })
  // Narrow layout (the same contract the ladder spec asserts at 450px):
  // the inspector must stack under the main column.
  await page.locator('[data-axio-ws-tab="work"]').click()
  await page.setViewportSize({ width: 450, height: 850 })
  const drawer = page.getByRole('dialog', { name: 'Navigation', exact: true })
  if (await drawer.isVisible()) {
    await page.keyboard.press('Escape')
    await drawer.waitFor({ state: 'hidden' })
  }
  await settleScheme('dark')
  await poll(async () => page.locator('[data-axio-ws-body]').evaluate(body => {
    const main = body.querySelector('[data-axio-ws-main]')?.getBoundingClientRect()
    const inspector = body.querySelector('[data-axio-ws-inspector]')?.getBoundingClientRect()
    return main !== undefined && inspector !== undefined && inspector.top >= main.bottom - 1
  }))
  record('Narrow layout stacks the inspector under the main column', true)
  await shoot('narrow-450-dark')
  await page.setViewportSize({ width: 1600, height: 900 })
  // Direct hero.
  await page.locator('[data-axio-direct-open]').click()
  await page.locator('[data-axio-workspace]').waitFor({ state: 'hidden' })
  await page.locator('[data-composer-input][contenteditable="true"]').first().waitFor({ timeout: 20_000 })
  await settleScheme('dark')
  await shoot('direct-dark-1600x900')
  await settleScheme('light')
  await shoot('direct-light-1600x900')
  record('Direct composer remains reachable', true)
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
  fs.writeFileSync(path.join(shots, 'failure.json'), JSON.stringify({ at: new Date().toISOString(), message: String(error), results, errors, network }, null, 2) + '\n')
  throw error
} finally {
  await browser?.close()
  if (scratch && fs.existsSync(path.join(scratch, 'owned.json'))) {
    const owned = JSON.parse(fs.readFileSync(path.join(scratch, 'owned.json'), 'utf8'))
    for (const child of owned.children) {
      try { execFileSync('taskkill', ['/F', '/T', '/PID', String(child.pid)], { stdio: 'pipe', windowsHide: true }) }
      catch { /* An already exited child needs no cleanup. */ }
    }
  }
  harness.kill()
}
