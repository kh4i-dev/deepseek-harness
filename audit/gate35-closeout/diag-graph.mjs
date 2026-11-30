// Render the graph with real work: create a goal through the UI, let it reach a
// terminal state, then measure the drawn graph rather than its empty state.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const { chromium } = await import('file:///E:/Workspace/Projects/Axioren/node_modules/.pnpm/playwright@1.61.1/node_modules/playwright/index.mjs')

const REPO = 'E:/Workspace/Projects/Axioren'
const OUT = join(REPO, 'audit/gate35-closeout/screenshots')
mkdirSync(OUT, { recursive: true })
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
page.on('pageerror', e => console.log('PAGEERROR:', String(e).slice(0, 200)))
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
const nav = page.getByRole('button', { name: /AXIOREN/ })
for (let i = 0; i < await nav.count(); i += 1) {
  const text = (await nav.nth(i).textContent()) ?? ''
  if (!/·/.test(text)) { await nav.nth(i).click({ timeout: 10_000 }).catch(() => undefined); break }
}
await new Promise(r => setTimeout(r, 2500))

// Create a real goal so the graph has nodes.
await page.locator('[data-axio-ws-tab="work"]').click()
await page.locator('[data-axio-goal-text]').fill('graph render probe')
await page.locator('[data-axio-goal-complexity]').selectOption('focused')
await page.locator('[data-axio-goal-artifact]').fill('audit/graph-probe.md')
await page.locator('[data-axio-goal-create]').click()
await page.locator('[data-axio-goal-ack="ok"]').waitFor({ timeout: 30_000 })
console.log('goal created')
await new Promise(r => setTimeout(r, 30_000))

await page.locator('[data-axio-ws-tab="graph"]').click()
await new Promise(r => setTimeout(r, 2000))
await page.getByRole('button', { name: 'Overview (V2)', exact: true }).click()
await page.locator('[data-axio-graphv2-minimap-node][role="button"]').first().focus()
await page.keyboard.press('ArrowRight')
await page.keyboard.press('Enter')
await page.screenshot({ path: join(OUT, 'graph-v3-minimap-light.png') })
await page.emulateMedia({ colorScheme: 'dark' })
await new Promise(r => setTimeout(r, 500))
await page.screenshot({ path: join(OUT, 'graph-v3-minimap-dark.png') })
await page.emulateMedia({ colorScheme: 'light' })
await page.getByRole('button', { name: 'Canvas', exact: true }).click()
await page.getByRole('button', { name: 'Reset zoom', exact: true }).click()
await new Promise(r => setTimeout(r, 1000))
const projection = await page.evaluate(async () => {
  const response = await fetch('/axio-bridge/orchestration', { credentials: 'same-origin' })
  const body = await response.json()
  return { nodes: body.views?.graph?.nodes?.map(({ id, type, row, col }) => ({ id, type, row, col })), layout: body.views?.graph?.layout }
})
console.log('PROJECTION', JSON.stringify(projection, null, 2))
const graph = await page.evaluate(() => {
  const svg = document.querySelector('[data-axio-graph]')
  const scroll = document.querySelector('[data-axio-graph-scroll]')
  if (svg === null) return { error: 'no svg' }
  const sr = svg.getBoundingClientRect()
  const cr = scroll.getBoundingClientRect()
  return {
    svgWidth: Math.round(sr.width), svgHeight: Math.round(sr.height),
    attributeWidth: svg.getAttribute('width'), attributeHeight: svg.getAttribute('height'),
    cssWidth: getComputedStyle(svg).width, cssHeight: getComputedStyle(svg).height,
    zoomLabel: [...document.querySelectorAll('button')].find(b => b.getAttribute('title') === 'Reset zoom')?.textContent ?? null,
    containerHeight: Math.round(cr.height),
    nodes: document.querySelectorAll('[data-axio-graph] [data-axio-graph-node]').length,
    rects: document.querySelectorAll('[data-axio-graph] rect').length,
    paths: document.querySelectorAll('[data-axio-graph] path').length,
    labels: [...document.querySelectorAll('[data-axio-graph] text')].slice(0, 6).map(t => (t.textContent || '').slice(0, 24)),
  }
})
console.log('GRAPH', JSON.stringify(graph, null, 2))
await page.screenshot({ path: join(OUT, 'graph-with-data-light.png') })
await page.emulateMedia({ colorScheme: 'dark' })
await page.waitForTimeout(500)
await page.screenshot({ path: join(OUT, 'graph-with-data-dark.png') })

await browser.close()
harness.kill()
const owned = join(boot.root, 'owned.json')
if (existsSync(owned)) for (const c of JSON.parse(readFileSync(owned, 'utf8')).children) { try { process.kill(c.pid) } catch { /* gone */ } }
process.exit(0)
