/** Runtime-owned ports for a host that actually owns the orchestration engine.
 *
 * A Mission Control host that owns no engine must report every one of these ports
 * as absent, so the plane fails closed with UNSUPPORTED instead of inventing an
 * acknowledgement. That is why every port here is derived from a live object and
 * never from a constant: `createHostPorts` returns `null` for a port whose
 * backing capability is missing.
 *
 * Write ownership is enforced by the bridge store's SQLite lock. Dispatch
 * acknowledgement is taken from the engine's own journal, so a command only
 * reports success when the engine really emitted a dispatch event.
 */

/** Admission port over the bridge engine's dispatch gate.
 * @param {object} engine Bridge engine instance.
 * @param {object} store Bridge store that receives admission events.
 * @returns {object|null} Admission port, or null when the engine cannot pause.
 */
export function createAdmissionPort(engine, store) {
  if (!engine || typeof engine.pauseDispatch !== 'function' || typeof engine.resumeDispatch !== 'function') return null
  /** Journal head excluding command receipts — the reference expectedSeq compares
   * against when the plane did not supply one. */
  const stateHead = () => {
    const events = store.eventsSince(0, 1000000)
    for (let i = events.length - 1; i >= 0; i--) {
      if (!String(events[i].type).startsWith('axio.command.')) return events[i].seq
    }
    return 0
  }
  const seqMismatch = (expectedSeq, journalHead) => {
    if (!Number.isInteger(expectedSeq)) return null
    const head = Number.isInteger(journalHead) ? journalHead : stateHead()
    if (expectedSeq === head) return null
    return `expected journal seq ${expectedSeq} but the head is ${head}; reload state before changing admission`
  }
  return {
    /** Current admission state read from the engine, not from a cached flag. */
    state: async () => {
      const gate = engine.dispatchGate
      if (!gate || typeof gate.open !== 'boolean') return null
      return { open: gate.open, changedAt: gate.changedAt ?? null, reason: gate.reason ?? null }
    },
    /** Close admission and report the in-flight count the engine observed. */
    pause: async ({ reason, requestId, emergency = false, expectedSeq, journalHead } = {}) => {
      // Expected state version: a caller that saw a different journal head must
      // reload before closing admission, so a stale view cannot clobber a newer
      // operator decision (ChatGPT REVIEW-3 Q3 condition).
      const mismatch = seqMismatch(expectedSeq, journalHead)
      if (mismatch) return { paused: false, reason: mismatch }
      const before = engine.inFlightCount?.() ?? null
      const events = store.eventsSince(store.eventSeq - 1, 1000000)
      const out = await engine.pauseDispatch({ reason, requestId, emergency })
      if (out?.paused !== true) return { paused: false, reason: out?.reason ?? 'engine refused to pause admission' }
      const appended = store.eventsSince(events.at(-1)?.seq ?? 0, 1000000).find((event) => event.type === 'axio.dispatch.paused')
      if (!appended) return { paused: false, reason: 'engine paused without recording axio.dispatch.paused; refusing to acknowledge' }
      return { paused: true, inFlight: before, evidence: { eventSeq: appended.seq, eventType: appended.type, open: false, reason: reason ?? null } }
    },
    /** Reopen admission and confirm it from the journal. */
    resume: async ({ reason, requestId, expectedSeq, journalHead } = {}) => {
      const mismatch = seqMismatch(expectedSeq, journalHead)
      if (mismatch) return { open: false, reason: mismatch }
      const head = store.eventSeq
      const out = await engine.resumeDispatch({ reason, requestId })
      if (out?.open !== true) return { open: false, reason: out?.reason ?? 'engine refused to resume admission' }
      const appended = store.eventsSince(head, 1000000).find((event) => event.type === 'axio.dispatch.resumed')
      if (!appended) return { open: false, reason: 'engine resumed without recording axio.dispatch.resumed; refusing to acknowledge' }
      return { open: true, inFlight: engine.inFlightCount?.() ?? null, evidence: { eventSeq: appended.seq, eventType: appended.type, open: true, reason: reason ?? null } }
    },
  }
}

/** Runtime port over the worker and desktop handles this process owns.
 * @param {object options Runtime sources.
 * @param {Map<string, object>} options.handles Live worker handles keyed by handle id.
 * @param {Map<string, object>} [options.desktops] Live desktop handles keyed by handle id.
 * @param {(entry: object) => Promise<object>} options.terminate Terminate one worker handle.
 * @param {(entry: object) => Promise<object>} options.releaseDesktop Release one desktop handle.
 * @param {() => Promise<object>} options.awaitIdle Resolve once no owned work remains.
 * @returns {object|null} Runtime port, or null when this host owns no handles.
 */
export function createRuntimePort({ handles, desktops = new Map(), terminate, releaseDesktop, awaitIdle }) {
  if (!(handles instanceof Map) || typeof terminate !== 'function' || typeof awaitIdle !== 'function') return null
  const list = () => [...handles.values()].map((entry) => ({ handleId: entry.handleId, taskId: entry.taskId ?? null, kind: entry.kind ?? 'worker', owned: entry.owned !== false, alive: entry.alive !== false }))
  return {
    handles: async (taskId) => list().filter((entry) => taskId === undefined || entry.taskId === taskId),
    /** Inspect the previous worker for handoff proof; unknown state never proves stopped. */
    inspectWorker: async ({ taskId }) => {
      const entry = [...handles.values()].find((handle) => handle.taskId === taskId)
      if (!entry) return { state: 'stopped', evidence: { source: 'runtime', handleId: null, detail: 'no live handle is registered for this task' } }
      if (entry.alive !== false) return { state: 'running', handleId: entry.handleId, evidence: null }
      return { state: 'stopped', evidence: { source: 'runtime', handleId: entry.handleId, exitCode: entry.exitCode ?? null, exitedAt: entry.exitedAt ?? null } }
    },
    /** Stop only a handle this runtime owns, and only with observed exit evidence. */
    stop: async ({ handleId, taskId, fence, reason }) => {
      const entry = handles.get(handleId)
      if (!entry || entry.owned === false) return { stopped: false, reason: `handle ${handleId} is not owned by this runtime` }
      const out = await terminate(entry)
      if (out?.exited !== true) return { stopped: false, reason: out?.reason ?? `handle ${handleId} did not confirm exit` }
      return { stopped: true, evidence: { source: 'runtime.stop', handleId, taskId, fence, reason: reason ?? null, exitCode: out.exitCode ?? null, exitedAt: out.exitedAt ?? null, signal: out.signal ?? null } }
    },
    desktopHandles: async () => [...desktops.values()].map((entry) => ({ handleId: entry.handleId, owned: entry.owned !== false, alive: entry.alive !== false })),
    releaseDesktop: async ({ handleId, reason }) => {
      const entry = desktops.get(handleId)
      if (!entry || entry.owned === false) return { released: false, reason: `desktop handle ${handleId} is not owned by this runtime` }
      const out = await releaseDesktop(entry)
      if (out?.released !== true) return { released: false, reason: out?.reason ?? `desktop handle ${handleId} was not released` }
      return { released: true, evidence: { source: 'runtime.releaseDesktop', handleId, reason: reason ?? null, releasedAt: out.releasedAt ?? null } }
    },
    /** Wait for owned work to settle, then report what is still outstanding. */
    drain: async ({ timeoutMs }) => {
      const out = await awaitIdle({ timeoutMs })
      const live = [...handles.values()].filter((entry) => entry.alive !== false)
      return { drained: live.length === 0, pending: live.length, timedOut: out?.timedOut === true, waitedMs: out?.waitedMs ?? null }
    },
    /** Release every owned handle and name the ones that refused. */
    releaseOwned: async () => {
      const released = []
      const failed = []
      for (const entry of [...handles.values()]) {
        const out = await terminate(entry)
        if (out?.exited === true) { released.push(entry.handleId); handles.delete(entry.handleId) } else failed.push({ handleId: entry.handleId, reason: out?.reason ?? 'no exit evidence' })
      }
      for (const entry of [...desktops.values()]) {
        const out = await releaseDesktop(entry)
        if (out?.released === true) { released.push(entry.handleId); desktops.delete(entry.handleId) } else failed.push({ handleId: entry.handleId, reason: out?.reason ?? 'no release evidence' })
      }
      return { released, failed }
    },
  }
}

/** Session and checkpoint ports read from the canonical journal.
 * @param {object store Bridge store holding canonical events.
 * @param {() => boolean} isWorkerActive Whether a worker for a task is still alive.
 * @returns {{sessions: object, checkpoints: object}} Handoff-proof ports.
 */
export function createHandoffPorts(store, isWorkerActive) {
  return {
    sessions: {
      /** A task session is active exactly while a worker for it is alive. */
      inspect: async (taskId) => {
        const active = isWorkerActive(taskId) === true
        return { active, evidence: { source: 'runtime', taskId, active, inspectedAt: new Date().toISOString() } }
      },
    },
    checkpoints: {
      /** Reconciled means the journal already recorded a reconcile for this task. */
      latest: async (taskId) => {
        const reconciled = store.eventsSince(0, 1000000).filter((event) => event.taskId === taskId && event.type === 'axio.task.reconciled').at(-1) ?? null
        const task = store.getTask(taskId)
        if (!reconciled) {
          // A task that never started has nothing to reconcile; that is provably settled.
          if (task && ['accepted', 'blocked', 'done', 'failed'].includes(task.status)) {
            return { state: 'reconciled', evidence: { source: 'journal', taskId, status: task.status, detail: 'task holds no unfinished worker step' } }
          }
          return { state: 'pending', evidence: null }
        }
        return { state: 'reconciled', evidence: { source: 'journal', taskId, eventSeq: reconciled.seq, at: reconciled.at } }
      },
    },
  }
}

/** Assemble every runtime-owned port, or null per port this host cannot back.
 * @param {object options Host capability sources.
 * @returns {object} Ports to pass to mountCommandPlane.
 */
export function createHostPorts({ engine = null, store = null, handles = null, desktops = null, terminate = null, releaseDesktop = null, awaitIdle = null } = {}) {
  const runtime = handles && terminate && awaitIdle ? createRuntimePort({ handles, desktops: desktops ?? new Map(), terminate, releaseDesktop: releaseDesktop ?? (async () => ({ released: false, reason: 'desktop release is not supported by this host' })), awaitIdle }) : null
  const isWorkerActive = (taskId) => [...(handles?.values() ?? [])].some((entry) => entry.taskId === taskId && entry.alive !== false)
  const handoff = store ? createHandoffPorts(store, isWorkerActive) : { sessions: null, checkpoints: null }
  return {
    engine,
    admission: engine && store ? createAdmissionPort(engine, store) : null,
    runtime,
    sessions: handoff.sessions,
    checkpoints: handoff.checkpoints,
  }
}

/** How long a stop waits for a CLI agent or in-process loop to end before it reports failure. */
export const BYOA_STOP_TIMEOUT_MS = 15_000

/** Resolve with the promise's value, or with null once `ms` has passed. */
export function withinTime(promise, ms) {
  let timer
  const limit = new Promise((resolve) => { timer = setTimeout(() => resolve(null), ms) })
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer))
}

/** Runtime port over the bridge host's real workers: DSH workers, external CLI agents and in-process loops.
 *
 * Handles are derived from the executor's live child processes plus the journal,
 * never from a constant: a pid that has exited disappears from the handle list,
 * and stopping a handle reports exit only after the child actually exits.
 * @param {object options Runtime sources.
 * @param {object} store Bridge store (taskId → worker pid mapping).
 * @param {object|null} dshExecutor Executor owning real child processes.
 * @param {object|null} [engine] Engine holding the live CLI agent runs (`activeByoaHandles`) and in-process loops (`activeLoopRuns`).
 * @param {number} [byoaStopTimeoutMs] Longest wait for a stopped CLI agent or loop to end.
 * @returns {object|null} Runtime port, or null when no executor owns processes.
 */
export function createBridgeRuntimePort({ store, dshExecutor, engine = null, byoaStopTimeoutMs = BYOA_STOP_TIMEOUT_MS }) {
  if (!store || typeof store.getTask !== 'function') return null
  if (!dshExecutor || typeof dshExecutor.kill !== 'function' || typeof dshExecutor.isAlive !== 'function') return null

  const taskHandles = (taskId) => {
    const tasks = taskId === undefined ? store.state.tasks : store.state.tasks.filter((t) => t.taskId === taskId)
    const out = []
    for (const task of tasks) {
      const pid = task?.dsh?.pid
      if (!Number.isInteger(pid)) continue
      const alive = dshExecutor.isAlive(pid)
      out.push({ handleId: `dsh:${pid}`, taskId: task.taskId, kind: 'worker', owned: true, alive, pid, exitCode: task.dsh.exitCode ?? null })
    }
    return out
  }

  const byoaHandleId = (taskId, run) => `byoa:${taskId}:${run.attemptId}`
  const byoaHandles = (taskId) => [...(engine?.activeByoaHandles ?? [])]
    .filter(([id]) => taskId === undefined || id === taskId)
    .map(([id, run]) => ({ handleId: byoaHandleId(id, run), taskId: id, kind: 'worker', owned: true, alive: true, pid: run.handle?.pid ?? null, exitCode: null }))
  /** Cancel one CLI run and wait, within a bound, for its process to exit. */
  const stopByoa = async (taskId, reason) => {
    const exit = await withinTime(engine.cancelTask(taskId, { reason: reason ?? undefined }), byoaStopTimeoutMs)
    return exit?.ok === true && !engine.activeByoaHandles.has(taskId) ? exit : null
  }

  const loopHandles = (taskId) => [...(engine?.activeLoopRuns ?? [])]
    .filter(([id]) => taskId === undefined || id === taskId)
    .map(([id, run]) => ({ handleId: `loop:${id}:${run.attemptId}`, taskId: id, kind: 'worker', owned: true, alive: true, pid: null, exitCode: null }))
  /** End one in-process loop within the same bound; null when it is still running. */
  const stopLoop = (taskId) => withinTime(engine.stopLoopRun(taskId), byoaStopTimeoutMs)

  return {
    handles: async (taskId) => [...taskHandles(taskId), ...byoaHandles(taskId), ...loopHandles(taskId)],
    /** A worker is stopped only when its pid is gone or the executor observed exit. */
    inspectWorker: async ({ taskId }) => {
      const run = byoaHandles(taskId)[0] ?? loopHandles(taskId)[0]
      if (run) return { state: 'running', handleId: run.handleId, evidence: null }
      const task = store.getTask(taskId)
      const pid = task?.dsh?.pid
      if (!Number.isInteger(pid)) {
        // Hub tasks have no local worker process; nothing on this host can still write.
        return { state: 'stopped', evidence: { source: 'bridge-runtime', taskId, detail: 'no local worker process is registered for this task' } }
      }
      if (dshExecutor.isAlive(pid)) return { state: 'running', handleId: `dsh:${pid}`, evidence: null }
      return { state: 'stopped', evidence: { source: 'bridge-runtime', taskId, handleId: `dsh:${pid}`, pid, exitCode: task.dsh.exitCode ?? null, detail: 'worker pid is no longer alive' } }
    },
    /** Kill only a child this executor spawned, and only report exit after it exits. */
    stop: async ({ handleId, taskId, fence, reason }) => {
      const run = byoaHandles(taskId).find((entry) => entry.handleId === handleId)
      if (run) {
        const exit = await stopByoa(taskId, reason)
        if (!exit) return { stopped: false, reason: `CLI agent ${run.pid} did not exit within ${byoaStopTimeoutMs} ms` }
        return { stopped: true, evidence: { source: 'bridge-runtime.stop', handleId, taskId, fence: fence ?? null, reason: reason ?? null, pid: run.pid, exitCode: exit.exitCode, signal: exit.signal } }
      }
      if (loopHandles(taskId).some((entry) => entry.handleId === handleId)) {
        const end = await stopLoop(taskId)
        if (!end) return { stopped: false, reason: `the loop did not end within ${byoaStopTimeoutMs} ms` }
        if (end.stoppedBy !== 'cancelled') return { stopped: false, reason: `the loop had already ended (${end.stoppedBy ?? 'unknown'})` }
        return { stopped: true, evidence: { source: 'bridge-runtime.stop', handleId, taskId, fence: fence ?? null, reason: reason ?? null, runId: end.runId, stoppedBy: end.stoppedBy } }
      }
      const match = /^dsh:(\d+)$/.exec(String(handleId ?? ''))
      if (!match) return { stopped: false, reason: `handle ${handleId} is not a bridge-owned worker handle` }
      const pid = Number(match[1])
      const owned = taskHandles().some((entry) => entry.pid === pid)
      if (!owned) return { stopped: false, reason: `worker ${pid} was not spawned by this host` }
      const child = dshExecutor.children.get(pid)
      if (!child) return { stopped: false, reason: `worker ${pid} has already exited` }
      // Mark the task before signalling: the exit handler must see a supervised
      // stop and make it terminal instead of treating it as a crash to retry.
      const task = store.getTask(taskId)
      if (task) { task.supervisedStop = true; store.upsertTask(task) }
      const exit = await new Promise((resolve) => {
        child.once('exit', (code, signal) => resolve({ code, signal }))
        child.once('error', (error) => resolve({ error: String(error) }))
        dshExecutor.kill(pid)
      })
      if (!exit || (exit.code === undefined && exit.error === undefined && exit.signal === undefined)) {
        return { stopped: false, reason: `worker ${pid} did not report an exit` }
      }
      return { stopped: true, evidence: { source: 'bridge-runtime.stop', handleId, taskId: taskId ?? null, fence: fence ?? null, reason: reason ?? null, pid, exitCode: exit.code ?? null, signal: exit.signal ?? null } }
    },
    /** Nothing to wait on beyond live children: report what is still running. */
    drain: async () => {
      const live = [...taskHandles(), ...byoaHandles(), ...loopHandles()].filter((entry) => entry.alive === true)
      return { drained: live.length === 0, pending: live.length, timedOut: false }
    },
    /** Terminate every live child this executor owns, naming the ones that refused. */
    releaseOwned: async () => {
      const released = []
      const failed = []
      for (const entry of taskHandles()) {
        if (entry.alive !== true) { released.push(entry.handleId); continue }
        const child = dshExecutor.children.get(entry.pid)
        if (!child) { released.push(entry.handleId); continue }
        const exit = await new Promise((resolve) => { child.once('exit', (code, signal) => resolve({ code, signal })); child.once('error', (error) => resolve({ error: String(error) })); dshExecutor.kill(entry.pid) })
        if (exit && (exit.code !== undefined || exit.signal !== undefined || exit.error !== undefined)) released.push(entry.handleId)
        else failed.push({ handleId: entry.handleId, reason: 'no exit reported' })
      }
      await Promise.all(byoaHandles().map(async (entry) => {
        if (await stopByoa(entry.taskId, 'emergency stop')) released.push(entry.handleId)
        else failed.push({ handleId: entry.handleId, reason: `CLI agent ${entry.pid} did not exit within ${byoaStopTimeoutMs} ms` })
      }))
      await Promise.all(loopHandles().map(async (entry) => {
        if (await stopLoop(entry.taskId)) released.push(entry.handleId)
        else failed.push({ handleId: entry.handleId, reason: `the loop did not end within ${byoaStopTimeoutMs} ms` })
      }))
      return { released, failed }
    },
  }
}
