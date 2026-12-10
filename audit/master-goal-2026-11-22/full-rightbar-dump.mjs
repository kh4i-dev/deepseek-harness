// Dump ALL elements in the right sidebar region (any tag) to find the axioren tab.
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
await wait(18_000)
for (let i = 0; i < 12; i += 1) {
  const dialog = page.getByRole('dialog', { name: 'Preview Notice' })
  if (!(await dialog.isVisible().catch(() => false))) break
  await dialog.getByRole('button', { name: 'Continue', exact: true }).click().catch(() => {})
  await wait(1000)
}
const wsButton = page.getByRole('button', { name: 'AXIOREN Orchestrate', exact: true })
if (await wsButton.count()) await wsButton.click({ timeout: 5000 }).catch(() => {})
await wait(4000)
const dump = await page.evaluate(() => {
  const vw = window.innerWidth
  const els = [...document.querySelectorAll('*')]
    .filter(el => { const r = el.getBoundingClientRect(); return r.left > vw * 0.62 && r.width > 0 && r.height > 0 && r.top >= 0 && r.top < 200 && el.children.length <= 3 })
    .map(el => ({ tag: el.tagName, cls: (el.className || '').toString().slice(0, 45), text: (el.textContent ?? '').trim().slice(0, 25), aria: el.getAttribute('aria-label') }))
  return els.slice(0, 30)
})
console.log(JSON.stringify(dump, null, 1).slice(0, 2600))
await browser.close()
harness.kill()
process.exit(0)
