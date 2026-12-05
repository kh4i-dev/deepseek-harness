import fs from 'node:fs'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const moduleRepoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const sleepWord = new Int32Array(new SharedArrayBuffer(4))

function sleep(ms) {
  Atomics.wait(sleepWord, 0, 0, ms)
}

function sidecarBinary(repoRoot, env) {
  const explicit = env.AXIO_SIDECAR_BIN
  const candidate = explicit || path.join(repoRoot, 'native', 'sidecar', 'target', 'release', process.platform === 'win32' ? 'axio-sidecar.exe' : 'axio-sidecar')
  if (!fs.existsSync(candidate)) {
    const error = new Error(`Rust sidecar binary is missing: ${candidate}; run node native/sidecar/scripts/build-native.mjs or set AXIO_SIDECAR_BIN`)
    error.code = 'SIDECAR_BINARY_MISSING'
    throw error
  }
  return candidate
}

/**
 * Start the independent canonical writer and wait for its loopback ready record.
 * @param {object} options Runtime options.
 * @param {string} options.home Bridge home containing the canonical journal.
 * @param {string} [options.repoRoot] AXIOREN checkout root used to locate the release binary.
 * @param {object} [options.env] Environment overrides; AXIO_SIDECAR_BIN selects an explicit binary.
 * @param {(message: string) => void} [options.log] Diagnostic logger; never receives the token.
 * @returns {{backend: 'rust', port: number, token: string, pid: number, binary: string, close: () => Promise<void>}} Running sidecar ownership.
 */
export function startRustSidecar({ home, repoRoot = moduleRepoRoot, env = process.env, log = () => {} }) {
  if (typeof home !== 'string' || home.length === 0) throw new TypeError('Rust sidecar home is required')
  fs.mkdirSync(home, { recursive: true })
  const binary = sidecarBinary(repoRoot, env)
  const token = randomBytes(32).toString('base64url')
  const nonce = randomBytes(6).toString('hex')
  const readyPath = path.join(home, `sidecar-ready-${process.pid}-${nonce}.json`)
  const diagnosticsPath = path.join(home, 'sidecar.log')
  const diagnosticsOffset = fs.existsSync(diagnosticsPath) ? fs.statSync(diagnosticsPath).size : 0
  const diagnosticsFd = fs.openSync(diagnosticsPath, 'a')
  let child
  try {
    child = spawn(binary, ['serve', '--home', home, '--port', '0', '--ready-file', readyPath], {
      env: { ...env, AXIO_SIDECAR_TOKEN: token },
      stdio: ['ignore', diagnosticsFd, diagnosticsFd],
      windowsHide: true,
    })
  } finally {
    fs.closeSync(diagnosticsFd)
  }
  let closed = false
  const stop = async () => {
    if (closed) return
    closed = true
    try { fs.rmSync(readyPath, { force: true }) } catch { /* ready record is only a discovery cache */ }
    if (child.exitCode !== null || child.signalCode !== null) return
    const exited = new Promise((resolve) => child.once('exit', resolve))
    child.kill()
    await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 3000))])
  }
  const diagnostics = () => {
    try {
      const size = fs.statSync(diagnosticsPath).size
      if (size <= diagnosticsOffset) return ''
      const readLen = Math.min(size - diagnosticsOffset, 65536)
      const start = size - readLen
      const buf = Buffer.alloc(readLen)
      const fd = fs.openSync(diagnosticsPath, 'r')
      try {
        fs.readSync(fd, buf, 0, readLen, start)
      } finally {
        fs.closeSync(fd)
      }
      return buf.toString('utf8').trim()
    } catch { return '' }
  }
  try {
    const deadline = Date.now() + 10000
    while (Date.now() < deadline) {
      if (fs.existsSync(readyPath)) {
        try {
          const ready = JSON.parse(fs.readFileSync(readyPath, 'utf8'))
          if (ready?.ok === true && ready?.pid === child.pid && Number.isInteger(ready?.port) && ready.port > 0) {
            log(`Rust sidecar ready on 127.0.0.1:${ready.port} (pid=${child.pid}, backend=rust)`)
            return { backend: 'rust', port: ready.port, token, pid: child.pid, binary, close: stop }
          }
        } catch { /* the writer may still be committing the one-line ready record */ }
      }
      const currentDiagnostics = diagnostics()
      if (/writer-busy|active writer/i.test(currentDiagnostics)) throw new Error(`Rust sidecar writer-busy: ${currentDiagnostics}`)
      sleep(20)
    }
    throw new Error(`Rust sidecar did not become ready within 10000ms: ${diagnostics() || 'no diagnostic output'}`)
  } catch (error) {
    child.kill()
    try { fs.rmSync(readyPath, { force: true }) } catch { /* discovery cache cleanup */ }
    throw error
  }
}
