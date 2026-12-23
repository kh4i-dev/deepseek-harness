/**
 * R3 Dispatch Ledger: Task ≠ Dispatch — mỗi attempt mở một dispatch record
 * durable qua event `team/dispatch`; kết quả chỉ settle qua cửa duy nhất
 * settleAttempt; stale/giả → stale-rejected fail-closed, không ghi đè đĩa.
 */

import { describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { BridgeStore } from '../src/store.js'
import { BridgeEngine } from '../src/engine.js'

function git(dir, args) {
  return execFileSync('git', args, { cwd: dir, encoding: 'utf8', windowsHide: true }).trim()
}

function seedStore(home, taskId) {
  let store = new BridgeStore(home)
  store.load()
  store.acquireWriter()
  store.append('axio.goal.accepted', { goalId: 'g1', payload: { text: 'ledger goal' } })
  store.append('axio.task.planned', {
    goalId: 'g1',
    taskId,
    payload: {
      taskId, name: 'ledger-task', executor: 'axio-dispatcher', idempotencyKey: `axio:g1:ledger`,
      status: 'accepted', spec: { description: 'edit', dispatcher: 'axio-dispatcher', writes: [{ path: 'out.txt', content: 'x' }] },
    },
  })
  store.close()
  store = new BridgeStore(home)
  store.load()
  store.acquireWriter()
  return store
}

function teamDispatchEventsGate(store) {
  return store.eventsSince(0).filter((e) => e.type === 'team/gate').map((e) => ({ seq: e.seq, ...e.payload }))
}

function teamDispatchEvents(store) {
  // Payload có thể dạng wrapper `dispatch` (khớp schema agent-team) — flatten
  // để asserts đọc phẳng status/dispatchId/baseRev.
  return store.eventsSince(0)
    .filter((event) => event.type === 'team/dispatch')
    .map((event) => ({ seq: event.seq, ...event.payload, ...(event.payload.dispatch ?? {}) }))
}

describe('R3 dispatch ledger (default-on)', () => {
  it('opens a ledger record per dispatch and settles it at the single gate', async () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-ledger-'))
    const repo = path.join(home, 'repo')
    fs.mkdirSync(repo, { recursive: true })
    git(repo, ['init'])
    git(repo, ['-c', 'user.name=t', '-c', 'user.email=t@example', 'commit', '--allow-empty', '-m', 'init'])
    const dirs = { workRoot: path.join(home, 'work'), dshWork: repo }
    const store = seedStore(path.join(home, 'bridge'), 't1')
    let seenDispatchArg = null
    const engine = new BridgeEngine({
      store,
      dshExecutor: { isAlive: () => false, dispose() {} },
      dispatcherExecutor: {
        available: true,
        async execute(task, { dispatch, cwd }) {
          seenDispatchArg = dispatch ?? null
          // Worker thật ghi file planned trong workspace của nó — verify sẽ pass
          // và vòng dừng ở 'final' mà không rơi vào repair.
          fs.writeFileSync(path.join(cwd, 'out.txt'), 'x')
          return { ok: true, stoppedBy: 'final', usedTokens: 5, turns: 1, toolCalls: 1, receipts: [] }
        },
      },
      dirs,
      workspaceMode: 'shared',
      log: () => {},
      maxWorkers: 1,
    })
    try {
      const task = store.getTask('t1')
      await engine.dispatchTask(task)

      const events = teamDispatchEvents(store)
      const opened = events.filter((event) => event.status === 'open')
      const settled = events.filter((event) => event.status === 'settled')
      const stale = events.filter((event) => event.status === 'stale-rejected')
      // R4: repair/verify-fail có thể mở dispatch MỚI (attempt+1) — mỗi dispatch
      // mở đều settle ĐÚNG MỘT LẦN tại cửa duy nhất; cấm double-settle cùng id.
      expect(opened.length).toBeGreaterThanOrEqual(1)
      expect(settled.length).toBe(opened.length)
      expect(stale.length).toBe(0)
      const firstOpen = opened[0]
      expect(firstOpen.dispatchId).toBe(`disp-${task.taskId}-1`)
      // baseRev = HEAD SHA thật của repo làm việc (R4: gốc 3-way cho reconcile).
      expect(firstOpen.baseRev).toBe(git(repo, ['rev-parse', 'HEAD']))
      expect(firstOpen.executorKind).toBe('axio-dispatcher')
      // Executor lần cuối nhận dispatch MỚI NHẤT (repair mở attempt+1).
      const lastOpen = opened[opened.length - 1]
      expect(seenDispatchArg).toEqual({ dispatchId: lastOpen.dispatchId, baseRev: lastOpen.baseRev })
      expect(store.getTask('t1').dispatchRecord.status).toBe('settled')
    } finally {
      await engine.stop?.()
      store.close?.()
      fs.rmSync(home, { recursive: true, force: true, maxRetries: 3 })
    }
  })

  it('negative: a stale dispatch_id cannot settle — recorded as stale-rejected, no overwrite', async () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-ledger-'))
    const dirs = { workRoot: path.join(home, 'work'), dshWork: home }
    const store = seedStore(path.join(home, 'bridge'), 't1')
    const engine = new BridgeEngine({ store, dshExecutor: { isAlive: () => false, dispose() {} }, dispatcherExecutor: null, dirs, workspaceMode: 'shared', log: () => {}, maxWorkers: 1 })
    try {
      const task = store.getTask('t1')
      task.dispatchRecord = { dispatchId: 'disp-t1-2', attemptNo: 2, baseRev: 3, executorKind: 'axio-dispatcher', status: 'open' }

      // Kết quả của Dispatch #1 (đã supersede) bơm về trễ:
      const stale = engine.settleAttempt(task, 'disp-t1-1', { stoppedBy: 'final' })
      expect(stale).toBe(false)
      const staleEvents = teamDispatchEvents(store).filter((e) => e.status === 'stale-rejected')
      expect(staleEvents.length).toBeGreaterThanOrEqual(1)
      expect(staleEvents[0].reason).toContain('disp-t1-2')
      // Dispatch hiện hành KHÔNG bị đụng:
      expect(task.dispatchRecord.dispatchId).toBe('disp-t1-2')
      expect(task.dispatchRecord.status).toBe('open')
    } finally {
      await engine.stop?.()
      store.close?.()
      fs.rmSync(home, { recursive: true, force: true, maxRetries: 3 })
    }
  })

  it('negative: a forged/unknown dispatch_id is rejected fail-closed', async () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-ledger-'))
    const dirs = { workRoot: path.join(home, 'work'), dshWork: home }
    const store = seedStore(path.join(home, 'bridge'), 't1')
    const engine = new BridgeEngine({ store, dshExecutor: { isAlive: () => false, dispose() {} }, dispatcherExecutor: null, dirs, workspaceMode: 'shared', log: () => {}, maxWorkers: 1 })
    try {
      const task = store.getTask('t1')
      // Forged: bơm kết quả cho task chưa từng mở dispatch trên ledger.
      const forged = engine.settleAttempt(task, 'disp-forged-999', { stoppedBy: 'final' })
      expect(forged).toBe(false)
      const staleEvents = teamDispatchEvents(store).filter((e) => e.status === 'stale-rejected' && e.reason === 'unknown dispatch')
      expect(staleEvents.length).toBe(1)
      expect(task.dispatchRecord).toBeUndefined()
    } finally {
      await engine.stop?.()
      store.close?.()
      fs.rmSync(home, { recursive: true, force: true, maxRetries: 3 })
    }
  })

  // Worktree thật + vòng dispatcher (git init/commit/worktree allocate) chạy song song
  // với 13 file khác trên host Windows ⇒ cần ngân sách lane 30s, không phải mặc định 5s.
  it('R4: sibling write-conflict opens a fail-closed gate; double resolution is rejected', { timeout: 30_000 }, async () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-gate-'))
    const repo = path.join(home, 'repo')
    fs.mkdirSync(repo, { recursive: true })
    git(repo, ['init'])
    fs.writeFileSync(path.join(repo, 'config.ts'), 'timeout = 3000\n')
    git(repo, ['add', '.'])
    git(repo, ['-c', 'user.name=t', '-c', 'user.email=t@example', 'commit', '-m', 'seed config'])
    const dirs = { workRoot: path.join(home, 'work'), dshWork: repo }

    // 2 tasks cùng goal, cùng path ghi: A chạy trước, B sẽ đụng conflict.
    let store = new BridgeStore(path.join(home, 'bridge'))
    store.load()
    store.acquireWriter()
    store.append('axio.goal.accepted', { goalId: 'g1', payload: { text: 'gate goal' } })
    for (const [taskId, content] of [['t-a', 'A'], ['t-b', 'B']]) {
      store.append('axio.task.planned', {
        goalId: 'g1', taskId,
        payload: { taskId, name: taskId, executor: 'axio-dispatcher', idempotencyKey: `axio:g1:${taskId}`, status: 'accepted',
          spec: { description: taskId, dispatcher: 'axio-dispatcher', writes: [{ path: 'config.ts', content }] } },
      })
    }
    store.close()
    store = new BridgeStore(path.join(home, 'bridge'))
    store.load()
    store.acquireWriter()

    const engine = new BridgeEngine({
      store,
      dshExecutor: { isAlive: () => false, dispose() {} },
      dispatcherExecutor: {
        available: true,
        async execute(task, { cwd }) {
          for (const w of task.spec?.writes ?? []) fs.writeFileSync(path.join(cwd, w.path), w.content)
          return { ok: true, stoppedBy: 'final', usedTokens: 5, turns: 1, toolCalls: 1, receipts: [] }
        },
      },
      dirs,
      workspaceMode: 'worktree',
      log: () => {},
      maxWorkers: 1,
    })
    try {
      const taskA = store.getTask('t-a')
      await engine.dispatchTask(taskA)
      // Verify async — chờ A terminal trước khi B dispatch (conflict check
      // nhìn trạng thái sibling).
      await vi.waitFor(() => {
        expect(['done', 'blocked', 'failed']).toContain(store.getTask('t-a').status)
      }, { timeout: 20_000 })

      // Task B đụng cùng path → gate answer_conflict mở, blocked fail-closed.
      const taskB = store.getTask('t-b')
      console.log('DEBUG B before: A status=', store.getTask('t-a').status, 'A sideEffects=', JSON.stringify(store.getTask('t-a').sideEffects ?? null), 'state.tasks=', (store.state.tasks ?? []).map(t => t.taskId + '/' + t.status).join(','), 'planned events=', store.eventsSince(0).filter(e => e.type === 'axio.task.side_effect.planned').length)
      await engine.dispatchTask(taskB)
      expect(taskB.status).toBe('blocked')
      expect(taskB.gate.status).toBe('open')
      expect(taskB.gate.type).toBe('answer_conflict')
      const rawGateEvents = store.eventsSince(0).filter((e) => e.type === 'team/gate')
      expect(rawGateEvents.length).toBe(1)
      expect(rawGateEvents[0].payload.status).toBe('open')
      expect(rawGateEvents[0].payload.type).toBe('answer_conflict')
      // Worktree mode: mỗi worker giữ diff riêng trong worktree của nó — repo
      // gốc vẫn seed content; 2 diff nguyên vẹn cho resolver đối chiếu.
      const wtA = store.eventsSince(0).filter((e) => e.type === 'axio.task.workspace.allocated' && e.taskId === 't-a').at(-1)?.payload?.dir
      const wtB = store.eventsSince(0).filter((e) => e.type === 'axio.task.workspace.allocated' && e.taskId === 't-b').at(-1)?.payload?.dir
      expect(fs.readFileSync(path.join(wtA, 'config.ts'), 'utf8')).toBe('A')
      expect(fs.readFileSync(path.join(wtB, 'config.ts'), 'utf8')).toBe('B')
      expect(fs.readFileSync(path.join(repo, 'config.ts'), 'utf8')).toBe('timeout = 3000\n')

      // Negative: finalize/gate đã resolved → resolution thứ hai bị từ chối.
      const first = engine.resolveGate({
        gateId: taskB.gate.gateId, resolution: 'merge both fields',
        writes: [{ path: 'config.ts', content: 'timeout_ms = 5000\nretries = 3\nbackoff = true\n' }],
      })
      expect(first.ok).toBe(true)
      const second = engine.resolveGate({ gateId: taskB.gate.gateId, resolution: 'again' })
      expect(second.ok).toBe(false)
      expect(second.code).toBe('GATE_ALREADY_RESOLVED')
      // R5 stale fence: 409 kèm currentHeadSeq — caller trễ đối chiếu log được.
      expect(second.currentHeadSeq).toBe(store.state.eventSeq)
      expect(taskB.gate.resolution).toBe('merge both fields')
      // R4b: replanned đóng dấu SHA mới theo hợp đồng merge (spec.writes mới).
      expect(taskB.replannedEvents.length).toBeGreaterThanOrEqual(1)
      expect(taskB.sideEffects.find((s) => s.path === 'config.ts').reconcileState).toBe('replanned')
    } finally {
      await engine.stop?.()
      store.close?.()
      fs.rmSync(home, { recursive: true, force: true, maxRetries: 3 })
    }
  })

  it('R5.3: GC guard skips retained worktrees of goals with active work; releases after goal settles', { timeout: 30_000 }, async () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-gc-'))
    const repo = path.join(home, 'repo')
    fs.mkdirSync(repo, { recursive: true })
    git(repo, ['init'])
    fs.writeFileSync(path.join(repo, 'config.ts'), 'timeout = 3000\n')
    git(repo, ['add', '.'])
    git(repo, ['-c', 'user.name=t', '-c', 'user.email=t@example', 'commit', '-m', 'seed config'])
    const dirs = { workRoot: path.join(home, 'work'), dshWork: repo }

    // 2 tasks cùng goal g1: A fail (retained), B còn accepted (goal đang active).
    let store = new BridgeStore(path.join(home, 'bridge'))
    store.load()
    store.acquireWriter()
    store.append('axio.goal.accepted', { goalId: 'g1', payload: { text: 'gc goal' } })
    for (const [taskId, content] of [['t-a', 'A'], ['t-b', 'B']]) {
      store.append('axio.task.planned', {
        goalId: 'g1', taskId,
        payload: { taskId, name: taskId, executor: 'axio-dispatcher', idempotencyKey: `axio:g1:${taskId}`, status: 'accepted',
          spec: { description: taskId, dispatcher: 'axio-dispatcher', writes: [{ path: `f-${taskId}.txt`, content }] } },
      })
    }
    store.close()
    store = new BridgeStore(path.join(home, 'bridge'))
    store.load()
    store.acquireWriter()

    const engine = new BridgeEngine({
      store,
      dshExecutor: { isAlive: () => false, dispose() {} },
      dispatcherExecutor: {
        available: true,
        async execute(task, { cwd }) {
          if (task.taskId === 't-a') return { ok: false, stoppedBy: 'error', usedTokens: 1, turns: 1, toolCalls: 0, receipts: [] }
          for (const w of task.spec?.writes ?? []) fs.writeFileSync(path.join(cwd, w.path), w.content)
          return { ok: true, stoppedBy: 'final', usedTokens: 5, turns: 1, toolCalls: 1, receipts: [] }
        },
      },
      dirs,
      workspaceMode: 'worktree',
      log: () => {},
      maxWorkers: 1,
    })
    try {
      const taskA = store.getTask('t-a')
      await engine.dispatchTask(taskA)
      expect(taskA.status).toBe('blocked')
      expect(taskA.workspace.status).toBe('retained')
      const wtA = store.eventsSince(0).filter((e) => e.type === 'axio.task.workspace.allocated' && e.taskId === 't-a').at(-1)?.payload?.dir
      expect(fs.existsSync(wtA)).toBe(true)

      // Negative fail-closed: goal g1 còn t-b accepted (active) → GC KHÔNG thu hồi.
      expect(engine.gcRetainedWorktrees()).toBe(0)
      expect(engine.countGcSkippedWorktrees()).toBe(1)
      const skippedEvents = store.eventsSince(0).filter((e) => e.type === 'axio.task.workspace.gc_skipped')
      expect(skippedEvents.length).toBe(1)
      expect(skippedEvents[0].taskId).toBe('t-a')
      expect(fs.existsSync(wtA)).toBe(true)

      // Goal chốt (t-b terminal qua verify thật) → GC thu hồi mọi retained của goal.
      await vi.waitFor(() => {
        expect(['done', 'blocked', 'failed']).toContain(store.getTask('t-b').status)
      }, { timeout: 20_000 })
      const retainedCount = ['t-a', 't-b'].filter((id) => store.getTask(id).workspace?.status === 'retained').length
      expect(retainedCount).toBeGreaterThanOrEqual(1)
      expect(engine.gcRetainedWorktrees()).toBe(retainedCount)
      expect(engine.countGcSkippedWorktrees()).toBe(0)
      expect(fs.existsSync(wtA)).toBe(false)
    } finally {
      await engine.stop?.()
      store.close?.()
      fs.rmSync(home, { recursive: true, force: true, maxRetries: 3 })
    }
  })
})
