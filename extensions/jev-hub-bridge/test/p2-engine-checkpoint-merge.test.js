import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { BridgeStore, readEventsFile } from '../src/store.js'
import { BridgeEngine } from '../src/engine.js'
import { canTransition, EXECUTORS } from '../src/contract.js'
import { resolveDshIsolation, isolationEvidence } from '../src/isolation.js'
import { ExecutorRegistry } from '../src/executors/registry.js'
import { ClaudeCodeAdapter } from '../src/executors/adapters/claude-code.js'

function mkTmp(prefix) {
  return fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), prefix))
}

function git(cwd, args) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  }).trim()
}

function initGitRepo() {
  const repo = mkTmp('axio-p2-repo-')
  git(repo, ['init', '-b', 'main'])
  git(repo, ['config', 'user.name', 'AXIO Test'])
  git(repo, ['config', 'user.email', 'axio-test@example.com'])
  git(repo, ['config', 'core.autocrlf', 'false'])
  fs.writeFileSync(path.join(repo, 'shared.txt'), 'line 1\nline 2\nline 3\n', 'utf8')
  fs.writeFileSync(path.join(repo, 'README.md'), 'baseline\n', 'utf8')
  git(repo, ['add', '-A'])
  git(repo, ['commit', '-m', 'init'])
  return repo
}

function makeFixture({ repoDir, retainWorktree = false, autoCheckpoint = false, executorRegistry = null, pullRequestRunner = undefined } = {}) {
  const home = mkTmp('axio-p2-home-')
  const workRoot = path.join(home, 'work')
  const hubWork = path.join(home, 'hub-work')
  fs.mkdirSync(workRoot, { recursive: true })
  fs.mkdirSync(hubWork, { recursive: true })
  const isolation = isolationEvidence(resolveDshIsolation({
    env: { AXIO_DSH_HOME: path.join(home, 'dsh-home'), AXIO_AGENTS_HOME: path.join(home, 'agents-home') },
    scratchRoot: home,
    ensureDir: true,
  }))
  const store = new BridgeStore(home)
  store.load()
  store.state.instanceId = 'bridge-p2-test'

  const dshControlled = {
    cliEntry: 'controlled',
    calls: [],
    spawn({ cwd, fauxWrite }) {
      this.calls.push({ cwd, fauxWrite })
      if (fauxWrite?.path) {
        const target = path.resolve(cwd, fauxWrite.path)
        fs.mkdirSync(path.dirname(target), { recursive: true })
        fs.writeFileSync(target, fauxWrite.content, 'utf8')
      }
      return {
        pid: 710000 + this.calls.length,
        exitPromise: Promise.resolve({
          code: 0,
          killed: false,
          stdoutTail: JSON.stringify({ type: 'final', text: 'ok', reason: 'stop' }),
          stderrTail: '',
        }),
        outPath: 'out',
        errPath: 'err',
      }
    },
    isAlive: () => false,
    kill: () => true,
    dispose: async () => {},
  }

  const engine = new BridgeEngine({
    store,
    hubExecutor: {},
    dshExecutor: dshControlled,
    dirs: { workRoot, dshWork: repoDir, hubWork },
    isolation,
    scratchRoot: home,
    maxWorkers: 2,
    workspaceMode: 'worktree',
    retainWorktree,
    autoCheckpoint,
    executorRegistry,
    pullRequestRunner,
    env: { AXIO_DEFAULT_EXECUTOR: 'dsh-agent-loop' },
  })
  return { home, store, engine, dshControlled }
}

async function waitUntil(fn, { timeoutMs = 10000, step = 20 } = {}) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (fn()) return true
    await new Promise((r) => setTimeout(r, step))
  }
  return fn()
}

test('P2: retainWorktree + autoCheckpoint + diffTask + manual checkpoint + rollbackTask + mergeTask cleanup', async () => {
  const repo = initGitRepo()
  const { store, engine } = makeFixture({ repoDir: repo, retainWorktree: true, autoCheckpoint: true })

  const { goal, tasks } = engine.acceptGoal({
    goalId: 'p2-retain-merge',
    text: 'worktree retain checkpoint rollback merge',
    parts: [{
      name: 'feat',
      kind: 'single-file-write',
      complexity: 'focused',
      spec: {
        writes: [{ path: 'feature.txt', content: 'v1 content\n' }],
        verifyChecks: [{ type: 'contains', path: 'feature.txt', text: 'v1 content' }],
      },
    }],
  })
  const task = tasks[0]
  assert.equal(await waitUntil(() => task.status === 'done'), true)
  assert.equal(task.verdict, 'verified')
  assert.equal(store.getGoal(goal.goalId)?.verdict, 'verified')

  // Retained worktree must stay alive after done.
  const wtDir = task.workspace.dir
  assert.equal(fs.existsSync(wtDir), true, 'retained worktree exists after done')
  assert.equal(task.workspace.status, 'allocated')

  // R7 checkpoint-per-step: pipeline chốt checkpoint tại mỗi node hoàn tất
  // (dispatcher attempt settle → verify → review) — full pass cho 3 checkpoint.
  assert.equal(task.checkpoints.length, 3)
  const listed1 = engine.listTaskCheckpoints(task.taskId)
  assert.equal(listed1.length, 3)
  assert.equal(listed1[0].turn, 1)

  // Manual checkpoint #4 after modifying feature.txt in worktree.
  fs.writeFileSync(path.join(wtDir, 'feature.txt'), 'v2 content\n', 'utf8')
  const cp2 = engine.checkpointTask(task.taskId, { message: 'manual v2' })
  assert.equal(cp2.ok, true)
  assert.equal(cp2.turn, 4)
  assert.equal(engine.listTaskCheckpoints(task.taskId).length, 4)

  // diffTask shows the diff between baseRef and task branch.
  const diff = engine.diffTask(task.taskId)
  assert.equal(diff.ok, true)
  assert.ok(diff.files.some((f) => f.path === 'feature.txt'))
  assert.match(diff.patch, /\+v2 content/)

  // Rollback to checkpoint 1 restores v1 content.
  const rb = engine.rollbackTask(task.taskId, { toCheckpoint: 1 })
  assert.equal(rb.ok, true)
  assert.equal(rb.sha, listed1[0].sha)
  assert.equal(fs.readFileSync(path.join(wtDir, 'feature.txt'), 'utf8'), 'v1 content\n')

  // Merge task branch into main -> succeeds and cleans up retained worktree.
  const merged = engine.mergeTask(task.taskId, { targetBranch: 'main' })
  assert.equal(merged.ok, true)
  assert.match(merged.sha, /^[0-9a-f]{40}$/)
  assert.equal(task.merge?.status, 'merged')
  assert.equal(fs.existsSync(wtDir), false, 'worktree cleaned up after mergeTask')
  assert.equal(fs.readFileSync(path.join(repo, 'feature.txt'), 'utf8'), 'v1 content\n')

  const events = readEventsFile(store.eventsPath)
  // R7 checkpoint-per-step: 3 auto (attempt/verify/review) + 1 manual 'manual v2'.
  assert.equal(events.filter((e) => e.type === 'axio.task.checkpoint' && e.taskId === task.taskId).length, 4)
  assert.equal(events.filter((e) => e.type === 'axio.task.rollback' && e.taskId === task.taskId).length, 1)
  assert.equal(events.filter((e) => e.type === 'axio.task.merged' && e.taskId === task.taskId).length, 1)
})

test('a worktree task keeps its diff, merge and cleanup when the engine restarts in shared mode', async () => {
  const repo = initGitRepo()
  const { home, engine } = makeFixture({ repoDir: repo, retainWorktree: true, autoCheckpoint: true })
  const part = (name) => ({
    name, kind: 'single-file-write', complexity: 'focused',
    spec: { writes: [{ path: `${name}.txt`, content: `${name}\n` }], verifyChecks: [{ type: 'contains', path: `${name}.txt`, text: name }] },
  })
  const { tasks } = engine.acceptGoal({ goalId: 'p2-restart', text: 'two files', parts: [part('keep'), part('drop')] })
  assert.equal(await waitUntil(() => tasks.every((t) => t.status === 'done')), true)
  await engine.stop()

  // The launcher starts on its own work directory in shared mode until a project is selected again.
  const store = new BridgeStore(home)
  store.load()
  const restarted = new BridgeEngine({
    store, hubExecutor: {}, dshExecutor: engine.dsh, isolation: engine.isolation, scratchRoot: home,
    dirs: { ...engine.dirs, dshWork: path.join(home, 'work') }, workspaceMode: 'shared', env: { AXIO_DEFAULT_EXECUTOR: 'dsh-agent-loop' },
  })
  const [keep, drop] = ['keep', 'drop'].map((name) => store.state.tasks.find((t) => t.name === name))
  assert.match(restarted.diffTask(keep.taskId).patch, /\+keep/)
  // A journal from before baseSha was recorded.
  const { baseSha, ...older } = keep.workspace
  assert.match(baseSha, /^[0-9a-f]{40}$/)
  keep.workspace = older
  assert.match(restarted.diffTask(keep.taskId).patch, /\+keep/)
  assert.ok(restarted.taskPolicy(keep).roots.some((r) => r.root.endsWith(path.basename(keep.workspace.dir).toLowerCase())))

  assert.equal(restarted.mergeTask(keep.taskId, { targetBranch: 'main' }).ok, true)
  assert.equal(fs.existsSync(keep.workspace.dir), false, 'the merged worktree is removed')
  assert.equal(restarted.discardTask(drop.taskId).discarded, true)
  assert.equal(fs.existsSync(drop.workspace.dir), false, 'the discarded worktree is removed')
  assert.equal(fs.existsSync(path.join(repo, 'drop.txt')), false)
  await restarted.stop()
})

test('P2: mergeTask fails closed on conflict, preserves clean target repo, emits axio.task.merge.conflict', async () => {
  const repo = initGitRepo()
  const { store, engine } = makeFixture({ repoDir: repo, retainWorktree: true, autoCheckpoint: true })

  const g1 = engine.acceptGoal({
    goalId: 'p2-conflict-a',
    text: 'edit shared.txt A',
    parts: [{
      name: 'a',
      kind: 'single-file-write',
      complexity: 'focused',
      spec: {
        writes: [{ path: 'shared.txt', content: 'line 1\nline 2 by A\nline 3\n' }],
        verifyChecks: [{ type: 'contains', path: 'shared.txt', text: 'line 2 by A' }],
      },
    }],
  })
  const g2 = engine.acceptGoal({
    goalId: 'p2-conflict-b',
    text: 'edit shared.txt B',
    parts: [{
      name: 'b',
      kind: 'single-file-write',
      complexity: 'focused',
      spec: {
        writes: [{ path: 'shared.txt', content: 'line 1\nline 2 by B\nline 3\n' }],
        verifyChecks: [{ type: 'contains', path: 'shared.txt', text: 'line 2 by B' }],
      },
    }],
  })
  const taskA = g1.tasks[0]
  const taskB = g2.tasks[0]
  assert.equal(await waitUntil(() => taskA.status === 'done' && taskB.status === 'done'), true)

  const mergeA = engine.mergeTask(taskA.taskId, { targetBranch: 'main' })
  assert.equal(mergeA.ok, true)

  const mergeB = engine.mergeTask(taskB.taskId, { targetBranch: 'main' })
  assert.equal(mergeB.ok, false)
  assert.equal(mergeB.code, 'MERGE_CONFLICT')
  assert.deepEqual(mergeB.conflicts, ['shared.txt'])
  assert.equal(taskB.merge?.status, 'merge_conflict')
  assert.deepEqual(taskB.merge?.conflicts, ['shared.txt'])
  if (canTransition('done', 'merge_conflict')) {
    assert.equal(taskB.status, 'merge_conflict')
  }
  // Target repo must remain clean and aborted.
  assert.equal(git(repo, ['status', '--porcelain']), '')
  assert.equal(fs.readFileSync(path.join(repo, 'shared.txt'), 'utf8'), 'line 1\nline 2 by A\nline 3\n')

  const events = readEventsFile(store.eventsPath)
  assert.equal(events.filter((e) => e.type === 'axio.task.merge.conflict' && e.taskId === taskB.taskId).length, 1)
})

test('P2: createTaskPullRequest, discardTask, and setFullAccessMode persistence across restart', async () => {
  const repo = initGitRepo()
  const prCalls = []
  const { home, store, engine } = makeFixture({
    repoDir: repo,
    retainWorktree: true,
    autoCheckpoint: true,
    pullRequestRunner: (opts) => {
      prCalls.push(opts)
      return { ok: true, url: 'https://github.com/org/repo/pull/42', branch: opts.branch, base: opts.base, title: opts.title }
    },
  })

  const { tasks } = engine.acceptGoal({
    goalId: 'p2-pr-discard',
    text: 'pr and discard',
    parts: [{
      name: 'pr',
      kind: 'single-file-write',
      complexity: 'focused',
      spec: {
        writes: [{ path: 'pr-note.md', content: 'pr content' }],
        verifyChecks: [{ type: 'file-exists', path: 'pr-note.md' }],
      },
    }],
  })
  const task = tasks[0]
  assert.equal(await waitUntil(() => task.status === 'done'), true)
  const wtDir = task.workspace.dir
  assert.equal(fs.existsSync(wtDir), true)

  const prRes = engine.createTaskPullRequest(task.taskId, { title: 'Add pr-note', body: 'Details', base: 'main' })
  assert.equal(prRes.ok, true)
  assert.equal(prRes.url, 'https://github.com/org/repo/pull/42')
  assert.equal(prCalls.length, 1)
  assert.equal(prCalls[0].branch, task.workspace.branch)

  const discarded = engine.discardTask(task.taskId)
  assert.equal(discarded.ok, true)
  assert.equal(discarded.discarded, true)
  assert.equal(fs.existsSync(wtDir), false)

  // Full access toggle emits audit event and persists across engine restart.
  const toggled = engine.setFullAccessMode({ enabled: true, reason: 'incident diagnostics', requestId: 'req-full-1', by: 'admin' })
  assert.equal(toggled.ok, true)
  assert.equal(toggled.enabled, true)
  assert.equal(engine.fullAccessEnabled, true)

  const events = readEventsFile(store.eventsPath)
  const auditEv = events.find((e) => e.type === 'axio.sandbox.full_access.toggled')
  assert.ok(auditEv)
  assert.equal(auditEv.payload.enabled, true)
  assert.equal(auditEv.payload.reason, 'incident diagnostics')

  const engine2 = new BridgeEngine({
    store,
    hubExecutor: {},
    dshExecutor: { cliEntry: 'controlled', isAlive: () => false },
    dirs: { workRoot: path.join(home, 'work'), dshWork: repo, hubWork: path.join(home, 'hub-work') },
    workspaceMode: 'worktree',
    env: { AXIO_DEFAULT_EXECUTOR: 'dsh-agent-loop' },
  })
  assert.equal(engine2.fullAccessEnabled, true)
  assert.equal(engine2.fullAccess.reason, 'incident diagnostics')
})

test('P3: BYOA executor dispatch runs in task worktree cwd, captures axio.task.byoa.event, verifies, and supports cancel', async () => {
  const repo = initGitRepo()
  const cliDir = mkTmp('axio-p3-engine-cli-')
  const fakeClaude = path.join(cliDir, 'fake-claude.mjs')
  fs.writeFileSync(fakeClaude, `
import fs from 'node:fs'
import path from 'node:path'

const args = process.argv.slice(2)
if (args.includes('--version')) {
  console.log('2.1.12 (Claude Code)')
  process.exit(0)
}
if (process.env.AXIO_TEST_HANG === '1') {
  console.log(JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: 'running...' }] } }))
  setInterval(() => {}, 1000)
} else {
  fs.writeFileSync(path.join(process.cwd(), 'byoa-out.txt'), 'byoa worktree output', 'utf8')
  console.log(JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: 'wrote byoa-out.txt' }] } }))
  console.log(JSON.stringify({ type: 'result', subtype: 'success', is_error: false, usage: { input_tokens: 40, output_tokens: 15 } }))
}
`, 'utf8')

  const registry = new ExecutorRegistry()
  registry.register(new ClaudeCodeAdapter({ binary: fakeClaude, cancelGraceMs: 150 }))
  const { store, engine } = makeFixture({ repoDir: repo, executorRegistry: registry })

  // Verify budgetCapability reports honest hardCap=false for BYOA adapter.
  const cap = engine.budgetCapability({ executor: 'claude-code' })
  assert.equal(cap.hardCap, false)
  assert.equal(cap.usageSignal, true)
  assert.equal(cap.source, 'claude-code')

  // Dispatch a BYOA task (via routeGoal if contract.js supports preferredAgent, else direct task admission).
  let task
  if (EXECUTORS['claude-code']) {
    const accepted = engine.acceptGoal({
      goalId: 'p3-byoa-claude',
      text: 'run claude-code in worktree',
      parts: [{
        name: 'claude-task',
        kind: 'single-file-write',
        complexity: 'focused',
        preferredAgent: 'claude-code',
        spec: {
          writes: [{ path: 'byoa-out.txt', content: 'byoa worktree output' }],
          verifyChecks: [{ type: 'contains', path: 'byoa-out.txt', text: 'byoa worktree output' }],
        },
      }],
    })
    task = accepted.tasks[0]
    assert.equal(task.executor, 'claude-code')
  } else {
    task = {
      taskId: 'axio-p3-byoa-direct-claude',
      goalId: 'p3-byoa-direct',
      name: 'claude-task',
      kind: 'single-file-write',
      executor: 'claude-code',
      idempotencyKey: 'axio:p3-byoa-direct:claude-task',
      title: 'run claude-code in worktree',
      spec: {
        writes: [{ path: 'byoa-out.txt', content: 'byoa worktree output' }],
        verifyChecks: [{ type: 'contains', path: 'byoa-out.txt', text: 'byoa worktree output' }],
      },
      complexity: 'focused',
      dependencies: [],
      status: 'accepted',
      statusReason: null,
      attempts: 0,
      maxAttempts: 2,
      sideEffects: [],
      budget: { tokenBudget: 500, usedTokens: null, tokensUnknown: true },
      verify: { checks: [{ type: 'contains', path: 'byoa-out.txt', text: 'byoa worktree output' }], passed: null, ranAt: null, source: null },
      hub: null,
      dsh: null,
      workspace: null,
      lease: null,
      verdict: null,
    }
    store.upsertGoal({ goalId: 'p3-byoa-direct', text: 'direct', createdAt: new Date().toISOString(), verdict: null, tasks: [task.taskId] })
    store.upsertTask(task)
    engine.scheduleReady()
  }

  assert.equal(await waitUntil(() => task.status === 'done'), true, `expected done, got ${task.status}: ${task.statusReason}`)
  assert.equal(task.verdict, 'verified')
  assert.equal(task.budget.usedTokens, 55)
  assert.equal(task.budget.tokensUnknown, false)
  assert.equal(fs.existsSync(path.join(repo, 'byoa-out.txt')), false, 'BYOA wrote to isolated worktree, not backing repo')

  const events = readEventsFile(store.eventsPath)
  const byoaEvents = events.filter((e) => e.type === 'axio.task.byoa.event' && e.taskId === task.taskId)
  assert.ok(byoaEvents.length >= 2, 'captured normalized BYOA events')
  assert.ok(byoaEvents.some((e) => e.payload?.event?.type === 'message' && e.payload?.event?.text === 'wrote byoa-out.txt'))

  // Cancel test on hanging BYOA task.
  const hangTask = {
    taskId: 'axio-p3-byoa-cancel',
    goalId: 'p3-byoa-cancel-goal',
    name: 'hang-task',
    kind: 'single-file-write',
    executor: 'claude-code',
    idempotencyKey: 'axio:p3-byoa-cancel-goal:hang-task',
    title: 'hang task',
    spec: {
      env: { AXIO_TEST_HANG: '1' },
      writes: [{ path: 'never.txt', content: 'never' }],
      verifyChecks: [{ type: 'file-exists', path: 'never.txt' }],
    },
    complexity: 'focused',
    dependencies: [],
    status: 'accepted',
    statusReason: null,
    attempts: 0,
    maxAttempts: 2,
    sideEffects: [],
    budget: { tokenBudget: null, usedTokens: null, tokensUnknown: true },
    verify: { checks: [], passed: null, ranAt: null, source: null },
    hub: null,
    dsh: null,
    workspace: null,
    lease: null,
    verdict: null,
  }
  store.upsertGoal({ goalId: 'p3-byoa-cancel-goal', text: 'cancel', createdAt: new Date().toISOString(), verdict: null, tasks: [hangTask.taskId] })
  store.upsertTask(hangTask)
  engine.scheduleReady()

  assert.equal(await waitUntil(() => hangTask.status === 'running' && engine.activeByoaHandles.has(hangTask.taskId)), true)
  const cancelRes = await engine.cancelTask(hangTask.taskId)
  assert.equal(cancelRes.ok, true)
  assert.equal(await waitUntil(() => hangTask.status === 'blocked'), true)
  assert.equal(hangTask.loopOwner?.open, false)
  assert.equal(hangTask.loopOwner?.stoppedBy, 'cancelled')
})
