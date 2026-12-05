// Apps tab proof: the registry reads the catalog while the journal is empty,
// then shows real system facts after a goal created in the UI has settled.
// Asserts state before every capture (the lesson from the byte-identical
// screenshots) and captures console.error/pageerror throughout.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const { chromium } = await import('file:///E:/Workspace/Projects/Axioren/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs')

const REPO = 'E:/Workspace/Projects/Axioren'
const OUT = join(REPO, 'audit/gate35-closeout/screenshots')
mkdirSync(OUT, { recursive: true })
const startedAt = Date.now()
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
let pageErrors = 0
page.on('pageerror', e => { pageErrors += 1; console.log('PAGEERROR:', String(e).slice(0, 200)) })
page.on('console', (msg) => { if (msg.type() === 'error') console.log('CONSOLEERROR:', msg.text().slice(0, 200)) })
await page.goto(boot.url, { waitUntil: 'load' })
await new Promise(r => setTimeout(r, 14000))
for (let i = 0; i < 12; i += 1) {
  const notice = page.getByRole('dialog', { name: 'Preview Notice' })
  if (await notice.count() === 0) break
  const ok = notice.getByRole('button').last()
  if (await ok.count() === 0) break
  await ok.click({ timeout: 5000 }).catch(() => undefined)
  await page.waitForTimeout(400)
}
const nav = page.getByRole('button', { name: /AXIOREN/ })
for (let i = 0; i < await nav.count(); i += 1) {
  const text = (await nav.nth(i).textContent()) ?? ''
  if (!/·/.test(text)) { await nav.nth(i).click({ timeout: 10_000 }).catch(() => undefined); break }
}
await new Promise(r => setTimeout(r, 2500))

// 1) Apps tab on an empty journal: the catalog still lists both executors and
//    the budget line must be UNKNOWN, not invented.
await page.locator('[data-axio-ws-tab="apps"]').click()
await page.locator('[data-axio-view="apps"]').waitFor({ timeout: 10_000 })
const empty = await page.evaluate(() => {
  const cards = [...document.querySelectorAll('[data-axio-app]')].map((card) => ({
    id: card.getAttribute('data-axio-app'),
    text: (card.textContent || '').slice(0, 160),
    unknowns: card.querySelectorAll('[data-axio-unknown]').length,
  }))
  const facts = [...document.querySelectorAll('[data-axio-apps-system] div')].map((row) => (row.textContent || '').trim()).filter((t) => t.length > 0 && t.length < 80)
  return { cards, factRows: facts.slice(0, 12), unknowns: document.querySelectorAll('[data-axio-app] [data-axio-unknown]').length }
})
console.log('APPS_EMPTY', JSON.stringify(empty, null, 2))
if (empty.cards.length !== 2) { console.log('FAIL: expected 2 catalog executor cards'); process.exitCode = 1 }
if (empty.unknowns === 0) { console.log('FAIL: empty journal must show UNKNOWN budget, not invented data'); process.exitCode = 1 }

// 2) Create a real goal, wait for VERIFIED, then re-read the system facts.
await page.locator('[data-axio-ws-tab="work"]').click()
await page.locator('[data-axio-goal-text]').fill('apps system probe')
await page.locator('[data-axio-goal-complexity]').selectOption('focused')
await page.locator('[data-axio-goal-artifact]').fill('audit/apps-probe.md')
await page.locator('[data-axio-goal-create]').click()
const ack = await page.locator('[data-axio-goal-ack="ok"]').textContent()
const goalId = /goal (\S+)/.exec(ack ?? '')?.[1] ?? ''
console.log('goal created:', goalId)
for (let i = 0; i < 120; i += 1) {
  const verdict = await page.evaluate(async (id) => {
    const projection = await (await fetch('/axio-bridge/projection', { credentials: 'same-origin' })).json()
    return (projection.goals ?? []).find((g) => g.goalId === id)?.verdict ?? 'pending'
  }, goalId)
  if (verdict === 'verified' || verdict === 'failed' || verdict === 'rejected') { console.log('goal verdict:', verdict); break }
  await new Promise(r => setTimeout(r, 2000))
}
await page.locator('[data-axio-ws-tab="apps"]').click()
await page.locator('[data-axio-view="apps"]').waitFor({ timeout: 10_000 })
await new Promise(r => setTimeout(r, 1200))
const withData = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('[data-axio-apps-system] div')].map((row) => (row.textContent || '').trim()).filter((t) => t.length > 0 && t.length < 80)
  const cards = [...document.querySelectorAll('[data-axio-app]')].map((card) => ({
    id: card.getAttribute('data-axio-app'),
    text: (card.textContent || '').slice(0, 200),
  }))
  return { factRows: rows.slice(0, 12), cards }
})
console.log('APPS_WITH_DATA', JSON.stringify(withData, null, 2))
const eventRow = withData.factRows.find((row) => row.startsWith('journal events'))
const eventCount = eventRow == null ? 0 : Number((eventRow.match(/(\d+)/) ?? [])[1] ?? 0)
if (!(eventCount > 0)) { console.log(`FAIL: journal events row missing or zero (${eventRow})`); process.exitCode = 1 }

// 3) The gate buttons exist on the Apps tab and are enabled by the real surface.
const gateButtons = await page.evaluate(() => ({
  pause: document.querySelector('[data-axio-apps-cmd="dispatch.pause"]')?.disabled ?? null,
  resume: document.querySelector('[data-axio-apps-cmd="dispatch.resume"]')?.disabled ?? null,
}))
console.log('APPS_GATE_BUTTONS', JSON.stringify(gateButtons))
if (gateButtons.pause !== false || gateButtons.resume !== false) { console.log('FAIL: surface-backed gate buttons must be enabled'); process.exitCode = 1 }

await page.screenshot({ path: join(OUT, 'apps-with-data-light.png') })
await page.emulateMedia({ colorScheme: 'dark' })
await page.waitForTimeout(500)
await page.screenshot({ path: join(OUT, 'apps-with-data-dark.png') })

console.log('PAGEERRORS_TOTAL:', pageErrors)
if (pageErrors > 0) process.exitCode = 1
await browser.close()
harness.kill()
const owned = join(boot.root, 'owned.json')
if (existsSync(owned)) for (const c of JSON.parse(readFileSync(owned, 'utf8')).children) { try { process.kill(c.pid) } catch { /* gone */ } }
process.exit(process.exitCode ?? 0)
