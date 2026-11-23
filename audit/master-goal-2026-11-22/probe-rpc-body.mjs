// Boot harness with observability, POST the rpc, dump the FULL body envelope.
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
const rpc = await page.evaluate(async () => {
  const response = await fetch('/axioren-observability/spans.list', {
    method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin',
    body: JSON.stringify({ type: 'client-request', rpcId: 'probe-1', method: 'spans.list', payload: { sessionId: 'probe-session', sinceSeq: -1 } }),
  })
  const body = await response.json().catch(() => 'unparseable')
  return { status: response.status, body }
})
console.log('RPC FULL:', JSON.stringify(rpc).slice(0, 600))
await browser.close()
harness.kill()
process.exit(0)
