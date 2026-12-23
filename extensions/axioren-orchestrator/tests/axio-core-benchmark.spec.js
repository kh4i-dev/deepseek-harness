/**
 * Pha 2 — A/B Benchmark Full-Payload (Mục C): cùng 1 tác vụ 4 bước THẬT
 * (sửa file → node --check cú pháp → chạy test → xác minh đầu ra) so sánh FULL REQUEST PAYLOAD:
 *  - Standard (kiểu dsh-agent-loop/dispatcher): system prompt thật (buildDispatcherSections)
 *    + TOÀN BỘ tool schema thật của harness (dispatcherToolSchemas) × số lượt LLM mỗi bước.
 *  - axio-core direct + run_plan: Freehand prompt + đúng 3 primitive schema.
 *  - axio-core orchestrated + SavedPlan memo hit (lượt 1 và lượt 2 tái sử dụng).
 * Bảng 6 chỉ số: fullStaticPrefixTokens, toolCount, llmCalls, skippedLlmCalls, totalTokens, elapsedMs.
 */
import { afterAll, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { BridgeStore } from '../src/store.js'
import { BridgeEngine } from '../src/engine.js'
import { createAxioCoreAdapter } from '../src/dispatcher/axio-core-adapter.js'
import { buildDispatcherSections, joinSections } from '../src/prompt-sections.js'
import { dispatcherToolSchemas } from '../src/axio-dispatcher.js'
import { activeToolSchemas, buildSystemPrompt, estimateTokens } from '../../../axio-core/index.js'

const cleanup = []
afterAll(() => { for (const d of cleanup.splice(0)) fs.rmSync(d, { recursive: true, force: true, maxRetries: 3 }) })

const tc = (id, name, args) => ({ id, function: { name, arguments: JSON.stringify(args) } })

function stubProvider(script) {
  let i = 0
  return {
    model: 'stub-bench',
    async complete() {
      const s = script[Math.min(i, script.length - 1)]
      i += 1
      return {
        text: s.text ?? '',
        assistantMessage: { role: 'assistant', content: s.text ?? null, tool_calls: s.toolCalls ?? [] },
        toolCalls: s.toolCalls ?? [],
        usage: s.usage ?? { total_tokens: s.tokens, costUsd: s.tokens / 1_000_000 },
      }
    },
  }
}

function git(dir, args) {
  return execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}

function seedEngine(homeName, spec = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), homeName))
  cleanup.push(home)
  const repo = path.join(home, 'repo')
  fs.mkdirSync(repo, { recursive: true })
  git(repo, ['init'])
  git(repo, ['-c', 'user.name=t', '-c', 'user.email=t@example', 'commit', '--allow-empty', '-m', 'seed'])
  const store = new BridgeStore(path.join(home, 'bridge'))
  store.load()
  store.acquireWriter()
  const goalId = 'g-bench'
  const taskId = 't-bench'
  store.append('axio.goal.accepted', { goalId, payload: { text: 'bench' } })
  store.append('axio.task.planned', {
    goalId, taskId,
    payload: { taskId, name: taskId, executor: 'axio-core', idempotencyKey: `axio:${goalId}:${taskId}`, status: 'accepted', spec: { description: 'bench task', ...spec }, verifyChecks: [] },
  })
  const engine = new BridgeEngine({
    store,
    dshExecutor: { isAlive: () => false, dispose() {} },
    dispatcherExecutor: { available: true, async execute() { return { ok: true, stoppedBy: 'final', usedTokens: 1, turns: 1, toolCalls: 0, receipts: [] } } },
    dirs: { workRoot: path.join(home, 'work'), dshWork: repo },
    workspaceMode: 'worktree',
    env: {},
    log: () => {},
    maxWorkers: 1,
  })
  return { home, repo, store, engine, taskId, goalId }
}

// Tác vụ 4 bước THẬT: sửa file → kiểm tra cú pháp → chạy test → xác minh đầu ra.
function realSteps() {
  return [
    { id: 's1', cmd: `node -e "require('fs').writeFileSync('app.js','module.exports=()=>42\\n')"`, check: { type: 'exit0' } },
    { id: 's2', cmd: `node --check app.js`, check: { type: 'exit0' } },
    { id: 's3', cmd: `node -e "process.stdout.write('VAL='+require('./app.js')())"`, check: { type: 'stdout_regex', pattern: 'VAL=42' } },
    { id: 's4', cmd: `node -e "if(require('./app.js')()!==42)process.exit(1)"`, check: { type: 'exit0' } },
  ]
}

describe('Pha 2 A/B Benchmark Full-Payload', () => {
  it('so sánh 6 chỉ số: Standard full-schema vs axio-core direct vs orchestrated memo hit', { timeout: 90_000 }, async () => {
    // ---------- Baseline Standard: prompt thật + toàn bộ tool schema thật của harness ----------
    const harnessSchemas = dispatcherToolSchemas({ swarm: true })
    const harnessPrompt = joinSections(buildDispatcherSections({ task: { spec: { writes: [{ path: 'app.js' }] } }, swarm: { members: [] } }).sections)
    const standardPrefix = estimateTokens(harnessPrompt) + estimateTokens(JSON.stringify(harnessSchemas))
    const standard = { fullStaticPrefixTokens: standardPrefix, toolCount: harnessSchemas.length, llmCalls: 0, skippedLlmCalls: 0, totalTokens: 0, elapsedMs: 0 }
    {
      const work = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-std-'))
      cleanup.push(work)
      const t0 = Date.now()
      // vòng lặp Standard: mỗi bước 1 LLM call (stub) + chạy lệnh thật qua spawn
      for (const step of realSteps()) {
        standard.llmCalls += 1
        standard.totalTokens += standardPrefix + 50
        const r = spawnSync(step.cmd, { cwd: work, shell: true, encoding: 'utf8', windowsHide: true })
        if (r.status !== 0) throw new Error(`standard step ${step.id} fail: ${String(r.stderr).slice(0, 200)}`)
      }
      standard.llmCalls += 1 // lượt kết thúc
      standard.totalTokens += standardPrefix + 10
      standard.elapsedMs = Date.now() - t0
    }

    // ---------- Candidate 1: axio-core direct + run_plan ----------
    const { store, engine, taskId } = seedEngine('axio-bench-', { runPlanId: 'bench-plan', axioMode: 'direct' })
    try {
      const axioSchemas = activeToolSchemas()
      const axioPrefix = estimateTokens(buildSystemPrompt({ cwd: os.tmpdir(), maxTimeoutMs: 300_000 })) + estimateTokens(JSON.stringify(axioSchemas))
      const work = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-direct-'))
      cleanup.push(work)
      const provider = stubProvider([
        { toolCalls: [tc('c1', 'run_plan', { planId: 'bench-plan', steps: realSteps() })], tokens: axioPrefix + 60 },
        { text: 'done', tokens: axioPrefix + 10 },
      ])
      engine.axioCore = createAxioCoreAdapter({ engine, provider, env: {} })
      const task = store.getTask(taskId)
      const direct = await engine.axioCore.execute(task, { runId: 'run-bench-direct', cwd: work, mode: 'direct', stubProvider: provider, spawnImpl: spawn })
      expect(direct.ok).toBe(true)
      const candidate1 = {
        fullStaticPrefixTokens: axioPrefix,
        toolCount: axioSchemas.length,
        llmCalls: direct.stats.llmCalls,
        skippedLlmCalls: direct.stats.skippedLlmCalls,
        totalTokens: direct.stats.tokensUsed,
        elapsedMs: direct.elapsedMs,
      }

      // ---------- Candidate 2: orchestrated + SavedPlan memo hit (lượt 1 và lượt 2) ----------
      const task2 = store.getTask(taskId)
      task2.spec.memoKey = 'bench-memo-orch'
      store.upsertTask(task2)
      const orchWork = engine.ensureTaskWorkspace(runningTaskOf(engine, store, taskId))
      const provider2 = stubProvider([
        { toolCalls: [tc('c1', 'run_plan', { planId: 'bench-plan-orch', memoKey: 'bench-memo-orch', steps: realSteps() })], tokens: axioPrefix + 60 },
        { text: 'done lượt 1', tokens: axioPrefix + 10 },
      ])
      const run1 = await engine.axioCore.execute(task2, { runId: 'run-bench-orch-1', cwd: orchWork, mode: 'orchestrated', stubProvider: provider2, spawnImpl: spawn })
      expect(run1.ok).toBe(true)
      const provider3 = stubProvider([
        { toolCalls: [tc('c1', 'run_plan', { planId: 'bench-plan-orch', memoKey: 'bench-memo-orch', steps: realSteps() })], tokens: axioPrefix + 60 },
        { text: 'done lượt 2 (memo)', tokens: axioPrefix + 10 },
      ])
      // Lượt 2 = PRE-HIT (runId KHÁC lượt 1): memoKey trong spec ⇒ runLoop auto-hit SavedPlan kho
      // chung .axio/plans/ TRƯỚC vòng LLM (llmCalls=0), re-verify tất định cả 4 bước trên worktree.
      const run2 = await engine.axioCore.execute(task2, { runId: 'run-bench-orch-2', cwd: orchWork, mode: 'orchestrated', stubProvider: provider3, spawnImpl: spawn })
      expect(run2.ok).toBe(true)
      expect(run2.stats.planHits).toBeGreaterThanOrEqual(1) // auto-hit SavedPlan ghi ở lượt 1
      expect(run2.stats.llmCalls).toBe(0) // pre-hit: 0 lượt LLM
      const events2 = store.eventsSince(0)
      expect(events2.some((e) => e.type === 'axio.core.plan.memo.hit')).toBe(true)
      expect(fs.existsSync(path.join(orchWork, 'app.js'))).toBe(true) // steps re-verified thật trên worktree
      const candidate2 = {
        run1: { fullStaticPrefixTokens: axioPrefix, toolCount: axioSchemas.length, llmCalls: run1.stats.llmCalls, skippedLlmCalls: run1.stats.skippedLlmCalls, totalTokens: run1.stats.tokensUsed, elapsedMs: run1.elapsedMs },
        run2: { fullStaticPrefixTokens: axioPrefix, toolCount: axioSchemas.length, llmCalls: run2.stats.llmCalls, skippedLlmCalls: run2.stats.skippedLlmCalls, totalTokens: run2.stats.tokensUsed, elapsedMs: run2.elapsedMs, planHits: run2.stats.planHits },
      }
      expect(run2.stats.planHits).toBeGreaterThanOrEqual(1)

      // ---------- Bảng 6 chỉ số (ghi file báo cáo cho stop-gate vì vitest nuốt console.log) ----------
      const lines = [
        'A/B Full-Payload (task 4 bước thật: edit → node --check → run test → verify):',
        '| executor                         | prefixTok | tool | llm | skip | totalTok | ms     |',
        '|----------------------------------|-----------|------|-----|------|----------|--------|',
        `| Standard (full harness schema)   | ${String(standard.fullStaticPrefixTokens).padStart(9)} | ${String(standard.toolCount).padStart(4)} | ${String(standard.llmCalls).padStart(3)} | ${String(standard.skippedLlmCalls).padStart(4)} | ${String(standard.totalTokens).padStart(8)} | ${String(standard.elapsedMs).padStart(6)} |`,
        `| axio-core direct + run_plan      | ${String(candidate1.fullStaticPrefixTokens).padStart(9)} | ${String(candidate1.toolCount).padStart(4)} | ${String(candidate1.llmCalls).padStart(3)} | ${String(candidate1.skippedLlmCalls).padStart(4)} | ${String(candidate1.totalTokens).padStart(8)} | ${String(candidate1.elapsedMs).padStart(6)} |`,
        `| axio-core orchestrated lượt 1    | ${String(candidate2.run1.fullStaticPrefixTokens).padStart(9)} | ${String(candidate2.run1.toolCount).padStart(4)} | ${String(candidate2.run1.llmCalls).padStart(3)} | ${String(candidate2.run1.skippedLlmCalls).padStart(4)} | ${String(candidate2.run1.totalTokens).padStart(8)} | ${String(candidate2.run1.elapsedMs).padStart(6)} |`,
        `| axio-core orchestrated lượt 2 (memo-hit) | ${String(candidate2.run2.fullStaticPrefixTokens).padStart(9)} | ${String(candidate2.run2.toolCount).padStart(4)} | ${String(candidate2.run2.llmCalls).padStart(3)} | ${String(candidate2.run2.skippedLlmCalls).padStart(4)} | ${String(candidate2.run2.totalTokens).padStart(8)} | ${String(candidate2.run2.elapsedMs).padStart(6)} |`,
        '',
      ]
      fs.writeFileSync(path.join(os.tmpdir(), 'axio-benchmark-report.txt'), lines.join('\n'), 'utf8')
      process.stdout.write('\n' + lines.join('\n') + '\n')

      expect(candidate1.toolCount).toBe(3)
      expect(candidate1.toolCount).toBeLessThan(standard.toolCount)
      expect(candidate1.llmCalls).toBeLessThan(standard.llmCalls)
      expect(candidate1.skippedLlmCalls).toBe(3)
      expect(candidate1.totalTokens).toBeLessThan(standard.totalTokens)
      expect(engine.timers.length).toBe(0)
    } finally {
      await engine.stop?.()
      store.close?.()
    }
  })
})

function runningTaskOf(engine, store, taskId) {
  const task = store.getTask(taskId)
  task.status = 'accepted'
  engine.setTask(task, 'running', 'bench')
  task.attempts = 1
  task.lease = { owner: store.state.instanceId, pid: process.pid, acquiredAt: Date.now(), expiresAt: Date.now() + engine.taskLeaseTtlMs, heartbeatAt: new Date().toISOString() }
  store.upsertTask(task)
  return task
}
