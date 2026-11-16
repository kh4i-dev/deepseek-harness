/** Reference ports over the existing bridge store (one canonical event log).
 *
 * The command plane never owns state. This adapter appends namespaced records to
 * the bridge's existing events.jsonl and folds them back when it needs receipts
 * or the current lease. The bridge store's SQLite writer lock keeps one writer.
 */
const LEASE_CLAIMED = 'axio.task.lease.claimed'
const LEASE_RENEWED = 'axio.task.lease.renewed'
const LEASE_RELEASED = 'axio.task.lease.released'
const COMMAND_ACCEPTED = 'axio.command.accepted'
const COMMAND_COMPLETED = 'axio.command.completed'

/** Proposed event vocabulary persisted in the existing canonical journal. */
export const BRIDGE_COMMAND_EVENTS = Object.freeze({
  LEASE_CLAIMED,
  LEASE_RENEWED,
  LEASE_RELEASED,
  COMMAND_ACCEPTED,
  COMMAND_COMPLETED,
})

function boundedResult(result, limit) {
  const text = JSON.stringify(result)
  if (text.length <= limit) return result
  return { ok: result?.ok === true, code: result?.code ?? 'UNKNOWN', reason: result?.reason ?? null, truncated: true, preview: text.slice(0, 1000) }
}

/** Build registry, lease and receipt ports over a loaded bridge store.
 * @param {{eventsSince: Function, getTask: Function, append: Function}} store Existing bridge store; the caller owns its writer lock.
 * @param {object} [options] Adapter options.
 * @param {(message: string) => void} [options.logger] Diagnostic logger.
 * @param {number} [options.maxEvents] Maximum journal events folded per read.
 * @param {number} [options.resultLimit] Maximum JSON size persisted for one result.
 * @returns {{registry: object, leases: object, receipts: object}} Ports for createCommandPlane.
 */
export function createBridgeStorePorts(store, { logger = () => {}, maxEvents = 1000000, resultLimit = 4000 } = {}) {
  if (!store || typeof store.eventsSince !== 'function' || typeof store.getTask !== 'function' || typeof store.append !== 'function') {
    throw new Error('bridge command ports require the existing bridge store (eventsSince/getTask/append)')
  }
  const events = () => store.eventsSince(0, maxEvents)

  function foldLeases() {
    const map = new Map()
    for (const event of events()) {
      const taskId = event?.taskId
      if (!taskId) continue
      const payload = event.payload ?? {}
      if (event.type === LEASE_CLAIMED) {
        const fence = Number(payload.fence)
        if (!Number.isSafeInteger(fence) || fence < 1) {
          logger(`bridge lease event ${event.seq} has an invalid fence; ignoring it`)
          continue
        }
        const current = map.get(taskId)
        if (current && fence <= current.fence) continue
        map.set(taskId, {
          taskId,
          fence,
          lease: {
            taskId,
            owner: payload.owner ?? null,
            fence,
            attempt: Number.isSafeInteger(payload.attempt) ? payload.attempt : 2,
            issuedAt: payload.issuedAt ?? event.at ?? null,
            expiresAt: Number.isFinite(payload.expiresAt) ? payload.expiresAt : 0,
            heartbeatAt: payload.heartbeatAt ?? payload.issuedAt ?? event.at ?? null,
          },
        })
      } else if (event.type === LEASE_RENEWED) {
        const record = map.get(taskId)
        if (!record || !record.lease || Number(payload.fence) !== record.fence) continue
        if (!Number.isFinite(payload.expiresAt)) continue
        record.lease = { ...record.lease, expiresAt: payload.expiresAt, heartbeatAt: payload.heartbeatAt ?? record.lease.heartbeatAt }
      } else if (event.type === LEASE_RELEASED) {
        const record = map.get(taskId)
        if (!record || Number(payload.fence) !== record.fence) continue
        record.lease = null
      }
    }
    return map
  }

  function foldReceipts() {
    const map = new Map()
    for (const event of events()) {
      const payload = event.payload ?? {}
      if (event.type === COMMAND_ACCEPTED && typeof payload.requestId === 'string') {
        if (map.has(payload.requestId)) continue
        map.set(payload.requestId, {
          requestId: payload.requestId,
          command: payload.command ?? null,
          fingerprint: payload.fingerprint ?? null,
          principal: payload.principal ?? null,
          at: payload.at ?? event.at ?? null,
          state: 'in_progress',
          result: null,
        })
      } else if (event.type === COMMAND_COMPLETED && typeof payload.requestId === 'string') {
        const record = map.get(payload.requestId)
        if (!record || record.state === 'done') continue
        record.state = 'done'
        record.result = payload.result ?? null
      }
    }
    return map
  }

  return {
    registry: {
      authoritative: true,
      getTask: async (taskId) => store.getTask(taskId),
    },
    leases: {
      get: async (taskId) => foldLeases().get(taskId) ?? { taskId, fence: 0, lease: null },
      /** Current command-plane leases for every task the journal knows. */
      all: async () => [...foldLeases().values()],
      put: async ({ taskId, lease }) => {
        store.append(LEASE_CLAIMED, { taskId, payload: { ...lease } })
      },
      renew: async ({ taskId, fence, expiresAt, heartbeatAt }) => {
        store.append(LEASE_RENEWED, { taskId, payload: { fence, expiresAt, heartbeatAt } })
      },
      clear: async ({ taskId, fence }) => {
        store.append(LEASE_RELEASED, { taskId, payload: { fence } })
      },
    },
    receipts: {
      durable: true,
      /** Journal head BEFORE this command's own receipt is appended; expectedSeq
       * compares against this so a command never trips on its own bookkeeping. */
      head: async () => store.eventSeq,
      claim: async ({ requestId, command, fingerprint, principal, at }) => {
        const existing = foldReceipts().get(requestId)
        if (existing) return { claimed: false, existing }
        store.append(COMMAND_ACCEPTED, { payload: { requestId, command, fingerprint, principal: principal ?? null, at } })
        return { claimed: true }
      },
      complete: async (requestId, result) => {
        const existing = foldReceipts().get(requestId)
        if (!existing) throw new Error(`command result for ${requestId} has no accepted receipt`)
        if (existing.state === 'done') return
        store.append(COMMAND_COMPLETED, { payload: { requestId, result: boundedResult(result, resultLimit) } })
      },
    },
  }
}
