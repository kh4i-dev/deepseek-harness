/** Authorization is evaluated before any registry write, lease claim or runtime call. */
import { CommandCode } from './codes.js'

/** Build the authorizer used by the plane. A missing policy denies every command.
 * @param {object} [options] Authorizer options.
 * @param {null|((request: {principal: object, command: string, payload: object}) => Promise<{allow: boolean, rule?: string, reason?: string}>)} [options.policy] Owner-supplied policy.
 * @returns {(request: {principal: object, command: string, payload: object}) => Promise<{allow: boolean, code?: string, reason?: string, rule?: string}>} Authorizer.
 */
export function createAuthorizer({ policy = null } = {}) {
  return async function authorize({ principal, command, payload }) {
    if (!principal || principal.authenticated !== true) {
      return { allow: false, code: CommandCode.UNAUTHENTICATED, reason: 'no authenticated supervisor principal was supplied' }
    }
    if (typeof policy !== 'function') {
      return { allow: false, code: CommandCode.FORBIDDEN, reason: 'authorization policy is not configured; the command plane fails closed' }
    }
    let decision
    try {
      decision = await policy({ principal, command, payload })
    } catch (error) {
      return { allow: false, code: CommandCode.FORBIDDEN, reason: `authorization policy failed (${error?.message ?? 'unknown error'}); command blocked` }
    }
    if (decision?.allow === true) return { allow: true, rule: decision.rule ?? 'policy-allow' }
    return { allow: false, code: CommandCode.FORBIDDEN, reason: decision?.reason ?? 'authorization policy denied the command' }
  }
}

/** Convenience policy: allow an explicit role allowlist.
 * @param {object} [options] Policy options.
 * @param {string[]} [options.roles] Roles allowed to issue commands.
 * @param {string} [options.rule] Rule id recorded in refusals.
 * @returns {(request: {principal: object}) => {allow: boolean, rule?: string, reason?: string}} Policy.
 */
export function createRolePolicy({ roles = ['supervisor'], rule = 'role-allowlist' } = {}) {
  const allowed = new Set(roles)
  return ({ principal }) => {
    const role = typeof principal?.role === 'string' ? principal.role : null
    if (!role || !allowed.has(role)) return { allow: false, reason: `role ${role ?? 'unknown'} is not authorized to issue commands` }
    return { allow: true, rule }
  }
}
