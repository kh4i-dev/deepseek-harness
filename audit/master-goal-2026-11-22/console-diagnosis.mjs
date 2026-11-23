// Console diagnosis: capture ALL page console output during boot, find the
// observability client bundle load/registration errors.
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
const consoleLines = []
page.on('console', msg => { consoleLines.push(`[${msg.type()}] ${msg.text().slice(0, 300)}`) })
page.on('pageerror', err => { consoleLines.push(`[PAGEERROR] ${String(err).slice(0, 400)}`) })
page.on('requestfailed', req => { consoleLines.push(`[REQFAIL] ${req.url().slice(0, 120)} — ${req.failure()?.errorText}`) })
await page.goto(url, { waitUntil: 'domcontentloaded' })
await wait(20_000)
// Lọc các dòng liên quan observability/axioren + mọi error.
const relevant = consoleLines.filter(l => /axioren|observab|error|fail|throw/i.test(l))
console.log('TOTAL CONSOLE LINES:', consoleLines.length)
console.log('RELEVANT:', JSON.stringify(relevant.slice(0, 20), null, 1))
// Kiểm tra: bundle có được fetch không + module có register không.
const state = await page.evaluate(() => {
  const perf = performance.getEntriesByType('resource').filter(e => e.name.includes('axioren')).map(e => ({ url: e.name.slice(-60), status: 'loaded' }))
  return { axiorenResources: perf }
})
console.log('AXIOREN RESOURCES:', JSON.stringify(state))
await browser.close()
harness.kill()
process.exit(0)
