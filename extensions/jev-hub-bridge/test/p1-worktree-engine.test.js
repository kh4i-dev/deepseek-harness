import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'

// v1.0.1 temp teardown hygiene: mọi mkdtemp tự đăng ký và được dọn sau suite
// (rmSync maxRetries:3 retryDelay:50 — chống EBUSY/EPERM khi Windows còn giữ handle).
import {mkdtempSync as mkTempRaw, rmSync } from 'node:fs'
const TEMP_DIRS = []
const mkTempDir = (...args) => { const dir = mkTempRaw(...args); TEMP_DIRS.push(dir); return dir }
after(() => { for (const dir of TEMP_DIRS) { try { rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 }) } catch { /* handle còn mở trên Windows — temp-hygiene gate sẽ đo */ } } })
import os from 'node:os'
import path from 'node:path'
import { BridgeStore, readEventsFile, sha256 } from '../src/store.js'
import { BridgeEngine } from '../src/engine.js'
import { DispatcherExecutor } from '../src/axio-dispatcher.js'
import { DshExecutor, parseHeadlessStream } from '../src/dsh-executor.js'
import { resolveDshIsolation, isolationEvidence } from '../src/isolation.js'
import { resolvePolicyConfig } from '../src/policy.js'
import { buildProjectionFromEventsFile } from '../src/projection.js'
import {
  WorkspaceAllocator,
  WORKSPACE_ERROR_CODES,
  createTaskWorktree,
  listRegisteredWorktrees,
} from '../src/workspace-allocator.js'

function mkTmp(prefix) {
  return mkTempDir(path.join(fs.realpathSync.native(os.tmpdir()), prefix))
}

function initGitRepo() {
  const repo = mkTmp('axio-p1-repo-')
  execFileSync('git', ['init'], { cwd: repo, stdio: ['ignore', 'pipe', 'pipe'] })
  execFileSync('git', ['config', 'user.email', 'axio-test@example.com'], { cwd: repo, stdio: ['ignore', 'pipe', 'pipe'] })
  execFileSync('git', ['config', 'user.name', 'AXIO Test'], { cwd: repo, stdio: ['ignore', 'pipe', 'pipe'] })
  fs.writeFileSync(path.join(repo, 'README.md'), 'baseline\n', 'utf8')
  execFileSync('git', ['add', 'README.md'], { cwd: repo, stdio: ['ignore', 'pipe', 'pipe'] })
  execFileSync('git', ['commit', '-m', 'init'], { cwd: repo, stdio: ['ignore', 'pipe', 'pipe'] })
  return repo
}

function createFauxDshCli(dir) {
  const cliPath = path.join(dir, 'faux-dsh-cli.mjs')
  const script = `
import fs from 'node:fs'
import path from 'node:path'

const outPath = process.env.AXIO_FAUX_WRITE_PATH
const content = process.env.AXIO_FAUX_WRITE_CONTENT ?? ''
const delayMs = Number(process.env.AXIO_FAUX_DELAY_MS ?? '0')
const extraPath = process.env.AXIO_FAUX_EXTRA_FILE ?? ''
const writeLog = process.env.AXIO_FAUX_WRITE_LOG ?? ''

console.log(JSON.stringify({ type: 'session', sessionId: 'faux-sess-' + process.pid }))
if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs))
if (outPath) {
  const target = path.resolve(process.cwd(), outPath)
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.writeFileSync(target, content, 'utf8')
  if (writeLog) fs.appendFileSync(writeLog, JSON.stringify({ pid: process.pid, cwd: process.cwd(), path: outPath }) + '\\n')
  console.log(JSON.stringify({ type: 'tool_call', callId: 'call_' + process.pid, tool: 'write', input: { file_path: outPath } }))
}
if (extraPath && outPath && outPath.includes(process.env.AXIO_FAUX_EXTRA_MATCH ?? '__all__')) {
  fs.writeFileSync(path.resolve(process.cwd(), extraPath), 'undeclared side effect', 'utf8')
}
console.log(JSON.stringify({ type: 'final', text: 'faux done', reason: 'stop' }))
`
  fs.writeFileSync(cliPath, script, 'utf8')
  return cliPath
}

function makeBridgeFixture({ repoDir, workspaceMode = 'worktree', maxWorkers = 3, cliEntry, dshExecutor = null, dispatcherExecutor = null, env = {} }) {
  const home = mkTmp('axio-p1-home-')
  const workRoot = path.join(home, 'work')
  const hubWork = path.join(home, 'hub-work')
  const dshHome = path.join(home, 'dsh-home')
  const agentsHome = path.join(home, 'agents-home')
  fs.mkdirSync(workRoot, { recursive: true })
  fs.mkdirSync(hubWork, { recursive: true })
  const isolation = isolationEvidence(resolveDshIsolation({
    env: { AXIO_DSH_HOME: dshHome, AXIO_AGENTS_HOME: agentsHome },
    scratchRoot: home,
    ensureDir: true,
  }))
  const store = new BridgeStore(home)
  store.load()
  store.state.instanceId = 'bridge-p1-test'
  const dirs = { workRoot, dshWork: repoDir, hubWork }
  const dsh = dshExecutor ?? new DshExecutor({ cliEntry, isolation, log: () => {} })
  const engine = new BridgeEngine({
    store,
    hubExecutor: {},
    dshExecutor: dsh,
    dispatcherExecutor,
    dirs,
    isolation,
    scratchRoot: home,
    maxWorkers,
    workspaceMode,
    env,
  })
  return { home, workRoot, dirs, store, engine, dsh, isolation }
}

async function waitUntil(fn, { timeoutMs = 15000, step = 25 } = {}) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (fn()) return true
    await new Promise((r) => setTimeout(r, step))
  }
  return fn()
}

test('(a) 3 parallel dsh-agent-loop tasks run in 3 isolated worktrees, 0 out-of-scope, cleaned up on done', async () => {
  const repo = initGitRepo()
  const cliDir = mkTmp('axio-p1-cli-')
  const cliEntry = createFauxDshCli(cliDir)
  const writeLog = path.join(cliDir, 'writes.ndjson')
  const savedDelay = process.env.AXIO_FAUX_DELAY_MS
  const savedLog = process.env.AXIO_FAUX_WRITE_LOG
  process.env.AXIO_FAUX_DELAY_MS = '120'
  process.env.AXIO_FAUX_WRITE_LOG = writeLog

  try {
    const { store, engine } = makeBridgeFixture({ repoDir: repo, workspaceMode: 'worktree', maxWorkers: 3, cliEntry })
    const { goal, tasks } = engine.acceptGoal({
      goalId: 'p1-parallel-3',
      text: '3 parallel isolated tasks',
      parts: [1, 2, 3].map((i) => ({
        name: `worker-${i}`,
        kind: 'single-file-write',
        complexity: 'focused', preferredAgent: 'dsh-agent-loop',
        spec: {
          writes: [{ path: `out-${i}.md`, content: `isolated content ${i}` }],
          verifyChecks: [{ type: 'contains', path: `out-${i}.md`, text: `isolated content ${i}` }],
        },
      })),
    })

    // All 3 tasks must be concurrently running in 3 distinct worktrees.
    const allRunning = await waitUntil(() => tasks.every((t) => ['running', 'verifying', 'done'].includes(t.status)) && tasks.every((t) => Boolean(t.workspace?.dir)))
    assert.equal(allRunning, true, 'all 3 tasks should dispatch without serialization in worktree mode')
    const dirsUsed = tasks.map((t) => t.workspace.dir)
    const branchesUsed = tasks.map((t) => t.workspace.branch)
    assert.equal(new Set(dirsUsed).size, 3, 'each task gets its own worktree directory')
    assert.equal(new Set(branchesUsed).size, 3, 'each task gets its own branch')

    const settled = await waitUntil(() => store.getGoal(goal.goalId)?.verdict === 'verified')
    assert.equal(settled, true, `goal should verify (verdict=${store.getGoal(goal.goalId)?.verdict})`)
    for (let i = 0; i < 3; i += 1) {
      const t = tasks[i]
      assert.equal(t.status, 'done')
      assert.equal(t.verdict, 'verified')
      assert.equal(t.artifact?.workspace?.outOfScope?.length, 0, '0 out-of-scope changes')
      assert.equal(fs.existsSync(dirsUsed[i]), false, `worktree ${dirsUsed[i]} must be cleaned up on done`)
      // Source repo must stay clean without the task outputs.
      assert.equal(fs.existsSync(path.join(repo, `out-${i + 1}.md`)), false, 'backing repo must remain untouched')
    }

    // Only main repo remains in git worktree list.
    assert.equal(listRegisteredWorktrees(repo).length, 1, 'no leftover worktrees registered in git')

    // Projection reflects allocated & released events.
    const projection = buildProjectionFromEventsFile(store.eventsPath)
    for (const pt of projection.tasks) {
      assert.equal(pt.workspace?.mode, 'worktree')
      assert.equal(pt.workspace?.status, 'released')
      assert.ok(pt.workspace?.dir)
      assert.ok(pt.workspace?.branch)
      assert.equal(pt.workspace?.baseRef, 'HEAD')
    }
    const events = readEventsFile(store.eventsPath)
    assert.equal(events.filter((e) => e.type === 'axio.task.workspace.allocated').length, 3)
    assert.equal(events.filter((e) => e.type === 'axio.task.workspace.released').length, 3)
    // Tool calls parsed via DSH tool/callId stream format.
    const exitEvents = events.filter((e) => e.type === 'axio.task.worker.exit')
    assert.equal(exitEvents.length, 3)
    assert.ok(exitEvents.every((e) => e.payload.toolCalls === 1))
  } finally {
    if (savedDelay === undefined) delete process.env.AXIO_FAUX_DELAY_MS
    else process.env.AXIO_FAUX_DELAY_MS = savedDelay
    if (savedLog === undefined) delete process.env.AXIO_FAUX_WRITE_LOG
    else process.env.AXIO_FAUX_WRITE_LOG = savedLog
  }
})

test('(b) crash/restart preserves worktree for running/interrupted task, re-verifies with 0 duplicate writes, and cleans orphans on reconcile', async () => {
  const repo = initGitRepo()
  const home = mkTmp('axio-p1-crash-')
  const workRoot = path.join(home, 'work')
  const worktreesRoot = path.join(workRoot, 'worktrees')
  const hubWork = path.join(home, 'hub-work')
  const dshHome = path.join(home, 'dsh-home')
  const agentsHome = path.join(home, 'agents-home')
  fs.mkdirSync(workRoot, { recursive: true })
  fs.mkdirSync(hubWork, { recursive: true })
  const isolation = isolationEvidence(resolveDshIsolation({
    env: { AXIO_DSH_HOME: dshHome, AXIO_AGENTS_HOME: agentsHome },
    scratchRoot: home,
    ensureDir: true,
  }))

  let spawnCount = 0
  const dshControlled = {
    cliEntry: 'controlled',
    spawn({ cwd }) {
      spawnCount += 1
      // Simulate worker writing the declared output inside the allocated worktree, then crashing before reporting exit.
      fs.writeFileSync(path.join(cwd, 'crash-resume.md'), 'persisted before crash', 'utf8')
      return { pid: 910000 + spawnCount, exitPromise: new Promise(() => {}), outPath: 'out', errPath: 'err' }
    },
    isAlive: () => false,
    kill: () => true,
    dispose: async () => {},
  }

  const store1 = new BridgeStore(home)
  store1.load()
  const dirs = { workRoot, dshWork: repo, hubWork }
  const engine1 = new BridgeEngine({
    store: store1,
    hubExecutor: {},
    dshExecutor: dshControlled,
    dirs,
    isolation,
    scratchRoot: home,
    maxWorkers: 2,
    workspaceMode: 'worktree',
  })

  const { goal, tasks } = engine1.acceptGoal({
    goalId: 'p1-crash-1',
    text: 'crash recovery in worktree',
    parts: [{
      name: 'note',
      kind: 'single-file-write',
      complexity: 'focused', preferredAgent: 'dsh-agent-loop',
      spec: {
        writes: [{ path: 'crash-resume.md', content: 'persisted before crash' }],
        verifyChecks: [{ type: 'contains', path: 'crash-resume.md', text: 'persisted before crash' }],
      },
    }],
  })
  const task1 = tasks[0]
  await waitUntil(() => task1.status === 'running' && task1.workspace?.dir && task1.dsh?.pid)
  const allocatedDir = task1.workspace.dir
  const allocatedBranch = task1.workspace.branch
  assert.equal(fs.existsSync(allocatedDir), true, 'worktree exists while running')
  const writtenMtime = fs.statSync(path.join(allocatedDir, 'crash-resume.md')).mtimeMs

  // Create an orphaned worktree from a prior crashed task to test orphan cleanup on reconcile.
  const orphan = createTaskWorktree({ repoDir: repo, worktreesRoot, taskId: 'orphan-leftover' })
  assert.equal(fs.existsSync(orphan.worktreePath), true)

  // Simulate abrupt process crash & restart (release SQLite writer lock without graceful worker exit).
  store1.close()

  const store2 = new BridgeStore(home)
  store2.load()
  const engine2 = new BridgeEngine({
    store: store2,
    hubExecutor: {},
    dshExecutor: dshControlled,
    dirs,
    isolation,
    scratchRoot: home,
    maxWorkers: 2,
    workspaceMode: 'worktree',
  })

  // Before recoverOnBoot: worktree for running task was preserved on disk.
  assert.equal(fs.existsSync(allocatedDir), true, 'worktree must be preserved across restart for running task')
  await engine2.recoverOnBoot()

  const recovered = store2.getTask(task1.taskId)
  assert.equal(recovered.status, 'done')
  assert.equal(recovered.verdict, 'verified')
  assert.equal(spawnCount, 1, '0 duplicate writes / 0 extra spawns on recovery')
  assert.equal(store2.getGoal(goal.goalId)?.verdict, 'verified')

  const events = readEventsFile(store2.eventsPath)
  assert.equal(events.filter((e) => e.type === 'axio.task.workspace.allocated' && e.taskId === task1.taskId).length, 1)
  assert.equal(events.filter((e) => e.type === 'axio.task.workspace.released' && e.taskId === task1.taskId).length, 1)
  assert.equal(events.filter((e) => e.type === 'axio.task.reconciled' && e.payload?.doubleWrite === false).length, 1)

  // Both task1's worktree (after done) and the orphaned worktree are cleaned up.
  assert.equal(fs.existsSync(allocatedDir), false, 'task worktree cleaned up after verification')
  assert.equal(fs.existsSync(orphan.worktreePath), false, 'orphaned worktree cleaned up on reconcile')
  assert.equal(listRegisteredWorktrees(repo).length, 1)
  void writtenMtime
  void allocatedBranch
})

test('(c) out-of-scope write in worktree A isolates quarantine to task A and does NOT quarantine worktree B', async () => {
  const repo = initGitRepo()
  const cliDir = mkTmp('axio-p1-oos-')
  const cliEntry = createFauxDshCli(cliDir)
  const savedExtra = process.env.AXIO_FAUX_EXTRA_FILE
  const savedMatch = process.env.AXIO_FAUX_EXTRA_MATCH
  process.env.AXIO_FAUX_EXTRA_FILE = 'undeclared-rogue.txt'
  process.env.AXIO_FAUX_EXTRA_MATCH = 'task-a.md'

  try {
    const { store, engine } = makeBridgeFixture({ repoDir: repo, workspaceMode: 'worktree', maxWorkers: 2, cliEntry })
    const g1 = engine.acceptGoal({
      goalId: 'p1-oos-a',
      text: 'task A writes out of scope',
      parts: [{
        name: 'a',
        kind: 'single-file-write',
        complexity: 'focused', preferredAgent: 'dsh-agent-loop',
        spec: {
          writes: [{ path: 'task-a.md', content: 'content A' }],
          verifyChecks: [{ type: 'contains', path: 'task-a.md', text: 'content A' }],
        },
      }],
    })
    const taskA = g1.tasks[0]
    await waitUntil(() => ['blocked', 'failed'].includes(taskA.status))
    assert.equal(taskA.workspaceQuarantined, true, 'worktree A should be quarantined')
    assert.equal(engine.quarantinedWorktrees.has(taskA.workspace.dir), true)
    assert.notEqual(store.state.workspaceQuarantined, true, 'global shared quarantine must NOT trigger in worktree mode')

    // Task B in worktree B must run unaffected and verify cleanly.
    const g2 = engine.acceptGoal({
      goalId: 'p1-clean-b',
      text: 'task B runs cleanly in worktree B',
      parts: [{
        name: 'b',
        kind: 'single-file-write',
        complexity: 'focused', preferredAgent: 'dsh-agent-loop',
        spec: {
          writes: [{ path: 'task-b.md', content: 'content B' }],
          verifyChecks: [{ type: 'contains', path: 'task-b.md', text: 'content B' }],
        },
      }],
    })
    const taskB = g2.tasks[0]
    await waitUntil(() => taskB.status === 'done')
    assert.equal(taskB.verdict, 'verified')
    assert.notEqual(taskB.workspaceQuarantined, true)
    assert.equal(store.getGoal(g2.goal.goalId)?.verdict, 'verified')
    assert.equal(fs.existsSync(taskB.workspace.dir), false, 'worktree B cleaned up on done')
  } finally {
    if (savedExtra === undefined) delete process.env.AXIO_FAUX_EXTRA_FILE
    else process.env.AXIO_FAUX_EXTRA_FILE = savedExtra
    if (savedMatch === undefined) delete process.env.AXIO_FAUX_EXTRA_MATCH
    else process.env.AXIO_FAUX_EXTRA_MATCH = savedMatch
  }
})

test('(d) non-git repo in worktree mode fails loud with WORKSPACE_NOT_GIT', async () => {
  const nonGitDir = mkTmp('axio-p1-nongit-')
  const allocator = new WorkspaceAllocator({
    mode: 'worktree',
    repoDir: nonGitDir,
    worktreesRoot: path.join(nonGitDir, 'wts'),
  })
  assert.throws(
    () => allocator.allocate({ taskId: 'task-nongit' }),
    (err) => err.code === WORKSPACE_ERROR_CODES.NOT_GIT && err.code === 'WORKSPACE_NOT_GIT',
  )

  const cliDir = mkTmp('axio-p1-nongit-cli-')
  const cliEntry = createFauxDshCli(cliDir)
  let spawned = 0
  const spyDsh = {
    cliEntry,
    spawn() { spawned += 1; return { pid: 1, exitPromise: new Promise(() => {}) } },
    isAlive: () => false,
  }
  const { engine, store } = makeBridgeFixture({
    repoDir: nonGitDir,
    dshExecutor: spyDsh,
    env: { AXIO_WORKSPACE_MODE: 'worktree' },
    workspaceMode: undefined,
  })
  const { tasks } = engine.acceptGoal({
    goalId: 'p1-nongit-goal',
    text: 'should fail loud on non-git repo',
    parts: [{
      name: 'note',
      kind: 'single-file-write',
      complexity: 'focused', preferredAgent: 'dsh-agent-loop',
      spec: { writes: [{ path: 'x.md', content: 'x' }] },
    }],
  })
  await waitUntil(() => tasks[0].status === 'blocked')
  assert.equal(tasks[0].workspaceError?.code, 'WORKSPACE_NOT_GIT')
  assert.match(String(tasks[0].statusReason), /WORKSPACE_NOT_GIT/)
  assert.equal(spawned, 0, 'no worker spawned when worktree allocation fails')
  assert.equal(store.getGoal('p1-nongit-goal')?.verdict, 'blocked')
})

test('(e) dsh-executor fixes: parseHeadlessStream tool/callId + spawnNative guard + axio-dispatcher cwd isolation', async () => {
  // 1. parseHeadlessStream handles DSH json-stream (tool/callId) and legacy (name/id).
  const parsed = parseHeadlessStream([
    JSON.stringify({ type: 'session', sessionId: 's-1' }),
    JSON.stringify({ type: 'tool_call', tool: 'write', callId: 'call_dsh_1' }),
    JSON.stringify({ type: 'tool_call', name: 'read', id: 'call_legacy_2' }),
    JSON.stringify({ type: 'final', text: 'ok', reason: 'stop' }),
  ].join('\n'))
  assert.equal(parsed.sessionId, 's-1')
  assert.equal(parsed.finalText, 'ok')
  assert.deepEqual(parsed.toolCalls, [
    { name: 'write', id: 'call_dsh_1' },
    { name: 'read', id: 'call_legacy_2' },
  ])

  // 2. spawnNative guards Win32ProcessWorkerHost without breaking native spawn, and forwards cwd/env when supported.
  const home = mkTmp('axio-p1-native-')
  const iso = isolationEvidence(resolveDshIsolation({
    env: { AXIO_DSH_HOME: path.join(home, 'dsh-home'), AXIO_AGENTS_HOME: path.join(home, 'agents-home') },
    scratchRoot: home,
    ensureDir: true,
  }))
  const commandsSeen = []
  const logs = []
  const fakeBrand = { brandString: (s) => s, brandNumber: (n) => n }
  const fakeHost = {
    async spawnWorker(cmd) {
      commandsSeen.push(cmd)
      return { workerId: 'w-1', identity: { pid: 55501, leaseGeneration: 1 } }
    },
    stdioAdapter: () => null,
    conptyAdapter: () => null,
    getStatus: () => ({ state: 'exited', exitCode: 0 }),
  }
  const dshNativeDefault = new DshExecutor({
    cliEntry: 'fake-cli.js',
    isolation: iso,
    native: { host: fakeHost, brand: fakeBrand },
    log: (m) => logs.push(m),
  })
  const run1 = await dshNativeDefault.spawn({ prompt: 'hi', cwd: path.join(home, 'wt-1'), workRoot: home, taskId: 't-nat-1' })
  const exit1 = await run1.exitPromise
  assert.equal(exit1.code, 0)
  assert.equal('cwd' in commandsSeen[0], false, 'does not pass unsupported cwd to Win32ProcessWorkerHost')
  assert.ok(logs.some((l) => l.includes('Win32ProcessWorkerHost binds cwd/env')))

  const dshNativeSupported = new DshExecutor({
    cliEntry: 'fake-cli.js',
    isolation: iso,
    native: { host: fakeHost, brand: fakeBrand, supportsCommandCwd: true },
  })
  const wt2 = path.join(home, 'wt-2')
  const run2 = await dshNativeSupported.spawn({ prompt: 'hi', cwd: wt2, workRoot: home, taskId: 't-nat-2' })
  await run2.exitPromise
  assert.equal(commandsSeen[1].cwd, wt2)
  assert.equal(commandsSeen[1].env.DSH_HOME, iso.dshHome)

  // 3. axio-dispatcher respects per-task worktree cwd & policy.
  const repo = initGitRepo()
  let turn = 0
  const dispHome = mkTmp('axio-p1-disp-')
  const basePolicy = resolvePolicyConfig({ dirs: { workRoot: dispHome, dshWork: repo, hubWork: dispHome }, scratchRoot: dispHome })
  const dispatcher = new DispatcherExecutor({
    policy: basePolicy,
    workDir: repo,
    callModel: async () => {
      turn += 1
      if (turn === 1) {
        return {
          httpStatus: 200,
          id: 'm1',
          message: {
            content: null,
            tool_calls: [{ id: 'c1', type: 'function', function: { name: 'fs_write', arguments: JSON.stringify({ file_path: 'disp-wt.md', content: 'dispatcher in worktree' }) } }],
          },
          usage: { total_tokens: 20 },
          elapsedMs: 1,
        }
      }
      return { httpStatus: 200, id: 'm2', message: { content: 'done' }, usage: { total_tokens: 10 }, elapsedMs: 1 }
    },
  })
  const { store, engine } = makeBridgeFixture({ repoDir: repo, workspaceMode: 'worktree', maxWorkers: 2, cliEntry: 'unused', dispatcherExecutor: dispatcher })
  const accepted = engine.acceptGoal({
    goalId: 'p1-disp-wt',
    text: 'dispatcher in worktree',
    parts: [{
      name: 'loop',
      kind: 'analysis-dag',
      complexity: 'focused',
      spec: {
        description: 'write disp-wt.md',
        dispatcher: true,
        writes: [{ path: 'disp-wt.md', content: 'dispatcher in worktree' }],
        verifyChecks: [{ type: 'contains', path: 'disp-wt.md', text: 'dispatcher in worktree' }],
      },
    }],
  })
  await waitUntil(() => accepted.tasks[0].status === 'done')
  assert.equal(accepted.tasks[0].verdict, 'verified')
  assert.equal(fs.existsSync(path.join(repo, 'disp-wt.md')), false, 'dispatcher wrote into isolated worktree, not backing repo')
  assert.equal(fs.existsSync(accepted.tasks[0].workspace.dir), false, 'dispatcher worktree cleaned up on done')
  assert.equal(store.getGoal('p1-disp-wt')?.verdict, 'verified')
})
