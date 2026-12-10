// Go to Direct mode, open the right sidebar, find the Observability tab, screenshot.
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
// Ở Direct mode (mặc định) — mở right sidebar nếu đang đóng.
const openRight = page.getByRole('button', { name: /Open right sidebar/i })
if (await openRight.count()) { await openRight.click({ timeout: 5000 }).catch(() => {}); await wait(1500) }
// Tìm tab strip: mọi button/tab ở nửa phải với text/aria liên quan.
const tabs = await page.evaluate(() => {
  const vw = window.innerWidth
  const els = [...document.querySelectorAll('button, [role="tab"]')]
    .filter(el => { const r = el.getBoundingClientRect(); return r.left > vw * 0.55 && r.width > 0 && el.offsetParent !== null })
    .map(el => ({ aria: el.getAttribute('aria-label'), text: (el.textContent ?? '').trim().slice(0, 30), x: Math.round(el.getBoundingClientRect().left), y: Math.round(el.getBoundingClientRect().top) }))
  return els.slice(0, 20)
})
console.log('RIGHT SIDE TABS (Direct mode):', JSON.stringify(tabs, null, 1).slice(0, 1800))
// Click tab Axioren nếu thấy.
const obsTab = page.getByRole('tab', { name: /axioren|observability/i }).first()
if (await obsTab.count()) { await obsTab.click({ timeout: 5000 }).catch(() => {}); await wait(3000); console.log('OBS TAB CLICKED') }
else {
  const obsBtn = page.getByRole('button', { name: /axioren|observability/i }).first()
  if (await obsBtn.count()) { await obsBtn.click({ timeout: 5000 }).catch(() => {}); await wait(3000); console.log('OBS BTN CLICKED') }
}
await page.screenshot({ path: path.join(repo, 'audit/master-goal-2026-11-22/direct-obs-tab.png') })
console.log('screenshot saved')
await browser.close()
harness.kill()
process.exit(0)
