// Test subloop: khóa cứng maxDepth=1 (con gọi subloop bị reject fail-closed),
// cha chỉ nhận summary gọn ≤1500 ký tự + refs + _meta.
import assert from 'node:assert/strict'
import {mkdtempSync, rmSync } from 'node:fs'

// v1.0.1 temp teardown hygiene: mọi mkdtemp tự đăng ký và được dọn sau suite
// (rmSync maxRetries:3 retryDelay:50 — chống EBUSY/EPERM khi Windows còn giữ handle).
import { mkdtempSync as mkTempRaw } from 'node:fs'
const TEMP_DIRS = []
const mkTempDir = (...args) => { const dir = mkTempRaw(...args); TEMP_DIRS.push(dir); return dir }
after(() => { for (const dir of TEMP_DIRS) { try { rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 }) } catch { /* handle còn mở trên Windows — temp-hygiene gate sẽ đo */ } } })
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { ContextFs } from '../src/context-fs.js'
import { MAX_SUMMARY_CHARS, subloopPrimitive } from '../src/primitives.js'
import { runLoop } from '../src/loop.js'

const baseDeps = (over = {}) => ({
  cwd: tmpdir(),
  maxTimeoutMs: 300_000,
  ctxFs: ContextFs.forRun(mkTempDir(join(tmpdir(), 'axio-run-')), 't1'),
  stats: { llmCalls: 0, skippedLlmCalls: 0, planHits: 0, planWakes: 0, tokensUsed: 0, costUsd: 0 },
  depth: 0, maxDepth: 1, maxPlanWakes: 3, turn: 1,
  meta: () => ({ turn: 1, maxTurns: 25, tokensUsed: 0, costUsd: 0, llmCalls: 0, skippedLlmCalls: 0, planHits: 0 }),
  ...over,
})

test('subloop: depth >= maxDepth ⇒ reject fail-closed, không chạy inner loop', async () => {
  let innerCalled = false
  const r = await subloopPrimitive({ goal: 'tìm lease' }, baseDeps({
    depth: 1, maxDepth: 1,
    runInnerLoop: async () => { innerCalled = true; return { status: 'done', output: 'x' } },
  }))
  assert.equal(r.ok, false)
  assert.equal(r.errorCode, 'max-depth')
  assert.equal(innerCalled, false)
})

test('subloop qua runLoop: cha nhận đúng summary ≤1500 + refs + artifactPath + _meta đủ trường', async () => {
  const root = mkTempDir(join(tmpdir(), 'axio-loop-'))
  const script = [
    { toolCalls: [{ id: 'c1', function: { name: 'subloop', arguments: JSON.stringify({ goal: 'tìm mọi nơi đọc task.lease' }) } }] }, // turn 1 cha
    { text: 'kết quả: engine.js:752 heartbeatTaskLease; plane.js:341 handleHeartbeat' }, // turn 1 con (depth=1)
    { text: 'xong toàn bộ' }, // turn 2 cha
  ]
  let i = 0
  const provider = {
    async complete() {
      const step = script[Math.min(i, script.length - 1)]
      i += 1
      return { text: step.text ?? '', assistantMessage: { role: 'assistant', content: step.text ?? null, tool_calls: step.toolCalls ?? [] }, toolCalls: step.toolCalls ?? [], usage: { prompt_tokens: 100, completion_tokens: 10, total_tokens: 110, costUsd: 0.001 } }
    },
  }
  const res = await runLoop({ provider, prompt: 'nhiệm vụ tổng', cwd: root, ctxFs: ContextFs.forRun(root, 'r1'), runRoot: root, runId: 'r1' })
  assert.equal(res.status, 'done')
  assert.equal(res.output, 'xong toàn bộ')
  const subMsg = res.messages.find((m) => m.role === 'tool' && m.name === 'subloop')
  assert.ok(subMsg, 'phải có tool result của subloop')
  const payload = JSON.parse(subMsg.content)
  assert.ok(payload.summary.length <= MAX_SUMMARY_CHARS, `summary=${payload.summary.length} vượt ${MAX_SUMMARY_CHARS}`)
  assert.ok(payload.summary.includes('engine.js:752'))
  assert.ok(Array.isArray(payload.refs))
  assert.ok(payload.artifactPath)
  for (const k of ['elapsedMs', 'timeoutMs', 'turn', 'maxTurns', 'tokensUsed', 'costUsd', 'llmCalls', 'skippedLlmCalls']) {
    assert.ok(k in payload._meta, `_meta thiếu ${k}`)
  }
  assert.ok(res.refs.includes(payload.artifactPath))
})

test('subloop ở depth=1 bị chặn ở tầng loop: tool-not-available fail-closed', async () => {
  const root = mkTempDir(join(tmpdir(), 'axio-loop-'))
  const provider = {
    async complete() {
      return { text: '', assistantMessage: { role: 'assistant', content: null, tool_calls: [{ id: 'c1', function: { name: 'subloop', arguments: '{"goal":"x"}' } }] }, toolCalls: [{ id: 'c1', function: { name: 'subloop', arguments: '{"goal":"x"}' } }], usage: { total_tokens: 10, costUsd: 0 } }
    },
  }
  const res = await runLoop({ provider, prompt: 'p', cwd: root, ctxFs: ContextFs.forRun(root, 'r2'), runRoot: root, runId: 'r2', depth: 1, maxTurns: 2 })
  const subMsg = res.messages.find((m) => m.role === 'tool' && m.name === 'subloop')
  const payload = JSON.parse(subMsg.content)
  assert.equal(payload.ok, false)
  assert.equal(payload.errorCode, 'tool-not-available')
})
