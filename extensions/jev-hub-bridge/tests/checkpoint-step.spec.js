/**
 * R7 Checkpoint-per-step: mỗi node của pipeline dispatch (settle → verify →
 * review) chốt một checkpoint durable; claim verify đọc từ journal (bootSeq
 * fence) thay vì Set in-proc — replay/resume không re-run node đã thành công.
 */

import { afterAll, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { BridgeStore } from '../src/store.js'
import { BridgeEngine } from '../src/engine.js'

const SLOW_VERIFY_MS = '300'

function git(dir, args) {
  return execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}

/** Seed repo + 2-task goal; returns { home, repo, dirs, openStore }. */
function seed(homeName, writeSpec) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), homeName))
  const repo = path.join(home, 'repo')
  fs.mkdirSync(repo, { recursive: true })
  git(repo, ['init'])
  fs.writeFileSync(path.join(repo, 'config.ts'), 'timeout = 3000\n')
  git(repo, ['add', '.'])
  git(repo, ['-c', 'user.name=t', '-c', 'user.email=t@example', 'commit', '-m', 'seed config'])
  return {
    home,
    repo,
    dirs: { workRoot: path.join(home, 'work'), dshWork: repo },
    openStore(goalId = 'g1', taskId = 't-a') {
      const store = new BridgeStore(path.join(home, 'bridge'))
      store.load()
      store.acquireWriter()
      if (!store.state.goals.some((g) => g.goalId === goalId)) {
        store.append('axio.goal.accepted', { goalId, payload: { text: 'r7 goal' } })
      }
      if (!store.state.tasks.some((t) => t.taskId === taskId)) {
        store.append('axio.task.planned', {
          goalId, taskId,
          payload: { taskId, name: taskId, executor: 'axio-dispatcher', idempotencyKey: `axio:${goalId}:${taskId}`, status: 'accepted',
            spec: { description: taskId, dispatcher: 'axio-dispatcher', ...writeSpec(taskId) },
            verifyChecks: writeSpec(taskId).verifyChecks },
        })
      }
      return store
    },
  }
}

const afterAllCleanup = []
afterAll(() => {
  for (const dir of afterAllCleanup.splice(0)) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
})

describe('R7 checkpoint-per-step', () => {
  it('negative: verify đang bay trong cùng process chặn re-entry 409 qua claim durable (không phải Set)', { timeout: 30_000 }, async () => {
    const seedCtx = seed('axio-r7-live-', (taskId) => ({
      writes: [{ path: `${taskId}.txt`, content: `${taskId}\n` }],
      verifyChecks: [{ type: 'file-exists', path: `${taskId}.txt` }],
    }))
    afterAllCleanup.push(seedCtx.home)
    // Verify chạy trực tiếp trên repo gốc (task chưa có worktree) — file phải tồn tại trước.
    fs.writeFileSync(path.join(seedCtx.repo, 't-a.txt'), 't-a\n')
    const store = seedCtx.openStore()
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
      dirs: seedCtx.dirs,
      workspaceMode: 'worktree',
      log: () => {},
      maxWorkers: 1,
    })
    try {
      const task = store.getTask('t-a')
      engine.setTask(task, 'running', 'test: worker settled, entering verify')
      process.env.AXIO_FAUX_SLOW_VERIFY_MS = SLOW_VERIFY_MS
      const first = engine.verifyTask(task)
      await expect(() => engine.verifyTask(task)).rejects.toMatchObject({ code: 'worker-not-settled', status: 409 })
      // Trong lúc verify đang bay: journal có started; fold gắn verifyInFlight.
      const started = store.eventsSince(0).filter((e) => e.type === 'axio.task.verify.started')
      expect(started.length).toBe(1)
      await first
      // Hoàn tất: claim được clear (fold axio.task.verify) — attempt kế vào được.
      expect(task.verifyInFlight ?? null).toBeNull()
      expect(task.verify?.passed).toBe(true)
      expect(store.eventsSince(0).filter((e) => e.type === 'axio.task.verify.abandoned').length).toBe(0)
    } finally {
      delete process.env.AXIO_FAUX_SLOW_VERIFY_MS
      await engine.stop?.()
      store.close?.()
    }
  })

  it('stale started từ process cũ không chặn recovery: engine mới (bootSeq mới) verify lại được', { timeout: 30_000 }, async () => {
    const seedCtx = seed('axio-r7-stale-', (taskId) => ({
      writes: [{ path: `${taskId}.txt`, content: `${taskId}\n` }],
      verifyChecks: [{ type: 'file-exists', path: `${taskId}.txt` }],
    }))
    afterAllCleanup.push(seedCtx.home)
    // Process "cũ": ghi claim started vào journal rồi "chết" (không emit finished).
    {
      const store = seedCtx.openStore()
      store.append('axio.task.verify.started', { goalId: 'g1', taskId: 't-a', payload: { attempt: 1 } })
      store.close()
    }
    // Engine mới: bootSeq = head — started cũ là stale → verifyTask không bị 409.
    fs.writeFileSync(path.join(seedCtx.repo, 't-a.txt'), 't-a\n')
    const store = seedCtx.openStore()
    const engine = new BridgeEngine({
      store,
      dshExecutor: { isAlive: () => false, dispose() {} },
      dispatcherExecutor: {
        available: true,
        async execute() { return { ok: true, stoppedBy: 'final', usedTokens: 1, turns: 1, toolCalls: 0, receipts: [] } },
      },
      dirs: seedCtx.dirs,
      workspaceMode: 'worktree',
      log: () => {},
      maxWorkers: 1,
    })
    try {
      expect(engine.bootSeq).toBeGreaterThanOrEqual(store.state.eventSeq)
      const task = store.getTask('t-a')
      engine.setTask(task, 'running', 'test: recovery entering verify')
      await engine.verifyTask(task)
      expect(task.verify?.passed).toBe(true)
      const started = store.eventsSince(0).filter((e) => e.type === 'axio.task.verify.started')
      expect(started.length).toBe(2)
      expect(task.verifyInFlight ?? null).toBeNull()
    } finally {
      await engine.stop?.()
      store.close?.()
    }
  })

  it('checkpoint-per-step: settle → verify → review đều chốt axio.task.checkpoint khi autoCheckpoint bật', { timeout: 30_000 }, async () => {
    const seedCtx = seed('axio-r7-cp-', (taskId) => ({
      writes: [{ path: `${taskId}.txt`, content: `${taskId}\n` }],
      verifyChecks: [{ type: 'file-exists', path: `${taskId}.txt` }],
    }))
    afterAllCleanup.push(seedCtx.home)
    const store = seedCtx.openStore()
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
      dirs: seedCtx.dirs,
      workspaceMode: 'worktree',
      log: () => {},
      maxWorkers: 1,
      autoCheckpoint: true,
    })
    try {
      const task = store.getTask('t-a')
      await engine.dispatchTask(task)
      expect(task.status).toBe('done')
      const cps = store.eventsSince(0).filter((e) => e.type === 'axio.task.checkpoint' && e.taskId === 't-a')
      const messages = cps.map((e) => e.payload?.message ?? '')
      expect(cps.length).toBeGreaterThanOrEqual(3)
      expect(messages.some((m) => m.includes('dispatcher attempt'))).toBe(true)
      expect(messages.some((m) => m.includes('verify attempt'))).toBe(true)
      expect(messages.some((m) => m.includes('review approved'))).toBe(true)
      // Checkpoint durable + git ref: mỗi entry có sha thật trong worktree.
      for (const entry of task.checkpoints) expect(entry.sha).toMatch(/^[0-9a-f]{7,40}$/)
    } finally {
      await engine.stop?.()
      store.close?.()
    }
  })
})
