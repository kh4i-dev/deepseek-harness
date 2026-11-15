/** Result codes shared by command handlers, the plane and its HTTP projection. */
export const CommandCode = Object.freeze({
  OK: 'OK',
  DUPLICATE: 'DUPLICATE',
  INVALID_COMMAND: 'INVALID_COMMAND',
  UNSUPPORTED: 'UNSUPPORTED',
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  FORBIDDEN: 'FORBIDDEN',
  REGISTRY_UNAVAILABLE: 'REGISTRY_UNAVAILABLE',
  ADAPTER_UNAVAILABLE: 'ADAPTER_UNAVAILABLE',
  LEASE_HELD: 'LEASE_HELD',
  LEASE_EXPIRED: 'LEASE_EXPIRED',
  STALE_FENCE: 'STALE_FENCE',
  HANDOFF_UNSAFE: 'HANDOFF_UNSAFE',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  BLOCKED: 'BLOCKED',
  INTERNAL: 'INTERNAL',
})

/** Build a successful command result.
 * @param {object} data Evidence returned to the caller.
 * @param {object} [extra] Additional top-level fields.
 * @returns {{ok: true, code: string, data: object}} Result envelope.
 */
export function ok(data, extra = {}) {
  return { ok: true, code: CommandCode.OK, ...extra, data }
}

/** Build a refused command result. `reason` is always human readable.
 * @param {string} code One of CommandCode.
 * @param {string} reason Why the command was refused.
 * @param {object} [details] Structured evidence for the refusal.
 * @returns {{ok: false, code: string, reason: string}} Result envelope.
 */
export function fail(code, reason, details = {}) {
  return { ok: false, code, reason, ...details }
}
