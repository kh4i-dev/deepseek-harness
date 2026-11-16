// Verify the AXIOREN workspace panel registered in the main area: the sidebar
// must list it, selecting it must render the full-width workspace, and the
// journal-backed views must paint.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs'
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
console.log('root:', boot.root)

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1680, height: 1000 } })
page.on('pageerror', e => console.log('PAGEERROR:', String(e).slice(0, 300)))
page.on('console', m => { if (m.type() === 'error') console.log('CONSOLE.ERROR:', m.text().slice(0, 300)) })
await page.goto(boot.url, { waitUntil: 'load' })
await new Promise(r => setTimeout(r, 14000))

// Acknowledge the product preview notice so the shell is usable.
for (let i = 0; i < 12; i += 1) {
  const notice = page.getByRole('dialog', { name: 'Preview Notice' })
  if (await notice.count() === 0) break
  const ok = notice.getByRole('button').last()
  if (await ok.count() === 0) break
  await ok.click({ timeout: 5000 }).catch(() => undefined)
  await page.waitForTimeout(500)
}
await new Promise(r => setTimeout(r, 1500))

const panels = await page.evaluate(() => ({
  mainKeys: [...document.querySelectorAll('[data-global-panel], [data-panel]')].map(el => el.getAttribute('data-global-panel') ?? el.getAttribute('data-panel')),
  navButtons: [...document.querySelectorAll('button')].map(b => (b.textContent ?? '').trim()).filter(t => /AXIOREN/i.test(t)).slice(0, 5),
  workspaceMounted: document.querySelectorAll('[data-axio-workspace]').length,
}))
console.log('BEFORE SELECT:', JSON.stringify(panels, null, 2))

// Click the sidebar's AXIOREN navigation entry: the panel-list row whose
// accessible name is AXIOREN (the icon and label share one button).
const candidates = page.getByRole('button', { name: /AXIOREN/ })
console.log('AXIOREN-named buttons:', await candidates.count())
let clicked = false
for (let i = 0; i < await candidates.count() && !clicked; i += 1) {
  const candidate = candidates.nth(i)
  const text = (await candidate.textContent()) ?? ''
  // The workspace launcher reads "AXIOREN workspace (…)" and is not the panel row.
  if (/workspace \(/i.test(text)) continue
  await candidate.click({ timeout: 10_000 })
  clicked = true
}
console.log('clicked panel row:', clicked)
await new Promise(r => setTimeout(r, 3000))

const after = await page.evaluate(() => ({
  workspaceMounted: document.querySelectorAll('[data-axio-workspace]').length,
  tabs: [...document.querySelectorAll('[data-axio-ws-tab]')].map(b => b.textContent),
  summary: document.querySelector('[data-axio-ws-summary]')?.textContent ?? null,
  inspector: document.querySelectorAll('[data-axio-ws-inspector]').length,
  mainWidth: document.querySelector('[data-axio-ws-main]')?.getBoundingClientRect().width ?? null,
}))
console.log('AFTER SELECT:', JSON.stringify(after, null, 2))

mkdirSync(join(REPO, 'audit/gate35-closeout/screenshots'), { recursive: true })
await page.screenshot({ path: join(REPO, 'audit/gate35-closeout/screenshots/workspace-light.png') })
await page.emulateMedia({ colorScheme: 'dark' })
await new Promise(r => setTimeout(r, 600))
await page.screenshot({ path: join(REPO, 'audit/gate35-closeout/screenshots/workspace-dark.png') })
console.log('screenshots written')

await browser.close()
harness.kill()
const owned = join(boot.root, 'owned.json')
if (existsSync(owned)) for (const c of JSON.parse(readFileSync(owned, 'utf8')).children) { try { process.kill(c.pid) } catch { /* gone */ } }
process.exit(0)
