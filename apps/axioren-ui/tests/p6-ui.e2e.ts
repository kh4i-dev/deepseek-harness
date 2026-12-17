// p6-ui.e2e.ts — keyless E2E lane for the Axioren P6 UI (spec UI-P6-SPEC §5).
// Boots the REAL product entry (scripts/start-axioren.mjs) in a throwaway
// --home on a free port, then drives chromium over the gateway: shell, every
// tab, fail-closed composer, Replay empty-state CTA, and light+dark screenshots
// per tab into audit/ui-p6/evidence/. No goal is sent and no model is called —
// the journal stays empty, which is itself an assertion surface (UNKNOWN states,
// empty-state CTAs). Live goal runs stay an explicit opt-in elsewhere.
//
// Assertions follow the repo web lane convention: vitest-native expect over
// awaited locator results (no Playwright matcher extensions in this config).
import { spawn, type ChildProcess } from 'node:child_process'
import { createServer } from 'node:net'
import { mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { chromium, type Browser, type Page } from 'playwright'

const REPO_ROOT = fileURLToPath(new URL('../../..', import.meta.url))
const EVIDENCE_DIR = join(REPO_ROOT, 'audit', 'ui-p6', 'evidence')
const TABS = ['Orchestrate', 'Direct', 'Board', 'Graph', 'Review', 'Agents', 'Replay', 'Apps', 'Settings'] as const

let child: ChildProcess | null = null
let browser: Browser | null = null
let page: Page | null = null
let baseUrl = ''
const stderrTail: string[] = []
const consoleErrors: string[] = []

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address !== null ? address.port : 0
      server.close(() => resolve(port))
    })
  })
}

async function waitHealth(url: string, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs
  let last = ''
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${url}/api/health`, { signal: AbortSignal.timeout(3000) })
      if (res.ok) return
      last = `HTTP ${res.status}`
    } catch (error) {
      last = String(error instanceof Error ? error.message : error)
    }
    await new Promise(resolve => setTimeout(resolve, 2000))
  }
  throw new Error(`bridge chưa sẵn sàng sau ${timeoutMs}ms (last: ${last})\nstderr:\n${stderrTail.join('\n')}`)
}

async function tabHeading(p: Page): Promise<string | null> {
  return p.locator('.topbar h1').textContent()
}

beforeAll(async () => {
  mkdirSync(EVIDENCE_DIR, { recursive: true })
  const port = await freePort()
  const home = join(tmpdir(), `axio-p6-e2e-${Date.now()}`)
  baseUrl = `http://127.0.0.1:${port}`
  child = spawn(
    process.execPath,
    [join(REPO_ROOT, 'scripts', 'start-axioren.mjs'), '--port', String(port), '--home', home, '--no-open'],
    { cwd: REPO_ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, AXIO_SIDECAR: '0' } },
  )
  child.stderr?.on('data', (chunk) => {
    stderrTail.push(String(chunk))
    if (stderrTail.length > 40) stderrTail.shift()
  })
  await waitHealth(baseUrl, 180_000)
  browser = await chromium.launch()
  page = await browser.newPage({ viewport: { width: 1280, height: 800 } })
  page.on('pageerror', error => consoleErrors.push(`pageerror: ${String(error)}`))
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(`console: ${message.text()}`)
  })
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(2500)
}, 240_000)

afterAll(async () => {
  await browser?.close()
  if (child !== null && child.pid !== undefined) {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true })
    } else {
      child.kill('SIGTERM')
    }
  }
})

describe('P6 UI — keyless E2E', () => {
  it('shell renders the fixed 8-tab order, Settings, and the engine badge', async () => {
    expect(page).not.toBeNull()
    expect(await page!.title()).toBe('Axioren')
    for (const tab of TABS) {
      expect(await page!.getByRole('button', { name: tab, exact: true }).isVisible(), `tab ${tab}`).toBe(true)
    }
    expect(await page!.locator('.engine-badge').textContent()).toMatch(/AXIOREN/)
    expect(await tabHeading(page!)).toBe('Orchestrate')
  })

  it('Orchestrate composer is fail-closed: empty draft disables submit', async () => {
    const submit = page!.getByRole('button', { name: 'Gửi goal' })
    expect(await submit.isDisabled()).toBe(true)
    await page!.fill("textarea[aria-label='Nội dung goal']", 'e2e draft chỉ để kiểm tra nút gửi')
    expect(await submit.isEnabled()).toBe(true)
    // Không gửi: journal phải giữ nguyên trạng thái rỗng cho các assertion sau.
    await page!.fill("textarea[aria-label='Nội dung goal']", '')
    expect(await submit.isDisabled()).toBe(true)
  })

  it('every tab renders with zero console errors', async () => {
    for (const tab of TABS) {
      await page!.getByRole('button', { name: tab, exact: true }).click()
      await page!.waitForTimeout(1500)
      expect(await tabHeading(page!), `heading ${tab}`).toBe(tab)
      const content = page!.locator('.tab-content')
      expect((await content.innerHTML()).length).toBeGreaterThan(0)
    }
    expect(consoleErrors).toEqual([])
  })

  it('Replay empty state offers the Work CTA and navigates to Orchestrate', async () => {
    await page!.getByRole('button', { name: 'Replay', exact: true }).click()
    await page!.waitForTimeout(1500)
    const cta = page!.getByRole('button', { name: 'Đến Work (Orchestrate)' })
    if (await cta.count() > 0) {
      await cta.click()
      expect(await tabHeading(page!)).toBe('Orchestrate')
    } else {
      // Journal không rỗng (home tái sử dụng) — timeline phải có nội dung.
      expect(await page!.locator('[role=option]').first().isVisible()).toBe(true)
    }
  })

  it('captures light + dark screenshots for every tab', async () => {
    for (const theme of ['dark', 'light'] as const) {
      const current = await page!.locator('body').getAttribute('data-theme')
      // Nút theme mang tên theme ĐÍCH ĐẾN đổi tới — nhãn theo trạng thái hiện tại.
      if (current !== theme) {
        await page!.getByRole('button', { name: current === 'dark' ? 'Light' : 'Dark' }).click()
      }
      await page!.waitForTimeout(400)
      for (const tab of TABS) {
        await page!.getByRole('button', { name: tab, exact: true }).click()
        await page!.waitForTimeout(1200)
        await page!.screenshot({ path: join(EVIDENCE_DIR, `${tab.toLowerCase()}-${theme}.png`) })
      }
    }
    expect(consoleErrors).toEqual([])
  })
})
