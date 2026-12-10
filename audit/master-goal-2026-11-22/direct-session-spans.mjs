// THE FINAL EVIDENCE: run a task in the Direct chat session, then the
// Observability dashboard (scoped to THIS session) shows the live spans.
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
// 1. Gõ task vào Direct chat composer + gửi (nút mũi tên tại ~(1434, 622)).
await page.mouse.click(1000, 560)
await wait(500)
await page.keyboard.insertText('Liệt kê tên các file .md trong thư mục hiện tại bằng công cụ list.')
await wait(800)
await page.mouse.click(1434, 622)
console.log('task sent')
// 2. Chờ session chạy xong (model + tool — tối đa 3 phút).
await wait(150_000)
// 3. Mở Observability tab (right sidebar đã mở sẵn sau khi chat chạy).
const openRight = page.getByRole('button', { name: 'Open right sidebar' })
if (await openRight.count()) { await openRight.click({ timeout: 5000 }).catch(() => {}); await wait(2000) }
const tabs = await page.evaluate(() => {
  const vw = window.innerWidth
  return [...document.querySelectorAll('button, [role="tab"]')]
    .filter(el => { const r = el.getBoundingClientRect(); return r.left > vw * 0.55 && r.width > 0 && el.offsetParent !== null })
    .map(el => ({ text: (el.textContent ?? '').trim().slice(0, 30), x: Math.round(el.getBoundingClientRect().left), y: Math.round(el.getBoundingClientRect().top) }))
    .filter(e => /axioren|observab/i.test(e.text))
})
console.log('OBS TABS:', JSON.stringify(tabs))
if (tabs.length > 0) {
  const t = tabs[0]
  await page.evaluate(({ x, y }) => { document.elementFromPoint(x, y)?.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true })) }, { x: t.x + 10, y: t.y + 10 })
  await wait(4000)
  console.log('dashboard opened')
}
// 4. Screenshot + đo text xem spans hiện chưa.
const check = await page.evaluate(() => {
  const text = document.body.innerText
  return { hasNoTelemetry: text.includes('No telemetry recorded yet'), hasSpans: /span|trace|model|tool/i.test(text), tail: text.slice(-600) }
})
console.log('CHECK:', JSON.stringify(check).slice(0, 800))
await page.screenshot({ path: path.join(repo, 'audit/master-goal-2026-11-22/direct-session-spans.png') })
console.log('screenshot saved')
await browser.close()
harness.kill()
process.exit(0)
