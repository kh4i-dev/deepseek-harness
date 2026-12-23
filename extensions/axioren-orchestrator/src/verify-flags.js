// verify-flags.js - per-task choice of the opt-in Vitest and TypeScript checks.

const ENV_KEYS = {
  vitest: 'AXIO_VERIFY_VITEST',
  types: 'AXIO_VERIFY_TYPES',
}

/**
 * Whether a task runs one opt-in verification step. The task's own `spec.verify` wins;
 * an absent value falls back to the operator's environment flag (off unless `1`).
 * @param {object | null | undefined} task Task record with optional `spec.verify`.
 * @param {'types' | 'vitest'} feature Verification step.
 * @param {Record<string, string | undefined>} [env]
 * @returns {boolean}
 */
export function taskVerifyEnabled(task, feature, env = process.env) {
  const chosen = task?.spec?.verify?.[feature]
  if (typeof chosen === 'boolean') return chosen
  return env?.[ENV_KEYS[feature]] === '1'
}
