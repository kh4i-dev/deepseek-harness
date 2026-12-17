/**
 * Ephemeral per-session JSONL trace store for the verified-loop sandbox.
 *
 * The trace is LOCAL and EPHEMERAL: one `.jsonl` file per session under
 * `traceDir`, retention-purged by age. It is never model-visible (the sandbox
 * rule "model-visible means logged" is untouched) and never a durable store.
 * @module verified-hindsight-loop/trace
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import path from 'node:path'

function sanitizeId(sessionId) {
  const cleaned = String(sessionId).replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 120)
  return cleaned === '' ? 'session' : cleaned
}

export class TraceStore {
  /**
   * @param {{ traceDir: string, retentionDays?: number, now?: () => number }} options - trace location, retention window, and clock.
   */
  constructor({ traceDir, retentionDays = 7, now = () => Date.now() }) {
    this.traceDir = traceDir
    this.retentionDays = retentionDays
    this.now = now
  }

  /**
   * Path of one session's trace file.
   * @param {string} sessionId - the session identifier.
   * @returns {string} absolute-or-relative path under `traceDir`.
   */
  fileFor(sessionId) {
    return path.join(this.traceDir, `${sanitizeId(sessionId)}.jsonl`)
  }

  /**
   * Append one record (created directories included).
   * @param {string} sessionId - the session identifier.
   * @param {object} record - the JSON-serializable trace record.
   * @returns {void}
   */
  append(sessionId, record) {
    mkdirSync(this.traceDir, { recursive: true })
    appendFileSync(this.fileFor(sessionId), `${JSON.stringify(record)}\n`, 'utf8')
  }

  /**
   * Read one session's records in append order.
   * @param {string} sessionId - the session identifier.
   * @returns {object[]} parsed records; empty when the file does not exist.
   */
  read(sessionId) {
    const file = this.fileFor(sessionId)
    if (!existsSync(file)) return []
    return readFileSync(file, 'utf8')
      .split('\n')
      .filter(line => line.trim() !== '')
      .map(line => JSON.parse(line))
  }

  /**
   * Delete trace files older than the retention window.
   * @returns {string[]} names of removed files.
   */
  purgeExpired() {
    if (!existsSync(this.traceDir)) return []
    const cutoff = this.now() - this.retentionDays * 86_400_000
    const removed = []
    for (const name of readdirSync(this.traceDir)) {
      if (!name.endsWith('.jsonl')) continue
      const file = path.join(this.traceDir, name)
      try {
        if (statSync(file).mtimeMs < cutoff) {
          rmSync(file)
          removed.push(name)
        }
      } catch {
        // a file that vanished between listing and stat needs no purge
      }
    }
    return removed
  }
}
