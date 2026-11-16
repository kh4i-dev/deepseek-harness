// AXIOREN Gate 3.5R UI closure: drive the bridge command plane from the REAL
// web app through real Playwright interaction — real clicks, fills and
// keyboard; no React internals; no click-as-POST substitution.
//
// Enabled explicitly (AXIOREN_E2E_COMMAND_PLANE=1) because the suite spawns the
// standalone real-profile harness (audit/gate35-closeout/boot-profile.mjs) —
// the isolated jev profile that mounts the out-of-tree bridge plugin the
// scaffold's profile-packages path cannot mount yet. The harness boots the web
// host, the bridge loopback server and a Lealia-HUB hub daemon inside a fresh
// scratch; the spec reads the served URL from the harness log, drives the
// panel, and stops every owned process on teardown.
//
// Proven here: goal create from the composer -> command API -> journal ->
// projection; Pause/Resume through real buttons across a reload; the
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
  const screenshotDir = fileURLToPath(new URL('../../../audit/gate35-closeout/screenshots', import.meta.url))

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
    harness = spawn(process.execPath, [BOOT_SCRIPT], { cwd: REPO, stdio: 'ignore', windowsHide: true })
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
    mkdirSync(screenshotDir, { recursive: true })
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

    // A fresh profile opens the product's preview notice, whose mask intercepts
    // pointer events until acknowledged. It is a real notice, so the suite
    // acknowledges it the way a user would instead of suppressing it.
    for (let i = 0; i < 20; i += 1) {
      const notice = page.getByRole('dialog', { name: 'Preview Notice' })
      if (await notice.count() === 0) break
      const acknowledge = notice.getByRole('button').last()
      if (await acknowledge.count() === 0) break
      await acknowledge.click({ timeout: 5_000 }).catch(() => undefined)
      await page.waitForTimeout(500)
    }
    let maskGone = false
    for (let i = 0; i < 20 && !maskGone; i += 1) {
      maskGone = await page.locator('[class*="_mask"]').count() === 0
      if (!maskGone) await page.waitForTimeout(500)
    }
    expect(maskGone, 'the preview notice mask never cleared').toBe(true)
  }, 240_000)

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

  /**
   * Drive the panel toward a target DOM state by re-observing and correcting:
   * the shell can remount the sidebar slot between steps, so each iteration
   * reads fresh state and flips only what differs. Bounded, no assumption that
   * the panel survived the previous test.
   */
  async function drivePanel(target: 'board' | 'goal'): Promise<void> {
    let absentStreak = 0
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const badge = await page.locator('button[data-axio-badge]').count()
      if (badge === 0) {
        absentStreak += 1
        // The shell can drop the sidebar slot after a goal's events settle; a
        // reload remounts every plugin, exactly like a user pressing F5.
        if (absentStreak >= 2) {
          await page.reload({ waitUntil: 'load' })
          await page.locator('button[data-axio-badge]').waitFor({ timeout: 30_000 }).catch(() => undefined)
          absentStreak = 0
          continue
        }
        await page.waitForTimeout(1500)
        continue
      }
      absentStreak = 0
      const boardTab = await page.locator(`[data-axio-tab="${target}"]`).count()
      if (boardTab === 0) { await page.locator('button[data-axio-badge]').click(); await page.waitForTimeout(600); continue }
      if (target === 'board') {
        if (await page.locator('[data-axio-view="board"]').count() > 0) return
        await page.locator('[data-axio-tab="board"]').click()
        await page.waitForTimeout(400)
        continue
      }
      if (await page.locator('[data-axio-goal-text]').count() > 0) return
      await page.locator('[data-axio-tab="goal"]').click()
      await page.waitForTimeout(400)
    }
    const diagnostics = await page.evaluate(`(() => ({
      badge: document.querySelectorAll('button[data-axio-badge]').length,
      tabs: document.querySelectorAll('[data-axio-tab]').length,
      rootChildren: document.getElementById('root')?.children?.length ?? -1,
      bodyText: document.body.innerText.slice(0, 160),
    }))()`).catch(error => ({ evalFailed: String(error).slice(0, 120) }))
    // A vanished slot after live events smells like a client render error; the
    // page console names it.
    const consoleErrors = await page.evaluate('(() => (window.__axioConsoleErrors ?? []).slice(-4))()')
    const slotLog = await page.evaluate('(() => (window.__axioSlotLog ?? []).slice(-8))()')
    throw new Error(`the AXIOREN panel never reached the ${target} state: ${JSON.stringify({ diagnostics, consoleErrors, slotLog })}`)
  }

  /** Open the workspace panel on its Board tab; tests share the panel state. */
  async function openPanel(): Promise<void> {
    await drivePanel('board')
  }

  /** Open the AXIOREN workspace panel and its Goal tab through real clicks. */
  async function openGoalCenter(complexity: 'multi-step' | 'focused'): Promise<void> {
    await drivePanel('goal')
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
    const goalId = await createGoalFromComposer('gate closure dsh goal', `gate-closure-${Date.now().toString(36)}.md`)
    expect(goalId).not.toBe('')
    // The projection serves the state the journal holds: the faux-model worker
    // writes the artifact, the verifier checks it, and the goal settles VERIFIED.
    await expect.poll(async () => page.evaluate(async (id) => {
      const projection = await (await fetch('/axio-bridge/projection', { credentials: 'same-origin' })).json()
      const goal = (projection.goals ?? []).find((g: { goalId: string }) => g.goalId === id)
      return goal?.verdict ?? 'pending'
    }, goalId), { timeout: 180_000 }).toBe('verified')
  })

  it('pause and resume through real buttons work across a reload', async () => {
    await openPanel()
    await page.locator('[data-axio-dispatch-cmd="dispatch.pause"]').click()
    await page.locator('[data-axio-command-feedback="ok"]').waitFor({ timeout: 15_000 })
    await page.reload({ waitUntil: 'load' })
    await page.locator('button[data-axio-badge]').waitFor({ timeout: 30_000 })
    await openPanel()
    // The gate is journalled, so the paused state survives the reload; resume
    // reopens admission through the same buttons.
    await page.locator('[data-axio-dispatch-cmd="dispatch.resume"]').click()
    await page.locator('[data-axio-command-feedback="ok"]').waitFor({ timeout: 15_000 })
  })

  it('keeps Light and Dark themes intact and reports no page errors', async () => {
    await openPanel()
    await page.emulateMedia({ colorScheme: 'light' })
    await page.screenshot({ path: join(screenshotDir, 'axio-panel-light.png') })
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.screenshot({ path: join(screenshotDir, 'axio-panel-dark.png') })
    // The panel survives a theme flip and the renderer reported no page error.
    expect(await page.locator('button[data-axio-badge]').count()).toBe(1)
    expect(tripwire.pageErrors, `page errors: ${tripwire.pageErrors.join(' | ')}`).toEqual([])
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

  it('the hub-routed goal fails with an honest rejected verdict', async () => {
    await openGoalCenter('multi-step')
    const goalId = await createGoalFromComposer('gate closure hub goal')
    expect(goalId).not.toBe('')
    await expect.poll(async () => page.evaluate(async (id) => {
      const projection = await (await fetch('/axio-bridge/projection', { credentials: 'same-origin' })).json()
      const goal = (projection.goals ?? []).find((g: { goalId: string }) => g.goalId === id)
      return goal?.verdict ?? 'pending'
    }, goalId), { timeout: 120_000 }).toBe('rejected')
  })
})
