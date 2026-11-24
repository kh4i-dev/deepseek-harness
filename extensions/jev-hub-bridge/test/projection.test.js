// projection.test.js — GATE 2.1 P2 (JEV-R-005): chuẩn hoá A1/A2 ORCHESTRATION
// PROJECTION — goal, dependencies, executor identity, attempts, review, recovery,
// usage theo MỘT shape; DỰNG LẠI ĐƯỢC từ events.jsonl (nguồn canonical, không đọc
// state.json) + dựng 2 lần cho CÙNG kết quả (deterministic).
// node --test — 0 dependency ngoài node core.

import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { BridgeStore } from '../src/store.js'
import { BridgeEngine } from '../src/engine.js'
import { buildOrchestrationProjection, buildProjectionFromEventsFile, PROJECTION_VERSION } from '../src/projection.js'
import { resolveDshIsolation, isolationEvidence } from '../src/isolation.js'

function tmpHome() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'axio-proj-'))
}

function dshControlled() {
  const exits = []
  const dsh = {
    calls: [], cliEntry: 'fake-cli',
    spawn({ prompt, cwd, fauxWrite }) {
      this.calls.push({ prompt, cwd, fauxWrite })
      let resolveExit
      exits.push((e) => resolveExit(e))
      return { pid: 700000 + this.calls.length, exitPromise: new Promise((r) => { resolveExit = r }), outPath: 'o', errPath: 'e' }
    },
    isAlive: () => false, kill: () => true,
  }
  return { dsh, exits }
}

function hubMock() {
  return {
    async health() { return { project_root: 'C:\\tmp\\hub-work' } },
    async ensurePlanner() { return true },
    async admit() { return { status: 202, taskId: 'hubtask-p2', runId: 'run-p2', state: 'queued' } },
    async admissionState() { return { state: 'finished', ok: true } },
    async status() { return { approved: true, usage: { total: 1600 }, verification: { passed: true }, review: { by: 'hub-reviewer', approved: true, findings: [] } } },
    async changes() { return [] },
  }
}

async function waitUntil(fn, { timeoutMs = 4000, step = 20 } = {}) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (fn()) return true
    await new Promise((r) => setTimeout(r, step))
  }
  return fn()
}

async function runScenario(home) {
  const { dsh, exits } = dshControlled()
  const store = new BridgeStore(home)
  store.load()
  store.state.instanceId = 'bridge-proj-1'
  const engine = new BridgeEngine({
    store, hubExecutor: hubMock(), dshExecutor: dsh,
    dirs: { workRoot: home, dshWork: path.join(home, 'dsh-work'), hubWork: path.join(home, 'hub-work') },
    isAlive: () => false,
    isolation: isolationEvidence(resolveDshIsolation({
      env: { AXIO_DSH_HOME: path.join(home, 'dsh-home'), AXIO_AGENTS_HOME: path.join(home, 'agents-home') },
      scratchRoot: home, ensureDir: true,
    })),
    scratchRoot: home,
  })
  const goal = engine.acceptGoal({
    text: 'projection chuan hoa A1/A2',
    parts: [
      // Task A: multi-step + verify độc lập → Hub (executor identity = hubTaskId/runId).
      { name: 'brief', kind: 'analysis-dag', complexity: 'multi-step', needsIndependentVerify: true, spec: { description: 'dag 2 cap PHU THUOC' } },
      // Task B: single-file → DSH (executor identity = pid/spawnCount) + phụ thuộc A.
      // check 'contains' ⇒ lượt 1 ghi 'sai' bị REJECT → repair (đủ review cho shape).
      {
        name: 'note', kind: 'single-file-write', complexity: 'focused', dependsOn: ['brief'],
        spec: {
          writes: [{ path: 'axio-note.md', content: 'noi dung projection' }],
          verifyChecks: [{ type: 'contains', path: 'axio-note.md', text: 'noi dung projection' }],
        },
      },
    ],
  })
  const taskA = store.getTask(goal.tasks.find((t) => t.name === 'brief').taskId)
  await waitUntil(() => taskA.hub?.hubTaskId != null)
  await engine.pollHubTask(taskA)
  const taskB = store.getTask(goal.tasks.find((t) => t.name === 'note').taskId)
  // Lượt 1 sai → REJECT → repair; lượt 2 đúng → PASS (đủ review + recovery cho shape).
  await waitUntil(() => exits.length >= 1)
  fs.mkdirSync(path.join(home, 'dsh-work'), { recursive: true })
  fs.writeFileSync(path.join(home, 'dsh-work', 'axio-note.md'), 'sai', 'utf8')
  exits[0]({ code: 0, killed: false, stdoutTail: '', stderrTail: '' })
  await waitUntil(() => taskB.status === 'running' && taskB.attempts === 2)
  fs.writeFileSync(path.join(home, 'dsh-work', 'axio-note.md'), 'noi dung projection', 'utf8')
  exits[1]({ code: 0, killed: false, stdoutTail: '', stderrTail: '' })
  await waitUntil(() => taskB.status === 'done')
  await new Promise((r) => setTimeout(r, 30))
  await waitUntil(() => store.getGoal(goal.goal.goalId)?.verdict === 'verified')
  return { store, engine, goal, taskB, taskA }
}

test('P2.1 — shape chuẩn hoá: goal + dependencies + executor identity + attempts + review + recovery + usage', async () => {
  const home = tmpHome()
  const { goal, taskB } = await runScenario(home)
  const projection = buildProjectionFromEventsFile(path.join(home, 'events.jsonl'), { generatedAt: '2026-11-15T00:00:00.000Z' })

  assert.equal(projection.version, PROJECTION_VERSION)
  assert.equal(projection.source, 'events.jsonl')
  assert.equal(projection.goals.length, 1)
  assert.equal(projection.tasks.length, 2)

  const g = projection.goals[0]
  assert.deepEqual(
    ['goalId', 'text', 'createdAt', 'verdict', 'verdictAt', 'taskCount', 'tasks', 'verdictIssueCount'].sort(),
    Object.keys(g).sort(),
    'goal shape cố định v1',
  )
  assert.equal(g.verdict, 'verified')
  assert.equal(g.taskCount, 2)
  assert.equal(g.verdictIssueCount >= 1, true, 'số lần verdict issued được đếm từ events')

  const b = projection.tasks.find((t) => t.name === 'note')
  const a = projection.tasks.find((t) => t.name === 'brief')
  assert.deepEqual(
    // GATE 3.5 mục 9: + hubSubtasks (census — quan hệ bridge-task ↔ Hub-subtask)
    // G1.4 A2: + worker (native worker lifecycle folded từ worker.* events)
    // G2 D1.3: + io (structured-stdio fault counters — metadata only)
    ['taskId', 'goalId', 'name', 'kind', 'status', 'statusReason', 'verdict', 'dependencies', 'executor', 'attempts', 'review', 'recovery', 'usage', 'verify', 'gates', 'hubSubtasks', 'dispatcher', 'worker', 'io'].sort(),
    Object.keys(b).sort(),
    'task shape cố định v1 (+hubSubtasks GATE 3.5, +worker G1.4 A2, +io G2 D1.3)',
  )
  // Task DSH không có Hub subtask; Task Hub có — event cũ không mang ⇒ count null (UNKNOWN)
  assert.equal(b.hubSubtasks, null)
  assert.equal(a.hubSubtasks.count, null, 'không có event hub.subtasks ⇒ UNKNOWN, không suy diễn')

  // dependencies: Task B khai dependsOn [brief] — đi qua planned event, rebuild đủ.
  assert.deepEqual(b.dependencies, ['brief'])
  assert.deepEqual(a.dependencies, [])

  // executor identity: A=Hub (hubTaskId + runId), B=DSH (pid + spawnCount=2 sau repair).
  assert.equal(a.executor.id, 'hub-orchestrator')
  assert.equal(a.executor.identity.kind, 'hub')
  assert.equal(a.executor.identity.hubTaskId, 'hubtask-p2')
  assert.equal(a.executor.identity.runId, 'run-p2')
  assert.equal(b.executor.id, 'dsh-agent-loop')
  assert.equal(b.executor.identity.kind, 'dsh')
  assert.equal(typeof b.executor.identity.pid, 'number')

  // attempts: đếm từ event dispatched (2 spawn) — khớp attempts count.
  assert.equal(b.attempts.count, 2)
  assert.equal(b.attempts.dispatchCount, 2)
  assert.equal(b.attempts.spawnCount, 2)
  assert.equal(b.attempts.max, 2)

  // review: REJECT rồi APPROVED + repairs=1/1.
  assert.equal(b.review.verdict, 'approved')
  assert.equal(b.review.repairCount, 1)
  assert.equal(b.review.repairsUsed, 1)
  assert.equal(b.review.maxRepairs, 1)
  assert.equal(b.review.history.length, 2)
  assert.equal(b.review.history[0].verdict, 'rejected')
  assert.equal(b.review.history[1].verdict, 'approved')

  // recovery: 1 lần recovering (repair) — được đếm từ events.
  assert.equal(b.recovery.recoveringCount, 1)
  assert.equal(b.recovery.recovered, true)
  assert.equal(a.recovery.recovered, false)

  // usage: Task A đọc từ Hub (usedTokens=1600, known); Task B unknown (không bịa).
  assert.equal(a.usage.usedTokens, 1600)
  assert.equal(a.usage.tokensUnknown, false)
  assert.equal(b.usage.tokensUnknown, true)
  assert.equal(b.usage.usedTokens, null)

  // verify nguồn: A=hub, B=bridge-node.
  assert.equal(a.verify.source, 'hub')
  assert.equal(b.verify.source, 'bridge-node')
  assert.equal(b.verify.passed, true)

  // gates: không có isolation/permission block trong cảnh này.
  assert.equal(b.gates.isolation.blocked, false)
  assert.equal(a.gates.isolation.blocked, false)
})

test('P2.2 — dựng lại 2 lần từ CÙNG events.jsonl ⇒ CÙNG kết quả (deterministic, không đọc state.json)', async () => {
  const home = tmpHome()
  await runScenario(home)
  const p1 = buildProjectionFromEventsFile(path.join(home, 'events.jsonl'), { generatedAt: 'X' })
  const p2 = buildProjectionFromEventsFile(path.join(home, 'events.jsonl'), { generatedAt: 'X' })
  assert.deepEqual(p1, p2, 'projection thuần hàm theo events')
})

test('P2.3 — event có isolation/permission blocked ⇒ projection gates phản ánh đúng (không mất bằng chứng)', () => {
  const events = [
    { seq: 1, at: 't1', type: 'axio.goal.accepted', goalId: 'g10', taskId: null, payload: { text: 'iso' } },
    { seq: 2, at: 't2', type: 'axio.task.planned', goalId: 'g10', taskId: 'axio-g10:note', payload: { taskId: 'axio-g10:note', name: 'note', executor: 'dsh-agent-loop', idempotencyKey: 'axio:g10:note', spec: { writes: [{ path: 'x.md', content: 'c' }] }, verifyChecks: [] } },
    { seq: 3, at: 't3', type: 'axio.task.isolation.blocked', goalId: 'g10', taskId: 'axio-g10:note', payload: { code: 'missing-env', message: 'thiếu', detail: {}, spawnBlocked: true, doNotDeleteRealHome: true } },
    { seq: 4, at: 't4', type: 'axio.task.blocked', goalId: 'g10', taskId: 'axio-g10:note', payload: { from: 'accepted', reason: 'isolation missing-env' } },
  ]
  const p = buildOrchestrationProjection(events, { generatedAt: 'X' })
  const b = p.tasks.find((t) => t.name === 'note')
  assert.equal(b.gates.isolation.blocked, true)
  assert.equal(b.gates.isolation.code, 'missing-env')
  assert.equal(b.status, 'blocked')
  assert.equal(p.goals[0].verdict, 'blocked')
})

test('P2.4 — events trống/rác ⇒ projection rỗng an toàn (không throw, không bịa)', () => {
  const p = buildOrchestrationProjection([], { generatedAt: 'X' })
  assert.equal(p.version, PROJECTION_VERSION)
  assert.deepEqual(p.goals, [])
  assert.deepEqual(p.tasks, [])
  const p2 = buildOrchestrationProjection([null, 'rác', { seq: 1, at: 't', type: 'axio.goal.accepted', goalId: 'gz', payload: { text: 'x' } }], { generatedAt: 'X' })
  assert.equal(p2.goals.length, 1)
})
