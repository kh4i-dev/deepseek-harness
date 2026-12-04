import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

function nativeCandidates(explicitPath) {
  const artifact = `axio-sidecar.${process.platform}-${process.arch}.node`
  return [...new Set([
    explicitPath,
    process.env.AXIO_SIDECAR_NATIVE,
    path.join(repoRoot, 'native', 'sidecar', 'npm', artifact),
  ].filter(Boolean))]
}

function loadNative(explicitPath) {
  const candidates = nativeCandidates(explicitPath)
  const existing = candidates.find((candidate) => fs.existsSync(candidate))
  if (!existing) {
    throw new Error(`Rust sidecar N-API addon is missing; run node native/sidecar/scripts/build-native.mjs (checked: ${candidates.join(', ')})`)
  }
  const native = require(existing)
  if (typeof native.sidecarRequest !== 'function') throw new Error(`Rust sidecar addon ${existing} does not export sidecarRequest`)
  return native
}

/**
 * Execute one synchronous sidecar request and require an explicit ok response.
 * @param {object} options Request options.
 * @param {number} options.port Loopback TCP port from the sidecar ready record.
 * @param {string|null} [options.token] Shared per-boot token; null sends no token.
 * @param {number} [options.timeoutMs] Connect/read/write timeout in milliseconds.
 * @param {object} options.request JSON-serializable operation and arguments.
 * @param {string|null} [options.nativePath] Explicit N-API addon path for packaged hosts/tests.
 * @returns {object} Parsed successful sidecar response.
 * @throws {Error} `SIDECAR_IPC_FAILED`, `SIDECAR_INVALID_RESPONSE`, or `SIDECAR_REFUSED` on failure.
 */
export function requestSidecar({ port, token = null, timeoutMs = 5000, request, nativePath = null }) {
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new TypeError('sidecar port must be an integer in 1..65535')
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1) throw new TypeError('sidecar timeoutMs must be a positive integer')
  if (!request || typeof request !== 'object' || Array.isArray(request)) throw new TypeError('sidecar request must be an object')
  const payload = { ...request }
  if (token !== null) payload.token = token
  let raw
  try {
    raw = loadNative(nativePath).sidecarRequest(port, timeoutMs, JSON.stringify(payload))
  } catch (error) {
    const wrapped = new Error(`Rust sidecar IPC failed: ${error?.message ?? String(error)}`, { cause: error })
    wrapped.code = 'SIDECAR_IPC_FAILED'
    throw wrapped
  }
  let response
  try { response = JSON.parse(raw) } catch (error) {
    const wrapped = new Error('Rust sidecar returned malformed JSON', { cause: error })
    wrapped.code = 'SIDECAR_INVALID_RESPONSE'
    throw wrapped
  }
  if (response?.ok !== true) {
    const error = new Error(`Rust sidecar refused ${String(request?.op ?? 'request')}: ${response?.error ?? 'unknown error'}`)
    error.code = 'SIDECAR_REFUSED'
    error.response = response
    throw error
  }
  return response
}
