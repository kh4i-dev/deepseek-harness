/**
 * Fold canonical journal events into per-tenant token usage and billing summaries.
 * @param {Array<object>} events
 * @param {string} tenantId
 */
export function summarizeTenantUsage(events, tenantId) {
  let totalTokens = 0
  let blockedTasks = 0
  let fromSeq = null
  let toSeq = null
  const byTask = {}

  for (const ev of Array.isArray(events) ? events : []) {
    if (Number.isFinite(ev?.seq)) {
      fromSeq = fromSeq === null ? ev.seq : Math.min(fromSeq, ev.seq)
      toSeq = toSeq === null ? ev.seq : Math.max(toSeq, ev.seq)
    }
    if (ev?.type === 'axio.task.budget.used') {
      const used = ev.payload?.usedTokens
      if (typeof used === 'number' && Number.isFinite(used) && used >= 0) {
        totalTokens += used
        const taskKey = ev.taskId ?? 'unknown'
        byTask[taskKey] = (byTask[taskKey] ?? 0) + used
      }
    } else if (ev?.type === 'axio.task.budget.blocked') {
      blockedTasks += 1
    }
  }

  return {
    tenantId,
    totalTokens,
    measuredTasks: Object.keys(byTask).length,
    blockedTasks,
    byTask,
    fromSeq,
    toSeq,
  }
}

/**
 * Convert a tenant usage summary into an OTel metrics JSON payload.
 * @param {ReturnType<typeof summarizeTenantUsage>} summary
 */
export function toOtelMetricsPayload(summary) {
  return {
    resourceMetrics: [{
      resource: {
        attributes: [{ key: 'axio.tenant.id', value: { stringValue: String(summary.tenantId) } }],
      },
      scopeMetrics: [{
        scope: { name: 'axio.saas.metering', version: '1.0.0' },
        metrics: [
          {
            name: 'axio.tokens.used',
            unit: 'tokens',
            sum: {
              isMonotonic: true,
              dataPoints: [{ asInt: String(summary.totalTokens), attributes: [{ key: 'tenantId', value: summary.tenantId }] }],
            },
          },
          {
            name: 'axio.budget.blocked_tasks',
            unit: 'tasks',
            sum: {
              isMonotonic: true,
              dataPoints: [{ asInt: String(summary.blockedTasks), attributes: [{ key: 'tenantId', value: summary.tenantId }] }],
            },
          },
        ],
      }],
    }],
  }
}

/**
 * Dispatch a billing webhook payload with idempotencyKey protection against duplicate delivery.
 * @param {object} options
 * @param {ReturnType<typeof summarizeTenantUsage>} options.summary
 * @param {Function} options.webhookFn
 * @param {string} [options.idempotencyKey]
 */
export async function dispatchBillingWebhook({ summary, webhookFn, idempotencyKey = null }) {
  if (typeof webhookFn !== 'function') throw new TypeError('webhookFn must be a function')
  const key = idempotencyKey ?? `billing:${summary.tenantId}:${summary.fromSeq ?? 0}:${summary.toSeq ?? 0}`
  const payload = {
    idempotencyKey: key,
    tenantId: summary.tenantId,
    totalTokens: summary.totalTokens,
    measuredTasks: summary.measuredTasks,
    blockedTasks: summary.blockedTasks,
    byTask: summary.byTask,
    fromSeq: summary.fromSeq,
    toSeq: summary.toSeq,
  }
  const result = await webhookFn(payload)
  return { ok: true, idempotencyKey: key, result: result ?? null }
}
