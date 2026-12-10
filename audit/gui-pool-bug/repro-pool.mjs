import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const repo = path.resolve(import.meta.dirname, '../..')
const { chromium } = createRequire(path.join(repo, 'apps/web/package.json'))('playwright')

const BASE = 'http://127.0.0.1:3081'
const TOKEN = process.argv[2] ?? ''
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1500, height: 900 } })
page.setDefaultTimeout(8000)
const errs = []
page.on('pageerror', (e) => errs.push(`pageerror: ${e.message}`))
page.on('console', (m) => { if (m.type() === 'error') errs.push(`console: ${m.text()}`) })

const read = async (label) => {
  const cfg = await page.locator('[data-axio-swarm-config]').textContent().catch(() => null)
  const poolBtn = await page.locator('[data-axio-pool-trigger]').textContent().catch(() => null)
  const ls = await page.evaluate(() => localStorage.getItem('axio.pool.v4'))
  console.log(`[${label}] cfgBtn="${(cfg ?? '').replace(/\s+/g, ' ').trim()}" poolBtn="${(poolBtn ?? '').replace(/\s+/g, ' ').trim()}" ls=${ls}`)
}

await page.goto(`${BASE}/?token=${TOKEN}`, { waitUntil: 'domcontentloaded' })
await page.locator('[data-composer-input]').first().waitFor({ state: 'visible', timeout: 30000 })
// dismiss notice
for (let i = 0; i < 30; i++) {
  const notice = page.getByRole('dialog', { name: 'Preview Notice' })
  if (await notice.count() === 0) { if (i > 3) break; await page.waitForTimeout(300); continue }
  const ack = notice.getByRole('button', { name: 'Continue' })
  const t = await ack.count() > 0 ? ack : notice.getByRole('button').last()
  await t.click({ timeout: 5000 }).catch(() => {})
  await page.waitForTimeout(300)
}
await page.evaluate(() => localStorage.removeItem('axio.pool.v4'))
const ns = page.getByRole('button', { name: 'New session', exact: true }).filter({ hasText: 'New Session' }).first()
if (await ns.count() > 0) { await ns.click(); await page.waitForTimeout(700) }
await page.locator('[data-composer-input][contenteditable="true"]').first().click()
await page.locator('[data-composer-input][contenteditable="true"]').first().fill('repro pool state')
await page.locator('[data-axio-orchestrate-toggle]').click()
await page.waitForTimeout(500)
await page.locator('[data-axio-swarm-config]').click()
await page.waitForTimeout(400)
await read('A: mở cfg (env tab)')

await page.locator('.ax-pop-head .ax-seg button', { hasText: 'Pool' }).click()
await page.waitForTimeout(400)
await read('A2: tab Pool')
await page.getByRole('button', { name: 'Use All Ready' }).click()
await page.waitForTimeout(400)
await read('B: sau Use All Ready')

await page.locator('.ax-pop-head .ax-seg button', { hasText: 'Leader' }).click()
await page.waitForTimeout(400)
await page.locator('.ax-popover-body .ax-pop-item').first().click()
await page.waitForTimeout(400)
await read('C: sau chọn Leader')

const worktree = page.locator('[role="radio"]', { hasText: 'Worktree' })
await worktree.click()
await page.waitForTimeout(400)
await read('D: sau chọn Worktree')

await page.locator('[data-axio-swarm-config]').click() // đóng
await page.waitForTimeout(300)
await page.locator('[data-axio-swarm-config]').click() // mở lại
await page.waitForTimeout(400)
const tabs = await page.locator('.ax-pop-head .ax-seg button').evaluateAll((bs) => bs.map((b) => ({ t: b.textContent?.trim(), sel: b.getAttribute('aria-selected') })))
console.log('E: tabs khi mở lại =', JSON.stringify(tabs))

// Preview Plan: bắt response thật
let planResp = null
page.on('response', async (r) => { if (r.url().includes('/axio-bridge/plan')) planResp = { status: r.status(), body: await r.text().catch(() => '') } })
const pp = page.locator('[data-axio-plan-preview]')
console.log('Preview Plan disabled =', await pp.isDisabled())
await pp.click().catch((e) => console.log('plan click err:', e.message.slice(0, 100)))
await page.waitForTimeout(12000)
await read('F: sau Preview Plan 12s')
console.log('planResp =', planResp ? planResp.status + ' ' + planResp.body.slice(0, 200) : 'null')
const err = await page.locator('.ax-toast, [data-axio-toast]').textContent().catch(() => null)
console.log('toast =', err)
console.log('ERRORS:', errs.length ? errs.slice(0, 6) : 'none')
await browser.close()
