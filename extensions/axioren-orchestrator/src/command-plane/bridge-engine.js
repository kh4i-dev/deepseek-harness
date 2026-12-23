/** Thin adapter from the command plane to the existing bridge engine and executors.
 *
 * Capability answers come from the native executors (`axio-dispatcher`,
 * `dsh-agent-loop`) or BYOA `adapter.detect()`, never from a fake constant.
 * Acceptance is only reported when the engine emitted `axio.task.dispatched`
 * after its executor call, so there is no fake ACK.
 */
import { BYOA_EXECUTORS } from '../contract.js'
import { dshAgentLoopAvailability } from '../adapter-registry.js'
import { BYOA_STOP_TIMEOUT_MS, withinTime } from './host-ports.js'

const BYOA_SET = new Set(BYOA_EXECUTORS)

export function createBridgeEnginePorts({ engine, store, maxEvents = 1000000, byoaStopTimeoutMs = BYOA_STOP_TIMEOUT_MS } = {}) {
  if (!engine || typeof engine.dispatchTask !== 'function') throw new Error('bridge engine adapter requires the existing BridgeEngine')
  if (!store || typeof store.eventsSince !== 'function' || !Number.isInteger(store.eventSeq)) throw new Error('bridge engine adapter requires the existing bridge store')
  const events = () => store.eventsSince(0, maxEvents)

  /** Shared dispatch body: only accepts when the engine really emitted the event.
   * @param {object} options Dispatch inputs.
   * @returns {Promise<object>} Acknowledgement carrying engine evidence.
   */
  async function dispatch({ task, executor, requestId, lease, previousFence = null, resumed = false, requeue = false }) {
    const canDispatchByoa = BYOA_SET.has(executor) && Boolean(engine.executors?.has?.(executor))
    if (executor !== 'axio-dispatcher' && executor !== 'dsh-agent-loop' && !canDispatchByoa) {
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
        runId: task.loopOwner?.runId ?? task.dispatcher?.runId ?? null,
        engineLease: task.lease ?? null,
        commandLeaseFence: lease?.fence ?? null,
      },
    }
  }

  return {
    adapters: {
      /** Probe the executor itself; unavailable executors never dispatch. */
      capability: async (executor) => {
        if (executor === 'axio-dispatcher') {
          if (engine.dispatcher?.available === true) {
            return {
              available: true,
              id: executor,
              evidence: { source: 'dispatcher model config', model: engine.dispatcher.modelIdentity?.model ?? null },
            }
          }
          return { available: false, id: executor, reason: 'axio-dispatcher has no configured model (AXIO_CORE_API_KEY/NENE_KEY_NVIDIA missing)' }
        }
        if (executor === 'dsh-agent-loop') {
          const status = dshAgentLoopAvailability(engine)
          if (status.available) {
            return {
              available: true,
              id: executor,
              evidence: { source: 'dsh spawn gate', cliEntry: engine.dsh.cliEntry, model: engine.dsh.defaultWorkerModel ?? null },
            }
          }
          return { available: false, id: executor, reason: status.reason ?? 'dsh executor is not ready' }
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
            return { available: false, id: executor, reason: probe?.reason ?? `${executor} CLI binary is not installed or unavailable` }
          } catch (error) {
            return { available: false, id: executor, reason: `${executor} probe failed: ${error?.message ?? 'unknown error'}` }
          }
        }
        return { available: false, id: String(executor), reason: `executor ${executor} is unknown` }
      },
    },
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
      cancel: async ({ task, reason, requestId }) => {
        if (task.status === 'accepted') {
          engine.setTask(task, 'cancelled', reason ?? 'cancelled by supervisor command')
          engine.finishTask(task)
          return { accepted: true, evidence: { source: 'bridge-engine.cancel', taskId: task.taskId, status: task.status, requestId: requestId ?? null } }
        }
        if (task.status === 'running' && task.executor === 'axio-dispatcher' && typeof engine.dispatcher?.requestCancel === 'function') {
          const ack = engine.dispatcher.requestCancel(task.taskId)
          if (ack?.requested !== true) return { accepted: false, reason: ack?.reason ?? 'dispatcher has no active run for this task' }
          engine.ev('axio.task.cancel.requested', {
            goalId: task.goalId, taskId: task.taskId,
            payload: { runId: task.loopOwner?.runId ?? null, attemptId: task.loopOwner?.attemptId ?? null, requestId: requestId ?? null, reason: reason ?? null, by: 'command-plane' },
          })
          return { accepted: true, evidence: { source: 'bridge-engine.cancel:dispatcher-loop', taskId: task.taskId, runId: ack.loopId ?? task.loopOwner?.runId ?? null, cooperative: true, requestId: requestId ?? null } }
        }
        if (task.status === 'running' && engine.activeByoaHandles?.has(task.taskId)) {
          const run = engine.activeByoaHandles.get(task.taskId)
          // Commands run one at a time: a CLI that never exits must not hold back an emergency stop.
          const out = await withinTime(engine.cancelTask(task.taskId, { reason: reason ?? undefined }), byoaStopTimeoutMs)
          if (out?.ok !== true) return { accepted: false, reason: out?.reason ?? 'the CLI agent did not confirm its exit' }
          return { accepted: true, evidence: { source: 'bridge-engine.cancel:cli-agent', taskId: task.taskId, runId: run.runId, pid: run.handle?.pid ?? null, exitCode: out.exitCode, signal: out.signal, requestId: requestId ?? null } }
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
      ...(typeof engine.startDiscuss === 'function'
        ? {
            startDiscuss: (opts) => engine.startDiscuss(opts),
            appendDiscussTurn: (opts) => engine.appendDiscussTurn(opts),
            stopDiscuss: (opts) => engine.stopDiscuss(opts),
            approveDiscuss: (opts) => engine.approveDiscuss(opts),
          }
        : {}),
    },
  }
}
