// Measure the AXIOREN workspace's own contrast: the smallest text must clear
// WCAG AA (4.5:1) against the surface it sits on, in both color schemes.
// Reports the differing token values so a failing row names its own cause.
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
for (let i = 0; i < 12; i += 1) {
  const notice = page.getByRole('dialog', { name: 'Preview Notice' })
  if (await notice.count() === 0) break
  const ok = notice.getByRole('button').last()
  if (await ok.count() === 0) break
  await ok.click({ timeout: 5000 }).catch(() => undefined)
  await page.waitForTimeout(400)
}
const candidates = page.getByRole('button', { name: /AXIOREN/ })
for (let i = 0; i < await candidates.count(); i += 1) {
  const text = (await candidates.nth(i).textContent()) ?? ''
  if (!/·/.test(text)) { await candidates.nth(i).click({ timeout: 10_000 }).catch(() => undefined); break }
}
await new Promise(r => setTimeout(r, 3000))

const measure = async () => page.evaluate(() => {
  const parse = (value) => {
    const m = /rgba?\(([^)]+)\)/.exec(value)
    if (m === null) return null
    const parts = m[1].split(',').map(v => Number.parseFloat(v.trim()))
    return { r: parts[0], g: parts[1], b: parts[2], a: parts[3] ?? 1 }
  }
  const lum = ({ r, g, b }) => {
    const channel = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
  }
  // Text sits on the nearest box that paints a background. The element's own
  // fill counts: a control with its own background is the surface for its own
  // label, and skipping that reported white-on-white for a white label on a
  // dark button.
  const surfaceBehind = (el) => {
    const own = parse(getComputedStyle(el).backgroundColor)
    if (own !== null && own.a > 0) return own
    let node = el.parentElement
    while (node) {
      const bg = parse(getComputedStyle(node).backgroundColor)
      if (bg !== null && bg.a > 0) return bg
      node = node.parentElement
    }
    return { r: 255, g: 255, b: 255, a: 1 }
  }
  const ratio = (fg, bg) => {
    const l1 = lum(fg), l2 = lum(bg)
    const hi = l1 > l2 ? l1 : l2
    const lo = l1 > l2 ? l2 : l1
    return (hi + 0.05) / (lo + 0.05)
  }
  const probe = [...document.querySelectorAll('[data-axio-mode]')].map(b => ({ id: b.getAttribute('data-axio-mode'), ownBg: getComputedStyle(b).backgroundColor, color: getComputedStyle(b).color, parentBg: b.parentElement ? getComputedStyle(b.parentElement).backgroundColor : null }))
  const workspace = document.querySelector('[data-axio-workspace]')
  if (workspace === null) return { error: 'workspace not mounted' }
  const rows = []
  for (const el of workspace.querySelectorAll('*')) {
    const text = (el.textContent ?? '').trim()
    if (text === '' || el.children.length > 0) continue
    const style = getComputedStyle(el)
    if (style.visibility === 'hidden' || style.display === 'none') continue
    const fg = parse(style.color)
    if (fg === null || fg.a === 0) continue
    const size = Number.parseFloat(style.fontSize)
    const bg = surfaceBehind(el)
    rows.push({
      text: text.slice(0, 34),
      size,
      ratio: Number(ratio(fg, bg).toFixed(2)),
      fg: style.color,
      tag: el.tagName,
      inlineHasColor: /(^|;)\s*color\s*:/.test(el.getAttribute('style') ?? ''),
      bg: 'rgb(' + Math.round(bg.r) + ',' + Math.round(bg.g) + ',' + Math.round(bg.b) + ')',
    })
  }
  const small = rows.filter(r => r.size < 18)
  return {
    probe,
    sampled: rows.length,
    smallest: rows.length === 0 ? null : Math.min(...rows.map(r => r.size)),
    worstRatio: small.length === 0 ? null : Math.min(...small.map(r => r.ratio)),
    failing: small.filter(r => r.ratio < 4.5).slice(0, 6),
  }
})

console.log('MODE DOM:', JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('[data-axio-mode]')].map(b => ({ id: b.getAttribute('data-axio-mode'), tag: b.tagName, color: getComputedStyle(b).color, bg: getComputedStyle(b).backgroundColor, text: (b.textContent||'').slice(0,20) })))));
for (const scheme of ['light', 'dark']) {
  await page.emulateMedia({ colorScheme: scheme })
  await page.waitForTimeout(700)
  console.log(scheme.toUpperCase(), JSON.stringify(await measure())); console.log('  host theme attrs:', JSON.stringify(await page.evaluate(() => ({ htmlClass: document.documentElement.className.slice(0, 80), dataTheme: document.documentElement.getAttribute('data-theme'), colorScheme: getComputedStyle(document.documentElement).colorScheme, bodyBg: getComputedStyle(document.body).backgroundColor }))))
}

await browser.close()
harness.kill()
const owned = join(boot.root, 'owned.json')
if (existsSync(owned)) for (const c of JSON.parse(readFileSync(owned, 'utf8')).children) { try { process.kill(c.pid) } catch { /* gone */ } }
process.exit(0)
