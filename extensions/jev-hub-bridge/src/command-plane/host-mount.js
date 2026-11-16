/** Mount the command plane inside the Mission Control host over its own bridge store.
 *
 * This host is the single writer for the journal it is pointed at: it loads the
 * canonical events, takes the bridge store's writer lock, and exposes the plane
 * through HTTP. Nothing else may append to the same home while this host runs.
 *
 * A journal that cannot be loaded does NOT stop the host from mounting. The
 * observation panel must still serve, and every command must fail closed with
 * REGISTRY_UNAVAILABLE rather than pretending there is an authoritative registry.
 */
import path from 'node:path'
import { BridgeStore } from '../store.js'
import { createBridgeStorePorts } from './bridge-store.js'
import { createCommandPlane } from './plane.js'
import { createRolePolicy } from './authorize.js'
import { CommandCode } from './codes.js'

/** Role a caller must hold to issue commands; the HTTP token gate runs first. */
export const DEFAULT_SUPERVISOR_ROLE = 'supervisor'

/**
 * HTTP status for each command result code. A refused command is never a 200:
 * only OK and DUPLICATE report success, because DUPLICATE returns the recorded
 * outcome of the request id that already ran.
 */
export const HTTP_STATUS_BY_CODE = Object.freeze({
  [CommandCode.OK]: 200,
  [CommandCode.DUPLICATE]: 200,
  [CommandCode.INVALID_COMMAND]: 422,
  [CommandCode.UNSUPPORTED]: 501,
  [CommandCode.UNAUTHENTICATED]: 401,
  [CommandCode.FORBIDDEN]: 403,
  [CommandCode.REGISTRY_UNAVAILABLE]: 503,
  [CommandCode.LEASE_HELD]: 409,
  [CommandCode.LEASE_EXPIRED]: 409,
  [CommandCode.STALE_FENCE]: 409,
  [CommandCode.HANDOFF_UNSAFE]: 409,
  [CommandCode.NOT_FOUND]: 404,
  [CommandCode.CONFLICT]: 409,
  [CommandCode.BLOCKED]: 409,
  [CommandCode.INTERNAL]: 500,
})

/** Build the principal for a request that already passed the HTTP token gate.
 * @param {string} role Role from AXIO_MC_ROLE.
 * @returns {{id: string, role: string, authenticated: true}} Supervisor principal.
 */
export function supervisorPrincipal(role = DEFAULT_SUPERVISOR_ROLE) {
  return { id: 'mission-control-supervisor', role, authenticated: true }
}

/**
 * Mount the command plane over the bridge home that owns `journalPath`.
 * @param {object} options Mount options.
 * @param {string} options.journalPath Absolute path to the canonical events.jsonl.
 * @param {(message: string) => void} [options.logger] Diagnostic logger.
 * @param {object|null} [options.engine] Orchestration engine port, when this host owns one.
 * @param {object|null} [options.admission] Dispatch admission port.
 * @param {object|null} [options.runtime] Runtime-owned worker and desktop handles.
 * @param {object|null} [options.adapters] Adapter capability source; defaults to none available.
 * @param {object|null} [options.sessions] Session state port used by handoff proof.
 * @param {object|null} [options.checkpoints] Checkpoint state port used by handoff proof.
 * @param {boolean} [options.serviceOwner] Explicit marker that this host IS the AXIOREN service owner; required to acquire the journal when no engine is passed.
 * @param {null|Function} [options.policy] Authorization policy; defaults to the supervisor allowlist.
 * @returns {{plane: object|null, store: object|null, reason: string|null, close: Function}} Mounted plane or a closed reason.
 */
export function mountCommandPlane({
  journalPath,
  logger = () => {},
  engine = null,
  admission = null,
  runtime = null,
  adapters = null,
  sessions = null,
  checkpoints = null,
  serviceOwner = false,
  policy = null,
} = {}) {
  if (typeof journalPath !== 'string' || !path.isAbsolute(journalPath)) {
    return { plane: null, store: null, reason: 'AXIO_MC_JOURNAL must be an absolute path to the canonical events.jsonl', close: () => {} }
  }
  // Q1 amendment (ChatGPT REVIEW-7): a standalone panel with no AXIOREN service
  // owner connected must NOT acquire journal ownership to mutate orchestration
  // state — it reports HOST_UNAVAILABLE and keeps serving observation only.
  if (!engine && !serviceOwner) {
    const reason = 'HOST_UNAVAILABLE: no AXIOREN service owner (engine) is connected; this panel must not acquire journal ownership'
    logger(reason)
    return { plane: null, store: null, reason, close: () => {} }
  }
  const home = path.dirname(journalPath)
  const store = new BridgeStore(home)
  try {
    store.load()
  } catch (error) {
    const reason = `canonical journal cannot be loaded (${error?.message ?? 'unknown error'}); commands fail closed`
    logger(reason)
    return { plane: null, store: null, reason, close: () => {} }
  }
  try {
    // Single writer: this host owns the journal for as long as it is mounted.
    store.acquireWriter()
  } catch (error) {
    const reason = `another process already writes this journal (${error?.message ?? 'unknown error'}); commands fail closed`
    logger(reason)
    return { plane: null, store: null, reason, close: () => {} }
  }

  const ports = createBridgeStorePorts(store, { logger })
  const plane = createCommandPlane({
    ...ports,
    adapters: adapters ?? { capability: async (executor) => ({ available: false, executor: executor ?? null, reason: 'this host owns no executor adapter' }) },
    engine,
    admission,
    runtime,
    sessions,
    checkpoints,
    policy: policy ?? createRolePolicy({ roles: [DEFAULT_SUPERVISOR_ROLE] }),
    logger,
  })
  return { plane, store, reason: null, close: () => store.close() }
}
