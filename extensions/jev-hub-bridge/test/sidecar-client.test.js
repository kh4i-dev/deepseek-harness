import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { requestSidecar } from '../src/sidecar-client.js'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const sidecarBin = path.join(repoRoot, 'native', 'sidecar', 'target', 'release', process.platform === 'win32' ? 'axio-sidecar.exe' : 'axio-sidecar')

async function startServer(t, { token = 'test-only-token' } = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-sidecar-client-'))
  const readyPath = path.join(home, 'ready.json')
  const child = spawn(sidecarBin, ['serve', '--home', home, '--port', '0', '--ready-file', readyPath], {
    env: { ...process.env, AXIO_SIDECAR_TOKEN: token },
    stdio: ['ignore', 'ignore', 'pipe'],
    windowsHide: true,
  })
  let diagnostics = ''
  child.stderr.setEncoding('utf8')
  child.stderr.on('data', (chunk) => { diagnostics += chunk })
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = new Promise((resolve) => child.once('exit', resolve))
      child.kill()
      await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 3000))])
    }
    fs.rmSync(home, { recursive: true, force: true })
  })
  const deadline = Date.now() + 5000
  while (!fs.existsSync(readyPath)) {
    if (child.exitCode !== null || Date.now() > deadline) throw new Error(`sidecar did not become ready: ${diagnostics}`)
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  const ready = JSON.parse(fs.readFileSync(readyPath, 'utf8'))
  return { home, child, port: ready.port, token }
}

test('native IPC client sends ping to the real Rust sidecar', async (t) => {
  const server = await startServer(t)
  const response = requestSidecar({ port: server.port, token: server.token, request: { op: 'ping' } })
  assert.equal(response.ok, true)
  assert.equal(response.pong, true)
  assert.equal(response.head, 0)
  assert.equal(server.child.exitCode, null)
})

test('native IPC client exposes refusal, malformed response and connection loss', async (t) => {
  const server = await startServer(t)
  assert.throws(
    () => requestSidecar({ port: server.port, token: 'wrong-token', request: { op: 'ping' } }),
    (error) => error.code === 'SIDECAR_REFUSED' && error.response?.error === 'unauthorized',
  )
  assert.throws(
    () => requestSidecar({ port: server.port, token: server.token, request: { op: 'unknown' } }),
    (error) => error.code === 'SIDECAR_REFUSED' && /unknown op/.test(error.response?.error ?? ''),
  )

  const fake = spawn(process.execPath, ['-e', `
    const server = require('node:net').createServer((socket) => {
      socket.once('data', () => { socket.end('{not-json}\\n') })
    })
    server.listen(0, '127.0.0.1', () => console.log(server.address().port))
  `], { stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true })
  t.after(() => { if (fake.exitCode === null && fake.signalCode === null) fake.kill() })
  const fakePort = Number(await new Promise((resolve, reject) => {
    fake.stdout.setEncoding('utf8')
    fake.stdout.once('data', resolve)
    fake.once('error', reject)
  }))
  assert.throws(
    () => requestSidecar({ port: fakePort, request: { op: 'ping' } }),
    (error) => error.code === 'SIDECAR_INVALID_RESPONSE',
  )

  const exited = new Promise((resolve) => server.child.once('exit', resolve))
  server.child.kill()
  await exited
  assert.throws(
    () => requestSidecar({ port: server.port, token: server.token, request: { op: 'ping' }, timeoutMs: 300 }),
    (error) => error.code === 'SIDECAR_IPC_FAILED',
  )
})
