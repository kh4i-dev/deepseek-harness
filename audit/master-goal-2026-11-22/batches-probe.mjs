// Dump the boot wire batches structure — where did the observability row land?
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
    if (fs.existsSync(p)) { const m = /dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/.exec(fs.readFileSync(p, 'utf8')); if (m) return1(m) }
  }
  await wait(500)
}
function return1(m) { url = m[1] }
const browser = await chromium.launch()
const page = await browser.newPage()
await page.goto(url, { waitUntil: 'domcontentloaded' })
await wait(15_000)
const dump = await page.evaluate(() => {
  const boot = window.__DSH_BOOT__
  const batches = boot?.batches ?? []
  return {
    batchCount: batches.length,
    batches: batches.map((b, i) => ({ i, kind: b?.kind ?? typeof b, ids: (b?.ids ?? b ?? []).length })),
    obsInBatches: JSON.stringify(batches).includes('axioren'),
    firstBatchSample: JSON.stringify(batches[0] ?? null).slice(0, 400),
  }
})
console.log(JSON.stringify(dump, null, 1).slice(0, 1200))
await browser.close()
harness.kill()
process.exit(0)
