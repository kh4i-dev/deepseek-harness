/** In-memory ports for command-plane tests. Durability is simulated, never claimed. */
export function createFakes({ admissionOpen = true, executorAvailable = true } = {}) {
  const now = { value: Date.parse('2026-11-15T00:00:00.000Z') }
  const calls = { engine: [], runtime: [], admission: [], adapters: [] }
  const tasks = new Map([
    ['t1', { taskId: 't1', goalId: 'g1', name: 'build', executor: 'dsh-agent-loop', status: 'accepted', attempts: 0 }],
    ['t2', { taskId: 't2', goalId: 'g1', name: 'review', executor: null, status: 'accepted', attempts: 0 }],
  ])
  const leaseRecords = new Map()
  const receipts = new Map()
  const admissionState = { open: admissionOpen }
  const runtimeState = {
    worker: { state: 'stopped', evidence: { how: 'exit', at: '2026-11-15T00:00:00.000Z' } },
    handles: [{ handleId: 'worker:w-1', owned: true }],
    desktopHandles: [{ handleId: 'desktop:d-1', owned: true }],
    drained: { drained: true, pending: 0 },
    releaseOwned: { released: ['worker:w-1'], failed: [] },
  }
  const ports = {
    registry: {
      authoritative: true,
      getTask: async (taskId) => tasks.get(taskId) ?? null,
    },
    leases: {
      get: async (taskId) => leaseRecords.get(taskId) ?? { taskId, fence: 0, lease: null },
      put: async ({ taskId, lease }) => {
        leaseRecords.set(taskId, { taskId, fence: lease.fence, lease: { ...lease } })
      },
      renew: async ({ taskId, fence, expiresAt, heartbeatAt }) => {
        const record = leaseRecords.get(taskId)
        if (!record || record.fence !== fence || !record.lease) return
        record.lease = { ...record.lease, expiresAt, heartbeatAt }
      },
      clear: async ({ taskId, fence }) => {
        const record = leaseRecords.get(taskId)
        if (record && record.fence === fence) leaseRecords.set(taskId, { taskId, fence, lease: null })
      },
    },
    receipts: {
      durable: true,
      claim: async (record) => {
        const existing = receipts.get(record.requestId)
        if (existing) return { claimed: false, existing }
        receipts.set(record.requestId, { ...record, state: 'in_progress', result: null })
        return { claimed: true }
      },
      complete: async (requestId, result) => {
        const record = receipts.get(requestId)
        if (!record) throw new Error('missing accepted receipt')
        record.state = 'done'
        record.result = result
      },
    },
    adapters: {
      capability: async (executor) => {
        calls.adapters.push(executor)
        return executor === 'dsh-agent-loop' && executorAvailable ? { available: true, id: executor } : { available: false, id: executor }
      },
    },
    engine: {
      assign: async (input) => {
        calls.engine.push(['assign', input])
        return { accepted: true, evidence: { adapter: 'fake', at: '2026-11-15T00:00:00.000Z' } }
      },
      reassign: async (input) => {
        calls.engine.push(['reassign', input])
        return { accepted: true, evidence: { adapter: 'fake', at: '2026-11-15T00:00:00.000Z' } }
      },
      resume: async (input) => {
        calls.engine.push(['resume', input])
        return { accepted: true, evidence: { adapter: 'fake', at: '2026-11-15T00:00:00.000Z' } }
      },
      stop: async (input) => {
        calls.engine.push(['stop', input])
        return { stopped: true, evidence: { loop: 'stopped', at: '2026-11-15T00:00:00.000Z' } }
      },
    },
    admission: {
      state: async () => ({ open: admissionState.open }),
      pause: async (input) => {
        calls.admission.push(['pause', input])
        admissionState.open = false
        return { paused: true, inFlight: 0, evidence: { closedAt: '2026-11-15T00:00:00.000Z' } }
      },
      resume: async (input) => {
        calls.admission.push(['resume', input])
        admissionState.open = true
        return { open: true, inFlight: 0, evidence: { openedAt: '2026-11-15T00:00:00.000Z' } }
      },
    },
    runtime: {
      handles: async () => runtimeState.handles,
      inspectWorker: async () => runtimeState.worker,
      stop: async (input) => {
        calls.runtime.push(['stop', input])
        return { stopped: true, evidence: { signal: 'runtime-handle', at: '2026-11-15T00:00:00.000Z' } }
      },
      desktopHandles: async () => runtimeState.desktopHandles,
      releaseDesktop: async (input) => {
        calls.runtime.push(['releaseDesktop', input])
        return { released: true, evidence: { at: '2026-11-15T00:00:00.000Z' } }
      },
      drain: async () => runtimeState.drained,
      releaseOwned: async () => runtimeState.releaseOwned,
    },
    sessions: {
      inspect: async () => ({ active: false, evidence: { closedAt: '2026-11-15T00:00:00.000Z' } }),
    },
    checkpoints: {
      latest: async () => ({ state: 'reconciled', evidence: { sha256: 'a'.repeat(64) } }),
    },
  }
  return { now, calls, tasks, leaseRecords, receipts, admissionState, runtimeState, ports }
}
