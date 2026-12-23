// axio-core-adapter.js — Pha 2: adapter MỘT CHIỀU axioren-orchestrator → axio-core.
// Bridge gọi vào axio-core/index.js; axio-core KHÔNG BAO GIỜ import ngược lại
// (gate: axio-core/test/boundary.test.js cấm mọi import ra ngoài axio-core).
// 4 file lõi axio-core/src KHÔNG bị sửa ở pha này — toàn bộ wiring/ánh xạ event nằm ở đây.
import { ContextFs, createHttpProvider, runLoop } from '../../../../axio-core/index.js'
import { abortable } from '../abortable.js'
import { readEventsFile } from '../store.js'
import { resolveModelKey } from '../model-key.js'
import { DEFAULT_TOOL_TIMEOUT_MAX_MS } from './cli-capability.js'

export const AXIO_CORE_EXECUTOR_ID = 'axio-core'
export const AXIO_CORE_EVENT_PREFIX = 'axio.core.'

/** Đọc hard-cap timeout fail-loud (cùng khuôn AXIO_TOOL_TIMEOUT_MAX_MS của cli-capability). */
function readTimeoutCap(maxTimeoutMs, env) {
  if (maxTimeoutMs !== undefined) {
    if (!Number.isInteger(maxTimeoutMs) || maxTimeoutMs <= 0) throw new Error(`maxTimeoutMs phải là số nguyên dương (ms), nhận được: ${String(maxTimeoutMs)}`)
    return maxTimeoutMs
  }
  const raw = env?.AXIO_TOOL_TIMEOUT_MAX_MS
  if (raw === undefined || raw === '') return DEFAULT_TOOL_TIMEOUT_MAX_MS
  const n = Number(raw)
  if (!Number.isInteger(n) || n <= 0) throw new Error(`AXIO_TOOL_TIMEOUT_MAX_MS không hợp lệ: ${JSON.stringify(raw)} (cần số nguyên dương ms)`)
  return n
}

/** Provider thật cho axio-core từ env NIM (giống dispatcher; không bao giờ log key). */
export function buildAxioCoreProvider(env = process.env) {
  const apiKey = resolveModelKey(env)
  if (apiKey === null) return null
  const model = env.AXIO_CORE_MODEL ?? env.AXIO_DISPATCHER_MODEL ?? 'z-ai/glm-5.3-flash'
  const provider = createHttpProvider({ baseUrl: env.AXIO_CORE_BASE_URL ?? 'https://integrate.api.nvidia.com/v1', apiKey, model })
  provider.providerName = 'nim-openai-compatible'
  return provider
}

/**
 * Adapter nối engine vào axio-core. 2 mode:
 * - 'direct': chạy thẳng trên cwd đích, không worktree/lease ceremony (engine tự bỏ qua
 *   alloc worktree khi task.spec.axioMode === 'direct'). Vẫn bơm maxTimeoutMs + grantCheck.
 * - 'orchestrated': chạy trong worktree của task, emit map vào engine.ev (single writer),
 *   heartbeat R5 lease bằng 1 timer duy nhất (dọn trong finally — 0 timer leak), replay
 *   idempotent từ journal (completedStepIds) nạp vào ctxFs trước khi chạy.
 */
export function createAxioCoreAdapter({ engine, provider = null, env = process.env, maxTimeoutMs, log = () => {} } = {}) {
  const cap = readTimeoutCap(maxTimeoutMs, env)
  const active = new Map() // taskId → AbortController of the running loop
  const adapter = {
    id: AXIO_CORE_EXECUTOR_ID,
    available: provider != null,
    maxTimeoutMs: cap,
    modelIdentity: provider?.model ? { model: provider.model, provider: provider.providerName ?? 'axio-core/http-openai-compatible' } : null,
    /** Gom completedStepIds/planWakes đã ghi trong journal của engine cho 1 plan — replay idempotent. */
    replayedSteps(task, planId) {
      const events = engine?.store?.eventsPath ? readEventsFile(engine.store.eventsPath) : []
      const completedStepIds = []
      let planWakes = 0
      for (const e of events) {
        if (e?.taskId !== task.taskId) continue
        if (e.type === `${AXIO_CORE_EVENT_PREFIX}plan.step.pass` && e.payload?.planId === planId && typeof e.payload?.stepId === 'string') completedStepIds.push(e.payload.stepId)
        if (e.type === `${AXIO_CORE_EVENT_PREFIX}plan.step.fail` && e.payload?.planId === planId) planWakes += 1
      }
      return { completedStepIds, planWakes }
    },
    /** Stop a run at its model call: a waiting call is dropped, a running tool finishes first. */
    requestCancel(taskId) {
      const controller = active.get(taskId)
      if (!controller) return { requested: false, reason: `no active axio-core run for task ${String(taskId)}` }
      controller.abort(Object.assign(new Error('cancelled by operator'), { code: 'cancelled' }))
      return { requested: true }
    },
    /**
     * Chạy 1 task qua axio-core. Trả { ok, stoppedBy, stats, output, elapsedMs, runId, mode, planId, error }.
     * @param {object} task task của engine (đọc goalId/taskId/spec/lease).
     * @param {object} opts { runId, cwd, mode='orchestrated'|'direct', prompt, stubProvider, spawnImpl }
     */
    async execute(task, { runId, cwd, mode = 'orchestrated', prompt, stubProvider, spawnImpl } = {}) {
      const prov = stubProvider ?? provider
      if (!prov) return { ok: false, stoppedBy: 'executor-unavailable', error: 'axio-core không có provider (thiếu NIM key) — không faux', stats: null, elapsedMs: 0, runId: runId ?? null, mode, planId: null }
      const planId = task.spec?.runPlanId ?? `axio-core-${task.taskId}`
      const ctxFs = ContextFs.forRun(cwd, runId ?? `run-${Date.now()}`)
      // Replay idempotent: nạp state từ journal engine vào ctxFs TRƯỚC khi chạy để
      // run_plan bỏ qua các bước đã PASS (không chạy trùng side-effect sau crash/restart).
      const replay = adapter.replayedSteps(task, planId)
      if (replay.completedStepIds.length > 0 || replay.planWakes > 0) {
        ctxFs.writeState({ planId, memoKey: task.spec?.memoKey ?? null, completedStepIds: replay.completedStepIds, planWakes: replay.planWakes })
      }
      // Ánh xạ event của axio-core vào single-writer engine.ev (journal/SSE/projection chung).
      const emit = (type, payload) => engine.ev(`${AXIO_CORE_EVENT_PREFIX}${type}`, { goalId: task.goalId, taskId: task.taskId, payload: { runId, mode, ...(payload ?? {}) } })
      // loop.llm.turn / tool.* đã được runLoop emit trực tiếp — wrap chỉ emit thêm plan.* (tránh trùng journal).
      const origAppend = ctxFs.appendEvent.bind(ctxFs)
      ctxFs.appendEvent = (type, payload) => { origAppend(type, payload); if (type.startsWith('plan.')) emit(type, payload) }
      // R5 heartbeat: CHỈ 1 timer, chỉ ở orchestrated; dọn trong finally (0 timer leak).
      let hbTimer = null
      if (mode === 'orchestrated') {
        const ttl = engine.taskLeaseTtlMs ?? 120000
        hbTimer = setInterval(() => { engine.heartbeatTaskLease(task) }, Math.max(500, Math.floor(ttl / 3)))
        if (Array.isArray(engine.timers)) engine.timers.push(hbTimer)
      }
      // grantCheck fail-closed: axio-core validate timeoutMs TRƯỚC grant; adapter chỉ journal.
      const grantCheck = (kind, ms) => { emit('grant', { kind, timeoutMs: ms }) }
      const t0 = Date.now()
      const controller = new AbortController()
      active.set(task.taskId, controller)
      // runLoop checks the signal between turns only; this also drops a model call that is waiting.
      const stoppable = Object.assign(Object.create(prov), {
        complete: (input) => abortable(prov.complete({ ...input, signal: controller.signal }), controller.signal),
      })
      try {
        const res = await runLoop({
          provider: stoppable,
          signal: controller.signal,
          prompt: prompt ?? task.spec?.prompt ?? task.spec?.description ?? task.name,
          cwd, ctxFs, runId: runId ?? `run-${Date.now()}`, runRoot: cwd,
          emit, grantCheck, maxTimeoutMs: cap, spawnImpl,
          requireExecution: mode === 'orchestrated', // fail-closed: cấm kết thúc bằng text thuần khi 0 hành động PASS
          ...(task.spec?.memoKey ? { memoKey: task.spec.memoKey } : {}), // auto-hit SavedPlan ở kho chung .axio/plans/
          ...(Number.isInteger(task.spec?.maxTurns) ? { maxTurns: task.spec.maxTurns } : {}),
          ...(Number.isInteger(task.spec?.maxPlanWakes) ? { maxPlanWakes: task.spec.maxPlanWakes } : {}),
        })
        // The loop can still end as done when the stop arrives during its last call or a saved plan.
        if (controller.signal.aborted) {
          return { ok: false, stoppedBy: 'cancelled', stats: res.stats, output: res.output ?? null, messages: res.messages ?? null, elapsedMs: Date.now() - t0, runId, mode, planId }
        }
        const isProviderFailure = res.status !== 'done' && (res.reason === 'provider-timeout' || Boolean(res.error))
        return {
          ok: res.status === 'done',
          stoppedBy: res.status === 'done' ? 'done' : (res.reason ?? 'blocked'),
          ...(res.error ? { error: res.error } : {}),
          ...(res.reason === 'provider-timeout' ? { requestTimeoutMs: res.requestTimeoutMs, providerElapsedMs: res.elapsedMs } : {}),
          stats: isProviderFailure ? null : res.stats, output: res.output ?? null, messages: res.messages ?? null, elapsedMs: Date.now() - t0, runId, mode, planId,
        }
      } catch (error) {
        // Provider timeout fail-closed: stoppedBy 'provider-timeout' (engine blocked, không retry mù).
        const isTimeout = error?.code === 'provider-timeout'
        return { ok: false, stoppedBy: isTimeout ? 'provider-timeout' : 'executor-error', error: String(error?.message ?? error).slice(0, 300), ...(isTimeout ? { requestTimeoutMs: error.requestTimeoutMs, providerElapsedMs: error.elapsedMs } : {}), stats: null, elapsedMs: Date.now() - t0, runId, mode, planId }
      } finally {
        active.delete(task.taskId)
        if (hbTimer) {
          clearInterval(hbTimer)
          if (Array.isArray(engine.timers)) {
            const i = engine.timers.indexOf(hbTimer)
            if (i >= 0) engine.timers.splice(i, 1)
          }
        }
      }
    },
  }
  log(`axio-core adapter created: available=${adapter.available} maxTimeoutMs=${cap}`)
  return adapter
}
