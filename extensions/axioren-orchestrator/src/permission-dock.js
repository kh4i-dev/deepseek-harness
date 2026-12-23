/**
 * Unified Permission Dock: normalizes DSH approval interactions and Bridge
 * permission/sandbox/CLI-grant state into a single deterministic schema.
 */

export const PERMISSION_DOCK_VERSION = 1

/**
 * Derive current `sandbox.full-access` state from canonical journal events.
 * @param {Array<object>} events
 * @returns {{ enabled: boolean, reason: string|null, updatedAt: string|null, by: string|null, requestId: string|null, seq: number|null }}
 */
export function deriveFullAccessState(events) {
  let latest = null
  for (const event of Array.isArray(events) ? events : []) {
    if (!event || event.type !== 'axio.sandbox.full_access.toggled') continue
    if (latest === null || (event.seq ?? 0) >= (latest.seq ?? 0)) latest = event
  }
  if (!latest) {
    return { enabled: false, reason: null, updatedAt: null, by: null, requestId: null, seq: null }
  }
  const p = latest.payload ?? {}
  return {
    enabled: p.enabled === true,
    reason: p.reason ?? null,
    updatedAt: latest.at ?? p.at ?? null,
    by: p.by ?? null,
    requestId: p.requestId ?? null,
    seq: latest.seq ?? null,
  }
}

function normalizeDshApproval(item, index) {
  if (!item || typeof item !== 'object') return null
  const id = String(item.id ?? item.requestKey ?? item.callId ?? `dsh-approval-${index}`)
  const status = String(item.status ?? 'pending')
  const title = String(item.title ?? item.toolName ?? (item.subject?.name ? `Approval: ${item.subject.name}` : 'DSH approval request'))
  const summary = item.description ?? item.command ?? (item.toolName ? `tool ${item.toolName}` : 'Pending DSH approval')
  return {
    id: id.startsWith('dsh:') ? id : `dsh:${id}`,
    source: 'dsh',
    kind: String(item.kind ?? 'conversation.approval'),
    status,
    title,
    detail: {
      summary: String(summary),
      callId: item.callId ?? null,
      requestKey: item.requestKey ?? null,
      sessionId: item.sessionId ?? item.conversationId ?? null,
      toolName: item.toolName ?? null,
      command: item.command ?? null,
      subject: item.subject ?? null,
    },
    createdAt: item.createdAt ?? item.at ?? null,
    actions: Array.isArray(item.actions)
      ? item.actions
      : (status === 'pending' ? ['allow', 'reject'] : []),
  }
}

function normalizeBridgePermissionEvent(event) {
  if (!event || event.type !== 'axio.task.permission.blocked') return null
  const p = event.payload ?? {}
  const taskId = event.taskId ?? p.taskId ?? 'unknown'
  const seq = event.seq ?? 0
  const violations = Array.isArray(p.violations) ? p.violations : []
  return {
    id: `bridge:perm:${taskId}:${seq}`,
    source: 'bridge',
    kind: 'task.permission.blocked',
    status: 'blocked',
    title: `Permission blocked for task ${taskId}`,
    detail: {
      summary: `mode=${p.mode ?? 'unknown'} · decision=${p.decision ?? 'deny'}${violations.length ? ` · ${violations.length} violation(s)` : ''}`,
      taskId: event.taskId ?? p.taskId ?? null,
      goalId: event.goalId ?? null,
      seq: event.seq ?? null,
      mode: p.mode ?? null,
      decision: p.decision ?? null,
      violations,
      sideEffectBlocked: p.sideEffectBlocked === true,
    },
    createdAt: event.at ?? null,
    actions: ['inspect', 'toggle-full-access'],
  }
}

function normalizeCliAuditEvents(auditEvents) {
  const byGrant = new Map()
  const standalone = []

  for (let i = 0; i < auditEvents.length; i += 1) {
    const ev = auditEvents[i]
    if (!ev || typeof ev !== 'object') continue
    const p = ev.payload && typeof ev.payload === 'object' ? ev.payload : ev
    const type = ev.type ?? p.type ?? null
    if (!type) continue

    if (type === 'restricted.executed') {
      standalone.push({
        id: `bridge:restricted:${ev.seq ?? i}`,
        source: 'bridge',
        kind: 'cli.restricted',
        status: p.ok === true ? 'executed' : 'failed',
        title: `Restricted CLI (${p.containment ?? 'os-acl'})`,
        detail: {
          summary: `${p.executable ?? 'cli'} · sandboxed=${p.sandboxed === true} · exitCode=${p.exitCode ?? 'unknown'}`,
          accessMode: p.accessMode ?? 'restricted',
          sandboxed: p.sandboxed === true,
          containment: p.containment ?? null,
          executable: p.executable ?? null,
          cwd: p.cwd ?? null,
          workspaceDir: p.workspaceDir ?? null,
          exitCode: p.exitCode ?? null,
        },
        createdAt: ev.at ?? p.at ?? null,
        actions: [],
      })
      continue
    }

    if (type.startsWith('privileged.') || type.startsWith('axio.cli.grant.')) {
      const grantId = p.grantId ?? p.id ?? null
      const key = grantId ? `grant:${grantId}` : `anon:${ev.seq ?? i}`
      const existing = byGrant.get(key) ?? {
        id: grantId ? `bridge:grant:${grantId}` : `bridge:grant:${ev.seq ?? i}`,
        source: 'bridge',
        kind: 'cli.grant',
        status: 'pending',
        title: grantId ? `CLI grant ${grantId}` : 'CLI full-access grant',
        detail: {
          summary: '',
          grantId,
          owner: p.owner ?? null,
          accessMode: p.accessMode ?? 'full-access',
          sandboxed: p.sandboxed === true,
          commandSha256: p.commandSha256 ?? null,
          pid: p.pid ?? null,
          exitCode: p.exitCode ?? null,
          timedOut: p.timedOut === true,
        },
        createdAt: ev.at ?? p.at ?? null,
        actions: [],
      }

      if (type === 'privileged.authorized' || type === 'axio.cli.grant.authorized') {
        existing.status = existing.status === 'executed' ? 'executed' : 'approved'
        existing.detail.owner = p.owner ?? existing.detail.owner
        existing.detail.commandSha256 = p.commandSha256 ?? existing.detail.commandSha256
      } else if (type === 'privileged.started' || type === 'axio.cli.grant.started') {
        existing.status = existing.status === 'executed' ? 'executed' : 'active'
        existing.detail.pid = p.pid ?? existing.detail.pid
      } else if (type === 'privileged.finished' || type === 'axio.cli.grant.finished') {
        existing.status = p.timedOut ? 'timed_out' : 'executed'
        existing.detail.pid = p.pid ?? existing.detail.pid
        existing.detail.exitCode = p.exitCode ?? existing.detail.exitCode
        existing.detail.timedOut = p.timedOut === true
      }

      existing.detail.summary = `mode=${existing.detail.accessMode}${existing.detail.owner ? ` · owner=${existing.detail.owner}` : ''}${existing.detail.exitCode != null ? ` · exitCode=${existing.detail.exitCode}` : ''}`
      byGrant.set(key, existing)
    }
  }

  return [...byGrant.values(), ...standalone]
}

/**
 * Build the unified Permission Dock model from DSH approvals, Bridge events,
 * CLI capability audit records, and current `sandbox.full-access` state.
 * @param {object} [params]
 * @param {Array<object>} [params.bridgeEvents]
 * @param {Array<object>} [params.dshApprovals]
 * @param {{ enabled?: boolean, reason?: string|null, updatedAt?: string|null, by?: string|null, requestId?: string|null }} [params.fullAccess]
 * @param {Array<object>} [params.auditEvents]
 */
export function buildUnifiedPermissionDock({
  bridgeEvents = [],
  dshApprovals = [],
  fullAccess = null,
  auditEvents = [],
} = {}) {
  const events = Array.isArray(bridgeEvents) ? bridgeEvents : []
  const derivedFullAccess = deriveFullAccessState(events)
  const effectiveFullAccess = fullAccess && typeof fullAccess === 'object'
    ? {
        enabled: fullAccess.enabled === true,
        reason: fullAccess.reason ?? derivedFullAccess.reason ?? null,
        updatedAt: fullAccess.updatedAt ?? fullAccess.at ?? derivedFullAccess.updatedAt ?? null,
        by: fullAccess.by ?? derivedFullAccess.by ?? null,
        requestId: fullAccess.requestId ?? derivedFullAccess.requestId ?? null,
      }
    : derivedFullAccess

  const items = []

  for (let i = 0; i < (Array.isArray(dshApprovals) ? dshApprovals.length : 0); i += 1) {
    const normalized = normalizeDshApproval(dshApprovals[i], i)
    if (normalized) items.push(normalized)
  }

  for (const ev of events) {
    const perm = normalizeBridgePermissionEvent(ev)
    if (perm) items.push(perm)
  }

  const combinedAudit = [
    ...events.filter((e) => e && typeof e.type === 'string' && (e.type.startsWith('axio.cli.grant.') || e.type.startsWith('privileged.') || e.type === 'restricted.executed')),
    ...(Array.isArray(auditEvents) ? auditEvents : []),
  ]
  items.push(...normalizeCliAuditEvents(combinedAudit))

  items.push({
    id: 'bridge:sandbox:full-access',
    source: 'bridge',
    kind: 'sandbox.full-access',
    status: effectiveFullAccess.enabled ? 'active' : 'inactive',
    title: effectiveFullAccess.enabled ? 'Sandbox full access enabled' : 'Sandbox full access disabled (restricted)',
    detail: {
      summary: effectiveFullAccess.enabled
        ? `enabled${effectiveFullAccess.reason ? ` — ${effectiveFullAccess.reason}` : ''}`
        : 'default restricted containment mode',
      enabled: effectiveFullAccess.enabled,
      reason: effectiveFullAccess.reason,
      by: effectiveFullAccess.by,
      requestId: effectiveFullAccess.requestId,
      updatedAt: effectiveFullAccess.updatedAt,
    },
    createdAt: effectiveFullAccess.updatedAt,
    actions: [effectiveFullAccess.enabled ? 'disable-full-access' : 'enable-full-access'],
  })

  return {
    version: PERMISSION_DOCK_VERSION,
    fullAccess: effectiveFullAccess,
    items,
    summary: {
      total: items.length,
      pending: items.filter((i) => i.status === 'pending').length,
      blocked: items.filter((i) => i.status === 'blocked').length,
      active: items.filter((i) => i.status === 'active').length,
      bySource: {
        dsh: items.filter((i) => i.source === 'dsh').length,
        bridge: items.filter((i) => i.source === 'bridge').length,
      },
      fullAccessEnabled: effectiveFullAccess.enabled,
    },
  }
}
