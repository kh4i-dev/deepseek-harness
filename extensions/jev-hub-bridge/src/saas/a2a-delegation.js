import crypto from 'node:crypto'

function a2aError(code, message) {
  const err = new Error(message)
  err.code = code
  return err
}

/**
 * Cross-tenant Agent-to-Agent (A2A) delegation broker enforcing explicit allow-lists,
 * tenant auth fences, idempotent requestIds, and dual-journal audit trails.
 */
export class A2ADelegationBroker {
  #allowList = new Set()
  #seenRequests = new Map()

  /** @param {{ tenantManager: import('./tenant-manager.js').TenantManager }} options */
  constructor({ tenantManager }) {
    this.tenantManager = tenantManager
  }

  #pairKey(fromTenantId, toTenantId) {
    return `${fromTenantId}->${toTenantId}`
  }

  /** Allow `fromTenantId` to delegate tasks to `toTenantId`. */
  allowDelegation(fromTenantId, toTenantId) {
    this.#allowList.add(this.#pairKey(fromTenantId, toTenantId))
  }

  /** Revoke delegation permission between two tenants. */
  revokeDelegation(fromTenantId, toTenantId) {
    this.#allowList.delete(this.#pairKey(fromTenantId, toTenantId))
  }

  /**
   * Delegate a task spec from `fromTenantId` (verified via `fromToken`) to `toTenantId`.
   * @param {object} input
   * @param {string} input.fromTenantId
   * @param {string} input.fromToken
   * @param {string} input.toTenantId
   * @param {object} input.taskSpec
   * @param {string} input.requestId
   */
  delegate({ fromTenantId, fromToken, toTenantId, taskSpec, requestId }) {
    if (typeof requestId !== 'string' || requestId.length === 0) {
      throw a2aError('A2A_INVALID_REQUEST', 'requestId is required')
    }
    const source = this.tenantManager.authorize(fromTenantId, fromToken)
    if (!this.#allowList.has(this.#pairKey(fromTenantId, toTenantId))) {
      throw a2aError('A2A_FORBIDDEN', `delegation from ${fromTenantId} to ${toTenantId} is not allowed`)
    }
    const target = this.tenantManager.getTenant(toTenantId)
    if (!target) throw a2aError('TENANT_NOT_FOUND', `target tenant not found: ${toTenantId}`)
    if (target.status !== 'active') throw a2aError('TENANT_SUSPENDED', `target tenant suspended: ${toTenantId}`)

    const dedupeKey = `${fromTenantId}:${requestId}`
    if (this.#seenRequests.has(dedupeKey)) {
      return { ...this.#seenRequests.get(dedupeKey), duplicate: true }
    }

    const delegationId = `a2a-${crypto.randomUUID()}`
    const safeSpec = {
      title: String(taskSpec?.title ?? 'delegated-task'),
      kind: String(taskSpec?.kind ?? 'a2a'),
      complexity: String(taskSpec?.complexity ?? 'focused'),
    }
    const auditPayload = {
      delegationId,
      requestId,
      fromTenantId,
      toTenantId,
      taskSpec: safeSpec,
    }
    const srcEv = source.store.append('axio.a2a.delegated', { payload: { ...auditPayload, direction: 'outbound' } })
    const dstEv = target.store.append('axio.a2a.delegated', { payload: { ...auditPayload, direction: 'inbound' } })

    const receipt = {
      ok: true,
      duplicate: false,
      delegationId,
      fromTenantId,
      toTenantId,
      auditSeq: { source: srcEv.seq, target: dstEv.seq },
    }
    this.#seenRequests.set(dedupeKey, receipt)
    return receipt
  }
}
