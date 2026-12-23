/**
 * R9 Architect/Editor Mode — zero loop surgery: spec.dispatcher.architect=true
 * chạy 1 model call THUẦN (không tools) lập kế hoạch trước khi editor tool-loop
 * bắt đầu; plan là section ARCHITECT_PLAN trong prompt editor + event durable
 * `axio.task.architect.plan`. Fail-closed: plan lỗi ⇒ run chết sớm, không
 * fallback im lặng sang editor-only.
 */

import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { BridgeStore } from '../src/store.js'
import { BridgeEngine } from '../src/engine.js'
import { DispatcherExecutor } from '../src/axio-dispatcher.js'
import { buildDispatcherSections } from '../src/prompt-sections.js'

function git(dir, args) {
  return execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}

function seedRepo(homeName) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), homeName))
  const repo = path.join(home, 'repo')
  fs.mkdirSync(repo, { recursive: true })
  git(repo, ['init'])
  fs.writeFileSync(path.join(repo, 'config.ts'), 'timeout = 3000\n')
  git(repo, ['add', '.'])
  git(repo, ['-c', 'user.name=t', '-c', 'user.email=t@example', 'commit', '-m', 'seed config'])
  return { home, repo, dirs: { workRoot: path.join(home, 'work'), dshWork: repo } }
}

const finalTurn = (text = 'xong', tokens = 10) => ({
  httpStatus: 200, id: 'm-final', message: { content: text }, usage: { total_tokens: tokens }, elapsedMs: 1,
})

function openStore(ctx, { goalId = 'g1', taskId = 't-a', spec = {} } = {}) {
  const store = new BridgeStore(path.join(ctx.home, 'bridge'))
  store.load()
  store.acquireWriter()
  if (!store.state.goals.some((g) => g.goalId === goalId)) {
    store.append('axio.goal.accepted', { goalId, payload: { text: 'r9 goal' } })
  }
  if (!store.state.tasks.some((t) => t.taskId === taskId)) {
    store.append('axio.task.planned', {
      goalId, taskId,
      payload: { taskId, name: taskId, executor: 'axio-dispatcher', idempotencyKey: `axio:${goalId}:${taskId}`, status: 'accepted',
        spec: { description: 'viết note.md', dispatcher: { architect: true }, writes: [{ path: 'note.md', content: 'plan-driven\n' }] },
        verifyChecks: [{ type: 'file-exists', path: 'note.md' }] },
    })
  }
  return store
}

describe('R9 — Architect/Editor Mode (zero loop surgery)', () => {
  it('architect bật: 1 call thuần không-tools trước editor; plan vào prompt editor + event durable', async () => {
    const ctx = seedRepo('axio-r9-arch-')
    const store = openStore(ctx)
    const calls = []
    let editorTurn = 0
    const engine = new BridgeEngine({
      store,
      dshExecutor: { isAlive: () => false, dispose() {} },
      dispatcherExecutor: new DispatcherExecutor({
        policy: { mode: 'deny', roots: [{ kind: 'workspace', root: ctx.repo }], workspaceDir: ctx.repo },
        workDir: ctx.repo,
        callModel: async (input) => {
          calls.push(input)
          if (input.tools === undefined || input.tools === null) {
            return finalTurn('1) viết note.md theo contract 2) rủi ro: none 3) xong khi file tồn tại')
          }
          editorTurn += 1
          if (editorTurn === 1) {
            return { httpStatus: 200, id: 'm-t1', message: { content: null, tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'fs_write', arguments: JSON.stringify({ file_path: 'note.md', content: 'plan-driven\n' }) } }] }, usage: { total_tokens: 30 }, elapsedMs: 1 }
          }
          return finalTurn('xong')
        },
        log: () => {},
      }),
      dirs: ctx.dirs,
      workspaceMode: 'worktree',
      log: () => {},
      maxWorkers: 1,
    })
    try {
      const task = store.getTask('t-a')
      await engine.dispatchTask(task)
      // Call #1 = architect (không tools); các call sau = editor tool-loop (có tools).
      const toolless = calls.filter((c) => c.tools === undefined || c.tools === null)
      expect(toolless.length).toBe(1)
      expect(toolless[0].messages[0].content).toContain('ARCHITECT')
      expect(calls[1].tools).toBeDefined()
      const editorSystem = calls[1].messages.find((m) => m.role === 'system')?.content ?? ''
      expect(editorSystem).toContain('ARCHITECT PLAN')
      expect(editorSystem).toContain('rủi ro: none')
      // Event durable + fold vào task.architect.
      const planEvents = store.eventsSince(0).filter((e) => e.type === 'axio.task.architect.plan')
      expect(planEvents.length).toBe(1)
      expect(planEvents[0].payload.plan).toContain('viết note.md')
      expect(task.architect?.plan).toContain('viết note.md')
    } finally {
      await engine.stop?.()
      store.close?.()
      fs.rmSync(ctx.home, { recursive: true, force: true, maxRetries: 3 })
    }
  })

  it('architect tắt (default): không call thuần nào, hành vi editor không đổi', async () => {
    const ctx = seedRepo('axio-r9-off-')
    const store = new BridgeStore(path.join(ctx.home, 'bridge'))
    store.load()
    store.acquireWriter()
    store.append('axio.goal.accepted', { goalId: 'g1', payload: { text: 'r9 off' } })
    store.append('axio.task.planned', {
      goalId: 'g1', taskId: 't-a',
      payload: { taskId: 't-a', name: 't-a', executor: 'axio-dispatcher', idempotencyKey: 'axio:g1:t-a', status: 'accepted',
        spec: { description: 'viết note.md', dispatcher: {}, writes: [{ path: 'note.md', content: 'direct\n' }] },
        verifyChecks: [{ type: 'file-exists', path: 'note.md' }] },
    })
    store.close()
    const store2 = new BridgeStore(path.join(ctx.home, 'bridge'))
    store2.load()
    store2.acquireWriter()
    const calls = []
    const engine = new BridgeEngine({
      store: store2,
      dshExecutor: { isAlive: () => false, dispose() {} },
      dispatcherExecutor: new DispatcherExecutor({
        policy: { mode: 'deny', roots: [{ kind: 'workspace', root: ctx.repo }], workspaceDir: ctx.repo },
        workDir: ctx.repo,
        callModel: async (input) => { calls.push(input); return finalTurn('xong') },
        log: () => {},
      }),
      dirs: ctx.dirs,
      workspaceMode: 'worktree',
      log: () => {},
      maxWorkers: 1,
    })
    try {
      // Loop không có tool nào để gọi (callModel trả final ngay) — chỉ chứng minh
      // KHÔNG có call thuần không-tools trước loop.
      const task = store2.getTask('t-a')
      await engine.dispatchTask(task)
      expect(calls.every((c) => c.tools !== undefined)).toBe(true)
      expect(store2.eventsSince(0).filter((e) => e.type === 'axio.task.architect.plan').length).toBe(0)
      expect(task.architect ?? null).toBeNull()
    } finally {
      await engine.stop?.()
      store2.close?.()
      fs.rmSync(ctx.home, { recursive: true, force: true, maxRetries: 3 })
    }
  })

  it('negative fail-closed: architect call lỗi ⇒ run chết sớm architect-plan-failed, KHÔNG chạy editor', async () => {
    const ctx = seedRepo('axio-r9-fail-')
    const store = openStore(ctx)
    let editorCalls = 0
    const engine = new BridgeEngine({
      store,
      dshExecutor: { isAlive: () => false, dispose() {} },
      dispatcherExecutor: new DispatcherExecutor({
        policy: { mode: 'deny', roots: [{ kind: 'workspace', root: ctx.repo }], workspaceDir: ctx.repo },
        workDir: ctx.repo,
        callModel: async (input) => {
          if (input.tools === undefined || input.tools === null) {
            return { httpStatus: 503, id: null, message: null, usage: null, elapsedMs: 1, error: 'architect model down' }
          }
          editorCalls += 1
          return finalTurn('xong')
        },
        log: () => {},
      }),
      dirs: ctx.dirs,
      workspaceMode: 'worktree',
      log: () => {},
      maxWorkers: 1,
    })
    try {
      const task = store.getTask('t-a')
      await engine.dispatchTask(task)
      expect(task.status).toBe('blocked')
      expect(task.statusReason).toContain('architect-plan-failed')
      expect(editorCalls).toBe(0)
      expect(store.eventsSince(0).filter((e) => e.type === 'axio.task.architect.plan').length).toBe(0)
    } finally {
      await engine.stop?.()
      store.close?.()
      fs.rmSync(ctx.home, { recursive: true, force: true, maxRetries: 3 })
    }
  })

  it('prompt-sections: chỉ architectPlan rỗng/không có mới ẩn section ARCHITECT_PLAN', () => {
    const base = buildDispatcherSections({ task: { spec: { writes: [] } }, swarm: null })
    expect(base.sections.some((s) => s.name === 'ARCHITECT_PLAN')).toBe(false)
    const empty = buildDispatcherSections({ task: { spec: { writes: [] } }, swarm: null, architectPlan: '   ' })
    expect(empty.sections.some((s) => s.name === 'ARCHITECT_PLAN')).toBe(false)
    const withPlan = buildDispatcherSections({ task: { spec: { writes: [] } }, swarm: null, architectPlan: 'kế hoạch' })
    expect(withPlan.sections.find((s) => s.name === 'ARCHITECT_PLAN')?.text).toContain('kế hoạch')
  })
})
