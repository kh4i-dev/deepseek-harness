/**
 * R10 Real-Repo Swarm Soak: chạy thật nhiều goal song song trên MỘT git repo
 * thật (worktree thật per task), ép xung đột ghi để mở gate answer_conflict,
 * resolve bằng merged writes, rồi kiểm chứng:
 *  - gate mở fail-closed (blocked + worktree retained), GC guard giữ worktree
 *    khi gate còn mở (R5.3), resolve đầu tiên thắng, resolve thứ 2 bị 409
 *    kèm currentHeadSeq (stale fence)
 *  - hợp nhất không mất trường (0 lost update): replanned event chứa cả 2
 *  - mọi task terminal 'done', goal verdict 'verified', eval per-run (R8):
 *    goal qua gate có đúng 2 eval (blocked → verified), goal thường đúng 1
 *  - journal durable: seq liên tục 1..N và đọc lại từ đĩa sau engine.stop
 *  - worktree thật được cấp phát và về đúng 1 (main) sau khi task xong
 */

import { describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { BridgeStore } from '../src/store.js'
import { BridgeEngine } from '../src/engine.js'

function git(dir, args) {
  return execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }).trim()
}

function seedRepo(home) {
  const repo = path.join(home, 'repo')
  fs.mkdirSync(repo, { recursive: true })
  git(repo, ['init'])
  fs.writeFileSync(path.join(repo, 'config.ts'), 'timeout = 3000\n')
  git(repo, ['add', '.'])
  git(repo, ['-c', 'user.name=t', '-c', 'user.email=t@example', 'commit', '-m', 'seed'])
  return repo
}

function planTask(goalId, taskId, writes, verifyChecks) {
  return {
    taskId, name: taskId, executor: 'axio-dispatcher', idempotencyKey: `axio:${goalId}:${taskId}`, status: 'accepted',
    spec: { description: `task ${taskId}`, dispatcher: 'axio-dispatcher', writes },
    verifyChecks,
  }
}

function worktreeCount(repo) {
  return git(repo, ['worktree', 'list', '--porcelain']).split('\n').filter((l) => l.startsWith('worktree ')).length
}

describe('R10 — Real-Repo Swarm Soak (headless, repo thật, worktree thật)', () => {
  it('4 goal × 2 task song song: gate conflict thật → guard → resolve merged → 0 lost update → verdict/eval đúng → journal nguyên vẹn → worktree về 1', async () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-soak-'))
    const repo = seedRepo(home)
    const dirs = { workRoot: path.join(home, 'work'), dshWork: repo }

    // Seed journal: 4 goals; g1 có 2 task cùng ghi config.ts (ép gate), các goal khác ghi file riêng.
    const goalIds = ['g1', 'g2', 'g3', 'g4']
    {
      const store = new BridgeStore(path.join(home, 'bridge'))
      store.load()
      store.acquireWriter()
      for (const goalId of goalIds) {
        store.append('axio.goal.accepted', { goalId, payload: { text: `soak ${goalId}` } })
        const tasks = goalId === 'g1'
          ? [
            planTask('g1', 'g1-a', [{ path: 'config.ts', content: 'timeout_ms = 5000\n' }], [{ type: 'contains', path: 'config.ts', text: 'timeout_ms = 5000' }]),
            planTask('g1', 'g1-b', [{ path: 'config.ts', content: 'retries = 3\nbackoff = true\n' }], [{ type: 'contains', path: 'config.ts', text: 'retries = 3' }]),
          ]
          : [
            planTask(goalId, `${goalId}-a`, [{ path: `${goalId}-a.txt`, content: `${goalId}-a\n` }], [{ type: 'file-exists', path: `${goalId}-a.txt` }]),
            planTask(goalId, `${goalId}-b`, [{ path: `${goalId}-b.txt`, content: `${goalId}-b\n` }], [{ type: 'file-exists', path: `${goalId}-b.txt` }]),
          ]
        for (const t of tasks) store.append('axio.task.planned', { goalId, taskId: t.taskId, payload: t })
      }
      store.close()
    }

    const store = new BridgeStore(path.join(home, 'bridge'))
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
      maxWorkers: 4,
    })

    const MERGED = 'timeout_ms = 5000\nretries = 3\nbackoff = true\n'
    try {
      // 1) g1-a chạy TRƯỚC (tuần tự) để ack config.ts của nó vào journal —
      //    điều kiện để gate mở khi g1-b settle.
      await engine.dispatchTask(store.getTask('g1-a'))
      expect(store.getTask('g1-a').status).toBe('done')

      // 2) Swarm song song 6 task còn lại của g2/g3/g4 (file riêng — không xung đột).
      await Promise.all(['g2-a', 'g2-b', 'g3-a', 'g3-b', 'g4-a', 'g4-b'].map((id) => engine.dispatchTask(store.getTask(id))))
      for (const id of ['g2-a', 'g2-b', 'g3-a', 'g3-b', 'g4-a', 'g4-b']) {
        expect(store.getTask(id).status).toBe('done')
      }

      // 3) g1-b settle sau khi sibling đã ack cùng path → gate answer_conflict mở, fail-closed.
      await engine.dispatchTask(store.getTask('g1-b'))
      const g1b = store.getTask('g1-b')
      expect(g1b.status).toBe('blocked')
      expect(g1b.gate?.status).toBe('open')
      expect(g1b.gate?.type).toBe('answer_conflict')
      expect(g1b.gate?.paths).toContain('config.ts')
      const gateEvents = store.eventsSince(0, 100000).filter((e) => e.type === 'team/gate' && e.taskId === 'g1-b' && e.payload?.status === 'open')
      expect(gateEvents.length).toBe(1)
      // Worktree của task bị gate giữ lại (retained) làm bằng chứng.
      expect(g1b.workspace?.status).toBe('retained')
      const retainedDir = g1b.workspace?.dir
      expect(fs.existsSync(retainedDir)).toBe(true)

      // 4) R5.3 GC guard: gate còn mở ⇒ KHÔNG thu hồi worktree của goal đó.
      const skipped = engine.gcRetainedWorktrees()
      expect(skipped).toBe(0)
      expect(store.eventsSince(0, 100000).some((e) => e.type === 'axio.task.workspace.gc_skipped' && e.taskId === 'g1-b')).toBe(true)
      expect(fs.existsSync(retainedDir)).toBe(true)

      // 5) Resolve với hợp nhất cả 2 trường — first-resolution-wins.
      const res = engine.resolveGate({
        gateId: g1b.gate.gateId,
        resolution: 'merge both fields into config.ts',
        writes: [{ path: 'config.ts', content: MERGED }],
      })
      expect(res.ok).toBe(true)
      // Negative: resolution thứ 2 vào cùng gate → 409 kèm currentHeadSeq (stale fence).
      const res2 = engine.resolveGate({ gateId: g1b.gate.gateId, resolution: 'again' })
      expect(res2.ok).toBe(false)
      expect(res2.status).toBe(409)
      expect(typeof res2.currentHeadSeq).toBe('number')

      // 6) 0 lost update: hợp đồng replanned phải chứa CẢ 2 trường của 2 sibling.
      const replanned = store.eventsSince(0, 100000).filter((e) => e.type === 'axio.task.side_effect.replanned' && e.taskId === 'g1-b')
      expect(replanned.length).toBeGreaterThanOrEqual(1)
      const mergedContent = replanned[0].payload.mergedContent
      expect(mergedContent).toContain('timeout_ms = 5000')
      expect(mergedContent).toContain('retries = 3')
      expect(mergedContent).toContain('backoff = true')

      // 7) Redispatch tự động sau resolve → g1-b chạy lại với hợp đồng merge → done.
      await vi.waitFor(() => {
        expect(store.getTask('g1-b').status).toBe('done')
      }, { timeout: 30_000 })

      // 8) Mọi task terminal, mọi goal verdict 'verified'.
      const tasks = store.state.tasks
      expect(tasks.length).toBe(8)
      for (const goalId of goalIds) {
        expect(store.getGoal(goalId).verdict).toBe('verified')
      }

      // 9) R8 eval per-run: goal thường đúng 1 eval; g1 qua gate đúng 2 (blocked → verified),
      //    eval cuối khớp verdict hiện hành. Tổng = 5.
      const evals = store.eventsSince(0, 100000).filter((e) => e.type === 'axio.run.eval')
      expect(evals.length).toBe(5)
      for (const goalId of goalIds) {
        const goalEvals = evals.filter((e) => e.goalId === goalId)
        expect(goalEvals.length).toBe(goalId === 'g1' ? 2 : 1)
        const last = goalEvals.at(-1)
        expect(last.payload.verdict).toBe('verified')
        expect(last.payload.tasks.total).toBe(2)
        expect(last.payload.tasks.byStatus.done).toBe(2)
      }
      const g1LastEval = evals.filter((e) => e.goalId === 'g1').at(-1)
      expect(g1LastEval.payload.gates).toBeGreaterThanOrEqual(1)

      // 10) Journal nguyên vẹn: seq liên tục 1..N trên toàn bộ event.
      const events = store.eventsSince(0, 100000)
      expect(events.length).toBeGreaterThan(0)
      events.forEach((e, i) => expect(e.seq).toBe(i + 1))
      // Worktree thật được cấp cho từng task.
      const allocs = events.filter((e) => e.type === 'axio.task.workspace.allocated')
      expect(allocs.length).toBeGreaterThanOrEqual(8)

      // 11) Sau khi mọi task done: worktree về đúng 1 (main); GC không còn gì để dọn.
      await engine.stop?.()
      const released = engine.gcRetainedWorktrees()
      expect(released).toBe(0)
      expect(worktreeCount(repo)).toBe(1)

      // 12) Journal durable trên đĩa: mở store mới (không writer) đọc lại được toàn bộ.
      store.close?.()
      const storeRe = new BridgeStore(path.join(home, 'bridge'))
      storeRe.load()
      const reEvents = storeRe.eventsSince(0, 100000)
      expect(reEvents.length).toBe(events.length)
      expect(reEvents.at(-1).seq).toBe(events.at(-1).seq)
      expect(storeRe.getGoal('g1').verdict).toBe('verified')
      expect(storeRe.getTask('g1-b').status).toBe('done')
      storeRe.close?.()
    } finally {
      await engine.stop?.()
      store.close?.()
      fs.rmSync(home, { recursive: true, force: true, maxRetries: 3 })
    }
  }, 120_000)
})
