// Test run_plan: HarnessMM happy path (4 bước pass ⇒ skippedLlmCalls=3),
// LLM-on-exception + circuit breaker, replay idempotent, memoization.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import {mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'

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
import { runPlanPrimitive, validatePlan } from '../src/primitives.js'

function makeDeps(over = {}) {
  const calls = { grant: 0, spawn: 0 }
  const work = mkTempDir(join(tmpdir(), 'axio-plan-'))
  const deps = {
    cwd: work,
    maxTimeoutMs: 300_000,
    ctxFs: ContextFs.forRun(mkTempDir(join(tmpdir(), 'axio-run-')), 't1'),
    stats: { llmCalls: 0, skippedLlmCalls: 0, planHits: 0, planWakes: 0, tokensUsed: 0, costUsd: 0 },
    depth: 0, maxDepth: 1, maxPlanWakes: 3, turn: 1,
    meta: () => ({ turn: 1, maxTurns: 25, tokensUsed: 0, costUsd: 0, llmCalls: 0, skippedLlmCalls: 0, planHits: 0 }),
    grantCheck: () => { calls.grant += 1 },
    spawnImpl: (...a) => { calls.spawn += 1; return spawn(...a) },
    ...over,
  }
  return { deps, calls, work }
}

const W = (s) => `node -e "require('fs').writeFileSync('${s}','ok')"`

test('validatePlan: từ chối steps rỗng, id trùng, check.type ngoài union đóng', () => {
  assert.ok(validatePlan([]))
  assert.ok(validatePlan([{ id: 'a', cmd: 'x', check: { type: 'exit0' } }, { id: 'a', cmd: 'y', check: { type: 'exit0' } }]))
  assert.ok(validatePlan([{ id: 'a', cmd: 'x', check: { type: 'if_else' } }]))
  assert.ok(validatePlan([{ id: 'a', cmd: 'x', check: { type: 'stdout_regex' } }]))
  assert.equal(validatePlan([{ id: 'a', cmd: 'x', check: { type: 'exit0' } }]), null)
})

test('run_plan happy path: 4 bước pass ⇒ ok, completedSteps=4, skippedLlmCalls=3 (bước đầu do turn nộp plan)', async () => {
  const { deps } = makeDeps()
  const steps = ['s1', 's2', 's3', 's4'].map((id) => ({ id, cmd: W(`${id}.txt`), check: { type: 'exit0' } }))
  const r = await runPlanPrimitive({ planId: 'p1', steps }, deps)
  assert.equal(r.ok, true)
  assert.deepEqual(r.completedSteps, ['s1', 's2', 's3', 's4'])
  assert.equal(deps.stats.skippedLlmCalls, 3)
  assert.equal(deps.stats.planWakes, 0)
  const state = deps.ctxFs.readState()
  assert.deepEqual(state.completedStepIds, ['s1', 's2', 's3', 's4'])
})

test('run_plan stdout_regex check: khớp output thật mới pass', async () => {
  const { deps } = makeDeps()
  const steps = [
    { id: 's1', cmd: 'node -e "process.stdout.write(require(\'fs\').readFileSync(\'f.txt\',\'utf8\'))"', check: { type: 'stdout_regex', pattern: '^ab$' } },
  ]
  const bad = await runPlanPrimitive({ planId: 'p2', steps }, deps)
  assert.equal(bad.ok, false)
  assert.equal(bad.wake, true)
  assert.equal(bad.failedStepId, 's1')
  assert.equal(deps.stats.planWakes, 1)
  writeFileSync(join(deps.cwd, 'f.txt'), 'ab')
  const good = await runPlanPrimitive({ planId: 'p2', steps }, deps)
  assert.equal(good.ok, true)
})

test('run_plan LLM-on-exception: bước 2 fail ⇒ wake đúng 1 lần kèm errorSlice; sửa xong chạy nốt', async () => {
  const { deps } = makeDeps()
  const mk = (fail) => [
    { id: 's1', cmd: W('m1.txt'), check: { type: 'exit0' } },
    { id: 's2', cmd: fail ? 'node -e "process.exit(1)"' : W('m2.txt'), check: { type: 'exit0' } },
    { id: 's3', cmd: W('m3.txt'), check: { type: 'exit0' } },
    { id: 's4', cmd: W('m4.txt'), check: { type: 'exit0' } },
  ]
  const r1 = await runPlanPrimitive({ planId: 'p3', steps: mk(true) }, deps)
  assert.equal(r1.wake, true)
  assert.equal(r1.failedStepId, 's2')
  assert.deepEqual(r1.completedSteps, ['s1'])
  assert.equal(r1.planWakes, 1)
  assert.ok(typeof r1.errorSlice === 'string')
  const r2 = await runPlanPrimitive({ planId: 'p3', steps: mk(false) }, deps)
  assert.equal(r2.ok, true, 'sau khi model sửa, các bước còn lại phải pass')
  assert.deepEqual(r2.completedSteps, ['s1', 's2', 's3', 's4'])
})

test('run_plan circuit breaker: vượt maxPlanWakes ⇒ blocked fail-closed', async () => {
  const { deps } = makeDeps({ maxPlanWakes: 1 })
  const steps = [{ id: 's1', cmd: 'node -e "process.exit(1)"', check: { type: 'exit0' } }]
  const r1 = await runPlanPrimitive({ planId: 'p4', steps }, deps)
  assert.equal(r1.wake, true) // wakes=1 chưa vượt maxPlanWakes=1
  const r2 = await runPlanPrimitive({ planId: 'p4', steps }, deps)
  assert.equal(r2.blocked, true)
  assert.equal(r2.reason, 'max-plan-wakes-exceeded')
  assert.equal(r2.planWakes, 2)
})

test('replay idempotent: crash giữa chừng ⇒ các bước đã pass không chạy lại', async () => {
  const { deps, work } = makeDeps()
  writeFileSync(join(work, 'm.txt'), 'v1') // giả lập s1 đã chạy và pass trước crash
  deps.ctxFs.writeState({ planId: 'p5', completedStepIds: ['s1'], planWakes: 0 })
  const steps = [
    { id: 's1', cmd: W('CHANGED'), check: { type: 'exit0' } }, // nếu chạy lại sẽ ghi đè m.txt — ở đây s1 ghi file khác
    { id: 's2', cmd: 'node -e "require(\'fs\').writeFileSync(\'m2.txt\',\'v2\')"', check: { type: 'exit0' } },
  ]
  const r = await runPlanPrimitive({ planId: 'p5', steps }, deps)
  assert.equal(r.ok, true)
  assert.equal(readFileSync(join(work, 'm.txt'), 'utf8'), 'v1', 's1 đã pass trước crash thì không được chạy lại')
  assert.equal(readFileSync(join(work, 'm2.txt'), 'utf8'), 'v2')
  assert.deepEqual(r.completedSteps, ['s1', 's2'])
})

test('memoization: cùng memoKey chạy lần 2 ⇒ planHits>=1, không spawn lại', async () => {
  const { deps, calls } = makeDeps()
  const steps = [{ id: 's1', cmd: W('mm.txt'), check: { type: 'exit0' } }]
  const r1 = await runPlanPrimitive({ planId: 'p6', memoKey: 'bench-task', steps }, deps)
  assert.equal(r1.ok, true)
  const spawnAfterFirst = calls.spawn
  const r2 = await runPlanPrimitive({ planId: 'p6', memoKey: 'bench-task', steps }, deps)
  assert.equal(r2.memoized, true)
  assert.ok(deps.stats.planHits >= 1)
  assert.equal(calls.spawn, spawnAfterFirst, 'lần 2 không được chạy lại step nào')
})
