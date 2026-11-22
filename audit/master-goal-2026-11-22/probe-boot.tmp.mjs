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
const url = await (async () => { for (let i = 0; i < 90; i++) { if (scratchRoot) { const p = path.join(scratchRoot, 'web.log'); if (fs.existsSync(p)) { const m = /dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/.exec(fs.readFileSync(p, 'utf8')); if (m) return m[1] } } await new Promise(r => setTimeout(r, 500)) } throw new Error('no web url') })()
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } })
await page.goto(url, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(12_000)
const dump = await page.evaluate(() => {
  const boot = window.__DSH_BOOT__ ?? null
  const rows = boot?.entries ?? boot?.plugins ?? boot?.modules ?? []
  const names = Array.isArray(rows) ? rows.map(r => (r && typeof r === 'object') ? JSON.stringify(r).slice(0, 200) : String(r).slice(0, 80)) : []
  return {
    bootKeys: boot ? Object.keys(boot) : null,
    pluginNames: names,
    hasObservability: names.some(n => String(n).includes('axioren') || String(n).includes('observability')),
  }
})
console.log('BOOT:', JSON.stringify(dump, null, 1))
// Thử fetch client bundle của observability qua các đường khả dĩ.
const candidates = [
  '/plugins/@deepseek-ai/dsh-axioren-observability/client.js',
  '/plugins/axioren-observability/client.js',
  '/@deepseek-ai/dsh-axioren-observability/client.js',
  '/plugin-client/axioren-observability.js',
]
for (const candidate of candidates) {
  const status = await page.evaluate(async (u) => { try { const r = await fetch(u, { credentials: 'same-origin' }); return r.status } catch { return 'ERR' } }, candidate)
  console.log('fetch', candidate, '→', status)
}
await browser.close()
harness.kill()
