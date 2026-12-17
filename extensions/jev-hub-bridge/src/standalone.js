// standalone.js — host-free bridge runner (D2, docs/UI-P6-SPEC.md §7).
//
// Boots the same core runtime as the Cordis plugin (src/core.js) in its own
// process: the P6 product entry (scripts/start-axioren.mjs) spawns THIS instead
// of a DSH host, so the orchestrator no longer depends on the harness shell.
// There is no webServer here: the loopback listener keeps its Bearer-token
// fence and rejects browser Origins (getWebOrigin null) — the P6 gateway talks
// to it as a loopback driver.
//
// Env contract: see src/core.js header. Exit codes: 0 clean stop, 1 boot error.
import { createBridgeCore, BridgeConfigError } from './core.js'

const log = (...a) => console.log(`[jev-hub-bridge] ${a.join(' ')}`)

let core
try {
  core = createBridgeCore({
    env: process.env,
    log,
    warn: (message) => console.warn(`[jev-hub-bridge] ${message}`),
  })
} catch (error) {
  if (error instanceof BridgeConfigError) {
    console.error(`[jev-hub-bridge] cấu hình thiếu/sai: ${error.message}`)
    process.exit(1)
  }
  throw error
}

const port = await core.listen()
console.log(`[jev-hub-bridge] standalone ready http://127.0.0.1:${port} (token theo AXIO_HOME/AXIO_BRIDGE_TOKEN)`)

let stopping = false
const stop = async (signal) => {
  if (stopping) return
  stopping = true
  log(`received ${signal} — draining`)
  try {
    await core.close()
  } catch (error) {
    console.error(`[jev-hub-bridge] close lỗi: ${String(error)}`)
    process.exitCode = 1
  }
  process.exit(process.exitCode ?? 0)
}
process.on('SIGINT', () => { void stop('SIGINT') })
process.on('SIGTERM', () => { void stop('SIGTERM') })