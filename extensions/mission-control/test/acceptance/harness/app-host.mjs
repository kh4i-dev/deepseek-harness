// app-host.mjs — điều khiển process con chạy Mission Control thật (host-entry.mjs).
//
// Trách nhiệm: cấp env SẠCH (xoá mọi AXIO_MC_* thừa hưởng từ máy), chờ 'ready',
// gửi lệnh dispose, và dọn process. Không đọc token từ app/IDE nào khác.

import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

import { resolveBinary } from './scratch.mjs'

const HOST_ENTRY = path.join(path.dirname(fileURLToPath(import.meta.url)), 'host-entry.mjs')

/**
 * Khởi động một Mission Control host thật trên scratch đã cho.
 * @param {object} options
 * @param {object} options.scratch Scratch env (xem scratch.mjs).
 * @param {Record<string, string|null>} [options.overrides] Ghi đè env AXIO_MC_* (null = bỏ biến).
 * @param {string} [options.token] Token phiên; mặc định dùng scratch.token.
 * @param {number} [options.port] Port; mặc định 0 để OS cấp.
 * @returns {Promise<object>} Host handle.
 */
export async function startHost({ scratch, overrides = {}, token = scratch.token, port = 0, startTimeoutMs = 30000 }) {
  const env = { ...process.env }
  for (const key of Object.keys(env)) if (key.startsWith('AXIO_MC_') || key.startsWith('AXIO_BRIDGE_')) delete env[key]
  Object.assign(env, {
    AXIO_MC_PORT: String(port),
    AXIO_MC_TOKEN: token,
    AXIO_MC_REPO: scratch.paths.repo,
    AXIO_MC_GIT: await resolveBinary('git'),
    AXIO_MC_POWERSHELL: await resolveBinary('pwsh'),
    AXIO_MC_JOURNAL: scratch.journalPath,
    AXIO_MC_EVIDENCE: scratch.paths.evidence,
  })
  for (const [key, value] of Object.entries(overrides)) {
    if (value === null) delete env[key]
    else env[key] = value
  }

  const child = spawn(process.execPath, [HOST_ENTRY], { env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
  scratch.own(child.pid)

  const events = []
  const waiters = []
  let stdoutBuffer = ''
  let stderr = ''
  let exited = null
  const exitPromise = new Promise(resolve => { child.once('exit', (code, signal) => { exited = { code, signal }; resolve(exited) }) })

  const push = event => {
    events.push(event)
    for (const waiter of [...waiters]) {
      if (waiter.match(event)) {
        waiters.splice(waiters.indexOf(waiter), 1)
        waiter.resolve(event)
      }
    }
  }

  child.stdout.setEncoding('utf8')
  child.stdout.on('data', chunk => {
    stdoutBuffer += chunk
    let index
    while ((index = stdoutBuffer.indexOf('\n')) !== -1) {
      const line = stdoutBuffer.slice(0, index).trim()
      stdoutBuffer = stdoutBuffer.slice(index + 1)
      if (line === '') continue
      try { push(JSON.parse(line)) } catch { push({ event: 'unparsed', line }) }
    }
  })
  child.stderr.setEncoding('utf8')
  child.stderr.on('data', chunk => { stderr += chunk })

  const nextEvent = (match, timeoutMs) => new Promise((resolve, reject) => {
    const existing = events.find(match)
    if (existing) { resolve(existing); return }
    const waiter = { match, resolve }
    waiters.push(waiter)
    const timer = setTimeout(() => {
      waiters.splice(waiters.indexOf(waiter), 1)
      reject(new Error(`hết ${timeoutMs}ms chờ event host; đã thấy: ${JSON.stringify(events.map(e => e.event))}${stderr ? `; stderr=${stderr.slice(-500)}` : ''}`))
    }, timeoutMs)
    const done = waiter.resolve
    waiter.resolve = value => { clearTimeout(timer); done(value) }
  })

  let ready
  try {
    ready = await nextEvent(event => event.event === 'ready' || event.event === 'mount-failed', startTimeoutMs)
  } catch (error) {
    child.kill()
    throw error
  }
  if (ready.event === 'mount-failed') {
    child.kill()
    throw new Error(`Mission Control không mount được: ${ready.message}`)
  }

  const origin = ready.origin
  const actualPort = Number(new URL(origin).port)
  const handle = {
    origin,
    port: actualPort,
    pid: child.pid,
    token,
    events,
    stderr: () => stderr,
    child,
    exit: exitPromise,
    hasExited: () => exited !== null,
    waitEvent: (name, timeoutMs = 30000) => nextEvent(event => event.event === name, timeoutMs),
    /** Gửi lệnh dispose và chờ process thoát; trả thời gian dispose do host tự đo. */
    async dispose({ timeoutMs = 30000 } = {}) {
      const started = Date.now()
      child.stdin.write(`${JSON.stringify({ cmd: 'dispose' })}\n`)
      const event = await nextEvent(candidate => candidate.event === 'disposed' || candidate.event === 'dispose-failed', timeoutMs)
      const exit = await Promise.race([exitPromise, new Promise((_, reject) => setTimeout(() => reject(new Error('host không thoát sau khi dispose')), timeoutMs))])
      if (event.event === 'dispose-failed') throw new Error(`dispose lỗi: ${event.message}`)
      return { disposeMs: event.elapsedMs, totalMs: Date.now() - started, exitCode: exit.code }
    },
    /** Dừng cứng khi test hỏng giữa đường (không phải đường thoát bình thường). */
    async kill() {
      if (exited) return exited
      child.kill()
      return exitPromise
    },
  }
  return handle
}
