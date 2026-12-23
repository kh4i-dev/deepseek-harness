// cli-env.js — the environment a BYOA CLI worker may see.

const SECRET_NAME = /(^|_)(KEY|APIKEY|TOKEN|SECRET|PASSWORD|PASSWD|PASSPHRASE|CREDENTIALS?|PAT)(_|$)/
const URL_WITH_PASSWORD = /:\/\/[^/\s:@]*:[^/\s@]+@/
const RESERVED_TASK_ENV = new Set([
  'PATH', 'PATHEXT', 'COMSPEC', 'SYSTEMROOT', 'WINDIR', 'HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA',
  'TEMP', 'TMP', 'TMPDIR', 'NODE_OPTIONS', 'NODE_PATH', 'ELECTRON_RUN_AS_NODE',
  'BASH_ENV', 'ENV', 'SHELLOPTS', 'PS4', 'LD_PRELOAD', 'LD_LIBRARY_PATH', 'DYLD_INSERT_LIBRARIES', 'DYLD_LIBRARY_PATH',
])
const RESERVED_TASK_ENV_PREFIX = /^(AXIO_|OPENCODE_)/i

/**
 * Whether a task may set this environment variable. Worker policies, the bridge's own settings,
 * executable lookup and process startup variables are owned by the bridge, not by a task spec.
 * @param {unknown} name
 * @returns {boolean}
 */
export function isAllowedTaskEnvKey(name) {
  return typeof name === 'string' && /^[A-Za-z_][A-Za-z0-9_]*$/.test(name)
    && !RESERVED_TASK_ENV.has(name.toUpperCase()) && !RESERVED_TASK_ENV_PREFIX.test(name)
}

/**
 * Task-declared environment with only allowed string values.
 * @param {unknown} env
 * @returns {Record<string, string>}
 */
export function allowedTaskEnv(env) {
  if (!env || typeof env !== 'object' || Array.isArray(env)) return {}
  return Object.fromEntries(Object.entries(env).filter(([name, value]) => isAllowedTaskEnvKey(name) && typeof value === 'string'))
}

/**
 * Environment of one worker run: the filtered parent environment, the task's allowed variables,
 * then the adapter's own settings last so a task can never replace them.
 * @param {Record<string, string | undefined>} baseEnv
 * @param {Record<string, string>} adapterEnv
 * @param {Record<string, unknown>} runEnv
 * @param {readonly string[]} [allowed]
 * @returns {Record<string, string | undefined>}
 */
export function workerEnv(baseEnv, adapterEnv, runEnv, allowed = []) {
  return { ...cliWorkerEnv(baseEnv, allowed), ...allowedTaskEnv(runEnv), ...adapterEnv }
}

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
