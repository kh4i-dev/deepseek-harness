/** Handoff proof: a task may change write owner only when the previous worker,
 * its session and its checkpoint are all proven settled. Missing ports fail closed.
 */
import { CommandCode, fail } from './codes.js'

function refusal(reason, details = {}) {
  return fail(CommandCode.HANDOFF_UNSAFE, reason, details)
}

/** Prove that the previous writer can no longer write before a handoff.
 * @param {object} options Handoff inputs.
 * @param {string} options.taskId Task whose ownership is changing.
 * @param {object|null} options.task Current task record from the registry.
 * @param {object|null} options.runtime Runtime port exposing inspectWorker.
 * @param {object|null} options.sessions Session port exposing inspect.
 * @param {object|null} options.checkpoints Checkpoint port exposing latest.
 * @returns {Promise<{ok: true, proven: object}|{ok: false, code: string, reason: string}>} Handoff proof.
 */
export async function proveHandoff({ taskId, task, runtime, sessions, checkpoints }) {
  if (!runtime || typeof runtime.inspectWorker !== 'function') return refusal(`task ${taskId}: runtime cannot inspect the previous worker; handoff blocked`)
  if (!sessions || typeof sessions.inspect !== 'function') return refusal(`task ${taskId}: session state cannot be inspected; handoff blocked`)
  if (!checkpoints || typeof checkpoints.latest !== 'function') return refusal(`task ${taskId}: checkpoint state cannot be inspected; handoff blocked`)
  let worker
  try {
    worker = await runtime.inspectWorker({ taskId, task })
  } catch (error) {
    return refusal(`task ${taskId}: worker inspection failed (${error?.message ?? 'unknown error'}); handoff blocked`)
  }
  if (worker?.state !== 'stopped') {
    return refusal(`task ${taskId}: the previous worker is ${worker?.state ?? 'unknown'}, not proven stopped`, { worker: worker ?? null })
  }
  if (!worker.evidence || typeof worker.evidence !== 'object') return refusal(`task ${taskId}: stopped worker has no exit evidence`, { worker })
  let session
  try {
    session = await sessions.inspect(taskId)
  } catch (error) {
    return refusal(`task ${taskId}: session inspection failed (${error?.message ?? 'unknown error'}); handoff blocked`)
  }
  if (session?.active !== false) return refusal(`task ${taskId}: session is still active; handoff blocked`, { session: session ?? null })
  if (!session.evidence || typeof session.evidence !== 'object') return refusal(`task ${taskId}: inactive session has no evidence`, { session })
  let checkpoint
  try {
    checkpoint = await checkpoints.latest(taskId)
  } catch (error) {
    return refusal(`task ${taskId}: checkpoint inspection failed (${error?.message ?? 'unknown error'}); handoff blocked`)
  }
  if (checkpoint?.state !== 'reconciled') return refusal(`task ${taskId}: checkpoint is ${checkpoint?.state ?? 'unknown'}, not reconciled`, { checkpoint: checkpoint ?? null })
  if (!checkpoint.evidence || typeof checkpoint.evidence !== 'object') return refusal(`task ${taskId}: reconciled checkpoint has no evidence`, { checkpoint })
  return { ok: true, proven: { worker: worker.evidence, session: session.evidence, checkpoint: checkpoint.evidence } }
}
