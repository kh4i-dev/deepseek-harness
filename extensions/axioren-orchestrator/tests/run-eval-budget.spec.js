/**
 * R8: eval per-run (`axio.run.eval` — một bản eval tổng hợp durable khi goal
 * chốt verdict) + SECTION_ORDERS token budget fail-loud cho dispatcher prompt
 * (nguyên tắc 3.3: section-based prompt, never monolithic persona).
 */

import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { BridgeStore } from '../src/store.js'
import { BridgeEngine } from '../src/engine.js'
import { DispatcherExecutor } from '../src/axio-dispatcher.js'
import {
  DISPATCHER_SECTION_ORDERS,
  buildDispatcherSections,
  checkPromptTokenBudget,
  estimateTokens,
  joinSections,
} from '../src/prompt-sections.js'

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

function openStore(ctx, { goalId = 'g1', taskId = 't-a', extraSpec = {} } = {}) {
  const store = new BridgeStore(path.join(ctx.home, 'bridge'))
  store.load()
  store.acquireWriter()
  if (!store.state.goals.some((g) => g.goalId === goalId)) {
    store.append('axio.goal.accepted', { goalId, payload: { text: 'r8 goal' } })
  }
  if (!store.state.tasks.some((t) => t.taskId === taskId)) {
    store.append('axio.task.planned', {
      goalId, taskId,
      payload: { taskId, name: taskId, executor: 'axio-dispatcher', idempotencyKey: `axio:${goalId}:${taskId}`, status: 'accepted',
        spec: { description: taskId, dispatcher: 'axio-dispatcher', ...extraSpec },
        verifyChecks: extraSpec.verifyChecks ?? [] },
    })
  }
  return store
}

describe('R8 — SECTION_ORDERS token budget (dispatcher prompt)', () => {
  it('sections ghép theo order cố định; JOIN bất biến với thứ tự mảng; estimate = ceil(chars/4)', { timeout: 30_000 }, () => {
    const { sections } = buildDispatcherSections({ task: { spec: { writes: [{ path: 'a.txt', content: 'x' }] } }, swarm: null })
    expect(sections.map((s) => s.name)).toEqual(['ROLE', 'WRITE_CONTRACT', 'OUTPUT_CONTRACT'])
    const text = joinSections(sections)
    expect(text.startsWith(sections.find((s) => s.name === 'ROLE').text)).toBe(true)
    expect(text.indexOf('Hợp đồng write')).toBeGreaterThan(0)
    expect(text).toContain('file PHẢI tồn tại')
    // Swarm null ⇒ không section SWARM_POLICY; swarm có ⇒ đứng giữa contract và output.
    const withSwarm = buildDispatcherSections({ task: { spec: { writes: [] } }, swarm: {} })
    expect(withSwarm.sections.map((s) => s.name)).toEqual(['ROLE', 'WRITE_CONTRACT', 'SWARM_POLICY', 'OUTPUT_CONTRACT'])
    // Thứ tự mảng xáo trộn vẫn ghép đúng theo order.
    const shuffled = [...withSwarm.sections].reverse()
    expect(joinSections(shuffled)).toBe(joinSections(withSwarm.sections))
    expect(estimateTokens('abcdefgh')).toBe(2)
    expect(DISPATCHER_SECTION_ORDERS.ROLE).toBeLessThan(DISPATCHER_SECTION_ORDERS.WRITE_CONTRACT)
  })

  it('negative fail-closed: run vượt prompt token budget chết sớm (prompt-budget), không gọi model', { timeout: 30_000 }, async () => {
    const ctx = seedRepo('axio-r8-budget-')
    const store = openStore(ctx, {
      extraSpec: {
        // 200 write contract lines (~200 chars mỗi dòng sau slice) ⇒ system prompt
        // ~40k chars ≈ 10k tokens ≫ budget 1000 — content không bị slice hết vì
        // mỗi dòng giữ path + 200 chars content.
        writes: Array.from({ length: 200 }, (_, i) => ({ path: `file-${i}.txt`, content: `dòng ${i}: ${'x'.repeat(150)}` })),
      },
    })
    let modelCalls = 0
    const engine = new BridgeEngine({
      store,
      dshExecutor: { isAlive: () => false, dispose() {} },
      dispatcherExecutor: new DispatcherExecutor({
        policy: { mode: 'deny', roots: [{ kind: 'workspace', root: ctx.repo }], workspaceDir: ctx.repo },
        workDir: ctx.repo,
        callModel: async () => { modelCalls += 1; return { httpStatus: 200, id: 'x', message: {}, usage: null, elapsedMs: 1 } },
        promptTokenBudget: 1000,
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
      expect(task.statusReason).toContain('prompt-budget')
      expect(modelCalls).toBe(0)
      const budget = checkPromptTokenBudget(buildDispatcherSections({ task, swarm: null }).sections, 1000)
      expect(budget.ok).toBe(false)
      expect(budget.tokens).toBeGreaterThan(1000)
    } finally {
      await engine.stop?.()
      store.close?.()
      fs.rmSync(ctx.home, { recursive: true, force: true, maxRetries: 3 })
    }
  })
})

describe('R8 — eval per-run (axio.run.eval)', () => {
  it('goal chốt verdict → đúng 1 eval tổng hợp với số liệu thật; goal còn active → chưa có eval', { timeout: 30_000 }, async () => {
    const ctx = seedRepo('axio-r8-eval-')
    const store = new BridgeStore(path.join(ctx.home, 'bridge'))
    store.load()
    store.acquireWriter()
    store.append('axio.goal.accepted', { goalId: 'g1', payload: { text: 'r8 eval goal' } })
    for (const taskId of ['t-a', 't-b']) {
      store.append('axio.task.planned', {
        goalId: 'g1', taskId,
        payload: { taskId, name: taskId, executor: 'axio-dispatcher', idempotencyKey: `axio:g1:${taskId}`, status: 'accepted',
          spec: { description: taskId, dispatcher: 'axio-dispatcher', writes: [{ path: `f-${taskId}.txt`, content: `${taskId}\n` }] },
          verifyChecks: [{ type: 'file-exists', path: `f-${taskId}.txt` }] },
      })
    }
    store.close()
    const store2 = new BridgeStore(path.join(ctx.home, 'bridge'))
    store2.load()
    store2.acquireWriter()
    const engine = new BridgeEngine({
      store: store2,
      dshExecutor: { isAlive: () => false, dispose() {} },
      dispatcherExecutor: {
        available: true,
        async execute(task, { cwd }) {
          for (const w of task.spec?.writes ?? []) fs.writeFileSync(path.join(cwd, w.path), w.content)
          return { ok: true, stoppedBy: 'final', usedTokens: 5, turns: 1, toolCalls: 1, receipts: [] }
        },
      },
      dirs: ctx.dirs,
      workspaceMode: 'worktree',
      log: () => {},
      maxWorkers: 1,
    })
    try {
      const evalsBefore = store2.eventsSince(0).filter((e) => e.type === 'axio.run.eval')
      // Task A terminal trước — goal còn task B active ⇒ CHƯA có eval (negative).
      const taskA = store2.getTask('t-a')
      await engine.dispatchTask(taskA)
      expect(['done', 'blocked', 'failed']).toContain(taskA.status)
      const evalsMid = store2.eventsSince(0).filter((e) => e.type === 'axio.run.eval')
      expect(evalsMid.length).toBe(evalsBefore.length)
      // Task B terminal → goal verdict chốt → đúng 1 eval với counts thật.
      const taskB = store2.getTask('t-b')
      await engine.dispatchTask(taskB)
      await new Promise((resolve) => setTimeout(resolve, 300))
      const evalEvents = store2.eventsSince(0).filter((e) => e.type === 'axio.run.eval')
      expect(evalEvents.length).toBe(evalsMid.length + 1)
      const p = evalEvents.at(-1).payload
      expect(p.tasks.total).toBe(2)
      expect(p.verdict).toBe(store2.getGoal('g1').verdict)
      expect(['done', 'blocked', 'failed']).toContain(taskB.status)
      // Fold vào projection goal.eval.
      expect(store2.getGoal('g1').eval?.tasks?.total).toBe(2)
      expect(store2.getGoal('g1').eval?.tokensUsed).toBeGreaterThanOrEqual(0)
    } finally {
      await engine.stop?.()
      store2.close?.()
      fs.rmSync(ctx.home, { recursive: true, force: true, maxRetries: 3 })
    }
  })
})
