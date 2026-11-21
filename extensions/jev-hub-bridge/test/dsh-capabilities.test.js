// dsh-capabilities.test.js — G1.2 (REVIEW-12): DSH executor khai capability
// metadata ĐỦ 8 mục qua cùng contract với dispatcher (declareCapabilities fail
// loud) — Apps registry đọc trực tiếp descriptor này. Khai phải trung thực từ
// góc nhìn bridge: vòng native thuộc process con; những gì bridge không thấy
// phải khai unsupported kèm lý do (0 network — không spawn thật nào ở đây).

import test from 'node:test'
import assert from 'node:assert/strict'
import { DshExecutor } from '../src/dsh-executor.js'
import { AGENT_CAPABILITIES } from '../src/dispatcher/agent-execution-adapter.js'

test('G1.2 — DshExecutor.describeCapabilities: đủ 8 mục theo danh mục đóng, trung thực về ranh giới native', () => {
  const dsh = new DshExecutor({ cliEntry: '/x/bin.ts', isolation: null })
  const declared = dsh.describeCapabilities()
  assert.deepEqual(declared.map((c) => c.id), [...AGENT_CAPABILITIES])
  const byId = Object.fromEntries(declared.map((c) => [c.id, c]))
  // Bridge làm được: gate trước spawn, supervised stop, quan sát exit/journal.
  assert.equal(byId.nativeToolCalling.supported, true)
  assert.equal(byId.permissionInterception.supported, true)
  assert.equal(byId.cancellation.supported, true)
  assert.equal(byId.sessionPersistence.supported, true)
  assert.equal(byId.structuredExecutionEvents.supported, true)
  // Bridge KHÔNG thấy: stream, usage, model selection — unsupported kèm lý do.
  for (const id of ['streaming', 'usageSignals', 'modelProviderSelection']) {
    assert.equal(byId[id].supported, false, `${id} phải khai unsupported từ góc nhìn bridge`)
    assert.equal(typeof byId[id].reason, 'string')
    assert.ok(byId[id].reason.length > 0)
  }
})
