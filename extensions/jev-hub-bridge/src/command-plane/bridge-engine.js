/** Thin adapter from the command plane to the existing bridge engine and executors.
 *
 * Capability answers come from the executor itself (a real `HubExecutor` health
 * probe or BYOA `adapter.detect()`), never from a constant. Acceptance is only
 * reported when the engine emitted `axio.task.dispatched` after its executor call,
 * so there is no fake ACK.
 */
import { BYOA_EXECUTORS } from '../contract.js'

const BYOA_SET = new Set(BYOA_EXECUTORS)

export function createBridgeEnginePorts({ engine, store, hubExecutor = null, maxEvents = 1000000 } = {}) {
  if (!engine || typeof engine.dispatchTask !== 'function') throw new Error('bridge engine adapter requires the existing BridgeEngine')
  if (!store || typeof store.eventsSince !== 'function' || !Number.isInteger(store.eventSeq)) throw new Error('bridge engine adapter requires the existing bridge store')
  if (!hubExecutor || typeof hubExecutor.health !== 'function') throw new Error('bridge engine adapter requires the existing HubExecutor')
  const events = () => store.eventsSince(0, maxEvents)

  /** Shared dispatch body: only accepts when the engine really emitted the event.
   * @param {object} options Dispatch inputs.
   * @returns {Promise<object>} Acknowledgement carrying engine evidence.
   */
  async function dispatch({ task, executor, requestId, lease, previousFence = null, resumed = false, requeue = false }) {
    const canDispatchByoa = BYOA_SET.has(executor) && Boolean(engine.executors?.has?.(executor))
    if (executor !== 'hub-orchestrator' && !canDispatchByoa) {
      return { accepted: false, reason: `bridge adapter does not implement ${executor} dispatch` }
    }
    // A handoff or resume takes over a task whose previous worker is gone. The
    // engine dispatches from `accepted` or from the recovery path, so the task is
    // walked along legal transitions only. `blocked`, `done`, `failed` and
    // `cancelled` are terminal: no command may revive them.
    if (requeue && task.status !== 'accepted') {
      const from = task.status
      if (from === 'running') engine.setTask(task, 'interrupted', 'command plane took ownership; previous worker no longer holds the task')
      else if (from !== 'interrupted' && from !== 'recovering') {
        return { accepted: false, reason: `task ${task.taskId} is ${from}; only running, interrupted or recovering tasks can be handed off` }
      }
      if (task.status === 'interrupted') engine.setTask(task, 'recovering', 'command plane resume after handoff')
    }
    if (!['accepted', 'recovering'].includes(task.status)) return { accepted: false, reason: `task ${task.taskId} is ${task.status}, which is not a dispatchable state` }
    const before = store.eventSeq
    await engine.dispatchTask(task)
    const dispatched = events().filter((event) => event.type === 'axio.task.dispatched' && event.taskId === task.taskId && event.seq > before).at(-1) ?? null
    if (!dispatched) {
      return { accepted: false, reason: task.statusReason ?? `dispatch produced no axio.task.dispatched evidence (status ${task.status})`, task: { status: task.status, reason: task.statusReason ?? null } }
    }
    return {
      accepted: true,
      evidence: {
        executor,
        taskId: task.taskId,
        requestId,
        status: task.status,
        attempt: task.attempts,
        eventSeq: dispatched.seq,
        eventType: dispatched.type,
        previousFence,
        resumed,
        hubTaskId: task.hub?.hubTaskId ?? null,
        runId: task.hub?.runId ?? null,
        engineLease: task.lease ?? null,
        commandLeaseFence: lease?.fence ?? null,
      },
    }
  }

  return {
    adapters: {
      /** Probe the executor itself; unavailable executors never dispatch. */
      capability: async (executor) => {
        if (executor === 'hub-orchestrator') {
          try {
            const health = await hubExecutor.health()
            return { available: true, id: executor, evidence: { source: 'hub /v1/health', projectRoot: health?.project_root ?? null } }
          } catch (error) {
            return { available: false, id: executor, reason: `hub health failed: ${error?.message ?? 'unknown error'}` }
          }
        }
        if (executor === 'dsh-agent-loop') {
          return { available: false, id: executor, reason: 'dsh dispatch is not implemented by this worker; it would spawn a model-backed CLI' }
        }
        if (BYOA_SET.has(executor)) {
          const adapter = engine.executors?.get?.(executor) ?? null
          if (!adapter || typeof adapter.detect !== 'function') {
            return { available: false, id: executor, reason: `BYOA executor ${executor} is not registered in engine.executors` }
          }
          try {
            const probe = await adapter.detect()
            if (probe?.available === true) {
              return { available: true, id: executor, evidence: { source: `${executor}.detect()`, version: probe.version ?? null, binaryPath: probe.binaryPath ?? null } }
            }
            return { available: false, id: executor, reason: `${executor} CLI binary is not installed or unavailable` }
          } catch (error) {
            return { available: false, id: executor, reason: `${executor} probe failed: ${error?.message ?? 'unknown error'}` }
          }
        }
        return { available: false, id: String(executor), reason: `executor ${executor} has no bridge adapter` }
      },
    },
    // G2: Apps Center điều hành adapter qua port riêng — describe/probe/toggle
    // đọc và ghi qua BridgeEngine (journal một writer), không lộ engine thô.
    adapterRegistry: {
      describe: () => engine.describeAdapters(),
      probe: (adapterId) => engine.adapterProbe(adapterId),
      setEnabled: (adapterId, opts = {}) => engine.setAdapterEnabled(adapterId, opts),
    },
    engine: {
      /** Dispatch through BridgeEngine.dispatchTask and report its evidence. */
      assign: ({ task, executor, lease, requestId }) => dispatch({ task, executor, lease, requestId }),
      /** Supersede the previous writer, which the plane already proved stopped. */
      reassign: ({ task, lease, previous, executor, requestId }) => dispatch({ task, executor: executor ?? task.executor, lease, requestId, previousFence: previous?.fence ?? null, requeue: true }),
      /** Restart an interrupted task from its recorded checkpoint. */
      resume: ({ task, lease, requestId }) => dispatch({ task, executor: task.executor, lease, requestId, requeue: true }),
      /** Cancel a task that has not started writing, through the engine's own transition. */
      cancel: ({ task, reason, requestId }) => {
        if (task.status === 'accepted') {
          engine.setTask(task, 'cancelled', reason ?? 'cancelled by supervisor command')
          engine.finishTask(task)
          return { accepted: true, evidence: { source: 'bridge-engine.cancel', taskId: task.taskId, status: task.status, requestId: requestId ?? null } }
        }
        // G1.4: một running task axio-dispatcher KHÔNG có worker process — loop
        // owner là adapter in-process; cancel phải tới ĐÚNG owner đó (hợp tác:
        // không unit mới sau yêu cầu). Task kết thúc bởi engine khi vòng trả
        // stoppedBy 'cancelled' — blocked 'cancelled by operator', không tự retry.
        if (task.status === 'running' && task.executor === 'axio-dispatcher' && typeof engine.dispatcher?.requestCancel === 'function') {
          const ack = engine.dispatcher.requestCancel(task.taskId)
          if (ack?.requested !== true) return { accepted: false, reason: ack?.reason ?? 'dispatcher has no active run for this task' }
          engine.ev('axio.task.cancel.requested', {
            goalId: task.goalId, taskId: task.taskId,
            payload: { runId: task.loopOwner?.runId ?? null, attemptId: task.loopOwner?.attemptId ?? null, requestId: requestId ?? null, reason: reason ?? null, by: 'command-plane' },
          })
          return { accepted: true, evidence: { source: 'bridge-engine.cancel:dispatcher-loop', taskId: task.taskId, runId: ack.loopId ?? task.loopOwner?.runId ?? null, cooperative: true, requestId: requestId ?? null } }
        }
        return { accepted: false, reason: `task ${task.taskId} is ${task.status}, not accepted or a cancellable running dispatcher task` }
      },
      /** Stop admitting new work; Mission Control owns admission through the gate. */
      stop: async ({ reason }) => ({ evidence: { source: 'bridge-engine.stop', stopped: engine.stopped === true, reason: reason ?? null, at: new Date().toISOString() } }),
      ...(typeof engine.checkpointTask === 'function'
        ? { checkpointTask: (taskId, opts) => engine.checkpointTask(taskId, opts) }
        : {}),
      ...(typeof engine.rollbackTask === 'function'
        ? { rollbackTask: (taskId, opts) => engine.rollbackTask(taskId, opts) }
        : {}),
      ...(typeof engine.mergeTask === 'function'
        ? { mergeTask: (taskId, opts) => engine.mergeTask(taskId, opts) }
        : {}),
      ...(typeof engine.createTaskPullRequest === 'function'
        ? { createTaskPullRequest: (taskId, opts) => engine.createTaskPullRequest(taskId, opts) }
        : {}),
      ...(typeof engine.setFullAccessMode === 'function'
        ? { setFullAccessMode: (opts) => engine.setFullAccessMode(opts) }
        : {}),
    },
  }
}
