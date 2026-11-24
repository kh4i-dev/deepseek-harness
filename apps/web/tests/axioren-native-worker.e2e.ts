// AXIOREN G1.4 PHASE A2 (REVIEW-28): real user-to-OS vertical slice with the
// Native WorkerHost enabled. The harness boots the REAL web host with
// AXIO_NATIVE_WORKER_HOST=1 and the observability plugin mounted; Playwright
// drives the workspace UI (real clicks) while the canonical journal, the OS
// process and the projections are cross-checked against the same
// goalId/taskId/workerId. Covers A2-01 spawn, A2-02 stop, A2-03 graph/inspector,
// A2-04 replay, A2-05 observability, A2-06 idempotent replay + reload.
import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Browser, Page } from 'playwright'
import { chromium } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { watchConsole } from './scaffold.ts'

const REPO = fileURLToPath(new URL('../../..', import.meta.url))
const BOOT_SCRIPT = fileURLToPath(new URL('../../../audit/gate35-closeout/boot-profile.mjs', import.meta.url))

const prerequisite = ((): string | null => {
  if (!existsSync(BOOT_SCRIPT)) return `harness script is missing: ${BOOT_SCRIPT}`
  if (!existsSync(join(REPO, 'apps/cli/lib/bin.js'))) return 'built CLI entry is missing (run pnpm run build)'
  if (!existsSync(join(REPO, 'packages/subprocess/worker-host/lib/index.js'))) return 'worker-host lib is missing (run pnpm exec tsdown packages/subprocess/worker-host)'
  return null
})()
if (prerequisite !== null) console.warn(`[axioren-native-worker] skipping: ${prerequisite}`)

interface JournalEvent {
  seq: number
  at: string
  type: string
  goalId?: string | null
  taskId?: string | null
  payload?: Record<string, unknown>
}

describe.skipIf(prerequisite !== null)('web e2e: G1.4 A2 native worker vertical slice', () => {
  let harness: ChildProcess | undefined
  let scratch: string | undefined
  let webUrl = ''
  let browser: Browser
  let page: Page
  let tripwire: ReturnType<typeof watchConsole>
  let goalId = ''
  let taskId = ''
  let pid = 0

  beforeAll(async () => {
    const startedAt = Date.now()
    const bootRoot = (): string | null => {
      const parent = tmpdir()
      const candidates = existsSync(parent) ? readdirSync(parent).filter(name => name.startsWith('axio-gate35-')) : []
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
    harness = spawn(process.execPath, [BOOT_SCRIPT], {
      cwd: REPO, stdio: 'ignore', windowsHide: true,
      env: {
        ...process.env,
        AXIO_FAUX_SLOW_FINISH_MS: '90000',
        AXIO_NATIVE_WORKER_HOST: '1',
        AXIO_HARNESS_OBSERVABILITY: '1',
      },
    })
    const deadline = Date.now() + 120_000
    while (Date.now() < deadline) {
      const found = bootRoot()
      if (found !== null) { scratch = found; break }
      await new Promise(resolve => setTimeout(resolve, 1000))
    }
    if (scratch !== undefined) {
      // os.tmpdir() can yield the 8.3 short form (MYPC~1); the harness writes
      // under the long path — resolve to the real directory before reading.
      scratch = realpathSync(scratch)
      const log = join(scratch, 'web.log')
      if (existsSync(log)) webUrl = /dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/.exec(readFileSync(log, 'utf8'))?.[1] ?? ''
    }
    expect(webUrl, 'the harness web host never announced its URL').not.toBe('')
    browser = await chromium.launch()
    page = await browser.newPage({ viewport: { width: 1680, height: 1000 } })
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

  async function dismissPreviewNotice(): Promise<void> {
    for (let i = 0; i < 40; i += 1) {
      const notice = page.getByRole('dialog', { name: 'Preview Notice' })
      if (await notice.count() === 0) {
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
      writeFileSync(join(scratch, 'a2-results.json'), JSON.stringify({ goalId, taskId, pid }, null, 2))
    }
    harness?.kill()
  })

  async function bridgeGet(path: string): Promise<Record<string, unknown>> {
    return page.evaluate(async (route) => {
      const res = await fetch(`/axio-bridge${route}`, { credentials: 'same-origin' })
      return res.json() as Promise<Record<string, unknown>>
    }, path)
  }

  function journalEvents(): JournalEvent[] {
    if (scratch === undefined) throw new Error('harness scratch is unknown')
    return readFileSync(join(scratch, 'bridge-home', 'events.jsonl'), 'utf8')
      .split('\n').filter(line => line.trim().startsWith('{')).map(line => JSON.parse(line) as JournalEvent)
  }

  /** Open the full-width AXIOREN workspace through its sidebar entry. */
  async function openWorkspace(): Promise<void> {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      if (await page.locator('[data-axio-workspace]').count() > 0) return
      const entries = page.getByRole('button', { name: /AXIOREN/ })
      let clicked = false
      for (let i = 0; i < await entries.count(); i += 1) {
        const text = (await entries.nth(i).textContent()) ?? ''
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
      await page.reload({ waitUntil: 'load' })
      await dismissPreviewNotice()
    }
    throw new Error('the AXIOREN workspace never mounted')
  }

  it('A2-01: spawns a real native worker visible in journal, OS and Board', { timeout: 240_000 }, async () => {
    await openWorkspace()
    await page.locator('[data-axio-ws-tab="work"]').click()
    await page.locator('[data-axio-view="goal"]').first().waitFor({ timeout: 15_000 })
    await page.locator('[data-axio-goal-complexity]').selectOption('focused')
    const marker = `a2-${Date.now().toString(36)}`
    await page.locator('[data-axio-goal-text]').fill(`native worker A2 ${marker}`)
    await page.locator('[data-axio-goal-artifact]').fill(`${marker}.md`)
    await page.locator('[data-axio-goal-create]').click()
    await page.locator('[data-axio-goal-ack="ok"]').waitFor({ timeout: 20_000 })
    const ack = await page.locator('[data-axio-goal-ack="ok"]').textContent() ?? ''
    goalId = /goal (\S+)/.exec(ack)?.[1] ?? ''
    expect(goalId).not.toBe('')

    // Wait for the engine to dispatch and the native worker to be running.
    await expect.poll(async () => {
      const projection = await bridgeGet('/projection') as { tasks?: { taskId: string; goalId: string; status: string; dsh?: { pid?: number } }[] }
      const task = (projection.tasks ?? []).find(candidate => candidate.goalId === goalId)
      if (task !== undefined && task.status === 'running' && typeof task.dsh?.pid === 'number' && task.dsh.pid > 0) {
        taskId = task.taskId
        pid = task.dsh.pid
        return true
      }
      return false
    }, { timeout: 120_000 }).toBe(true)

    // OS: the pid is a live Windows process.
    expect(() => process.kill(pid, 0)).not.toThrow()

    // Journal: intent + real spawn-requested with distinct eventId/causationId, then running.
    const events = journalEvents().filter(e => e.taskId === taskId)
    const spawnRequested = events.filter(e => e.type === 'worker.spawn-requested')
    const running = events.filter(e => e.type === 'worker.running')
    expect(spawnRequested.length, 'worker.spawn-requested intent+real, distinct eventIds').toBe(2)
    expect(new Set(spawnRequested.map(e => e.payload?.eventId)).size).toBe(2)
    expect(spawnRequested.some(e => typeof e.payload?.causationId === 'string' && e.payload.causationId !== e.payload.eventId)).toBe(true)
    expect(running.length).toBe(1)

    // Board reflects RUNNING from the projection.
    await openWorkspace()
    await page.locator('[data-axio-ws-tab="board"]').click()
    const card = page.locator(`[data-axio-task="${taskId}"]`)
    await card.waitFor({ timeout: 15_000 })
    await expect.poll(async () => card.getAttribute('data-axio-status'), { timeout: 15_000 }).toBe('running')
  })

  it('A2-03: Graph node and Inspector show workerId/attemptId/pid', { timeout: 120_000 }, async () => {
    await openWorkspace()
    await page.locator('[data-axio-ws-tab="graph"]').click()
    await page.locator('[data-axio-view="graph"]').first().waitFor({ timeout: 15_000 })
    // Canvas (spatial) view renders one SVG node per worker; V2 overview uses a
    // different node attribute, so select Canvas explicitly.
    await page.getByRole('button', { name: 'Canvas', exact: true }).click()
    try {
      await expect.poll(async () => (await page.locator(`[data-axio-node="worker:${taskId}"]`).count()) > 0, { timeout: 30_000 }).toBe(true)
    } catch {
      const nodes = await page.locator('[data-axio-node]').evaluateAll(ns => ns.map(n => `${n.getAttribute('data-axio-node')}:${n.getAttribute('data-axio-node-type')}`))
      throw new Error(`graph nodes present: ${JSON.stringify(nodes)}; wanted worker:${taskId}`)
    }

    // Open the Inspector from the graph worker node (real keyboard activation).
    await page.locator(`[data-axio-node="worker:${taskId}"]`).press('Enter')
    const detail = page.locator('[data-axio-ws-inspector] [data-axio-detail]')
    await detail.waitFor({ timeout: 15_000 })
    const workerSection = page.locator('[data-axio-detail-worker="true"]')
    try {
      await workerSection.waitFor({ timeout: 15_000 })
    } catch {
      const detailText = await detail.textContent().catch(() => '')
      const views = await bridgeGet('/orchestration') as { views?: { board?: { goals?: { tasks?: { taskId: string; worker?: unknown }[] }[] } } }
      const taskView = (views.views?.board?.goals ?? []).flatMap(g => g.tasks ?? []).find(t => t.taskId === taskId)
      throw new Error(`worker section missing; detail=${(detailText ?? '').slice(0, 300)}; task.worker=${JSON.stringify(taskView?.worker)}`)
    }
    const workerIdText = await page.locator('[data-axio-detail-workerid="true"]').textContent()
    expect(workerIdText ?? '').toMatch(/^w-\d+-\d+$/)
    const detailText = await detail.textContent() ?? ''
    expect(detailText).toContain(String(pid))
  })

  it('A2-02: UI Stop drives STOPPING then OS-observed EXITED end to end', { timeout: 180_000 }, async () => {
    await openWorkspace()
    await page.locator('[data-axio-ws-tab="board"]').click()
    const stopButton = page.locator(`[data-axio-task-cmd="${taskId}:worker.stop"]`)
    await stopButton.waitFor({ timeout: 30_000 })
    // The UI snapshots the fence on its own 2s poll; while the engine is still
    // writing (review/repair), the first click can hit a stale state version and
    // be refused with CONFLICT. A real user retries after the board settles —
    // bounded retry here, each attempt is a fresh UI click.
    const feedback = page.locator('[data-axio-command-feedback]')
    let feedbackText = ''
    let accepted = false
    for (let attempt = 1; attempt <= 6 && !accepted; attempt += 1) {
      await stopButton.click()
      await feedback.waitFor({ timeout: 30_000 })
      await page.waitForTimeout(1500)
      feedbackText = await feedback.textContent() ?? ''
      accepted = /accepted/.test(feedbackText)
      if (!accepted) await page.waitForTimeout(3000)
    }
    expect(accepted, `worker.stop never accepted; last feedback: ${feedbackText}`).toBe(true)

    // Journal: worker.stopping then worker.exited with a real exit code.
    try {
      await expect.poll(() => {
        const events = journalEvents().filter(e => e.taskId === taskId)
        return events.some(e => e.type === 'worker.stopping') && events.some(e => e.type === 'worker.exited')
      }, { timeout: 90_000 }).toBe(true)
    } catch {
      const tail = journalEvents().slice(-12).map(e => `${e.seq}:${e.type}:${e.taskId ?? ''}:${JSON.stringify(e.payload ?? {}).slice(0, 120)}`)
      throw new Error(`no stopping/exited in journal; feedback=${feedbackText}; tail=${JSON.stringify(tail)}`)
    }
    const events = journalEvents().filter(e => e.taskId === taskId)
    const exited = events.find(e => e.type === 'worker.exited')
    expect(typeof exited?.payload?.exitCode).toBe('number')

    // OS confirms the process is gone.
    await expect.poll(() => {
      try { process.kill(pid, 0); return false } catch { return true }
    }, { timeout: 30_000 }).toBe(true)

    // Projection: dsh.exitCode + workerState exited.
    await expect.poll(async () => {
      const projection = await bridgeGet('/projection') as { tasks?: { taskId: string; dsh?: { exitCode?: number | null; workerState?: string } }[] }
      const task = (projection.tasks ?? []).find(candidate => candidate.taskId === taskId)
      return task?.dsh?.workerState === 'exited' && typeof task.dsh.exitCode === 'number'
    }, { timeout: 30_000 }).toBe(true)

    // UI: board no longer shows running; Inspector shows the real exitCode.
    const card = page.locator(`[data-axio-task="${taskId}"]`)
    await expect.poll(async () => (await card.getAttribute('data-axio-status')) ?? '', { timeout: 15_000 }).not.toBe('running')
    await openWorkspace()
    await page.locator('[data-axio-ws-tab="graph"]').click()
    await page.getByRole('button', { name: 'Canvas', exact: true }).click().catch(() => undefined)
    const node = page.locator(`[data-axio-node="worker:${taskId}"]`)
    await node.waitFor({ timeout: 30_000 })
    await node.press('Enter')
    const detail = page.locator('[data-axio-ws-inspector] [data-axio-detail]')
    await detail.waitFor({ timeout: 15_000 })
    await expect.poll(async () => (await page.locator('[data-axio-detail-exitcode="true"]').textContent()) ?? '', { timeout: 15_000 }).not.toBe('UNKNOWN')
    // G2 D1.3: the Inspector shows real structured-stdio telemetry folded from
    // worker.io.stats — counters published by the WorkerHost at worker exit.
    const ioSection = page.locator('[data-axio-detail-io="true"]')
    await ioSection.waitFor({ timeout: 30_000 })
    // UI numbers must match the runtime counters folded from worker.io.stats;
    // "clean" is only claimed when there was real traffic without faults.
    type RuntimeIo = { bytesRead?: number; framesReceived?: number; invalidFrames?: number; droppedFrames?: number }
    type IoBoard = { views?: { board?: { goals?: { tasks?: { taskId: string; io?: RuntimeIo }[] }[] } } }
    const runtimeIo = async (): Promise<RuntimeIo | null> => {
      const views = await bridgeGet('/orchestration') as IoBoard
      const tasks = (views.views?.board?.goals ?? []).flatMap(g => g.tasks ?? [])
      return tasks.find(t => t.taskId === taskId)?.io ?? null
    }
    await expect.poll(async () => (await runtimeIo()) !== null, { timeout: 30_000 }).toBe(true)
    const io = await runtimeIo()
    const healthText = (await page.locator('[data-axio-detail-io-health="true"]').textContent()) ?? ''
    const hasActivity = (io?.bytesRead ?? 0) + (io?.framesReceived ?? 0) > 0
    expect(healthText).toBe(hasActivity ? 'clean' : 'no I/O activity recorded')
    expect(await page.locator('[data-axio-detail-io-invalid="true"]').textContent()).toBe(String(io?.invalidFrames ?? 0))
    const ioBytesText = await page.locator('[data-axio-detail-io-bytes="true"]').textContent()
    expect(ioBytesText ?? '').toMatch(/^\d+(\.\d+)? (B|KiB|MiB)$/)
  })

  it('A2-04: replay boundaries — before stoppingSeq running, at stoppingSeq stopping, at exitSeq exited', { timeout: 120_000 }, async () => {
    const events = journalEvents()
    const wEvents = events.filter(e => e.taskId === taskId && /^worker\.(running|stopping|exited)$/.test(e.type))
    const runningSeq = wEvents.filter(e => e.type === 'worker.running').map(e => e.seq).pop() ?? 0
    const stoppingSeq = wEvents.find(e => e.type === 'worker.stopping')?.seq ?? 0
    const exitSeq = wEvents.filter(e => e.type === 'worker.exited').map(e => e.seq).pop() ?? 0
    expect(runningSeq).toBeGreaterThan(0)
    expect(stoppingSeq).toBeGreaterThan(runningSeq)
    expect(exitSeq).toBeGreaterThan(stoppingSeq)
    type BoardTask = { taskId: string; status: string; worker?: { state?: string } }
    const foldState = async (seq: number | null): Promise<string | undefined> => {
      const res = await bridgeGet(seq == null ? '/orchestration' : `/orchestration?seq=${seq}`) as { views?: { board?: { goals?: { tasks?: BoardTask[] }[] } } }
      const t = (res.views?.board?.goals ?? []).flatMap(g => g.tasks ?? []).find(x => x.taskId === taskId)
      return t?.worker?.state ?? t?.status
    }
    // Exact replay semantics (REVIEW-29 follow-up): the fold at seq N includes
    // events 1..N, so worker.state tracks the LAST lifecycle event ≤ N. Anchor
    // "before stopping" at the LAST worker.running (a prior attempt's exited may
    // legitimately sit between running and stopping — the reducer follows the
    // latest event, which is the contract under check).
    expect(await foldState(runningSeq), 'at last runningSeq').toBe('running')
    expect(await foldState(stoppingSeq), 'at stoppingSeq').toBe('stopping')
    expect(await foldState(exitSeq), 'at exitSeq').toBe('exited')
    expect(await foldState(null), 'at head').toBe('exited')
  })

  it('A2-06: replayed stop requestId is idempotent; reload never resurrects the worker; console clean', { timeout: 180_000 }, async () => {
    const surface = await bridgeGet('/command/surface') as { eventSeq?: number; stoppable?: { taskId: string; expectedFence: number; expectedStateVersion: number }[] }
    const entry = (surface.stoppable ?? []).find(s => s.taskId === taskId)
    const beforeCount = journalEvents().filter(e => e.type === 'worker.exited' && e.taskId === taskId).length
    if (entry !== undefined) {
      // Re-send the SAME requestId the UI used is not possible (UI-generated);
      // send one stop, then the identical payload again — the plane must dedupe.
      const requestId = `a2-replay-${Date.now().toString(36)}`
      const payload = { requestId, taskId, expectedFence: entry.expectedFence, expectedStateVersion: entry.expectedStateVersion, reason: 'A2 replay probe' }
      const first = await page.evaluate(async (body) => {
        const res = await fetch('/axio-bridge/command', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body) })
        return { status: res.status, body: await res.json().catch(() => null) }
      }, { command: 'worker.stop', payload })
      const second = await page.evaluate(async (body) => {
        const res = await fetch('/axio-bridge/command', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body) })
        return { status: res.status, body: await res.json().catch(() => null) }
      }, { command: 'worker.stop', payload })
      // The replayed command must not produce a second termination: either the
      // plane reports duplicate=true (200) or rejects with a stale fence (409).
      expect([200, 409]).toContain(first.status)
      expect([200, 409]).toContain(second.status)
      if (second.status === 200) expect((second.body as { duplicate?: boolean })?.duplicate).toBe(true)
    }
    const afterCount = journalEvents().filter(e => e.type === 'worker.exited' && e.taskId === taskId).length
    expect(afterCount).toBe(beforeCount)

    // Reload: terminal worker must not come back as running.
    await page.reload({ waitUntil: 'load' })
    await dismissPreviewNotice()
    await openWorkspace()
    await page.locator('[data-axio-ws-tab="board"]').click()
    const card = page.locator(`[data-axio-task="${taskId}"]`)
    await card.waitFor({ timeout: 30_000 })
    expect((await card.getAttribute('data-axio-status')) ?? '').not.toBe('running')

    // Console errors in the acceptance path must be zero (both collectors).
    const consoleErrors = await page.evaluate('(() => (window.__axioConsoleErrors ?? []))()') as string[]
    expect(consoleErrors, `console errors: ${consoleErrors.slice(0, 4).join(' | ')}`).toEqual([])
    expect(tripwire.pageErrors, `page errors: ${tripwire.pageErrors.slice(0, 4).join(' | ')}`).toEqual([])

    // Screenshots dark/light for the review evidence. Dark must come from the
    // media query (classList toggling does not re-theme this app), so the two
    // files are guaranteed to differ — REVIEW-29 flagged identical captures.
    if (scratch !== undefined) {
      // Show the Inspector with the new Worker I/O telemetry section (D1.3):
      // open it from the graph worker node exactly as a user would.
      await openWorkspace()
      await page.locator('[data-axio-ws-tab="graph"]').click()
      await page.getByRole('button', { name: 'Canvas', exact: true }).click().catch(() => undefined)
      const ioNode = page.locator(`[data-axio-node="worker:${taskId}"]`)
      await ioNode.waitFor({ timeout: 30_000 })
      await ioNode.press('Enter')
      await page.locator('[data-axio-detail-io="true"]').waitFor({ timeout: 30_000 })
      await page.emulateMedia({ colorScheme: 'light' })
      await page.screenshot({ path: join(scratch, 'a2-light.png') })
      await page.emulateMedia({ colorScheme: 'dark' })
      await page.waitForTimeout(400)
      await page.screenshot({ path: join(scratch, 'a2-dark.png') })
      await page.emulateMedia({ colorScheme: 'light' })
    }
  })

  // Runs LAST: spans derive from journal events, so waiting until the worker has
  // exited keeps this assertion independent of how long the stop path took.
  it('A2-05: observability rpc serves real lifecycle spans for the bridge session', { timeout: 280_000 }, async () => {
    await expect.poll(async () => {
      const result = await page.evaluate(async ({ channel, endpoint, fallbackKey }) => {
        const rpcId = `a2-${Date.now().toString(36)}`
        const response = await fetch(`${channel}/${endpoint}`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ type: 'client-request', rpcId, method: endpoint, payload: { sessionId: fallbackKey, sinceSeq: -1 } }),
        })
        const body = await response.json().catch(() => null) as { result?: { value?: { spans?: unknown[] } } } | null
        const spans = body?.result?.value?.spans
        return { status: response.status, spans: spans === undefined ? -1 : spans.length }
      }, { channel: '/axioren-observability', endpoint: 'spans.list', fallbackKey: `bridge-${goalId}` })
      return result.status === 200 && result.spans > 0
    }, { timeout: 240_000, interval: 5_000 }).toBe(true)
  })
})
