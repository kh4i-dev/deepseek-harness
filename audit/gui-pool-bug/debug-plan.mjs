import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const repo = path.resolve(import.meta.dirname, '../..')
const { chromium } = createRequire(path.join(repo, 'apps/web/package.json'))('playwright')

const BASE = 'http://127.0.0.1:3081'
const TOKEN = process.argv[2] ?? ''
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1500, height: 900 } })
page.setDefaultTimeout(10000)
const errs = []
page.on('pageerror', (e) => errs.push(`pageerror: ${e.message}`))
page.on('console', (m) => { if (m.type() === 'error') errs.push(`console: ${m.text()}`) })

const planLog = []
page.on('request', (r) => { if (r.url().includes('/axio-bridge/plan')) planLog.push({ type: 'req', url: r.url(), method: r.method(), postData: r.postData() }) })
page.on('response', async (r) => { if (r.url().includes('/axio-bridge/plan')) { const t = await r.text().catch(() => ''); planLog.push({ type: 'res', status: r.status(), body: t.slice(0, 500) }) } })

const readCfg = async (label) => {
  const cfg = await page.locator('[data-axio-swarm-config]').textContent().catch(() => null)
  const ls = await page.evaluate(() => localStorage.getItem('axio.pool.v4'))
  console.log(`[${label}] cfg="${(cfg ?? '').replace(/\s+/g, ' ').trim()}" ls=${ls}`)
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
await page.locator('[data-composer-input][contenteditable="true"]').first().click()
await page.locator('[data-composer-input][contenteditable="true"]').first().fill('test preview plan')
await page.locator('[data-axio-orchestrate-toggle]').click()
await page.waitForTimeout(500)
await page.locator('[data-axio-swarm-config]').click()
await page.waitForTimeout(400)
await readCfg('A: mở cfg')

await page.locator('.ax-pop-head .ax-seg button', { hasText: 'Leader' }).click()
await page.waitForTimeout(400)
const items = page.locator('.ax-popover-body .ax-pop-item')
const n = await items.count()
console.log(`Leader items: ${n}`)
if (n > 0) {
  for (let i = 0; i < Math.min(n, 5); i++) {
    const txt = (await items.nth(i).textContent())?.trim()
    console.log(`  ${i}: ${txt?.slice(0, 80)}`)
  }
  await items.nth(1).click() // chọn item 1 (không phải nemotron)
  await page.waitForTimeout(400)
  await readCfg('B: sau chọn Leader khác')
}

await page.locator('[data-axio-swarm-config]').click() // đóng
await page.waitForTimeout(300)

// Kiểm tra ModelSelect chính (composer model seat) - slot conversation.input.model
const modelBtn = page.locator('.modelPicker button, [class*="modelPicker"] button').first()
const modelBtnText = await modelBtn.textContent().catch(() => '')
console.log(`Main model seat: "${modelBtnText?.trim()}"`)

// Mở ModelSelect và xem model hiện tại
await modelBtn.click()
await page.waitForTimeout(500)
const checked = page.locator('[role="menuitemradio"][aria-checked="true"]').first()
const checkedText = await checked.textContent().catch(() => '')
console.log(`ModelSelect checked: "${checkedText?.trim()}"`)
await page.keyboard.press('Escape')
await page.waitForTimeout(300)

// Mở lại Swarm config
await page.locator('[data-axio-swarm-config]').click()
await page.waitForTimeout(300)
await readCfg('C: mở lại cfg')

// Preview Plan - click và log chi tiết
const pp = page.locator('[data-axio-plan-preview]')
const disabled = await pp.isDisabled()
console.log(`Preview Plan disabled: ${disabled}`)
await pp.click()
console.log('Clicked Preview Plan')
await page.waitForTimeout(8000)
console.log('planLog:', JSON.stringify(planLog, null, 2))
await readCfg('D: sau Preview Plan 8s')

const toast = await page.locator('.ax-toast, [data-axio-toast]').textContent().catch(() => null)
console.log('toast:', toast)
console.log('ERRORS:', errs.length ? errs.slice(0, 6) : 'none')
await browser.close()
