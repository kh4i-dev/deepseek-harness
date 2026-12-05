import crypto from 'node:crypto'
import { summarizeTenantUsage, toOtelMetricsPayload } from './usage-metering.js'

function verifyBearer(headers, adminToken) {
  if (typeof adminToken !== 'string' || adminToken.length === 0) return false
  const raw = headers?.authorization ?? headers?.Authorization ?? ''
  if (typeof raw !== 'string' || !raw.startsWith('Bearer ')) return false
  const supplied = raw.slice(7)
  const a = Buffer.from(supplied, 'utf8')
  const b = Buffer.from(adminToken, 'utf8')
  if (a.length !== b.length) return false
  return crypto.timingSafeEqual(a, b)
}

function json(status, body) {
  return { status, body }
}

/**
 * Create an Admin/Ops HTTP handler for multi-tenant management, journal export, usage, and routing config.
 * @param {object} options
 * @param {import('./tenant-manager.js').TenantManager} options.tenantManager
 * @param {import('./tenant-router.js').TenantModelRouter} options.tenantRouter
 * @param {string} options.adminToken
 */
export function createAdminApiHandler({ tenantManager, tenantRouter, adminToken }) {
  return async function handleAdmin({ method, pathname, headers = {}, body = {} }) {
    if (!verifyBearer(headers, adminToken)) {
      return json(401, { ok: false, code: 'UNAUTHORIZED', error: 'invalid or missing admin bearer token' })
    }

    if (method === 'GET' && pathname === '/admin/tenants') {
      return json(200, { ok: true, tenants: tenantManager.listTenants() })
    }

    if (method === 'POST' && pathname === '/admin/tenants') {
      try {
        const created = tenantManager.createTenant({
          tenantId: body.tenantId,
          name: body.name,
          config: body.config,
        })
        return json(201, { ok: true, tenant: created })
      } catch (error) {
        const status = error.code === 'TENANT_EXISTS' ? 409 : 422
        return json(status, { ok: false, code: error.code ?? 'INVALID_TENANT', error: error.message })
      }
    }

    const match = pathname.match(/^\/admin\/tenants\/([^/]+)\/(suspend|resume|journal|usage|config)$/)
    if (!match) {
      return json(404, { ok: false, code: 'NOT_FOUND', error: 'unknown admin route' })
    }
    const [, tenantId, action] = match
    const existing = tenantManager.getTenant(tenantId)
    if (!existing) {
      return json(404, { ok: false, code: 'TENANT_NOT_FOUND', error: `unknown tenant: ${tenantId}` })
    }

    if (method === 'POST' && action === 'suspend') {
      const updated = tenantManager.suspendTenant(tenantId, body.reason ?? 'operator suspended')
      return json(200, { ok: true, tenant: { tenantId: updated.tenantId, status: updated.status, suspendReason: updated.suspendReason } })
    }
    if (method === 'POST' && action === 'resume') {
      const updated = tenantManager.resumeTenant(tenantId)
      return json(200, { ok: true, tenant: { tenantId: updated.tenantId, status: updated.status } })
    }
    if (method === 'GET' && action === 'journal') {
      const events = tenantManager.exportTenantJournal(tenantId)
      return json(200, { ok: true, tenantId, events })
    }
    if (method === 'GET' && action === 'usage') {
      const events = tenantManager.exportTenantJournal(tenantId)
      const summary = summarizeTenantUsage(events, tenantId)
      return json(200, { ok: true, summary, otel: toOtelMetricsPayload(summary) })
    }
    if (method === 'PUT' && action === 'config') {
      try {
        const cfg = tenantRouter.configureTenant(tenantId, body)
        return json(200, { ok: true, config: cfg })
      } catch (error) {
        return json(422, { ok: false, code: error.code ?? 'INVALID_CONFIG', error: error.message })
      }
    }
    if (method === 'GET' && action === 'config') {
      return json(200, { ok: true, config: tenantRouter.describeTenantConfig(tenantId) })
    }

    return json(405, { ok: false, code: 'METHOD_NOT_ALLOWED', error: `unsupported ${method} on ${pathname}` })
  }
}
