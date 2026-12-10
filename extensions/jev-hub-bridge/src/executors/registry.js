import { AntigravityAdapter } from './adapters/antigravity.js'
import { ClaudeCodeAdapter } from './adapters/claude-code.js'
import { CodexAdapter } from './adapters/codex.js'
import { GeminiCliAdapter } from './adapters/gemini-cli.js'
import { OpenCodeAdapter } from './adapters/opencode.js'

const DEFAULT_ADAPTERS = [
  ['claude-code', ClaudeCodeAdapter],
  ['codex', CodexAdapter],
  ['opencode', OpenCodeAdapter],
  ['gemini-cli', GeminiCliAdapter],
  ['antigravity', AntigravityAdapter],
]

/**
 * Registry for BYOA (Bring Your Own Agent) executors.
 * Provides registration, lookup, availability detection, and honest budget capability queries.
 */
export class ExecutorRegistry {
  #adapters = new Map()

  /**
   * Register an executor adapter instance by its `id`.
   * @param {object} adapter
   * @returns {ExecutorRegistry}
   */
  register(adapter) {
    if (!adapter || typeof adapter !== 'object' || typeof adapter.id !== 'string' || adapter.id.trim().length === 0) {
      throw new TypeError('ExecutorRegistry.register requires an adapter with a non-empty string id')
    }
    if (typeof adapter.detect !== 'function' || typeof adapter.start !== 'function') {
      throw new TypeError(`ExecutorRegistry.register(${adapter.id}) requires detect() and start() methods`)
    }
    this.#adapters.set(adapter.id, adapter)
    return this
  }

  /**
   * Retrieve a registered adapter by id, or null if absent.
   * @param {string} id
   * @returns {object | null}
   */
  get(id) {
    return this.#adapters.get(id) ?? null
  }

  /**
   * Check whether an adapter id is registered.
   * @param {string} id
   * @returns {boolean}
   */
  has(id) {
    return this.#adapters.has(id)
  }

  /**
   * Return all registered adapters in registration order.
   * @returns {object[]}
   */
  list() {
    return [...this.#adapters.values()]
  }

  /**
   * Probe availability of all registered adapters concurrently.
   * @returns {Promise<Array<{ id: string, label: string, binary: string | null, available: boolean, version: string | null, binaryPath: string | null, budgetCapability: { hardCap: boolean, usageSignal: boolean, reason: string | null } }>>}
   */
  async detectAll() {
    const adapters = this.list()
    return await Promise.all(
      adapters.map(async (adapter) => {
        try {
          const probe = await adapter.detect()
          return {
            id: adapter.id,
            label: adapter.label ?? adapter.id,
            binary: adapter.binary ?? null,
            available: probe?.available === true,
            version: probe?.version ?? null,
            binaryPath: probe?.binaryPath ?? null,
            budgetCapability: this.budgetCapability(adapter.id),
          }
        } catch {
          return {
            id: adapter.id,
            label: adapter.label ?? adapter.id,
            binary: adapter.binary ?? null,
            available: false,
            version: null,
            binaryPath: null,
            budgetCapability: this.budgetCapability(adapter.id),
          }
        }
      }),
    )
  }

  /**
   * Return the honest budget enforcement capability for a registered adapter.
   * @param {string} id
   * @returns {{ hardCap: boolean, usageSignal: boolean, reason: string | null }}
   */
  budgetCapability(id) {
    const adapter = this.get(id)
    if (!adapter) {
      return {
        hardCap: false,
        usageSignal: false,
        reason: `unknown executor: ${String(id)}`,
      }
    }
    const declared = adapter.budgetCapability
    if (!declared || typeof declared !== 'object') {
      return {
        hardCap: false,
        usageSignal: false,
        reason: 'executor declares no budgetCapability',
      }
    }
    return {
      hardCap: declared.hardCap === true,
      usageSignal: declared.usageSignal === true,
      reason: typeof declared.reason === 'string' && declared.reason.length > 0 ? declared.reason : null,
    }
  }
}

/**
 * Create an ExecutorRegistry pre-populated with all 5 built-in BYOA CLI adapters.
 * @param {Record<string, object>} [overrides] - Optional per-id constructor options or custom adapter instances.
 * @returns {ExecutorRegistry}
 */
export function createDefaultRegistry(overrides = {}) {
  const registry = new ExecutorRegistry()
  const opts = overrides && typeof overrides === 'object' ? overrides : {}
  for (const [id, AdapterClass] of DEFAULT_ADAPTERS) {
    const override = opts[id]
    if (override && typeof override.detect === 'function' && typeof override.start === 'function') {
      registry.register(override)
    } else {
      registry.register(new AdapterClass(override ?? {}))
    }
  }
  return registry
}
