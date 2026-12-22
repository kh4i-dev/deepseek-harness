// cli-env.js — the environment a BYOA CLI worker may see.

const SECRET_NAME = /(^|_)(KEY|APIKEY|TOKEN|SECRET|PASSWORD|PASSWD|PASSPHRASE|CREDENTIALS?|PAT)(_|$)/
const URL_WITH_PASSWORD = /:\/\/[^/\s:@]*:[^/\s@]+@/

/**
 * Copy an environment without bridge settings and secrets. AXIO_* names the bridge home and token; the
 * other keys belong to unrelated tools, and a worker can print whatever it inherits.
 * @param {Record<string, string | undefined>} env
 * @param {readonly string[]} [allowed] Names this CLI signs in with. `AXIO_BYOA_ENV_ALLOW` (comma separated) adds more.
 * @returns {Record<string, string | undefined>}
 */
export function cliWorkerEnv(env, allowed = []) {
  const extra = (env.AXIO_BYOA_ENV_ALLOW ?? '').split(',').map((name) => name.trim()).filter(Boolean)
  const keep = new Set([...allowed, ...extra].map((name) => name.toUpperCase()))
  return Object.fromEntries(Object.entries(env).filter(([name, value]) => {
    const upper = name.toUpperCase()
    if (upper.startsWith('AXIO_')) return false
    if (keep.has(upper)) return true
    if (SECRET_NAME.test(upper)) return false
    // A proxy URL may carry a password, and the CLI cannot reach its model without the proxy.
    return upper.endsWith('_PROXY') || !URL_WITH_PASSWORD.test(value ?? '')
  }))
}
