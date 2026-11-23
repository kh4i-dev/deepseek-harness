// Fetch the observability client bundle and eval it — surface the real error.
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
const page = await browser.newPage()
await page.goto(url, { waitUntil: 'domcontentloaded' })
await wait(20_000)
const result = await page.evaluate(async () => {
  const row = (window.__DSH_BOOT__?.entries ?? []).find(e => (e.id ?? '').includes('axioren'))
  if (!row) return { error: 'no row' }
  const response = await fetch(row.url, { credentials: 'same-origin' })
  const text = await response.text()
  const head = text.slice(0, 300)
  try {
    // eslint-disable-next-line no-new-func
    const fn = new Function(text)
    fn()
    return { ok: true, bytes: text.length, head }
  } catch (error) {
    return { ok: false, bytes: text.length, error: String(error).slice(0, 500), head }
  }
})
console.log(JSON.stringify(result, null, 1))
await browser.close()
harness.kill()
process.exit(0)
