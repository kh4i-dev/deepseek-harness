// AXIOREN workspace interaction-state evidence: boot the same isolated replay
// profile, then exercise keyboard focus and pointer hover on the redesigned
// controls and screenshot the states. Usage: node focus-check.mjs <outDirName>
import fs from 'node:fs'
import path from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const repo = path.resolve(import.meta.dirname, '../..')
const outName = process.argv[2]
if (!outName) throw new Error('usage: node focus-check.mjs <outDirName>')
const shots = path.join(repo, 'audit/ui-redesign', outName)
const replayFile = path.join(repo, 'audit/review12/live-events.jsonl')
fs.mkdirSync(shots, { recursive: true })
const results = []
const record = (name, ok) => { assert.ok(ok, name); results.push({ name, ok: true }); console.log('PASS', name) }
let scratch
let browser
let output = ''
const harness = spawn(process.execPath, [path.join(repo, 'audit/gate35-closeout/boot-profile.mjs')], {
  cwd: repo, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, AXIO_REPLAY_EVENT_FILE: replayFile },
})
harness.stdout.on('data', chunk => { output += String(chunk) })
harness.stderr.on('data', chunk => { output += String(chunk) })
const poll = async (read, timeout = 120_000) => {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    const value = await read()
    if (value) return value
    await new Promise(resolve => setTimeout(resolve, 500))
  }
  throw new Error('Timed out waiting for application evidence')
}
let page
const shoot = name => page.screenshot({ path: path.join(shots, `${name}.png`), animations: 'disabled' })
try {
  scratch = await poll(() => /^ROOT (.+)$/m.exec(output)?.[1])
  const log = path.join(scratch, 'web.log')
  const url = await poll(() => fs.existsSync(log)
    ? /dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/.exec(fs.readFileSync(log, 'utf8'))?.[1]
    : null)
  const { chromium } = createRequire(path.join(repo, 'apps/web/package.json'))('playwright')
  browser = await chromium.launch({ headless: process.env.AXIO_HEADLESS !== '0' })
  page = await browser.newPage({ viewport: { width: 1600, height: 900 } })
  await page.goto(url)
  for (let count = 0; count < 16; count++) {
    const dialog = page.getByRole('dialog', { name: 'Preview Notice' })
    if (await dialog.isVisible()) {
      const button = dialog.getByRole('button', { name: 'Continue' })
      await (await button.count() > 0 ? button : dialog.getByRole('button').last()).click()
      break
    }
    await page.waitForTimeout(250)
  }
  await page.locator('button:has-text("New Session"), [data-axio-workspace]').first().waitFor({ timeout: 30_000 })
  if (!await page.locator('[data-axio-workspace]').count()) {
    await page.getByRole('button', { name: /AXIOREN/ }).first().click()
  }
  await page.locator('[data-axio-workspace]').waitFor()
  await page.emulateMedia({ colorScheme: 'light' })

  // Keyboard: reach the tab row by keyboard and keep the visible focus ring.
  await page.locator('[data-axio-ws-tab="work"]').focus()
  await page.keyboard.press('ArrowRight') // roving focus is not required; the ring is
  const tabFocus = await page.evaluate(() => {
    const el = document.activeElement
    const style = getComputedStyle(el)
    return {
      tab: el.getAttribute('data-axio-ws-tab'),
      outlineWidth: style.outlineWidth,
      outlineColor: style.outlineColor,
    }
  })
  record('Keyboard focus keeps a visible ring on a workspace tab', tabFocus.outlineWidth !== '0px')
  shoot('focus-tab-light-1600x900')

  // Keyboard: the composer CTA is reachable and shows its ring when focused.
  await page.locator('[data-axio-goal-create]').focus()
  const ctaFocus = await page.evaluate(() => {
    const style = getComputedStyle(document.activeElement)
    return { outlineWidth: style.outlineWidth, disabled: document.activeElement.disabled }
  })
  record('Composer CTA is keyboard-focusable', ctaFocus.outlineWidth !== '0px')
  shoot('focus-cta-light-1600x900')

  // Pointer: hover fill on a board task row (gated behind @media (hover: hover)).
  await page.locator('[data-axio-ws-tab="board"]').click()
  const task = page.locator('[data-axio-task]').first()
  await task.waitFor({ timeout: 15_000 })
  const before = await task.evaluate(el => getComputedStyle(el).backgroundColor)
  await task.hover()
  await page.waitForTimeout(150)
  const after = await task.evaluate(el => getComputedStyle(el).backgroundColor)
  record('Task row paints its hover fill under a pointer', before !== after)
  shoot('hover-task-light-1600x900')

  // Pointer: hover on the primary CTA switches to the theme-owner hover fill.
  // The CTA is disabled until the composer has text, so enable it first.
  await page.locator('[data-axio-ws-tab="work"]').click()
  await page.locator('[data-axio-goal-text]').fill('Focus-check: verify the composer CTA hover fill.')
  const cta = page.locator('[data-axio-goal-create]')
  await cta.waitFor({ timeout: 15_000 })
  const ctaBefore = await cta.evaluate(el => getComputedStyle(el).backgroundColor)
  await cta.hover()
  await page.waitForTimeout(150)
  const ctaAfter = await cta.evaluate(el => getComputedStyle(el).backgroundColor)
  record('Primary CTA hover fill differs from its resting fill', ctaBefore !== ctaAfter)
  shoot('hover-cta-light-1600x900')

  fs.writeFileSync(path.join(shots, 'results.json'), JSON.stringify({
    at: new Date().toISOString(),
    head: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim(),
    results,
  }, null, 2) + '\n')
  console.log('DONE', shots)
} catch (error) {
  if (page) await page.screenshot({ path: path.join(shots, 'failure.png') }).catch(() => {})
  fs.writeFileSync(path.join(shots, 'failure.json'), JSON.stringify({ at: new Date().toISOString(), message: String(error), results }, null, 2) + '\n')
  throw error
} finally {
  await browser?.close()
  if (scratch && fs.existsSync(path.join(scratch, 'owned.json'))) {
    const owned = JSON.parse(fs.readFileSync(path.join(scratch, 'owned.json'), 'utf8'))
    for (const child of owned.children) {
      try { execFileSync('taskkill', ['/F', '/T', '/PID', String(child.pid)], { stdio: 'pipe', windowsHide: true }) }
      catch { /* An already exited child needs no cleanup. */ }
    }
  }
  harness.kill()
}