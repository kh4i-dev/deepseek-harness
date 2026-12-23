// routes.js — Bridge route handler, MỘT NGUỒN cho loopback server (driver,
// Bearer token) và same-origin webServer route (UI, Peer cookie). Test dùng
// CÙNG factory này qua createBridgeHttpServer — route thật, không bản sao.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { buildOrchestrationProjection } from './projection.js'
import { buildOrchestrationViews, buildGraphV2, eventsUpto } from './orchestration-views.js'
import { HTTP_STATUS_BY_CODE, supervisorPrincipal } from './command-plane/host-mount.js'
import { ADAPTER_IDS, UnknownAdapterError, adapterDisabledState, describeAdapter, probeAdapter } from './adapter-registry.js'
import { buildUnifiedPermissionDock, deriveFullAccessState } from './permission-dock.js'
import { planGoalWithModel } from './goal-planner.js'
import { cliPlannerCall } from './executors/cli-planner.js'
import { openCooldowns } from './executors/model-quota.js'
import { routePlannedModelsWithJev } from './jev-router.js'
import { NimClient } from './nim-client.js'
import { isGitRepository } from './workspace-allocator.js'

// Chosen by measurement on 2026-12-19: 8/8 usable plans in 2-11 s. The dispatcher's fast fallback
// model returned broken JSON, merged independent items, or invented parts in half of its plans.
const FAST_NVIDIA_PLANNER_MODEL = 'qwen/qwen4-35b-a3b'
// Planner fail-fast: 1 attempt voi timeout rieng (AXIO_PLANNER_TIMEOUT_MS) — planner
// phai tra loi trong ngan sach handler cua /goal + /plan (AXIO_GOAL_HANDLER_TIMEOUT_MS
// trong http-server.js), retry 3 lan chi lam caller cho ma khong nhan duoc loi.
const PLANNER_TIMEOUT_MS = Number(process.env.AXIO_PLANNER_TIMEOUT_MS ?? 90_000)
const SLOW_PLANNER_MODELS = new Set([
  'minimaxai/minimax-m3.1-flash',
  'mistralai/mistral-large-4-1t-a52b',
])

export function resolvePlannerNim(engine, requestedModel) {
  const baseNim = engine?.dispatcher?.nim ?? null
  if (!baseNim) return null
  const modelId = typeof requestedModel === 'string' ? requestedModel.trim() : ''
  const isByoa = modelId.startsWith('byoa:')
  const isSlowOrEmpty = !modelId || isByoa || SLOW_PLANNER_MODELS.has(modelId)
  const isNvidiaBase = typeof baseNim.baseUrl === 'string' && baseNim.baseUrl.includes('nvidia.com')

  let targetModel = modelId
  if (isSlowOrEmpty) {
    if (!isNvidiaBase) return baseNim
    targetModel = FAST_NVIDIA_PLANNER_MODEL
  }

  if (!targetModel || targetModel === baseNim.model) return baseNim
  return new NimClient({
    apiKey: baseNim.apiKey,
    baseUrl: baseNim.baseUrl,
    model: targetModel,
    timeoutMs: baseNim.timeoutMs,
    maxRetries: 0,
    maxConcurrent: baseNim.maxConcurrent,
    circuitThreshold: baseNim.circuitThreshold,
  })
}

/**
 * Plan with NIM; when it is missing, rate limited or returns no usable plan, let the CLI agent named by
 * `plannerFallback` (or by a `byoa:` `plannerModel`) plan in the time left of the same budget.
 * @param {object|null} engine Bridge engine with the NIM client and the executor registry.
 * @param {object} body `/plan` or `/goal` request body.
 * @param {object} [seams] See `planWithNim`.
 * @returns {ReturnType<typeof planGoalWithModel>}
 */
export async function planRequestedGoal(engine, body, seams = {}) {
  const { plan = planGoalWithModel, budgetMs = PLANNER_TIMEOUT_MS, now = Date.now, fetchImpl = fetch } = seams
  const deadline = now() + budgetMs
  const ref = [body.plannerFallback, body.plannerModel].find((r) => typeof r === 'string' && r.trim().startsWith('byoa:'))?.trim()
  const callModel = ref
    ? cliPlannerCall({
        executors: engine?.executors,
        ref,
        isDisabled: (id) => engine?.adapterState?.get(id)?.disabled === true,
        planDir: path.join(engine?.dirs?.workRoot ?? os.tmpdir(), 'axio-cli-planner'),
        timeoutMs: () => deadline - now(),
      })
    : null
  const finalize = (planned) => planned?.ok && Array.isArray(planned.parts)
    ? routePlannedModelsWithJev(planned, {
        goalText: body.text,
        pool: resolvePlannerAvailableModels(body),
        allowsModel: (agent, model) => {
          const adapter = engine?.executors?.get?.(agent)
          return adapter?.allowsModel?.(model ?? adapter.defaultModel) !== false
        },
        env: engine?.env ?? process.env,
        log: (message) => engine?.log?.(message),
        fetchImpl,
      })
    : planned
  // A CLI starts slower than a NIM call, so it keeps two thirds of the budget.
  const first = await planWithNim(engine, body, { plan, now, budgetMs: callModel ? Math.round(budgetMs / 3) : budgetMs })
  if (first.ok || !callModel || deadline - now() <= 0) return finalize(first)
  const second = await plan({ ...plannerRequest(engine, body), callModel })
  return finalize(second.ok ? second : { ...first, error: `${first.error}; ${second.error}` })
}

function plannerRequest(engine, body) {
  const workDir = typeof body.cwd === 'string' && body.cwd.trim()
    ? body.cwd.trim()
    : (typeof body.projectDir === 'string' && body.projectDir.trim() ? body.projectDir.trim() : (engine?.dirs?.dshWork ?? null))
  return {
    text: body.text,
    workDir,
    availableModels: resolvePlannerAvailableModels(body),
    maxParts: Number.isInteger(body.maxParts) && body.maxParts > 0 ? body.maxParts : 6,
  }
}

/**
 * Plan with the operator's model; when it times out or returns no usable plan, try the fast model
 * once inside the same time budget, so the caller still gets an answer before the handler deadline.
 * @param {object|null} engine Bridge engine whose NIM client supplies the key and base URL.
 * @param {object} body `/plan` or `/goal` request body.
 * @param {object} [seams]
 * @param {typeof planGoalWithModel} [seams.plan] Planner call; tests replace it.
 * @param {number} [seams.budgetMs] Total time for all planner attempts, including a dependency repair retry.
 * @param {() => number} [seams.now] Clock used to enforce the shared budget; tests replace it.
 * @returns {ReturnType<typeof planGoalWithModel>}
 */
async function planWithNim(engine, body, { plan, budgetMs, now }) {
  const request = plannerRequest(engine, body)
  const nim = resolvePlannerNim(engine, body.plannerModel)
  const fallback = resolvePlannerNim(engine, null)
  const startedAt = now()
  const deadline = startedAt + budgetMs
  const timeLeft = () => deadline - now()
  const retryDependency = (first) => {
    const left = timeLeft()
    if (left <= 0) {
      return { ...first, error: `${first.error} (no time left in the ${budgetMs}ms planner budget to retry)` }
    }
    return plan({ ...request, nim, plannerTimeoutMs: Math.max(1, left), repairReason: first.error })
  }
  if (!nim || nim.model === fallback?.model) {
    const first = await plan({ ...request, nim, plannerTimeoutMs: budgetMs })
    if (first.ok || !first.dependencyError) return first
    return retryDependency(first)
  }
  const first = await plan({ ...request, nim, plannerTimeoutMs: Math.round(budgetMs * 2 / 3) })
  if (first.ok) return first
  if (first.dependencyError) return retryDependency(first)
  const second = await plan({ ...request, nim: fallback, plannerTimeoutMs: Math.max(1, timeLeft()) })
  return second.ok ? second : { ...first, error: `${nim.model}: ${first.error}; ${fallback.model}: ${second.error}` }
}

function resolvePlannerAvailableModels(body) {
  if (Array.isArray(body?.models) && body.models.length > 0) return body.models
  const plannerModel = typeof body?.plannerModel === 'string' ? body.plannerModel.trim() : ''
  return plannerModel.startsWith('byoa:') ? [plannerModel] : []
}

/**
 * NimClient cho một lượt Direct chat với model người vận hành chọn. Khác đường
 * planner: model yêu cầu dùng NGUYÊN VĂN (không thay bằng fast fallback) — model
 * hỏng sẽ trả lỗi inline cho UI (spec UI-P6 §3.2). Client tạo theo request,
 * `maxConcurrent: 1`: lượt chat là tương tác đơn, tuần tự; không chia sẻ circuit
 * state với đường dispatcher/reviewer.
 * @param {object|null} engine Bridge engine (cần `dispatcher.nim` làm nguồn key/baseUrl).
 * @param {string} modelId Model đã trim, không rỗng.
 * @returns {object|null} NimClient sẵn sàng gọi, hoặc null khi chưa cấu hình NIM.
 */
function resolveChatNim(engine, modelId) {
  const baseNim = engine?.dispatcher?.nim ?? null
  if (!baseNim) return null
  if (modelId === baseNim.model) return baseNim
  return new NimClient({
    apiKey: baseNim.apiKey,
    baseUrl: baseNim.baseUrl,
    model: modelId,
    timeoutMs: baseNim.timeoutMs,
    maxRetries: baseNim.maxRetries,
    maxConcurrent: 1,
    circuitThreshold: baseNim.circuitThreshold,
  })
}

/**
 * Same-origin SSE stream handler for `/axio-bridge/stream?since=<seq>`.
 * Emits initial catch-up events, live journal events via `store.onEvent`, and keeps alive every 15s.
 */
export function handleSseStream({ req, res, query, store }) {
  const sinceRaw = query?.get?.('since') ?? req?.headers?.['last-event-id'] ?? '0'
  const since = Math.max(0, Number.isFinite(Number(sinceRaw)) ? Number(sinceRaw) : 0)
  res.writeHead(200, {
    'content-type': 'text/event-stream; charset=utf-8',
    'cache-control': 'no-cache, no-transform',
    connection: 'keep-alive',
    'x-accel-buffering': 'no',
  })
  const initEvents = store.eventsSince(since, 5000)
  const initHeadSeq = initEvents.length >= 5000 ? (initEvents.at(-1)?.seq ?? since) : store.eventSeq
  const initPayload = {
    headSeq: initHeadSeq,
    events: initEvents,
  }
  if (!res.writableEnded && !res.destroyed) {
    try {
      res.write(`id: ${initHeadSeq}\nevent: init\ndata: ${JSON.stringify(initPayload)}\n\n`)
    } catch { /* socket closed concurrently */ }
  }
  const off = store.onEvent((ev) => {
    if (res.writableEnded || res.destroyed) return
    try {
      res.write(`id: ${ev.seq}\nevent: journal\ndata: ${JSON.stringify(ev)}\n\n`)
    } catch { /* socket closed concurrently */ }
  })
  const heartbeat = setInterval(() => {
    if (res.writableEnded || res.destroyed) return
    try { res.write(': ping\n\n') } catch { /* socket closed concurrently */ }
  }, 15_000)
  heartbeat.unref?.()
  let closed = false
  const cleanup = () => {
    if (closed) return
    closed = true
    clearInterval(heartbeat)
    try { off?.() } catch { /* ignore */ }
  }
  req?.on?.('close', cleanup)
  req?.on?.('error', cleanup)
  res?.on?.('close', cleanup)
  res?.on?.('error', cleanup)
  return cleanup
}

const BYOA_META = {
  'claude-code': { kind: 'byoa-cli', displayName: 'Claude Code', description: 'Claude Code CLI (BYOA subprocess adapter)' },
  codex: { kind: 'byoa-cli', displayName: 'Codex CLI', description: 'OpenAI Codex CLI (BYOA subprocess adapter)' },
  opencode: { kind: 'byoa-cli', displayName: 'OpenCode CLI', description: 'OpenCode CLI (BYOA subprocess adapter)' },
  'gemini-cli': { kind: 'byoa-cli', displayName: 'Gemini CLI', description: 'Gemini CLI (BYOA subprocess adapter)' },
  antigravity: { kind: 'byoa-cli', displayName: 'Antigravity (agy)', description: 'Google Antigravity CLI (BYOA subprocess adapter)' },
}

async function listAdaptersWithProbes(engine, events) {
  const disabledState = adapterDisabledState(events)
  const registryAdapters = typeof engine?.executors?.list === 'function' ? engine.executors.list() : []
  const described = typeof engine?.describeAdapters === 'function' ? engine.describeAdapters() : []
  const byId = new Map()

  for (const item of described) {
    if (item?.id) byId.set(item.id, item)
  }

  const allIds = [...new Set([...ADAPTER_IDS, ...byId.keys(), ...registryAdapters.map((a) => a.id)])]
  const out = []

  for (const id of allIds) {
    const regAdapter = typeof engine?.executors?.get === 'function' ? engine.executors.get(id) : null
    const disabledMeta = disabledState.get(id) ?? null
    const disabled = disabledMeta?.disabled === true
    let base = byId.get(id)
    if (!base) {
      const executor = id === 'dsh-agent-loop'
        ? engine?.dsh ?? null
        : id === 'axio-dispatcher'
          ? engine?.dispatcher ?? null
          : regAdapter
      base = describeAdapter({ id, executor, disabled, disabledMeta })
      if (BYOA_META[id]) {
        base = {
          ...base,
          kind: base.kind === 'unknown' ? BYOA_META[id].kind : base.kind,
          displayName: base.displayName === id ? (regAdapter?.label ?? BYOA_META[id].displayName) : base.displayName,
          description: base.description ?? BYOA_META[id].description,
          binary: regAdapter?.binary ?? null,
        }
      }
    }

    let probe
    try {
      probe = typeof engine?.adapterProbe === 'function'
        ? await engine.adapterProbe(id)
        : await probeAdapter(engine ?? {}, id)
    } catch (error) {
      if (error instanceof UnknownAdapterError && regAdapter && typeof regAdapter.detect === 'function') {
        const measuredAt = new Date().toISOString()
        try {
          const detected = await regAdapter.detect()
          probe = detected?.available === true
            ? {
                ok: true,
                state: 'HEALTHY',
                source: 'byoa.detect()',
                detail: detected.version ? `${detected.version}${detected.binaryPath ? ` (${detected.binaryPath})` : ''}` : (detected.binaryPath ?? 'detected'),
                version: detected.version ?? null,
                binaryPath: detected.binaryPath ?? null,
                measuredAt,
              }
            : {
                ok: false,
                state: 'OFFLINE',
                source: 'byoa.detect()',
                detail: detected?.reason ?? 'CLI binary not found',
                version: null,
                binaryPath: null,
                measuredAt,
              }
        } catch (detectErr) {
          probe = {
            ok: false,
            state: 'OFFLINE',
            source: 'byoa.detect()',
            detail: String(detectErr?.message ?? detectErr).slice(0, 200),
            version: null,
            binaryPath: null,
            measuredAt,
          }
        }
      } else {
        probe = {
          ok: false,
          state: regAdapter ? 'OFFLINE' : 'UNSUPPORTED',
          source: 'adapter-registry',
          detail: String(error?.message ?? error).slice(0, 200),
          measuredAt: new Date().toISOString(),
        }
      }
    }

    out.push({
      ...base,
      disabled,
      disabledReason: disabled ? disabledMeta?.reason ?? base.disabledReason ?? null : null,
      disabledAt: disabled ? disabledMeta?.at ?? base.disabledAt ?? null : null,
      probe,
      availability: probe,
      version: probe?.version ?? base.version ?? null,
      binaryPath: probe?.binaryPath ?? base.binaryPath ?? null,
    })
  }

  return out
}

/**
 * @param {object} o
 * @param {object} o.store BridgeStore instance giữ writer lock của host này.
 * @param {object} o.engine BridgeEngine của host (single writer).
 * @param {object|null} o.commandPlane Command plane mounted trên store/engine.
 * @param {string} o.instanceId Identity của host instance (evidence/surface).
 * @param {Function|null} [o.surfaceExtras] Optional async callback returning extra command surface fields.
 * @param {Function|null} [o.getDshApprovals] Optional callback returning pending DSH approval interactions.
 * @returns {(ctx: { method: string, pathname: string, query: URLSearchParams, body: object, sameOrigin?: boolean }) => Promise<{ status: number, body: object }>} Route handler.
 */
function probeDirectoryGit(dirPath) {
  const isGit = isGitRepository(dirPath)
  let branch = null
  if (isGit) {
    try {
      const out = execFileSync('git', ['-C', dirPath, 'rev-parse', '--abbrev-ref', 'HEAD'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      }).trim()
      branch = out && out !== 'HEAD' ? out : null
    } catch {
      branch = null
    }
  }
  return { isGit, branch }
}

function listFsRoots() {
  if (process.platform !== 'win32') return ['/']
  const roots = []
  for (let code = 67; code <= 90; code += 1) {
    const drive = `${String.fromCharCode(code)}:\\`
    try {
      if (fs.existsSync(drive)) roots.push(drive)
    } catch { /* unavailable drive */ }
  }
  return roots
}

const BROWSE_SKIP = new Set(['.git', 'node_modules', '$RECYCLE.BIN', 'System Volume Information'])

function pathKey(dir) {
  const resolved = path.resolve(dir)
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved
}

function buildProjectsPayload(engine, listHostWorkspaces) {
  const active = typeof engine?.getProjectInfo === 'function'
    ? engine.getProjectInfo()
    : {
        path: path.resolve(engine?.dirs?.dshWork ?? process.cwd()),
        name: path.basename(engine?.dirs?.dshWork ?? process.cwd()),
        ...probeDirectoryGit(engine?.dirs?.dshWork ?? process.cwd()),
        workspaceMode: engine?.workspaceMode ?? 'shared',
        maxWorkers: engine?.maxWorkers ?? 2,
      }
  const activeNorm = pathKey(active.path)
  const rawList = typeof listHostWorkspaces === 'function' ? listHostWorkspaces() : []
  const seen = new Set()
  const workspaces = []
  const pushEntry = (entry) => {
    if (!entry?.path) return
    const resolved = path.resolve(entry.path)
    const key = pathKey(resolved)
    if (seen.has(key)) return
    seen.add(key)
    const exists = fs.existsSync(resolved)
    const git = exists ? probeDirectoryGit(resolved) : { isGit: false, branch: null }
    workspaces.push({
      id: entry.id ?? null,
      title: entry.title || path.basename(resolved) || resolved,
      path: resolved,
      exists,
      isGit: git.isGit,
      branch: git.branch,
      active: key === activeNorm,
    })
  }
  pushEntry({ id: null, title: active.name, path: active.path })
  for (const w of rawList) pushEntry(w)
  for (const g of engine?.store?.state?.goals ?? []) {
    if (typeof g?.projectDir === 'string' && g.projectDir.trim() && fs.existsSync(g.projectDir)) {
      pushEntry({ id: null, path: g.projectDir })
    }
  }
  return { ok: true, active, workspaces, cwd: process.cwd() }
}

function syncRequestedProjectDir(engine, body) {
  const rawDir = typeof body?.cwd === 'string' && body.cwd.trim()
    ? body.cwd.trim()
    : (typeof body?.projectDir === 'string' && body.projectDir.trim() ? body.projectDir.trim() : null)
  if (!rawDir || typeof engine?.setProject !== 'function') return { ok: true }
  const reqMode = typeof body?.workspaceMode === 'string' ? body.workspaceMode : 'auto'
  const current = engine?.dirs?.dshWork
  const currentMode = engine?.workspaceMode ?? 'auto'
  if (
    current
    && pathKey(current) === pathKey(rawDir)
    && (reqMode === 'auto' || reqMode === currentMode)
  ) {
    return { ok: true }
  }
  return engine.setProject({ dir: rawDir, workspaceMode: reqMode })
}

function decodeTaskId(raw) {
  try {
    return decodeURIComponent(raw)
  } catch {
    return null
  }
}

export function createBridgeHandler({ store, engine, commandPlane, instanceId, surfaceExtras = null, getDshApprovals = null, listHostWorkspaces = null, registerHostWorkspace = null, listHostLlmCatalog = null }) {
  return async function handle({ method, pathname, query, body }) {
    const json = (code, obj) => ({ status: code, body: obj })
    if (method === 'OPTIONS') return json(204, { ok: true })
    if (method === 'GET' && pathname === '/health') {
      return json(200, { ok: true, bridge: 'axioren-orchestrator', instanceId, pid: process.pid, startedAt: store.state.startedAt, eventSeq: store.eventSeq })
    }
    if (method === 'GET' && pathname === '/metrics') {
      const dispatcherStats = engine?.dispatcher?.getNimCacheStats?.() ?? { hits: 0, misses: 0, totalRequests: 0, hitRate: 0, cachedModels: [] }
      const processMem = process.memoryUsage()
      return json(200, {
        ok: true,
        timestamp: Date.now(),
        bridge: 'axioren-orchestrator',
        instanceId,
        pid: process.pid,
        nimClientCache: dispatcherStats,
        memory: {
          rss: processMem.rss,
          heapUsed: processMem.heapUsed,
          heapTotal: processMem.heapTotal,
          external: processMem.external,
        },
        uptimeSec: process.uptime(),
      })
    }
    if (method === 'POST' && pathname === '/plan') {
      if (typeof body.text !== 'string' || body.text.trim() === '') return json(400, { ok: false, error: 'text is required' })
      const planned = await planRequestedGoal(engine, body)
      if (!planned.ok) {
        const status = planned.code === 'PLANNER_UNAVAILABLE' ? 503 : 422
        return json(status, { ok: false, code: planned.code, error: planned.error })
      }
      const syncRes = syncRequestedProjectDir(engine, body)
      if (!syncRes.ok) return json(syncRes.status ?? 422, { ok: false, code: syncRes.code, error: syncRes.error })
      return json(200, {
        ok: true,
        plan: {
          text: body.text.trim(),
          parts: planned.parts,
          plannerModel: planned.plannerModel,
          usedTokens: planned.usedTokens,
        },
      })
    }
    if (method === 'POST' && pathname === '/goal') {
      if (typeof body.text !== 'string' || body.text.trim() === '') return json(400, { ok: false, error: 'text is required' })
      if (body.goalId !== undefined && (typeof body.goalId !== 'string' || !body.goalId.trim())) return json(422, { ok: false, code: 'invalid-goal', error: 'goalId must be a nonempty string' })
      if (body.goalId !== undefined && store.getGoal(body.goalId)) {
        // IDEMPOTENCY ADMISSION: duplicate goalId is rejected before changing the active project.
        return json(409, { ok: false, error: 'goalId already exists — idempotency admission, not dispatched again', goalId: String(body.goalId) })
      }
      let parts = body.parts
      if ((!Array.isArray(parts) || parts.length === 0) && body.autoPlan !== true) {
        return json(400, { ok: false, error: 'missing parts (task intent — routing contract decides executor)' })
      }
      let plannedMeta = null
      let pinnedProjectDir = null
      if ((!Array.isArray(parts) || parts.length === 0) && body.autoPlan === true) {
        // Pin the target dir before planning: another request may switch projects while the planner runs.
        pinnedProjectDir = typeof body.cwd === 'string' && body.cwd.trim()
          ? body.cwd.trim()
          : (typeof body.projectDir === 'string' && body.projectDir.trim() ? body.projectDir.trim() : (engine?.dirs?.dshWork ?? null))
        const planned = await planRequestedGoal(engine, body)
        if (!planned.ok) {
          const status = planned.code === 'PLANNER_UNAVAILABLE' ? 503 : 422
          return json(status, { ok: false, code: planned.code, error: planned.error })
        }
        parts = planned.parts
        plannedMeta = { plannedBy: 'ai-auto-planner', plannerModel: planned.plannerModel, parts }
        const resync = syncRequestedProjectDir(engine, { cwd: pinnedProjectDir, workspaceMode: body.workspaceMode })
        if (!resync.ok) return json(resync.status ?? 422, { ok: false, code: resync.code, error: resync.error })
      } else {
        const syncRes = syncRequestedProjectDir(engine, body)
        if (!syncRes.ok) return json(syncRes.status ?? 422, { ok: false, code: syncRes.code, error: syncRes.error })
      }
      let admitted
      try {
        admitted = engine.acceptGoal({
          text: body.text,
          parts,
          goalId: body.goalId,
          projectDir: pinnedProjectDir ?? (typeof body.cwd === 'string' && body.cwd.trim() ? body.cwd.trim() : (typeof body.projectDir === 'string' && body.projectDir.trim() ? body.projectDir.trim() : (engine?.dirs?.dshWork ?? null))),
          sessionId: typeof body.sessionId === 'string' && body.sessionId.trim() ? body.sessionId.trim() : null,
          plannerModel: plannedMeta?.plannerModel ?? (typeof body.plannerModel === 'string' && body.plannerModel.trim() ? body.plannerModel.trim() : null),
        })
      } catch (error) {
        if (error?.code === 'invalid-goal') return json(422, { ok: false, code: error.code, error: error.message })
        throw error
      }
      const { goal, tasks, duplicate } = admitted
      return json(202, { ok: true, goalId: goal.goalId, projectDir: goal.projectDir ?? null, sessionId: goal.sessionId ?? null, duplicate: duplicate === true, ...(plannedMeta ?? {}), tasks: tasks.map((t) => ({ taskId: t.taskId, executor: t.executor, idempotencyKey: t.idempotencyKey, status: t.status })) })
    }
    if (method === 'GET' && pathname === '/discussions') {
      const discussId = typeof query?.get === 'function' ? query.get('discussId') : null
      const discussions = store.state.discussions ?? []
      if (discussId) {
        const discussion = discussions.find((entry) => entry.discussId === discussId) ?? null
        if (!discussion) return json(404, { ok: false, code: 'NOT_FOUND', error: `discussion ${discussId} not found` })
        return json(200, { ok: true, discussion })
      }
      return json(200, { ok: true, discussions })
    }
    if (method === 'GET' && pathname === '/projection') {
      return json(200, {
        ok: true,
        instanceId,
        eventSeq: store.eventSeq,
        goals: store.state.goals,
        tasks: store.state.tasks.map((t) => redactTask(t)),
        discussions: store.state.discussions ?? [],
      })
    }
    if (method === 'GET' && pathname === '/events') {
      // P1 live sync: client theo dõi headSeq và chỉ hỏi events TỪ seq đã áp —
      // rỗng ⇒ không cần refetch projection (idle = không tốn gì); headSeq luôn
      // kèm theo để client phát hiện gap (head nhảy ⇒ refetch full snapshot).
      const since = Number(query.get('since') ?? 0)
      const events = store.eventsSince(since)
      const headSeq = events.length >= 500 ? (events.at(-1)?.seq ?? since) : store.eventSeq
      return json(200, { ok: true, events, headSeq })
    }
    if (method === 'GET' && pathname === '/orchestration') {
      // GATE 2.1 (P2): orchestration projection chuẩn hoá — dựng lại từ events.jsonl
      // (một nguồn canonical), shape v1: goal + dependencies + executor identity +
      // attempts + review + recovery + usage.
      // GATE 3 (JEV-R-006): cùng endpoint trả THÊM views (Board · Members · Graph ·
      // Agents — dựng ở orchestration-views.js, MỘT nguồn) + Graph Replay qua
      // `?seq=N` (projection + views dựng lại TẠI seq — fold đọc-thuần, KHÔNG thực
      // thi lại side effect). `timeline` = danh sách event rút gọn cho picker replay.
      const seqRaw = query.get('seq')
      const hasSeq = seqRaw != null && seqRaw !== ''
      const replaySeq = hasSeq ? Number(seqRaw) : null
      if (hasSeq && (!Number.isFinite(replaySeq) || replaySeq < 0)) {
        return json(400, { ok: false, code: 'INVALID_SEQ', error: `invalid seq: ${seqRaw}` })
      }
      const replayValid = replaySeq != null
      const events = store.eventsSince(0, 200000)
      const headSeq = store.eventSeq
      const usedEvents = replayValid ? eventsUpto(events, replaySeq) : events
      const projection = buildOrchestrationProjection(usedEvents, { generatedAt: new Date().toISOString() })
      const dshApprovals = !replayValid && typeof getDshApprovals === 'function'
        ? await getDshApprovals()
        : (!replayValid && typeof engine?.getDshApprovals === 'function' ? await engine.getDshApprovals() : [])
      const fullAccess = !replayValid ? (engine?.fullAccess ?? deriveFullAccessState(usedEvents)) : null
      const views = buildOrchestrationViews(projection, usedEvents, {
        uptoSeq: replayValid ? replaySeq : null,
        dshApprovals,
        fullAccess,
      })
      return json(200, {
        ok: true,
        live: !replayValid,
        replay: replayValid ? { seq: replaySeq, headSeq, known: replaySeq <= headSeq } : null,
        headSeq,
        // seq lạ (ngoài head) ⇒ báo rõ — UI hiển thị UNKNOWN, không tự kẹp về head.
        outOfRange: replayValid ? replaySeq > headSeq : false,
        timeline: events.map((e) => ({ seq: e.seq, at: e.at, type: e.type, goalId: e.goalId ?? null, taskId: e.taskId ?? null })),
        projection,
        views,
        // Cooldowns describe now, so a replay of an earlier moment has none.
        modelCooldowns: replayValid ? [] : openCooldowns(store.state.modelCooldowns),
        // Graph V2: two-level model từ CÙNG tập events (live hoặc replay) —
        // cùng builder nên replay tại seq=N là tập con đúng của live (C04).
        graphV2: buildGraphV2(usedEvents),
      })
    }
    const diffMatch = method === 'GET' ? /^\/tasks\/([^/]+)\/diff$/.exec(pathname) : null
    if (diffMatch) {
      const taskId = decodeTaskId(diffMatch[1])
      if (taskId === null) return json(400, { ok: false, code: 'INVALID_TASK_ID', error: `invalid task id encoding: ${diffMatch[1]}` })
      if (typeof engine?.diffTask !== 'function') {
        return json(501, { ok: false, code: 'NOT_IMPLEMENTED', error: 'engine.diffTask is not implemented in this deployment' })
      }
      const task = store.getTask(taskId)
      if (!task) return json(404, { ok: false, code: 'NOT_FOUND', error: `task not found: ${taskId}` })
      try {
        const diff = await engine.diffTask(taskId)
        if (!diff) return json(404, { ok: false, code: 'NOT_FOUND', error: `diff unavailable for task ${taskId}` })
        if (diff.ok === false) {
          const status = diff.code === 'NOT_FOUND' ? 404 : diff.code === 'UNSUPPORTED' ? 501 : 409
          return json(status, diff)
        }
        return json(200, { ok: true, taskId, ...(typeof diff === 'object' ? diff : { diff }) })
      } catch (error) {
        if (error?.code === 'NOT_FOUND' || error?.status === 404) return json(404, { ok: false, code: 'NOT_FOUND', error: String(error.message ?? error) })
        if (error?.code === 'UNSUPPORTED' || error?.code === 'NOT_IMPLEMENTED') return json(501, { ok: false, code: error.code, error: String(error.message ?? error) })
        return json(409, { ok: false, code: error?.code ?? 'DIFF_FAILED', error: String(error?.message ?? error) })
      }
    }
    const cpMatch = method === 'GET' ? /^\/tasks\/([^/]+)\/checkpoints$/.exec(pathname) : null
    if (cpMatch) {
      const taskId = decodeTaskId(cpMatch[1])
      if (taskId === null) return json(400, { ok: false, code: 'INVALID_TASK_ID', error: `invalid task id encoding: ${cpMatch[1]}` })
      if (typeof engine?.listTaskCheckpoints !== 'function') {
        return json(501, { ok: false, code: 'NOT_IMPLEMENTED', error: 'engine.listTaskCheckpoints is not implemented in this deployment' })
      }
      const task = store.getTask(taskId)
      if (!task) return json(404, { ok: false, code: 'NOT_FOUND', error: `task not found: ${taskId}` })
      try {
        const out = await engine.listTaskCheckpoints(taskId)
        if (Array.isArray(out)) return json(200, { ok: true, taskId, checkpoints: out })
        if (out?.ok === false) {
          const status = out.code === 'NOT_FOUND' ? 404 : out.code === 'UNSUPPORTED' ? 501 : 409
          return json(status, out)
        }
        return json(200, { ok: true, taskId, checkpoints: out?.checkpoints ?? [], ...(typeof out === 'object' ? out : {}) })
      } catch (error) {
        if (error?.code === 'NOT_FOUND' || error?.status === 404) return json(404, { ok: false, code: 'NOT_FOUND', error: String(error.message ?? error) })
        if (error?.code === 'UNSUPPORTED' || error?.code === 'NOT_IMPLEMENTED') return json(501, { ok: false, code: error.code, error: String(error.message ?? error) })
        return json(409, { ok: false, code: error?.code ?? 'CHECKPOINTS_FAILED', error: String(error?.message ?? error) })
      }
    }
    const discardMatch = method === 'POST' ? /^\/tasks\/([^/]+)\/discard$/.exec(pathname) : null
    if (discardMatch) {
      const taskId = decodeTaskId(discardMatch[1])
      if (taskId === null) return json(400, { ok: false, code: 'INVALID_TASK_ID', error: `invalid task id encoding: ${discardMatch[1]}` })
      if (typeof engine?.discardTask !== 'function') {
        return json(501, { ok: false, code: 'NOT_IMPLEMENTED', error: 'engine.discardTask is not implemented in this deployment' })
      }
      try {
        return json(200, engine.discardTask(taskId, { reason: typeof body?.reason === 'string' && body.reason.trim() ? body.reason.trim() : 'discarded by operator' }))
      } catch (error) {
        if (error?.code === 'NOT_FOUND' || error?.status === 404) return json(404, { ok: false, code: 'NOT_FOUND', error: String(error.message ?? error) })
        return json(409, { ok: false, code: error?.code ?? 'DISCARD_FAILED', error: String(error?.message ?? error) })
      }
    }
    if (method === 'GET' && pathname === '/adapters') {
      const events = store.eventsSince(0, 200000)
      const adapters = await listAdaptersWithProbes(engine, events)
      return json(200, { ok: true, adapters })
    }
    if (method === 'GET' && pathname === '/models') {
      const events = store.eventsSince(0, 200000)
      const adapters = await listAdaptersWithProbes(engine, events)
      const baseNim = engine?.dispatcher?.nim ?? null
      const nimConfigured = Boolean(baseNim)
      const defaultModel = baseNim?.model ?? null
      const hostCatalog = typeof listHostLlmCatalog === 'function'
        ? await listHostLlmCatalog()
        : { groups: [], failures: [] }
      const groups = Array.isArray(hostCatalog?.groups) ? hostCatalog.groups.map((g) => ({
        id: g.id,
        name: g.name ?? g.id,
        models: Array.isArray(g.models) ? [...g.models] : [],
      })) : []
      const failures = Array.isArray(hostCatalog?.failures) ? [...hostCatalog.failures] : []
      // Live NVIDIA NIM catalog: proxy GET /models with the dispatcher key
      // server-side — the key never reaches the browser. 5-minute in-process
      // cache; a failed fetch is recorded in `failures`, never fatal here.
      let nimGroup = null
      if (baseNim !== null && baseNim !== undefined) {
        const cached = nimCatalogCache !== null && Date.now() - nimCatalogCache.at < 300_000 ? nimCatalogCache.value : null
        if (cached !== null) {
          nimGroup = cached
        } else {
          try {
            const res = await fetch(`${baseNim.baseUrl}/models`, {
              headers: { Authorization: `Bearer ${baseNim.apiKey}`, Accept: 'application/json' },
              signal: AbortSignal.timeout(8000),
            })
            if (res.ok) {
              const body = await res.json()
              const list = Array.isArray(body?.data) ? body.data : []
              nimGroup = {
                id: 'nim',
                name: 'NVIDIA NIM',
                models: list
                  .map((m) => ({ id: String(m?.id ?? ''), name: String(m?.id ?? ''), description: m?.displayName ? String(m.displayName) : undefined }))
                  .filter((m) => m.id !== ''),
              }
              nimCatalogCache = { at: Date.now(), value: nimGroup }
            } else {
              failures.push({ source: 'nim', detail: `GET /models -> HTTP ${res.status}` })
            }
          } catch (error) {
            failures.push({ source: 'nim', detail: String(error?.message ?? error) })
          }
        }
      }
      if (nimGroup !== null && nimGroup.models.length > 0) groups.unshift(nimGroup)
      const models = []
      const seenIds = new Set()
      for (const group of groups) {
        for (const m of group.models) {
          if (!m?.id || seenIds.has(m.id)) continue
          seenIds.add(m.id)
          models.push({
            id: m.id,
            name: m.name ?? m.id,
            providerId: group.id,
            providerName: group.name ?? group.id,
            role: m.description ?? m.badge ?? group.name ?? group.id,
            available: true,
            isDefault: defaultModel === m.id,
          })
        }
      }
      if (defaultModel && !seenIds.has(defaultModel)) {
        seenIds.add(defaultModel)
        const fallbackEntry = {
          id: defaultModel,
          name: defaultModel,
          providerId: 'dispatcher',
          providerName: 'Dispatcher Default',
          role: 'Configured Dispatcher',
          available: nimConfigured,
          isDefault: true,
        }
        models.unshift(fallbackEntry)
        groups.unshift({
          id: 'dispatcher',
          name: 'Dispatcher Default',
          models: [{ id: defaultModel, name: defaultModel, description: 'Configured Dispatcher' }],
        })
      }
      const byoaAgents = adapters
        .filter((a) => a.kind === 'byoa-cli' || BYOA_META[a.id])
        .map((a) => ({
          id: a.id,
          displayName: a.displayName ?? a.id,
          available: a.probe?.ok === true && !a.disabled,
          state: a.disabled ? 'DISABLED' : (a.probe?.state ?? 'UNKNOWN'),
          detail: a.probe?.detail ?? null,
          supportsModel: engine?.executors?.get?.(a.id)?.supportsModel === true,
          defaultModel: engine?.executors?.get?.(a.id)?.defaultModel ?? null,
          allowedModels: engine?.executors?.get?.(a.id)?.allowedModels ?? null,
        }))
      return json(200, {
        ok: true,
        groups,
        failures,
        models,
        nimConfigured,
        defaultModel: defaultModel ?? models[0]?.id ?? null,
        nimModels: models,
        byoaAgents,
        runtime: {
          workspaceMode: engine?.workspaceMode ?? 'shared',
          maxWorkers: engine?.maxWorkers ?? 2,
          reviewerMode: engine?.reviewerMode ?? 'deterministic',
          sidecar: Boolean(engine?.store?.sidecar),
        },
        project: typeof engine?.getProjectInfo === 'function' ? engine.getProjectInfo() : null,
      })
    }
    if (method === 'GET' && pathname === '/cli-models') {
      const agent = query.get('agent') ?? ''
      const adapter = engine?.executors?.get?.(agent) ?? null
      if (adapter === null) return json(404, { ok: false, code: 'NOT_FOUND', error: `unknown CLI agent: ${agent}` })
      try {
        return json(200, { ok: true, agent, supportsModel: adapter.supportsModel === true, models: await adapter.listModels() })
      } catch (error) {
        return json(502, { ok: false, code: 'CLI_MODELS_FAILED', error: String(error?.message ?? error).slice(0, 240) })
      }
    }
    if (method === 'GET' && pathname === '/projects') {
      return json(200, buildProjectsPayload(engine, listHostWorkspaces))
    }
    if (method === 'POST' && pathname === '/projects/select') {
      if (typeof engine?.setProject !== 'function') {
        return json(501, { ok: false, code: 'NOT_IMPLEMENTED', error: 'engine.setProject is not implemented' })
      }
      const res = engine.setProject({
        dir: body.path,
        createDir: body.createDir === true,
        initGit: body.initGit === true,
        workspaceMode: body.workspaceMode ?? 'auto',
      })
      if (!res.ok) return json(res.status ?? 422, { ok: false, code: res.code, error: res.error })
      if (typeof registerHostWorkspace === 'function') {
        await registerHostWorkspace(res.project.path, res.project.name)
      }
      return json(200, buildProjectsPayload(engine, listHostWorkspaces))
    }
    if (method === 'GET' && pathname === '/fs/browse') {
      const requested = query.get('path')
      const target = requested && requested.trim()
        ? path.resolve(requested.trim())
        : path.resolve(engine?.dirs?.dshWork ?? os.homedir())
      if (!fs.existsSync(target) || !fs.statSync(target).isDirectory()) {
        return json(404, { ok: false, code: 'NOT_FOUND', error: `directory not found: ${target}`, roots: listFsRoots() })
      }
      const parentRaw = path.dirname(target)
      const parent = parentRaw !== target ? parentRaw : null
      let entries = []
      try {
        entries = fs.readdirSync(target, { withFileTypes: true })
          .filter((e) => e.isDirectory() && !BROWSE_SKIP.has(e.name) && !e.name.startsWith('$'))
          .sort((a, b) => a.name.localeCompare(b.name))
          .slice(0, 120)
          .map((e) => {
            const full = path.join(target, e.name)
            return {
              name: e.name,
              path: full,
              isGit: fs.existsSync(path.join(full, '.git')),
            }
          })
      } catch (error) {
        return json(403, { ok: false, code: 'UNREADABLE', error: String(error?.message ?? error), current: target, parent, roots: listFsRoots(), dirs: [] })
      }
      return json(200, {
        ok: true,
        current: target,
        parent,
        isGit: isGitRepository(target),
        roots: listFsRoots(),
        dirs: entries,
      })
    }
    if (method === 'GET' && pathname === '/permissions/dock') {
      const events = store.eventsSince(0, 200000)
      const dshApprovals = typeof getDshApprovals === 'function'
        ? await getDshApprovals()
        : (typeof engine?.getDshApprovals === 'function' ? await engine.getDshApprovals() : [])
      const auditEvents = typeof engine?.getAuditEvents === 'function' ? await engine.getAuditEvents() : []
      const fullAccess = engine?.fullAccess ?? deriveFullAccessState(events)
      const dock = buildUnifiedPermissionDock({ bridgeEvents: events, dshApprovals, fullAccess, auditEvents })
      return json(200, { ok: true, ...dock })
    }
    const verifyMatch = method === 'POST' ? /^\/tasks\/([^/]+)\/verify$/.exec(pathname) : null
    if (verifyMatch) {
      // Kích verify thủ công (driver dùng cho kịch bản đặc biệt) — không vượt quyền gì.
      const taskId = decodeTaskId(verifyMatch[1])
      if (taskId === null) return json(400, { ok: false, code: 'INVALID_TASK_ID', error: `invalid task id encoding: ${verifyMatch[1]}` })
      const task = store.getTask(taskId)
      if (!task) return json(404, { ok: false, error: 'task not found' })
      try { await engine.track(engine.verifyTask(task)) } catch (error) {
        if (error?.status === 409) return json(409, { ok: false, code: error.code, error: error.message })
        throw error
      }
      return json(200, { ok: true, status: task.status, verdict: task.verdict })
    }
    if (method === 'POST' && pathname === '/worktrees/gc') {
      // R1: dọn các retained worktree (task blocked/failed/rejected) khi operator xác nhận.
      // R5 GC Guard: goal còn work đang chạy/gate mở thì bỏ qua (skipped), không thu hồi.
      const released = engine.gcRetainedWorktrees()
      return json(200, { ok: true, released, skipped: engine.countGcSkippedWorktrees() })
    }
    if (method === 'POST' && pathname === '/gates/resolve') {
      // R4 Decision Gate: first-resolution-wins — resolution hợp lệ mở lại task
      // (pending) để dispatchTask chạy lại; resolution thứ hai vào cùng gate bị
      // từ chối (409) mà không ghi đè quyết định đầu tiên.
      const gateId = typeof body.gateId === 'string' ? body.gateId : ''
      const resolution = typeof body.resolution === 'string' ? body.resolution : ''
      const mergedWrites = Array.isArray(body.writes) ? body.writes : []
      if (!gateId.trim() || !resolution.trim()) return json(400, { ok: false, error: 'missing gateId/resolution' })
      // R5 stale fence: writes injection ngoài gate.paths (khác đường gate bao
      // phủ) bị chặn fail-closed — side effect không được mở rộng qua resolution.
      if (mergedWrites.some((w) => !w || typeof w.path !== 'string' || !w.path.trim())) {
        return json(400, { ok: false, code: 'INVALID_WRITES', error: 'each write must have a path (nonempty string)' })
      }
      let outcome
      try {
        outcome = engine.resolveGate({ gateId, resolution, writes: mergedWrites })
      } catch (error) {
        return json(error?.status ?? 500, { ok: false, code: error?.code ?? 'GATE_RESOLVE_FAILED', error: String(error?.message ?? error) })
      }
      if (outcome.ok === false) {
        return json(outcome.status ?? 409, { ok: false, code: outcome.code, currentHeadSeq: outcome.currentHeadSeq ?? store.eventSeq, error: outcome.error })
      }
      return json(200, { ok: true, gateId, resolution })
    }
    if (method === 'GET' && pathname === '/swarm/messages') {
      const goalId = query.get('goalId') ?? ''
      if (!goalId.trim()) return json(400, { ok: false, error: 'missing goalId' })
      const since = Number(query.get('since') ?? 0)
      const to = query.get('to')
      const out = engine?.swarm?.read?.({ goalId, sinceSeq: since, to }) ?? { ok: true, goalId, headSeq: store.eventSeq, messages: [] }
      return json(200, out)
    }
    if (method === 'POST' && pathname === '/swarm/message') {
      if (!engine?.swarm) return json(501, { ok: false, error: 'swarm board unavailable' })
      try {
        const res = engine.swarm.post({
          goalId: body.goalId,
          taskId: body.taskId ?? null,
          from: body.from ?? 'operator',
          to: body.to ?? 'all',
          topic: body.topic ?? 'contract',
          body: body.body,
        })
        return json(201, res)
      } catch (error) {
        return json(422, { ok: false, error: String(error?.message ?? error) })
      }
    }
    if (method === 'POST' && pathname === '/chat') {
      // Direct chat v1 (P6 UI): một lượt NIM do bridge điều phối — history do UI giữ,
      // usage lấy từ response NIM (không bịa), lỗi provider trả inline (UI-P6 §3.2).
      const model = typeof body?.model === 'string' ? body.model.trim() : ''
      const rawMessages = Array.isArray(body?.messages) ? body.messages : []
      const messages = rawMessages
        .filter((m) => m !== null && typeof m === 'object' && typeof m.role === 'string' && typeof m.content === 'string')
        .map((m) => ({ role: m.role, content: m.content }))
      if (model === '') {
        return json(422, { ok: false, code: 'INVALID_COMMAND', reason: 'model is required (empty string cannot call NIM)' })
      }
      if (messages.length === 0) {
        return json(422, { ok: false, code: 'INVALID_COMMAND', reason: 'messages must be a nonempty array of role/content entries' })
      }
      let nim
      try {
        nim = resolveChatNim(engine, model)
      } catch (error) {
        return json(502, { ok: false, code: 'CHAT_FAILED', error: String(error?.message ?? error) })
      }
      if (nim === null) {
        return json(503, { ok: false, code: 'NIM_UNAVAILABLE', error: 'NIM key not configured (AXIO_CORE_API_KEY/NENE_KEY_NVIDIA) — Direct chat cannot run' })
      }
      const requestedMaxTokens = Number(body?.maxTokens)
      const maxTokens = Number.isFinite(requestedMaxTokens) && requestedMaxTokens > 0
        ? Math.min(Math.trunc(requestedMaxTokens), 8192)
        : 2048
      try {
        const out = await nim.chat({ messages, maxTokens })
        // NIM trả message dạng OpenAI ({ role, content, reasoning_content? }) —
        // UI chỉ cần content; reasoning (nếu có) tách riêng để hiển thị trung thực.
        const rawMessage = out.message
        const content = typeof rawMessage === 'string'
          ? rawMessage
          : (rawMessage !== null && typeof rawMessage === 'object' && typeof rawMessage.content === 'string' ? rawMessage.content : null)
        const reasoning = rawMessage !== null && typeof rawMessage === 'object' && typeof rawMessage.reasoning_content === 'string'
          ? rawMessage.reasoning_content
          : null
        return json(200, {
          ok: true,
          model: typeof out.model === 'string' ? out.model : model,
          message: content,
          reasoning,
          finishReason: out.finishReason ?? null,
          usage: out.usage ?? null,
          elapsedMs: Number.isFinite(out.elapsedMs) ? out.elapsedMs : null,
        })
      } catch (error) {
        return json(Number.isFinite(error?.status) ? error.status : 502, {
          ok: false,
          code: error?.circuitOpen === true ? 'CIRCUIT_OPEN' : 'CHAT_FAILED',
          error: String(error?.message ?? error),
        })
      }
    }
    if (method === 'GET' && pathname === '/command/surface') {
      // Surface = những gì plane này thực sự hỗ trợ; UI enable nút theo đây.
      // Q2 (REVIEW-7): surface PHỈ bày PID/handle — chỉ taskId + fence + state
      // version để UI request stop, backend tự resolve worker thật.
      const extras = typeof surfaceExtras === 'function' ? await surfaceExtras() : {}
      return json(200, { ok: true, surface: commandPlane.surface(), writer: instanceId, eventSeq: store.eventSeq, ...extras })
    }
    if (method === 'POST' && pathname === '/command') {
      // Narrow command API — MỌI mutation của UI đi qua đây (loopback + token,
      // hoặc same-origin Peer auth). Body: { command, payload: { requestId, ... } }.
      const command = typeof body.command === 'string' ? body.command : null
      const payload = body.payload !== null && typeof body.payload === 'object' && !Array.isArray(body.payload) ? body.payload : null
      if (!command || !payload) {
        return json(422, { ok: false, code: 'INVALID_COMMAND', reason: 'body must be { command, payload } and payload must carry a requestId' })
      }
      let result
      try { result = await commandPlane.execute({ command, payload, principal: supervisorPrincipal() }) } catch (error) {
        return json(500, { ok: false, code: 'INTERNAL', reason: `command plane failed: ${String(error?.message ?? error)}` })
      }
      return json(HTTP_STATUS_BY_CODE[result.code] ?? 500, result)
    }
    return json(404, { ok: false, error: 'route not found' })
  }
}

/** In-process cache for the live NVIDIA NIM catalog served by /models (5 minutes). */
let nimCatalogCache = null

function redactTask(task) {
  // Projection cho UI: nội dung write lớn không cần — chỉ meta. GATE 2: GIỮ
  // bằng chứng (permission blocked, verify evidence Hub, artifact diff — diff đã
  // bị cắt 4000 ký tự ở tầng capture) để UI hiển thị evidence, không chỉ hash.
  return {
    ...task,
    sideEffects: (task.sideEffects ?? []).map((w) => ({
      writeId: w.writeId, path: w.path, acknowledgedAt: w.acknowledgedAt,
      reconciledFrom: w.reconciledFrom, expectedSha256: w.expectedSha256?.slice(0, 12),
    })),
    spec: { ...task.spec, writes: undefined, prompt: undefined, description: undefined },
    hub: task.hub
      ? { ...task.hub, status: undefined, verifyEvidence: task.hub.verifyEvidence ?? null }
      : null,
    workspace: task.workspace ?? null,
    checkpoints: Array.isArray(task.checkpoints) ? task.checkpoints : null,
    merge: task.merge ?? null,
    artifact: task.artifact
      ? {
          source: task.artifact.source,
          capturedAt: task.artifact.capturedAt,
          reason: task.artifact.reason ?? null,
          files: (task.artifact.files ?? []).map((f) => ({
            path: f.path, sha256: f.sha256?.slice?.(0, 12) ?? null, sizeBytes: f.sizeBytes ?? null,
            diff: f.diff ? { source: f.diff.source, text: f.diff.text, truncated: f.diff.truncated === true, reason: f.diff.reason ?? null } : null,
          })),
        }
      : null,
  }
}
