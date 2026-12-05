import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { TenantManager } from '../src/saas/tenant-manager.js'
import { TenantModelRouter } from '../src/saas/tenant-router.js'
import { normalizeChatResponse, invokeOpenAICompatible } from '../src/saas/llm-provider-parity.js'
import { summarizeTenantUsage, toOtelMetricsPayload, dispatchBillingWebhook } from '../src/saas/usage-metering.js'
import { createAdminApiHandler } from '../src/saas/admin-api.js'

test('G4-5: LLM provider parity normalizes Hub and NIM/OpenAI formats identically and retries 429', async () => {
  const openaiShape = normalizeChatResponse({
    id: 'resp-1',
    model: 'z-ai/glm-5.3-flash',
    choices: [{
      finish_reason: 'tool_calls',
      message: {
        content: null,
        tool_calls: [{ id: 'c1', type: 'function', function: { name: 'fs_write', arguments: '{"file_path":"a.txt"}' } }],
      },
    }],
    usage: { prompt_tokens: 10, completion_tokens: 15, total_tokens: 25 },
  })
  const hubShape = normalizeChatResponse({
    id: 'resp-1',
    model: 'z-ai/glm-5.3-flash',
    finishReason: 'tool_calls',
    message: {
      content: null,
      tool_calls: [{ id: 'c1', type: 'function', name: 'fs_write', arguments: { file_path: 'a.txt' } }],
    },
    usage: { promptTokens: 10, completionTokens: 15 },
  })
  assert.deepEqual(openaiShape, hubShape)

  let calls = 0
  const fetchImpl = async () => {
    calls += 1
    if (calls === 1) return { status: 429, ok: false }
    return {
      status: 200,
      ok: true,
      async json() {
        return {
          id: 'ok-2',
          model: 'm1',
          choices: [{ finish_reason: 'stop', message: { content: 'done' } }],
          usage: { total_tokens: 42 },
        }
      },
    }
  }
  const result = await invokeOpenAICompatible({
    fetchImpl,
    baseUrl: 'https://nim.local/v1',
    apiKey: 'k',
    model: 'm1',
    messages: [{ role: 'user', content: 'hi' }],
    retryDelayMs: 1,
  })
  assert.equal(calls, 2)
  assert.equal(result.content, 'done')
  assert.equal(result.usage.totalTokens, 42)

  await assert.rejects(
    () => invokeOpenAICompatible({
      fetchImpl: async () => ({ status: 400, ok: false }),
      baseUrl: 'https://nim.local/v1',
      apiKey: 'k',
      model: 'm1',
      messages: [],
    }),
    (err) => err.code === 'LLM_CLIENT_ERROR',
  )
})

test('G4-6: usage metering computes token totals, OTel metrics, and billing webhook payload', async () => {
  const events = [
    { seq: 1, type: 'axio.tenant.created', payload: {} },
    { seq: 2, type: 'axio.task.budget.used', taskId: 't1', payload: { usedTokens: 120 } },
    { seq: 3, type: 'axio.task.budget.used', taskId: 't1', payload: { usedTokens: 30 } },
    { seq: 4, type: 'axio.task.budget.used', taskId: 't2', payload: { usedTokens: 50 } },
    { seq: 5, type: 'axio.task.budget.blocked', taskId: 't3', payload: { enforced: 'budget-exhausted' } },
  ]
  const summary = summarizeTenantUsage(events, 'tenant-acme')
  assert.equal(summary.totalTokens, 200)
  assert.equal(summary.measuredTasks, 2)
  assert.equal(summary.blockedTasks, 1)
  assert.equal(summary.byTask.t1, 150)
  assert.equal(summary.byTask.t2, 50)

  const otel = toOtelMetricsPayload(summary)
  assert.equal(otel.resourceMetrics[0].scopeMetrics[0].metrics[0].sum.dataPoints[0].asInt, '200')

  const delivered = []
  const hook = await dispatchBillingWebhook({
    summary,
    webhookFn: async (payload) => { delivered.push(payload); return { accepted: true } },
  })
  assert.equal(hook.ok, true)
  assert.equal(hook.idempotencyKey, 'billing:tenant-acme:1:5')
  assert.equal(delivered[0].totalTokens, 200)
})

test('G4-7: Admin/Ops API enforces bearer auth, manages tenants, exports journal/usage, and redacts keys', async (t) => {
  const baseRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-g4-admin-'))
  const tenantManager = new TenantManager({ baseRoot })
  const tenantRouter = new TenantModelRouter()
  const adminToken = 'admin-secret-token-xyz'
  t.after(() => {
    tenantManager.closeAll()
    fs.rmSync(baseRoot, { recursive: true, force: true })
  })

  const handle = createAdminApiHandler({ tenantManager, tenantRouter, adminToken })
  const authHeader = { authorization: `Bearer ${adminToken}` }

  const unauth = await handle({ method: 'GET', pathname: '/admin/tenants', headers: {} })
  assert.equal(unauth.status, 401)

  const created = await handle({
    method: 'POST',
    pathname: '/admin/tenants',
    headers: authHeader,
    body: { tenantId: 'acme-corp', name: 'Acme Corp' },
  })
  assert.equal(created.status, 201)

  const tenant = tenantManager.getTenant('acme-corp')
  tenant.store.append('axio.task.budget.used', { goalId: 'g1', taskId: 't1', payload: { usedTokens: 77 } })

  const cfgPut = await handle({
    method: 'PUT',
    pathname: '/admin/tenants/acme-corp/config',
    headers: authHeader,
    body: { provider: 'nvidia-nim', model: 'z-ai/glm-5.3-flash', apiKey: 'nvapi-super-secret' },
  })
  assert.equal(cfgPut.status, 200)
  assert.equal(cfgPut.body.config.hasApiKey, true)
  assert.equal(JSON.stringify(cfgPut.body).includes('nvapi-super-secret'), false)

  const cfgGet = await handle({ method: 'GET', pathname: '/admin/tenants/acme-corp/config', headers: authHeader })
  assert.equal(cfgGet.status, 200)
  assert.equal(JSON.stringify(cfgGet.body).includes('nvapi-super-secret'), false)

  const usageRes = await handle({ method: 'GET', pathname: '/admin/tenants/acme-corp/usage', headers: authHeader })
  assert.equal(usageRes.status, 200)
  assert.equal(usageRes.body.summary.totalTokens, 77)

  const journalRes = await handle({ method: 'GET', pathname: '/admin/tenants/acme-corp/journal', headers: authHeader })
  assert.equal(journalRes.status, 200)
  assert.equal(journalRes.body.events.length, 2)

  const susp = await handle({ method: 'POST', pathname: '/admin/tenants/acme-corp/suspend', headers: authHeader, body: { reason: 'audit' } })
  assert.equal(susp.body.tenant.status, 'suspended')
  const res = await handle({ method: 'POST', pathname: '/admin/tenants/acme-corp/resume', headers: authHeader })
  assert.equal(res.body.tenant.status, 'active')
})
