// Phase D4 evidence capture: capture every workspace view in Light and Dark at
// full window size against an ALREADY-BOOTED harness, recording console errors
// and the replayed verdicts. Usage: node capture-phase-d.mjs <web-url-with-token>
// Output: audit/chatgpt-bridge-2026-11-15/phase-d-evidence/.
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const outDir = path.join(repo, 'audit/chatgpt-bridge-2026-11-15/phase-d-evidence')
fs.mkdirSync(outDir, { recursive: true })

const webUrl = process.argv[2]
if (webUrl === undefined || !/^http:\/\/127\.0\.0\.1:\d+\/\?token=\S+$/.test(webUrl)) {
  console.error('usage: node capture-phase-d.mjs <http://127.0.0.1:PORT/?token=...>')
  process.exit(1)
}

const scratch = process.env.AXIO_EVIDENCE_SCRATCH
const journalPath = scratch !== undefined ? path.join(scratch, 'bridge-home', 'events.jsonl') : null
const journalEvents = journalPath !== null && fs.existsSync(journalPath)
  ? fs.readFileSync(journalPath, 'utf8').trim().split('\n').filter((line) => line.length > 0)
  : []

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const results = { views: [], consoleErrors: [], journalEvents: journalEvents.length, webUrl: webUrl.replace(/token=\S+/, 'token=<redacted>') }
const browser = await chromium.launch()
try {
  const page = await (await browser.newContext({ viewport: { width: 1680, height: 1000 } })).newPage()
  page.on('console', (msg) => { if (msg.type() === 'error') results.consoleErrors.push(msg.text().slice(0, 200)) })
  page.on('pageerror', (err) => results.consoleErrors.push(`pageerror: ${String(err.message).slice(0, 200)}`))
  await page.goto(webUrl, { waitUntil: 'load' })

  // Acknowledge the product's preview notice the way a user would.
  for (let i = 0; i < 40; i += 1) {
    const notice = page.getByRole('dialog', { name: 'Preview Notice' })
    if (await notice.count() === 0) { if (i > 4) break; await sleep(500); continue }
    const acknowledge = notice.getByRole('button', { name: 'Continue' })
    await (await acknowledge.count() > 0 ? acknowledge : notice.getByRole('button').last()).click({ timeout: 5000 }).catch(() => undefined)
    await sleep(500)
  }

  await page.locator('[data-axio-panel="axio-workspace"]').click().catch(async () => {
    await page.locator('text=AXIOREN Orchestrate').first().click()
  })
  await page.locator('[data-axio-workspace]').waitFor({ timeout: 30_000 })
  await sleep(1500)

  const views = [
    { tab: 'work', view: 'goal', name: 'work-goal' },
    { tab: 'board', view: 'board', name: 'board' },
    { tab: 'graph', view: 'graph', name: 'graph' },
    { tab: 'review', view: 'review', name: 'review' },
    { tab: 'agents', view: 'agents', name: 'agents' },
    { tab: 'replay', view: 'replay', name: 'replay' },
    { tab: 'apps', view: 'apps', name: 'apps' },
  ]
  for (const theme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: theme })
    await sleep(700)
    for (const { tab, view, name } of views) {
      await page.locator(`[data-axio-ws-tab="${tab}"]`).click()
      await page.locator(`[data-axio-view="${view}"]`).first().waitFor({ timeout: 15_000 }).catch(() => undefined)
      await sleep(900)
      const file = path.join(outDir, `axioren-${name}-${theme}.png`)
      await page.screenshot({ path: file })
      const reached = await page.locator(`[data-axio-view="${view}"]`).count() > 0
      results.views.push({ view: name, theme, reached, file: path.relative(repo, file) })
      console.log(`${reached ? 'ok' : 'MISS'} ${name} (${theme})`)
    }
    // Direct conversation surface.
    await page.locator('[data-axio-direct-open]').click()
    await sleep(2500)
    const directFile = path.join(outDir, `axioren-direct-${theme}.png`)
    await page.screenshot({ path: directFile })
    results.views.push({ view: `direct-${theme}`, theme, reached: true, file: path.relative(repo, directFile) })
    console.log(`ok direct (${theme})`)
    await page.locator('[data-axio-open-orchestrate]').click().catch(() => undefined)
    await sleep(800)
  }

  const verdicts = journalEvents.map((line) => { try { return JSON.parse(line) } catch { return null } })
    .filter((event) => event?.type === 'axio.verdict.issued')
    .map((event) => ({ seq: event.seq, goalId: event.goalId, verdict: event.payload?.verdict }))
  results.replayedVerdicts = verdicts
  fs.writeFileSync(path.join(outDir, 'results.json'), JSON.stringify(results, null, 2) + '\n')
  console.log(`captured ${results.views.length} screenshots; console errors: ${results.consoleErrors.length}`)
  console.log(`replayed verdicts: ${JSON.stringify(verdicts)}`)
} finally {
  await browser.close()
}
