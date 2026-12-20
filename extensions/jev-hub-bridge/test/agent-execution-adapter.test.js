// agent-execution-adapter.test.js — G1 (REVIEW-12) AgentExecutionAdapter contract (0 network).
//
// Đo ĐÚNG đại lượng:
//   A1 — capability declaration: ĐỦ 8 mục; thiếu/lạ/sai kiểu ⇒ CapabilityDeclarationError
//        (declaration là bắt buộc, fail loud — không chạy với declaration lỏng).
//   A2 — single loop owner: start lần hai khi vòng đang chạy ⇒ LoopOwnerError (G1-A01
//        structural guard); vòng đóng xong ⇒ start tuần tự tiếp theo hợp lệ.
//   A3 — correlation stamp: runId/attemptId do caller cấp được stamp vào từng receipt
//        (G1.3 — journal qua engine là writer duy nhất đưa vào canonical events).
//   A4 — usage(): nguồn usage (usageSource) từ model response; thiếu usage ở một turn ⇒ known=false
//        (UNKNOWN — không bịa 0).
//   A5 — cancel()/dispose(): phản ánh đúng declaration; dispose khi vòng đang chạy bị chặn.

import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { ToolDispatcher } from '../src/dispatcher/dispatcher.js'
import { createFilesystemAdapter } from '../src/dispatcher/adapters.js'
import { createDispatcherPolicy } from '../src/dispatcher/policy-engine.js'
import { AGENT_CAPABILITIES, declareCapabilities, createDispatcherExecutionAdapter, LoopOwnerError, CapabilityDeclarationError } from '../src/dispatcher/agent-execution-adapter.js'
import { DISPATCHER_EXECUTION_CAPABILITIES } from '../src/axio-dispatcher.js'
import { resolvePolicyConfig } from '../src/policy.js'

function tmpRoot() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'axio-adapter-'))
}

/** ToolDispatcher cho MỘT vòng — cùng wiring production (filesystem adapter + policy allow). */
function buildDispatcher(root) {
  const policy = resolvePolicyConfig({ env: {}, dirs: { dshWork: root }, scratchRoot: path.dirname(root) })
  const d = new ToolDispatcher({
    policyEngine: createDispatcherPolicy({ policy, workspaceDir: root, writeApproval: 'allow' }),
    adapters: new Map([['filesystem', createFilesystemAdapter({ policy, workspaceDir: root })]]),
  })
  d.registerTool({ name: 'fs_write', description: 'ghi file', parameters: { type: 'object', properties: { file_path: { type: 'string' }, content: { type: 'string' } }, required: ['file_path', 'content'] }, adapter: 'filesystem' })
  d.registerTool({ name: 'fs_read', description: 'đọc file', parameters: { type: 'object', properties: { file_path: { type: 'string' } }, required: ['file_path'] }, adapter: 'filesystem' })
  return d
}

const toolCall = (name, args, id) => ({ id, type: 'function', function: { name, arguments: JSON.stringify(args) } })
const toolTurn = (calls, tokens = 30) => ({ httpStatus: 200, id: `m-${calls.length}`, message: { content: null, tool_calls: calls }, usage: { total_tokens: tokens }, elapsedMs: 3 })
const finalTurn = (text = 'xong', tokens = 10) => ({ httpStatus: 200, id: 'm-final', message: { content: text }, usage: { total_tokens: tokens }, elapsedMs: 3 })

const FULL_DECLARATION = {
  nativeToolCalling: { supported: true, reason: 'r' },
  streaming: { supported: false, reason: 'r' },
  usageSignals: { supported: true, reason: 'r' },
  permissionInterception: { supported: true, reason: 'r' },
  cancellation: { supported: false, reason: 'r' },
  sessionPersistence: { supported: false, reason: 'r' },
  modelProviderSelection: { supported: true, reason: 'r' },
  structuredExecutionEvents: { supported: true, reason: 'r' },
}

test('A1 — declareCapabilities: đủ 8 mục theo danh mục đóng; thiếu/lạ/sai kiểu ⇒ lỗi', () => {
  const declared = declareCapabilities(FULL_DECLARATION)
  assert.deepEqual(declared.map((c) => c.id), [...AGENT_CAPABILITIES])
  assert.equal(declared.find((c) => c.id === 'streaming').supported, false)

  const { streaming, ...missingOne } = FULL_DECLARATION
  assert.throws(() => declareCapabilities(missingOne), (e) => e instanceof CapabilityDeclarationError && /streaming/.test(e.message))
  assert.throws(() => declareCapabilities({ ...FULL_DECLARATION, teleport: { supported: true } }), (e) => e instanceof CapabilityDeclarationError && /teleport/.test(e.message))
  assert.throws(() => declareCapabilities(null), CapabilityDeclarationError)
  assert.throws(() => declareCapabilities([FULL_DECLARATION]), CapabilityDeclarationError)
})

test('A1b — production declaration của axio-dispatcher khai đủ 8 và trung thực về supported/unsupported', () => {
  const declared = declareCapabilities(DISPATCHER_EXECUTION_CAPABILITIES)
  assert.equal(declared.length, AGENT_CAPABILITIES.length)
  const byId = Object.fromEntries(declared.map((c) => [c.id, c]))
  assert.equal(byId.nativeToolCalling.supported, true)
  assert.equal(byId.usageSignals.supported, true)
  assert.equal(byId.permissionInterception.supported, true)
  assert.equal(byId.cancellation.supported, true, 'cancel seam đã wired end-to-end (round 5) ⇒ khai supported')
  assert.match(String(byId.cancellation.reason), /cooperative/)
  // Trung thực: những gì runtime chưa có phải khai unsupported kèm lý do.
  for (const id of ['streaming', 'sessionPersistence']) {
    assert.equal(byId[id].supported, false, `${id} phải khai unsupported`)
    assert.equal(typeof byId[id].reason, 'string')
  }
})

test('A2 — single loop owner: start lần hai khi vòng đang chạy ⇒ LoopOwnerError; tuần tự thì hợp lệ', async () => {
  const root = tmpRoot()
  let releaseFirst
  const gate = new Promise((resolve) => { releaseFirst = resolve })
  let started = 0
  const execution = createDispatcherExecutionAdapter({
    createDispatcher: () => buildDispatcher(root),
    capabilities: FULL_DECLARATION,
  })
  const first = execution.start({
    callModel: async () => { started += 1; await gate; return finalTurn() },
    messages: [{ role: 'user', content: 'probe' }],
    maxTurns: 4,
  })
  // start() set ownership ĐỒNG BỘ trước await đầu tiên ⇒ vòng #1 là owner hiện hành.
  assert.equal(execution.loopActive, true)
  let blockedLoopCalls = 0
  await assert.rejects(
    () => execution.start({ callModel: async () => { blockedLoopCalls += 1; return finalTurn() }, messages: [{ role: 'user', content: 'x' }] }),
    (e) => e instanceof LoopOwnerError && e.code === 'loop-owner-conflict' && /MỘT loop owner/.test(e.message),
    'vòng thứ hai trên cùng attempt phải bị chặn ở cấu trúc (G1-A01)',
  )
  assert.equal(blockedLoopCalls, 0, 'vòng bị chặn KHÔNG được gọi model')
  releaseFirst()
  const run = await first
  assert.equal(execution.loopActive, false)
  assert.equal(run.stoppedBy, 'final')
  // Tuần tự (vòng cũ đã đóng) ⇒ start mới hợp lệ — owner là per-attempt, không phải per-forever.
  const second = await execution.start({ callModel: async () => finalTurn('ok-2'), messages: [{ role: 'user', content: 'probe 2' }], maxTurns: 4 })
  assert.equal(second.stoppedBy, 'final')
})

test('A3 — correlation: runId/attemptId do caller cấp được stamp vào receipt; loopId khớp', async () => {
  const root = tmpRoot()
  let turn = 0
  const execution = createDispatcherExecutionAdapter({ createDispatcher: () => buildDispatcher(root), capabilities: FULL_DECLARATION })
  const run = await execution.start({
    callModel: async () => {
      turn += 1
      if (turn === 1) return toolTurn([toolCall('fs_write', { file_path: 'note.md', content: 'g1 correlation' }, 'call_1')])
      return finalTurn('đã ghi')
    },
    messages: [{ role: 'user', content: 'ghi note.md' }],
    maxTurns: 4,
    runId: 'axio-run-fixed',
    attemptId: 3,
  })
  assert.equal(run.loopId, 'axio-run-fixed')
  const receipts = run.turns.flatMap((t) => t.receipts)
  assert.equal(receipts.length, 1)
  assert.equal(receipts[0].runId, 'axio-run-fixed')
  assert.equal(receipts[0].attemptId, 3)
  assert.equal(receipts[0].executorId, 'axio-dispatcher', 'correlation G1.3: executorId stamp')
  assert.equal(receipts[0].modelRequestId, 'm-1', 'correlation G1.3: modelRequestId = id model call phát tool_call')
  assert.equal(execution.loopId, 'axio-run-fixed')
  assert.equal(fs.readFileSync(path.join(root, 'note.md'), 'utf8'), 'g1 correlation')
})

test('A3b — runId tự cấp khi caller không cung cấp; format một nguồn newRunId', async () => {
  const root = tmpRoot()
  const execution = createDispatcherExecutionAdapter({ createDispatcher: () => buildDispatcher(root), capabilities: FULL_DECLARATION })
  const run = await execution.start({ callModel: async () => finalTurn(), messages: [{ role: 'user', content: 'x' }], maxTurns: 2 })
  assert.match(run.loopId, /^axio-run-\d+-[a-z0-9]+$/)
})

test('A4 — usage(): nguồn usage model response; thiếu usage một turn ⇒ known=false (không bịa 0)', async () => {
  const root = tmpRoot()
  let turn = 0
  const execution = createDispatcherExecutionAdapter({ createDispatcher: () => buildDispatcher(root), capabilities: FULL_DECLARATION })
  await execution.start({
    callModel: async () => {
      turn += 1
      if (turn === 1) return toolTurn([toolCall('fs_write', { file_path: 'u.md', content: 'u' }, 'call_1')], 30)
      return finalTurn('xong', 10)
    },
    messages: [{ role: 'user', content: 'ghi' }],
    maxTurns: 4,
  })
  assert.deepEqual(execution.usage(), { known: true, totalTokens: 40, reason: null, usageSource: 'model response usage per call (m1_api_accepted.id gắn turn)', turns: 2 })

  const root2 = tmpRoot()
  const execution2 = createDispatcherExecutionAdapter({ createDispatcher: () => buildDispatcher(root2), capabilities: FULL_DECLARATION })
  await execution2.start({ callModel: async () => ({ ...finalTurn(), usage: null }), messages: [{ role: 'user', content: 'x' }], maxTurns: 2 })
  const unknown = execution2.usage()
  assert.equal(unknown.known, false)
  assert.equal(unknown.totalTokens, null, 'UNKNOWN không được thành 0')
  assert.match(String(unknown.reason), /thiếu usage/)

  const fresh = createDispatcherExecutionAdapter({ createDispatcher: () => buildDispatcher(tmpRoot()), capabilities: FULL_DECLARATION })
  assert.equal(fresh.usage().known, false, 'chưa chạy vòng nào ⇒ usage UNKNOWN')
})

test('A5 — cancel/dispose: cancel phản ánh đúng declaration unsupported; dispose khi đang chạy bị chặn', async () => {
  const root = tmpRoot()
  const execution = createDispatcherExecutionAdapter({ createDispatcher: () => buildDispatcher(root), capabilities: FULL_DECLARATION })
  const cancel = await execution.cancel()
  assert.equal(cancel.supported, false, 'declaration cancellation: unsupported ⇒ cancel KHÔNG giả vờ hủy')

  let release
  const gate = new Promise((resolve) => { release = resolve })
  const pending = execution.start({ callModel: async () => { await gate; return finalTurn() }, messages: [{ role: 'user', content: 'x' }] })
  await assert.rejects(() => execution.dispose(), LoopOwnerError)
  release()
  await pending
  await execution.dispose() // vòng đã đóng ⇒ dispose hợp lệ
})

test('A5b — declaration khai cancellation supported ⇒ cancel() trả supported:true (declaration là nguồn)', async () => {
  const root = tmpRoot()
  const execution = createDispatcherExecutionAdapter({ createDispatcher: () => buildDispatcher(root), capabilities: { ...FULL_DECLARATION, cancellation: { supported: true, reason: 'r' } } })
  assert.deepEqual(await execution.cancel(), { supported: true })
})

test('A6 — requestCancel hợp tác: không unit mới sau cancel (tool_call phát ra bị bỏ); stoppedBy cancelled', async () => {
  const root = tmpRoot()
  let calls = 0
  let release
  let markEntered
  const entered = new Promise((resolve) => { markEntered = resolve }) // callModel #1 đã tới gate
  const gate = new Promise((resolve) => { release = resolve })
  const execution = createDispatcherExecutionAdapter({ createDispatcher: () => buildDispatcher(root), capabilities: FULL_DECLARATION })
  const pending = execution.start({
    callModel: async () => {
      calls += 1
      if (calls === 1) { markEntered(); await gate; return toolTurn([toolCall('fs_write', { file_path: 'cancel.md', content: 'done-unit' }, 'call_c1')], 20) }
      return finalTurn('không bao giờ tới', 5)
    },
    messages: [{ role: 'user', content: 'ghi cancel.md' }],
    maxTurns: 4,
  })
  await entered
  const ack = execution.requestCancel()
  assert.equal(ack.requested, true)
  release()
  const run = await pending
  assert.equal(run.stoppedBy, 'cancelled', 'cancel là stoppedBy riêng — không nhầm model-call-error/max-turns')
  assert.equal(calls, 1, 'KHÔNG model call thêm sau cancel')
  assert.equal(run.turns.length, 1)
  // Không side effect sau cancel: model call đang giữa chừng hoàn tất, nhưng
  // tool_call phát ra KHÔNG được thực thi (receipts rỗng, file không tồn tại).
  assert.equal(run.turns[0].m2_tool_calls_emitted.count, 1)
  assert.equal(run.turns[0].receipts.length, 0)
  assert.equal(fs.existsSync(path.join(root, 'cancel.md')), false)
  assert.equal(execution.loopActive, false)
  // usage của model call đã chạy vẫn là nguồn usage thật (một turn, 20 tokens) — không bịa, không mất.
  assert.equal(execution.usage().known, true)
  assert.equal(execution.usage().totalTokens, 20)
})

test('A7 — requestCancel khi không có vòng ⇒ requested:false; vòng xong requestCancel muộn vô hại', async () => {
  const root = tmpRoot()
  const execution = createDispatcherExecutionAdapter({ createDispatcher: () => buildDispatcher(root), capabilities: FULL_DECLARATION })
  assert.deepEqual(execution.requestCancel(), { requested: false, reason: 'không có vòng đang chạy' })
  await execution.start({ callModel: async () => finalTurn('xong'), messages: [{ role: 'user', content: 'x' }], maxTurns: 2 })
  assert.equal(execution.requestCancel().requested, false)
})
