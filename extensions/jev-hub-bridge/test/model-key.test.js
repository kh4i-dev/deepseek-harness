// model-key.test.js — contract env key của bridge: AXIO_CORE_API_KEY ưu tiên, NENE_KEY_NVIDIA fallback.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { resolveModelKey } from '../src/model-key.js'
import { buildAxioCoreProvider } from '../src/dispatcher/axio-core-adapter.js'
import { buildDispatcherExecutor } from '../src/axio-dispatcher.js'

test('resolveModelKey: AXIO_CORE_API_KEY ưu tiên NENE_KEY_NVIDIA', () => {
  assert.equal(resolveModelKey({ AXIO_CORE_API_KEY: 'axio-key', NENE_KEY_NVIDIA: 'nene-key' }), 'axio-key')
  assert.equal(resolveModelKey({ AXIO_CORE_API_KEY: 'axio-key' }), 'axio-key')
  assert.equal(resolveModelKey({ NENE_KEY_NVIDIA: 'nene-key' }), 'nene-key', 'fallback tương thích ngược')
})

test('resolveModelKey: thiếu/rỗng ⇒ null (không kế thừa key máy khi env rỗng)', () => {
  assert.equal(resolveModelKey({}), null)
  assert.equal(resolveModelKey({ AXIO_CORE_API_KEY: '', NENE_KEY_NVIDIA: '' }), null)
  assert.equal(resolveModelKey({ AXIO_CORE_API_KEY: '', NENE_KEY_NVIDIA: 'nene-key' }), 'nene-key')
})

test('buildAxioCoreProvider: chỉ AXIO_CORE_API_KEY ⇒ provider dựng được; env rỗng ⇒ null', () => {
  const provider = buildAxioCoreProvider({ AXIO_CORE_API_KEY: 'axio-key', AXIO_CORE_MODEL: 'stub-model' })
  assert.ok(provider, 'provider phải dựng được khi có AXIO_CORE_API_KEY')
  assert.equal(provider.model, 'stub-model')
  assert.equal(buildAxioCoreProvider({}), null, 'thiếu key ⇒ null (executor unavailable, không faux)')
})

test('buildDispatcherExecutor: chỉ AXIO_CORE_API_KEY ⇒ executor dựng được; env rỗng ⇒ null', () => {
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-model-key-'))
  try {
    const executor = buildDispatcherExecutor({ policy: {}, workDir, env: { AXIO_CORE_API_KEY: 'axio-key' } })
    assert.ok(executor, 'executor phải dựng được khi có AXIO_CORE_API_KEY')
    assert.equal(buildDispatcherExecutor({ policy: {}, workDir, env: {} }), null, 'thiếu key ⇒ null')
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 })
  }
})
