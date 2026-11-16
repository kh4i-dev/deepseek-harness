// Dump what the Board actually rendered: goal cards, task cards, command rows.
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const { chromium } = await import('file:///E:/Workspace/Projects/Axioren/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs')

const REPO = 'E:/Workspace/Projects/Axioren'
const startedAt = Date.now()
process.env.AXIO_FAUX_SLOW_FINISH_MS = '120000'
const harness = spawn(process.execPath, [join(REPO, 'audit/gate35-closeout/boot-profile.mjs')], { cwd: REPO, stdio: 'ignore', windowsHide: true })
const findBoot = () => {
  let newest = null
  for (const name of readdirSync(tmpdir()).filter(n => n.startsWith('axio-gate35-'))) {
    const log = join(tmpdir(), name, 'web.log')
    if (!existsSync(log)) continue
    const at = statSync(log).mtimeMs
    if (at < startedAt) continue
    if (newest === null || at > newest.at) newest = { root: join(tmpdir(), name), at }
  }
  if (newest === null) return null
  const m = /dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/.exec(readFileSync(join(newest.root, 'web.log'), 'utf8'))
  return m ? { root: newest.root, url: m[1] } : null
}
let boot = null
for (let i = 0; i < 120 && boot === null; i += 1) { boot = findBoot(); if (boot === null) await new Promise(r => setTimeout(r, 1000)) }
if (boot === null) { console.log('no boot'); harness.kill(); process.exit(1) }

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1680, height: 1000 } })
page.on('console', m => { if (m.type() === 'error') console.log('CONSOLE.ERROR:', m.text().slice(0, 200)) })
page.on('pageerror', e => console.log('PAGEERROR:', String(e).slice(0, 200)))
await page.goto(boot.url, { waitUntil: 'load' })
await new Promise(r => setTimeout(r, 12000))
await page.locator('button[data-axio-badge]').click()
await page.locator('[data-axio-tab="goal"]').click()
await page.locator('[data-axio-goal-text]').fill('board dom diag')
await page.locator('[data-axio-goal-complexity]').selectOption('focused')
await page.locator('[data-axio-goal-artifact]').fill(`bd-${Date.now().toString(36)}.md`)
await page.locator('[data-axio-goal-create]').click()
await page.locator('[data-axio-goal-ack="ok"]').waitFor({ timeout: 20000 })
await new Promise(r => setTimeout(r, 8000))

if (await page.locator('[data-axio-tab]').count() === 0) await page.locator('button[data-axio-badge]').click()
await page.locator('[data-axio-tab="board"]').click()
await new Promise(r => setTimeout(r, 2500))

const dom = await page.evaluate(async () => ({
  view: document.querySelectorAll('[data-axio-view="board"]').length,
  goalCards: [...document.querySelectorAll('[data-axio-goal]')].map(g => g.getAttribute('data-axio-goal')),
  taskCards: [...document.querySelectorAll('[data-axio-task]')].map(t => ({ id: t.getAttribute('data-axio-task'), status: t.getAttribute('data-axio-status') })),
  taskCmdButtons: [...document.querySelectorAll('[data-axio-task-cmd]')].map(b => b.getAttribute('data-axio-task-cmd')),
  dispatchButtons: [...document.querySelectorAll('[data-axio-dispatch-cmd]')].map(b => b.getAttribute('data-axio-dispatch-cmd')),
  emptyText: document.querySelector('[data-axio-view="board"]')?.textContent?.slice(0, 200) ?? null,
  // What the endpoint serves right now, for comparison with what was rendered.
  panelSurface: await fetch('/axio-bridge/command/surface', { credentials: 'same-origin' })
    .then(res => res.json())
    .then(body => ({ stoppable: body.stoppable, eventSeq: body.eventSeq })),
}))
console.log(JSON.stringify(dom, null, 2))

await browser.close()
harness.kill()
const owned = join(boot.root, 'owned.json')
if (existsSync(owned)) for (const c of JSON.parse(readFileSync(owned, 'utf8')).children) { try { process.kill(c.pid) } catch { /* gone */ } }
process.exit(0)
