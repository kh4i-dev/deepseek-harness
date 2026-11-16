// Compare what /projection returns with what /orchestration (the panel's own
// source) returns, to see why the Board renders no command buttons.
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const { chromium } = await import('file:///E:/Workspace/Projects/Axioren/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs')

const REPO = 'E:/Workspace/Projects/Axioren'
const startedAt = Date.now()
process.env.AXIO_FAUX_SLOW_FINISH_MS = '120000'
const harness = spawn(process.execPath, [join(REPO, 'audit/gate35-closeout/boot-profile.mjs')], { cwd: REPO, stdio: 'ignore', windowsHide: true })
const bootRoot = () => {
  const parent = tmpdir()
  let newest = null
  for (const name of readdirSync(parent).filter(n => n.startsWith('axio-gate35-'))) {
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
for (let i = 0; i < 120 && boot === null; i += 1) { boot = bootRoot(); if (boot === null) await new Promise(r => setTimeout(r, 1000)) }
if (boot === null) { console.log('no boot'); harness.kill(); process.exit(1) }

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1680, height: 1000 } })
await page.goto(boot.url, { waitUntil: 'load' })
await new Promise(r => setTimeout(r, 12000))
await page.locator('button[data-axio-badge]').click()
await page.locator('[data-axio-tab="goal"]').click()
await page.locator('[data-axio-goal-text]').fill('board payload diag')
await page.locator('[data-axio-goal-complexity]').selectOption('focused')
await page.locator('[data-axio-goal-artifact]').fill(`bp-${Date.now().toString(36)}.md`)
await page.locator('[data-axio-goal-create]').click()
await page.locator('[data-axio-goal-ack="ok"]').waitFor({ timeout: 20000 })
await new Promise(r => setTimeout(r, 6000))

const data = await page.evaluate(async () => {
  const orchestration = await (await fetch('/axio-bridge/orchestration', { credentials: 'same-origin' })).json()
  const surface = await (await fetch('/axio-bridge/command/surface', { credentials: 'same-origin' })).json()
  return {
    boardGoals: (orchestration.views?.board?.goals ?? []).map(g => ({ id: g.goalId, tasks: (g.tasks ?? []).map(t => ({ id: t.taskId, status: t.status })) })),
    boardSource: orchestration.views?.board?.source ?? null,
    summary: orchestration.views?.board?.summary ?? null,
    stoppableCount: (surface.stoppable ?? []).length,
    surfaceCommands: surface.surface?.commands ?? [],
  }
})
console.log(JSON.stringify(data, null, 2))

await browser.close()
harness.kill()
const owned = join(boot.root, 'owned.json')
if (existsSync(owned)) for (const c of JSON.parse(readFileSync(owned, 'utf8')).children) { try { process.kill(c.pid) } catch { /* gone */ } }
process.exit(0)
