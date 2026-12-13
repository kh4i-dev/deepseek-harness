// axio-core primitives: ĐÚNG 3 tool — exec, run_plan, subloop; không tool đọc/ghi rời (dùng exec + rg/sed).
import { spawn } from 'node:child_process'
import { ContextFs, SPILL_THRESHOLD_BYTES } from './context-fs.js'

export const CHECK_TYPES = ['exit0', 'stdout_regex', 'cmd']
export const DEFAULT_TIMEOUT_MS = 30_000
export const MAX_SUMMARY_CHARS = 1500
export const DEFAULT_SUBLOOP_MAX_TURNS = 6
export const EXEC_SCHEMA = { type: 'function', function: { name: 'exec', description: 'Chạy lệnh shell cục bộ trong cwd. Model tự chọn timeoutMs (mặc định 30000, trần maxTimeoutMs).', parameters: { type: 'object', properties: { cmd: { type: 'string' }, timeoutMs: { type: 'integer', minimum: 1 } }, required: ['cmd'] } } }
export const RUN_PLAN_SCHEMA = { type: 'function', function: { name: 'run_plan', description: 'Mảng bước tuyến tính phẳng (KHÔNG DSL rẽ nhánh, không ${var}). check exit0|stdout_regex|cmd. PASS chạy tiếp với 0 LLM call; FAIL đánh thức LLM (tối đa maxPlanWakes). memoKey đã pass: nạp SavedPlan và re-verify tất định (không cần gửi lại steps).', parameters: { type: 'object', properties: { planId: { type: 'string' }, memoKey: { type: 'string', description: 'SavedPlan đã pass — tái sử dụng không chạy lại' }, steps: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, cmd: { type: 'string' }, timeoutMs: { type: 'integer', minimum: 1 }, check: { type: 'object', properties: { type: { type: 'string', enum: CHECK_TYPES }, pattern: { type: 'string' }, verifyCmd: { type: 'string' } }, required: ['type'] } }, required: ['id', 'cmd', 'check'] } } }, required: ['planId', 'steps'] } } }
export const SUBLOOP_SCHEMA = { type: 'function', function: { name: 'subloop', description: `Phiên con sạch context (readonly), ≤6 turn, trả { summary ≤${MAX_SUMMARY_CHARS} ký tự, refs, artifactPath }. maxDepth=1: con không được gọi subloop.`, parameters: { type: 'object', properties: { goal: { type: 'string' }, mode: { type: 'string', enum: ['readonly'] }, maxTurns: { type: 'integer', minimum: 1, maximum: DEFAULT_SUBLOOP_MAX_TURNS } }, required: ['goal'] } } }
export function activeToolSchemas() { return [EXEC_SCHEMA, RUN_PLAN_SCHEMA, SUBLOOP_SCHEMA] }
export function execOnlySchemas() { return [EXEC_SCHEMA] }
/** Validate biên timeoutMs fail-closed; lỗi in bằng String() để NaN/Infinity không thành null. */
export function validateTimeoutMs(timeoutMs, maxTimeoutMs) {
  if (timeoutMs === undefined) return { ok: true, value: DEFAULT_TIMEOUT_MS }
  if (typeof timeoutMs !== 'number' || !Number.isInteger(timeoutMs) || timeoutMs <= 0)
    return { ok: false, errorCode: 'invalid-timeout', message: `timeoutMs=${String(timeoutMs)} không hợp lệ (cần số nguyên dương)` }
  if (timeoutMs > maxTimeoutMs) return { ok: false, errorCode: 'timeout-over-cap', message: `timeoutMs=${timeoutMs} vượt trần maxTimeoutMs=${maxTimeoutMs}` }
  return { ok: true, value: timeoutMs }
}
function killProcessTree(child) {
  try {
    if (process.platform === 'win32') spawn('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
    else process.kill(-child.pid, 'SIGKILL')
  } catch (killErr) {
    try { child.kill('SIGKILL') } catch (fallbackErr) { /* pid đã thoát — không còn process mồ côi */ }
  }
}
/** Chạy shell với hard timeout; clearTimeout ở mọi nhánh close/error ⇒ 0 timer treo. */
export function runShell(cmd, timeoutMs, { spawnImpl = spawn, cwd } = {}) {
  return new Promise((resolve) => {
    const child = spawnImpl(cmd, { shell: true, windowsHide: true, cwd, ...(process.platform !== 'win32' ? { detached: true } : {}) })
    let stdout = ''
    let stderr = ''
    let timedOut = false
    const timer = setTimeout(() => { timedOut = true; killProcessTree(child) }, timeoutMs)
    child.stdout?.on('data', (d) => { stdout += d })
    child.stderr?.on('data', (d) => { stderr += d })
    child.on('error', (err) => { clearTimeout(timer); resolve({ exitCode: null, stdout, stderr: stderr + String(err), timedOut, pid: child.pid }) })
    child.on('close', (code) => { clearTimeout(timer); resolve({ exitCode: code, stdout, stderr, timedOut, pid: child.pid }) })
  })
}
/** exec: validate biên TRƯỚC spawn và TRƯỚC grant (fail-closed); stdout >4KB spill ra artifacts/. */
export async function execPrimitive(args, deps) {
  const baseMeta = deps.meta()
  const cmd = args?.cmd
  if (typeof cmd !== 'string' || cmd.length === 0) {
    return { ok: false, exitCode: null, stdout: '', stderr: 'cmd bắt buộc là chuỗi không rỗng', errorCode: 'invalid-cmd', _meta: baseMeta }
  }
  const v = validateTimeoutMs(args.timeoutMs, deps.maxTimeoutMs)
  if (!v.ok) {
    return { ok: false, exitCode: null, stdout: '', stderr: v.message, errorCode: v.errorCode, maxTimeoutMs: deps.maxTimeoutMs, _meta: { ...baseMeta, timeoutMs: args.timeoutMs ?? null } }
  }
  if (deps.grantCheck) deps.grantCheck('exec', v.value)
  const t0 = Date.now()
  const res = await runShell(cmd, v.value, { spawnImpl: deps.spawnImpl, cwd: deps.cwd })
  const elapsedMs = Date.now() - t0
  let stdout = res.stdout
  let artifactPath
  if (Buffer.byteLength(stdout) > SPILL_THRESHOLD_BYTES) {
    const name = `t${deps.turn}-exec.log`
    artifactPath = deps.ctxFs.spillArtifact(name, stdout)
    stdout = ContextFs.preview(stdout, name)
  }
  return {
    ok: res.exitCode === 0 && !res.timedOut,
    exitCode: res.exitCode,
    stdout,
    stderr: ContextFs.truncateStderr(res.stderr),
    artifactPath,
    errorCode: res.timedOut ? 'timed-out' : undefined,
    pid: res.pid,
    _meta: { ...baseMeta, elapsedMs, timeoutMs: v.value },
  }
}

function checkStep(step, res) {
  const c = step.check ?? {}
  if (c.type === 'exit0') return res.ok && res.exitCode === 0
  return c.type === 'stdout_regex' && typeof c.pattern === 'string' && (new RegExp(c.pattern).test(res.stdout) || new RegExp(c.pattern).test(res.stderr))
}

export function validatePlan(steps) {
  if (!Array.isArray(steps) || steps.length === 0) return 'steps phải là mảng không rỗng'
  const ids = new Set()
  for (const s of steps) {
    if (!s || typeof s.id !== 'string' || !s.id) return `step thiếu id: ${JSON.stringify(s)?.slice(0, 80)}`
    if (ids.has(s.id)) return `step id trùng: ${s.id}`
    ids.add(s.id)
    if (typeof s.cmd !== 'string' || !s.cmd) return `step ${s.id}: cmd bắt buộc là chuỗi không rỗng`
    const t = s.check?.type
    if (!CHECK_TYPES.includes(t)) return `step ${s.id}: check.type phải là một trong ${CHECK_TYPES.join('|')}`
    if (t === 'stdout_regex' && typeof s.check.pattern !== 'string') return `step ${s.id}: stdout_regex cần pattern`
    if (t === 'cmd' && typeof s.check.verifyCmd !== 'string') return `step ${s.id}: check cmd cần verifyCmd`
  }
  return null
}

/**
 * run_plan (HarnessMM): steps tuyến tính qua execPrimitive. PASS ⇒ skippedLlmCalls++ (trừ bước đầu
 * của lượt nộp plan), chạy tiếp 0 LLM; FAIL ⇒ wake payload, vượt maxPlanWakes ⇒ blocked. Replay
 * (crash): completedStepIds theo runId trong state.json. Memo: memoKey có SavedPlan 'passed' ở kho
 * chung .axio/plans/ ⇒ AUTO-HIT: nạp steps đã kiểm chứng (model KHÔNG cần gửi lại steps), planHits++,
 * re-verify tất định; all PASS ⇒ 0 LLM thừa; step FAIL ⇒ wake đúng node lỗi (LLM-on-exception).
 * Auto-save: run_plan có memoKey PASS toàn bộ ⇒ tự ghi SavedPlan kèm steps (không phụ thuộc model).
 */
export async function runPlanPrimitive(args, deps) {
  const meta = deps.meta()
  const planId = args?.planId
  // Caller-owned memo: deps.memoKey (từ cfg caller) thắng khi model bỏ qua memoKey trong args.
  const memoKey = args?.memoKey ?? deps.memoKey ?? null
  if (typeof planId !== 'string' || !planId) return { ok: false, errorCode: 'invalid-plan', stderr: 'planId bắt buộc là chuỗi', _meta: meta }
  // Memo lookup TRƯỚC validate steps: model gọi run_plan({memoKey}) không gửi steps vẫn hit.
  const saved = memoKey ? deps.ctxFs.readPlan(memoKey) : null
  const memoHit = !!(saved && saved.planId === planId && saved.status === 'passed' && Array.isArray(saved.steps))
  const steps = memoHit ? saved.steps : args?.steps
  if (memoHit) { deps.stats.planHits += 1; deps.ctxFs.appendEvent('plan.memo.hit', { planId, memoKey }) }
  else {
    const planErr = validatePlan(steps)
    if (planErr) return { ok: false, errorCode: 'invalid-plan', stderr: planErr, _meta: meta }
  }
  const state = deps.ctxFs.readState()
  const completed = new Set(state.planId === planId ? state.completedStepIds ?? [] : [])
  let firstExecuted = true
  for (const step of steps) {
    if (completed.has(step.id)) continue // replay idempotent (theo runId — không lặp side-effect)
    let res = await execPrimitive({ cmd: step.cmd, timeoutMs: step.timeoutMs }, deps)
    if (res.ok && step.check?.type === 'cmd') {
      const verify = await execPrimitive({ cmd: step.check.verifyCmd, timeoutMs: step.timeoutMs }, deps)
      res = { ...res, ok: verify.ok && verify.exitCode === 0 }
    } else if (!res.ok || !checkStep(step, res)) {
      res = { ...res, ok: false }
    }
    if (res.ok) {
      completed.add(step.id)
      if (!firstExecuted) deps.stats.skippedLlmCalls += 1
      firstExecuted = false
      deps.ctxFs.appendEvent('plan.step.pass', { planId, stepId: step.id })
    } else {
      deps.stats.planWakes += 1
      deps.ctxFs.appendEvent('plan.step.fail', { planId, stepId: step.id, exitCode: res.exitCode, errorCode: res.errorCode })
      deps.ctxFs.writeState({ planId, memoKey, completedStepIds: [...completed], planWakes: deps.stats.planWakes })
      if (deps.stats.planWakes > deps.maxPlanWakes) {
        return { ok: false, blocked: true, reason: 'max-plan-wakes-exceeded', failedStepId: step.id, completedSteps: [...completed], planWakes: deps.stats.planWakes, _meta: { ...meta, planWakes: deps.stats.planWakes } }
      }
      return { ok: false, wake: true, failedStepId: step.id, completedSteps: [...completed], errorSlice: ContextFs.truncateStderr(res.stderr || res.stdout), artifactPath: res.artifactPath, planWakes: deps.stats.planWakes, _meta: { ...meta, planWakes: deps.stats.planWakes } }
    }
  }
  deps.ctxFs.writeState({ planId, memoKey, completedStepIds: [...completed], planWakes: deps.stats.planWakes })
  deps.ctxFs.appendEvent('plan.pass', { planId, steps: steps.length })
  // Auto-save tất định: PASS kèm memoKey ⇒ tự ghi SavedPlan (kèm steps) — điều kiện auto-hit runId khác.
  if (memoKey) deps.ctxFs.writePlan(memoKey, { planId, status: 'passed', steps, completedStepIds: [...completed] })
  return { ok: true, ...(memoHit && { memoized: true, planHits: deps.stats.planHits }), completedSteps: [...completed], _meta: meta }
}
/** subloop: maxDepth=1 — con gọi subloop bị reject fail-closed; cha nhận { summary ≤1500, refs, artifactPath }. */
export async function subloopPrimitive(args, deps) {
  const meta = deps.meta()
  if (deps.depth >= deps.maxDepth) {
    return { ok: false, errorCode: 'max-depth', stderr: `subloop bị từ chối: depth=${deps.depth} >= maxDepth=${deps.maxDepth} (không gọi lồng)`, _meta: meta }
  }
  const goal = args?.goal
  if (typeof goal !== 'string' || !goal) return { ok: false, errorCode: 'invalid-goal', stderr: 'goal bắt buộc là chuỗi không rỗng', _meta: meta }
  const maxTurns = Math.min(Number.isInteger(args?.maxTurns) && args.maxTurns > 0 ? args.maxTurns : DEFAULT_SUBLOOP_MAX_TURNS, DEFAULT_SUBLOOP_MAX_TURNS)
  const inner = await deps.runInnerLoop({ goal, maxTurns })
  const summary = String(inner.output ?? '').slice(0, MAX_SUMMARY_CHARS)
  return { ok: inner.status === 'done', summary, refs: inner.refs ?? [], artifactPath: inner.artifactPath, status: inner.status, _meta: meta }
}
