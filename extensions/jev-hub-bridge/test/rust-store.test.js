import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { BridgeStore } from '../src/store.js'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const sidecarBin = path.join(repoRoot, 'native', 'sidecar', 'target', 'release', process.platform === 'win32' ? 'axio-sidecar.exe' : 'axio-sidecar')
const token = 'rust-store-test-token'

async function startServer(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-rust-store-'))
  const readyPath = path.join(home, 'ready.json')
  const child = spawn(sidecarBin, ['serve', '--home', home, '--port', '0', '--ready-file', readyPath], {
    env: { ...process.env, AXIO_SIDECAR_TOKEN: token },
    stdio: ['ignore', 'ignore', 'pipe'],
    windowsHide: true,
  })
  let diagnostics = ''
  child.stderr.setEncoding('utf8')
  child.stderr.on('data', (chunk) => { diagnostics += chunk })
  const stop = async () => {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = new Promise((resolve) => child.once('exit', resolve))
      child.kill()
      await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 3000))])
    }
  }
  t.after(async () => {
    await stop()
    fs.rmSync(home, { recursive: true, force: true })
  })
  const deadline = Date.now() + 5000
  while (!fs.existsSync(readyPath)) {
    if (child.exitCode !== null || Date.now() > deadline) throw new Error(`sidecar did not become ready: ${diagnostics}`)
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  const ready = JSON.parse(fs.readFileSync(readyPath, 'utf8'))
  return { home, child, stop, sidecar: { port: ready.port, token } }
}

test('BridgeStore delegates synchronous append to Rust without acquiring a local writer', async (t) => {
  const server = await startServer(t)
  const store = new BridgeStore(server.home, { sidecar: server.sidecar })
  store.load()
  store.acquireWriter()
  const observed = []
  store.onEvent((event) => observed.push(event.seq))
  const event = store.append('axio.goal.accepted', { goalId: 'g-rust', payload: { text: 'rust owns this write' } })

  assert.equal(event.seq, 1)
  assert.equal(event.goalId, 'g-rust')
  assert.equal(event.taskId, null)
  assert.deepEqual(observed, [1])
  assert.equal(store.eventSeq, 1)
  assert.equal(store.getGoal('g-rust').verdict, null)
  assert.equal(store.writerDb, undefined)
  const lines = fs.readFileSync(path.join(server.home, 'events.jsonl'), 'utf8').trim().split('\n')
  assert.deepEqual(Object.keys(JSON.parse(lines[0])), ['seq', 'at', 'type', 'goalId', 'taskId', 'payload'])
  assert.equal(JSON.parse(fs.readFileSync(path.join(server.home, 'state.json'), 'utf8')).eventSeq, 1)

  const legacy = new BridgeStore(server.home)
  assert.throws(() => legacy.acquireWriter(), (error) => error.code === 'writer-busy')
  legacy.close()
  store.close()
})

test('BridgeStore fails closed after sidecar death and never falls back to Node writes', async (t) => {
  const server = await startServer(t)
  const store = new BridgeStore(server.home, { sidecar: server.sidecar })
  store.load()
  store.acquireWriter()
  await server.stop()
  const before = fs.readFileSync(path.join(server.home, 'events.jsonl'), 'utf8')
  assert.throws(
    () => store.append('axio.goal.accepted', { goalId: 'must-not-write', payload: {} }),
    (error) => error.code === 'SIDECAR_IPC_FAILED',
  )
  assert.equal(store.failed, true)
  assert.equal(fs.readFileSync(path.join(server.home, 'events.jsonl'), 'utf8'), before)
  store.close()
})
