import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { BridgeStore } from '../store.js'

const TENANT_ID_RE = /^[a-z0-9][a-z0-9-_]{1,47}$/

function saasError(code, message) {
  const err = new Error(message)
  err.code = code
  return err
}

function constantTimeMatch(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false
  const bufA = Buffer.from(a, 'utf8')
  const bufB = Buffer.from(b, 'utf8')
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}

/**
 * Manage isolated per-tenant homes (`axio-home`, `dsh-home`, `work`), auth fences, and journals.
 */
export class TenantManager {
  #tokens = new Map()
  #tenants = new Map()

  /**
   * @param {object} options
   * @param {string} options.baseRoot Root directory hosting all isolated tenant homes.
   */
  constructor({ baseRoot }) {
    if (typeof baseRoot !== 'string' || baseRoot.length === 0) {
      throw saasError('INVALID_BASE_ROOT', 'baseRoot is required')
    }
    this.baseRoot = path.resolve(baseRoot)
    fs.mkdirSync(this.baseRoot, { recursive: true })
  }

  /**
   * Create and initialize an isolated tenant home with its own BridgeStore and auth token.
   * @param {object} input
   * @param {string} input.tenantId
   * @param {string} [input.name]
   * @param {object} [input.config]
   * @returns {{ tenantId: string, name: string, status: string, axioHome: string, dshHome: string, workDir: string, apiToken: string }}
   */
  createTenant({ tenantId, name = null, config = {} }) {
    if (typeof tenantId !== 'string' || !TENANT_ID_RE.test(tenantId)) {
      throw saasError('INVALID_TENANT_ID', 'tenantId must match ^[a-z0-9][a-z0-9-_]{1,47}$')
    }
    if (this.#tenants.has(tenantId)) {
      throw saasError('TENANT_EXISTS', `tenant already exists: ${tenantId}`)
    }
    const tenantRoot = path.resolve(this.baseRoot, tenantId)
    if (!tenantRoot.startsWith(this.baseRoot + path.sep)) {
      throw saasError('INVALID_TENANT_ID', 'tenant path escapes baseRoot')
    }
    const axioHome = path.join(tenantRoot, 'axio-home')
    const dshHome = path.join(tenantRoot, 'dsh-home')
    const workDir = path.join(tenantRoot, 'work')
    fs.mkdirSync(axioHome, { recursive: true })
    fs.mkdirSync(dshHome, { recursive: true })
    fs.mkdirSync(workDir, { recursive: true })

    const store = new BridgeStore(axioHome)
    store.load()
    store.acquireWriter()

    const apiToken = crypto.randomBytes(32).toString('hex')
    this.#tokens.set(tenantId, apiToken)
    const record = {
      tenantId,
      name: name ?? tenantId,
      status: 'active',
      suspendReason: null,
      createdAt: new Date().toISOString(),
      axioHome,
      dshHome,
      workDir,
      config: structuredClone(config ?? {}),
      store,
    }
    this.#tenants.set(tenantId, record)
    store.append('axio.tenant.created', {
      payload: { tenantId, name: record.name, axioHome, dshHome, workDir },
    })
    return {
      tenantId: record.tenantId,
      name: record.name,
      status: record.status,
      axioHome,
      dshHome,
      workDir,
      apiToken,
    }
  }

  /**
   * Authorize a caller token against a tenant and enforce active status.
   * @param {string} tenantId
   * @param {string} token
   * @returns {object} Public tenant handle.
   */
  authorize(tenantId, token) {
    const record = this.#tenants.get(tenantId)
    if (!record) throw saasError('TENANT_NOT_FOUND', `unknown tenant: ${String(tenantId)}`)
    const expected = this.#tokens.get(tenantId)
    if (!constantTimeMatch(token, expected)) {
      throw saasError('TENANT_UNAUTHORIZED', `unauthorized access to tenant ${tenantId}`)
    }
    if (record.status !== 'active') {
      throw saasError('TENANT_SUSPENDED', `tenant ${tenantId} is suspended`)
    }
    return this.getTenant(tenantId)
  }

  /** @param {string} tenantId */
  getTenant(tenantId) {
    const record = this.#tenants.get(tenantId)
    if (!record) return null
    return {
      tenantId: record.tenantId,
      name: record.name,
      status: record.status,
      suspendReason: record.suspendReason,
      createdAt: record.createdAt,
      axioHome: record.axioHome,
      dshHome: record.dshHome,
      workDir: record.workDir,
      store: record.store,
    }
  }

  /** @returns {Array<object>} */
  listTenants() {
    return [...this.#tenants.values()].map((r) => ({
      tenantId: r.tenantId,
      name: r.name,
      status: r.status,
      suspendReason: r.suspendReason,
      createdAt: r.createdAt,
      axioHome: r.axioHome,
      dshHome: r.dshHome,
      workDir: r.workDir,
      eventSeq: r.store.eventSeq,
    }))
  }

  /**
   * Suspend an active tenant, blocking future authorized operations.
   * @param {string} tenantId
   * @param {string} [reason]
   */
  suspendTenant(tenantId, reason = 'operator suspended') {
    const record = this.#tenants.get(tenantId)
    if (!record) throw saasError('TENANT_NOT_FOUND', `unknown tenant: ${String(tenantId)}`)
    record.status = 'suspended'
    record.suspendReason = String(reason)
    record.store.append('axio.tenant.suspended', { payload: { tenantId, reason: record.suspendReason } })
    return this.getTenant(tenantId)
  }

  /** @param {string} tenantId */
  resumeTenant(tenantId) {
    const record = this.#tenants.get(tenantId)
    if (!record) throw saasError('TENANT_NOT_FOUND', `unknown tenant: ${String(tenantId)}`)
    record.status = 'active'
    record.suspendReason = null
    record.store.append('axio.tenant.resumed', { payload: { tenantId } })
    return this.getTenant(tenantId)
  }

  /**
   * Export canonical journal events for a tenant.
   * @param {string} tenantId
   * @param {number} [sinceSeq]
   * @param {number} [limit]
   */
  exportTenantJournal(tenantId, sinceSeq = 0, limit = 10000) {
    const record = this.#tenants.get(tenantId)
    if (!record) throw saasError('TENANT_NOT_FOUND', `unknown tenant: ${String(tenantId)}`)
    return record.store.eventsSince(sinceSeq, limit)
  }

  /** Release all tenant BridgeStore writer locks. */
  closeAll() {
    for (const record of this.#tenants.values()) {
      record.store.close()
    }
  }
}
