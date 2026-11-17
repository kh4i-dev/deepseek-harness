// Why are the workspace tabs zero-sized? Report each tab's own geometry, its
// parent's, and whether a click actually changes the selected tab.
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const { chromium } = await import('file:///E:/Workspace/Projects/Axioren/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs')

const REPO = 'E:/Workspace/Projects/Axioren'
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
page.on('pageerror', e => console.log('PAGEERROR:', String(e).slice(0, 200)))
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

const geometry = await page.evaluate(() => {
  const out = { workspace: null, tabs: [], tabRow: null }
  const ws = document.querySelector('[data-axio-workspace]')
  if (ws !== null) {
    const r = ws.getBoundingClientRect()
    const s = getComputedStyle(ws)
    out.workspace = { w: r.width, h: r.height, display: s.display, flexDirection: s.flexDirection, height: s.height, overflow: s.overflow }
  }
  const row = document.querySelector('[data-axio-ws-tabs]')
  if (row !== null) {
    const r = row.getBoundingClientRect()
    const s = getComputedStyle(row)
    out.tabRow = { w: r.width, h: r.height, display: s.display, flexShrink: s.flexShrink, rects: row.getClientRects().length }
  }
  for (const b of document.querySelectorAll('[data-axio-ws-tab]')) {
    const r = b.getBoundingClientRect()
    const s = getComputedStyle(b)
    out.tabs.push({ id: b.getAttribute('data-axio-ws-tab'), w: r.width, h: r.height, display: s.display, vis: s.visibility, rects: b.getClientRects().length })
  }
  return out
})
console.log('GEOMETRY', JSON.stringify(geometry, null, 2))

// Click each tab and report whether the selection and the view change.
for (const t of ['work', 'graph', 'review', 'agents', 'replay', 'apps', 'board']) {
  await page.locator('[data-axio-ws-tab="' + t + '"]').click({ timeout: 5000 }).catch((e) => console.log('  click failed', t, String(e).slice(0, 60)))
  await new Promise(r => setTimeout(r, 800))
  const after = await page.evaluate(() => ({
    selected: [...document.querySelectorAll('[data-axio-ws-tab]')].filter(b => b.getAttribute('aria-selected') === 'true').map(b => b.getAttribute('data-axio-ws-tab')),
    views: [...document.querySelectorAll('[data-axio-view], [data-axio-review], [data-axio-workspace] [data-axio-empty]')].map(e => e.getAttribute('data-axio-view') ?? e.getAttribute('data-axio-review') ?? 'empty'),
  }))
  console.log('AFTER', t, JSON.stringify(after))
}

await browser.close()
harness.kill()
const owned = join(boot.root, 'owned.json')
if (existsSync(owned)) for (const c of JSON.parse(readFileSync(owned, 'utf8')).children) { try { process.kill(c.pid) } catch { /* gone */ } }
process.exit(0)
