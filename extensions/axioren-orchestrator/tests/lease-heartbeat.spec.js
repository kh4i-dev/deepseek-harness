/**
 * R5 (Mục A) — lease heartbeat/gia hạn cho task đang chạy cli_run dài:
 *  - task in-process (axio-dispatcher) với loop owner còn mở được heartbeat gia hạn
 *    lease mỗi tick qua event `axio.task.lease.heartbeat` (single writer engine.ev),
 *    nên task CÓ heartbeat không bao giờ bị reaper thu hồi — kể cả khi lease 120s đã
 *    hết hạn trong lúc cli_run hợp lệ chạy tới cap AXIO_TOOL_TIMEOUT_MAX_MS=300s.
 *  - reaper MẶC ĐỊNH TẮT (AXIO_TASK_LEASE_REAPER=1 mới bật): task mất heartbeat quá
 *    ngưỡng lease thì fail-closed interrupted + quarantine, idempotent khi replay journal.
 *  - heartbeatTaskLease fail-closed: không gia hạn lease của owner khác / task không running.
 */

import { afterAll, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { BridgeStore } from '../src/store.js'
import { BridgeEngine } from '../src/engine.js'

function git(dir, args) {
  return execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }).trim()
}

function seedRepo(homeName) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), homeName))
  const repo = path.join(home, 'repo')
  fs.mkdirSync(repo, { recursive: true })
  git(repo, ['init'])
  git(repo, ['add', '.'])
  git(repo, ['-c', 'user.name=t', '-c', 'user.email=t@example', 'commit', '--allow-empty', '-m', 'seed'])
  return { home, repo, dirs: { workRoot: path.join(home, 'work'), dshWork: repo } }
}

/** Seed 1 task axio-dispatcher + mở engine với env override. Trả { store, engine }. */
function openEngine(ctx, env = {}) {
  const seed = new BridgeStore(path.join(ctx.home, 'bridge'))
  seed.load()
  seed.acquireWriter()
  seed.append('axio.goal.accepted', { goalId: 'g1', payload: { text: 'r5 lease goal' } })
  seed.append('axio.task.planned', {
    goalId: 'g1', taskId: 't-a',
    payload: {
      taskId: 't-a', name: 't-a', executor: 'axio-dispatcher', idempotencyKey: 'axio:g1:t-a', status: 'accepted',
      spec: { description: 'cli_run dài', dispatcher: {}, writes: [{ path: 'out.txt', content: 'x\n' }] },
      verifyChecks: [{ type: 'file-exists', path: 'out.txt' }],
    },
  })
  seed.close()
  const store = new BridgeStore(path.join(ctx.home, 'bridge'))
  store.load()
  store.acquireWriter()
  const engine = new BridgeEngine({
    store,
    dshExecutor: { isAlive: () => false, dispose() {} },
    dispatcherExecutor: { available: true, async execute() { return { ok: true, stoppedBy: 'final', usedTokens: 1, turns: 1, toolCalls: 0, receipts: [] } } },
    dirs: ctx.dirs,
    workspaceMode: 'worktree',
    log: () => {},
    maxWorkers: 1,
    env: { ...process.env, ...env },
  })
  return { store, engine }
}

/** Đưa task về running với lease đã hết hạn thuộc owner hiện hành. */
function runningWithExpiredLease(store, engine, { loopOwnerOpen }) {
  const task = store.getTask('t-a')
  engine.setTask(task, 'running', 'test: dispatcher loop đang chạy cli_run dài')
  task.loopOwner = loopOwnerOpen
    ? { runId: 'run-1', attemptId: 1, executorId: 'axio-dispatcher', owner: 'axio-dispatcher/ToolDispatcher.runLoop', open: true, openedAt: new Date().toISOString() }
    : { runId: 'run-1', attemptId: 1, executorId: 'axio-dispatcher', open: false, closedAt: new Date().toISOString() }
  task.lease = { owner: store.state.instanceId, pid: process.pid, acquiredAt: Date.now() - 300_000, expiresAt: Date.now() - 180_000, heartbeatAt: new Date(Date.now() - 300_000).toISOString() }
  store.upsertTask(task)
  return task
}

const cleanup = []
afterAll(() => {
  for (const dir of cleanup.splice(0)) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
})

describe('R5 Mục A — lease heartbeat cho task đang chạy cli_run dài', () => {
  it('task có loop owner mở được heartbeat gia hạn lease qua journal; replay tái lập đúng lease (idempotent)', async () => {
    const ctx = seedRepo('axio-r5-hb-')
    cleanup.push(ctx.home)
    const { store, engine } = openEngine(ctx)
    try {
      const before = Date.now()
      runningWithExpiredLease(store, engine, { loopOwnerOpen: true })
      await engine.tick()
      const after = store.getTask('t-a')
      // lease 120s đã hết hạn nhưng loop còn mở ⇒ heartbeat gia hạn, task vẫn running
      expect(after.status).toBe('running')
      expect(after.lease.expiresAt).toBeGreaterThan(before + 120_000 - 5_000)
      expect(typeof after.lease.heartbeatAt).toBe('string')
      const events = store.eventsSince(0, 100000)
      const beats = events.filter((e) => e.type === 'axio.task.lease.heartbeat' && e.taskId === 't-a')
      expect(beats.length).toBe(1)
      expect(beats[0].payload.lease.expiresAt).toBe(after.lease.expiresAt)
      // không reap/quarantine/release nhầm
      expect(events.some((e) => e.type === 'axio.task.lease.expired' && e.taskId === 't-a')).toBe(false)
      expect(events.some((e) => e.type === 'axio.task.interrupted' && e.taskId === 't-a')).toBe(false)
      expect(events.some((e) => e.type === 'axio.task.workspace.quarantined' && e.taskId === 't-a')).toBe(false)
      expect(events.some((e) => e.type === 'axio.task.workspace.released' && e.taskId === 't-a')).toBe(false)
      // replay journal (store mới load từ events.jsonl) tái lập đúng lease đã gia hạn;
      // load lại lần nữa cho cùng giá trị ⇒ fold idempotent
      const replay1 = new BridgeStore(path.join(ctx.home, 'bridge'))
      replay1.load()
      const replay2 = new BridgeStore(path.join(ctx.home, 'bridge'))
      replay2.load()
      expect(replay1.getTask('t-a').lease?.expiresAt).toBe(after.lease.expiresAt)
      expect(replay2.getTask('t-a').lease?.expiresAt).toBe(after.lease.expiresAt)
      expect(replay1.getTask('t-a').status).toBe('running')
      replay1.close()
      replay2.close()
    } finally {
      await engine.stop?.()
      store.close?.()
    }
  })

  it('reaper MẶC ĐỊNH TẮT: task running lease hết hạn không heartbeat vẫn KHÔNG bị thu hồi (hành vi cũ giữ nguyên)', async () => {
    const ctx = seedRepo('axio-r5-off-')
    cleanup.push(ctx.home)
    const { store, engine } = openEngine(ctx)
    try {
      runningWithExpiredLease(store, engine, { loopOwnerOpen: false })
      await engine.tick()
      const after = store.getTask('t-a')
      expect(after.status).toBe('running')
      const events = store.eventsSince(0, 100000)
      expect(events.some((e) => e.type === 'axio.task.lease.expired' && e.taskId === 't-a')).toBe(false)
      expect(events.some((e) => e.type === 'axio.task.interrupted' && e.taskId === 't-a')).toBe(false)
      expect(events.some((e) => e.type === 'axio.task.lease.heartbeat' && e.taskId === 't-a')).toBe(false)
    } finally {
      await engine.stop?.()
      store.close?.()
    }
  })

  it('reaper BẬT (AXIO_TASK_LEASE_REAPER=1): task mất heartbeat quá ngưỡng lease ⇒ fail-closed interrupted + idempotent khi replay', async () => {
    const ctx = seedRepo('axio-r5-reap-')
    cleanup.push(ctx.home)
    const { store, engine } = openEngine(ctx, { AXIO_TASK_LEASE_REAPER: '1' })
    try {
      runningWithExpiredLease(store, engine, { loopOwnerOpen: false })
      await engine.tick()
      const after = store.getTask('t-a')
      expect(after.status).toBe('interrupted')
      expect(after.statusReason).toContain('without a heartbeat')
      let events = store.eventsSince(0, 100000)
      expect(events.filter((e) => e.type === 'axio.task.lease.expired' && e.taskId === 't-a').length).toBe(1)
      // tick lần nữa không tác động lại (idempotent ở runtime)
      await engine.tick()
      events = store.eventsSince(0, 100000)
      expect(events.filter((e) => e.type === 'axio.task.lease.expired' && e.taskId === 't-a').length).toBe(1)
      // replay journal cho cùng trạng thái cuối
      const replay = new BridgeStore(path.join(ctx.home, 'bridge'))
      replay.load()
      const rt = replay.getTask('t-a')
      expect(rt.status).toBe('interrupted')
      expect(typeof rt.leaseExpiredAt).toBe('string')
      replay.close()
    } finally {
      await engine.stop?.()
      store.close?.()
    }
  })

  it('reaper BẬT + heartbeat đều (loop owner mở) ⇒ task không bao giờ bị reap kể cả khi lease cũ đã hết hạn', async () => {
    const ctx = seedRepo('axio-r5-keep-')
    cleanup.push(ctx.home)
    const { store, engine } = openEngine(ctx, { AXIO_TASK_LEASE_REAPER: '1' })
    try {
      runningWithExpiredLease(store, engine, { loopOwnerOpen: true })
      await engine.tick()
      await engine.tick()
      const after = store.getTask('t-a')
      expect(after.status).toBe('running')
      expect(after.lease.expiresAt).toBeGreaterThan(Date.now())
      const events = store.eventsSince(0, 100000)
      expect(events.some((e) => e.type === 'axio.task.lease.heartbeat' && e.taskId === 't-a')).toBe(true)
      expect(events.some((e) => e.type === 'axio.task.lease.expired' && e.taskId === 't-a')).toBe(false)
      expect(events.some((e) => e.type === 'axio.task.interrupted' && e.taskId === 't-a')).toBe(false)
    } finally {
      await engine.stop?.()
      store.close?.()
    }
  })

  it('heartbeatTaskLease fail-closed: không gia hạn lease của owner khác hoặc task không running; TTL đọc từ AXIO_TASK_LEASE_TTL_MS; cấu hình sai báo lỗi lúc dựng engine', async () => {
    const ctx = seedRepo('axio-r5-fc-')
    cleanup.push(ctx.home)
    const { store, engine } = openEngine(ctx, { AXIO_TASK_LEASE_TTL_MS: '300000' })
    try {
      const task = store.getTask('t-a')
      // task chưa running ⇒ null, không event
      task.lease = { owner: store.state.instanceId, pid: process.pid, acquiredAt: 1000, expiresAt: 2000 }
      expect(engine.heartbeatTaskLease(task, 5000)).toBeNull()
      expect(store.eventsSince(0, 100000).some((e) => e.type === 'axio.task.lease.heartbeat')).toBe(false)
      // lease của owner khác ⇒ null, không đụng
      engine.setTask(task, 'running', 'test')
      task.lease = { owner: 'other-instance', pid: 1, acquiredAt: 1000, expiresAt: 2000 }
      expect(engine.heartbeatTaskLease(task, 5000)).toBeNull()
      expect(store.eventsSince(0, 100000).some((e) => e.type === 'axio.task.lease.heartbeat')).toBe(false)
      // lease của chính mình + task running ⇒ gia hạn đúng TTL cấu hình (300s = cap cli_run)
      task.lease = { owner: store.state.instanceId, pid: process.pid, acquiredAt: 1000, expiresAt: 2000 }
      const renewed = engine.heartbeatTaskLease(task, 5000)
      expect(renewed.expiresAt).toBe(5000 + 300_000)
      expect(store.eventsSince(0, 100000).filter((e) => e.type === 'axio.task.lease.heartbeat').length).toBe(1)
    } finally {
      await engine.stop?.()
      store.close?.()
    }
    // cấu hình sai ⇒ lỗi loud lúc dựng engine (đóng store để giải phóng writer lock
    // trước khi afterAll dọn temp dir, tránh EPERM trên Windows)
    const ctx2 = seedRepo('axio-r5-bad-')
    cleanup.push(ctx2.home)
    const seed2 = new BridgeStore(path.join(ctx2.home, 'bridge'))
    seed2.load()
    seed2.acquireWriter()
    seed2.append('axio.goal.accepted', { goalId: 'g1', payload: { text: 'r5 lease goal' } })
    seed2.append('axio.task.planned', {
      goalId: 'g1', taskId: 't-a',
      payload: { taskId: 't-a', name: 't-a', executor: 'axio-dispatcher', idempotencyKey: 'axio:g1:t-a', status: 'accepted', spec: { description: 'x', dispatcher: {} }, verifyChecks: [] },
    })
    seed2.close()
    const store2 = new BridgeStore(path.join(ctx2.home, 'bridge'))
    store2.load()
    store2.acquireWriter()
    try {
      expect(() => new BridgeEngine({
        store: store2,
        dshExecutor: { isAlive: () => false, dispose() {} },
        dispatcherExecutor: { available: true, async execute() { return { ok: true, stoppedBy: 'final', usedTokens: 1, turns: 1, toolCalls: 0, receipts: [] } } },
        dirs: ctx2.dirs,
        workspaceMode: 'worktree',
        log: () => {},
        maxWorkers: 1,
        env: { ...process.env, AXIO_TASK_LEASE_TTL_MS: 'abc' },
      })).toThrow(/AXIO_TASK_LEASE_TTL_MS/)
    } finally {
      store2.close()
    }
  })
})
