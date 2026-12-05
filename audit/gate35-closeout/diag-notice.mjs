// Which control dismisses the Preview Notice, and does clicking it clear the
// blocking mask? Report every button in the dialog and the mask state after.
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const { chromium } = await import('file:///E:/Workspace/Projects/Axioren/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs')

const REPO = 'E:/Workspace/Projects/Axioren'
const startedAt = Date.now()
const harness = spawn(process.execPath, [join(REPO, 'audit/gate35-closeout/boot-profile.mjs')], { cwd: REPO, stdio: 'ignore', windowsHide: true })
const findBoot = () => {
  let newest = null
  for (const name of readdirSync(tmpdir()).filter(n => n.startsWith('axio-gate35-'))) {
    const log = join(tmpdir(), name, 'web.log')
    if (!existsSync(log)) continue
    const at = statSync(log).mtimeMs
    if (at < startedAt) continue
    if (newest === null || at > newest.at) newest = { root: join(tmpdir(), name), at }
  }
  if (newest === null) return null
  const m = /dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/.exec(readFileSync(join(newest.root, 'web.log'), 'utf8'))
  return m ? { root: newest.root, url: m[1] } : null
}
let boot = null
for (let i = 0; i < 120 && boot === null; i += 1) { boot = findBoot(); if (boot === null) await new Promise(r => setTimeout(r, 1000)) }
if (boot === null) { console.log('no boot'); harness.kill(); process.exit(1) }

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1680, height: 1000 } })
await page.goto(boot.url, { waitUntil: 'load' })
await new Promise(r => setTimeout(r, 14000))

const maskState = () => page.evaluate(() => {
  const masks = [...document.querySelectorAll('[class*="_mask"]')]
  const blocking = masks.filter((mask) => {
    const style = getComputedStyle(mask)
    const rect = mask.getBoundingClientRect()
    return style.display !== 'none' && style.visibility !== 'hidden' && style.pointerEvents !== 'auto'
      ? false
      : style.display !== 'none' && style.visibility !== 'hidden' && Number.parseFloat(style.opacity || '1') > 0 && rect.width > 0
  }).length
  return { masks: masks.length, blocking }
})

console.log('BEFORE', JSON.stringify(await maskState()))
const buttons = await page.evaluate(() => {
  const dialog = document.querySelector('[role="dialog"]')
  if (dialog === null) return null
  return [...dialog.querySelectorAll('button')].map(b => ({
    text: (b.textContent ?? '').trim().slice(0, 30),
    label: b.getAttribute('aria-label'),
    testid: b.getAttribute('data-testid'),
    cls: (b.className || '').slice(0, 40),
  }))
})
console.log('DIALOG BUTTONS', JSON.stringify(buttons, null, 2))

// Try each button in turn and report which one clears the mask.
if (buttons !== null) {
  for (let i = 0; i < buttons.length; i += 1) {
    const dialog = page.locator('[role="dialog"]').first()
    if (await dialog.count() === 0) break
    const button = dialog.locator('button').nth(i)
    if (await button.count() === 0) continue
    await button.click({ timeout: 4000 }).catch((e) => console.log(`  button ${i} click failed: ${String(e).slice(0, 50)}`))
    await page.waitForTimeout(900)
    const state = await maskState()
    console.log(`  after button ${i} (${buttons[i].text || buttons[i].label}): ${JSON.stringify(state)}`)
    if (state.blocking === 0) { console.log('CLEARED BY', JSON.stringify(buttons[i])); break }
  }
}

await browser.close()
harness.kill()
const owned = join(boot.root, 'owned.json')
if (existsSync(owned)) for (const c of JSON.parse(readFileSync(owned, 'utf8')).children) { try { process.kill(c.pid) } catch { /* gone */ } }
process.exit(0)
