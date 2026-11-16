// Why does the panel not offer a Stop button for a running worker?
// Boots the real profile, creates a goal from the composer, then dumps the
// surface payload and the rendered board cards.
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
// Resolved by absolute path: this diagnostic runs outside the package graph
// that provides the bare `playwright` specifier to the repo specs.
const { chromium } = await import('file:///E:/Workspace/Projects/Axioren/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs')

const REPO = 'E:/Workspace/Projects/Axioren'
const startedAt = Date.now()
process.env.AXIO_FAUX_SLOW_FINISH_MS = '120000'
const harness = spawn(process.execPath, [join(REPO, 'audit/gate35-closeout/boot-profile.mjs')], { cwd: REPO, stdio: 'ignore', windowsHide: true })

const bootRoot = () => {
  const parent = tmpdir()
  const candidates = readdirSync(parent).filter(name => name.startsWith('axio-gate35-'))
  let newest = null
  for (const name of candidates) {
    const log = join(parent, name, 'web.log')
    if (!existsSync(log)) continue
    const at = statSync(log).mtimeMs
    if (at < startedAt) continue
    if (newest === null || at > newest.at) newest = { root: join(parent, name), at }
  }
  if (newest === null) return null
  const m = /dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/.exec(readFileSync(join(newest.root, 'web.log'), 'utf8'))
  return m ? { root: newest.root, url: m[1] } : null
}

let boot = null
for (let i = 0; i < 120 && boot === null; i += 1) {
  boot = bootRoot()
  if (boot === null) await new Promise(r => setTimeout(r, 1000))
}
if (boot === null) { console.log('harness never booted'); harness.kill(); process.exit(1) }
console.log('root:', boot.root)

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1680, height: 1000 } })
await page.goto(boot.url, { waitUntil: 'load' })
await new Promise(r => setTimeout(r, 12000))

// Create a focused goal through the composer.
await page.locator('button[data-axio-badge]').click()
await page.locator('[data-axio-tab="goal"]').click()
await page.locator('[data-axio-goal-text]').fill('diag stop button')
// The artifact field belongs to the focused (DSH) route; select it first.
await page.locator('[data-axio-goal-complexity]').selectOption('focused')
await page.locator('[data-axio-goal-artifact]').fill(`diag-${Date.now().toString(36)}.md`)
await page.locator('[data-axio-goal-create]').click()
await page.locator('[data-axio-goal-ack="ok"]').waitFor({ timeout: 20000 })

for (let round = 0; round < 8; round += 1) {
  await new Promise(r => setTimeout(r, 4000))
  const surface = await page.evaluate(async () => (await fetch('/axio-bridge/command/surface', { credentials: 'same-origin' })).json())
  const projection = await page.evaluate(async () => (await fetch('/axio-bridge/projection', { credentials: 'same-origin' })).json())
  const tasks = (projection.tasks ?? []).map(t => ({ id: t.taskId, status: t.status, attempts: t.attempts }))
  // Open the board and count command buttons.
  if (await page.locator('[data-axio-tab]').count() === 0) await page.locator('button[data-axio-badge]').click()
  if (await page.locator('[data-axio-view="board"]').count() === 0) await page.locator('[data-axio-tab="board"]').click()
  await new Promise(r => setTimeout(r, 1200))
  const buttons = await page.locator('[data-axio-task-cmd]').evaluateAll(nodes => nodes.map(n => n.getAttribute('data-axio-task-cmd')))
  console.log(`round ${round}: stoppable=${JSON.stringify(surface.stoppable)} tasks=${JSON.stringify(tasks)} buttons=${JSON.stringify(buttons)}`)
}

await browser.close()
harness.kill()
const owned = join(boot.root, 'owned.json')
if (existsSync(owned)) {
  for (const child of JSON.parse(readFileSync(owned, 'utf8')).children) { try { process.kill(child.pid) } catch { /* gone */ } }
}
process.exit(0)
