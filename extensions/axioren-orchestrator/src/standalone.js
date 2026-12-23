// standalone.js — host-free bridge runner (D2 split).
//
// Boots the same core runtime as the Cordis plugin (src/core.js) in its own
// process for loopback-only runs (audit harnesses, tests); the product web
// entry mounts the bridge as a profile plugin inside the web host instead.
// There is no webServer here: the loopback listener keeps its Bearer-token
// fence and rejects browser Origins (getWebOrigin null).
//
// Env contract: see src/core.js header. Exit codes: 0 clean stop, 1 boot error.
import { createBridgeCore, BridgeConfigError } from './core.js'

const log = (...a) => console.log(`[axioren-orchestrator] ${a.join(' ')}`)

let core
try {
  core = createBridgeCore({
    env: process.env,
    log,
    warn: (message) => console.warn(`[axioren-orchestrator] ${message}`),
  })
} catch (error) {
  if (error instanceof BridgeConfigError) {
    console.error(`[axioren-orchestrator] cấu hình thiếu/sai: ${error.message}`)
    process.exit(1)
  }
  throw error
}

const port = await core.listen()
console.log(`[axioren-orchestrator] standalone ready http://127.0.0.1:${port} (token theo AXIO_HOME/AXIO_BRIDGE_TOKEN)`)

let stopping = false
const stop = async (signal) => {
  if (stopping) return
  stopping = true
  log(`received ${signal} — draining`)
  try {
    await core.close()
  } catch (error) {
    console.error(`[axioren-orchestrator] close lỗi: ${String(error)}`)
    process.exitCode = 1
  }
  process.exit(process.exitCode ?? 0)
}
process.on('SIGINT', () => { void stop('SIGINT') })
process.on('SIGTERM', () => { void stop('SIGTERM') })