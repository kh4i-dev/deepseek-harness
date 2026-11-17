// Identify the mask that intercepts pointer events in the regenerated profile:
// which dialog owns it, and why it is open on a fresh workspace.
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
console.log('root:', boot.root)

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1680, height: 1000 } })
await page.goto(boot.url, { waitUntil: 'load' })
await new Promise(r => setTimeout(r, 14000))

const info = await page.evaluate(() => {
  const masks = [...document.querySelectorAll('[class*="mask"]')].map(m => ({
    cls: m.className,
    hidden: m.getAttribute('aria-hidden'),
    parentRole: m.parentElement?.getAttribute('role') ?? null,
    parentText: (m.parentElement?.textContent ?? '').slice(0, 60),
    display: getComputedStyle(m).display,
    visibility: getComputedStyle(m).visibility,
    pointerEvents: getComputedStyle(m).pointerEvents,
    opacity: getComputedStyle(m).opacity,
    w: Math.round(m.getBoundingClientRect().width),
    h: Math.round(m.getBoundingClientRect().height),
  }))
  const dialogs = [...document.querySelectorAll('[role="dialog"], dialog')].map(d => ({
    label: d.getAttribute('aria-label'),
    text: (d.textContent ?? '').slice(0, 160),
  }))
  return { masks, dialogs, title: document.title }
})
console.log(JSON.stringify(info, null, 2))

await browser.close()
harness.kill()
const owned = join(boot.root, 'owned.json')
if (existsSync(owned)) for (const c of JSON.parse(readFileSync(owned, 'utf8')).children) { try { process.kill(c.pid) } catch { /* gone */ } }
process.exit(0)
