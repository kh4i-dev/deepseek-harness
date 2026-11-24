// G1.4 PHASE A1 production wiring: the command plane owns a REAL Native
// WorkerHost (Win32ProcessWorkerHost, creation-time Job assignment). Every
// lifecycle notification flows into the SAME canonical events.jsonl through
// the SAME single writer (BridgeStore.append + SQLite writer lock) — never a
// second append owner. eventId dedup makes a replayed command idempotent at
// the journal: no duplicate event, no duplicate process.
import path from 'node:path'
import { createRequire } from 'node:module'

// require(ESM) is synchronous on Node >= 24 for modules without top-level
// await, so the plugin apply() stays synchronous.
const require = createRequire(import.meta.url)

/**
 * Create the production Native WorkerHost bound to the bridge store.
 * @param {object} options.store BridgeStore — the ONE authoritative append owner.
 * @param {string} options.repoRoot AXIOREN repo root (worker-host built lib lives under packages/).
 * @param {string} options.hostInstanceId Stable host instance id for lifecycle events.
 * @param {(m: string) => void} [options.log] Debug log.
 * @returns {{host: object, brand: object}}
 */
export function createNativeWorkerHost({ store, repoRoot, hostInstanceId, log = () => {} }) {
  const workerHost = require(path.join(repoRoot, 'packages/subprocess/worker-host/lib/index.js'))
  const brand = require(path.join(repoRoot, 'packages/util/brand/lib/index.js'))
  const seen = new Set()
  // Branded numbers arrive as BigInt; the journal is JSONL, so convert them.
  const sanitize = (value) => {
    if (typeof value === 'bigint') return Number(value)
    if (Array.isArray(value)) return value.map(sanitize)
    if (value && typeof value === 'object') {
      const out = {}
      for (const [k, v] of Object.entries(value)) out[k] = sanitize(v)
      return out
    }
    return value
  }
  const sink = {
    async emit(notification) {
      if (notification.eventId) {
        if (seen.has(notification.eventId)) return // idempotent replay: no second append
        seen.add(notification.eventId)
      }
      // Single writer: store.append holds the writer lock, allocates seq, fsyncs.
      store.append(notification.type, { taskId: notification.taskId ?? null, payload: sanitize({ ...notification }) })
      log(`native-worker event ${notification.type} seq=${store.eventSeq} worker=${notification.workerId ?? ''}`)
    },
  }
  const host = new workerHost.Win32ProcessWorkerHost({
    hostInstanceId: brand.brandString(hostInstanceId),
    runtimeAdapterId: brand.brandString('win32-job-native'),
    cwd: process.cwd(),
    lifecycleSink: sink,
    requireLifecycleSink: true, // production: durable lifecycle or refuse to spawn
    // G2 D2: opt-in pseudoconsole transport for interactive CLI workers. Off by
    // default so shipped behavior stays the structured-stdio path.
    stdioMode: process.env.AXIO_CONPTY_WORKER === '1' ? 'conpty' : 'pipe',
    ...(process.env.AXIO_CONPTY_WORKER === '1'
      ? { conptyOptions: { columns: Number(process.env.AXIO_CONPTY_COLUMNS ?? 120), rows: Number(process.env.AXIO_CONPTY_ROWS ?? 30) } }
      : {}),
  })
  return { host, brand }
}
