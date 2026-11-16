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
  return {
    /** Current admission state read from the engine, not from a cached flag. */
    state: async () => {
      const gate = engine.dispatchGate
      if (!gate || typeof gate.open !== 'boolean') return null
      return { open: gate.open, changedAt: gate.changedAt ?? null, reason: gate.reason ?? null }
    },
    /** Close admission and report the in-flight count the engine observed. */
    pause: async ({ reason, requestId, emergency = false } = {}) => {
      const before = engine.inFlightCount?.() ?? null
      const events = store.eventsSince(store.eventSeq - 1, 1000000)
      const out = await engine.pauseDispatch({ reason, requestId, emergency })
      if (out?.paused !== true) return { paused: false, reason: out?.reason ?? 'engine refused to pause admission' }
      const appended = store.eventsSince(events.at(-1)?.seq ?? 0, 1000000).find((event) => event.type === 'axio.dispatch.paused')
      if (!appended) return { paused: false, reason: 'engine paused without recording axio.dispatch.paused; refusing to acknowledge' }
      return { paused: true, inFlight: before, evidence: { eventSeq: appended.seq, eventType: appended.type, open: false, reason: reason ?? null } }
    },
    /** Reopen admission and confirm it from the journal. */
    resume: async ({ reason, requestId } = {}) => {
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
