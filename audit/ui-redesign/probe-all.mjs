// Probe all AXIOREN view-specific selectors on every tab.
import { createRequire } from 'node:module'
import path from 'node:path'

const repo = path.resolve(import.meta.dirname, '../..')
const url = process.argv[2]
if (!url) throw new Error('usage: node probe-all.mjs <url>')

const { chromium } = createRequire(path.join(repo, 'apps/web/package.json'))('playwright')
const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } })
page.on('console', m => { if (m.type() === 'error') console.log('ERR', m.text()) })

await page.goto(url, { waitUntil: 'domcontentloaded' })
await page.waitForTimeout(3000)

// Dismiss preview notice.
{
  const dialog = page.getByRole('dialog', { name: 'Preview Notice' })
  if (await dialog.isVisible().catch(() => false)) {
    const btn = dialog.getByRole('button', { name: 'Continue' }).first()
    ;(await btn.count() > 0 ? btn : dialog.getByRole('button').first()).click()
  }
}
// Open workspace
{
  const entry = page.getByText('AXIOREN Orchestrate', { exact: true }).first()
  if (await entry.count() > 0) await entry.click()
  else await page.getByRole('button', { name: /AXIOREN/ }).first().click()
  await page.locator('[data-axio-workspace]').waitFor()
}
await page.waitForTimeout(2000)

const checks = []
for (const tab of ['work', 'board', 'graph', 'review', 'agents', 'replay', 'apps']) {
  await page.locator(`[data-axio-ws-tab="${tab}"]`).click()
  await page.locator('[data-axio-ws-body]').waitFor({ timeout: 10_000 }).catch(() => null)
  await page.waitForTimeout(800)
  const rows = []
  for (const sel of [
    '[data-axio-inspector-overview]', '[data-axio-inspector]',
    '[data-axio-detail]', '[data-axio-detail-goal]', '[data-axio-detail-executor]', '[data-axio-detail-task]',
    '[data-axio-goal]', '[data-axio-goal-tasks]', '[data-axio-board-title]',
    '[data-axio-task]', '[data-axio-task-open]',
    '[data-axio-review-task]',
    '[data-axio-member]', '[data-axio-app]', '[data-axio-apps-system]',
    '[data-axio-graph-node]',
  ]) {
    try { rows.push(`${sel.padEnd(36)} ${await page.locator(sel).count()}`) }
    catch(e) { rows.push(`${sel.padEnd(36)} ERR: ${e.message.slice(0,40)}`) }
  }
  console.log(`--- TAB: ${tab} ---`)
  rows.forEach(r => console.log(r))
  checks.push({ tab, rows })
}

// Take a board screenshot with inspectable DOM
await page.locator('[data-axio-ws-tab="board"]').click()
await page.waitForTimeout(1500)
await page.screenshot({ path: path.join(repo, 'audit/ui-redesign/after-context/board-with-data.png'), fullPage: false })
await browser.close()
console.log('\nPROBE DONE')
