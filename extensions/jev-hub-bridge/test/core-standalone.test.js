// core-standalone.test.js — D2: the host-free bridge runtime (src/core.js) that
// the standalone runner and the Cordis plugin share. Boots a real core in a
// throwaway home on an OS-assigned port and exercises the loopback contract:
// Bearer fence, read routes, fail-closed admission, clean close. No model, no
// worker, no host — isolation resolves against the temp home.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createBridgeCore, BridgeConfigError } from '../src/core.js'

function tempEnv() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-core-'))
  return {
    home,
    env: {
      AXIO_HOME: home,
      AXIO_BRIDGE_PORT: '0',
      AXIO_WORK: path.join(home, 'work'),
      AXIO_WORK_ROOT: path.join(home, 'work-root'),
      AXIO_DSH_HOME: path.join(home, 'dsh-home'),
      AXIO_AGENTS_HOME: path.join(home, 'agents-home'),
      AXIO_SCRATCH_ROOT: home,
      AXIO_CLI_ENTRY: path.join(home, 'controlled-cli.ts'),
      AXIO_SIDECAR: '0',
      AXIO_WORKSPACE_MODE: 'shared',
    },
  }
}

test('createBridgeCore fails closed on missing/invalid config', () => {
  assert.throws(() => createBridgeCore({ env: {} }), BridgeConfigError)
  // Port không hợp lệ (không phải số nguyên 0..65535) cũng fail-closed.
  assert.throws(() => createBridgeCore({ env: { AXIO_HOME: os.tmpdir(), AXIO_BRIDGE_PORT: 'abc' } }), BridgeConfigError)
  assert.throws(() => createBridgeCore({ env: { AXIO_HOME: os.tmpdir(), AXIO_BRIDGE_PORT: '70000' } }), BridgeConfigError)
})

test('core boots host-free: Bearer fence, reads, fail-closed admission, clean close', async () => {
  const { home, env } = tempEnv()
  const core = createBridgeCore({ env, log: () => {}, warn: () => {} })
  const port = await core.listen()
  try {
    const auth = JSON.parse(fs.readFileSync(path.join(home, 'bridge-auth.json'), 'utf8'))
    const headers = { Authorization: `Bearer ${auth.token}` }

    const unauth = await fetch(`http://127.0.0.1:${port}/health`)
    assert.equal(unauth.status, 401, 'loopback không đồng nghĩa an toàn — thiếu token phải 401')

    const health = await fetch(`http://127.0.0.1:${port}/health`, { headers })
    assert.equal(health.status, 200)

    const projection = await (await fetch(`http://127.0.0.1:${port}/projection`, { headers })).json()
    assert.equal(projection.ok, true)
    assert.equal(projection.instanceId, core.instanceId)

    const badGoal = await fetch(`http://127.0.0.1:${port}/goal`, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({}),
    })
    assert.equal(badGoal.status, 400, 'thiếu text phải fail-closed, không admission')
  } finally {
    await core.close()
  }
  // close() releases the writer lock: a second core can own the same home.
  const second = createBridgeCore({ env, log: () => {}, warn: () => {} })
  try {
    assert.ok(second.instanceId !== core.instanceId)
  } finally {
    await second.close()
  }
})

test('AXIO_WORK is the neutral workspace name; AXIO_DSH_WORK stays as alias', () => {
  const { home, env } = tempEnv()
  delete env.AXIO_WORK
  const core = createBridgeCore({ env, log: () => {}, warn: () => {} })
  try {
    // Alias path: workspace falls back to <home>/dsh-work when neither is set.
    assert.equal(core.dirs.dshWork, path.join(home, 'dsh-work'))
  } finally {
    void core.close()
  }
  const withWork = tempEnv()
  withWork.env.AXIO_WORK = path.join(withWork.home, 'custom-work')
  withWork.env.AXIO_DSH_WORK = path.join(withWork.home, 'legacy-work')
  const core2 = createBridgeCore({ env: withWork.env, log: () => {}, warn: () => {} })
  try {
    assert.equal(core2.dirs.dshWork, path.join(withWork.home, 'custom-work'), 'AXIO_WORK wins over the legacy alias')
  } finally {
    void core2.close()
  }
})