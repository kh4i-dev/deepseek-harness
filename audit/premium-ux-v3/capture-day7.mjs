// Capture DAY 7 Agent/Replay/Apps evidence on the real isolated AXIOREN profile.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const { chromium } = await import('file:///E:/Workspace/Projects/Axioren/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs')

const repo = 'E:/Workspace/Projects/Axioren'
const out = join(repo, 'audit/premium-ux-v3/evidence/day7')
mkdirSync(out, { recursive: true })
const startedAt = Date.now()
const harness = spawn(process.execPath, [join(repo, 'audit/gate35-closeout/boot-profile.mjs')], { cwd: repo, stdio: 'ignore', windowsHide: true })
let boot = null
for (let i = 0; i < 120 && boot === null; i += 1) {
  for (const name of readdirSync(tmpdir()).filter(name => name.startsWith('axio-gate35-'))) {
    const log = join(tmpdir(), name, 'web.log')
    if (!existsSync(log) || statSync(log).mtimeMs < startedAt) continue
    const url = /dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/.exec(readFileSync(log, 'utf8'))?.[1]
    if (url) { boot = { root: join(tmpdir(), name), url }; break }
  }
  if (boot === null) await new Promise(resolve => setTimeout(resolve, 1000))
}
if (boot === null) { harness.kill(); throw new Error('isolated profile did not boot') }

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1680, height: 1000 } })
const errors = []
page.on('pageerror', error => { errors.push(String(error)); console.error('PAGEERROR', String(error)) })
page.on('console', message => { if (message.type() === 'error') console.error('CONSOLE', message.text()) })
await page.goto(boot.url, { waitUntil: 'load' })
let surfaceReady = false
for (let i = 0; i < 60 && !surfaceReady; i += 1) {
  surfaceReady = await page.evaluate(async () => {
    try { return (await fetch('/axio-bridge/command/surface', { credentials: 'same-origin' })).status === 200 } catch { return false }
  })
  if (!surfaceReady) await page.waitForTimeout(750)
}
if (!surfaceReady) throw new Error('bridge surface never became ready')
async function dismissPreviewNotice() {
  for (let i = 0; i < 40; i += 1) {
    const notice = page.getByRole('dialog', { name: 'Preview Notice' })
    if (await notice.count() === 0) { if (i > 4) break; await page.waitForTimeout(500); continue }
    const button = notice.getByRole('button').last()
    if (await button.count() === 0) break
    await button.click({ timeout: 5000 }).catch(() => undefined)
    await page.waitForTimeout(500)
  }
  for (let i = 0; i < 20; i += 1) {
    const blocking = await page.evaluate(() => [...document.querySelectorAll('[class*="_mask"]')].some(mask => {
      const style = getComputedStyle(mask); const rect = mask.getBoundingClientRect()
      return style.display !== 'none' && style.visibility !== 'hidden' && style.pointerEvents !== 'none' && Number.parseFloat(style.opacity || '1') > 0 && rect.width > 0 && rect.height > 0
    }))
    if (!blocking) return
    await page.waitForTimeout(500)
  }
  throw new Error('preview notice still blocks pointer input')
}
await dismissPreviewNotice()
let mounted = false
for (let attempt = 0; attempt < 8 && !mounted; attempt += 1) {
  const entries = page.getByRole('button', { name: /AXIOREN/ })
  for (let i = 0; i < await entries.count(); i += 1) {
    const text = (await entries.nth(i).textContent()) ?? ''
    if (!text.includes('·')) { await entries.nth(i).click({ timeout: 10000 }).catch(() => undefined); break }
  }
  mounted = await page.locator('[data-axio-workspace]').waitFor({ timeout: 10000 }).then(() => true).catch(() => false)
  if (!mounted) { await page.reload({ waitUntil: 'load' }); await dismissPreviewNotice(); await page.waitForTimeout(800) }
}
if (!mounted) throw new Error(`workspace never mounted; page errors: ${JSON.stringify(errors)}`)
const marker = `day7${Date.now().toString(36)}`
await page.locator('[data-axio-goal-complexity]').selectOption('focused')
await page.locator('[data-axio-goal-text]').fill(marker)
await page.locator('[data-axio-goal-artifact]').fill(`day7-${marker}.md`)
await page.locator('[data-axio-goal-create]').click()
await page.locator('[data-axio-goal-ack="ok"]').waitFor({ timeout: 30000 })
const ack = await page.locator('[data-axio-goal-ack="ok"]').textContent() ?? ''
const goalId = /goal (\S+)/.exec(ack)?.[1]
if (!goalId) throw new Error(`no goal id in ack: ${ack}`)
for (let i = 0; i < 180; i += 1) {
  const verdict = await page.evaluate(async id => {
    const projection = await (await fetch('/axio-bridge/projection', { credentials: 'same-origin' })).json()
    return (projection.goals ?? []).find(goal => goal.goalId === id)?.verdict ?? 'pending'
  }, goalId)
  if (verdict === 'verified') break
  if (i === 179) throw new Error(`goal did not verify: ${verdict}`)
  await page.waitForTimeout(1000)
}

await page.locator('[data-axio-ws-tab="agents"]').click()
const exchange = page.locator('[data-axio-agent-row]').first()
await exchange.waitFor()
const seq = Number(await exchange.getAttribute('data-axio-agent-seq'))
await page.screenshot({ path: join(out, 'agents-light.png') })
await page.emulateMedia({ colorScheme: 'dark' })
await page.waitForTimeout(400)
await page.screenshot({ path: join(out, 'agents-dark.png') })
await page.emulateMedia({ colorScheme: 'light' })
await exchange.focus()
await exchange.press('Enter')
await page.locator('[data-axio-replay-snapshot]').waitFor()
await page.screenshot({ path: join(out, 'replay-light.png') })
await page.emulateMedia({ colorScheme: 'dark' })
await page.waitForTimeout(400)
await page.screenshot({ path: join(out, 'replay-dark.png') })
await page.emulateMedia({ colorScheme: 'light' })
await page.getByRole('button', { name: 'Live mode', exact: true }).click()

await page.locator('[data-axio-ws-tab="apps"]').click()
await page.locator('[data-axio-app="dsh-agent-loop"]').focus()
await page.keyboard.press('Enter')
await page.locator('[data-axio-detail-executor="dsh-agent-loop"]').waitFor()
await page.screenshot({ path: join(out, 'apps-light.png') })
await page.emulateMedia({ colorScheme: 'dark' })
await page.waitForTimeout(400)
await page.screenshot({ path: join(out, 'apps-dark.png') })
await page.emulateMedia({ colorScheme: 'light' })
await page.locator('[data-axio-detail-close]').click()

const result = { goalId, replaySeq: seq, pageErrors: errors, files: ['agents-light.png', 'agents-dark.png', 'replay-light.png', 'replay-dark.png', 'apps-light.png', 'apps-dark.png'] }
writeFileSync(join(out, 'results.json'), `${JSON.stringify(result, null, 2)}\n`)
console.log(JSON.stringify(result, null, 2))
await browser.close()
harness.kill()
const owned = join(boot.root, 'owned.json')
if (existsSync(owned)) for (const child of JSON.parse(readFileSync(owned, 'utf8')).children) { try { process.kill(child.pid) } catch { /* already gone */ } }
if (errors.length > 0) process.exitCode = 1
