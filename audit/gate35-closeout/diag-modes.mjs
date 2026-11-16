// Verify the Direct | Orchestrate switch: each mode must render its own surface,
// and Direct must hand back to the shell's Conversation panel without error.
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
page.on('pageerror', e => console.log('PAGEERROR:', String(e).slice(0, 250)))
await page.addInitScript(() => {
  const errors = []
  window.__axioErr = errors
  const original = console.error.bind(console)
  console.error = (...args) => { errors.push(args.map(a => String(a)).join(' ').slice(0, 300)); original(...args) }
})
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

const candidates = page.getByRole('button', { name: /AXIOREN/ })
for (let i = 0; i < await candidates.count(); i += 1) {
  const text = (await candidates.nth(i).textContent()) ?? ''
  if (!/·/.test(text)) { await candidates.nth(i).click({ timeout: 10_000 }).catch(() => undefined); break }
}
await new Promise(r => setTimeout(r, 3000))

const read = async () => page.evaluate(() => ({
  modes: [...document.querySelectorAll('[data-axio-mode]')].map(b => ({ id: b.getAttribute('data-axio-mode'), selected: b.getAttribute('aria-selected') })),
  orchestrateTabs: document.querySelectorAll('[data-axio-ws-tab]').length,
  directPanel: document.querySelectorAll('[data-axio-direct]').length,
  inspector: document.querySelectorAll('[data-axio-ws-inspector]').length,
  overview: document.querySelectorAll('[data-axio-inspector-overview]').length,
  summaryPills: [...document.querySelectorAll('[data-axio-summary-pill]')].map(e => e.textContent),
  recentGoalsHint: (document.querySelector('[data-axio-inspector-overview]')?.textContent ?? '').slice(0, 90),
}))
console.log('INITIAL:', JSON.stringify(await read()))

// Probe each orchestrate tab's rendered view before switching modes.
for (const t of ['work','board','graph','review','agents']) {
  const btn = page.locator('[data-axio-ws-tab="' + '$' + '{t}"]')
  const box = await btn.boundingBox().catch(() => null)
  console.log('  box', t, JSON.stringify(box))
  await btn.click({ timeout: 4000 }).catch((e) => console.log('  click error', String(e).slice(0,80)))
  await new Promise(r => setTimeout(r, 700))
  const v = await page.evaluate(() => ({ views: [...document.querySelectorAll('[data-axio-view]')].map(e => e.getAttribute('data-axio-view')), empty: [...document.querySelectorAll('[data-axio-empty]')].map(e => (e.textContent||'').slice(0,60)) }))
  const sel = await page.evaluate(() => [...document.querySelectorAll('[data-axio-ws-tab]')].map(b => ({ id: b.getAttribute('data-axio-ws-tab'), selected: b.getAttribute('aria-selected') })))
  console.log('TAB', t, JSON.stringify(v), 'selected=', JSON.stringify(sel))
}
await page.locator('[data-axio-mode="direct"]').click()
await new Promise(r => setTimeout(r, 900))
console.log('AFTER DIRECT:', JSON.stringify(await read()))
console.log('ERRORS:', JSON.stringify(await page.evaluate(() => (window.__axioErr ?? []).slice(-4))))
await page.screenshot({ path: join(OUT, 'mode-direct-light.png') })
await page.emulateMedia({ colorScheme: 'dark' })
await page.waitForTimeout(400)
await page.screenshot({ path: join(OUT, 'mode-direct-dark.png') })
await page.emulateMedia({ colorScheme: 'light' })

// Direct's button must hand back to the shell's Conversation panel.
const back = page.locator('[data-axio-direct-open]')
console.log('open-conversation button present:', await back.count())
if (await back.count() > 0) {
  await back.click()
  await new Promise(r => setTimeout(r, 2000))
  console.log('after handoff, workspace still mounted:', await page.locator('[data-axio-workspace]').count())
}

await page.locator('[data-axio-workspace]').count().then(async (n) => {
  if (n === 0) {
    // Panel switched away; return via the sidebar entry.
    const list = page.getByRole('button', { name: /^AXIOREN$/ })
    if (await list.count() > 0) await list.first().click().catch(() => undefined)
    await new Promise(r => setTimeout(r, 2000))
  }
})
await page.locator('[data-axio-mode="orchestrate"]').click().catch(() => undefined)
await new Promise(r => setTimeout(r, 900))
console.log('AFTER ORCHESTRATE:', JSON.stringify(await read()))

await browser.close()
harness.kill()
const owned = join(boot.root, 'owned.json')
if (existsSync(owned)) for (const c of JSON.parse(readFileSync(owned, 'utf8')).children) { try { process.kill(c.pid) } catch { /* gone */ } }
process.exit(0)
