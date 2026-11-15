/** Lease ownership with a monotonic fencing token and heartbeat renewal.
 *
 * The port `leases` owns durability: it must persist the latest fence and lease
 * for a task even after release, so a new owner can never reuse an old fence.
 */
import { CommandCode, fail } from './codes.js'

const MIN_TTL_MS = 5000
const MAX_TTL_MS = 600000

/** Build the lease manager shared by every task command handler.
 * @param {object} options Lease manager options.
 * @param {{get: Function, put: Function, renew: Function, clear: Function}} options.leases Durable lease port.
 * @param {() => number} [options.clock] Monotonic wall-clock source.
 * @param {string} options.ownerId Identity of this command plane as the single writer.
 * @param {number} [options.defaultTtlMs] Default lease lifetime.
 * @returns {object} Lease manager with read/claim/verify/renew/release.
 */
export function createLeaseManager({ leases, clock = () => Date.now(), ownerId, defaultTtlMs = 60000 }) {
  if (!leases || typeof leases.get !== 'function' || typeof leases.put !== 'function' || typeof leases.renew !== 'function' || typeof leases.clear !== 'function') {
    throw new Error('lease manager requires a durable leases port with get/put/renew/clear')
  }
  if (typeof ownerId !== 'string' || ownerId.length < 3) throw new Error('lease manager requires an ownerId')
  const ttlOf = (value) => Math.min(MAX_TTL_MS, Math.max(MIN_TTL_MS, Number.isInteger(value) ? value : defaultTtlMs))

  async function read(taskId) {
    const record = await leases.get(taskId)
    if (record && typeof record === 'object') return { taskId, fence: Number(record.fence ?? 0), lease: record.lease ?? null }
    return { taskId, fence: 0, lease: null }
  }

  async function claim({ taskId, attempt, ttlMs, handoff, supersedeOwn = false }) {
    const record = await read(taskId)
    const now = clock()
    const current = record.lease
    if (current) {
      const live = current.expiresAt > now
      if (live && current.owner !== ownerId) {
        return fail(CommandCode.LEASE_HELD, `task ${taskId} already has a live write lease held by ${current.owner} (fence ${current.fence})`, { fence: current.fence, owner: current.owner })
      }
      if (live && current.owner === ownerId && !supersedeOwn) {
        return fail(CommandCode.LEASE_HELD, `task ${taskId} already has a live lease owned by this command plane; release it or wait for expiry`, { fence: current.fence })
      }
      if (handoff?.proven !== true) {
        return fail(CommandCode.HANDOFF_UNSAFE, `previous lease on ${taskId} is not proven stopped; reconcile worker, session and checkpoint before claiming ownership`, { fence: current.fence, owner: current.owner })
      }
    }
    const fence = record.fence + 1
    const lease = {
      taskId,
      owner: ownerId,
      fence,
      attempt: Number.isInteger(attempt) ? attempt : 1,
      issuedAt: new Date(now).toISOString(),
      expiresAt: now + ttlOf(ttlMs),
      heartbeatAt: new Date(now).toISOString(),
    }
    await leases.put({ taskId, lease })
    return { ok: true, lease }
  }

  async function verify({ taskId, fence }) {
    const record = await read(taskId)
    const lease = record.lease
    if (!lease) return fail(CommandCode.STALE_FENCE, `task ${taskId} has no active lease; a write command requires one`, { fence: record.fence })
    if (!Number.isInteger(fence) || fence !== lease.fence) return fail(CommandCode.STALE_FENCE, `expected fence ${fence} but the active lease is ${lease.fence}; a stale writer must reload ownership`, { fence: lease.fence })
    if (lease.owner !== ownerId) return fail(CommandCode.STALE_FENCE, `lease ${lease.fence} on ${taskId} is owned by ${lease.owner}`, { fence: lease.fence, owner: lease.owner })
    if (lease.expiresAt <= clock()) return fail(CommandCode.LEASE_EXPIRED, `lease ${lease.fence} on ${taskId} expired at ${new Date(lease.expiresAt).toISOString()}; renew before writing`, { fence: lease.fence })
    return { ok: true, lease }
  }

  async function renew({ taskId, fence, ttlMs }) {
    const verified = await verify({ taskId, fence })
    if (!verified.ok) return verified
    const now = clock()
    const expiresAt = now + ttlOf(ttlMs)
    const heartbeatAt = new Date(now).toISOString()
    await leases.renew({ taskId, fence, expiresAt, heartbeatAt })
    return { ok: true, lease: { ...verified.lease, expiresAt, heartbeatAt } }
  }

  async function release({ taskId, fence }) {
    const verified = await verify({ taskId, fence })
    if (!verified.ok) return verified
    await leases.clear({ taskId, fence })
    return { ok: true, fence }
  }

  return { read, claim, verify, renew, release }
}
