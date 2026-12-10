import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const repo = path.resolve(import.meta.dirname, '../..')
const { chromium } = createRequire(path.join(repo, 'apps/web/package.json'))('playwright')

const BASE = 'http://127.0.0.1:3081'
const TOKEN = process.argv[2] ?? ''
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1500, height: 900 } })
page.setDefaultTimeout(15000)

const planLog = []
page.on('request', (r) => { if (r.url().includes('/axio-bridge/plan')) planLog.push({ type: 'req', url: r.url(), method: r.method(), postData: r.postData() }) })
page.on('response', async (r) => { if (r.url().includes('/axio-bridge/plan')) { const t = await r.text().catch(() => ''); planLog.push({ type: 'res', status: r.status(), body: t.slice(0, 500) }) } })

const readCfg = async (label) => {
  const cfg = await page.locator('[data-axio-swarm-config]').textContent().catch(() => null)
  const ls = await page.evaluate(() => localStorage.getItem('axio.pool.v4'))
  console.log(`[${label}] cfg="${(cfg ?? '').replace(/\s+/g, ' ').trim()}" ls=${ls}`)
}

const closePopover = async () => {
  // Click ra ngoài (composer) để đóng
  await page.locator('[data-composer-input]').first().click({ force: true })
  await page.waitForTimeout(300)
}

await page.goto(`${BASE}/?token=${TOKEN}`, { waitUntil: 'domcontentloaded' })
await page.locator('[data-composer-input]').first().waitFor({ state: 'visible', timeout: 30000 })

// dismiss notice
for (let i = 0; i < 30; i++) {
  const notice = page.getByRole('dialog', { name: 'Preview Notice' })
  if (await notice.count() === 0) { if (i > 3) break; await page.waitForTimeout(300); continue }
  const ack = notice.getByRole('button', { name: 'Continue' })
  const t = await ack.count() > 0 ? ack : notice.getByRole('button').last()
  await t.click({ timeout: 5000 }).catch(() => {}); await page.waitForTimeout(300)
}

const ns = page.getByRole('button', { name: 'New session', exact: true }).filter({ hasText: 'New Session' }).first()
if (await ns.count() > 0) { await ns.click(); await page.waitForTimeout(700) }

// Nhập draft
await page.locator('[data-composer-input][contenteditable="true"]').first().click()
await page.locator('[data-composer-input][contenteditable="true"]').first().fill('audit preview plan')
await page.waitForTimeout(200)

// Bật Swarm
await page.locator('[data-axio-orchestrate-toggle]').click()
await page.waitForTimeout(400)

// Mở config
await page.locator('[data-axio-swarm-config]').click()
await page.waitForTimeout(400)
await readCfg('A: mở cfg env')

// Tab Leader → chọn GLM
await page.locator('.ax-pop-head .ax-seg button', { hasText: 'Leader' }).click()
await page.waitForTimeout(400)
await page.locator('.ax-popover-body .ax-pop-item').nth(1).click() // GLM
await page.waitForTimeout(400)
await readCfg('B: sau chọn GLM Leader')

// Tab Pool → Use All Ready
await page.locator('.ax-pop-head .ax-seg button', { hasText: 'Pool' }).click()
await page.waitForTimeout(400)
await page.getByRole('button', { name: 'Use All Ready' }).click()
await page.waitForTimeout(400)
await readCfg('C: sau Use All Ready')

// ĐÓNG POPOVER QUAN TRỌNG
await closePopover()
await readCfg('D: sau đóng popover')

// Preview Plan
const pp = page.locator('[data-axio-plan-preview]')
const disabled = await pp.isDisabled()
console.log(`Preview Plan disabled: ${disabled}`)
if (!disabled) {
  await pp.click({ force: true })
  console.log('Clicked Preview Plan')
  await page.waitForTimeout(15000)
  await readCfg('E: sau Preview Plan 15s')
  console.log('planLog:', JSON.stringify(planLog, null, 2))
  const toast = await page.locator('.ax-toast, [data-axio-toast]').textContent().catch(() => null)
  console.log('toast:', toast)
} else {
  console.log('Preview Plan disabled - cannot click')
}

console.log('PLAN REQUESTS:', planLog.length)
await browser.close()
