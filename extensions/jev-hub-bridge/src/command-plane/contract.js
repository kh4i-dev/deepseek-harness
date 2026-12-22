/** Command contract: strict field allowlists, request ids and fence identities.
 *
 * The plane rejects any field it does not own. In particular there is no `pid`,
 * `argv` or `signal` field: a stop command may only name a runtime-issued handle id.
 */
import { CommandCode } from './codes.js'
import { BYOA_EXECUTORS } from '../contract.js'

const REQUEST_ID = /^[A-Za-z0-9][A-Za-z0-9:_-]{7,127}$/
const TASK_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/
const HANDLE_ID = /^[a-z][a-z0-9_-]*(?::[A-Za-z0-9._-]{2,})$/
const SAFE_GIT_REF = /^[A-Za-z0-9._:/-]+$/
const EXECUTORS = new Set(['dsh-agent-loop', 'axio-dispatcher', 'axio-core', ...BYOA_EXECUTORS])
// G2: adapter id trùng executor id mà engine route — Apps Center điều hành.
const ADAPTERS = new Set(['dsh-agent-loop', 'axio-dispatcher', 'axio-core', ...BYOA_EXECUTORS])

const COMMON = ['requestId']

const SPECS = Object.freeze({
  'task.assign': { allowed: [...COMMON, 'taskId', 'executor', 'ttlMs', 'reason'], required: ['taskId'] },
  'task.reassign': { allowed: [...COMMON, 'taskId', 'expectedFence', 'executor', 'ttlMs', 'reason'], required: ['taskId', 'expectedFence'] },
  'task.resume': { allowed: [...COMMON, 'taskId', 'expectedFence', 'ttlMs', 'reason'], required: ['taskId', 'expectedFence'] },
  'task.cancel': { allowed: [...COMMON, 'taskId', 'reason'], required: ['taskId'] },
  'task.heartbeat': { allowed: [...COMMON, 'taskId', 'expectedFence', 'ttlMs', 'reason'], required: ['taskId', 'expectedFence'] },
  'task.checkpoint': { allowed: [...COMMON, 'taskId', 'expectedFence', 'message'], required: ['taskId'] },
  'task.rollback': { allowed: [...COMMON, 'taskId', 'expectedFence', 'toCheckpoint', 'sha'], required: ['taskId', 'expectedFence'] },
  'task.merge': { allowed: [...COMMON, 'taskId', 'expectedFence', 'targetBranch'], required: ['taskId'] },
  'task.pr': { allowed: [...COMMON, 'taskId', 'title', 'body', 'base'], required: ['taskId'] },
  'dispatch.pause': { allowed: [...COMMON, 'expectedSeq', 'reason'], required: [] },
  'dispatch.resume': { allowed: [...COMMON, 'expectedSeq', 'reason'], required: [] },
  'worker.stop': { allowed: [...COMMON, 'taskId', 'handleId', 'expectedFence', 'expectedStateVersion', 'reason'], required: ['taskId', 'expectedFence'] },
  'desktop.release': { allowed: [...COMMON, 'handleId', 'reason'], required: ['handleId'] },
  'runtime.emergencyStop': { allowed: [...COMMON, 'confirm', 'timeoutMs', 'reason'], required: ['confirm', 'reason'] },
  'sandbox.toggleFullAccess': { allowed: [...COMMON, 'enabled', 'reason'], required: ['enabled', 'reason'] },
  'adapter.describe': { allowed: [...COMMON], required: [] },
  'adapter.test': { allowed: [...COMMON, 'adapterId'], required: ['adapterId'] },
  'adapter.disable': { allowed: [...COMMON, 'adapterId', 'reason'], required: ['adapterId'] },
  'adapter.enable': { allowed: [...COMMON, 'adapterId', 'reason'], required: ['adapterId'] },
  'discuss.start': { allowed: [...COMMON, 'topic', 'participants', 'rounds', 'tokenBudget'], required: ['topic'] },
  'discuss.stop': { allowed: [...COMMON, 'discussId', 'reason'], required: ['discussId'] },
  'discuss.turn.append': { allowed: [...COMMON, 'discussId', 'turnId', 'participant', 'fence', 'text', 'tokens', 'durationMs'], required: ['discussId', 'turnId', 'participant', 'fence', 'text'] },
  'discuss.approve': { allowed: [...COMMON, 'discussId', 'approvedBy'], required: ['discussId'] },
})

/** Commands implemented by this plane. Everything else is UNSUPPORTED. */
export const COMMAND_NAMES = Object.freeze(Object.keys(SPECS))

/** API.md §3 operations that map to an implemented command (API.md v1.0 has no command section). */
export const API_OPERATION_MAP = Object.freeze({
  'POST /api/task/:id/assign': 'task.assign',
  'POST /api/task/:id/heartbeat': 'task.heartbeat',
  'POST /api/task/:id/stop': 'worker.stop',
  'POST /api/desktop/release': 'desktop.release',
  'POST /api/emergency/stop': 'runtime.emergencyStop',
})

/** API.md §3 operations this plane deliberately refuses, with the reason shown to callers. */
export const API_UNSUPPORTED_OPERATIONS = Object.freeze({
  'POST /api/goal': 'goal admission is owned by the existing bridge POST /goal route',
  'POST /api/task/:id/pause': 'the existing engine has no per-task pause',
  'POST /api/worker/:id/signal': 'only runtime-owned handles may be stopped; there is no arbitrary signal endpoint',
  'POST /api/integration/merge': 'no auto-merge; integration review stays manual',
})

/** Translate an API.md operation path to a command name.
 * @param {string} operation API.md path with `:id` placeholders.
 * @returns {string|null} Command name, or null when the operation is unsupported.
 */
export function commandForOperation(operation) {
  return API_OPERATION_MAP[operation] ?? null
}

/** Report the implemented command surface to the panel or an operator.
 * @returns {{commands: string[], executors: string[]}} Supported command names.
 */
export function commandSurface() {
  return { commands: [...COMMAND_NAMES], executors: [...EXECUTORS] }
}

function invalid(reason, details = {}) {
  return { ok: false, code: CommandCode.INVALID_COMMAND, reason, details }
}

function readString(raw, field, { min = 1, max = 200 } = {}) {
  const value = raw[field]
  if (typeof value !== 'string') return { ok: false, reason: `${field} must be a string` }
  const text = value.trim()
  if (text.length < min || text.length > max) return { ok: false, reason: `${field} must be ${min}-${max} characters` }
  return { ok: true, value: text }
}

function readInteger(raw, field, { min, max }) {
  const value = raw[field]
  if (!Number.isInteger(value) || value < min || value > max) return { ok: false, reason: `${field} must be an integer in [${min}, ${max}]` }
  return { ok: true, value }
}

function readSafeRef(raw, field, { min = 1, max = 200 } = {}) {
  const str = readString(raw, field, { min, max })
  if (!str.ok) return str
  if (str.value.startsWith('-') || str.value.includes('..') || !SAFE_GIT_REF.test(str.value)) {
    return { ok: false, reason: `${field} must be a valid git ref or SHA without leading '-' or '..'` }
  }
  return str
}

/** Validate and normalise one command payload without performing any effect.
 * @param {string} command Command name from COMMAND_NAMES.
 * @param {object} raw Untrusted caller payload.
 * @returns {{ok: true, requestId: string, payload: object}|{ok: false, code: string, reason: string}} Normalised command.
 */
export function validateCommand(command, raw) {
  const spec = SPECS[command]
  if (!spec) {
    return {
      ok: false,
      code: CommandCode.UNSUPPORTED,
      reason: `command ${typeof command === 'string' ? command : 'undefined'} is not implemented by the Mission Control command plane`,
      details: { supported: [...COMMAND_NAMES] },
    }
  }
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return invalid('payload must be a plain object')
  const unknown = Object.keys(raw).filter((key) => !spec.allowed.includes(key))
  if (unknown.length) return invalid(`unknown fields: ${unknown.join(', ')}; the command plane rejects fields it does not own`, { unknown })
  if (typeof raw.requestId !== 'string' || !REQUEST_ID.test(raw.requestId)) return invalid('requestId must be 8-128 characters of [A-Za-z0-9:_-] and start with a letter or digit')
  for (const field of spec.required) if (raw[field] === undefined || raw[field] === null) return invalid(`missing required field ${field}`)
  const payload = { requestId: raw.requestId }
  if (raw.taskId !== undefined) {
    if (typeof raw.taskId !== 'string' || !TASK_ID.test(raw.taskId)) return invalid('taskId must match ^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$')
    payload.taskId = raw.taskId
  }
  if (raw.handleId !== undefined) {
    if (typeof raw.handleId !== 'string' || !HANDLE_ID.test(raw.handleId) || /^\d+$/.test(raw.handleId)) {
      return invalid('handleId must be a runtime-issued handle such as "worker:w-1"; a bare pid is not accepted', { handleId: String(raw.handleId).slice(0, 60) })
    }
    payload.handleId = raw.handleId
  }
  if (raw.expectedFence !== undefined) {
    const fence = readInteger(raw, 'expectedFence', { min: 1, max: Number.MAX_SAFE_INTEGER })
    if (!fence.ok) return invalid(fence.reason)
    payload.expectedFence = fence.value
  }
  if (raw.expectedSeq !== undefined) {
    const seq = readInteger(raw, 'expectedSeq', { min: 0, max: Number.MAX_SAFE_INTEGER })
    if (!seq.ok) return invalid(seq.reason)
    payload.expectedSeq = seq.value
  }
  if (raw.expectedStateVersion !== undefined) {
    const version = readInteger(raw, 'expectedStateVersion', { min: 0, max: Number.MAX_SAFE_INTEGER })
    if (!version.ok) return invalid(version.reason)
    payload.expectedStateVersion = version.value
  }
  if (raw.executor !== undefined) {
    if (typeof raw.executor !== 'string' || !EXECUTORS.has(raw.executor)) return invalid(`executor must be one of ${[...EXECUTORS].join(', ')}`)
    payload.executor = raw.executor
  }
  if (raw.adapterId !== undefined) {
    if (typeof raw.adapterId !== 'string' || !ADAPTERS.has(raw.adapterId)) return invalid(`adapterId must be one of ${[...ADAPTERS].join(', ')}`)
    payload.adapterId = raw.adapterId
  }
  if (raw.ttlMs !== undefined) {
    const ttl = readInteger(raw, 'ttlMs', { min: 5000, max: 600000 })
    if (!ttl.ok) return invalid(ttl.reason)
    payload.ttlMs = ttl.value
  }
  if (raw.timeoutMs !== undefined) {
    const timeout = readInteger(raw, 'timeoutMs', { min: 1000, max: 60000 })
    if (!timeout.ok) return invalid(timeout.reason)
    payload.timeoutMs = timeout.value
  }
  if (raw.message !== undefined) {
    const msg = readString(raw, 'message', { min: 1, max: 500 })
    if (!msg.ok) return invalid(msg.reason)
    payload.message = msg.value
  }
  if (raw.toCheckpoint !== undefined) {
    if (typeof raw.toCheckpoint === 'number') {
      const turn = readInteger(raw, 'toCheckpoint', { min: 0, max: Number.MAX_SAFE_INTEGER })
      if (!turn.ok) return invalid(turn.reason)
      payload.toCheckpoint = turn.value
    } else {
      const ref = readSafeRef(raw, 'toCheckpoint', { min: 1, max: 200 })
      if (!ref.ok) return invalid(ref.reason)
      payload.toCheckpoint = ref.value
    }
  }
  if (raw.sha !== undefined) {
    const sha = readSafeRef(raw, 'sha', { min: 4, max: 200 })
    if (!sha.ok) return invalid(sha.reason)
    payload.sha = sha.value
  }
  if (raw.targetBranch !== undefined) {
    const branch = readSafeRef(raw, 'targetBranch', { min: 1, max: 200 })
    if (!branch.ok) return invalid(branch.reason)
    payload.targetBranch = branch.value
  }
  if (raw.title !== undefined) {
    const title = readString(raw, 'title', { min: 1, max: 200 })
    if (!title.ok) return invalid(title.reason)
    payload.title = title.value
  }
  if (raw.body !== undefined) {
    if (typeof raw.body !== 'string' || raw.body.length > 8000) return invalid('body must be a string up to 8000 characters')
    payload.body = raw.body
  }
  if (raw.base !== undefined) {
    const base = readSafeRef(raw, 'base', { min: 1, max: 200 })
    if (!base.ok) return invalid(base.reason)
    payload.base = base.value
  }
  if (raw.enabled !== undefined) {
    if (typeof raw.enabled !== 'boolean') return invalid('enabled must be a boolean')
    payload.enabled = raw.enabled
  }
  if (raw.reason !== undefined) {
    const reason = readString(raw, 'reason', { min: 1, max: 200 })
    if (!reason.ok) return invalid(reason.reason)
    payload.reason = reason.value
  }
  if (raw.discussId !== undefined) {
    if (typeof raw.discussId !== 'string' || !TASK_ID.test(raw.discussId)) return invalid('discussId must match ^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$')
    payload.discussId = raw.discussId
  }
  if (raw.turnId !== undefined) {
    if (typeof raw.turnId !== 'string' || !TASK_ID.test(raw.turnId)) return invalid('turnId must match ^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$')
    payload.turnId = raw.turnId
  }
  if (raw.topic !== undefined) {
    const topic = readString(raw, 'topic', { min: 1, max: 2000 })
    if (!topic.ok) return invalid(topic.reason)
    payload.topic = topic.value
  }
  if (raw.participants !== undefined) {
    const valid = Array.isArray(raw.participants) && raw.participants.length === 2 && raw.participants.every((id) => typeof id === 'string' && (id === 'opencode' || id === 'claude-code')) && new Set(raw.participants).size === 2
    if (!valid) return invalid('participants must be exactly opencode and claude-code')
    payload.participants = [...raw.participants]
  }
  if (raw.rounds !== undefined) {
    const rounds = readInteger(raw, 'rounds', { min: 1, max: 3 })
    if (!rounds.ok) return invalid(rounds.reason)
    payload.rounds = rounds.value
  }
  if (raw.tokenBudget !== undefined) {
    const budget = readInteger(raw, 'tokenBudget', { min: 1000, max: 2000000 })
    if (!budget.ok) return invalid(budget.reason)
    payload.tokenBudget = budget.value
  }
  if (raw.participant !== undefined) {
    if (raw.participant !== 'opencode' && raw.participant !== 'claude-code') return invalid('participant must be opencode or claude-code')
    payload.participant = raw.participant
  }
  if (raw.fence !== undefined) {
    const fence = readInteger(raw, 'fence', { min: 1, max: Number.MAX_SAFE_INTEGER })
    if (!fence.ok) return invalid(fence.reason)
    payload.fence = fence.value
  }
  if (raw.text !== undefined) {
    if (typeof raw.text !== 'string' || raw.text.length > 50000) return invalid('text must be a string up to 50000 characters')
    payload.text = raw.text
  }
  if (raw.tokens !== undefined) {
    const tokens = readInteger(raw, 'tokens', { min: 0, max: 1000000000 })
    if (!tokens.ok) return invalid(tokens.reason)
    payload.tokens = tokens.value
  }
  if (raw.durationMs !== undefined) {
    const duration = readInteger(raw, 'durationMs', { min: 0, max: 1000000000 })
    if (!duration.ok) return invalid(duration.reason)
    payload.durationMs = duration.value
  }
  if (raw.approvedBy !== undefined) {
    const approvedBy = readString(raw, 'approvedBy', { min: 1, max: 100 })
    if (!approvedBy.ok) return invalid(approvedBy.reason)
    payload.approvedBy = approvedBy.value
  }
  if (command === 'runtime.emergencyStop') {
    if (raw.confirm !== true) return invalid('runtime.emergencyStop requires confirm: true')
    payload.confirm = true
    if (payload.reason.length < 8) return invalid('emergency stop reason must be at least 8 characters')
  }
  if (command === 'worker.stop' || command === 'desktop.release') {
    if (payload.reason === undefined) payload.reason = command === 'worker.stop' ? 'supervisor stop request' : 'supervisor desktop release'
  }
  if (command === 'adapter.disable' && payload.reason === undefined) payload.reason = 'supervisor adapter disable'
  return { ok: true, requestId: payload.requestId, payload }
}
