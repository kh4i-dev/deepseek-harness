/**
 * R3 Dispatch Ledger: Task ≠ Dispatch — mỗi attempt mở một dispatch record
 * durable qua event `team/dispatch`; kết quả chỉ settle qua cửa duy nhất
 * settleAttempt; stale/giả → stale-rejected fail-closed, không ghi đè đĩa.
 */

import { describe, expect, it } from 'vitest'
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

function teamDispatchEvents(store) {
  return store.eventsSince(0).filter((event) => event.type === 'team/dispatch')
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
        async execute(task, { dispatch }) {
          seenDispatchArg = dispatch ?? null
          return { ok: true, stoppedBy: 'final', usedTokens: 5, turns: 1, toolCalls: 0, receipts: [] }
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
      const opened = events.filter((event) => event.payload.status === 'open')
      const settled = events.filter((event) => event.payload.status === 'settled')
      expect(opened).toHaveLength(1)
      expect(settled).toHaveLength(1)
      expect(opened[0].payload.dispatchId).toBe(`disp-${task.taskId}-1`)
      expect(opened[0].payload.baseRev).toBe(task.revision ?? 0)
      expect(opened[0].payload.executorKind).toBe('axio-dispatcher')
      expect(settled[0].payload.dispatchId).toBe(opened[0].payload.dispatchId)
      // Executor nhận (dispatchId, baseRev) — hợp đồng R3.
      expect(seenDispatchArg).toEqual({ dispatchId: opened[0].payload.dispatchId, baseRev: task.revision })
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
      const staleEvents = teamDispatchEvents(store).filter((e) => e.payload.status === 'stale-rejected')
      expect(staleEvents.length).toBeGreaterThanOrEqual(1)
      expect(staleEvents[0].payload.reason).toContain('disp-t1-2')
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
      const staleEvents = teamDispatchEvents(store).filter((e) => e.payload.status === 'stale-rejected' && e.payload.reason === 'unknown dispatch')
      expect(staleEvents.length).toBe(1)
      expect(task.dispatchRecord).toBeUndefined()
    } finally {
      await engine.stop?.()
      store.close?.()
      fs.rmSync(home, { recursive: true, force: true, maxRetries: 3 })
    }
  })
})
