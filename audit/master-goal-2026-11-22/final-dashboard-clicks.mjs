// THE final 2 clicks: Open Direct chat → right sidebar → Axioren tab → screenshot.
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
// Vào workspace trước (nút Open Direct chat ở đó).
const wsButton = page.getByRole('button', { name: 'AXIOREN Orchestrate', exact: true })
if (await wsButton.count()) await wsButton.click({ timeout: 5000 }).catch(() => {})
await wait(4000)
// CLICK 1: Open Direct chat.
const directBtn = page.getByRole('button', { name: 'Open Direct chat' })
if (await directBtn.count()) { await directBtn.click({ timeout: 5000 }); console.log('Direct chat opened') } else { console.log('Open Direct chat button not found'); }
await wait(4000)
// CLICK 1b: mở right sidebar nếu đang đóng.
const openRight = page.getByRole('button', { name: 'Open right sidebar' })
if (await openRight.count()) { await openRight.click({ timeout: 5000 }); console.log('right sidebar opened'); await wait(2000) }
// CLICK 2: tìm + click tab Axioren trong right sidebar.
const tabs = await page.evaluate(() => {
  const vw = window.innerWidth
  return [...document.querySelectorAll('button, [role="tab"]')]
    .filter(el => { const r = el.getBoundingClientRect(); return r.left > vw * 0.55 && r.width > 0 && el.offsetParent !== null })
    .map(el => ({ aria: el.getAttribute('aria-label'), text: (el.textContent ?? '').trim().slice(0, 30), x: Math.round(el.getBoundingClientRect().left), y: Math.round(el.getBoundingClientRect().top) }))
    .filter(e => /axioren|observab/i.test((e.aria ?? '') + (e.text ?? '')))
})
console.log('AXIOREN TABS:', JSON.stringify(tabs))
if (tabs.length > 0) {
  const t = tabs[0]
  await page.evaluate(({ x, y }) => { document.elementFromPoint(x, y)?.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true })) }, { x: t.x + 10, y: t.y + 10 })
  await wait(3500)
  console.log('tab clicked at', t.x, t.y)
} else {
  console.log('no axioren tab found — dumping all right-side buttons')
  const all = await page.evaluate(() => {
    const vw = window.innerWidth
    return [...document.querySelectorAll('button, [role="tab"]')]
      .filter(el => { const r = el.getBoundingClientRect(); return r.left > vw * 0.55 && r.width > 0 && el.offsetParent !== null })
      .map(el => ({ aria: el.getAttribute('aria-label'), text: (el.textContent ?? '').trim().slice(0, 25) })).slice(0, 15)
  })
  console.log(JSON.stringify(all))
}
await page.screenshot({ path: path.join(repo, 'audit/master-goal-2026-11-22/dashboard-final.png') })
console.log('screenshot saved')
await browser.close()
harness.kill()
process.exit(0)
