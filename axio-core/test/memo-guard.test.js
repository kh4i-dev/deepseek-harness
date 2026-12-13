// Test 2 lỗ hổng dogfood đã vá (HarnessMM v2):
// A. SavedPlan auto-memoize tất định — auto-save khi run_plan PASS kèm memoKey; plans ở kho CHUNG
//    rootDir/.axio/plans/ (tách khỏi crash-replay state.json theo runId); auto-hit khi runId MỚI
//    cùng memoKey (pre-hit 0 LLM; LLM-on-exception khi step fail; tôn trọng maxPlanWakes).
// B. Chặn thoát text suông ở orchestrated — verifiedActions==0 mà model trả text thuần ⇒ nhắc đúng
//    1 lần rồi blocked 'no-verified-execution'; direct mode không bị chặn.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import {existsSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'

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
import { runLoop } from '../src/loop.js'

const W = (s) => `node -e "require('fs').writeFileSync('${s}','ok')"`
const STEPS3 = ['a', 'b', 'c'].map((id) => ({ id, cmd: W(`${id}.txt`), check: { type: 'exit0' } }))

function stubProvider(script) {
  const calls = []
  return {
    calls,
    async complete(req) {
      calls.push(req)
      const s = script[Math.min(calls.length - 1, script.length - 1)]
      return { text: s.text ?? '', assistantMessage: { role: 'assistant', content: s.text ?? null, tool_calls: s.toolCalls ?? [] }, toolCalls: s.toolCalls ?? [], usage: { total_tokens: 10, costUsd: 0.00001 } }
    },
  }
}

const tc = (id, name, args) => ({ id, function: { name, arguments: JSON.stringify(args) } })

test('A: auto-save khi run_plan PASS kèm memoKey ⇒ SavedPlan ở kho chung .axio/plans/ (kèm steps)', async () => {
  const root = mkTempDir(join(tmpdir(), 'axio-mg1-'))
  const provider = stubProvider([
    { toolCalls: [tc('c1', 'run_plan', { planId: 'p1', memoKey: 'k1', steps: STEPS3 })] },
    { text: 'xong' },
  ])
  const res = await runLoop({ provider, prompt: 'p', cwd: root, ctxFs: ContextFs.forRun(root, 'r1'), runRoot: root, runId: 'r1' })
  assert.equal(res.status, 'done')
  const savedPath = join(root, '.axio', 'plans', 'k1.json')
  assert.ok(existsSync(savedPath), `thiếu SavedPlan kho chung: ${savedPath}`)
  const saved = JSON.parse(readFileSync(savedPath, 'utf8'))
  assert.equal(saved.status, 'passed')
  assert.equal(saved.planId, 'p1')
  assert.deepEqual(saved.steps.map((s) => s.id), ['a', 'b', 'c'], 'SavedPlan phải lưu steps đã kiểm chứng')
  assert.ok(!existsSync(join(root, '.axio', 'runs', 'r1', 'plans')), 'plans KHÔNG còn nhốt theo runDir')
})

test('A: auto-hit runId MỚI cùng memoKey ⇒ pre-hit 0 LLM, planHits>=1, skippedLlmCalls>=2', async () => {
  const root = mkTempDir(join(tmpdir(), 'axio-mg2-'))
  const p1 = stubProvider([
    { toolCalls: [tc('c1', 'run_plan', { planId: 'p1', memoKey: 'k1', steps: STEPS3 })] },
    { text: 'xong lượt 1' },
  ])
  await runLoop({ provider: p1, prompt: 'p', cwd: root, ctxFs: ContextFs.forRun(root, 'r1'), runRoot: root, runId: 'r1' })
  assert.equal(p1.calls.length, 2)
  // Run 2: runId HOÀN TOÀN KHÁC, cùng memoKey qua cfg ⇒ pre-hit từ đĩa, provider không bị đánh thức
  const p2 = stubProvider([{ text: 'KHÔNG ĐƯỢC GỌI' }])
  const res2 = await runLoop({ provider: p2, prompt: 'p', cwd: root, ctxFs: ContextFs.forRun(root, 'r2'), runRoot: root, runId: 'r2', memoKey: 'k1' })
  assert.equal(res2.status, 'done')
  assert.equal(p2.calls.length, 0, 'pre-hit phải xảy ra TRƯỚC vòng LLM (llmCalls=0)')
  assert.equal(res2.stats.llmCalls, 0)
  assert.ok(res2.stats.planHits >= 1, `planHits=${res2.stats.planHits}`)
  assert.ok(res2.stats.skippedLlmCalls >= 2, `skipped=${res2.stats.skippedLlmCalls} (3 bước all-pass)`)
  assert.ok(res2.output.includes('memo-hit'))
  // steps re-verify THẬT trên cwd: 3 file side-effect tồn tại
  for (const id of ['a', 'b', 'c']) assert.ok(existsSync(join(root, `${id}.txt`)), `thiếu side-effect ${id}.txt`)
})

test('A: memo hit gặp step FAIL ⇒ dừng đúng node lỗi, LLM-on-exception, vượt maxPlanWakes ⇒ blocked', async () => {
  const root = mkTempDir(join(tmpdir(), 'axio-mg3-'))
  const steps = [
    { id: 's1', cmd: W('m1.txt'), check: { type: 'exit0' } },
    { id: 's2', cmd: `node -e "process.stdout.write(require('fs').readFileSync('v.txt','utf8'))"`, check: { type: 'stdout_regex', pattern: '^GOOD$' } },
  ]
  writeFileSync(join(root, 'v.txt'), 'GOOD')
  await runLoop({ provider: stubProvider([
    { toolCalls: [tc('c1', 'run_plan', { planId: 'p3', memoKey: 'k3', steps })] },
    { text: 'xong lượt 1' },
  ]), prompt: 'p', cwd: root, ctxFs: ContextFs.forRun(root, 'r1'), runRoot: root, runId: 'r1' })
  // Run 2: phá step s2 (v.txt không còn khớp regex) ⇒ pre-hit dừng đúng s2, wake cho LLM
  writeFileSync(join(root, 'v.txt'), 'BROKEN')
  const p2 = stubProvider([
    { toolCalls: [tc('c2', 'run_plan', { planId: 'p3', memoKey: 'k3' })] }, // LLM vá nhưng không sửa gì
  ])
  const res2 = await runLoop({ provider: p2, prompt: 'p', cwd: root, ctxFs: ContextFs.forRun(root, 'r2'), runRoot: root, runId: 'r2', memoKey: 'k3', maxPlanWakes: 1 })
  assert.equal(res2.status, 'blocked')
  assert.equal(res2.reason, 'max-plan-wakes-exceeded')
  assert.ok(res2.stats.planWakes >= 2, `planWakes=${res2.stats.planWakes}`)
  assert.ok(res2.stats.planHits >= 1, 'các lần gọi run_plan memoKey vẫn là memo-hit')
  // s1 (đã pass theo state per-runId) KHÔNG chạy lại side-effect thừa; s2 dừng đúng node lỗi.
  // (state.json cuối bị loop ghi đè bằng {status:'blocked'} — đọc completedSteps từ tool result.)
  const toolMsgs = res2.messages.filter((m) => m.role === 'tool').map((m) => JSON.parse(m.content))
  assert.deepEqual(toolMsgs.at(-1).completedSteps, ['s1'])
  assert.equal(toolMsgs.at(-1).failedStepId, 's2')
})

test('B: orchestrated trả text suông liên tục ⇒ nhắc đúng 1 lần rồi blocked no-verified-execution', async () => {
  const root = mkTempDir(join(tmpdir(), 'axio-mg4-'))
  const provider = stubProvider([
    { text: 'Tôi nghĩ nhiệm vụ này dễ, chắc chắn xong.' },
    { text: 'Đúng vậy, mọi thứ đều ổn cả.' },
  ])
  const res = await runLoop({ provider, prompt: 'p', cwd: root, ctxFs: ContextFs.forRun(root, 'r1'), runRoot: root, runId: 'r1', requireExecution: true, maxTurns: 8 })
  assert.equal(res.status, 'blocked')
  assert.equal(res.reason, 'no-verified-execution')
  assert.equal(provider.calls.length, 2, 'đúng 1 lượt nhắc (llmCalls=2), không được done')
  const nudged = provider.calls[1].messages.at(-1)
  assert.ok(nudged.role === 'user' && nudged.content.includes('thực thi'), 'phải có 1 lượt nhắc ngắn yêu cầu thực thi')
})

test('B: hồi phục sau 1 lần nhắc — lượt 2 gọi run_plan PASS ⇒ done hợp lệ', async () => {
  const root = mkTempDir(join(tmpdir(), 'axio-mg5-'))
  const provider = stubProvider([
    { text: 'Chắc xong rồi.' },
    { toolCalls: [tc('c1', 'run_plan', { planId: 'p5', steps: [{ id: 's1', cmd: W('done.txt'), check: { type: 'exit0' } }] })] },
    { text: 'Đã thực thi và xác minh xong.' },
  ])
  const res = await runLoop({ provider, prompt: 'p', cwd: root, ctxFs: ContextFs.forRun(root, 'r1'), runRoot: root, runId: 'r1', requireExecution: true, maxTurns: 8 })
  assert.equal(res.status, 'done')
  assert.equal(res.output, 'Đã thực thi và xác minh xong.')
  assert.equal(provider.calls.length, 3)
})

test('B: direct mode KHÔNG bị chặn — text thuần ở turn 1 vẫn done', async () => {
  const root = mkTempDir(join(tmpdir(), 'axio-mg6-'))
  const provider = stubProvider([{ text: 'trả lời lý thuyết thuần túy' }])
  const res = await runLoop({ provider, prompt: 'p', cwd: root, ctxFs: ContextFs.forRun(root, 'r1'), runRoot: root, runId: 'r1' })
  assert.equal(res.status, 'done')
  assert.equal(res.output, 'trả lời lý thuyết thuần túy')
  assert.equal(provider.calls.length, 1)
})

test('A: memoKey untrusted được sanitize — không path traversal ra ngoài plansRoot', async () => {
  const root = mkTempDir(join(tmpdir(), 'axio-mg7-'))
  const provider = stubProvider([
    { toolCalls: [tc('c1', 'run_plan', { planId: 'p7', memoKey: '../../evil', steps: [{ id: 's1', cmd: W('z.txt'), check: { type: 'exit0' } }] })] },
    { text: 'xong' },
  ])
  const res = await runLoop({ provider, prompt: 'p', cwd: root, ctxFs: ContextFs.forRun(root, 'r1'), runRoot: root, runId: 'r1' })
  assert.equal(res.status, 'done')
  const plansRoot = join(root, '.axio', 'plans')
  assert.ok(existsSync(join(plansRoot, '.._.._evil.json')), 'memoKey phải được escape vào plansRoot')
  assert.ok(!existsSync(join(root, '.axio', 'evil.json')), 'không được ghi file ngoài plansRoot')
})

test('A: caller-owned memo (deps.memoKey) — model gọi run_plan KHÔNG kèm memoKey vẫn auto-save + pre-hit', async () => {
  const root = mkTempDir(join(tmpdir(), 'axio-mg8-'))
  // Run 1: model gọi run_plan KHÔNG gửi memoKey — caller (depsFor qua cfg memoKey) phải tự lưu SavedPlan
  const p1 = stubProvider([
    { toolCalls: [tc('c1', 'run_plan', { planId: 'p8', steps: STEPS3 })] },
    { text: 'xong lượt 1' },
  ])
  await runLoop({ provider: p1, prompt: 'p', cwd: root, ctxFs: ContextFs.forRun(root, 'r1'), runRoot: root, runId: 'r1', memoKey: 'caller-k8' })
  assert.ok(existsSync(join(root, '.axio', 'plans', 'caller-k8.json')), 'caller memoKey phải được dùng để auto-save dù model bỏ qua')
  // Run 2: pre-hit 0 LLM từ SavedPlan caller-owned
  const p2 = stubProvider([{ text: 'KHÔNG ĐƯỢC GỌI' }])
  const res2 = await runLoop({ provider: p2, prompt: 'p', cwd: root, ctxFs: ContextFs.forRun(root, 'r2'), runRoot: root, runId: 'r2', memoKey: 'caller-k8' })
  assert.equal(res2.status, 'done')
  assert.equal(p2.calls.length, 0)
  assert.ok(res2.stats.planHits >= 1)
  assert.equal(res2.stats.llmCalls, 0)
})
