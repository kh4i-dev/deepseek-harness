// Capture each workspace tab so every UI milestone ships real images as
// REVIEW-10 requires: full-window Light and Dark per surface.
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
console.log('root:', boot.root)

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

// Navigate to the AXIOREN workspace via its panel entry.
const candidates = page.getByRole('button', { name: /AXIOREN/ })
for (let i = 0; i < await candidates.count(); i += 1) {
  const text = (await candidates.nth(i).textContent()) ?? ''
  if (!/·/.test(text)) { await candidates.nth(i).click({ timeout: 10_000 }).catch(() => undefined); break }
}
await new Promise(r => setTimeout(r, 3000))

const capture = async (label, scheme) => {
  await page.emulateMedia({ colorScheme: scheme })
  await page.waitForTimeout(500)
  await page.screenshot({ path: join(OUT, `workspace-${label}-${scheme}.png`) })
  console.log('captured', `workspace-${label}-${scheme}.png`)
}
for (const tab of ['work', 'board', 'graph', 'review', 'agents', 'replay']) {
  await page.locator(`[data-axio-ws-tab="${tab}"]`).click().catch(() => undefined)
  await page.waitForTimeout(900)
  await capture(tab, 'light')
  await capture(tab, 'dark')
}
await browser.close()
harness.kill()
const owned = join(boot.root, 'owned.json')
if (existsSync(owned)) for (const c of JSON.parse(readFileSync(owned, 'utf8')).children) { try { process.kill(c.pid) } catch { /* gone */ } }
process.exit(0)
