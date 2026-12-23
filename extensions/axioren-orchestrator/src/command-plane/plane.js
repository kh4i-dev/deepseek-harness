/** Command plane: one serialised pipeline for every Mission Control action.
 *
 * Order is fixed and fail-closed: validate -> authorize -> authoritative registry
 * -> durable requestId claim -> handler. Handlers own lease/fence checks and only
 * acknowledge work with runtime or engine evidence.
 */
import { createHash } from 'node:crypto'
import { CommandCode, fail, ok } from './codes.js'
import { commandSurface, validateCommand } from './contract.js'
import { createAuthorizer } from './authorize.js'
import { createLeaseManager } from './ownership.js'
import { proveHandoff } from './reconcile.js'
import { BYOA_EXECUTORS } from '../contract.js'

const PLANE_ID = 'axio-bridge-command-plane'
const DEFAULT_TTL_MS = 60000

function stableStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`
  return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`
}

function fingerprintOf(command, payload) {
  const body = { ...payload }
  delete body.requestId
  return createHash('sha256').update(`${command}\n${stableStringify(body)}`, 'utf8').digest('hex')
}

function hasFunction(target, name) {
  return Boolean(target) && typeof target[name] === 'function'
}

/** Build the command plane over injected authoritative ports.
 * @param {object} options Command plane ports and policy.
 * @param {{authoritative?: boolean, getTask: Function}} options.registry Authoritative task registry.
 * @param {{get: Function, put: Function, renew: Function, clear: Function}} options.leases Durable lease source.
 * @param {{durable: true, claim: Function, complete: Function}} options.receipts Durable requestId receipts.
 * @param {{capability: Function}} options.adapters Adapter capability lookup.
 * @param {object|null} [options.engine] Existing orchestration engine.
 * @param {object|null} [options.admission] Existing dispatch admission control.
 * @param {object|null} [options.runtime] Runtime-owned worker/desktop handles.
 * @param {object|null} [options.sessions] Session state port used by handoff proof.
 * @param {object|null} [options.checkpoints] Checkpoint state port used by handoff proof.
 * @param {null|Function} [options.policy] Authorization policy; null denies everything.
 * @param {() => number} [options.clock] Clock source.
 * @param {string} [options.ownerId] Write-owner identity recorded in leases.
 * @param {number} [options.leaseTtlMs] Default lease lifetime.
 * @param {(message: string) => void} [options.logger] Diagnostic logger.
 * @returns {{execute: Function, surface: Function, heartbeat: Function}} Serialised command plane.
 */
export function createCommandPlane(options = {}) {
  const {
    registry, leases, receipts, adapters, engine = null, admission = null, runtime = null,
    adapterRegistry = null, sessions = null, checkpoints = null, policy = null, clock = () => Date.now(),
    ownerId = PLANE_ID, leaseTtlMs = DEFAULT_TTL_MS, logger = () => {},
  } = options
  const missing = []
  if (!hasFunction(registry, 'getTask')) missing.push('registry.getTask')
  if (!hasFunction(leases, 'get') || !hasFunction(leases, 'put') || !hasFunction(leases, 'renew') || !hasFunction(leases, 'clear')) missing.push('leases.get/put/renew/clear')
  if (!hasFunction(receipts, 'claim') || !hasFunction(receipts, 'complete')) missing.push('receipts.claim/complete')
  if (!hasFunction(adapters, 'capability')) missing.push('adapters.capability')
  if (missing.length) throw new Error(`command plane is missing required ports: ${missing.join(', ')}`)
  if (receipts.durable !== true) throw new Error('command plane requires a durable receipts port; requestId replay must survive restart')
  const authorizer = createAuthorizer({ policy })
  const leaseManager = createLeaseManager({ leases, clock, ownerId, defaultTtlMs: leaseTtlMs })
  const at = () => new Date(clock()).toISOString()
  let tail = Promise.resolve()

  function needsRegistry(command) {
    return command.startsWith('task.') || command === 'worker.stop'
  }

  /** G2: adapter commands cần registry port; thiếu ⇒ UNSUPPORTED (không crash). */
  function needsEngine(command) {
    return command.startsWith('adapter.')
  }

  async function runHandler(command, payload, principal, journalHead = null) {
    const ctx = { registry, leases, leaseManager, adapters, engine, adapterRegistry, admission, runtime, sessions, checkpoints, clock, principal, requestId: payload.requestId, journalHead }
    switch (command) {
      case 'task.assign': return handleAssign(ctx, payload)
      case 'task.reassign': return handleReassign(ctx, payload)
      case 'task.resume': return handleResume(ctx, payload)
      case 'task.cancel': return handleCancel(ctx, payload)
      case 'task.heartbeat': return handleHeartbeat(ctx, payload)
      case 'task.checkpoint': return handleCheckpoint(ctx, payload)
      case 'task.rollback': return handleRollback(ctx, payload)
      case 'task.merge': return handleMerge(ctx, payload)
      case 'task.pr': return handleCreatePullRequest(ctx, payload)
      case 'dispatch.pause': return handlePause(ctx, payload)
      case 'dispatch.resume': return handleResumeDispatch(ctx, payload)
      case 'worker.stop': return handleWorkerStop(ctx, payload)
      case 'desktop.release': return handleDesktopRelease(ctx, payload)
      case 'runtime.emergencyStop': return handleEmergencyStop(ctx, payload)
      case 'sandbox.toggleFullAccess': return handleToggleFullAccess(ctx, payload)
      case 'adapter.describe': return handleAdapterDescribe(ctx)
      case 'adapter.test': return handleAdapterTest(ctx, payload)
      case 'adapter.disable': return handleAdapterToggle(ctx, payload, true)
      case 'adapter.enable': return handleAdapterToggle(ctx, payload, false)
      case 'discuss.start': return handleDiscussStart(ctx, payload)
      case 'discuss.stop': return handleDiscussStop(ctx, payload)
      case 'discuss.turn.append': return handleDiscussTurnAppend(ctx, payload)
      case 'discuss.approve': return handleDiscussApprove(ctx, payload)
      default: return fail(CommandCode.UNSUPPORTED, `command ${command} has no handler`)
    }
  }

  async function executeOnce({ command, payload, principal }) {
    const validated = validateCommand(command, payload)
    if (!validated.ok) return { ...validated, command: command ?? null, requestId: null, at: at() }
    const normalized = validated.payload
    const auth = await authorizer({ principal, command, payload: normalized })
    if (!auth.allow) return { ...fail(auth.code, auth.reason), command, requestId: normalized.requestId, at: at() }
    if (needsRegistry(command) && registry.authoritative !== true) {
      return { ...fail(CommandCode.REGISTRY_UNAVAILABLE, 'no authoritative task registry is configured; the command fails closed without writing'), command, requestId: normalized.requestId, at: at() }
    }
    if (needsEngine(command) && !hasFunction(adapterRegistry, 'describe')) {
      return { ...fail(CommandCode.UNSUPPORTED, 'adapter commands need an engine adapter registry, which this deployment does not expose'), command, requestId: normalized.requestId, at: at() }
    }
    const fingerprint = fingerprintOf(command, normalized)
    // Journal head before this command's own receipt: the reference an expectedSeq
    // is checked against, so the command never trips over its own bookkeeping.
    const journalHead = typeof receipts.head === 'function' ? await receipts.head() : null
    // Expected state version (ChatGPT REVIEW-7 Q2): a caller that saw a different
    // journal must reload before writing; checked before the receipt so a stale
    // caller records nothing and cannot replay its way past the check.
    if (Number.isInteger(normalized.expectedStateVersion)) {
      if (!Number.isInteger(journalHead)) {
        return { ...fail(CommandCode.CONFLICT, 'expectedStateVersion cannot be verified because this deployment exposes no journal head; nothing was written'), command, requestId: normalized.requestId, at: at() }
      }
      if (normalized.expectedStateVersion !== journalHead) {
        return { ...fail(CommandCode.CONFLICT, `expected state version ${normalized.expectedStateVersion} but the journal head is ${journalHead}; reload state before writing`), command, requestId: normalized.requestId, at: at() }
      }
    }
    let claim
    try {
      claim = await receipts.claim({
        requestId: normalized.requestId,
        command,
        fingerprint,
        principal: { id: principal?.id ?? null, role: principal?.role ?? null },
        at: at(),
      })
    } catch (error) {
      logger(`command receipt claim failed: ${error?.message ?? error}`)
      return { ...fail(CommandCode.INTERNAL, `command receipt could not be recorded (${error?.message ?? 'unknown error'}); no side effect was attempted`), command, requestId: normalized.requestId, at: at() }
    }
    if (!claim.claimed) {
      const existing = claim.existing
      if (existing?.state === 'in_progress') {
        return { ...fail(CommandCode.CONFLICT, `requestId ${normalized.requestId} is already being processed`), command, requestId: normalized.requestId, at: at() }
      }
      if (existing?.fingerprint && existing.fingerprint !== fingerprint) {
        return { ...fail(CommandCode.CONFLICT, `requestId ${normalized.requestId} was already used for a different payload`), command, requestId: normalized.requestId, at: at() }
      }
      return {
        ...(existing?.result ?? fail(CommandCode.CONFLICT, 'duplicate request has no recorded result')),
        ok: existing?.result?.ok === true,
        code: CommandCode.DUPLICATE,
        duplicate: true,
        command,
        requestId: normalized.requestId,
        at: at(),
      }
    }
    let result
    try {
      result = await runHandler(command, normalized, principal, journalHead)
    } catch (error) {
      logger(`command ${command} failed: ${error?.stack ?? error}`)
      result = fail(CommandCode.INTERNAL, `command failed with an unknown outcome (${error?.message ?? 'unknown error'}); reconcile before retrying`)
    }
    const recorded = { ...result, command, requestId: normalized.requestId, at: at() }
    try {
      await receipts.complete(normalized.requestId, recorded)
    } catch (error) {
      logger(`command receipt completion failed: ${error?.message ?? error}`)
      return { ...fail(CommandCode.INTERNAL, `command outcome could not be recorded (${error?.message ?? 'unknown error'}); reconcile before retrying`), command, requestId: normalized.requestId, at: at() }
    }
    return recorded
  }

  /** Execute one command. Calls are serialised so a requestId can never race itself.
   * @param {{command: string, payload: object, principal: object}} request Command request.
   * @returns {Promise<object>} Result envelope with code, requestId and evidence.
   */
  function execute({ command, payload, principal } = {}) {
    const run = tail.then(() => executeOnce({ command, payload, principal }))
    tail = run.then(() => undefined, () => undefined)
    return run
  }

  return { execute, surface: commandSurface, heartbeat: (input) => leaseManager.renew(input) }
}

async function loadTask(ctx, taskId) {
  const task = await ctx.registry.getTask(taskId)
  if (!task) return { ok: false, result: fail(CommandCode.NOT_FOUND, `task ${taskId} is not present in the authoritative registry`) }
  return { ok: true, task }
}

function requireEngine(ctx, method, command) {
  if (!hasFunction(ctx.engine, method)) return fail(CommandCode.UNSUPPORTED, `${command} needs engine.${method}, which this deployment does not expose; nothing was dispatched`)
  return null
}

async function verifyTaskFence(ctx, task, expectedFence, { requireRunning = false } = {}) {
  const leaseRecord = await ctx.leases.get(task.taskId)
  const engineAttempt = Number(task.attempts ?? 0)
  if (leaseRecord?.lease) {
    return ctx.leaseManager.verify({ taskId: task.taskId, fence: expectedFence })
  }
  const statusOk = !requireRunning || task.status === 'running'
  if (statusOk && Number.isInteger(expectedFence) && engineAttempt >= 1 && expectedFence === engineAttempt) {
    return { ok: true, lease: null, engineAuthority: { taskId: task.taskId, attempt: engineAttempt } }
  }
  return fail(
    CommandCode.STALE_FENCE,
    `task ${task.taskId} holds no command-plane lease and expectedFence ${expectedFence} does not match the engine dispatch attempt ${engineAttempt}`,
    { attempt: engineAttempt, status: task.status },
  )
}

async function handleAssign(ctx, payload) {
  const loaded = await loadTask(ctx, payload.taskId)
  if (!loaded.ok) return loaded.result
  const task = loaded.task
  if (!hasFunction(ctx.admission, 'state')) return fail(CommandCode.BLOCKED, 'dispatch admission state is unavailable; assigning fails closed')
  const admissionState = await ctx.admission.state()
  if (admissionState?.open !== true) return fail(CommandCode.BLOCKED, 'dispatch admission is closed; resume dispatch before assigning', { admission: admissionState ?? null })
  const executor = payload.executor ?? task.executor ?? null
  if (!executor) return fail(CommandCode.UNSUPPORTED, `task ${task.taskId} has no routed executor and none was provided`)
  if (!hasFunction(ctx.adapters, 'capability')) return fail(CommandCode.UNSUPPORTED, 'no adapter capability source is configured')
  const capability = await ctx.adapters.capability(executor)
  if (capability?.available !== true) return fail(CommandCode.UNSUPPORTED, `no verified adapter is available for executor ${executor}; nothing was dispatched`, { capability: capability ?? null })
  const blocked = requireEngine(ctx, 'assign', 'task.assign')
  if (blocked) return blocked
  const existing = await ctx.leases.get(payload.taskId)
  const now = ctx.clock()
  let handoff = null
  if (existing?.lease) {
    // A live lease is an ownership conflict, not a handoff question: reporting it
    // as LEASE_HELD tells the caller to wait, while a handoff proof would wrongly
    // imply the previous writer merely needs proving stopped.
    if (existing.lease.expiresAt > now) {
      return fail(CommandCode.LEASE_HELD, `task ${payload.taskId} already has a live write lease held by ${existing.lease.owner} (fence ${existing.lease.fence})`, { fence: existing.lease.fence, owner: existing.lease.owner })
    }
    handoff = await proveHandoff({ taskId: payload.taskId, task, runtime: ctx.runtime, sessions: ctx.sessions, checkpoints: ctx.checkpoints })
    if (!handoff.ok) return handoff
  }
  const claim = await ctx.leaseManager.claim({ taskId: payload.taskId, attempt: Number(task.attempts ?? 0) + 1, ttlMs: payload.ttlMs, handoff: handoff ? { proven: true } : undefined })
  if (!claim.ok) return claim
  let dispatched
  try {
    dispatched = await ctx.engine.assign({ task, executor, lease: claim.lease, reason: payload.reason ?? null, requestId: payload.requestId })
  } catch (error) {
    await ctx.leaseManager.release({ taskId: payload.taskId, fence: claim.lease.fence }).catch(() => {})
    return fail(CommandCode.BLOCKED, `engine.assign failed before acknowledging dispatch (${error?.message ?? 'unknown error'}); the lease was released`, { attempt: claim.lease.attempt })
  }
  if (dispatched?.accepted !== true || !dispatched.evidence) {
    await ctx.leaseManager.release({ taskId: payload.taskId, fence: claim.lease.fence }).catch(() => {})
    return fail(CommandCode.BLOCKED, 'dispatch was not acknowledged with runtime evidence; the lease was released', { engine: dispatched ?? null })
  }
  return ok({ taskId: task.taskId, executor, lease: claim.lease, attempt: claim.lease.attempt, dispatch: dispatched.evidence })
}

async function handleReassign(ctx, payload) {
  const loaded = await loadTask(ctx, payload.taskId)
  if (!loaded.ok) return loaded.result
  const task = loaded.task
  const verified = await ctx.leaseManager.verify({ taskId: payload.taskId, fence: payload.expectedFence })
  if (!verified.ok) return verified
  const blocked = requireEngine(ctx, 'reassign', 'task.reassign')
  if (blocked) return blocked
  const handoff = await proveHandoff({ taskId: payload.taskId, task, runtime: ctx.runtime, sessions: ctx.sessions, checkpoints: ctx.checkpoints })
  if (!handoff.ok) return handoff
  const claim = await ctx.leaseManager.claim({ taskId: payload.taskId, attempt: Number(task.attempts ?? 0) + 1, ttlMs: payload.ttlMs, handoff: { proven: true }, supersedeOwn: true })
  if (!claim.ok) return claim
  const out = await ctx.engine.reassign({ task, lease: claim.lease, previous: verified.lease, handoff: handoff.proven, executor: payload.executor ?? task.executor ?? null, reason: payload.reason ?? null, requestId: payload.requestId }).catch(async (error) => {
    await ctx.leaseManager.release({ taskId: payload.taskId, fence: claim.lease.fence }).catch(() => {})
    return { accepted: false, error: `engine.reassign failed before acknowledging dispatch (${error?.message ?? 'unknown error'})` }
  })
  if (out?.accepted !== true || !out.evidence) {
    await ctx.leaseManager.release({ taskId: payload.taskId, fence: claim.lease.fence }).catch(() => {})
    return fail(CommandCode.BLOCKED, 'reassignment was not acknowledged with runtime evidence; the new lease was released', { engine: out ?? null })
  }
  return ok({ taskId: task.taskId, lease: claim.lease, previousFence: verified.lease.fence, handoff: handoff.proven, dispatch: out.evidence })
}

async function handleResume(ctx, payload) {
  const loaded = await loadTask(ctx, payload.taskId)
  if (!loaded.ok) return loaded.result
  const task = loaded.task
  // Most tasks are dispatched by the engine and hold no command-plane lease; their attempt is the fence.
  const verified = await verifyTaskFence(ctx, task, payload.expectedFence)
  if (!verified.ok) return verified
  const blocked = requireEngine(ctx, 'resume', 'task.resume')
  if (blocked) return blocked
  const handoff = await proveHandoff({ taskId: payload.taskId, task, runtime: ctx.runtime, sessions: ctx.sessions, checkpoints: ctx.checkpoints })
  if (!handoff.ok) return handoff
  const claim = await ctx.leaseManager.claim({ taskId: payload.taskId, attempt: Number(task.attempts ?? 0) + 1, ttlMs: payload.ttlMs, handoff: { proven: true }, supersedeOwn: true })
  if (!claim.ok) return claim
  const out = await ctx.engine.resume({ task, lease: claim.lease, handoff: handoff.proven, reason: payload.reason ?? null, requestId: payload.requestId }).catch(async (error) => {
    await ctx.leaseManager.release({ taskId: payload.taskId, fence: claim.lease.fence }).catch(() => {})
    return { accepted: false, error: `engine.resume failed before acknowledging dispatch (${error?.message ?? 'unknown error'})` }
  })
  if (out?.accepted !== true || !out.evidence) {
    await ctx.leaseManager.release({ taskId: payload.taskId, fence: claim.lease.fence }).catch(() => {})
    return fail(CommandCode.BLOCKED, 'resume was not acknowledged with runtime evidence; the new lease was released', { engine: out ?? null })
  }
  return ok({ taskId: task.taskId, lease: claim.lease, previousFence: verified.lease?.fence ?? verified.engineAuthority?.attempt ?? null, handoff: handoff.proven, dispatch: out.evidence })
}

/** Cancel a task that has not started writing yet, or one whose loop or CLI process
 * the engine owns and can end itself. Any other running task must have its worker
 * stopped first: cancelling under a live writer would orphan its effects.
 */
async function handleCancel(ctx, payload) {
  const loaded = await loadTask(ctx, payload.taskId)
  if (!loaded.ok) return loaded.result
  const task = loaded.task
  if (task.status === 'cancelled') return ok({ taskId: task.taskId, status: 'cancelled', alreadyCancelled: true })
  // G1.4: một running task axio-dispatcher hủy được NGAY — loop owner là adapter
  // in-process (không có worker process để "stop first"); engine.cancel sẽ đưa
  // yêu cầu tới đúng adapter qua cancel seam. Running task executor khác vẫn
  // phải stop worker trước (quy tắc cũ giữ nguyên).
  const engineOwned = task.status === 'running' && (task.executor === 'axio-dispatcher' || BYOA_EXECUTORS.includes(task.executor))
  if (task.status !== 'accepted' && !engineOwned) {
    return fail(CommandCode.BLOCKED, `task ${task.taskId} is ${task.status}; only an accepted task can be cancelled — stop its worker first for a running task`, { status: task.status })
  }
  const blocked = requireEngine(ctx, 'cancel', 'task.cancel')
  if (blocked) return blocked
  const out = await ctx.engine.cancel({ task, reason: payload.reason ?? null, requestId: payload.requestId })
  if (out?.accepted !== true || !out.evidence) {
    return fail(CommandCode.BLOCKED, 'the engine did not confirm the cancellation with evidence', { engine: out ?? null })
  }
  return ok({ taskId: task.taskId, status: task.status, evidence: out.evidence })
}

/** R5: heartbeat có kiểm soát — gia hạn command-plane lease của task đang chạy.
 * Đi qua pipeline serialize + requestId claim như mọi command (idempotent với
 * replay, không race chính nó). Đúng owner/fence và lease còn hạn ⇒ renew OK với
 * ttlMs trong clamp [5s, 600s] (đủ phủ một cli_run dài tới hard-cap 300s khi được
 * heartbeat đều). Sai fence/owner ⇒ STALE_FENCE; lease hết hạn thật (không heartbeat
 * kịp) ⇒ LEASE_EXPIRED — fail-closed giữ nguyên.
 */
async function handleHeartbeat(ctx, payload) {
  const loaded = await loadTask(ctx, payload.taskId)
  if (!loaded.ok) return loaded.result
  const task = loaded.task
  if (task.status !== 'running') {
    return fail(CommandCode.BLOCKED, `task ${task.taskId} is ${task.status}; heartbeat only extends lease of a running task`, { status: task.status })
  }
  const renewed = await ctx.leaseManager.renew({ taskId: payload.taskId, fence: payload.expectedFence, ttlMs: payload.ttlMs })
  if (!renewed.ok) return renewed
  return ok({ taskId: task.taskId, status: task.status, lease: renewed.lease, heartbeat: true })
}

async function handleCheckpoint(ctx, payload) {
  const blocked = requireEngine(ctx, 'checkpointTask', 'task.checkpoint')
  if (blocked) return blocked
  const loaded = await loadTask(ctx, payload.taskId)
  if (!loaded.ok) return loaded.result
  const task = loaded.task
  let verified = null
  if (payload.expectedFence !== undefined) {
    verified = await verifyTaskFence(ctx, task, payload.expectedFence)
    if (!verified.ok) return verified
  }
  let out
  try {
    out = await ctx.engine.checkpointTask(task.taskId, {
      message: payload.message ?? undefined,
      requestId: payload.requestId,
      fence: verified?.lease?.fence ?? verified?.engineAuthority?.attempt ?? null,
    })
  } catch (error) {
    return fail(CommandCode.BLOCKED, error?.message ?? 'checkpoint failed', { engineErrorCode: error?.code ?? null })
  }
  if (!out || out.ok !== true) {
    return fail(CommandCode.BLOCKED, out?.reason ?? out?.error ?? out?.message ?? 'checkpoint failed', { engine: out ?? null })
  }
  return ok({
    taskId: task.taskId,
    sha: out.sha ?? out.checkpoint?.sha ?? null,
    ref: out.ref ?? out.checkpoint?.ref ?? null,
    turn: out.turn ?? out.checkpoint?.turn ?? null,
    changed: out.changed ?? null,
    checkpoint: out.checkpoint ?? out,
  })
}

async function handleRollback(ctx, payload) {
  const blocked = requireEngine(ctx, 'rollbackTask', 'task.rollback')
  if (blocked) return blocked
  if (payload.toCheckpoint === undefined && payload.sha === undefined) {
    return fail(CommandCode.INVALID_COMMAND, 'task.rollback requires either toCheckpoint or sha')
  }
  const loaded = await loadTask(ctx, payload.taskId)
  if (!loaded.ok) return loaded.result
  const task = loaded.task
  const verified = await verifyTaskFence(ctx, task, payload.expectedFence)
  if (!verified.ok) return verified
  const fence = verified.lease?.fence ?? verified.engineAuthority?.attempt ?? null
  let out
  try {
    out = await ctx.engine.rollbackTask(task.taskId, {
      toCheckpoint: payload.toCheckpoint,
      sha: payload.sha,
      requestId: payload.requestId,
      fence,
    })
  } catch (error) {
    return fail(CommandCode.BLOCKED, error?.message ?? 'rollback failed', { engineErrorCode: error?.code ?? null })
  }
  if (!out || out.ok !== true) {
    return fail(CommandCode.BLOCKED, out?.reason ?? out?.error ?? out?.message ?? 'rollback failed', { engine: out ?? null })
  }
  return ok({
    taskId: task.taskId,
    fence,
    sha: out.sha ?? null,
    toCheckpoint: payload.toCheckpoint ?? null,
    rollback: out,
  })
}

async function handleMerge(ctx, payload) {
  const blocked = requireEngine(ctx, 'mergeTask', 'task.merge')
  if (blocked) return blocked
  const loaded = await loadTask(ctx, payload.taskId)
  if (!loaded.ok) return loaded.result
  const task = loaded.task
  if (['running', 'verifying', 'recovering', 'interrupted'].includes(task.status)) {
    return fail(CommandCode.BLOCKED, `task ${task.taskId} is ${task.status}; its worktree can still change, so it cannot be merged yet`, { status: task.status })
  }
  let verified = null
  if (payload.expectedFence !== undefined) {
    verified = await verifyTaskFence(ctx, task, payload.expectedFence)
    if (!verified.ok) return verified
  }
  let out
  try {
    out = await ctx.engine.mergeTask(task.taskId, {
      targetBranch: payload.targetBranch,
      requestId: payload.requestId,
      fence: verified?.lease?.fence ?? verified?.engineAuthority?.attempt ?? null,
    })
  } catch (error) {
    if (error?.code === 'MERGE_CONFLICT') {
      return fail(CommandCode.CONFLICT, error.message, {
        mergeCode: 'MERGE_CONFLICT',
        conflicts: error.detail?.conflicts ?? error.conflicts ?? [],
      })
    }
    return fail(CommandCode.BLOCKED, error?.message ?? 'merge failed', { engineErrorCode: error?.code ?? null })
  }
  if (out?.code === 'MERGE_CONFLICT') {
    return fail(CommandCode.CONFLICT, out.reason ?? `merge conflict while merging task ${task.taskId}`, {
      mergeCode: 'MERGE_CONFLICT',
      conflicts: out.conflicts ?? [],
      branch: out.branch ?? null,
      targetBranch: out.targetBranch ?? null,
      engine: out,
    })
  }
  if (!out || out.ok !== true) {
    return fail(CommandCode.BLOCKED, out?.reason ?? out?.error ?? out?.message ?? 'merge failed', { engine: out ?? null })
  }
  return ok({
    taskId: task.taskId,
    sha: out.sha ?? null,
    branch: out.branch ?? null,
    targetBranch: out.targetBranch ?? null,
    merge: out,
  })
}

async function handleCreatePullRequest(ctx, payload) {
  const blocked = requireEngine(ctx, 'createTaskPullRequest', 'task.pr')
  if (blocked) return blocked
  const loaded = await loadTask(ctx, payload.taskId)
  if (!loaded.ok) return loaded.result
  const task = loaded.task
  let out
  try {
    out = await ctx.engine.createTaskPullRequest(task.taskId, {
      title: payload.title,
      body: payload.body,
      base: payload.base,
      requestId: payload.requestId,
    })
  } catch (error) {
    return fail(CommandCode.BLOCKED, error?.message ?? 'pull request creation failed', { engineErrorCode: error?.code ?? null })
  }
  if (!out || out.ok !== true) {
    return fail(CommandCode.BLOCKED, out?.reason ?? out?.error ?? out?.message ?? 'pull request creation failed', { engine: out ?? null })
  }
  return ok({
    taskId: task.taskId,
    url: out.url ?? null,
    branch: out.branch ?? null,
    base: out.base ?? null,
    title: out.title ?? null,
    pr: out,
  })
}

async function handleToggleFullAccess(ctx, payload) {
  const blocked = requireEngine(ctx, 'setFullAccessMode', 'sandbox.toggleFullAccess')
  if (blocked) return blocked
  let out
  try {
    out = await ctx.engine.setFullAccessMode({
      enabled: payload.enabled,
      reason: payload.reason,
      requestId: payload.requestId,
      by: ctx.principal?.id ?? 'supervisor',
    })
  } catch (error) {
    return fail(CommandCode.BLOCKED, error?.message ?? 'failed to toggle full access mode', { engineErrorCode: error?.code ?? null })
  }
  if (!out || out.ok === false) {
    return fail(CommandCode.BLOCKED, out?.reason ?? out?.error ?? 'failed to toggle full access mode', { engine: out ?? null })
  }
  return ok({
    enabled: out.enabled ?? payload.enabled,
    reason: payload.reason,
    evidence: out.evidence ?? out,
  })
}

async function handleAdapterDescribe(ctx) {
  if (!hasFunction(ctx.adapterRegistry, 'describe')) return fail(CommandCode.UNSUPPORTED, 'adapter.describe needs an engine adapter registry')
  const adapters = ctx.adapterRegistry.describe()
  return ok({ adapters })
}

async function handleAdapterTest(ctx, payload) {
  if (!hasFunction(ctx.adapterRegistry, 'probe')) return fail(CommandCode.UNSUPPORTED, 'adapter.test needs an engine adapter registry')
  try {
    const probe = await ctx.adapterRegistry.probe(payload.adapterId)
    return ok({ adapterId: payload.adapterId, ...probe })
  } catch (error) {
    if (error?.code === 'adapter-unknown') return fail(CommandCode.INVALID_COMMAND, error.message)
    return fail(CommandCode.INTERNAL, `adapter probe failed: ${String(error?.message ?? error).slice(0, 200)}`)
  }
}

async function handleAdapterToggle(ctx, payload, disabled) {
  if (!hasFunction(ctx.adapterRegistry, 'setEnabled')) return fail(CommandCode.UNSUPPORTED, 'adapter enable/disable needs an engine adapter registry')
  try {
    const out = ctx.adapterRegistry.setEnabled(payload.adapterId, { disabled, reason: payload.reason ?? null, requestId: payload.requestId })
    const state = ctx.adapterRegistry.describe().find((a) => a.id === payload.adapterId) ?? null
    return ok({
      adapterId: payload.adapterId,
      disabled: out.disabled,
      unchanged: out.unchanged === true,
      state,
      evidence: {
        event: disabled ? 'axio.adapter.disabled' : 'axio.adapter.enabled',
        journalled: out.unchanged !== true,
        admissionBlocked: disabled === true,
      },
    })
  } catch (error) {
    if (error?.code === 'adapter-unknown') return fail(CommandCode.INVALID_COMMAND, error.message)
    return fail(CommandCode.INTERNAL, `adapter toggle failed: ${String(error?.message ?? error).slice(0, 200)}`)
  }
}

async function handlePause(ctx, payload) {
  if (!hasFunction(ctx.admission, 'pause')) return fail(CommandCode.UNSUPPORTED, 'dispatch.pause needs admission.pause, which this deployment does not expose')
  const out = await ctx.admission.pause({ reason: payload.reason ?? 'supervisor pause', requestId: payload.requestId, expectedSeq: payload.expectedSeq, journalHead: ctx.journalHead })
  if (out?.paused !== true || !out.evidence) return fail(CommandCode.BLOCKED, out?.reason ?? 'admission did not confirm a paused state with evidence; no dispatch was paused', { admission: out ?? null })
  return ok({ paused: true, inFlight: out.inFlight ?? null, evidence: out.evidence })
}

async function handleResumeDispatch(ctx, payload) {
  if (!hasFunction(ctx.admission, 'resume')) return fail(CommandCode.UNSUPPORTED, 'dispatch.resume needs admission.resume, which this deployment does not expose')
  const out = await ctx.admission.resume({ reason: payload.reason ?? 'supervisor resume', requestId: payload.requestId, expectedSeq: payload.expectedSeq, journalHead: ctx.journalHead })
  if (out?.open !== true || !out.evidence) return fail(CommandCode.BLOCKED, out?.reason ?? 'admission did not confirm an open state with evidence', { admission: out ?? null })
  return ok({ open: true, inFlight: out.inFlight ?? null, evidence: out.evidence })
}

async function handleWorkerStop(ctx, payload) {
  // Two authorities can hold a running worker: the command plane (lease with a
  // fence from axio.task.lease.claimed) and the engine's own auto-dispatch (the
  // dispatch attempt is the natural fence). A stop is only honoured when the
  // caller's fence matches the authority that actually owns the worker.
  const loaded = await loadTask(ctx, payload.taskId)
  if (!loaded.ok) return loaded.result
  const task = loaded.task
  const verified = await verifyTaskFence(ctx, task, payload.expectedFence, { requireRunning: true })
  if (!verified.ok) return verified
  if (!hasFunction(ctx.runtime, 'handles')) return fail(CommandCode.UNSUPPORTED, 'worker.stop needs runtime.handles, which this deployment does not expose; no process was signalled')
  const handles = await ctx.runtime.handles(payload.taskId)
  if (!Array.isArray(handles)) return fail(CommandCode.BLOCKED, 'runtime did not return the handles it owns for this task')
  // Q2 (REVIEW-7): the UI never names processes. When no handle id is given, the
  // backend resolves the live worker itself and only proceeds when exactly one
  // owned live handle exists — ambiguity and absence both refuse honestly.
  let handleId = payload.handleId ?? null
  if (handleId === null) {
    const live = handles.filter((entry) => entry && entry.owned !== false && entry.alive !== false)
    if (live.length === 0) return fail(CommandCode.BLOCKED, `task ${payload.taskId} has no live owned worker to stop`, { known: handles.map((entry) => entry?.handleId ?? null).slice(0, 20) })
    if (live.length > 1) return fail(CommandCode.CONFLICT, `task ${payload.taskId} has ${live.length} live owned workers; refusing to guess which one to stop`, { live: live.map((entry) => entry.handleId) })
    handleId = live[0].handleId
  }
  const handle = handles.find((entry) => entry && entry.handleId === handleId && entry.owned !== false)
  if (!handle) return fail(CommandCode.BLOCKED, `handle ${handleId} is not owned by this runtime; refusing to signal an arbitrary process`, { known: handles.map((entry) => entry?.handleId ?? null).slice(0, 20) })
  if (!hasFunction(ctx.runtime, 'stop')) return fail(CommandCode.UNSUPPORTED, 'worker.stop needs runtime.stop, which this deployment does not expose; no process was signalled')
  const stopFence = verified.lease?.fence ?? verified.engineAuthority?.attempt ?? null
  const out = await ctx.runtime.stop({ handleId, taskId: payload.taskId, fence: stopFence, reason: payload.reason })
  if (out?.stopped !== true || !out.evidence) return fail(CommandCode.BLOCKED, 'runtime did not prove the worker stopped; no success is reported', { runtime: out ?? null })
  return ok({ handleId, fence: stopFence, authority: verified.engineAuthority ? 'engine' : 'command-plane', evidence: out.evidence })
}

function discussFailure(out, fallback) {
  const known = Object.values(CommandCode)
  const code = known.includes(out?.code) ? out.code : (out?.status === 404 ? CommandCode.NOT_FOUND : out?.status === 409 ? CommandCode.CONFLICT : out?.status === 422 ? CommandCode.INVALID_COMMAND : CommandCode.BLOCKED)
  const details = {}
  if (out?.currentFence !== undefined) details.currentFence = out.currentFence
  if (out?.currentTurnId !== undefined) details.currentTurnId = out.currentTurnId
  return fail(code, out?.reason ?? fallback, Object.keys(details).length ? details : {})
}

async function handleDiscussStart(ctx, payload) {
  const blocked = requireEngine(ctx, 'startDiscuss', 'discuss.start')
  if (blocked) return blocked
  const out = await ctx.engine.startDiscuss({
    topic: payload.topic,
    participants: payload.participants,
    rounds: payload.rounds,
    tokenBudget: payload.tokenBudget,
    requestId: payload.requestId,
  })
  if (out?.ok !== true) return discussFailure(out, 'discussion could not start')
  return ok({ discussion: out.discussion })
}

async function handleDiscussStop(ctx, payload) {
  const blocked = requireEngine(ctx, 'stopDiscuss', 'discuss.stop')
  if (blocked) return blocked
  const out = await ctx.engine.stopDiscuss({ discussId: payload.discussId, reason: payload.reason ?? null })
  if (out?.ok !== true) return discussFailure(out, 'discussion could not be stopped')
  return ok({ discussion: out.discussion, unchanged: out.unchanged === true })
}

async function handleDiscussTurnAppend(ctx, payload) {
  const blocked = requireEngine(ctx, 'appendDiscussTurn', 'discuss.turn.append')
  if (blocked) return blocked
  const out = await ctx.engine.appendDiscussTurn({
    discussId: payload.discussId,
    turnId: payload.turnId,
    participant: payload.participant,
    fence: payload.fence,
    text: payload.text,
    tokens: payload.tokens ?? null,
    durationMs: payload.durationMs ?? null,
  })
  if (out?.ok !== true) return discussFailure(out, 'turn was not appended')
  return ok({ discussion: out.discussion })
}

async function handleDiscussApprove(ctx, payload) {
  const blocked = requireEngine(ctx, 'approveDiscuss', 'discuss.approve')
  if (blocked) return blocked
  const out = await ctx.engine.approveDiscuss({
    discussId: payload.discussId,
    approvedBy: payload.approvedBy ?? ctx.principal?.id ?? 'supervisor',
  })
  if (out?.ok !== true) return discussFailure(out, 'discussion could not be approved')
  return ok({ discussion: out.discussion })
}

async function handleDesktopRelease(ctx, payload) {
  if (!hasFunction(ctx.runtime, 'desktopHandles') || !hasFunction(ctx.runtime, 'releaseDesktop')) {
    return fail(CommandCode.UNSUPPORTED, 'desktop.release needs runtime.desktopHandles/releaseDesktop, which this deployment does not expose')
  }
  const handles = await ctx.runtime.desktopHandles()
  if (!Array.isArray(handles)) return fail(CommandCode.BLOCKED, 'runtime did not return the desktop handles it owns')
  const handle = handles.find((entry) => entry && entry.handleId === payload.handleId && entry.owned !== false)
  if (!handle) return fail(CommandCode.BLOCKED, `desktop handle ${payload.handleId} is not owned by this runtime`, { known: handles.map((entry) => entry?.handleId ?? null).slice(0, 20) })
  const out = await ctx.runtime.releaseDesktop({ handleId: payload.handleId, reason: payload.reason })
  if (out?.released !== true || !out.evidence) return fail(CommandCode.BLOCKED, 'runtime did not prove the desktop handle was released', { runtime: out ?? null })
  return ok({ handleId: payload.handleId, evidence: out.evidence })
}

async function handleEmergencyStop(ctx, payload) {
  const ports = [ctx.admission?.pause, ctx.runtime?.drain, ctx.runtime?.releaseOwned, ctx.engine?.stop]
  if (ports.some((fn) => typeof fn !== 'function')) {
    return fail(CommandCode.UNSUPPORTED, 'emergency cleanup ports are incomplete; nothing was stopped', { required: ['admission.pause', 'runtime.drain', 'runtime.releaseOwned', 'engine.stop'] })
  }
  const paused = await ctx.admission.pause({ reason: payload.reason, emergency: true, requestId: payload.requestId })
  if (paused?.paused !== true || !paused.evidence) return fail(CommandCode.BLOCKED, 'admission could not be closed; emergency stop aborted before touching workers', { admission: paused ?? null })
  const drained = await ctx.runtime.drain({ timeoutMs: payload.timeoutMs ?? 15000 })
  if (!drained || typeof drained.pending !== 'number') return fail(CommandCode.BLOCKED, 'runtime drain did not report outstanding work; emergency stop is incomplete', { drain: drained ?? null, admission: paused.evidence })
  const stopped = await ctx.engine.stop({ reason: payload.reason, requestId: payload.requestId })
  const released = await ctx.runtime.releaseOwned()
  const failed = Array.isArray(released?.failed) ? released.failed : null
  // The first drain counts workers that were still alive; only what survives the release is outstanding.
  if (drained.drained !== true) Object.assign(drained, await ctx.runtime.drain({ timeoutMs: 0 }))
  if (drained.drained !== true || failed === null || failed.length > 0) {
    return fail(CommandCode.BLOCKED, 'cleanup is incomplete; in-flight work or owned handles remain', {
      admission: paused.evidence, drain: drained, release: released ?? null, engineStop: stopped?.evidence ?? null,
    })
  }
  return ok({
    admission: 'paused',
    drained,
    released: released.released ?? [],
    engineStop: stopped?.evidence ?? null,
  })
}
