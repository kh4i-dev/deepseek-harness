// Inventory the DSH-specific chrome still visible around AXIOREN, so the shell
// work targets real strings instead of guesses: what is DSH-branded, what is
// generic product chrome, and which of it AXIOREN should own.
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

const servedHtml = await page.evaluate(async () => (await fetch('/', { credentials: 'same-origin' })).text());
console.log('SERVED title tag:', /<title>([^<]*)<\/title>/.exec(servedHtml)?.[1] ?? 'none');
const inventory = await page.evaluate(() => {
  const dshPatterns = [
    { label: 'brand', re: /DSH|DeepSeek/i },
    { label: 'shell-nav', re: /^(Plugins|Automation tasks|More|New Session|Workspaces)$/i },
    { label: 'generic', re: /^(Settings|Sign in|Get started|Preview)$/i },
  ]
  const hits = {}
  for (const el of document.querySelectorAll('body *')) {
    const text = (el.textContent ?? '').trim()
    if (text === '' || text.length > 60 || el.children.length > 0) continue
    const style = getComputedStyle(el)
    if (style.display === 'none' || style.visibility === 'hidden') continue
    for (const { label, re } of dshPatterns) {
      if (!re.test(text)) continue
      const bucket = hits[label] ?? (hits[label] = [])
      if (bucket.length < 14 && !bucket.includes(text)) bucket.push(text)
    }
  }
  const sidebar = document.querySelector('aside')
  return {
    hits,
    sidebarText: (sidebar?.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 300),
    title: document.title,
    titleSource: (() => { const t = document.querySelector('title'); return t ? t.textContent : null })(),
    brandName: document.querySelector('[data-axio-brand-name]')?.textContent ?? null,
    scriptSrcs: [...document.querySelectorAll('script[src]')].map(s => s.getAttribute('src')).slice(0, 6),
    titleFromBoot: (window.__DSH_BOOT__ && window.__DSH_BOOT__.productTitle) || null,
    axioTitle: (window.__DSH_BOOT__?.title) ?? null,
  }
})
console.log(JSON.stringify(inventory, null, 2))

await browser.close()
harness.kill()
const owned = join(boot.root, 'owned.json')
if (existsSync(owned)) for (const c of JSON.parse(readFileSync(owned, 'utf8')).children) { try { process.kill(c.pid) } catch { /* gone */ } }
process.exit(0)
