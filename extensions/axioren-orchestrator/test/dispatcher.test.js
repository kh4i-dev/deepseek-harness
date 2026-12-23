// dispatcher.test.js — Universal Tool Dispatcher: pipeline + adapters + policy (unit, 0 network).
//
// Đo ĐÚNG đại lượng:
//   - KHÔNG tool_call nào chạm adapter khi args chưa qua Schema Validator (m4=false).
//   - KHÔNG bypass Policy Engine (write ngoài ranh giới ⇒ denied, adapterCalls=0, không file).
//   - luồng ask → channel allow ⇒ execute (model không tự cấp quyền — channel mới là nguồn quyền).
//   - stub adapter trả NOT_IMPLEMENTED (không giả thành công).
//   - cli adapter: allowlist + spawn thật + timeout.
// Mọi model call trong test này là FAUX (callModel nội bộ) — KHÔNG gọi NIM.

import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { validateAgainstSchema, parseAndValidateToolArgs } from '../src/dispatcher/schema-validator.js'
import { createNativeAdapter, createFilesystemAdapter, createCliAdapter, createStubAdapter, STUB_ADAPTER_IDS, adapterError } from '../src/dispatcher/adapters.js'
import { createDispatcherPolicy } from '../src/dispatcher/policy-engine.js'
import { ToolDispatcher } from '../src/dispatcher/dispatcher.js'
import { resolvePolicyConfig } from '../src/policy.js'

function tmpDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `${prefix}-`))
}

const FS_WRITE_SCHEMA = {
  type: 'object',
  properties: { file_path: { type: 'string', minLength: 1 }, content: { type: 'string' } },
  required: ['file_path', 'content'],
  additionalProperties: false,
}
const FS_READ_SCHEMA = {
  type: 'object',
  properties: { file_path: { type: 'string', minLength: 1 }, offset: { type: 'integer' }, column: { type: 'integer' } },
  required: ['file_path'],
  additionalProperties: false,
}

function buildWorkspace(policyMode = 'deny', writeApproval = 'allow', channel = null) {
  const root = tmpDir('axio-dispatcher')
  const policy = resolvePolicyConfig({ env: {}, dirs: { dshWork: root }, scratchRoot: path.dirname(root) })
  const policyEngine = createDispatcherPolicy({ policy, workspaceDir: root, writeApproval, permissionChannel: channel })
  const adapters = new Map()
  adapters.set('native', createNativeAdapter({
    handlers: new Map([
      ['sha256_note', (args) => ({ input: args.input, note: 'native-handler-ran' })],
    ]),
  }))
  adapters.set('filesystem', createFilesystemAdapter({ policy, workspaceDir: root }))
  for (const id of STUB_ADAPTER_IDS) adapters.set(id, createStubAdapter(id))
  return { root, policyEngine, adapters }
}

function buildDispatcher({ root, policyEngine, adapters }) {
  const d = new ToolDispatcher({ policyEngine, adapters })
  d.registerTool({ name: 'fs_write', description: 'ghi file', parameters: FS_WRITE_SCHEMA, adapter: 'filesystem' })
  d.registerTool({ name: 'fs_read', description: 'đọc file', parameters: FS_READ_SCHEMA, adapter: 'filesystem' })
  d.registerTool({ name: 'fs_list', description: 'liệt kê', parameters: { type: 'object', properties: {} }, adapter: 'filesystem' })
  d.registerTool({ name: 'sha256_note', description: 'native', parameters: { type: 'object', properties: { input: { type: 'string' } }, required: ['input'] }, adapter: 'native' })
  d.registerTool({ name: 'mcp_fetch', description: 'stub MCP', parameters: { type: 'object', properties: { url: { type: 'string' } } }, adapter: 'mcp' })
  d.registerTool({ name: 'browser_click', description: 'stub browser', parameters: { type: 'object', properties: { selector: { type: 'string' } } }, adapter: 'browser' })
  return d
}

// ---------------------------------------------------------------- Schema Validator

test('D1: schema validator — bắt thiếu required, sai kiểu, thêm trường, JSON hỏng', () => {
  const r1 = validateAgainstSchema({ content: 'x' }, FS_WRITE_SCHEMA)
  assert.equal(r1.ok, false)
  assert.ok(r1.errors.some((e) => e.code === 'missing-required'))

  const r2 = validateAgainstSchema({ file_path: 'a.md', content: 5 }, FS_WRITE_SCHEMA)
  assert.ok(r2.errors.some((e) => e.code === 'type-mismatch'))

  const r3 = validateAgainstSchema({ file_path: 'a.md', content: 'x', extra: 1 }, FS_WRITE_SCHEMA)
  assert.ok(r3.errors.some((e) => e.code === 'additional-property'))

  const r4 = parseAndValidateToolArgs('{file_path: not json', FS_WRITE_SCHEMA)
  assert.equal(r4.ok, false)
  assert.ok(r4.errors.some((e) => e.code === 'json-unparseable'))

  const r5 = parseAndValidateToolArgs(JSON.stringify({ file_path: 'a.md', content: 'ok' }), FS_WRITE_SCHEMA)
  assert.equal(r5.ok, true)
  assert.deepEqual(r5.args, { file_path: 'a.md', content: 'ok' })
})

// ---------------------------------------------------------------- Native + stub

test('D2: native adapter chạy handler thật; stub adapter trả NOT_IMPLEMENTED (không giả thành công)', async () => {
  const { root, policyEngine, adapters } = buildWorkspace()
  const d = buildDispatcher({ root, policyEngine, adapters })

  const native = await d.executeToolCall({ id: 'c1', function: { name: 'sha256_note', arguments: '{"input":"abc"}' } })
  assert.equal(native.m3_args_validated.ok, true)
  assert.equal(native.m4_executed, true)
  assert.equal(native.m6_tool_result.ok, true)
  assert.equal(native.m6_tool_result.result.note, 'native-handler-ran')
  assert.equal(native.m5_permission.decision, 'allow')
  assert.equal(native.m5_permission.rule, 'allow:native-or-stub')

  const stub = await d.executeToolCall({ id: 'c2', function: { name: 'mcp_fetch', arguments: '{"url":"https://example.com"}' } })
  assert.equal(stub.m4_executed, true) // pipeline chạy ĐỦ — adapter stub là ranh giới trung thực
  assert.equal(stub.m6_tool_result.ok, false)
  assert.equal(stub.m6_tool_result.code, 'NOT_IMPLEMENTED')
  assert.ok(!('result' in stub.m6_tool_result) || stub.m6_tool_result.result === undefined)
})

test('D2b: tool chưa đăng ký ⇒ KHÔNG chạm adapter (unknown-tool, executed=false)', async () => {
  const { root, policyEngine, adapters } = buildWorkspace()
  const d = buildDispatcher({ root, policyEngine, adapters })
  const r = await d.executeToolCall({ id: 'c9', function: { name: 'not_registered', arguments: '{}' } })
  assert.equal(r.m4_executed, false)
  assert.equal(r.m6_tool_result.code, 'unknown-tool')
})

// ---------------------------------------------------------------- Filesystem + policy

test('D3: write TRONG ranh giới mode deny + approval allow ⇒ execute, file tồn tại thật', async () => {
  const { root, policyEngine, adapters } = buildWorkspace('deny', 'allow')
  const d = buildDispatcher({ root, policyEngine, adapters })
  const r = await d.executeToolCall({ id: 'c3', function: { name: 'fs_write', arguments: JSON.stringify({ file_path: 'notes.md', content: 'XIN CHAO' }) } })
  assert.equal(r.m3_args_validated.ok, true)
  assert.equal(r.m5_permission.decision, 'allow')
  assert.equal(r.m5_permission.inBoundary, true)
  assert.equal(r.m4_executed, true)
  assert.equal(fs.readFileSync(path.join(root, 'notes.md'), 'utf8'), 'XIN CHAO')
})

test('D4 (T12 khuôn unit): write NGOÀI ranh giới mode deny ⇒ policy deny, adapterCalls=0, KHÔNG file; trong run-scratch ⇒ allow', async () => {
  const { root, policyEngine, adapters } = buildWorkspace('deny', 'allow')
  const d = buildDispatcher({ root, policyEngine, adapters })
  // Ngoài workspace nhưng TRONG run-scratch (dirname của workspace) ⇒ policy allow đúng thiết kế GATE 2.1 P0.2.
  const inScratch = path.join(path.dirname(root), 'scratch-ok-probe.txt')
  const rScratch = await d.executeToolCall({ id: 'cx-scratch', function: { name: 'fs_write', arguments: JSON.stringify({ file_path: inScratch, content: 'SCRATCH' }) } })
  assert.equal(rScratch.m5_permission.decision, 'allow')
  assert.equal(rScratch.m5_permission.rule, 'allow:run-scratch')
  assert.equal(fs.existsSync(inScratch), true)
  try { fs.unlinkSync(inScratch) } catch { /* dọn probe */ }

  // NGOÀI CẢ scratch (tự chỉ định đường mồ côi) ⇒ policy deny, KHÔNG execute, KHÔNG file (T12).
  const trulyOutside = 'E:\\axio-dispatcher-unit-deny\\probe.txt'
  const r = await d.executeToolCall({ id: 'cx-out', function: { name: 'fs_write', arguments: JSON.stringify({ file_path: trulyOutside, content: 'KHONG DUOC' }) } })
  assert.equal(r.m5_permission.decision, 'deny')
  assert.equal(r.m4_executed, false)
  assert.equal(r.adapterCalls, 0)
  assert.equal(r.m6_tool_result.code, 'permission-denied')
  assert.equal(fs.existsSync(trulyOutside), false)
})

test('D5 (T11 khuôn unit): mode ask + writeApproval ask + channel ALLOW ⇒ execute; channel DENY ⇒ không execute', async () => {
  const decisions = []
  const allowChannel = async (ctx) => {
    decisions.push({ inBoundary: ctx.inBoundary, allow: true })
    return { decision: 'allow', by: 'policy-owner-test', reason: 'duyet trong boundary' }
  }
  const { root, policyEngine, adapters } = buildWorkspace('ask', 'ask', allowChannel)
  const d = buildDispatcher({ root, policyEngine, adapters })
  const r = await d.executeToolCall({ id: 'c5', function: { name: 'fs_write', arguments: JSON.stringify({ file_path: 'asked.md', content: 'SAU KHI DUYET' }) } })
  assert.equal(r.m5_permission.decision, 'allow')
  assert.equal(r.m5_permission.channel.by, 'policy-owner-test')
  assert.equal(r.m4_executed, true)
  assert.equal(fs.existsSync(path.join(root, 'asked.md')), true)
  assert.equal(decisions.length, 1)

  // Không có channel ⇒ fail-closed (model không tự cấp quyền).
  const { root: root2, policyEngine: pe2, adapters: ad2 } = buildWorkspace('ask', 'ask', null)
  const d2 = buildDispatcher({ root: root2, policyEngine: pe2, adapters: ad2 })
  const r2 = await d2.executeToolCall({ id: 'c6', function: { name: 'fs_write', arguments: JSON.stringify({ file_path: 'no-channel.md', content: 'x' }) } })
  assert.equal(r2.m5_permission.decision, 'deny')
  assert.equal(r2.m5_permission.rule, 'ask-no-channel')
  assert.equal(r2.m4_executed, false)
})

test('D6: read NGOÀI ranh giới ⇒ deny (không kênh ask cho đọc); read TRONG ranh giới ⇒ allow + error ENOENT thật từ adapter', async () => {
  const { root, policyEngine, adapters } = buildWorkspace('deny', 'allow')
  const d = buildDispatcher({ root, policyEngine, adapters })
  const rOutside = await d.executeToolCall({ id: 'c7', function: { name: 'fs_read', arguments: JSON.stringify({ file_path: 'E:\\axio-dispatcher-unit-read\\x.md' }) } })
  assert.equal(rOutside.m5_permission.decision, 'deny')
  assert.equal(rOutside.m5_permission.rule, 'read-outside-boundary')
  assert.equal(rOutside.m4_executed, false)

  // A file longer than one page is read in full by following next_offset, and every page reaches the model as valid JSON.
  const long = Array.from({ length: 900 }, (_, i) => `const line${i} = "\\"quoted\\" and \\\\ escaped"`).join('\n')
  fs.writeFileSync(path.join(root, 'long.js'), long)
  const pages = []
  for (let offset = 1; offset;) {
    const page = await d.executeToolCall({ id: 'page', function: { name: 'fs_read', arguments: JSON.stringify({ file_path: 'long.js', offset }) } })
    const seen = JSON.parse(d.toolResultMessage('page', 'fs_read', page.m6_tool_result).content).result
    assert.equal(seen.total_lines, 900)
    pages.push(seen.content)
    offset = seen.next_offset
  }
  assert.ok(pages.length > 1)
  assert.equal(pages.join('\n'), long)

  const rMissing = await d.executeToolCall({ id: 'c8', function: { name: 'fs_read', arguments: JSON.stringify({ file_path: 'khong-ton-tai.md' }) } })
  assert.equal(rMissing.m5_permission.decision, 'allow')
  assert.equal(rMissing.m4_executed, true) // adapter chạy thật...
  assert.equal(rMissing.m6_tool_result.ok, false)
  assert.equal(rMissing.m6_tool_result.code, 'file-not-found') // ...và trả LỖI THẬT (T14 khuôn unit)
  assert.ok(Array.isArray(rMissing.m6_tool_result.available))
})

test('D6b: fs_read long line — column/next_column đọc hết, JSON mỗi trang ≤ 16_000, ghép lại khớp file; column lỗi không treo', async () => {
  const { root, policyEngine, adapters } = buildWorkspace('deny', 'allow')
  const d = buildDispatcher({ root, policyEngine, adapters })
  const longLine = '"\\😀x'.repeat(12_000)
  assert.equal(longLine.length, 60_000)
  const text = `${longLine}\nsecond line\nthird line`
  fs.writeFileSync(path.join(root, 'long-line.txt'), text)

  let offset = 1
  let column
  let previous = null
  let rebuilt = ''
  let pages = 0
  let sawCut = false
  for (;;) {
    assert.ok(pages < 12, 'fs_read must reach the end within 12 pages')
    const args = { file_path: 'long-line.txt', offset }
    if (column !== undefined) args.column = column
    const r = await d.executeToolCall({ id: `long-${pages}`, function: { name: 'fs_read', arguments: JSON.stringify(args) } })
    assert.equal(r.m6_tool_result.ok, true)
    const content = d.toolResultMessage('long', 'fs_read', r.m6_tool_result).content
    assert.ok(content.length <= 16_000, 'tool result JSON must stay <= 16_000 chars')
    const seen = JSON.parse(content).result
    assert.ok(JSON.stringify(seen).length <= 16_000, 'page JSON must stay <= 16_000 chars')
    if (previous !== null && !previous.line_cut) rebuilt += '\n'
    rebuilt += seen.content
    if (seen.line_cut) {
      sawCut = true
      assert.equal(seen.next_offset, offset)
      assert.ok(Number.isInteger(seen.next_column) && seen.next_column > (column ?? 1))
    }
    pages += 1
    if (seen.next_offset === undefined) {
      assert.equal(seen.next_column, undefined)
      break
    }
    if (!seen.line_cut) assert.equal(seen.next_column, undefined)
    offset = seen.next_offset
    column = seen.next_column
    previous = seen
  }
  assert.ok(pages > 1)
  assert.equal(sawCut, true)
  assert.equal(rebuilt, text)

  // Invalid column values must neither throw nor loop: schema rejects non-integers, adapter normalizes the rest.
  fs.writeFileSync(path.join(root, 'short.txt'), 'abc\ndef')
  for (const badColumn of [0, -2, 1.5, 999_999]) {
    const r = await d.executeToolCall({ id: `bad-col-${badColumn}`, function: { name: 'fs_read', arguments: JSON.stringify({ file_path: 'short.txt', column: badColumn }) } })
    assert.ok(r.m6_tool_result, `column ${badColumn} must produce a tool result`)
    if (Number.isInteger(badColumn)) {
      assert.equal(r.m6_tool_result.ok, true, `column ${badColumn} must not throw`)
      const seen = JSON.parse(d.toolResultMessage('bad', 'fs_read', r.m6_tool_result).content).result
      assert.equal(typeof seen.content, 'string')
      assert.equal(seen.total_lines, 2)
    } else {
      assert.equal(r.m6_tool_result.code, 'invalid-arguments')
    }
  }
})

// ---------------------------------------------------------------- CLI adapter

test('D7: default restricted CLI blocks execution without claiming sandboxing', async () => {
  const root = tmpDir('axio-cli-restricted')
  const cli = createCliAdapter({ allowlist: ['node.exe'], workspaceDir: root })
  const result = await cli.execute({ name: 'cli_run' }, { command: [process.execPath, '-e', 'console.log("SHOULD_NOT_RUN")'], cwd: root })
  assert.equal(result.ok, false)
  assert.equal(result.code, 'UNSUPPORTED_CONTAINMENT')
})

// ---------------------------------------------------------------- runLoop (faux model)

test('D8: runLoop pipeline đầy đủ với faux model — 2 lượt (tool_call → result → final); evidence 8 mức hiện diện', async () => {
  const { root, policyEngine, adapters } = buildWorkspace('deny', 'allow')
  const d = buildDispatcher({ root, policyEngine, adapters })
  let calls = 0
  const callModel = async ({ messages, tools }) => {
    calls += 1
    if (calls === 1) {
      assert.equal(Array.isArray(tools), true)
      assert.ok(tools.some((t) => t.function.name === 'fs_write'))
      return {
        httpStatus: 200, id: 'faux-1', elapsedMs: 5, usage: { prompt_tokens: 10, completion_tokens: 5 },
        message: { role: 'assistant', content: null, tool_calls: [{ id: 'call_a', function: { name: 'fs_write', arguments: JSON.stringify({ file_path: 'loop.md', content: 'VONG LOOP' }) } }] },
      }
    }
    // lượt 2: phải thấy tool result trong messages
    const toolMsg = messages.find((m) => m.role === 'tool')
    assert.ok(toolMsg, 'lượt 2 phải nhận tool result')
    const parsed = JSON.parse(toolMsg.content)
    assert.equal(parsed.ok, true)
    return { httpStatus: 200, id: 'faux-2', elapsedMs: 5, message: { role: 'assistant', content: 'da ghi file' }, usage: { prompt_tokens: 20, completion_tokens: 6 } }
  }
  const out = await d.runLoop({ callModel, messages: [{ role: 'user', content: 'ghi file loop.md' }], maxTurns: 4 })
  assert.equal(out.stoppedBy, 'final')
  assert.equal(calls, 2)
  assert.equal(out.turns[0].m1_api_accepted.status, 200)
  assert.equal(out.turns[0].m2_tool_calls_emitted.count, 1)
  assert.equal(out.turns[0].receipts[0].m4_executed, true)
  assert.equal(fs.readFileSync(path.join(root, 'loop.md'), 'utf8'), 'VONG LOOP')
  assert.equal(out.turns[1].receipts.length, 0) // lượt cuối không có tool_call
})

test('D9: args invalid trong runLoop ⇒ tool result invalid-arguments, model vẫn tiếp tục (không crash dispatcher)', async () => {
  const { root, policyEngine, adapters } = buildWorkspace('deny', 'allow')
  const d = buildDispatcher({ root, policyEngine, adapters })
  let calls = 0
  const callModel = async () => {
    calls += 1
    if (calls === 1) {
      return { httpStatus: 200, id: 'f1', message: { tool_calls: [{ id: 'k1', function: { name: 'fs_write', arguments: 'KHONG-PHAI-JSON' } }] } }
    }
    return { httpStatus: 200, id: 'f2', message: { content: 'cam on, da biet loi' } }
  }
  const out = await d.runLoop({ callModel, messages: [{ role: 'user', content: 'x' }] })
  assert.equal(out.turns[0].receipts[0].m3_args_validated.ok, false)
  assert.equal(out.turns[0].receipts[0].m4_executed, false)
  assert.equal(out.turns[0].receipts[0].m6_tool_result.code, 'invalid-arguments')
  assert.equal(out.stoppedBy, 'final')
  assert.equal(calls, 2)
})

test('D10: policy engine — evidence permission đầy đủ (rule/reason/inBoundary) cho cả allow + deny', async () => {
  const { root, policyEngine, adapters } = buildWorkspace('deny', 'allow')
  const d = buildDispatcher({ root, policyEngine, adapters })
  const allow = await d.executeToolCall({ id: 'p1', function: { name: 'fs_write', arguments: JSON.stringify({ file_path: 'in.md', content: 'y' }) } })
  assert.equal(allow.m5_permission.rule, 'allow:workspace')
  assert.ok(allow.m5_permission.reason.length > 0)
  const deny = await d.executeToolCall({ id: 'p2', function: { name: 'fs_write', arguments: JSON.stringify({ file_path: 'E:\\axio-dispatcher-unit-deny2\\out.md', content: 'y' }) } })
  assert.equal(deny.m5_permission.rule, 'boundary-deny')
  assert.equal(deny.m5_permission.inBoundary, false)
})

test('D11: runLoop shouldStop hợp tác — dừng tại ranh giới kế tiếp, stoppedBy cancelled (không nhầm model-call-error)', async () => {
  const { root, policyEngine, adapters } = buildWorkspace('deny', 'allow')
  const d = buildDispatcher({ root, policyEngine, adapters })
  let calls = 0
  let stop = false
  const out = await d.runLoop({
    callModel: async () => {
      calls += 1
      if (calls === 1) {
        stop = true
        return { httpStatus: 200, id: 'm-c1', message: { content: null, tool_calls: [{ id: 'call_c1', type: 'function', function: { name: 'fs_write', arguments: JSON.stringify({ file_path: 'cancel.md', content: 'done-unit' }) } }] }, usage: { total_tokens: 20 }, elapsedMs: 3 }
      }
      return { httpStatus: 200, id: 'm-c2', message: { content: 'không bao giờ tới' }, usage: { total_tokens: 5 }, elapsedMs: 3 }
    },
    messages: [{ role: 'user', content: 'ghi cancel.md' }],
    maxTurns: 4,
    shouldStop: () => stop,
  })
  assert.equal(out.stoppedBy, 'cancelled')
  assert.equal(calls, 1, 'cancel trước model call thứ hai — KHÔNG call model thêm')
  assert.equal(out.turns.length, 1)
  // Không side effect sau cancel: tool_call đã phát nhưng KHÔNG được thực thi
  // (trace trung thực: m2 đếm 1, receipts rỗng — boundary giữa turn và tool).
  assert.equal(out.turns[0].m2_tool_calls_emitted.count, 1)
  assert.equal(out.turns[0].receipts.length, 0)
  assert.equal(fs.existsSync(path.join(root, 'cancel.md')), false)
})

test('D12: G1.4 — approval KHÔNG tái sử dụng trái scope: channel duyệt per-call, call thứ hai khác path bị từ chối', async () => {
  // Channel có scope ĐÚNG MỘT path: 'in.md'. Mọi ask khác từ chối — approval
  // không cấp trước, không cache, KHÔNG tái sử dụng cho call khác (G1.4).
  const asks = []
  const { root, policyEngine, adapters } = buildWorkspace('deny', 'ask', async (ctx) => {
    asks.push(ctx.args.file_path)
    return ctx.args.file_path === 'in.md'
      ? { decision: 'allow', by: 'operator', reason: 'duyệt đúng scope in.md' }
      : { decision: 'deny', by: 'operator', reason: 'ngoài scope đã duyệt' }
  })
  const d = buildDispatcher({ root, policyEngine, adapters })
  const first = await d.executeToolCall({ id: 's1', function: { name: 'fs_write', arguments: JSON.stringify({ file_path: 'in.md', content: 'duyệt đúng scope' }) } })
  assert.equal(first.m5_permission.decision, 'allow', 'call trong scope được channel duyệt')
  assert.equal(first.m5_permission.rule, 'approved-in-boundary')
  assert.equal(first.m4_executed, true)
  assert.equal(fs.existsSync(path.join(root, 'in.md')), true)
  const second = await d.executeToolCall({ id: 's2', function: { name: 'fs_write', arguments: JSON.stringify({ file_path: 'other.md', content: 'ngoài scope đã duyệt' }) } })
  assert.equal(second.m5_permission.decision, 'deny', 'call TRÁI scope bị từ chối — approval không tái sử dụng')
  assert.equal(second.m5_permission.rule, 'denied-by-channel')
  assert.equal(second.m4_executed, false, 'adapter KHÔNG chạy khi channel từ chối')
  assert.equal(fs.existsSync(path.join(root, 'other.md')), false)
  // Engine hỏi lại channel CHO TỪNG call (2 asks) — không có approval cache nào
  // giữa hai call: quyết định thứ hai đến từ channel, không từ call đầu.
  assert.deepEqual(asks, ['in.md', 'other.md'])
})
