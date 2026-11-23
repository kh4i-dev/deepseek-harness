// Boot, dismiss, open workspace, dump the RIGHT SIDEBAR structure to find the Observability tab.
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
const repo = path.resolve(import.meta.dirname, '../..')
const { chromium } = createRequire(path.join(repo, 'apps/web/package.json'))('playwright')
const harness = spawn(process.execPath, [path.join(repo, 'audit/gate35-closeout/boot-profile.mjs')], {
  cwd: repo, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, AXIO_HARNESS_OBSERVABILITY: '1', AXIO_NIM_KEY: process.env.AXIO_NIM_KEY ?? '' },
})
let scratchRoot = null
harness.stdout.on('data', c => { const m = /ROOT (.+)/.exec(String(c)); if (m) scratchRoot = m[1].trim() })
const wait = ms => new Promise(r => setTimeout(r, ms))
let url = null
for (let i = 0; i < 90 && !url; i++) {
  if (scratchRoot) {
    const p = path.join(scratchRoot, 'web.log')
    if (fs.existsSync(p)) { const m = /dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/.exec(fs.readFileSync(p, 'utf8')); if (m) url = m[1] }
  }
  await wait(500)
}
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1680, height: 1000 } })
await page.goto(url, { waitUntil: 'domcontentloaded' })
await wait(15_000)
for (let i = 0; i < 12; i += 1) {
  const dialog = page.getByRole('dialog', { name: 'Preview Notice' })
  if (!(await dialog.isVisible().catch(() => false))) break
  await dialog.getByRole('button', { name: 'Continue', exact: true }).click().catch(() => {})
  await wait(1200)
}
const wsButton = page.getByRole('button', { name: 'AXIOREN Orchestrate', exact: true })
if (await wsButton.count()) await wsButton.click({ timeout: 5000 }).catch(() => {})
await wait(4000)
// Dump cấu trúc right sidebar: mọi element có role=tab hoặc class chứa tab, ở nửa phải màn hình.
const dump = await page.evaluate(() => {
  const vw = window.innerWidth
  const els = [...document.querySelectorAll('button, [role="tab"], [role="button"]')]
    .filter(el => { const r = el.getBoundingClientRect(); return r.left > vw * 0.6 && r.width > 0 && el.offsetParent !== null })
    .map(el => ({ tag: el.tagName, aria: el.getAttribute('aria-label'), text: (el.textContent ?? '').trim().slice(0, 30), cls: (el.className || '').toString().slice(0, 40), x: Math.round(el.getBoundingClientRect().left), y: Math.round(el.getBoundingClientRect().top) }))
  return els
})
console.log('RIGHT SIDEBAR ELEMENTS:', JSON.stringify(dump, null, 1).slice(0, 2200))
await page.screenshot({ path: path.join(repo, 'audit/master-goal-2026-11-22/right-sidebar.png') })
await browser.close()
harness.kill()
process.exit(0)
