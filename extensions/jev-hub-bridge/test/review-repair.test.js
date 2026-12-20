// review-repair.test.js — GATE 2.1 P1 + P3 (JEV-R-005 điều kiện 3 + nghiệm thu):
// reviewer REJECT ⇒ CHẶN goal DONE + mở repair CÓ GIỚI HẠN ⇒ verify lại ⇒ PASS.
// Mọi kịch bản trên BridgeEngine THẬT + store tmp + executor giả (deterministic —
// KHÔNG model thật; reviewer deterministic cho test cơ chế).
// node --test — 0 dependency ngoài node core.

import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { BridgeStore, readEventsFile } from '../src/store.js'
import { BridgeEngine } from '../src/engine.js'
import { resolveDshIsolation, isolationEvidence } from '../src/isolation.js'

function tmpHome() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'axio-repair-'))
}

/** DSH mock CÓ KIỂM SOÁT: test tự quyết định khi nào worker "exit" + exit code gì. */
function dshControlled() {
  const exits = [] // resolver theo thứ tự spawn
  const dsh = {
    calls: [],
    cliEntry: 'fake-cli',
    spawn({ prompt, cwd, fauxWrite }) {
      this.calls.push({ prompt, cwd, fauxWrite, at: new Date().toISOString() })
      let resolveExit
      const exitPromise = new Promise((r) => { resolveExit = r })
      exits.push((exit) => resolveExit(exit))
      return { pid: 500000 + this.calls.length, exitPromise, outPath: 'out', errPath: 'err' }
    },
    isAlive: () => false,
    kill: () => true,
  }
  return { dsh, exits }
}

function hubMock() {
  return {
    async health() { return { project_root: 'C:\\tmp\\hub-work' } },
    async ensurePlanner() { return true },
    async admit() { return { status: 202, taskId: 'hubtask-x', runId: 'run-x' } },
    async admissionState() { return { state: 'running' } },
    async status() { return { approved: true, usage: { total: 100 } } },
  }
}

function makeEngine(home, dsh) {
  const store = new BridgeStore(home)
  store.load()
  store.state.instanceId = 'bridge-repair-1'
  const engine = new BridgeEngine({
    store, hubExecutor: hubMock(), dshExecutor: dsh,
    dirs: { workRoot: home, dshWork: path.join(home, 'dsh-work'), hubWork: path.join(home, 'hub-work') },
    env: { AXIO_DEFAULT_EXECUTOR: 'dsh-agent-loop' },
    isAlive: () => false,
    isolation: isolationEvidence(resolveDshIsolation({
      env: { AXIO_DSH_HOME: path.join(home, 'dsh-home'), AXIO_AGENTS_HOME: path.join(home, 'agents-home') },
      scratchRoot: home, ensureDir: true,
    })),
    scratchRoot: home,
  })
  return { store, engine }
}

const CONTENT = 'noi dung dung cho note'
async function waitUntil(fn, { timeoutMs = 4000, step = 20 } = {}) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (fn()) return true
    await new Promise((r) => setTimeout(r, step))
  }
  return fn()
}

test('P3 CƠ CHẾ — Task B sai lượt 1 ⇒ reviewer REJECT ⇒ repair bounded ⇒ PASS lượt 2 ⇒ goal verified', async () => {
  const home = tmpHome()
  fs.mkdirSync(path.join(home, 'dsh-work'), { recursive: true })
  const { dsh, exits } = dshControlled()
  const { store, engine } = makeEngine(home, dsh)

  const goal = engine.acceptGoal({
    text: 'nghiem thu reject -> repair -> pass',
    parts: [{
      name: 'note', kind: 'single-file-write', complexity: 'focused',
      spec: {
        writes: [{ path: 'axio-note.md', content: CONTENT }],
        verifyChecks: [{ type: 'file-exists', path: 'axio-note.md' }, { type: 'contains', path: 'axio-note.md', text: CONTENT }],
      },
    }],
  })
  const task = store.getTask(goal.tasks[0].taskId)

  // Lượt 1: worker "ghi SAI" (file sai nội dung) rồi exit 0 — giả lập coder lỗi.
  await waitUntil(() => exits.length >= 1)
  fs.writeFileSync(path.join(home, 'dsh-work', 'axio-note.md'), 'noi dung SAI lan 1', 'utf8')
  exits[0]({ code: 0, killed: false, stdoutTail: '{"type":"final","text":"PASS tu khai"}', stderrTail: '' })

  // REJECT phải chặn goal DONE: goal KHÔNG được verified khi đang repair.
  await waitUntil(() => task.status === 'running' && task.attempts === 2, { timeoutMs: 6000 })
  const goalMid = store.getGoal(goal.goal.goalId)
  assert.notEqual(goalMid.verdict, 'verified', 'REJECT chặn goal DONE (chưa verified khi đang repair)')
  assert.equal(task.review?.verdict, 'rejected', 'lượt 1 bị reviewer REJECT')
  assert.equal(task.review?.repairs, 1, 'repair dùng đúng 1 trong ngân sách')
  assert.ok(task.review?.blockers.some((b) => b.code === 'verify-evidence-invalid'))

  // Lượt 2 (repair): worker ghi ĐÚNG rồi exit 0 — verify + reviewer APPROVED.
  fs.writeFileSync(path.join(home, 'dsh-work', 'axio-note.md'), CONTENT, 'utf8')
  exits[1]({ code: 0, killed: false, stdoutTail: '{"type":"final","text":"ok"}', stderrTail: '' })

  await waitUntil(() => task.status === 'done', { timeoutMs: 6000 })
  assert.equal(task.status, 'done')
  assert.equal(task.verdict, 'verified')
  assert.equal(task.review.verdict, 'approved', 'lượt 2 reviewer APPROVED')
  assert.equal(task.review.repairs, 1, 'không repair thừa')
  assert.equal(task.review.history.length, 2, 'lịch sử review: REJECT rồi APPROVED')
  assert.equal(dsh.calls.length, 2, 'đúng 2 spawn (lượt 1 + repair)')

  const goalFinal = store.getGoal(goal.goal.goalId)
  assert.equal(goalFinal.verdict, 'verified', 'goal verified SAU khi repair PASS')

  // TRACE đầy đủ trong events (P3): review rejected → repair → review approved → verdict.
  const events = readEventsFile(store.eventsPath).filter((e) => e.taskId === task.taskId || e.goalId === goal.goal.goalId)
  const types = events.map((e) => e.type)
  const firstReject = types.indexOf('axio.task.review')
  assert.ok(firstReject >= 0, 'có event axio.task.review')
  assert.equal(events[firstReject].payload.verdict, 'rejected')
  const repairIdx = types.indexOf('axio.task.repair')
  assert.ok(repairIdx > firstReject, 'repair sau review REJECT')
  const secondReview = types.indexOf('axio.task.review', repairIdx)
  assert.ok(secondReview > repairIdx, 'review lần 2 sau repair')
  assert.equal(events[secondReview].payload.verdict, 'approved')
  assert.ok(types.includes('axio.verdict.issued'), 'verdict issued sau khi repair PASS')
  assert.ok(types.lastIndexOf('axio.verdict.issued') > secondReview, 'verdict sau review approved')
})

test('P1 — HẾT ngân sách repair (maxReviewerRepairs=0): REJECT ⇒ failed terminal, goal rejected, KHÔNG repair', async () => {
  const home = tmpHome()
  fs.mkdirSync(path.join(home, 'dsh-work'), { recursive: true })
  const { dsh, exits } = dshControlled()
  const { store, engine } = makeEngine(home, dsh)

  const goal = engine.acceptGoal({
    text: 'reject het ngan sach',
    parts: [{
      name: 'note', kind: 'single-file-write', complexity: 'focused',
      spec: {
        writes: [{ path: 'axio-note.md', content: CONTENT }],
        verifyChecks: [{ type: 'contains', path: 'axio-note.md', text: CONTENT }],
        maxReviewerRepairs: 0,
      },
    }],
  })
  const task = store.getTask(goal.tasks[0].taskId)

  await waitUntil(() => exits.length >= 1)
  fs.writeFileSync(path.join(home, 'dsh-work', 'axio-note.md'), 'noi dung SAI', 'utf8')
  exits[0]({ code: 0, killed: false, stdoutTail: '', stderrTail: '' })

  await waitUntil(() => task.status === 'failed', { timeoutMs: 6000 })
  assert.equal(task.status, 'failed')
  assert.equal(task.verdict, 'rejected')
  assert.equal(dsh.calls.length, 1, 'KHÔNG spawn thêm — hết ngân sách repair (bounded)')
  assert.equal(store.getGoal(goal.goal.goalId).verdict, 'rejected', 'goal bị chặn khỏi DONE')
  const repairEvents = readEventsFile(store.eventsPath).filter((e) => e.type === 'axio.task.repair')
  assert.equal(repairEvents.length, 0, 'không có event repair khi hết ngân sách')
})

test('P1 — REJECT KHÔNG vượt maxAttempts: attempts cạn ⇒ fail-closed không repair vô hạn', async () => {
  const home = tmpHome()
  fs.mkdirSync(path.join(home, 'dsh-work'), { recursive: true })
  const { dsh, exits } = dshControlled()
  const { store, engine } = makeEngine(home, dsh)

  const goal = engine.acceptGoal({
    text: 'reject het attempts',
    parts: [{
      name: 'note', kind: 'single-file-write', complexity: 'focused',
      maxAttempts: 1, // biên attempts ở CẤP PART (routeGoal đọc) — repairs nằm ở spec.
      spec: {
        writes: [{ path: 'axio-note.md', content: CONTENT }],
        verifyChecks: [{ type: 'contains', path: 'axio-note.md', text: CONTENT }],
        maxReviewerRepairs: 3,
      },
    }],
  })
  const task = store.getTask(goal.tasks[0].taskId)

  await waitUntil(() => exits.length >= 1)
  fs.writeFileSync(path.join(home, 'dsh-work', 'axio-note.md'), 'noi dung SAI', 'utf8')
  exits[0]({ code: 0, killed: false, stdoutTail: '', stderrTail: '' })

  await waitUntil(() => task.status === 'failed', { timeoutMs: 6000 })
  assert.equal(task.status, 'failed')
  assert.equal(dsh.calls.length, 1, 'maxAttempts=1 ⇒ không spawn lần 2 dù repair budget còn')
})

test('P0 × P1 — isolation fail-closed trong engine: task B blocked có cấu trúc, 0 spawn (không phụ thuộc executor gate)', async () => {
  const home = tmpHome()
  fs.mkdirSync(path.join(home, 'dsh-work'), { recursive: true })
  const { dsh } = dshControlled()
  const store = new BridgeStore(home)
  store.load()
  store.state.instanceId = 'bridge-iso-1'
  const engine = new BridgeEngine({
    store, hubExecutor: hubMock(), dshExecutor: dsh,
    dirs: { workRoot: home, dshWork: path.join(home, 'dsh-work'), hubWork: path.join(home, 'hub-work') },
    env: { AXIO_DEFAULT_EXECUTOR: 'dsh-agent-loop' },
    isAlive: () => false,
    // Isolation FAIL (thiếu env) — như sự cố GATE 2 R3 lượt đầu, nhưng giờ fail-closed.
    isolation: isolationEvidence({ ok: false, code: 'missing-env', message: 'thiếu env', detail: {} }),
    scratchRoot: home,
  })
  // Routing already refuses the unavailable dsh adapter; this directly dispatches
  // a task to the engine as defence in depth so the isolation gate itself is tested.
  const task = {
    taskId: 'axio-iso:note', goalId: 'g-iso', name: 'note', kind: 'single-file-write',
    executor: 'dsh-agent-loop', idempotencyKey: 'axio:g-iso:note', title: 'note',
    spec: { writes: [{ path: 'x.md', content: 'c' }] }, dependencies: [],
    status: 'accepted', attempts: 0, maxAttempts: 2, sideEffects: [],
    budget: { tokenBudget: null, usedTokens: null, tokensUnknown: true },
    verify: { checks: [], passed: null }, dsh: null, workspace: null, lease: null, verdict: null,
  }
  store.upsertTask(task)
  await engine.dispatchTask(task)

  assert.equal(task.status, 'blocked')
  assert.equal(task.isolation?.code, 'missing-env')
  assert.equal(task.isolation?.spawnBlocked, true)
  assert.equal(dsh.calls.length, 0, 'KHÔNG spawn khi isolation fail')
  const isoEvents = readEventsFile(store.eventsPath).filter((e) => e.type === 'axio.task.isolation.blocked')
  assert.equal(isoEvents.length, 1, 'event isolation.blocked đúng 1 lần (bằng chứng có cấu trúc)')
  assert.equal(isoEvents[0].payload.doNotDeleteRealHome, true, 'cam kết không tự xoá home thật')

  // Through admission, the same broken isolation now makes the adapter unavailable.
  const rejected = engine.acceptGoal({
    text: 'isolation fail-closed',
    parts: [{ name: 'note2', kind: 'single-file-write', complexity: 'focused', preferredAgent: 'dsh-agent-loop', spec: { writes: [{ path: 'y.md', content: 'c' }] } }],
  })
  assert.equal(rejected.tasks[0].executor, null)
  assert.equal(rejected.tasks[0].status, 'blocked')
  assert.match(rejected.tasks[0].statusReason, /unavailable/)
})

test('engine status reasons are plain English (no Vietnamese diacritics)', () => {
  const src = fs.readFileSync(new URL('../src/engine.js', import.meta.url), 'utf8')
  const lines = src.split(/\r?\n/)
  const diacritic = /[\u00C0-\u00C3\u00C8-\u00CA\u00CC-\u00CD\u00D2-\u00D5\u00D9-\u00DA\u00DD\u00E0-\u00E3\u00E8-\u00EA\u00EC-\u00ED\u00F2-\u00F5\u00F9-\u00FA\u00FD\u0102\u0103\u0110\u0111\u0128\u0129\u0168\u0169\u01A0\u01A1\u01AF\u01B0\u1EA0-\u1EF9]/
  const offenders = []
  let depth = 0
  let inSetTask = false
  lines.forEach((line, i) => {
    if (!inSetTask && /\bsetTask\s*\(/.test(line)) inSetTask = true
    if (inSetTask) {
      if (diacritic.test(line)) offenders.push(`setTask ${i + 1}: ${line.trim()}`)
      for (const ch of line) { if (ch === '(') depth += 1; else if (ch === ')') depth -= 1 }
      if (depth <= 0) { inSetTask = false; depth = 0 }
    }
    if (/\bstatusReason\b/.test(line) && diacritic.test(line)) offenders.push(`statusReason ${i + 1}: ${line.trim()}`)
    if (/#otherProjectReason/.test(line) && diacritic.test(line)) offenders.push(`otherProjectReason ${i + 1}: ${line.trim()}`)
  })
  assert.ok(lines.some((line) => /\bsetTask\s*\(/.test(line)), 'engine source must contain setTask calls')
  assert.deepEqual(offenders, [], `Vietnamese diacritics in status reasons: ${offenders.join(' | ')}`)
})
