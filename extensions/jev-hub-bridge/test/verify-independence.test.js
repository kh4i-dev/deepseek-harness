// verify-independence.test.js — GATE 2 điều kiện 3 + mục 8: verification/review
// ĐỘC LẬP như capability first-class.
//   (1) "worker tự báo PASS" KHÔNG được chấp nhận: claim PASS + artifact thiếu/sai
//       ⇒ verdict KHÔNG approved (failed/rejected), verify do node chạy thật.
//   (2) Task A: verdict ĐỌC từ Hub + PHẢI mang verify evidence (verify.js passed,
//       reviewer verdict/blockers) trong event verify + verdict.
//   (3) route.decided mang khối verification (nguồn verify đã khai từ lúc route).
// node --test — 0 dependency ngoài node core.

import { inventoryWorkspace } from '../src/workspace-inventory.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { routeGoal } from '../src/contract.js'
import { BridgeStore } from '../src/store.js'
import { BridgeEngine } from '../src/engine.js'
import { resolveDshIsolation, isolationEvidence } from '../src/isolation.js'

const beforeSnapshots = new Map()
function tmpHome() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-verif-'))
  fs.mkdirSync(path.join(home, 'dsh-work'), { recursive: true })
  beforeSnapshots.set(home, inventoryWorkspace(path.join(home, 'dsh-work')))
  return home
}

/** Isolation OK cho engine test (GATE 2.1 P0: engine dựng như production). */
function okIsolation(home) {
  return isolationEvidence(resolveDshIsolation({ env: { AXIO_DSH_HOME: path.join(home, 'dsh-home'), AXIO_AGENTS_HOME: path.join(home, 'agents-home') }, scratchRoot: home, ensureDir: true }))
}

function dshMock() {
  return {
    calls: [], cliEntry: 'fake-cli',
    spawn({ prompt, cwd }) {
      this.calls.push({ prompt, cwd })
      return { pid: 400000 + this.calls.length, exitPromise: new Promise(() => {}), outPath: 'out', errPath: 'err' }
    },
    isAlive: () => false, kill: () => true,
  }
}

function dispatcherMock(override = {}) {
  return {
    available: true,
    calls: [],
    modelIdentity: { model: 'nvidia/nemotron-3.5-lightning-30b-a3b', provider: 'nvidia-nim' },
    async execute(task, { runId }) {
      this.calls.push({ taskId: task.taskId, runId })
      return {
        ok: true,
        stoppedBy: 'completed',
        usedTokens: 900,
        turns: 1,
        toolCalls: 0,
        model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
        receipts: [],
        error: null,
      }
    },
    ...override,
  }
}

function makeEngine(home, dispatcherOverride = {}) {
  const store = new BridgeStore(home)
  store.load()
  store.state.instanceId = 'bridge-verif-1'
  const dsh = dshMock()
  const dispatcher = dispatcherMock(dispatcherOverride)
  const engine = new BridgeEngine({
    store, dispatcherExecutor: dispatcher, dshExecutor: dsh,
    dirs: { workRoot: home, dshWork: path.join(home, 'dsh-work') },
    isAlive: () => false,
    isolation: okIsolation(home),
    scratchRoot: home,
  })
  return { store, engine, dsh, dispatcher }
}

function taskBWithClaim(store, { fileText = null, claim = 'PASS — tôi đã ghi file xong rồi' } = {}) {
  const task = {
    workspaceBefore: beforeSnapshots.get(store.homeDir),
    taskId: 'axio-goal-vi:note', goalId: 'axio-goal-vi', name: 'note', kind: 'single-file-write',
    executor: 'dsh-agent-loop', idempotencyKey: 'axio:axio-goal-vi:note', title: 'note',
    // maxReviewerRepairs: 0 — các test này đo VERIFY INDEPENDENCE (verify FAIL phải
    // terminal rejected), KHÔNG đo repair; repair-bounded có test riêng (review-repair.test.js).
    spec: { writes: [{ path: 'axio-task-b.md', content: 'noi dung dung' }], maxReviewerRepairs: 0 },
    status: 'running', statusReason: 'dispatch', attempts: 1, maxAttempts: 2,
    sideEffects: [{
      writeId: 'axio:axio-goal-vi:note:w1', path: 'axio-task-b.md', content: 'noi dung dung',
      expectedSha256: 'will-set-below', acknowledgedAt: null, reconciledFrom: null,
    }],
    budget: { tokenBudget: null, usedTokens: null, tokensUnknown: true },
    verify: { checks: [{ type: 'file-exists', path: 'axio-task-b.md' }, { type: 'contains', path: 'axio-task-b.md', text: 'noi dung dung' }], passed: null, ranAt: null, source: null },
    hub: null,
    dsh: { pid: 999999, spawnCount: 1, exitCode: 0, final: { finalText: claim, toolCalls: 1, reason: 'stop' } },
    lease: null, verdict: null,
  }
  return task
}

test('FAKE PASS — worker tự báo PASS nhưng artifact KHÔNG có trên đĩa ⇒ verdict KHÔNG approved (failed/rejected)', async () => {
  const home = tmpHome()
  const { store, engine } = makeEngine(home)
  const task = taskBWithClaim(store)
  store.upsertTask(task)
  store.upsertGoal({ goalId: 'axio-goal-vi', text: 'g', createdAt: new Date().toISOString(), verdict: null, tasks: [task.taskId] })

  await engine.verifyTask(task) // claim PASS của worker (dsh.final.finalText) KHÔNG được xét — node check + reviewer

  assert.equal(task.status, 'failed', `artifact thiếu ⇒ failed (nhận ${task.status})`)
  assert.equal(task.verdict, 'rejected', 'KHÔNG approved khi verify node FAIL')
  assert.equal(task.verify.passed, false)
  assert.equal(task.verify.source, 'bridge-node', 'verdict đến từ node chạy check, không từ claim worker')
  // GATE 2.1 (P1): reviewer ĐỘC LẬP cũng REJECT (verify evidence không hợp lệ) — hai lớp gate.
  assert.equal(task.review?.verdict, 'rejected', 'reviewer phải REJECT khi verify evidence không hợp lệ')
  assert.ok((task.review?.blockers ?? []).some((b) => b.code === 'verify-evidence-invalid'))
  assert.notEqual(task.status, 'done')
  const goal = store.getGoal('axio-goal-vi')
  assert.equal(goal.verdict, 'rejected', 'goal verdict không approved')
  const verdictEvents = store.eventsSince(0, 1000).filter((e) => e.type === 'axio.verdict.issued')
  assert.equal(verdictEvents.length, 1)
  const t = verdictEvents[0].payload.tasks.find((x) => x.taskId === task.taskId)
  assert.equal(t.verify.passed, false, 'verdict event mang verify evidence passed=false')
  assert.ok(!JSON.stringify(verdictEvents[0].payload).includes('"approved":true'), 'payload verdict không chứa approved=true nào')
})

test('FAKE PASS — artifact có nhưng SAI nội dung (contains fail) ⇒ rejected, không approved', async () => {
  const home = tmpHome()
  const { store, engine } = makeEngine(home)
  const task = taskBWithClaim(store)
  store.upsertTask(task)
  store.upsertGoal({ goalId: 'axio-goal-vi', text: 'g', createdAt: new Date().toISOString(), verdict: null, tasks: [task.taskId] })
  fs.mkdirSync(path.join(home, 'dsh-work'), { recursive: true })
  fs.writeFileSync(path.join(home, 'dsh-work', 'axio-task-b.md'), 'noi dung SAI — khac yeu cau', 'utf8')

  await engine.verifyTask(task)

  assert.equal(task.status, 'failed')
  assert.equal(task.verdict, 'rejected')
  const contains = task.verify.results.find((r) => r.type === 'contains')
  assert.equal(contains.ok, false, 'check contains đo đúng nội dung — claim PASS không cứu được')
})

test('CONTROL — artifact ĐÚNG (verify node PASS) ⇒ approved (verified) dù worker không nói gì', async () => {
  const home = tmpHome()
  const { store, engine } = makeEngine(home)
  const task = taskBWithClaim(store, { claim: '(không nói gì đặc biệt)' })
  store.upsertTask(task)
  store.upsertGoal({ goalId: 'axio-goal-vi', text: 'g', createdAt: new Date().toISOString(), verdict: null, tasks: [task.taskId] })
  fs.mkdirSync(path.join(home, 'dsh-work'), { recursive: true })
  fs.writeFileSync(path.join(home, 'dsh-work', 'axio-task-b.md'), 'noi dung dung', 'utf8')

  await engine.verifyTask(task)
  await new Promise((r) => setTimeout(r, 250)) // captureArtifactDiff async

  assert.equal(task.status, 'done')
  assert.equal(task.verdict, 'verified')
  assert.equal(task.verify.passed, true)
  // GATE 2.1 (P1): reviewer độc lập APPROVED trên diff thật — verdict không chỉ dựa verify node.
  assert.equal(task.review?.verdict, 'approved', `reviewer phải approved (nhận ${JSON.stringify(task.review?.blockers ?? [])})`)
  assert.equal(task.review?.reviewer, 'deterministic-diff-v1')
  // Diff evidence (GATE 2 điều kiện 2) đã capture vào task.artifact.
  assert.ok(task.artifact, 'task.artifact được capture sau verify')
  assert.equal(task.artifact.files.length, 1)
  assert.equal(task.artifact.files[0].path, 'axio-task-b.md')
  assert.ok(task.artifact.files[0].diff, 'file có diff evidence')
  assert.equal(task.artifact.files[0].diff.source, 'git diff --no-index')
  assert.ok((task.artifact.files[0].diff.text ?? '').includes('noi dung dung'), 'diff text chứa nội dung thật của file')
  const diffEvents = store.eventsSince(0, 1000).filter((e) => e.type === 'axio.task.artifact.diff')
  assert.equal(diffEvents.length, 1, 'event axio.task.artifact.diff ghi đúng 1 lần cho 1 file')
})

test('TASK A — dispatcher hoàn tất + artifact đúng trên đĩa ⇒ verified + verify evidence & usage trong journal', async () => {
  const home = tmpHome()
  const workDir = path.join(home, 'dsh-work')
  const { store, engine } = makeEngine(home, {
    async execute(task, { runId }) {
      fs.mkdirSync(workDir, { recursive: true })
      fs.writeFileSync(path.join(workDir, 'brief.md'), 'ke hoach ok', 'utf8')
      return { ok: true, stoppedBy: 'completed', usedTokens: 900, turns: 2, toolCalls: 1, model: 'test-nim', receipts: [], error: null, runId }
    },
  })
  const task = {
    workspaceBefore: beforeSnapshots.get(home),
    taskId: 'axio-goal-hv:brief', goalId: 'axio-goal-hv', name: 'brief', kind: 'analysis-dag',
    executor: 'axio-dispatcher', idempotencyKey: 'axio:axio-goal-hv:brief', title: 'brief',
    spec: { writes: [{ path: 'brief.md', content: 'ke hoach ok' }], maxReviewerRepairs: 0 },
    status: 'running', statusReason: 'dispatch', attempts: 1, maxAttempts: 2,
    sideEffects: [], budget: { tokenBudget: null, usedTokens: null, tokensUnknown: true },
    verify: { checks: [{ type: 'file-exists', path: 'brief.md' }, { type: 'contains', path: 'brief.md', text: 'ke hoach ok' }], passed: null, ranAt: null, source: null },
    dsh: null, lease: null, verdict: null,
  }
  store.upsertTask(task)
  store.upsertGoal({ goalId: 'axio-goal-hv', text: 'g', createdAt: new Date().toISOString(), verdict: null, tasks: [task.taskId] })

  await engine.dispatchDispatcher(task)

  assert.equal(task.status, 'done')
  assert.equal(task.verdict, 'verified')
  assert.equal(task.verify.source, 'bridge-node')
  assert.equal(task.budget.usedTokens, 900)
  assert.equal(task.budget.tokensUnknown, false)
  const verifyEvents = store.eventsSince(0, 1000).filter((e) => e.type === 'axio.task.verify' && e.taskId === task.taskId)
  assert.equal(verifyEvents.length, 1)
  assert.equal(verifyEvents[0].payload.passed, true)
  const runEvents = store.eventsSince(0, 1000).filter((e) => e.type === 'axio.dispatcher.run' && e.taskId === task.taskId)
  assert.equal(runEvents.length, 1)
})

test('TASK A — dispatcher báo completed NHƯNG artifact thiếu trên đĩa ⇒ FAIL/rejected (fail-closed)', async () => {
  const home = tmpHome()
  const { store, engine } = makeEngine(home)
  const task = {
    workspaceBefore: beforeSnapshots.get(home),
    taskId: 'axio-goal-hv2:brief', goalId: 'axio-goal-hv2', name: 'brief', kind: 'analysis-dag',
    executor: 'axio-dispatcher', idempotencyKey: 'axio:axio-goal-hv2:brief', title: 'brief',
    spec: { writes: [{ path: 'brief.md', content: 'ke hoach ok' }], maxReviewerRepairs: 0 },
    status: 'running', statusReason: 'dispatch', attempts: 1, maxAttempts: 2,
    sideEffects: [], budget: { tokenBudget: null, usedTokens: null, tokensUnknown: true },
    verify: { checks: [{ type: 'file-exists', path: 'brief.md' }], passed: null, ranAt: null, source: null },
    dsh: null, lease: null, verdict: null,
  }
  store.upsertTask(task)
  store.upsertGoal({ goalId: 'axio-goal-hv2', text: 'g', createdAt: new Date().toISOString(), verdict: null, tasks: [task.taskId] })

  await engine.dispatchDispatcher(task)

  // Dispatcher completed=true NHƯNG file không tồn tại ⇒ verify.passed=false (fail-closed).
  assert.equal(task.verify.passed, false)
  assert.equal(task.status, 'failed')
  assert.equal(task.verdict, 'rejected')
  assert.equal(task.review?.verdict, 'rejected')
})

test('route.decided mang khối verification first-class (nguồn verify + số check khai sẵn)', () => {
  const { routeDecisions } = routeGoal({
    goalId: 'axio-goal-rv', text: 'x',
    parts: [
      { name: 'brief', kind: 'analysis-dag', complexity: 'multi-step', needsIndependentVerify: true, spec: { verifyChecks: [{ type: 'file-exists', path: 'a.md' }] } },
      { name: 'note', kind: 'single-file-write', complexity: 'focused', spec: { verifyChecks: [{ type: 'file-exists', path: 'b.md' }, { type: 'contains', path: 'b.md', text: 'x' }] } },
    ],
  }, { dispatcherAvailable: true, dshAvailable: true, axioCoreAvailable: true })
  const [a, b] = routeDecisions
  assert.equal(a.chosen, 'axio-dispatcher')
  assert.deepEqual(a.verification, { needsIndependentVerify: true, verifySource: 'bridge-node', checksPlanned: 1 })
  // R2 chọn executor mặc định axio-core (Pha 3a) — verifySource vẫn bridge-node vì engine.verifyTask verify cả task axio-core.
  assert.equal(b.chosen, 'axio-core')
  assert.deepEqual(b.verification, { needsIndependentVerify: false, verifySource: 'bridge-node', checksPlanned: 2 })
  // axio-core không khả dụng ⇒ KHÔNG fallback mù sang dsh-agent-loop: executor null, task blocked.
  const noCore = routeGoal({
    goalId: 'axio-goal-rv-nocore', text: 'x',
    parts: [{ name: 'note', kind: 'single-file-write', complexity: 'focused', spec: { verifyChecks: [{ type: 'file-exists', path: 'b.md' }] } }],
  }, { dispatcherAvailable: true, dshAvailable: true })
  assert.equal(noCore.routeDecisions[0].chosen, null)
})
