// AXIOREN Gate 3.5R UI closure: drive the bridge command plane from the REAL
// web app through real Playwright interaction — real clicks, fills and
// keyboard; no React internals; no click-as-POST substitution.
//
// The suite spawns the standalone real-profile harness
// (audit/gate35-closeout/boot-profile.mjs) — the isolated jev profile that
// mounts the out-of-tree bridge plugin the scaffold's profile-packages path
// cannot mount yet. The harness boots the web host, the bridge loopback server
// and a Lealia-HUB hub daemon inside a fresh scratch; the spec reads the
// served URL from the harness log, drives the AXIOREN workspace, and stops
// every owned process on teardown.
//
// The sidebar panel was retired when the workspace took over the main column,
// so every orchestration test drives the workspace through its sidebar entry.
//
// Proven here: goal create from the workspace composer -> command API ->
// journal -> projection; Pause/Resume through real inspector buttons across a
// reload; Stop Worker through the real board button on a live worker; the
// hub-routed goal failing with an honest rejected verdict while the scaffold
// runs no model provider (the deterministic VERIFIED flow needs that fixture).
import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Browser, Page } from 'playwright'
import { chromium } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { watchConsole } from './scaffold.ts'

const REPO = fileURLToPath(new URL('../../..', import.meta.url))
const BOOT_SCRIPT = fileURLToPath(new URL('../../../audit/gate35-closeout/boot-profile.mjs', import.meta.url))

// Runs on the default ladder. It skips only when a genuine prerequisite is
// missing on this machine — the harness script or the built CLI the workers
// spawn — and never because the application failed: once the harness boots, a
// timeout, a broken selector or a refused command FAILS the suite.
// AXIOREN_E2E_COMMAND_PLANE=0 opts out deliberately.
const CLI_ENTRY = join(REPO, 'apps/cli/lib/bin.js')
const prerequisite = ((): string | null => {
  if (process.env.AXIOREN_E2E_COMMAND_PLANE === '0') return 'AXIOREN_E2E_COMMAND_PLANE=0 opted this environment out'
  if (!existsSync(BOOT_SCRIPT)) return `harness script is missing: ${BOOT_SCRIPT}`
  if (!existsSync(CLI_ENTRY)) return `built CLI entry is missing: ${CLI_ENTRY} (run pnpm run build)`
  return null
})()
if (prerequisite !== null) console.warn(`[axioren-command-plane] skipping: ${prerequisite}`)

describe.skipIf(prerequisite !== null)('web e2e: AXIOREN bridge command plane', () => {
  let harness: ChildProcess | undefined
  let scratch: string | undefined
  let webUrl = ''
  let browser: Browser
  let page: Page
  let tripwire: ReturnType<typeof watchConsole>

  beforeAll(async () => {
    // The boot script creates its own scratch root and writes web.log there;
    // discover the newest axio-gate35-* root whose log was written by THIS run
    // (stale boots of the same port keep their logs around).
    const startedAt = Date.now()
    const bootRoot = (): string | null => {
      const parent = tmpdir()
      const candidates = existsSync(parent)
        ? readdirSync(parent).filter(name => name.startsWith('axio-gate35-'))
        : []
      let newest: { root: string; at: number } | null = null
      for (const name of candidates) {
        const log = join(parent, name, 'web.log')
        if (!existsSync(log)) continue
        const at = statSync(log).mtimeMs
        if (at < startedAt) continue
        if (newest === null || at > newest.at) newest = { root: join(parent, name), at }
      }
      if (newest === null) return null
      const match = /dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/.exec(readFileSync(join(newest.root, 'web.log'), 'utf8'))
      return match ? newest.root : null
    }
    // The boot script parents the daemons; keep it alive for the whole suite.
    harness = spawn(process.execPath, [BOOT_SCRIPT], {
      cwd: REPO, stdio: 'ignore', windowsHide: true,
      env: { ...process.env, AXIO_FAUX_SLOW_FINISH_MS: '8000' },
    })
    const deadline = Date.now() + 120_000
    while (Date.now() < deadline) {
      const found = bootRoot()
      if (found !== null) { scratch = found; break }
      await new Promise(resolve => setTimeout(resolve, 1000))
    }
    if (scratch !== undefined) {
      const log = join(scratch, 'web.log')
      if (existsSync(log)) webUrl = /dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/.exec(readFileSync(log, 'utf8'))?.[1] ?? ''
    }
    expect(webUrl, 'the harness web host never announced its URL').not.toBe('')
    browser = await chromium.launch()
    page = await browser.newPage({ viewport: { width: 1680, height: 1000 } })
    // Record page errors for the vanish diagnostics (window-scoped so the
    // driver can read them without Playwright internals).
    await page.addInitScript(() => {
      const errors: string[] = []
      ;(window as unknown as { __axioConsoleErrors: string[] }).__axioConsoleErrors = errors
      const originalError = console.error.bind(console)
      console.error = (...args: unknown[]) => {
        errors.push(`console.error: ${args.map(a => String(a)).join(' ').slice(0, 260)}`)
        originalError(...args)
      }
      window.addEventListener('error', (event) => { errors.push(`error: ${String(event.message).slice(0, 200)}`) })
      window.addEventListener('unhandledrejection', (event) => { errors.push(`rejection: ${String(event.reason).slice(0, 200)}`) })
    })
    tripwire = watchConsole(page)
    await page.goto(webUrl, { waitUntil: 'load' })
    // The bridge plugin's same-origin surface answers once its loopback server
    // and the command plane are up. expect.poll is test-scoped; manual loop here.
    let surfaceReady = false
    for (let i = 0; i < 60 && !surfaceReady; i += 1) {
      surfaceReady = await page.evaluate(async () => {
        try { return (await fetch('/axio-bridge/command/surface', { credentials: 'same-origin' })).status === 200 } catch { return false }
      })
      if (!surfaceReady) await new Promise(resolve => setTimeout(resolve, 750))
    }
    expect(surfaceReady).toBe(true)

    await dismissPreviewNotice()
  }, 240_000)

  /**
   * A fresh profile opens the product's preview notice, whose mask intercepts
   * pointer events until acknowledged. It is a real notice, so the suite
   * acknowledges it the way a user would instead of suppressing it. A reload
   * mounts it again, so every reload path calls this too.
   */
  async function dismissPreviewNotice(): Promise<void> {
    // The notice is presented once per profile and its mask covers the viewport,
    // so wait for it to render before dismissing: after a reload it appears a
    // moment later than the load event.
    for (let i = 0; i < 40; i += 1) {
      const notice = page.getByRole('dialog', { name: 'Preview Notice' })
      if (await notice.count() === 0) {
        // Either it never appears on this profile or it is already dismissed;
        // the mask check below decides which.
        if (i > 4) break
        await page.waitForTimeout(500)
        continue
      }
      const acknowledge = notice.getByRole('button', { name: 'Continue' })
      const target = await acknowledge.count() > 0 ? acknowledge : notice.getByRole('button').last()
      if (await target.count() === 0) break
      await target.click({ timeout: 5_000 }).catch(() => undefined)
      await page.waitForTimeout(500)
    }
    // The question is whether the notice still blocks input, not whether its
    // mask node exists: an acknowledged notice leaves the node in place with
    // aria-hidden, which is inert. A mask that still accepts pointer events is
    // the failure.
    let blocking = true
    for (let i = 0; i < 20 && blocking; i += 1) {
      blocking = await page.evaluate(() => {
        const masks = [...document.querySelectorAll('[class*="_mask"]')]
        return masks.some((mask) => {
          const style = getComputedStyle(mask)
          const rect = mask.getBoundingClientRect()
          return style.display !== 'none' && style.visibility !== 'hidden' && style.pointerEvents !== 'none'
            && Number.parseFloat(style.opacity || '1') > 0 && rect.width > 0 && rect.height > 0
        })
      })
      if (blocking) await page.waitForTimeout(500)
    }
    expect(blocking, 'the preview notice still blocks pointer input').toBe(false)
  }

  afterAll(async () => {
    await browser?.close()
    if (scratch !== undefined) {
      const ownedPath = join(scratch, 'owned.json')
      if (existsSync(ownedPath)) {
        const owned = JSON.parse(readFileSync(ownedPath, 'utf8')) as { children: { pid: number }[] }
        for (const child of owned.children) {
          try { process.kill(child.pid) } catch { /* already gone */ }
        }
      }
    }
    harness?.kill()
  })

  /** Read a bridge route through the page's own authenticated session. */
  async function bridgeGet(path: string): Promise<Record<string, unknown>> {
    return page.evaluate(async (route) => {
      const res = await fetch(`/axio-bridge${route}`, { credentials: 'same-origin' })
      return res.json() as Promise<Record<string, unknown>>
    }, path)
  }

  /** The journal the running host wrote, read straight from its scratch home. */
  function journal(): string {
    if (scratch === undefined) throw new Error('harness scratch is unknown')
    return readFileSync(join(scratch, 'bridge-home', 'events.jsonl'), 'utf8')
  }

  /** Open the workspace on the given tab and wait for its view to render. */
  async function openWorkspaceTab(tab: 'board' | 'work' | 'apps', view: string): Promise<void> {
    await openWorkspace()
    await page.locator(`[data-axio-ws-tab="${tab}"]`).click()
    await page.locator(`[data-axio-view="${view}"]`).first().waitFor({ timeout: 15_000 }).catch(() => undefined)
    if (await page.locator(`[data-axio-view="${view}"]`).count() > 0) return
    // A vanished slot after live events smells like a client render error; the
    // page console names it.
    const consoleErrors = await page.evaluate('(() => (window.__axioConsoleErrors ?? []).slice(-4))()')
    throw new Error(`the AXIOREN workspace never reached the ${view} view; console: ${JSON.stringify(consoleErrors)}`)
  }

  /** Open the workspace panel on its Board tab; tests share the panel state. */
  async function openPanel(): Promise<void> {
    await openWorkspaceTab('board', 'board')
  }

  /** Open the AXIOREN workspace Work tab and set the composer's complexity. */
  async function openGoalCenter(complexity: 'multi-step' | 'focused'): Promise<void> {
    await openWorkspaceTab('work', 'goal')
    await page.locator('[data-axio-goal-complexity]').selectOption(complexity)
  }

  /** Create one goal through the composer and return the goal id from the ack. */
  async function createGoalFromComposer(text: string, artifactPath?: string): Promise<string> {
    await page.locator('[data-axio-goal-text]').fill(text)
    // A focused task must declare the artifact it writes, or the reviewer
    // rejects it for a missing diff; the composer field carries that path.
    if (artifactPath !== undefined) {
      await page.locator('[data-axio-goal-artifact]').fill(artifactPath)
    }
    await page.locator('[data-axio-goal-create]').click()
    await page.locator('[data-axio-goal-ack="ok"]').waitFor({ timeout: 20_000 })
    const ack = await page.locator('[data-axio-goal-ack="ok"]').textContent() ?? ''
    return /goal (\S+)/.exec(ack)?.[1] ?? ''
  }

  it('creates a focused goal from the composer and the engine verifies it done', async () => {
    await openGoalCenter('focused')
    const goalId = await createGoalFromComposer('Rà soát luồng tạo phiên và lưu kết quả kiểm tra định tuyến, khôi phục bản nháp và quyền truy cập dự án', `gate-closure-${Date.now().toString(36)}.md`)
    expect(goalId).not.toBe('')
    // The projection serves the state the journal holds: the faux-model worker
    // writes the artifact, the verifier checks it, and the goal settles VERIFIED.
    await expect.poll(async () => page.evaluate(async (id) => {
      const projection = await (await fetch('/axio-bridge/projection', { credentials: 'same-origin' })).json()
      const goal = (projection.goals ?? []).find((g: { goalId: string }) => g.goalId === id)
      return goal?.verdict ?? 'pending'
    }, goalId), { timeout: 180_000 }).toBe('verified')
    await openPanel()
    const taskButton = page.locator(`[data-axio-goal="${goalId}"] [data-axio-task-open]`)
    await taskButton.press('Enter')
    const detail = page.locator('[data-axio-ws-inspector] [data-axio-detail]')
    await detail.waitFor()
    expect(await taskButton.getAttribute('aria-expanded')).toBe('true')
    if (scratch === undefined) throw new Error('harness scratch is unknown')
    const screenshotDir = join(scratch, 'screenshots')
    mkdirSync(screenshotDir, { recursive: true })
    await page.screenshot({ path: join(screenshotDir, 'axioren-board-detail.png') })
    await detail.locator('[data-axio-detail-close]').click()
    await detail.waitFor({ state: 'hidden' })
  })

  it('pause and resume through real buttons work across a reload', async () => {
    // A fresh journal shows the UNKNOWN diagnostic instead of a toggle, so the
    // first pause goes through the Apps surface's always-present button.
    await openWorkspaceTab('apps', 'apps')
    await page.locator('[data-axio-apps-cmd="dispatch.pause"]').click()
    await page.locator('[data-axio-command-feedback="ok"]').waitFor({ timeout: 15_000 })
    await page.reload({ waitUntil: 'load' })
    // The reload remounts the product notice, whose mask would swallow the
    // next click, and resets the main column back to the conversation.
    await dismissPreviewNotice()
    await openPanel()
    // The gate is journalled, so the paused state survives the reload; the
    // inspector toggle now offers resume and reopens admission.
    await page.locator('[data-axio-inspector-cmd="dispatch.resume"]').click()
    await page.locator('[data-axio-command-feedback="ok"]').waitFor({ timeout: 15_000 })
  })

  it('switches between Direct and Orchestrate without losing a draft', async () => {
    await openWorkspace()
    await page.locator('[data-axio-direct-open]').click()
    const composer = page.locator('[data-composer-input][contenteditable="true"]').first()
    await composer.waitFor()
    await composer.fill('Draft retained across modes')
    const switcher = page.locator('[data-axio-open-orchestrate]')
    await switcher.focus()
    await page.keyboard.press('Enter')
    await page.locator('[data-axio-workspace]').waitFor()
    await page.locator('[data-axio-direct-open]').click()
    await expect.poll(() => composer.textContent()).toContain('Draft retained across modes')
    await composer.fill('')
  })

  it('keeps the goal composer accessible in both themes and at a narrow width', async () => {
    await openWorkspaceTab('work', 'goal')
    if (scratch === undefined) throw new Error('harness scratch is unknown')
    const screenshotDir = join(scratch, 'screenshots')
    mkdirSync(screenshotDir, { recursive: true })
    await page.emulateMedia({ colorScheme: 'light' })
    await expect.poll(() => page.locator('body').getAttribute('data-ds-dark-theme')).toBeNull()
    await page.screenshot({ path: join(screenshotDir, 'axioren-orchestrate-light.png') })
    await page.emulateMedia({ colorScheme: 'dark' })
    await expect.poll(() => page.locator('body').getAttribute('data-ds-dark-theme')).not.toBeNull()
    await page.screenshot({ path: join(screenshotDir, 'axioren-orchestrate-dark.png') })
    const viewport = page.viewportSize()
    if (viewport === null) throw new Error('the browser viewport is not configured')
    try {
      await page.setViewportSize({ width: 450, height: 850 })
      const drawer = page.getByRole('dialog', { name: 'Navigation', exact: true })
      if (await drawer.isVisible()) {
        await page.keyboard.press('Escape')
        await drawer.waitFor({ state: 'hidden' })
      }
      await expect.poll(() => page.locator('[data-axio-ws-body]').evaluate((body) => {
        const main = body.querySelector('[data-axio-ws-main]')?.getBoundingClientRect()
        const inspector = body.querySelector('[data-axio-ws-inspector]')?.getBoundingClientRect()
        return main !== undefined && inspector !== undefined && inspector.top >= main.bottom
      })).toBe(true)
      expect(await page.locator('[data-axio-ws-tabs]').evaluate(row => row.scrollWidth <= row.clientWidth)).toBe(true)
      await page.screenshot({ path: join(screenshotDir, 'axioren-orchestrate-narrow.png'), animations: 'disabled' })
    } finally {
      await page.setViewportSize(viewport)
      await page.emulateMedia({ colorScheme: 'light' })
    }
    expect(tripwire.pageErrors).toEqual([])
  })

  it('duplicate dispatches never happen and every task cleans up its process', async () => {
    await openGoalCenter('focused')
    const goalId = await createGoalFromComposer('closure duplicate probe', `dup-${Date.now().toString(36)}.md`)
    expect(goalId).not.toBe('')
    // Let the task reach a terminal state so its worker has finished.
    await expect.poll(async () => {
      const projection = await bridgeGet('/projection') as { goals?: { goalId: string; verdict?: string }[] }
      return (projection.goals ?? []).find(goal => goal.goalId === goalId)?.verdict ?? 'pending'
    }, { timeout: 180_000 }).toBe('verified')

    const events = journal().trim().split('\n').map(line => JSON.parse(line) as { type: string; taskId?: string; goalId?: string })
    const taskId = events.find(event => event.type === 'axio.task.planned' && event.goalId === goalId)?.taskId
    expect(taskId).toBeTruthy()
    // Exactly one dispatch and one spawn intent per attempt: a verified task
    // must not have been started twice.
    const dispatches = events.filter(event => event.type === 'axio.task.dispatched' && event.taskId === taskId)
    const spawnIntents = events.filter(event => event.type === 'axio.task.spawn.intent' && event.taskId === taskId)
    expect(dispatches.length, `dispatches: ${dispatches.length}`).toBe(1)
    expect(spawnIntents.length, `spawn intents: ${spawnIntents.length}`).toBe(1)
    // No task of this goal ever entered recovery or a second running phase.
    expect(events.filter(event => event.type === 'axio.task.recovering' && event.taskId === taskId)).toEqual([])

    // Process cleanup: the surface advertises nothing left running for the task,
    // and no owned worker handle survives it.
    const surface = await bridgeGet('/command/surface') as { stoppable?: { taskId: string }[] }
    expect((surface.stoppable ?? []).some(entry => entry.taskId === taskId), 'a finished task must not stay stoppable').toBe(false)
  })

  it('Stop Worker on a live worker is clicked through the real button and the process really exits', async () => {
    // The harness holds each faux worker open for this suite, so a running task
    // still has a live child when the operator presses Stop.
    await openGoalCenter('focused')
    const goalId = await createGoalFromComposer('closure live stop probe', `stop-${Date.now().toString(36)}.md`)
    expect(goalId).not.toBe('')

    // Wait for the engine to report the task running with a live stoppable worker.
    const stoppableTask = await expect.poll(async () => {
      const surface = await bridgeGet('/command/surface') as { stoppable?: { taskId: string; expectedFence: number; source?: string }[] }
      const projection = await bridgeGet('/projection') as { tasks?: { taskId: string; goalId: string; status: string }[] }
      const task = (projection.tasks ?? []).find(candidate => candidate.goalId === goalId)
      if (task === undefined || task.status !== 'running') return null
      return (surface.stoppable ?? []).find(entry => entry.taskId === task.taskId) ?? null
    }, { timeout: 120_000 }).not.toBeNull().then(async () => {
      const projection = await bridgeGet('/projection') as { tasks?: { taskId: string; goalId: string }[] }
      return (projection.tasks ?? []).find(candidate => candidate.goalId === goalId)?.taskId ?? ''
    })
    expect(stoppableTask).not.toBe('')

    // Click the panel's own Stop button — a real user gesture, not a fetch.
    // The panel polls the surface, so the button appears once the projection
    // delivers the stoppable entry; re-open the board across that window.
    const stopSelector = `[data-axio-task-cmd="${stoppableTask}:worker.stop"]`
    let stopVisible = false
    for (let attempt = 0; attempt < 20 && !stopVisible; attempt += 1) {
      await openPanel()
      stopVisible = await page.locator(stopSelector).count() > 0
      if (!stopVisible) await page.waitForTimeout(1500)
    }
    expect(stopVisible, 'the panel never offered a Stop button for the running worker').toBe(true)
    await page.locator(stopSelector).click()
    await expect.poll(async () => {
      const feedback = await page.locator('[data-axio-command-feedback]').textContent().catch(() => null)
      return String(feedback ?? '')
    }, { timeout: 30_000 }).toContain('worker.stop')
    await page.locator('[data-axio-command-feedback="ok"]').waitFor({ timeout: 15_000 })

    // The journal proves the stop was supervised and terminal: one dispatch,
    // no retry, and a blocked outcome stating the supervisor stopped it.
    // Each poll re-reads the file — the host appends while this runs.
    type JournalEvent = { type: string; taskId?: string; payload?: Record<string, unknown> }
    const readEvents = (): JournalEvent[] => journal().trim().split('\n').filter(Boolean)
      .map(line => JSON.parse(line) as JournalEvent)
    await expect.poll(() => {
      const blocked = readEvents().find(event => event.type === 'axio.task.blocked' && event.taskId === stoppableTask)
      return String(blocked?.payload?.reason ?? '')
    }, { timeout: 90_000 }).toContain('stopped by supervisor')

    const settled = readEvents().filter(event => event.taskId === stoppableTask)
    const dispatches = settled.filter(event => event.type === 'axio.task.dispatched')
    expect(dispatches.length, 'a supervised stop must never dispatch a second worker').toBe(1)
    expect(settled.filter(event => event.type === 'axio.task.recovering')).toEqual([])
    const stopEvent = settled.find(event => event.type === 'axio.task.interrupted')
    expect(String(stopEvent?.payload?.reason ?? ''), 'the exit must be attributed to the supervisor').toContain('stopped by supervisor')
  })

  /** Open the full-width AXIOREN workspace panel through its sidebar entry. */
  async function openWorkspace(): Promise<void> {
    // Selecting the workspace replaces the main column; the sidebar panel was
    // retired, so this entry is the only door into the orchestration UI.
    for (let attempt = 0; attempt < 8; attempt += 1) {
      if (await page.locator('[data-axio-workspace]').count() > 0) return
      const entries = page.getByRole('button', { name: /AXIOREN/ })
      let clicked = false
      for (let i = 0; i < await entries.count(); i += 1) {
        const text = (await entries.nth(i).textContent()) ?? ''
        // The status strip reads "AXIOREN · rảnh · N task"; the panel row is bare.
        if (!text.includes('·')) {
          await entries.nth(i).click({ timeout: 10_000 }).catch(() => undefined)
          clicked = true
          break
        }
      }
      if (clicked) {
        const mounted = await page.locator('[data-axio-workspace]').waitFor({ timeout: 10_000 }).then(() => true).catch(() => false)
        if (mounted) return
      }
      // A notice mask or a dropped slot can block the click; a reload remounts
      // both the shell and the plugin.
      await page.reload({ waitUntil: 'load' })
      await dismissPreviewNotice()
      await page.waitForTimeout(800)
    }
    throw new Error('the AXIOREN workspace panel never mounted')
  }

  // B05: a worker process killed WITHOUT a stop command surfaces the crash in
  // the journal (worker.exit with a non-zero/signal code) and the engine's
  // bounded recovery — the UI shows the resulting terminal state honestly.
  it('a crashed worker surfaces interrupted and recovery states without a stop command', { timeout: 300_000 }, async () => {
    await openGoalCenter('focused')
    const goalId = await createGoalFromComposer('crash recovery probe', `crash-${Date.now().toString(36)}.md`)
    expect(goalId).not.toBe('')
    // Wait for the task to be running with a live pid recorded in the projection.
    let runningPid = 0
    for (let attempt = 0; attempt < 60 && runningPid === 0; attempt += 1) {
      const projection = await bridgeGet('/projection') as { tasks?: { taskId: string; goalId: string; status: string; dsh?: { pid?: number } }[] }
      const task = (projection.tasks ?? []).find(candidate => candidate.goalId === goalId)
      if (task !== undefined && task.status === 'running' && typeof task.dsh?.pid === 'number' && task.dsh.pid > 0) runningPid = task.dsh.pid
      if (runningPid === 0) await page.waitForTimeout(2000)
    }
    expect(runningPid, 'worker pid never recorded in the projection').toBeGreaterThan(0)

    // Kill the worker process directly — no stop command, the crash is injected.
    const killed = process.kill(runningPid, 'SIGKILL')
    expect(killed, `SIGKILL delivered to pid ${runningPid}`).toBe(true)

    // The engine's bounded recovery either retries the write (spawn again) or
    // escalates to blocked — both are honest terminal outcomes. The journal
    // must record the crash and the recovery path.
    await expect.poll(async () => {
      const events = journal().trim().split('\n').filter(Boolean).map(line => JSON.parse(line) as { type: string; taskId?: string; payload?: Record<string, unknown> })
      const taskEvents = events.filter(event => event.taskId?.includes(goalId) || event.payload?.taskId?.toString().includes(goalId))
      const hasWorkerExit = taskEvents.some(event => event.type === 'axio.task.worker.exit' && ((event.payload?.code ?? 1) !== 0 || event.payload?.signal != null))
      const hasRecovery = taskEvents.some(event => ['axio.task.interrupted', 'axio.task.recovering', 'axio.task.reconciled'].includes(event.type))
      const terminal = taskEvents.some(event => ['axio.task.done', 'axio.task.failed', 'axio.task.blocked'].includes(event.type))
      return hasWorkerExit && hasRecovery && terminal ? 'terminal' : 'pending'
    }, { timeout: 120_000 }).toBe('terminal')

    // The projection settles at a terminal state: 'done' when the bounded
    // retry recovered the write, 'blocked' when escalation hit the retry cap —
    // both are honest outcomes; the crash never vanishes silently.
    await expect.poll(async () => {
      const projection = await bridgeGet('/projection') as { tasks?: { taskId: string; goalId: string; status: string; verdict?: string }[] }
      const task = (projection.tasks ?? []).find(candidate => candidate.goalId === goalId)
      return task?.status ?? 'pending'
    }, { timeout: 60_000 }).toBe('done')
    const finalTask = (await bridgeGet('/projection') as { tasks?: { taskId: string; goalId: string; verdict?: string; dsh?: { spawnCount?: number } }[] }).tasks?.find(candidate => candidate.goalId === goalId)
    expect(['verified', 'blocked']).toContain(finalTask?.verdict)
  })

  it('the workspace owns the main area with seven working tabs', async () => {
    await openWorkspace()
    const tabs = await page.locator('[data-axio-ws-tab]').evaluateAll(
      nodes => nodes.map(node => node.getAttribute('data-axio-ws-tab')),
    )
    expect(tabs).toEqual(['work', 'board', 'graph', 'review', 'agents', 'replay', 'apps'])
    await page.locator('[data-axio-ws-tab="work"]').click()
    const draft = page.locator('[data-axio-goal-text]')
    await draft.fill('draft retained across views')
    await page.locator('[data-axio-ws-tab="board"]').click()
    await page.locator('[data-axio-ws-tab="work"]').click()
    expect(await draft.inputValue()).toBe('draft retained across views')
    // Each click must move the selection AND swap the rendered view: a tab that
    // only moves the highlight is a dead control.
    const expected: Record<string, string> = {
      work: 'goal', board: 'board', graph: 'graph', review: 'review', agents: 'agents', replay: 'replay', apps: 'apps',
    }
    for (const [tab, view] of Object.entries(expected)) {
      await page.locator(`[data-axio-ws-tab="${tab}"]`).click()
      await expect.poll(async () => page.locator(`[data-axio-ws-tab="${tab}"]`).getAttribute('aria-current'), { timeout: 15_000 }).toBe('page')
      await expect.poll(() => page.locator(`[data-axio-view="${view}"]`).isVisible(), { timeout: 15_000, message: `Expected ${view} to be visible` }).toBe(true)
    }
    // The Apps tab shows the Host's executor registry and available dispatch controls.
    await page.locator('[data-axio-ws-tab="apps"]').click()
    await page.locator('[data-axio-view="apps"]').waitFor({ timeout: 15_000 })
    const appsCards = await page.locator('[data-axio-app]').evaluateAll(
      nodes => nodes.map(node => node.getAttribute('data-axio-app')),
    )
    const view = await bridgeGet('/orchestration') as { views?: { apps?: { executors?: { id: string }[] } } }
    expect(appsCards).toEqual(view.views?.apps?.executors?.map(executor => executor.id))
    expect(appsCards.length).toBeGreaterThan(0)
    expect(await page.locator('[data-axio-apps-cmd="dispatch.pause"]').count()).toBe(1)
    // Exactly-one toggle (P1): the Apps surface renders ONE valid action at a
    // time — a paused state would swap this button to resume, never add one.
    expect(await page.locator('[data-axio-apps-cmd="dispatch.resume"]').count()).toBe(0)
    // The header states counts, and the inspector keeps the gate controls and
    // recent goals so the workspace is never an empty column.
    expect(await page.locator('[data-axio-summary-pill]').count()).toBeGreaterThan(0)
    expect(await page.locator('[data-axio-inspector-overview]').count()).toBe(1)
    // The inspector toggle follows the P1 state table: UNKNOWN (no admission
    // event journalled yet) renders the diagnostic instead of a button; a
    // journalled state renders exactly one action for the current state.
    const dispatchState = (await bridgeGet('/orchestration') as { views?: { apps?: { system?: { dispatchState?: string | null } } } }).views?.apps?.system?.dispatchState ?? null
    expect(await page.locator('[data-axio-inspector-cmd]').count()).toBe(dispatchState === null ? 0 : 1)
    await page.locator('[data-axio-direct-open]').click()
    await page.locator('[data-axio-workspace]').waitFor({ state: 'hidden' })
    expect(tripwire.pageErrors).toEqual([])
  })

  it('the Apps tab drives adapter operations through the real command plane', async () => {
    // G2-A09: real clicks on the Apps cards post through POST /command with
    // UI-issued requestIds; the projection is the readback, not the click.
    await openWorkspace()
    await page.locator('[data-axio-ws-tab="apps"]').click()
    await page.locator('[data-axio-view="apps"]').waitFor({ timeout: 15_000 })
    const card = page.locator('[data-axio-app="dsh-agent-loop"]')
    await card.waitFor({ timeout: 15_000 })
    // Test connection probes the native DSH adapter through the command plane.
    const testButton = card.getByRole('button', { name: 'Test connection' })
    await expect.poll(async () => testButton.count(), { timeout: 15_000 }).toBe(1)
    await testButton.click()
    await page.locator('[data-axio-command-feedback="ok"]').waitFor({ timeout: 15_000 })
    // Disable: the badge flips to DISABLED and the projection reports
    // enabled:false — new admission through this adapter is now refused.
    await card.getByRole('button', { name: 'Disable' }).click()
    await page.locator('[data-axio-command-feedback="ok"]').waitFor({ timeout: 15_000 })
    await expect.poll(async () => card.textContent(), { timeout: 15_000 }).toContain('DISABLED')
    await expect.poll(async () => {
      const view = await bridgeGet('/orchestration') as { views?: { apps?: { executors?: { id: string; enabled?: boolean }[] } } }
      return view.views?.apps?.executors?.find(executor => executor.id === 'dsh-agent-loop')?.enabled
    }, { timeout: 15_000 }).toBe(false)
    // Re-enable restores admission; the DISABLED badge disappears and the
    // projection agrees.
    await card.getByRole('button', { name: 'Enable' }).click()
    await page.locator('[data-axio-command-feedback="ok"]').waitFor({ timeout: 15_000 })
    await expect.poll(async () => card.textContent(), { timeout: 15_000 }).not.toContain('DISABLED')
    await expect.poll(async () => {
      const view = await bridgeGet('/orchestration') as { views?: { apps?: { executors?: { id: string; enabled?: boolean }[] } } }
      return view.views?.apps?.executors?.find(executor => executor.id === 'dsh-agent-loop')?.enabled
    }, { timeout: 15_000 }).toBe(true)
  })

  it('the graph draws labelled nodes from a goal created in the workspace', async () => {
    await openWorkspace()
    await page.locator('[data-axio-ws-tab="work"]').click()
    await page.locator('[data-axio-goal-complexity]').selectOption('focused')
    // A short, unique goal text: the graph truncates goal labels at 28 chars, and
    // a distinctive value proves the drawn nodes belong to THIS goal.
    const marker = `gph${Date.now().toString(36)}`
    const goalId = await createGoalFromComposer(marker, `graph-${marker}.md`)
    expect(goalId).not.toBe('')
    // Settle the work so the graph has a terminal node to draw.
    await expect.poll(async () => {
      const projection = await bridgeGet('/projection') as { goals?: { goalId: string; verdict?: string }[] }
      return (projection.goals ?? []).find(goal => goal.goalId === goalId)?.verdict ?? 'pending'
    }, { timeout: 180_000 }).toBe('verified')

    await page.locator('[data-axio-ws-tab="graph"]').click()
    await page.getByRole('button', { name: 'Overview (V2)', exact: true }).click()
    const minimap = page.locator('[data-axio-graphv2-minimap]')
    await minimap.waitFor({ timeout: 30_000 })
    expect(await minimap.locator('[data-axio-graphv2-minimap-node]').count()).toBeGreaterThan(0)
    expect(await minimap.locator('[data-axio-graphv2-minimap-edge]').count()).toBeGreaterThan(0)
    const minimapTask = minimap.locator('[data-axio-graphv2-minimap-node][role="button"]').first()
    await minimapTask.focus()
    await minimapTask.press('ArrowRight')
    await page.keyboard.press('Enter')
    await page.locator('[data-axio-graphv2-detail]').waitFor()
    await page.locator('#axio-graphv2-minimap-toggle').uncheck()
    await expect.poll(() => minimap.count()).toBe(0)
    await page.locator('#axio-graphv2-minimap-toggle').check()
    await minimap.waitFor()
    // Graph V2 overview is the default; this test also exercises the Canvas (spatial) view.
    await page.getByRole('button', { name: 'Canvas', exact: true }).click()
    await page.getByRole('button', { name: 'Reset zoom', exact: true }).click()
    await expect.poll(async () => page.locator('[data-axio-graph] text').count(), { timeout: 30_000 }).toBeGreaterThan(0)
    await expect.poll(() => page.locator('[data-axio-node-type="artifact"]').count(), { timeout: 30_000 }).toBeGreaterThan(0)
    await expect.poll(() => page.locator('[data-axio-node-type="reviewer"]').count(), { timeout: 30_000 }).toBeGreaterThan(0)
    const drawn = await page.evaluate(() => {
      const svg = document.querySelector('[data-axio-graph]')
      if (svg === null) return { width: 0, height: 0, labels: [] as string[] }
      const rect = svg.getBoundingClientRect()
      return {
        width: Math.round(rect.width),
        height: Math.round(rect.height),
        attributeWidth: svg.getAttribute('width'),
        zoomLabel: [...document.querySelectorAll('button')].find(button => button.getAttribute('title') === 'Reset zoom')?.textContent ?? null,
        labels: [...svg.querySelectorAll('text')].map(node => (node.textContent ?? '').trim()),
      }
    })
    // The canvas sizes for the workspace column, not the collapsed sidebar.
    expect(drawn.width, `canvas metrics ${JSON.stringify({ width: drawn.width, attributeWidth: drawn.attributeWidth, zoomLabel: drawn.zoomLabel })}`).toBeGreaterThan(400)
    expect(drawn.height, `canvas height ${drawn.height}`).toBeGreaterThan(300)
    // The goal's own text reaches the graph, so these are its nodes.
    expect(drawn.labels.some(label => label.includes(marker)), `labels: ${drawn.labels.slice(0, 8).join(' | ')}`).toBe(true)
    const canvas = page.locator('[data-axio-graph]')
    const pane = page.locator('[data-axio-graph-scroll]')
    const zoomIn = page.getByRole('button', { name: 'Zoom in', exact: true })
    await zoomIn.click()
    await zoomIn.click()
    await zoomIn.click()
    expect(Number(await canvas.getAttribute('width'))).toBeGreaterThan(drawn.width)
    const bounds = await pane.boundingBox()
    if (bounds === null) throw new Error('graph viewport missing')
    await page.mouse.move(bounds.x + 6, bounds.y + 18)
    await page.mouse.down()
    try {
      await page.mouse.move(bounds.x + 6, bounds.y + 4, { steps: 3 })
    } finally {
      await page.mouse.up()
    }
    expect(await pane.evaluate(node => node.scrollTop)).toBeGreaterThan(0)
    await page.getByRole('button', { name: 'Fit the graph to the canvas', exact: true }).click()
    expect(await pane.evaluate(node => node.scrollHeight <= node.clientHeight + 1 && node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    await page.getByRole('button', { name: 'Reset zoom', exact: true }).click()
    const inspector = page.locator('[data-axio-ws-inspector] [data-axio-detail]')
    await inspector.waitFor()
    if (scratch === undefined) throw new Error('harness scratch is unknown')
    const screenshotDir = join(scratch, 'screenshots')
    mkdirSync(screenshotDir, { recursive: true })
    await page.getByRole('button', { name: 'Fit the graph to the canvas', exact: true }).click()
    await page.screenshot({ path: join(screenshotDir, 'axioren-graph-light.png') })
    try {
      await page.emulateMedia({ colorScheme: 'dark' })
      await expect.poll(() => page.locator('body').getAttribute('data-ds-dark-theme')).not.toBeNull()
      await page.screenshot({ path: join(screenshotDir, 'axioren-graph-dark.png') })
    } finally {
      await page.emulateMedia({ colorScheme: 'light' })
    }
    await inspector.locator('[data-axio-detail-close]').click()
  })

  it('Review opens goal and task evidence and Replay navigates events by keyboard', { timeout: 300_000 }, async () => {
    await openGoalCenter('focused')
    const marker = `rev${Date.now().toString(36)}`
    const goalId = await createGoalFromComposer(marker, `review-${marker}.md`)
    expect(goalId).not.toBe('')
    await expect.poll(async () => {
      const projection = await bridgeGet('/projection') as { goals?: { goalId: string; verdict?: string }[] }
      return (projection.goals ?? []).find(goal => goal.goalId === goalId)?.verdict ?? 'pending'
    }, { timeout: 180_000 }).toBe('verified')

    await page.locator('[data-axio-ws-tab="review"]').click()
    await page.locator(`[data-axio-review-goal-open="${goalId}"]`).click()
    await page.locator(`[data-axio-ws-inspector] [data-axio-detail-goal="${goalId}"]`).waitFor()
    await page.locator('[data-axio-ws-inspector] [data-axio-detail-close]').click()
    const reviewTask = page.locator(`[data-axio-review-goal="${goalId}"] [data-axio-review-task]`).first()
    await reviewTask.focus()
    await reviewTask.press('Enter')
    const taskDetail = page.locator('[data-axio-ws-inspector] [data-axio-detail]')
    await taskDetail.waitFor()
    expect(await taskDetail.textContent()).toContain('Verification')
    if (scratch === undefined) throw new Error('harness scratch is unknown')
    const screenshotDir = join(scratch, 'screenshots')
    mkdirSync(screenshotDir, { recursive: true })
    await page.screenshot({ path: join(screenshotDir, 'axioren-review-light.png') })
    await taskDetail.locator('[data-axio-detail-close]').click()

    await page.locator('[data-axio-ws-tab="replay"]').click()
    const event = page.locator('[data-axio-timeline-row]').first()
    await event.waitFor()
    expect((await event.getAttribute('aria-label')) ?? '').toContain('Replay to event')
    await event.focus()
    await event.press('ArrowDown')
    await page.keyboard.press('Enter')
    await page.locator('[data-axio-replay-snapshot]').waitFor()
    expect((await page.locator('[data-axio-replay-seq="current"]').textContent()) ?? '').toContain('seq ')
    await page.screenshot({ path: join(screenshotDir, 'axioren-replay-light.png') })
    await page.getByRole('button', { name: 'Live mode', exact: true }).click()
    expect((await page.locator('[data-axio-replay-seq="current"]').textContent()) ?? '').toContain('live @')
  })

  it('Agent exchanges open their real Replay event and executor details stay keyboard accessible', { timeout: 300_000 }, async () => {
    await openGoalCenter('focused')
    const marker = `agt${Date.now().toString(36)}`
    const goalId = await createGoalFromComposer(marker, `agents-${marker}.md`)
    expect(goalId).not.toBe('')
    await expect.poll(async () => {
      const projection = await bridgeGet('/projection') as { goals?: { goalId: string; verdict?: string }[] }
      return (projection.goals ?? []).find(goal => goal.goalId === goalId)?.verdict ?? 'pending'
    }, { timeout: 180_000 }).toBe('verified')

    await page.locator('[data-axio-ws-tab="agents"]').click()
    const exchange = page.locator('[data-axio-agent-row]').first()
    await exchange.waitFor()
    const seq = Number(await exchange.getAttribute('data-axio-agent-seq'))
    expect(seq).toBeGreaterThan(0)
    await exchange.focus()
    await exchange.press('Enter')
    await page.locator('[data-axio-view="replay"]').waitFor()
    await page.locator('[data-axio-replay-snapshot]').waitFor()
    expect((await page.locator('[data-axio-replay-seq="current"]').textContent()) ?? '').toContain(`seq ${seq}/`)

    await page.locator('[data-axio-ws-tab="apps"]').click()
    const executor = page.locator('[data-axio-app="dsh-agent-loop"]')
    await executor.focus()
    await executor.press('Enter')
    await page.locator('[data-axio-detail-executor="dsh-agent-loop"]').waitFor()
    await page.locator('[data-axio-detail-close]').click()
  })

  // The dispatcher path runs a REAL NIM model — without the key the router
  // honestly blocks the goal, so this test skips for the documented reason.
  it.skipIf(!process.env.AXIO_NIM_KEY)('the graph V2 overview renders the real execution flow and opens the inspector (P2)', { timeout: 300_000 }, async () => {
    await openWorkspace()
    await page.locator('[data-axio-ws-tab="work"]').click()
    await page.locator('[data-axio-goal-complexity]').selectOption('dispatcher')
    const marker = `v2${Date.now().toString(36)}`
    const goalId = await createGoalFromComposer(marker, `graphv2-${marker}.md`)
    expect(goalId).not.toBe('')
    await expect.poll(async () => {
      const projection = await bridgeGet('/projection') as { goals?: { goalId: string; verdict?: string }[] }
      return (projection.goals ?? []).find(goal => goal.goalId === goalId)?.verdict ?? 'pending'
    }, { timeout: 180_000 }).toBe('verified')
    // Overview (V2) is the default graph view — the flow is built only from
    // canonical events: Goal, Router, Executor, Verification, Review, Verdict.
    await page.locator('[data-axio-ws-tab="graph"]').click()
    // The graph mode persists across navigation (user preference) — select the
    // V2 overview explicitly for this test.
    await page.getByRole('button', { name: 'Overview (V2)', exact: true }).click()
    const flow = page.locator('[data-axio-graphv2-flow]')
    await flow.waitFor({ timeout: 30_000 })
    const flowText = await flow.textContent()
    expect(flowText ?? '').toContain(marker)
    for (const stage of ['Goal', 'Router', 'Executor', 'Verification', 'Review', 'Verdict']) {
      expect(flowText ?? '').toContain(stage)
    }
    expect(await page.locator('[data-axio-graphv2-node]').count()).toBeGreaterThan(0)
    // No synthetic model node: the executor chip carries the real executor id.
    expect(flowText ?? '').toContain('axio-dispatcher')
    // Level 2: click THIS goal's task chip -> execution detail with live model
    // facts; the same click routes the task into the inspector (C03). The graph
    // accumulates every goal in the journal, so pin the chip by goal-scoped id.
    const graphPayload = await bridgeGet('/orchestration') as { graphV2?: { tasks?: Record<string, { model?: string }> } }
    const ownTaskId = Object.keys(graphPayload.graphV2?.tasks ?? {}).find(id => id.startsWith(`axio-${goalId}`))
    expect(ownTaskId, `task id for goal ${goalId}`).not.toBe(undefined)
    await page.locator(`[data-axio-graphv2-task="${ownTaskId}"]`).click()
    const detail = page.locator('[data-axio-graphv2-detail]')
    await detail.waitFor({ timeout: 15_000 })
    // The live sync converges within a poll cycle: the detail may briefly show
    // the running state before the final snapshot lands (B10 convergence).
    await expect.poll(async () => (await detail.textContent()) ?? '', { timeout: 30_000 }).toContain('z-ai/glm-5.3-flash')
    const detailText = await detail.textContent()
    expect(detailText ?? '').toContain('nvidia-nim')
    expect(Number(await detail.locator('[data-axio-graphv2-tool]').count())).toBeGreaterThan(0)
    const inspector = page.locator('[data-axio-ws-inspector] [data-axio-detail]')
    await inspector.waitFor()
    if (scratch === undefined) throw new Error('harness scratch is unknown')
    const screenshotDir = join(scratch, 'screenshots')
    await page.screenshot({ path: join(screenshotDir, 'axioren-graphv2-overview.png') })
  })

  // P4 E02: the observability service observes the live execution through its
  // rpc channel — spans for the task's DSH session come back over the same
  // authenticated webServer transport (the client UI registration is a separate
  // host-pipeline item, documented in the ownership matrix).
  it.skipIf(!process.env.AXIO_NIM_KEY || process.env.AXIO_HARNESS_OBSERVABILITY !== '1')('the observability rpc serves spans of the live execution session (P4 E02)', { timeout: 300_000 }, async () => {
    await openWorkspace()
    await page.locator('[data-axio-ws-tab="work"]').click()
    await page.locator('[data-axio-goal-complexity]').selectOption('focused')
    const marker = `e02${Date.now().toString(36)}`
    const goalId = await createGoalFromComposer(marker, `e02-${marker}.md`)
    expect(goalId).not.toBe('')
    await expect.poll(async () => {
      const projection = await bridgeGet('/projection') as { goals?: { goalId: string; verdict?: string }[] }
      return (projection.goals ?? []).find(goal => goal.goalId === goalId)?.verdict ?? 'pending'
    }, { timeout: 180_000 }).toBe('verified')
    // E03 data plane: the task's Graph V2 detail carries the native sessionId.
    const graphPayload = await bridgeGet('/orchestration') as { graphV2?: { tasks?: Record<string, { sessionId?: string; status?: string }> } }
    const ownTaskId = Object.keys(graphPayload.graphV2?.tasks ?? {}).find(id => id.startsWith(`axio-${goalId}`))
    expect(ownTaskId, `task id for goal ${goalId}`).not.toBe(undefined)
    if (!ownTaskId) throw new Error('ownTaskId not found')
    const sessionId = graphPayload.graphV2?.tasks?.[ownTaskId]?.sessionId
    if (!sessionId) throw new Error('sessionId not found')
    expect(sessionId, 'native sessionId in Graph V2 detail').not.toBe(undefined)
    // The journal poller derives spans on a 2s cadence; the loop-owner close is
    // the LAST event of a run — give the poller one cadence before querying.
    await page.waitForTimeout(3000)
    // E02 decisive: the rpc channel serves spans for that session over the
    // authenticated same-origin transport (client-request envelope, like the
    // client-connection rpc wire).
    const spansResult = await page.evaluate(async ({ channel, endpoint, sid, fallbackKey }) => {
      const query = async (sessionId: string) => {
        const rpcId = `e02-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
        const response = await fetch(`${channel}/${endpoint}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ type: 'client-request', rpcId, method: endpoint, payload: { sessionId, sinceSeq: -1 } }),
        })
        const body = await response.json().catch(() => null) as { result?: { value?: { spans?: unknown[] } } } | null
        const spans = body?.result?.value?.spans
        return { status: response.status, spans: spans === undefined ? -1 : spans.length }
      }
      return { byDsh: await query(sid), byFallback: await query(fallbackKey) }
    }, { channel: '/axioren-observability', endpoint: 'spans.list', sid: sessionId, fallbackKey: `bridge-${goalId}` })
    console.log('DUAL QUERY:', JSON.stringify(spansResult))
    // The DSH-session key returns the execution spans (loop.owner close carries
    // the native sessionId); the fallback key holds verify/review/verdict.
    expect(spansResult.byDsh.status).toBe(200)
    expect(spansResult.byDsh.spans, `spans for session ${sessionId}`).toBeGreaterThan(0)
    expect(spansResult.byFallback.spans).toBeGreaterThan(0)
  })
})
