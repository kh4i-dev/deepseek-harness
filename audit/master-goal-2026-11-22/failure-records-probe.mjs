// Surface the swallowed import error: probe the module system's failure records.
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
const dump = await page.evaluate(() => {
  const out = {}
  // 1. __ModuleLoader__ facade shape.
  const ml = window.__ModuleLoader__
  out.moduleLoaderKeys = ml ? Object.keys(ml) : null
  // 2. Quét globalThis tìm các registry có lỗi liên quan axioren.
  const hits = []
  for (const key of Object.keys(window)) {
    try {
      const v = window[key]
      if (v && typeof v === 'object') {
        const s = JSON.stringify(v)
        if (s && s.includes('axioren') && s.length < 100000) {
          const axiorenContext = s.slice(Math.max(0, s.indexOf('axioren') - 150), s.indexOf('axioren') + 300)
          hits.push({ key, context: axiorenContext.slice(0, 450) })
        }
      }
    } catch { /* circular — skip */ }
  }
  out.globalHits = hits.slice(0, 6)
  return out
})
ws_close: {
  // best-effort close
}
console.log(JSON.stringify(dump, null, 1).slice(0, 3000))
await browser.close()
harness.kill()
process.exit(0)
