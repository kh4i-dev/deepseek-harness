import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const repo = path.resolve(import.meta.dirname, '../..')
const { chromium } = createRequire(path.join(repo, 'apps/web/package.json'))('playwright')

const BASE = 'http://127.0.0.1:3081'
const TOKEN = process.argv[2] ?? ''
const SHOTS = 'C:/Users/My PC/AppData/Local/Temp/opencode/axio-gui-shots'
fs.mkdirSync(SHOTS, { recursive: true })

const results = []
const consoleErrors = []
const shot = (page, name) => page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false }).catch(() => {})
const log = (id, pass, detail = '') => {
  results.push({ id, pass, detail })
  console.log(`${pass ? 'PASS' : 'FAIL'} ${id}${detail ? ' — ' + detail : ''}`)
}

const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1500, height: 900 } })
page.setDefaultTimeout(8000)
page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${e.message}`))
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(`console: ${m.text()}`) })
let planResp = null
page.on('response', (r) => { if (r.url().includes('/axio-bridge/plan')) planResp = { status: r.status(), url: r.url() } })

try {
  // T1: pair + app boots
  await page.goto(`${BASE}/?token=${TOKEN}`, { waitUntil: 'domcontentloaded' })
  await page.locator('[data-composer-input]').first().waitFor({ state: 'visible', timeout: 30000 })
  log('T1 pair+boot', true)
} catch (e) {
  log('T1 pair+boot', false, e.message.slice(0, 200))
  await shot(page, 'T1-fail')
  await browser.close()
  process.exit(1)
}

const toolbar = page.locator('[data-axio-inline-toolbar]')
const composer = page.locator('[data-composer-input][contenteditable="true"]').first()

// T1b: dismiss "Preview Notice" modal (chặn mọi click) — pattern lấy từ apps/web/tests/axioren-native-worker.e2e.ts
try {
  for (let i = 0; i < 40; i += 1) {
    const notice = page.getByRole('dialog', { name: 'Preview Notice' })
    if (await notice.count() === 0) {
      if (i > 4) break
      await page.waitForTimeout(400)
      continue
    }
    const ack = notice.getByRole('button', { name: 'Continue' })
    const target = await ack.count() > 0 ? ack : notice.getByRole('button').last()
    if (await target.count() === 0) break
    await target.click({ timeout: 5000 }).catch(() => undefined)
    await page.waitForTimeout(400)
  }
  const blocking = await page.evaluate(() => [...document.querySelectorAll('[class*="_mask"]')]
    .some((m) => { const s = getComputedStyle(m); const r = m.getBoundingClientRect(); return s.display !== 'none' && r.width > 100 && r.height > 100 }))
  const dialogGone = (await page.getByRole('dialog', { name: 'Preview Notice' }).count()) === 0
  log('T1b dismiss-notice', dialogGone && !blocking, `dialogGone=${dialogGone} maskBlocking=${blocking}`)
} catch (e) { log('T1b dismiss-notice', false, e.message.slice(0, 120)) }

// T2: New Session tạo session trống
try {
  const btn = page.getByRole('button', { name: 'New session', exact: true }).filter({ hasText: 'New Session' }).first()
  if (await btn.count() > 0) { await btn.click(); await page.waitForTimeout(800) }
  log('T2 new-session', (await toolbar.count()) > 0, `toolbar visible=${(await toolbar.count()) > 0}`)
} catch (e) { log('T2 new-session', false, e.message.slice(0, 160)) }

// T3: nhập draft
try {
  await composer.click(); await composer.fill('audit pool selector bug on GUI')
  const v = await composer.textContent()
  log('T3 draft', Boolean(v && v.includes('audit pool')), `draft="${(v ?? '').slice(0, 40)}"`)
} catch (e) { log('T3 draft', false, e.message.slice(0, 160)) }

// T4: toggle Swarm → nút config xuất hiện
try {
  await page.locator('[data-axio-orchestrate-toggle]').click()
  await page.locator('[data-axio-swarm-config]').waitFor({ state: 'visible', timeout: 5000 })
  const label = await page.locator('[data-axio-swarm-config]').textContent()
  log('T4 swarm-on+cfg-btn', true, `cfg label="${label?.trim()}"`)
} catch (e) { log('T4 swarm-on+cfg-btn', false, e.message.slice(0, 160)); await shot(page, 'T4-fail') }

// T5: mở popover → tab Swarm hiển thị
try {
  await page.locator('[data-axio-swarm-config]').click()
  await page.locator('[data-axio-plan-preview]').waitFor({ state: 'visible', timeout: 5000 })
  const leaderTrigger = await page.locator('[data-axio-leader-trigger]').count()
  const poolTrigger = await page.locator('[data-axio-pool-trigger]').count()
  log('T5 popover-open', leaderTrigger === 1 && poolTrigger === 1, `leader=${leaderTrigger} pool=${poolTrigger}`)
  await shot(page, 'T5-popover-env')
} catch (e) { log('T5 popover-open', false, e.message.slice(0, 160)); await shot(page, 'T5-fail') }

// T6: BUG CHÍNH — click "Pool: Auto" → popover phải chuyển tab Pool, toolbar phải còn sống
try {
  await page.locator('[data-axio-pool-trigger]').click()
  await page.waitForTimeout(600)
  const toolbarAlive = (await toolbar.count()) > 0
  const useAllReady = await page.getByRole('button', { name: 'Use All Ready' }).count()
  const popoverStill = await page.locator('[data-axio-plan-preview]').count()
  log('T6 pool-tab-no-crash', toolbarAlive && useAllReady > 0 && popoverStill > 0,
    `toolbarAlive=${toolbarAlive} useAllReady=${useAllReady} popoverStill=${popoverStill}`)
  await shot(page, 'T6-pool-tab')
} catch (e) { log('T6 pool-tab-no-crash', false, e.message.slice(0, 160)); await shot(page, 'T6-fail') }

// T7: Use All Ready → label pool đổi
try {
  const cfgBefore = await page.locator('[data-axio-swarm-config]').textContent()
  await page.getByRole('button', { name: 'Use All Ready' }).click()
  await page.waitForTimeout(500)
  const cfgAfter = await page.locator('[data-axio-swarm-config]').textContent()
  log('T7 use-all-ready', Boolean(cfgAfter && cfgAfter !== cfgBefore), `before="${cfgBefore?.trim()}" after="${cfgAfter?.trim()}"`)
} catch (e) { log('T7 use-all-ready', false, e.message.slice(0, 160)) }

// T8: Leader tab → chọn model (click item KHÔNG phải nemotron đầu tiên)
try {
  await page.locator('[data-axio-swarm-config]').textContent()
  await page.locator('.ax-pop-head .ax-seg button', { hasText: 'Leader' }).click()
  await page.waitForTimeout(400)
  const items = page.locator('.ax-popover-body .ax-pop-item')
  const n = await items.count()
  if (n > 1) {
    // chọn item index 1 (GLM) thay vì 0 (Nemotron)
    const firstLabel = (await items.nth(1).textContent())?.trim()
    await items.nth(1).click()
    await page.waitForTimeout(400)
    const cfg = await page.locator('[data-axio-swarm-config]').textContent()
    log('T8 leader-pick', Boolean(cfg && cfg.includes('Leader:') && !cfg.includes('Nemotron')), `items=${n} picked="${firstLabel}" cfg="${cfg?.trim()}"`)
  } else log('T8 leader-pick', false, 'not enough model items')
  await shot(page, 'T8-leader')
} catch (e) { log('T8 leader-pick', false, e.message.slice(0, 160)); await shot(page, 'T8-fail') }

// T9: Workspace Isolation cycle
try {
  await page.locator('[data-axio-swarm-config]').click() // đóng
  await page.waitForTimeout(200)
  await page.locator('[data-axio-swarm-config]').click() // mở lại (về tab env mặc định)
  await page.waitForTimeout(400)
  // Click đúng radio Worktree (không phải cycle button)
  const wtBtn = page.locator('[role="radio"]', { hasText: 'Worktree' })
  if (await wtBtn.count() > 0) {
    await wtBtn.click()
    await page.waitForTimeout(300)
    const checked = await wtBtn.getAttribute('aria-checked')
    log('T9 worktree-mode', checked === 'true', `aria-checked(Worktree)=${checked}`)
  } else log('T9 worktree-mode', false, 'Worktree radio không thấy khi mở lại popover (tab không reset về env?)')
} catch (e) { log('T9 worktree-mode', false, e.message.slice(0, 160)); await shot(page, 'T9-fail') }

// T10: Preview Plan
try {
  const pp = page.locator('[data-axio-plan-preview]')
  if (await pp.count() > 0) {
    const disabled = await pp.isDisabled().catch(() => null)
    if (!disabled) {
      await pp.click()
      await page.waitForTimeout(4000)
      log('T10 preview-plan', true, `planResp=${planResp ? JSON.stringify(planResp) : 'no response captured'}`)
      await shot(page, 'T10-plan')
    } else log('T10 preview-plan', false, 'nút bị disabled dù draft có sẵn')
  } else log('T10 preview-plan', false, 'popover không mở')
} catch (e) { log('T10 preview-plan', false, e.message.slice(0, 160)); await shot(page, 'T10-fail') }

// T11: toggle Direct → Swarm lại
try {
  await page.locator('[data-axio-mode-direct]').click()
  await page.waitForTimeout(400)
  const cfgGone = (await page.locator('[data-axio-swarm-config]').count()) === 0
  const directActive = (await page.locator('[data-axio-mode-direct]').getAttribute('data-active')) === 'true'
  await page.locator('[data-axio-orchestrate-toggle]').click()
  await page.waitForTimeout(400)
  const cfgBack = (await page.locator('[data-axio-swarm-config]').count()) > 0
  log('T11 mode-roundtrip', cfgGone && directActive && cfgBack, `cfgGone=${cfgGone} directActive=${directActive} cfgBack=${cfgBack}`)
} catch (e) { log('T11 mode-roundtrip', false, e.message.slice(0, 160)); await shot(page, 'T11-fail') }

await shot(page, 'final-state')
const realErrors = consoleErrors.filter((e) => !e.includes('favicon') && !e.includes('net::ERR_ABORTED'))
console.log('---')
console.log(`SUMMARY: ${results.filter((r) => r.pass).length}/${results.length} pass; consoleErrors=${realErrors.length}`)
for (const e of realErrors.slice(0, 10)) console.log(`ERR ${e.slice(0, 250)}`)
fs.writeFileSync(`${SHOTS}/results.json`, JSON.stringify({ results, consoleErrors: realErrors }, null, 2))
await browser.close()
