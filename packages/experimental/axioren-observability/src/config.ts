/** Configuration shape for the AXIOREN observability plugin. */
export interface Config {
  /** Whether the collector observes canonical session events. */
  enabled: boolean
  /**
   * File path of the local analytics SQLite database. Absent keeps telemetry
   * in memory only; the dashboard still works over the rpc channel.
   */
  storagePath?: string
  /** Max backlog before backpressure; spans enqueued past this are dropped. */
  maxQueueSize?: number
  /** Milliseconds between collector flushes; each flush also clears the dedup window. */
  dedupeFlushIntervalMs?: number
  /** Milliseconds between canonical-journal polls when AXIO_HOME is reachable. */
  journalPollMs?: number
  /** Token cost parameters per model (prompt / completion tokens). */
  tokenCosts?: Record<string, { prompt: number; completion: number }>
}

/** Plugin-level defaults for fields that need a value at compose time. */
const DEFAULTS = Object.freeze({
  enabled: false as const,
  maxQueueSize: 4096,
  dedupeFlushIntervalMs: 1000,
  journalPollMs: 2000,
})

/** Config with every deployment-varying field defaulted. */
export type ResolvedConfig = Required<Omit<Config, 'storagePath' | 'tokenCosts'>> &
  Pick<Config, 'storagePath' | 'tokenCosts'>

/**
 * Merge loader defaults with cordis overlay values, preserving absent
 * optional fields instead of writing explicit `undefined`.
 * @param raw - partially provided plugin config.
 * @returns the resolved config.
 */
export function resolveConfig(raw: Partial<Config>): ResolvedConfig {
  return {
    enabled: raw.enabled ?? DEFAULTS.enabled,
    maxQueueSize: raw.maxQueueSize ?? DEFAULTS.maxQueueSize,
    dedupeFlushIntervalMs: raw.dedupeFlushIntervalMs ?? DEFAULTS.dedupeFlushIntervalMs,
    journalPollMs: raw.journalPollMs ?? DEFAULTS.journalPollMs,
    ...(raw.storagePath === undefined ? {} : { storagePath: raw.storagePath }),
    ...(raw.tokenCosts === undefined ? {} : { tokenCosts: raw.tokenCosts }),
  }
}
