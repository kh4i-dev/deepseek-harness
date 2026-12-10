// AXIOREN UI audit: boot the REAL application, walk every product surface,
// capture a screenshot of each, and MEASURE the rendered result.
//
// The measurement is the audit. A screenshot proves a pixel exists; a measured
// contrast ratio, hit-target size, overflow, focus ring, and visible-identifier
// count are the properties a reviewer can hold the product to.
//
// Usage: node audit/ui-redesign/audit-current.mjs <outDirName>
// Only the generated scratch profile and the audit output directory change.
import fs from 'node:fs'
import path from 'node:path'
import { spawn, execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'

const repo = path.resolve(import.meta.dirname, '../..')
const outName = process.argv[2]
if (!outName) throw new Error('usage: node audit-current.mjs <outDirName>')
const outDir = path.join(repo, 'audit/ui-redesign', outName)
const replayFile = path.join(repo, 'audit/review12/live-events.jsonl')
fs.mkdirSync(outDir, { recursive: true })

const VIEWPORTS = [[1366, 768], [1600, 900], [1920, 1080]]
const TABS = ['work', 'board', 'graph', 'review', 'agents', 'replay', 'apps']

/** @type {{name: string, ok: boolean, detail?: unknown}[]} */
const checks = []
/** @type {string[]} */
const consoleErrors = []
/** @type {{status: number, path: string}[]} */
const networkFailures = []
const record = (name, ok, detail) => {
  checks.push({ name, ok: Boolean(ok), detail: detail ?? undefined })
  console.log(ok ? 'PASS' : 'FAIL', name)
}

let scratch
let browser
let page
let output = ''
/** @type {Record<string, unknown>} */
const measurements = {}

const harness = spawn(process.execPath, [path.join(repo, 'audit/gate35-closeout/boot-profile.mjs')], {
  cwd: repo,
  windowsHide: true,
  stdio: ['ignore', 'pipe', 'pipe'],
  env: { ...process.env, AXIO_REPLAY_EVENT_FILE: replayFile },
})
harness.stdout.on('data', chunk => { output += String(chunk) })
harness.stderr.on('data', chunk => { output += String(chunk) })

const poll = async (read, timeout = 180_000) => {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    const value = await read()
    if (value) return value
    await new Promise(resolve => setTimeout(resolve, 400))
  }
  throw new Error('Timed out waiting for application evidence')
}

const killOwned = () => {
  if (!scratch) return
  const ownedPath = path.join(scratch, 'owned.json')
  if (!fs.existsSync(ownedPath)) return
  const owned = JSON.parse(fs.readFileSync(ownedPath, 'utf8'))
  for (const child of owned.children) {
    try { execFileSync('taskkill', ['/F', '/T', '/PID', String(child.pid)], { stdio: 'pipe', windowsHide: true }) }
    catch { /* An already exited child needs no cleanup. */ }
  }
}

/** Acknowledge the preview notice the development build shows on first load. */
const acknowledge = async () => {
  for (let count = 0; count < 20; count++) {
    const dialog = page.getByRole('dialog', { name: 'Preview Notice' })
    if (await dialog.isVisible()) {
      const button = dialog.getByRole('button', { name: 'Continue' })
      await (await button.count() > 0 ? button : dialog.getByRole('button').last()).click()
      return
    }
    await page.waitForTimeout(250)
  }
}

const settleScheme = async scheme => {
  await page.emulateMedia({ colorScheme: scheme })
  await poll(async () => (await page.locator('body').getAttribute('data-ds-dark-theme') !== null) === (scheme === 'dark'))
  await page.waitForTimeout(250)
}

/**
 * Measure the rendered surface under a root selector.
 * Runs entirely inside the page: computed styles and geometry are the only
 * trustworthy source for what a user actually sees.
 */
const measure = async (rootSelector) => page.evaluate((selector) => {
  const root = document.querySelector(selector)
  if (root === null) return { error: `${selector} not mounted` }

  const parse = (value) => {
    const match = /rgba?\(([^)]+)\)/.exec(value)
    if (match === null) return null
    const parts = match[1].split(',').map(part => Number.parseFloat(part.trim()))
    return { r: parts[0], g: parts[1], b: parts[2], a: parts[3] ?? 1 }
  }
  const luminance = ({ r, g, b }) => {
    const channel = (value) => {
      const s = value / 255
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
    }
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
  }
  const contrast = (fg, bg) => {
    const l1 = luminance(fg)
    const l2 = luminance(bg)
    const hi = l1 > l2 ? l1 : l2
    const lo = l1 > l2 ? l2 : l1
    return (hi + 0.05) / (lo + 0.05)
  }
  /**
   * The painted surface behind an element.
   *
   * The theme expresses hover and selection fills as translucent layers, so a
   * raw `background-color` is not the surface a reader sees. The layers are
   * composited from the element upwards until an opaque one is reached.
   */
  const surfaceBehind = (element) => {
    const layers = []
    let node = element
    while (node !== null) {
      const own = parse(getComputedStyle(node).backgroundColor)
      if (own !== null && own.a > 0) {
        layers.push(own)
        if (own.a >= 1) break
      }
      node = node.parentElement
    }
    let base = { r: 255, g: 255, b: 255, a: 1 }
    for (let index = layers.length - 1; index >= 0; index -= 1) {
      const layer = layers[index]
      base = {
        r: layer.r * layer.a + base.r * (1 - layer.a),
        g: layer.g * layer.a + base.g * (1 - layer.a),
        b: layer.b * layer.a + base.b * (1 - layer.a),
        a: 1,
      }
    }
    return base
  }
  const isVisible = (element) => {
    const style = getComputedStyle(element)
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false
    const rect = element.getBoundingClientRect()
    return rect.width > 0 && rect.height > 0
  }

  const texts = []
  for (const element of root.querySelectorAll('*')) {
    if (element.children.length > 0) continue
    const text = (element.textContent ?? '').trim()
    if (text === '') continue
    if (!isVisible(element)) continue
    const style = getComputedStyle(element)
    const fg = parse(style.color)
    if (fg === null || fg.a === 0) continue
    const background = surfaceBehind(element)
    const size = Number.parseFloat(style.fontSize)
    texts.push({
      text: text.slice(0, 60),
      tag: element.tagName.toLowerCase(),
      size,
      weight: style.fontWeight,
      ratio: Number(contrast(fg, background).toFixed(2)),
      color: style.color,
      inlineColor: /(^|;)\s*color\s*:/.test(element.getAttribute('style') ?? ''),
      inlineFontSize: /(^|;)\s*font-size\s*:/.test(element.getAttribute('style') ?? ''),
      background: `rgb(${Math.round(background.r)}, ${Math.round(background.g)}, ${Math.round(background.b)})`,
    })
  }

  const controls = []
  for (const element of root.querySelectorAll('button, a[href], input, select, textarea, [role="button"], [tabindex]:not([tabindex="-1"])')) {
    if (!isVisible(element)) continue
    // WCAG accname order: aria-label, aria-labelledby (resolved), <label>
    // (for= or wrapping), title, then the element's own text. Inputs and
    // textareas have empty textContent, so the label mechanisms are the only
    // honest name sources for them — skipping them reported named controls
    // as unnamed.
    const labelledby = element.getAttribute('aria-labelledby')
    const labelledbyName = labelledby
      ? (labelledby.split(/\s+/).map(id => document.getElementById(id)?.textContent ?? '').join(' ').trim() || null)
      : null
    const labelElements = element.labels ? [...element.labels] : []
    const labelText = labelElements.length ? (labelElements.map(label => label.textContent ?? '').join(' ').trim() || null) : null
    const name = (element.getAttribute('aria-label') ?? labelledbyName ?? labelText ?? element.textContent ?? element.getAttribute('title') ?? '').trim()
    // The effective click target of a label-wrapped control is the label
    // itself: clicking anywhere on the label toggles the control.
    const clickTarget = element.tagName === 'INPUT' && element.closest('label') ? element.closest('label') : element
    const rect = clickTarget.getBoundingClientRect()
    const style = getComputedStyle(element)
    controls.push({
      tag: element.tagName.toLowerCase(),
      name: name.slice(0, 50),
      width: Math.round(rect.width),
      height: Math.round(rect.height),
      disabled: element.disabled === true || element.getAttribute('aria-disabled') === 'true',
      focusable: element.tabIndex >= 0,
      outlineStyle: style.outlineStyle,
    })
  }

  const overflow = []
  for (const element of root.querySelectorAll('*')) {
    if (!isVisible(element)) continue
    if (element.scrollWidth > element.clientWidth + 1 && element.clientWidth > 0) {
      overflow.push({
        tag: element.tagName.toLowerCase(),
        marker: element.getAttribute('data-axio-view') ?? element.getAttribute('data-axio-ws-tab') ?? element.className?.toString().slice(0, 40) ?? '',
        scrollWidth: element.scrollWidth,
        clientWidth: element.clientWidth,
      })
    }
  }

  // Diagnostics promoted to primary content: identifiers, sequence numbers and
  // request ids that a reader meets before the human label.
  const identifierPattern = /\b(goal|task|axio)[-_][a-z0-9]{4,}|\brequestId\b|\bseq\s*\d+|\bpid\s*\d+/i
  const identifiers = texts.filter(entry => identifierPattern.test(entry.text)).map(entry => entry.text)

  const headings = [...root.querySelectorAll('h1, h2, h3, h4')].map(element => ({
    level: element.tagName.toLowerCase(),
    text: (element.textContent ?? '').trim().slice(0, 50),
  }))

  const inlineStyled = [...root.querySelectorAll('[style]')].length
  const total = root.querySelectorAll('*').length

  return {
    texts,
    controls,
    overflow,
    identifiers,
    headings,
    inlineStyled,
    total,
    textCount: texts.length,
    smallestFont: texts.length === 0 ? null : Math.min(...texts.map(entry => entry.size)),
    worstContrast: texts.length === 0 ? null : Math.min(...texts.map(entry => entry.ratio)),
    failingContrast: texts.filter(entry => entry.ratio < 4.5),
    smallTargets: controls.filter(entry => entry.height < 24 || entry.width < 24),
    unnamedControls: controls.filter(entry => entry.name === ''),
    focusableControls: controls.filter(entry => entry.focusable).length,
  }
}, rootSelector)

/**
 * Walk the workspace with real Tab presses and report the controls a keyboard
 * user reaches without a visible focus indicator.
 *
 * Programmatic focus does not arm `:focus-visible` in Chromium once the page
 * has seen a pointer interaction, so a synthetic focus would report a missing
 * ring that a keyboard user never meets. The walk therefore starts inside the
 * workspace and moves with real key events.
 */
const auditFocus = async (rootSelector) => {
  const first = page.locator(`${rootSelector} button, ${rootSelector} a[href], ${rootSelector} input, ${rootSelector} select, ${rootSelector} textarea, ${rootSelector} [role="button"]`).first()
  if (await first.count() === 0) return { error: `${rootSelector} has no focusable control` }
  await first.focus()
  // Chromium arms `:focus-visible` only for keyboard-driven focus, so the
  // programmatic anchor is left behind with Shift+Tab and re-entered with Tab:
  // every recorded control then holds real keyboard focus.
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Tab')
  const walked = []
  for (let step = 0; step < 60; step += 1) {
    const info = await page.evaluate((selector) => {
      const root = document.querySelector(selector)
      const active = document.activeElement
      if (root === null || active === null) return null
      if (!root.contains(active)) return { left: true }
      const style = getComputedStyle(active)
      const ring = style.outlineStyle !== 'none' && Number.parseFloat(style.outlineWidth) > 0
      const shadow = style.boxShadow !== 'none'
      return {
        left: false,
        name: (active.getAttribute('aria-label') ?? active.textContent ?? active.tagName).trim().slice(0, 44),
        focusVisible: active.matches(':focus-visible'),
        ring,
        shadow,
      }
    }, rootSelector)
    if (info === null || info.left) break
    walked.push(info)
    await page.keyboard.press('Tab')
  }
  const withoutRing = walked.filter(entry => !entry.focusVisible || (!entry.ring && !entry.shadow)).map(entry => entry.name)
  return { checked: walked.length, withoutRing: [...new Set(withoutRing)] }
}

try {
  scratch = await poll(() => /^ROOT (.+)$/m.exec(output)?.[1])
  const log = path.join(scratch, 'web.log')
  const url = await poll(() => fs.existsSync(log)
    ? /dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/.exec(fs.readFileSync(log, 'utf8'))?.[1]
    : null)
  const { chromium } = createRequire(path.join(repo, 'apps/web/package.json'))('playwright')
  browser = await chromium.launch({ headless: process.env.AXIO_HEADLESS !== '0' })
  page = await browser.newPage({ viewport: { width: 1600, height: 900 } })
  page.on('pageerror', error => consoleErrors.push(error.message))
  page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()) })
  page.on('response', response => {
    if (response.status() >= 400) networkFailures.push({ status: response.status(), path: new URL(response.url()).pathname })
  })

  await page.goto(url)
  await acknowledge()
  await page.locator('button:has-text("New Session"), [data-axio-workspace]').first().waitFor({ timeout: 45_000 })
  record('Host boots with the AXIOREN workspace plugin mounted', true)

  await page.getByRole('button', { name: /AXIOREN/ }).first().click()
  await page.locator('[data-axio-workspace]').waitFor({ timeout: 30_000 })
  record('Orchestrate workspace opens from the sidebar', true)

  for (const [width, height] of VIEWPORTS) {
    await page.setViewportSize({ width, height })
    for (const scheme of ['dark', 'light']) {
      await settleScheme(scheme)
      for (const tab of TABS) {
        await page.locator(`[data-axio-ws-tab="${tab}"]`).click()
        await page.waitForTimeout(220)
        const key = `${tab}-${scheme}-${width}x${height}`
        await page.screenshot({ path: path.join(outDir, `${key}.png`), animations: 'disabled' })
        measurements[key] = await measure('[data-axio-workspace]')
      }
    }
  }

  // The board carries the densest evidence; open one task so the inspector is
  // measured with content rather than empty.
  await page.setViewportSize({ width: 1600, height: 900 })
  await page.locator('[data-axio-ws-tab="board"]').click()
  const taskOpen = page.locator('[data-axio-goal] [data-axio-task-open]').first()
  if (await taskOpen.count() > 0) await taskOpen.click()
  await page.waitForTimeout(400)
  await settleScheme('dark')
  await page.screenshot({ path: path.join(outDir, 'board-inspector-dark-1600x900.png'), animations: 'disabled' })
  measurements['board-inspector-dark-1600x900'] = await measure('[data-axio-workspace]')
  await settleScheme('light')
  await page.screenshot({ path: path.join(outDir, 'board-inspector-light-1600x900.png'), animations: 'disabled' })
  measurements['board-inspector-light-1600x900'] = await measure('[data-axio-workspace]')

  // Responsive contract: below 900px the inspector stacks under the main column.
  await page.locator('[data-axio-ws-tab="board"]').click()
  await page.setViewportSize({ width: 450, height: 850 })
  const drawer = page.getByRole('dialog', { name: 'Navigation', exact: true })
  if (await drawer.isVisible()) {
    await page.keyboard.press('Escape')
    await drawer.waitFor({ state: 'hidden' })
  }
  await settleScheme('dark')
  const stacked = await poll(async () => page.locator('[data-axio-ws-body]').evaluate(body => {
    const main = body.querySelector('[data-axio-ws-main]')?.getBoundingClientRect()
    const inspector = body.querySelector('[data-axio-ws-inspector]')?.getBoundingClientRect()
    return main !== undefined && inspector !== undefined && inspector.top >= main.bottom - 1
  }), 20_000).then(() => true).catch(() => false)
  record('Narrow layout stacks the inspector under the main column', stacked)
  await page.screenshot({ path: path.join(outDir, 'narrow-450-dark.png'), animations: 'disabled' })
  measurements['narrow-450-dark'] = await measure('[data-axio-workspace]')

  // Keyboard reachability of the primary controls.
  await page.setViewportSize({ width: 1600, height: 900 })
  await page.locator('[data-axio-ws-tab="work"]').click()
  const focus = await auditFocus('[data-axio-workspace]')
  record('Every workspace control shows a visible focus ring', focus.withoutRing.length === 0, focus)

  // Direct surface.
  await page.locator('[data-axio-direct-open]').click()
  await page.locator('[data-axio-workspace]').waitFor({ state: 'hidden' })
  await page.locator('[data-composer-input]').first().waitFor({ timeout: 30_000 })
  record('Direct composer remains reachable', true)
  for (const [width, height] of VIEWPORTS) {
    await page.setViewportSize({ width, height })
    for (const scheme of ['dark', 'light']) {
      await settleScheme(scheme)
      const key = `direct-${scheme}-${width}x${height}`
      await page.screenshot({ path: path.join(outDir, `${key}.png`), animations: 'disabled' })
      measurements[key] = await measure('body')
    }
  }

  record('No browser console errors', consoleErrors.length === 0, consoleErrors.slice(0, 8))
  record('No failed HTTP responses', networkFailures.length === 0, networkFailures.slice(0, 8))

  fs.writeFileSync(path.join(outDir, 'measurements.json'), JSON.stringify({
    at: new Date().toISOString(),
    head: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim(),
    checks,
    consoleErrors,
    networkFailures,
    measurements,
  }, null, 2) + '\n')
  console.log('DONE', outDir)
} catch (error) {
  if (page) await page.screenshot({ path: path.join(outDir, 'failure.png') }).catch(() => undefined)
  // Partial evidence is still evidence: the captures that did land are kept.
  fs.writeFileSync(path.join(outDir, 'measurements.json'), JSON.stringify({
    at: new Date().toISOString(),
    head: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim(),
    failed: String(error),
    checks,
    consoleErrors,
    networkFailures,
    measurements,
  }, null, 2) + '\n')
  fs.writeFileSync(path.join(outDir, 'failure.json'), JSON.stringify({ at: new Date().toISOString(), message: String(error), checks, consoleErrors, networkFailures }, null, 2) + '\n')
  throw error
} finally {
  await browser?.close()
  killOwned()
  harness.kill()
}
