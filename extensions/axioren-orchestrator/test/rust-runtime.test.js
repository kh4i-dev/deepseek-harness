import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startRustSidecar } from '../src/rust-runtime.js'
import { requestSidecar } from '../src/sidecar-client.js'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

test('Rust runtime owns lifecycle and enforces one writer across restart', async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-rust-runtime-'))
  const logs = []
  const log = (message) => logs.push(message)
  const runtime = startRustSidecar({ home, repoRoot, env: {}, log })
  t.after(async () => {
    await runtime.close()
    fs.rmSync(home, { recursive: true, force: true })
  })
  assert.equal(runtime.backend, 'rust')
  assert.ok(Number.isInteger(runtime.port) && runtime.port > 0)
  assert.ok(runtime.token.length >= 32)
  assert.equal(requestSidecar({ port: runtime.port, token: runtime.token, request: { op: 'ping' } }).pong, true)
  assert.ok(logs.every((line) => !line.includes(runtime.token)), 'lifecycle logs must not contain the token')

  assert.throws(
    () => startRustSidecar({ home, repoRoot, env: {}, log }),
    (error) => /writer-busy|active writer/i.test(error.message),
  )
  await runtime.close()
  const restarted = startRustSidecar({ home, repoRoot, env: {}, log })
  t.after(async () => { await restarted.close() })
  assert.equal(requestSidecar({ port: restarted.port, token: restarted.token, request: { op: 'ping' } }).pong, true)
  await restarted.close()
})

test('Rust runtime reports an explicitly configured missing binary', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-rust-missing-'))
  const missing = path.join(home, 'does-not-exist.exe')
  assert.throws(
    () => startRustSidecar({ home, repoRoot, env: { AXIO_SIDECAR_BIN: missing } }),
    (error) => error.code === 'SIDECAR_BINARY_MISSING' && error.message.includes(missing),
  )
  fs.rmSync(home, { recursive: true, force: true })
})
