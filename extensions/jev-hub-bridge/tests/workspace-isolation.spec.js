/**
 * P2: worktree-mode dispatch phải cấp một git worktree THẬT theo task và chạy
 * vòng dispatcher trong đó — không phải workspace shared mặc định. RED trên
 * code chưa allocated (đã chứng minh 3 lần chạy runtime), GREEN sau vá.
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
  store.append('axio.goal.accepted', { goalId: 'g1', payload: { text: 'worktree goal' } })
  store.append('axio.task.planned', {
    goalId: 'g1',
    taskId,
    payload: {
      taskId,
      name: 'wt-task',
      executor: 'axio-dispatcher',
      idempotencyKey: `axio:g1:wt`,
      status: 'accepted',
      spec: { description: 'edit config', writes: [{ path: 'config.ts', content: 'next' }] },
    },
  })
  store.close()
  store = new BridgeStore(home)
  store.load()
  store.acquireWriter()
  return store
}

describe('worktree-mode dispatch (P2)', () => {
  // Worktree thật + vòng dispatcher (git init/commit/worktree allocate) chạy song song
  // với 13 file khác trên host Windows ⇒ cần ngân sách lane 30s, không phải mặc định 5s.
  it('allocates a real git worktree and runs the dispatcher loop in it', { timeout: 30_000 }, async () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-wt-'))
    const repo = path.join(home, 'repo')
    fs.mkdirSync(repo, { recursive: true })
    git(repo, ['init'])
    git(repo, ['-c', 'user.name=t', '-c', 'user.email=t@example', 'commit', '--allow-empty', '-m', 'init'])
    fs.writeFileSync(path.join(repo, 'config.ts'), 'timeout = 3000\n')
    git(repo, ['add', '.'])
    git(repo, ['-c', 'user.name=t', '-c', 'user.email=t@example', 'commit', '-m', 'seed'])

    const dirs = { workRoot: path.join(home, 'work'), dshWork: repo }
    const store = seedStore(path.join(home, 'bridge'), 't1')
    let seenCwd = null
    const engine = new BridgeEngine({
      store,
      dshExecutor: { isAlive: () => false, dispose() {} },
      dispatcherExecutor: {
        available: true,
        loopOwnerName: 'test-dispatcher',
        async execute(task, { cwd }) {
          seenCwd = cwd
          fs.writeFileSync(path.join(cwd, 'config.ts'), 'timeout = 7000\n')
          return { ok: true, stoppedBy: 'final', usedTokens: 10, turns: 1, toolCalls: 1, receipts: [] }
        },
      },
      dirs,
      workspaceMode: 'worktree',
      log: () => {},
      maxWorkers: 1,
    })
    try {
      const task = store.getTask('t1')
      await engine.dispatchTask(task)

      const allocated = store.eventsSince(0).filter((event) => event.type === 'axio.task.workspace.allocated')
      expect(allocated).toHaveLength(1)
      const { dir, branch } = allocated[0].payload
      expect(String(branch).startsWith('axio-')).toBe(true)
      expect(fs.existsSync(dir)).toBe(true)
      expect(
        seenCwd !== null && path.resolve(seenCwd).replace(/\\/g, '/').toLowerCase() === path.resolve(dir).replace(/\\/g, '/').toLowerCase(),
        `dispatcher loop cwd must be the worktree dir, got ${seenCwd}`,
      ).toBe(true)
      const list = git(repo, ['worktree', 'list', '--porcelain']).toLowerCase().replace(/\\/g, '/')
      // So khớp theo tên thư mục worktree (duy nhất theo taskId+stamp): Windows
      // temp 8.3 short-path (MYPC~1) làm so khớp path đầy đủ bất định.
      expect(list.includes(`/worktrees/${path.basename(dir)}`)).toBe(true)
    } finally {
      await engine.stop?.()
      store.close?.()
      fs.rmSync(home, { recursive: true, force: true, maxRetries: 3 })
    }
  })

  it('R2 negative: an auto-workspace goal on a non-git dir is blocked fail-loud and never downgrades the engine mode', async () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-wt-'))
    const repo = path.join(home, 'repo')
    fs.mkdirSync(repo, { recursive: true })
    git(repo, ['init'])
    git(repo, ['-c', 'user.name=t', '-c', 'user.email=t@example', 'commit', '--allow-empty', '-m', 'init'])
    const nonGit = path.join(home, 'plain')
    fs.mkdirSync(nonGit, { recursive: true })

    const dirs = { workRoot: path.join(home, 'work'), dshWork: repo }
    const store = seedStore(path.join(home, 'bridge'), 't1')
    const engine = new BridgeEngine({
      store,
      dshExecutor: { isAlive: () => false, dispose() {} },
      dispatcherExecutor: { available: true, async execute() { return { ok: true, stoppedBy: 'final', usedTokens: 1, turns: 1, toolCalls: 0, receipts: [] } } },
      dirs,
      workspaceMode: 'worktree',
      log: () => {},
      maxWorkers: 1,
    })
    try {
      // UI goal trỏ workspace non-git KHÔNG khai mode ('auto'): mode launcher
      // phải được giữ — trước vá, setProject hạ engine về shared âm thầm.
      const set = engine.setProject({ dir: nonGit })
      expect(set.ok).toBe(true)
      expect(engine.workspaceMode).toBe('worktree')

      // Dispatch task trên workspace non-git ở mode worktree → allocator
      // fail-loud NOT_A_GIT → task blocked có lý do, không âm thầm chạy shared.
      const task = store.getTask('t1')
      await engine.dispatchTask(task)
      const blocked = store.getTask('t1')
      expect(['blocked', 'failed']).toContain(blocked.status)
      expect(String(blocked.statusReason ?? '') + JSON.stringify(blocked.workspaceError ?? {})).toContain('WORKSPACE_NOT_GIT')
      expect(engine.workspaceMode).toBe('worktree')
    } finally {
      await engine.stop?.()
      store.close?.()
      fs.rmSync(home, { recursive: true, force: true, maxRetries: 3 })
    }
  })

  it('R1: a failed task retains its worktree with a label until GC releases it', async () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-wt-'))
    const repo = path.join(home, 'repo')
    fs.mkdirSync(repo, { recursive: true })
    git(repo, ['init'])
    git(repo, ['-c', 'user.name=t', '-c', 'user.email=t@example', 'commit', '--allow-empty', '-m', 'init'])
    const dirs = { workRoot: path.join(home, 'work'), dshWork: repo }
    const store = seedStore(path.join(home, 'bridge'), 't1')
    const engine = new BridgeEngine({
      store,
      dshExecutor: { isAlive: () => false, dispose() {} },
      dispatcherExecutor: {
        available: true,
        async execute() {
          // Worker lỗi giữa chừng: không ghi file, không hoàn tất vòng.
          return { ok: false, stoppedBy: 'error', error: 'worker crashed', usedTokens: null, turns: 1, toolCalls: 0, receipts: [] }
        },
      },
      dirs,
      workspaceMode: 'worktree',
      log: () => {},
      maxWorkers: 1,
    })
    try {
      const task = store.getTask('t1')
      await engine.dispatchTask(task)
      // Đợi repair loop chấm dứt (maxAttempts) trước khi stop — tránh tracked
      // rejection đuổi theo store đã đóng.
      await vi.waitFor(() => {
        expect(['blocked', 'failed']).toContain(store.getTask('t1').status)
      }, { timeout: 20_000 })

      const retained = store.eventsSince(0).filter((event) => event.type === 'axio.task.workspace.retained')
      expect(retained.length).toBeGreaterThanOrEqual(1)
      const dir = retained[0].payload.dir
      expect(fs.existsSync(dir)).toBe(true)
      expect(store.getTask('t1').workspace.status).toBe('retained')

      // GC của operator: release mọi retained worktree.
      const released = engine.gcRetainedWorktrees()
      expect(released).toBeGreaterThanOrEqual(1)
      expect(fs.existsSync(dir)).toBe(false)
      const list = git(repo, ['worktree', 'list', '--porcelain']).toLowerCase().replace(/\\/g, '/')
      expect(list.includes(`/worktrees/${path.basename(dir)}`)).toBe(false)
    } finally {
      await engine.stop?.()
      store.close?.()
      fs.rmSync(home, { recursive: true, force: true, maxRetries: 3 })
    }
  })
})
