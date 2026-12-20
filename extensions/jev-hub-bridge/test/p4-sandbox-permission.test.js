import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import vm from 'node:vm'
import { createGrantedCli, createWindowsAclContainmentProvider } from '../src/dispatcher/cli-capability.js'
import { buildUnifiedPermissionDock, deriveFullAccessState } from '../src/permission-dock.js'
import { createBridgeHandler } from '../src/routes.js'
import { buildOrchestrationProjection } from '../src/projection.js'
import { buildOrchestrationViews } from '../src/orchestration-views.js'
import { BridgeStore } from '../src/store.js'
import { ExecutorRegistry } from '../src/executors/registry.js'

const freshDir = (prefix = 'axio-p4-') => fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), prefix))

test('cli-capability restricted mode without containmentProvider returns UNSUPPORTED_CONTAINMENT', async () => {
  const work = freshDir('axio-p4-nocontain-')
  try {
    const cli = createGrantedCli({ allowlist: [path.basename(process.execPath)], workspaceDir: work })
    const res = await cli.execute({ name: 'cli_run' }, { command: [process.execPath, '-e', 'console.log(1)'], cwd: work })
    assert.equal(res.ok, false)
    assert.equal(res.code, 'UNSUPPORTED_CONTAINMENT')
  } finally {
    fs.rmSync(work, { recursive: true, force: true })
  }
})

test('cli-capability restricted mode with containmentProvider executes confined and emits restricted.executed audit', async () => {
  const root = freshDir('axio-p4-contain-')
  const work = path.join(root, 'workspace')
  const outside = path.join(root, 'outside')
  fs.mkdirSync(work, { recursive: true })
  fs.mkdirSync(outside, { recursive: true })
  const audits = []
  const calls = []
  const provider = {
    id: 'mock-acl',
    isSupported: () => true,
    validateBoundary: ({ workspaceDir, cwd }) => {
      const rel = path.relative(workspaceDir, cwd)
      if (rel.startsWith('..') || path.isAbsolute(rel)) return { ok: false, code: 'UNSUPPORTED_CONTAINMENT', error: 'escaped' }
      return { ok: true, workspaceRoot: workspaceDir, cwd }
    },
    async execute({ executable, args, cwd, workspaceDir }) {
      calls.push({ executable, args, cwd, workspaceDir })
      return { ok: true, result: { exitCode: 0, timedOut: false, stdout: 'confined-ok\n', stderr: '', spawned: true } }
    },
  }
  try {
    const cli = createGrantedCli({
      executionMode: 'restricted',
      allowlist: ['cmd.exe'],
      workspaceDir: work,
      containmentProvider: provider,
      audit: async (ev) => { audits.push(ev) },
    })

    // Escape attempt fails closed before provider.execute runs
    const escaped = await cli.execute({ name: 'cli_run' }, { command: ['cmd.exe', '/c', 'echo nope'], cwd: outside })
    assert.equal(escaped.ok, false)
    assert.equal(escaped.code, 'UNSUPPORTED_CONTAINMENT')
    assert.equal(calls.length, 0)

    // In-workspace execution succeeds with sandboxed=true, accessMode='restricted', and restricted.executed audit
    const ok = await cli.execute({ name: 'cli_run' }, { command: ['cmd.exe', '/c', 'echo ok'], cwd: work })
    assert.equal(ok.ok, true)
    assert.equal(ok.result.sandboxed, true)
    assert.equal(ok.result.accessMode, 'restricted')
    assert.equal(ok.result.stdout, 'confined-ok\n')
    assert.equal(calls.length, 1)
    assert.equal(audits.length, 1)
    assert.equal(audits[0].type, 'restricted.executed')
    assert.equal(audits[0].sandboxed, true)
    assert.equal(audits[0].accessMode, 'restricted')
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('WindowsAclContainmentProvider validates boundaries, fails closed on escape/non-win32/init error, and delegates to AclSandbox', async () => {
  const root = freshDir('axio-p4-acl-')
  const work = path.join(root, 'workspace')
  const insideTemp = path.join(work, 'tmp-inside')
  const outside = path.join(root, 'outside')
  const validTemp = path.join(root, 'priv-temp')
  fs.mkdirSync(work, { recursive: true })
  fs.mkdirSync(insideTemp, { recursive: true })
  fs.mkdirSync(outside, { recursive: true })
  fs.mkdirSync(validTemp, { recursive: true })

  try {
    // Non-win32 fails closed
    const nonWin = createWindowsAclContainmentProvider({ platform: 'linux' })
    assert.equal(nonWin.isSupported(), false)
    const nonWinRes = await nonWin.execute({ executable: 'sh', args: ['-c', 'echo hi'], cwd: work, workspaceDir: work })
    assert.equal(nonWinRes.ok, false)
    assert.equal(nonWinRes.code, 'UNSUPPORTED_CONTAINMENT')

    // Boundary checks reject cwd escape and tempDir inside workspace
    const provider = createWindowsAclContainmentProvider({ tempDir: validTemp, platform: 'win32' })
    assert.equal(provider.isSupported(), true)
    const escapedCwd = provider.validateBoundary({ workspaceDir: work, cwd: outside })
    assert.equal(escapedCwd.ok, false)
    assert.equal(escapedCwd.code, 'UNSUPPORTED_CONTAINMENT')

    const badTemp = provider.validateBoundary({ workspaceDir: work, cwd: work, tempDir: insideTemp })
    assert.equal(badTemp.ok, false)
    assert.equal(badTemp.code, 'UNSUPPORTED_CONTAINMENT')

    const validBoundary = provider.validateBoundary({ workspaceDir: work, cwd: work })
    assert.equal(validBoundary.ok, true)
    assert.equal(validBoundary.workspaceRoot, work)
    assert.equal(validBoundary.tempDir, validTemp)

    // Mocked AclSandbox init failure fails closed with UNSUPPORTED_CONTAINMENT
    const failingAclProvider = createWindowsAclContainmentProvider({
      tempDir: validTemp,
      platform: 'win32',
      loadWindowsAcl: async () => ({
        workspaceWriteSid: () => 'S-1-4-1-2',
        tempWriteSid: () => 'S-1-4-1-2-1',
        assertTempRootOutsideWorkspace: () => {},
        AclSandbox: class {
          async init() { throw new Error('SetNamedSecurityInfoW failed') }
          dispose() {}
        },
      }),
    })
    const initFail = await failingAclProvider.execute({ executable: 'cmd.exe', args: ['/c', 'echo x'], cwd: work, workspaceDir: work })
    assert.equal(initFail.ok, false)
    assert.equal(initFail.code, 'UNSUPPORTED_CONTAINMENT')

    // Mocked AclSandbox success verifies options and disposal
    let disposed = false
    let capturedOpts = null
    const mockAclProvider = createWindowsAclContainmentProvider({
      tempDir: validTemp,
      platform: 'win32',
      loadWindowsAcl: async () => ({
        workspaceWriteSid: (dir) => `S-1-4-ws-${path.basename(dir)}`,
        tempWriteSid: (dir) => `S-1-4-tmp-${path.basename(dir)}`,
        assertTempRootOutsideWorkspace: () => {},
        AclSandbox: class {
          constructor(opts) { capturedOpts = opts }
          async init() {}
          spawn({ command, args, cwd }) {
            return {
              pid: 4242,
              wait: async () => ({ stdout: Buffer.from(`ran:${command}:${args.join(',')}:${cwd}`), stderr: Buffer.alloc(0), exitCode: 0 }),
            }
          }
          dispose() { disposed = true }
        },
      }),
    })
    const okRes = await mockAclProvider.execute({ executable: 'cmd.exe', args: ['/c', 'echo', 'ok'], cwd: work, workspaceDir: work })
    assert.equal(okRes.ok, true)
    assert.equal(disposed, true)
    assert.equal(capturedOpts.mode, 'workspace-write')
    assert.deepEqual(capturedOpts.writableDirs, [work])
    assert.equal(capturedOpts.tempDir, validTemp)
    assert.equal(okRes.result.sandboxed, true)
    assert.equal(okRes.result.accessMode, 'restricted')
    assert.equal(okRes.result.containment, 'windows-acl')
    assert.match(okRes.result.stdout, /ran:cmd\.exe/)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('WindowsAclContainmentProvider real win32 execution confines cmd.exe inside workspaceDir', { skip: process.platform !== 'win32' }, async () => {
  const root = freshDir('axio-p4-realwin-')
  const work = path.join(root, 'workspace')
  const privTemp = path.join(root, 'priv-temp')
  const outsideTarget = path.join(root, 'escaped.txt')
  const insideTarget = path.join(work, 'inside.txt')
  fs.mkdirSync(work, { recursive: true })
  fs.mkdirSync(privTemp, { recursive: true })

  try {
    const provider = createWindowsAclContainmentProvider({ tempDir: privTemp })
    const audits = []
    const cli = createGrantedCli({
      executionMode: 'restricted',
      allowlist: ['cmd.exe'],
      workspaceDir: work,
      containmentProvider: provider,
      audit: (ev) => audits.push(ev),
    })

    // Confined child can write inside workspaceDir
    const insideRes = await cli.execute({ name: 'cli_run' }, { command: ['cmd.exe', '/c', 'echo ok>inside.txt'], cwd: work })
    assert.equal(insideRes.ok, true, JSON.stringify(insideRes))
    assert.equal(insideRes.result.sandboxed, true)
    assert.equal(insideRes.result.accessMode, 'restricted')
    assert.equal(insideRes.result.containment, 'windows-acl')
    assert.equal(fs.existsSync(insideTarget), true)

    // Confined child is denied writing outside workspaceDir by the OS ACL
    const outsideRes = await cli.execute({ name: 'cli_run' }, { command: ['cmd.exe', '/c', 'echo escape>..\\escaped.txt'], cwd: work })
    assert.equal(outsideRes.ok, false)
    assert.equal(outsideRes.result.sandboxed, true)
    assert.equal(outsideRes.result.accessMode, 'restricted')
    assert.equal(fs.existsSync(outsideTarget), false)
    assert.match(outsideRes.result.stderr, /Access is denied/i)

    assert.equal(audits.length, 2)
    assert.equal(audits[0].type, 'restricted.executed')
    assert.equal(audits[1].type, 'restricted.executed')
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('permission-dock unifies DSH approvals, bridge permission blocks, CLI grants, and sandbox full-access state', () => {
  const bridgeEvents = [
    { seq: 1, at: '2026-12-06T01:00:00Z', type: 'axio.task.permission.blocked', goalId: 'g1', taskId: 't1', payload: { mode: 'deny', decision: 'deny', sideEffectBlocked: true, violations: [{ path: '/etc/hosts' }] } },
    { seq: 2, at: '2026-12-06T01:01:00Z', type: 'axio.sandbox.full_access.toggled', payload: { enabled: true, reason: 'debug integration', by: 'operator', requestId: 'req-fa-1', at: '2026-12-06T01:01:00Z' } },
  ]
  const dshApprovals = [
    { id: 'apr-1', callId: 'call-9', kind: 'conversation.approval', status: 'pending', title: 'Run git push', description: 'git push origin feat', createdAt: '2026-12-06T01:02:00Z' },
  ]
  const auditEvents = [
    { type: 'privileged.authorized', grantId: 'g-1', owner: 'alice', accessMode: 'full-access', sandboxed: false, at: '2026-12-06T01:03:00Z' },
    { type: 'privileged.finished', grantId: 'g-1', pid: 900, exitCode: 0, timedOut: false, at: '2026-12-06T01:03:05Z' },
    { type: 'restricted.executed', accessMode: 'restricted', sandboxed: true, containment: 'windows-acl', executable: 'cmd.exe', exitCode: 0, ok: true, at: '2026-12-06T01:04:00Z' },
  ]

  const derived = deriveFullAccessState(bridgeEvents)
  assert.equal(derived.enabled, true)
  assert.equal(derived.reason, 'debug integration')

  const dock = buildUnifiedPermissionDock({ bridgeEvents, dshApprovals, auditEvents })
  assert.equal(dock.fullAccess.enabled, true)
  assert.equal(dock.summary.pending, 1)
  assert.equal(dock.summary.blocked, 1)
  assert.equal(dock.summary.bySource.dsh, 1)
  assert.equal(dock.summary.bySource.bridge, 4)

  for (const item of dock.items) {
    assert.equal(typeof item.id, 'string')
    assert.ok(item.source === 'dsh' || item.source === 'bridge')
    assert.equal(typeof item.kind, 'string')
    assert.equal(typeof item.status, 'string')
    assert.equal(typeof item.title, 'string')
    assert.ok(item.detail && typeof item.detail === 'object')
    assert.ok(Array.isArray(item.actions))
  }

  const dshItem = dock.items.find((i) => i.source === 'dsh')
  assert.equal(dshItem.kind, 'conversation.approval')
  assert.deepEqual(dshItem.actions, ['allow', 'reject'])

  const grantItem = dock.items.find((i) => i.id === 'bridge:grant:g-1')
  assert.equal(grantItem.status, 'executed')
  assert.equal(grantItem.detail.owner, 'alice')
})

test('routes.js serves /tasks/:id/diff, /tasks/:id/checkpoints, /adapters, and /permissions/dock cleanly', async () => {
  const home = freshDir('axio-p4-routes-')
  const store = new BridgeStore(home)
  store.load()
  store.acquireWriter()
  try {
    store.append('axio.goal.accepted', { goalId: 'g-r1', payload: { text: 'route test' } })
    store.append('axio.task.planned', { goalId: 'g-r1', taskId: 't-r1', payload: { taskId: 't-r1', name: 'work', executor: 'claude-code' } })
    store.append('axio.task.permission.blocked', { goalId: 'g-r1', taskId: 't-r1', payload: { mode: 'deny', decision: 'deny', violations: [] } })
    store.append('axio.sandbox.full_access.toggled', { payload: { enabled: true, reason: 'route check', by: 'op', requestId: 'req-1', at: '2026-12-06T01:10:00Z' } })

    const registry = new ExecutorRegistry()
    registry.register({ id: 'claude-code', label: 'Claude Code', binary: 'claude', async detect() { return { available: true, version: '2.1.0', binaryPath: '/usr/bin/claude' } }, async start() {} })
    registry.register({ id: 'codex', label: 'Codex CLI', binary: 'codex', async detect() { return { available: false, error: 'not found' } }, async start() {} })
    registry.register({ id: 'opencode', label: 'OpenCode CLI', binary: 'opencode', async detect() { return { available: true, version: '1.3.0', binaryPath: '/usr/bin/opencode' } }, async start() {} })
    registry.register({ id: 'gemini-cli', label: 'Gemini CLI', binary: 'gemini', async detect() { return { available: false, error: 'not found' } }, async start() {} })

    const engine = {
      executors: registry,
      fullAccess: { enabled: true, reason: 'route check', by: 'op', requestId: 'req-1', at: '2026-12-06T01:10:00Z' },
      diffTask(taskId) {
        return { ok: true, taskId, source: 'git-worktree', branch: 'axio/t-r1', stat: ' 1 file changed', files: [{ path: 'a.js', status: 'M', additions: 2, deletions: 0 }], patch: '+const a = 1' }
      },
      listTaskCheckpoints() {
        return [{ turn: 1, ref: 'refs/axio/checkpoints/t-r1/1', sha: '0123456789abcdef0123456789abcdef01234567', message: 'cp 1', timestamp: '2026-12-06T01:05:00Z' }]
      },
    }

    const handle = createBridgeHandler({
      store,
      engine,
      commandPlane: { surface: () => ({ commands: [] }), execute: async () => ({ ok: true }) },
      instanceId: 'test-inst',
      getDshApprovals: async () => [{ id: 'dsh-1', title: 'Approve shell', status: 'pending' }],
    })

    const diffOk = await handle({ method: 'GET', pathname: '/tasks/t-r1/diff', query: new URLSearchParams(), body: {} })
    assert.equal(diffOk.status, 200)
    assert.equal(diffOk.body.ok, true)
    assert.equal(diffOk.body.branch, 'axio/t-r1')
    assert.equal(diffOk.body.files.length, 1)

    const diff404 = await handle({ method: 'GET', pathname: '/tasks/missing/diff', query: new URLSearchParams(), body: {} })
    assert.equal(diff404.status, 404)

    const cpOk = await handle({ method: 'GET', pathname: '/tasks/t-r1/checkpoints', query: new URLSearchParams(), body: {} })
    assert.equal(cpOk.status, 200)
    assert.equal(cpOk.body.checkpoints.length, 1)
    assert.equal(cpOk.body.checkpoints[0].turn, 1)

    const cp404 = await handle({ method: 'GET', pathname: '/tasks/missing/checkpoints', query: new URLSearchParams(), body: {} })
    assert.equal(cp404.status, 404)

    const adaptersRes = await handle({ method: 'GET', pathname: '/adapters', query: new URLSearchParams(), body: {} })
    assert.equal(adaptersRes.status, 200)
    assert.equal(adaptersRes.body.ok, true)
    const claude = adaptersRes.body.adapters.find((a) => a.id === 'claude-code')
    const codex = adaptersRes.body.adapters.find((a) => a.id === 'codex')
    assert.equal(claude?.probe?.state, 'HEALTHY')
    assert.equal(claude?.version, '2.1.0')
    assert.equal(codex?.probe?.state, 'OFFLINE')

    const dockRes = await handle({ method: 'GET', pathname: '/permissions/dock', query: new URLSearchParams(), body: {} })
    assert.equal(dockRes.status, 200)
    assert.equal(dockRes.body.ok, true)
    assert.equal(dockRes.body.fullAccess.enabled, true)
    assert.equal(dockRes.body.summary.bySource.dsh, 1)
    assert.ok(dockRes.body.summary.bySource.bridge >= 2)

    // 501-safe when engine lacks diffTask/listTaskCheckpoints
    const bareHandle = createBridgeHandler({
      store,
      engine: {},
      commandPlane: { surface: () => ({ commands: [] }), execute: async () => ({ ok: true }) },
      instanceId: 'bare',
    })
    const diff501 = await bareHandle({ method: 'GET', pathname: '/tasks/t-r1/diff', query: new URLSearchParams(), body: {} })
    assert.equal(diff501.status, 501)
    const cp501 = await bareHandle({ method: 'GET', pathname: '/tasks/t-r1/checkpoints', query: new URLSearchParams(), body: {} })
    assert.equal(cp501.status, 501)
  } finally {
    store.close()
    fs.rmSync(home, { recursive: true, force: true })
  }
})

test('orchestration-views surfaces workspace, checkpoints, merge metadata on tasks and permissionDock in views', () => {
  const events = [
    { seq: 1, at: '2026-12-06T00:00:01Z', type: 'axio.goal.accepted', goalId: 'g1', payload: { text: 'wt goal' } },
    { seq: 2, at: '2026-12-06T00:00:02Z', type: 'axio.task.planned', goalId: 'g1', taskId: 't1', payload: { taskId: 't1', name: 'wt-task', executor: 'claude-code' } },
    { seq: 3, at: '2026-12-06T00:00:03Z', type: 'axio.task.workspace.allocated', goalId: 'g1', taskId: 't1', payload: { mode: 'worktree', dir: '/tmp/wt/t1', branch: 'axio/t1', baseRef: 'main' } },
    { seq: 4, at: '2026-12-06T00:00:04Z', type: 'axio.task.checkpoint', goalId: 'g1', taskId: 't1', payload: { turn: 1, ref: 'refs/axio/checkpoints/t1/1', sha: 'aaaabbbb', changed: true, message: 'step 1' } },
    { seq: 5, at: '2026-12-06T00:00:05Z', type: 'axio.task.merge.conflict', goalId: 'g1', taskId: 't1', payload: { branch: 'axio/t1', targetBranch: 'main', conflicts: ['README.md'], aborted: true } },
    { seq: 6, at: '2026-12-06T00:00:06Z', type: 'axio.sandbox.full_access.toggled', payload: { enabled: false, reason: 'locked down', by: 'operator', requestId: 'req-2' } },
  ]
  const projection = buildOrchestrationProjection(events, { generatedAt: 'X' })
  const views = buildOrchestrationViews(projection, events)
  const task = views.board.goals[0].tasks[0]
  assert.equal(task.workspace?.branch, 'axio/t1')
  assert.equal(task.checkpoints.length, 1)
  assert.equal(task.checkpoints[0].turn, 1)
  assert.equal(task.merge?.status, 'merge_conflict')
  assert.deepEqual(task.merge?.conflicts, ['README.md'])
  assert.ok(views.permissionDock)
  assert.equal(views.permissionDock.fullAccess.enabled, false)
  assert.equal(views.permissionDock.fullAccess.reason, 'locked down')
})

test('lib/client.js renders PermissionsPopoverBody, TaskWorktreeSection, and BYOA adapters cleanly', () => {
  const source = fs.readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
  let factory
  const sandbox = {
    window: { __ModuleLoader__: { load: (def) => { factory = def.factory } } },
    console,
    URL,
    AbortSignal: globalThis.AbortSignal,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    fetch: () => Promise.resolve({ ok: false }),
  }
  sandbox.globalThis = sandbox
  vm.runInNewContext(source, sandbox)
  const exports = factory((id) => (id === 'react'
    ? {
      createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
      Fragment: 'Fragment',
      createContext: (def) => ({ _currentValue: def }),
      useContext: (ctx) => ctx?._currentValue,
      forwardRef: (fn) => fn,
      memo: (c) => c,
      useCallback: (fn) => fn,
      useEffect: () => {},
      useLayoutEffect: () => {},
      useMemo: (fn) => fn(),
      useState: (val) => [typeof val === 'function' ? val() : val, () => {}],
      useRef: (init) => ({ current: init ?? null }),
      useSyncExternalStore: (_sub, getSnap) => getSnap(),
    }
    : id === 'react-dom'
      ? { createPortal: (node) => node }
      : id === '@deepseek-ai/dsh-client-store'
        ? {
          createSnapshotStore: (initial) => {
            let s = initial
            return { getSnapshot: () => s, get: () => s, set: (v) => { s = v }, update: (fn) => fn(s), subscribe: () => () => {} }
          },
        }
        : {}))

  const flatten = (n) => (Array.isArray(n) ? n.flatMap(flatten) : (!n || typeof n !== 'object') ? [n] : [n, ...flatten(n.children)])
  const { PermissionsPopoverBody, TaskWorktreeSection } = exports.__v4

  const dockTree = flatten(PermissionsPopoverBody({
    data: {
      views: {
        permissionDock: {
          fullAccess: { enabled: false },
          items: [{ id: 'dsh:1', source: 'dsh', kind: 'conversation.approval', status: 'pending', title: 'Allow bash', detail: { summary: 'npm test' } }],
        },
      },
    },
    commands: new Set(['sandbox.toggleFullAccess']),
    onCommand: () => {},
    busy: false,
  }))
  assert.ok(dockTree.some((el) => el?.props?.['data-axio-permission-dock'] === 'true'))
  assert.ok(dockTree.some((el) => el?.props?.attributes?.['data-axio-full-access-toggle'] === 'true'))
  assert.ok(dockTree.some((el) => el?.props?.['data-axio-permission-item'] === 'dsh:1'))

  const wtTree = flatten(TaskWorktreeSection({
    task: {
      taskId: 't-wt',
      name: 'wt-task',
      status: 'merge_conflict',
      attempts: { count: 1 },
      workspace: { mode: 'worktree', status: 'allocated', branch: 'axio/t-wt', baseRef: 'main' },
      checkpoints: [{ turn: 1, sha: '1234567890abcdef', message: 'turn 1' }],
      merge: { status: 'merge_conflict', conflicts: ['file.js'] },
    },
    replaySeq: null,
    commands: new Set(['task.rollback', 'task.merge', 'task.pr']),
    onCommand: () => {},
    busy: false,
  }))
  assert.ok(wtTree.some((el) => el?.props?.['data-axio-detail-worktree'] === 'true'))
  assert.ok(wtTree.some((el) => el?.props?.attributes?.['data-axio-task-cmd'] === 't-wt:task.rollback'))
  assert.ok(wtTree.some((el) => el?.props?.attributes?.['data-axio-task-cmd'] === 't-wt:task.merge'))
})
