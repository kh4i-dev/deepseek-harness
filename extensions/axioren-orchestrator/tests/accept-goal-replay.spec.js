/**
 * Bước 2 (Pha 3a follow-up) — guard replay `acceptGoal` → `axio.task.planned` → `foldEvents`.
 * Pha 3a từng kết luận sai rằng acceptGoal không emit planned (assert test 9 tìm board theo
 * goalId seed thay vì goalId của goal mới). Thực nghiệm xác chứng: planned đã emit đủ payload
 * từ GATE 1.5 (424284e775) và replay idempotent. Suite này CHỐT GUARD chống regression:
 *  - Dương: acceptGoal → planned (executor string) → foldEvents replay đủ task/executor/status
 *    → board.summary khớp → apps.executors id string (B1/B2) → replay 2 lần không trùng task.
 *  - Âm: availability gate thiếu NIM key ⇒ task blocked ngay tại admission, replay nhất quán
 *    blocked (không fallback mù), planned vẫn đủ để rebuild.
 */
import { afterAll, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { BridgeStore, foldEvents } from '../src/store.js'
import { BridgeEngine } from '../src/engine.js'
import { buildOrchestrationProjection } from '../src/projection.js'
import { buildAppsView, buildBoardView } from '../src/orchestration-views.js'

const cleanup = []
afterAll(() => { for (const d of cleanup.splice(0)) fs.rmSync(d, { recursive: true, force: true, maxRetries: 3 }) })

function seedEngine(homeName, engineEnv = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), homeName))
  cleanup.push(home)
  const repo = path.join(home, 'repo')
  fs.mkdirSync(repo, { recursive: true })
  execFileSync('git', ['init'], { cwd: repo, stdio: ['ignore', 'pipe', 'pipe'] })
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example', 'commit', '--allow-empty', '-m', 'seed'], { cwd: repo, stdio: ['ignore', 'pipe', 'pipe'] })
  const store = new BridgeStore(path.join(home, 'bridge'))
  store.load()
  store.acquireWriter()
  const engine = new BridgeEngine({
    store,
    dshExecutor: { isAlive: () => false, dispose() {}, cliEntry: 'dsh.mjs' },
    dispatcherExecutor: { available: true, async execute() { return { ok: true, stoppedBy: 'final', usedTokens: 1, turns: 1, toolCalls: 0, receipts: [] } } },
    dirs: { workRoot: path.join(home, 'work'), dshWork: repo },
    workspaceMode: 'worktree',
    env: { AXIO_TASK_LEASE_TTL_MS: '120000', ...engineEnv },
    log: () => {},
    maxWorkers: 1,
  })
  return { home, repo, store, engine }
}

describe('acceptGoal → axio.task.planned → foldEvents replay (guard Bước 2)', () => {
  it('dương: planned đủ payload, replay giữ đủ task + executor string + board.summary khớp + idempotent', { timeout: 30_000 }, async () => {
    const { store, engine, repo } = seedEngine('axio-replay-pos-', { NENE_KEY_NVIDIA: 'test-key-not-real' })
    try {
      engine.pauseDispatch({ reason: 'test: replay guard' })
      const accepted = engine.acceptGoal({
        goalId: 'axio-goal-replay-pos',
        text: 'replay guard',
        parts: [{ name: 'note', kind: 'single-file-write', complexity: 'focused', spec: {} }],
      })
      const routed = accepted.tasks[0]
      expect(routed.executor).toBe('axio-core') // Pha 3a default executor
      const events = store.eventsSince(0)
      const planned = events.find((e) => e.type === 'axio.task.planned' && e.taskId === routed.taskId)
      expect(planned, 'acceptGoal phải emit axio.task.planned').toBeTruthy()
      expect(typeof planned.payload.executor).toBe('string') // B1: 0 React #31
      expect(planned.payload.idempotencyKey).toBe(`axio:axio-goal-replay-pos:note`)

      // Replay như restart: foldEvents trên journal — idempotent qua 2 lần fold độc lập
      const folded1 = foldEvents(events)
      const replay = foldEvents(events)
      expect(replay.tasks.length).toBe(1)
      expect(replay.tasks[0].taskId).toBe(routed.taskId)
      expect(replay.tasks[0].executor).toBe('axio-core')
      expect(replay.tasks[0].status).toBe(routed.status)
      expect(folded1.tasks.length).toBe(replay.tasks.length)
      expect(replay.goals[0].tasks).toContain(routed.taskId)

      // Projection parity B1/B2: board.summary + apps.executors id string
      const projection = buildOrchestrationProjection(events)
      const board = buildBoardView(projection, events)
      const apps = buildAppsView(projection, events)
      const boardTask = board.goals.flatMap((g) => g.tasks).find((t) => t.taskId === routed.taskId)
      expect(boardTask?.executor?.id).toBe('axio-core')
      expect(board.summary.tasks).toBe(1)
      expect(board.summary.byStatus?.[routed.status]).toBe(1)
      expect(typeof apps.executors.find((a) => a.id === 'axio-core')?.id).toBe('string')
      expect(fs.existsSync(path.join(repo, 'n.txt'))).toBe(false) // pauseDispatch: không chạy nền
    } finally {
      await engine.stop?.()
      store.close?.()
    }
  })

  it('âm: thiếu NIM key ⇒ blocked ngay tại admission, planned.executor null, replay nhất quán blocked', { timeout: 30_000 }, async () => {
    const { store, engine } = seedEngine('axio-replay-neg-')
    try {
      engine.pauseDispatch({ reason: 'test: negative availability' })
      const accepted = engine.acceptGoal({
        goalId: 'axio-goal-replay-neg',
        text: 'availability gate',
        parts: [{ name: 'note', kind: 'single-file-write', complexity: 'focused', spec: {} }],
      })
      const routed = accepted.tasks[0]
      expect(routed.executor).toBeNull() // KHÔNG fallback mù khi axio-core không khả dụng
      expect(routed.status).toBe('blocked')
      expect(routed.statusReason).toContain('axio-core')
      const events = store.eventsSince(0)
      const planned = events.find((e) => e.type === 'axio.task.planned' && e.taskId === routed.taskId)
      expect(planned, 'blocked vẫn phải emit planned để rebuild').toBeTruthy()
      expect(planned.payload.status).toBe('blocked')
      const replay = foldEvents(events)
      expect(replay.tasks.length).toBe(1)
      expect(replay.tasks[0].status).toBe('blocked')
      const projection = buildOrchestrationProjection(events)
      const board = buildBoardView(projection, events)
      expect(board.summary.blocked).toBe(1)
    } finally {
      await engine.stop?.()
      store.close?.()
    }
  })
})
