/**
 * Freehand follow-up (2 mục được duyệt):
 *  1) Model chọn timeoutMs cho từng cli_run nhưng bridge chặn ở hard-cap
 *     AXIO_TOOL_TIMEOUT_MAX_MS — vượt cap ⇒ fail-closed TRƯỚC khi spawn/consume
 *     grant (không process nào chạy). Mặc định giữ nguyên 30s.
 *  2) Telemetry per-turn: elapsedMs từng receipt + turnTelemetry (modelElapsedMs,
 *     usage, toolCalls, toolElapsedMs) đi vào event durable axio.dispatcher.run.
 */

import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { createCliAdapter } from '../src/dispatcher/adapters.js'
import { resolveToolTimeoutMs, DEFAULT_TOOL_TIMEOUT_MS, DEFAULT_TOOL_TIMEOUT_MAX_MS } from '../src/dispatcher/cli-capability.js'
import { BridgeStore } from '../src/store.js'
import { BridgeEngine } from '../src/engine.js'
import { DispatcherExecutor } from '../src/axio-dispatcher.js'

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

const nodeIdentity = () => ({
  path: fs.realpathSync.native(process.execPath),
  sha256: createHash('sha256').update(fs.readFileSync(process.execPath)).digest('hex'),
})

function fullAccessCli(root, extra = {}) {
  const actions = []
  const grants = []
  const cli = createCliAdapter({
    executionMode: 'full-access',
    allowlist: [nodeIdentity()],
    workspaceDir: root,
    grantHome: path.join(root, 'grants'),
    audit: (e) => actions.push(e),
    authorizeFullAccess: async (req) => {
      grants.push(req)
      return { id: `g${grants.length}`, owner: 'test-owner', expiresAt: Date.now() + 30_000, commandSha256: req.commandSha256 }
    },
    ...extra,
  })
  return { cli, actions, grants }
}

describe('Freehand #1 — model chọn timeoutMs, bridge hard-cap fail-closed', () => {
  it('resolveToolTimeoutMs: thiếu ⇒ default; hợp lệ ⇒ pass; sai kiểu/âm/NaN/Infinity/thập phân ⇒ invalid-timeout kèm cap trong thông điệp; vượt cap ⇒ timeout-over-cap kèm cap', () => {
    expect(resolveToolTimeoutMs({}, {})).toEqual({ ok: true, timeoutMs: DEFAULT_TOOL_TIMEOUT_MS })
    expect(resolveToolTimeoutMs({ timeoutMs: 5000 }, { maxTimeoutMs: 60_000 })).toEqual({ ok: true, timeoutMs: 5000 })
    // Biên bị chặn chặt: 0, âm, thập phân, NaN, ±Infinity, chuỗi, boolean.
    for (const bad of [0, -5, 1.5, NaN, Infinity, -Infinity, 'abc', '5000', true, null]) {
      if (bad === null) continue // null = không truyền ⇒ default (đã cover ở trên)
      const r = resolveToolTimeoutMs({ timeoutMs: bad }, { maxTimeoutMs: 60_000 })
      expect(r.ok).toBe(false)
      expect(r.code).toBe('invalid-timeout')
      // Tự khám phá: model đọc được giá trị cap thật trong thông điệp lỗi, không phải đoán mò.
      expect(r.error).toContain('60000')
      expect(r.maxTimeoutMs).toBe(60_000)
    }
    const over = resolveToolTimeoutMs({ timeoutMs: 60_001 }, { maxTimeoutMs: 60_000 })
    expect(over.ok).toBe(false)
    expect(over.code).toBe('timeout-over-cap')
    expect(over.maxTimeoutMs).toBe(60_000)
    expect(over.requestedTimeoutMs).toBe(60_001)
    expect(over.error).toContain('60000')
    expect(over.error).toContain('60001')
  })

  it('vượt cap: trả timeout-over-cap TRƯỚC khi consume grant và spawn — không process nào chạy', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-cap-'))
    try {
      const { cli, actions, grants } = fullAccessCli(root)
      const res = await cli.execute({ name: 'cli_run' }, { command: [process.execPath, '-e', 'console.log(1)'], cwd: root, timeoutMs: DEFAULT_TOOL_TIMEOUT_MAX_MS + 1 })
      expect(res.ok).toBe(false)
      expect(res.code).toBe('timeout-over-cap')
      expect(res.maxTimeoutMs).toBe(DEFAULT_TOOL_TIMEOUT_MAX_MS)
      // Thông điệp lỗi phải nói rõ cap hiện hành để model tự điều chỉnh, không đoán giảm dần.
      expect(res.error).toContain(String(DEFAULT_TOOL_TIMEOUT_MAX_MS))
      // Fail-closed: grant CHƯA bị consume, audit chưa ghi privileged.*, không spawn.
      expect(grants.length).toBe(0)
      expect(actions.some((e) => e.type?.startsWith('privileged.'))).toBe(false)
      expect(fs.existsSync(path.join(root, 'grants'))).toBe(false)
    } finally {
      fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 })
    }
  })

  it('timeoutMs hợp lệ được áp dụng thật (process bị kill đúng mốc model chọn) và ghi vào result/audit', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-cap-'))
    try {
      const { cli, actions } = fullAccessCli(root)
      const res = await cli.execute({ name: 'cli_run' }, { command: [process.execPath, '-e', 'setTimeout(() => {}, 60000)'], cwd: root, timeoutMs: 400 })
      expect(res.ok).toBe(false)
      expect(res.result.timedOut).toBe(true)
      expect(res.result.timeoutMs).toBe(400)
      // Telemetry phản hồi cho model: tool result mang elapsedMs thật (~400ms) để model
      // thấy độ trễ của chính lệnh mình ở ngay lượt kế tiếp, không cần đọc journal.
      expect(typeof res.result.elapsedMs).toBe('number')
      expect(res.result.elapsedMs).toBeGreaterThanOrEqual(350)
      expect(res.result.elapsedMs).toBeLessThan(20_000)
      expect(actions.find((e) => e.type === 'privileged.authorized')?.timeoutMs).toBe(400)
    } finally {
      fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 })
    }
  })

  it('không truyền timeoutMs ⇒ giữ nguyên mặc định 30s (hành vi cũ không đổi)', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-cap-'))
    try {
      const { cli } = fullAccessCli(root)
      const res = await cli.execute({ name: 'cli_run' }, { command: [process.execPath, '-e', "console.log('ok')"], cwd: root })
      expect(res.ok).toBe(true)
      expect(res.result.timeoutMs).toBe(DEFAULT_TOOL_TIMEOUT_MS)
      expect(typeof res.result.elapsedMs).toBe('number')
      expect(res.result.elapsedMs).toBeGreaterThanOrEqual(0)
    } finally {
      fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 })
    }
  })

  it('hard-cap đọc từ AXIO_TOOL_TIMEOUT_MAX_MS; cấu hình sai ⇒ lỗi ngay lúc dựng adapter (fail loud)', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-cap-'))
    const prev = process.env.AXIO_TOOL_TIMEOUT_MAX_MS
    try {
      process.env.AXIO_TOOL_TIMEOUT_MAX_MS = '1000'
      const { cli } = fullAccessCli(root)
      const res = await cli.execute({ name: 'cli_run' }, { command: [process.execPath, '-e', '1'], cwd: root, timeoutMs: 2000 })
      expect(res.ok).toBe(false)
      expect(res.code).toBe('timeout-over-cap')
      expect(res.maxTimeoutMs).toBe(1000)

      process.env.AXIO_TOOL_TIMEOUT_MAX_MS = 'abc'
      expect(() => fullAccessCli(root)).toThrow(/AXIO_TOOL_TIMEOUT_MAX_MS/)
      expect(() => fullAccessCli(root, { maxTimeoutMs: -1 })).toThrow(/maxTimeoutMs/)
    } finally {
      if (prev === undefined) delete process.env.AXIO_TOOL_TIMEOUT_MAX_MS
      else process.env.AXIO_TOOL_TIMEOUT_MAX_MS = prev
      fs.rmSync(root, { recursive: true, force: true, maxRetries: 3 })
    }
  })
})

describe('Freehand #3 — ranh giới với cơ chế khóa/giám sát (lease) của bridge', () => {
  it('task axio-dispatcher đang chạy KHÔNG bị tick() gắn cờ treo/thu hồi kể cả khi lease (120s) đã hết hạn — cli_run hợp lệ tới 300s an toàn', async () => {
    const ctx = seedRepo('axio-lease-')
    const store = new BridgeStore(path.join(ctx.home, 'bridge'))
    store.load()
    store.acquireWriter()
    store.append('axio.goal.accepted', { goalId: 'g1', payload: { text: 'lease goal' } })
    store.append('axio.task.planned', {
      goalId: 'g1', taskId: 't-a',
      payload: { taskId: 't-a', name: 't-a', executor: 'axio-dispatcher', idempotencyKey: 'axio:g1:t-a', status: 'accepted',
        spec: { description: 'build lâu', dispatcher: {}, writes: [{ path: 'out.txt', content: 'x\n' }] },
        verifyChecks: [{ type: 'file-exists', path: 'out.txt' }] },
    })
    store.close()

    const store2 = new BridgeStore(path.join(ctx.home, 'bridge'))
    store2.load()
    store2.acquireWriter()
    const engine = new BridgeEngine({
      store: store2,
      dshExecutor: { isAlive: () => false, dispose() {} },
      dispatcherExecutor: { available: true, async execute() { return { ok: true, stoppedBy: 'final', usedTokens: 1, turns: 1, toolCalls: 0, receipts: [] } } },
      dirs: ctx.dirs,
      workspaceMode: 'worktree',
      log: () => {},
      maxWorkers: 1,
    })
    try {
      const task = store2.getTask('t-a')
      engine.setTask(task, 'running', 'test: dispatcher loop đang chạy')
      // Giả lập lease của engine (120s) đã HẾT HẠN nhưng process vẫn chạy hợp lệ.
      task.lease = { owner: store2.state.instanceId, pid: process.pid, acquiredAt: Date.now() - 300_000, expiresAt: Date.now() - 180_000 }
      store2.upsertTask(task)
      await engine.tick()
      const after = store2.getTask('t-a')
      // tick() chỉ kiểm pid của dsh-agent-loop; dispatcher in-process không bị đụng tới
      // khi lease hết hạn — không interrupted, không quarantine, không thu hồi.
      expect(after.status).toBe('running')
      const events = store2.eventsSince(0, 100000)
      expect(events.some((e) => e.type === 'axio.workspace.quarantined' && e.taskId === 't-a')).toBe(false)
      expect(events.some((e) => e.type === 'axio.task.interrupted' && e.taskId === 't-a')).toBe(false)
      expect(events.some((e) => e.type === 'axio.task.workspace.released' && e.taskId === 't-a')).toBe(false)
    } finally {
      await engine.stop?.()
      store2.close?.()
      fs.rmSync(ctx.home, { recursive: true, force: true, maxRetries: 3 })
    }
  })
})

describe('Freehand #2 — telemetry per-turn vào journal axio.dispatcher.run', () => {
  it('mỗi receipt có elapsedMs; payload có turnTelemetry (modelElapsedMs/usage/toolCalls/toolElapsedMs)', async () => {
    const ctx = seedRepo('axio-telemetry-')
    const store = new BridgeStore(path.join(ctx.home, 'bridge'))
    store.load()
    store.acquireWriter()
    store.append('axio.goal.accepted', { goalId: 'g1', payload: { text: 'telemetry goal' } })
    store.append('axio.task.planned', {
      goalId: 'g1', taskId: 't-a',
      payload: { taskId: 't-a', name: 't-a', executor: 'axio-dispatcher', idempotencyKey: 'axio:g1:t-a', status: 'accepted',
        spec: { description: 'viết out.txt', dispatcher: {}, writes: [{ path: 'out.txt', content: 'hello\n' }] },
        verifyChecks: [{ type: 'file-exists', path: 'out.txt' }] },
    })
    store.close()

    const store2 = new BridgeStore(path.join(ctx.home, 'bridge'))
    store2.load()
    store2.acquireWriter()
    let turn = 0
    const engine = new BridgeEngine({
      store: store2,
      dshExecutor: { isAlive: () => false, dispose() {} },
      dispatcherExecutor: new DispatcherExecutor({
        policy: { mode: 'deny', roots: [{ kind: 'workspace', root: ctx.repo }], workspaceDir: ctx.repo },
        workDir: ctx.repo,
        callModel: async (input) => {
          turn += 1
          if (turn === 1) {
            return { httpStatus: 200, id: 'm-t1', message: { content: null, tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'fs_write', arguments: JSON.stringify({ file_path: 'out.txt', content: 'hello\n' }) } }] }, usage: { total_tokens: 30 }, elapsedMs: 7 }
          }
          return { httpStatus: 200, id: 'm-final', message: { content: 'xong' }, usage: { total_tokens: 12 }, elapsedMs: 3 }
        },
        log: () => {},
      }),
      dirs: ctx.dirs,
      workspaceMode: 'worktree',
      log: () => {},
      maxWorkers: 1,
    })
    try {
      const task = store2.getTask('t-a')
      await engine.dispatchTask(task)
      expect(task.status).toBe('done')

      const runEvents = store2.eventsSince(0, 100000).filter((e) => e.type === 'axio.dispatcher.run' && e.taskId === 't-a')
      expect(runEvents.length).toBe(1)
      const p = runEvents[0].payload
      // Per-turn telemetry durable trong journal.
      expect(Array.isArray(p.turnTelemetry)).toBe(true)
      expect(p.turnTelemetry.length).toBe(2)
      expect(p.turnTelemetry[0].modelElapsedMs).toBe(7)
      expect(p.turnTelemetry[0].usage).toEqual({ total_tokens: 30 })
      expect(p.turnTelemetry[0].toolCalls).toBe(1)
      expect(typeof p.turnTelemetry[0].toolElapsedMs).toBe('number')
      expect(p.turnTelemetry[1].modelElapsedMs).toBe(3)
      // Mỗi receipt có elapsedMs thật (đo bằng Date.now() trong pipeline).
      expect(p.receipts.length).toBe(1)
      expect(p.receipts[0].name).toBe('fs_write')
      expect(typeof p.receipts[0].elapsedMs).toBe('number')
      expect(p.receipts[0].elapsedMs).toBeGreaterThanOrEqual(0)
    } finally {
      await engine.stop?.()
      store2.close?.()
      fs.rmSync(ctx.home, { recursive: true, force: true, maxRetries: 3 })
    }
  })
})
