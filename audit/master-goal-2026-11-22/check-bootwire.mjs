// Boot harness, dump the boot wire entries, check for the observability client row.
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
const page = await browser.newPage()
await page.goto(url, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(15_000)
const dump = await page.evaluate(() => {
  const boot = window.__DSH_BOOT__
  const entries = boot?.entries ?? []
  const obsRow = entries.find(e => (e.id ?? '').includes('axioren'))
  return {
    totalEntries: entries.length,
    obsRow: obsRow ?? null,
    axiorenRows: entries.filter(e => (e.id ?? '').toLowerCase().includes('axioren') || (e.id ?? '').toLowerCase().includes('jev')).map(e => e.id),
  }
})
console.log('BOOT WIRE:', JSON.stringify(dump, null, 1))
// Nếu row có → thử load client bundle URL.
if (dump.obsRow) {
  const fetchCheck = await page.evaluate(async (row) => {
    const response = await fetch(row.url, { credentials: 'same-origin' })
    return { url: row.url, status: response.status, bytes: (await response.text()).length }
  }, dump.obsRow)
  console.log('CLIENT BUNDLE FETCH:', JSON.stringify(fetchCheck))
}
await browser.close()
harness.kill()
process.exit(0)
