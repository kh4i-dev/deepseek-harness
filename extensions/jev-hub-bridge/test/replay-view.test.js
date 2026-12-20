import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

function createReactStub() {
  return {
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
    Fragment: 'Fragment',
    createContext: (def) => ({ Provider: 'ContextProvider', Consumer: 'ContextConsumer', _currentValue: def }),
    useContext: (ctx) => ctx?._currentValue,
    forwardRef: (fn) => fn,
    memo: (c) => c,
    useCallback: (fn) => fn,
    useEffect: () => {},
    useLayoutEffect: () => {},
    useMemo: (fn) => fn(),
    useRef: (init) => ({ current: init ?? null }),
    useReducer: (_reducer, initial) => [initial, () => undefined],
    useState: (val) => [typeof val === 'function' ? val() : val, () => {}],
    useSyncExternalStore: (_sub, getSnap) => getSnap(),
  }
}

function loadUiV4() {
  const source = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
  let factory
  const sandbox = {
    window: { __ModuleLoader__: { load: (def) => { factory = def.factory } } },
    console,
    URL,
    AbortSignal: globalThis.AbortSignal,
    structuredClone: globalThis.structuredClone,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    fetch: () => Promise.resolve({ ok: false }),
  }
  sandbox.globalThis = sandbox
  vm.runInNewContext(source, sandbox)
  const exports = factory((id) => {
    if (id === 'react') return createReactStub()
    if (id === 'react-dom') return { createPortal: (node) => node }
    if (id === '@deepseek-ai/dsh-client-store') {
      return {
        createSnapshotStore: (initial) => {
          let state = initial
          return {
            getSnapshot: () => state,
            get: () => state,
            set: (next) => { state = next },
            update: (fn) => { fn(state) },
            subscribe: () => () => {},
          }
        },
      }
    }
    return {}
  })
  return exports.__v4
}

function flatten(node) {
  if (Array.isArray(node)) return node.flatMap(flatten)
  if (!node || typeof node !== 'object') return [node]
  return [node, ...flatten(node.children)]
}

test('buildMissionFlowGraph builds 3-tier Dagre Leader -> Workers -> VerifyGate DAG & Swarm edges in TB and LR', () => {
  const { buildMissionFlowGraph } = loadUiV4()
  const goal = {
    goalId: 'g-dag',
    plannerModel: 'deepseek-chat',
    projectDir: 'E:/Workspace/Projects/Axioren',
    tasks: [
      { taskId: 't1', name: 'ui', status: 'done', dependencies: [], dispatcher: { model: 'minimax-m3.1' }, workspace: { branch: 'axio-wt-t1' } },
      { taskId: 't2', name: 'state', status: 'running', dependencies: [], dispatcher: { model: 'glm-5.3' }, workspace: { branch: 'axio-wt-t2' } },
      { taskId: 't3', name: 'tests', status: 'accepted', dependencies: ['t1', 't2'], executor: { id: 'claude-code' } },
    ],
  }
  const exchanges = [
    { seq: 5, kind: 'swarm', goalId: 'g-dag', from: 'ui', to: 'tests', topic: 'contract', summary: 'DOM ids ready' },
  ]

  const tb = buildMissionFlowGraph({ goal, exchanges, direction: 'TB', layers: { dag: true, swarm: true, diff: true } })
  assert.equal(tb.isRepoLive, false)
  assert.equal(tb.nodes.length, 5)
  const leader = tb.nodes.find((n) => n.data.kind === 'leader')
  const t1 = tb.nodes.find((n) => n.id === 't1')
  const t3 = tb.nodes.find((n) => n.id === 't3')
  const gate = tb.nodes.find((n) => n.data.kind === 'gate')
  assert.ok(leader.position.y < t1.position.y && t1.position.y < t3.position.y && t3.position.y < gate.position.y)
  assert.ok(tb.edges.some((e) => e.data?.layer === 'swarm' && e.source === 't1' && e.target === 't3'))

  const lr = buildMissionFlowGraph({ goal, exchanges, direction: 'LR', layers: { dag: true, swarm: true, diff: true } })
  const lrLeader = lr.nodes.find((n) => n.data.kind === 'leader')
  const lrGate = lr.nodes.find((n) => n.data.kind === 'gate')
  assert.ok(lrLeader.position.x < lrGate.position.x)
})

test('buildLiveRepoFlowGraph generates live RepoLiveNode topology when no mission exists', () => {
  const { buildLiveRepoFlowGraph } = loadUiV4()
  const live = buildLiveRepoFlowGraph({
    project: { path: 'E:/Workspace/Projects/Axioren', title: 'Axioren', isGit: true, branch: 'rust' },
    catalog: {
      loaded: true,
      nimConfigured: true,
      defaultModel: 'deepseek-chat',
      groups: [{ id: 'deepseek', name: 'DeepSeek', models: [{ id: 'deepseek-chat', name: 'DeepSeek V3.2' }] }],
      failures: [],
      models: [],
      byoaAgents: [{ id: 'claude-code', displayName: 'Claude Code', available: true, state: 'HEALTHY', detail: 'ok' }],
      runtime: { workspaceMode: 'worktree', maxWorkers: 4, reviewerMode: 'deterministic', sidecar: true },
      project: null,
    },
    executors: [],
    direction: 'TB',
  })
  assert.equal(live.isRepoLive, true)
  assert.equal(live.nodes.length, 3) // Repo root + DeepSeek + Claude Code
  assert.equal(live.edges.length, 2)
})

test('TimeTravelScrubber distinguishes LIVE vs REPLAY state and triggers resume/select handlers', () => {
  const { TimeTravelScrubber } = loadUiV4()
  let resumed = 0

  const liveTree = flatten(TimeTravelScrubber({
    timeline: [{ seq: 1 }, { seq: 5 }],
    headSeq: 5,
    mode: 'live',
    replaySeq: null,
    onSelectSeq: () => {},
    onResumeLive: () => { resumed += 1 },
  }))
  assert.ok(liveTree.some((el) => typeof el === 'string' && el === 'LIVE · #5'))

  const replayTree = flatten(TimeTravelScrubber({
    timeline: [{ seq: 1 }, { seq: 5 }],
    headSeq: 5,
    mode: 'replay',
    replaySeq: 2,
    onSelectSeq: () => {},
    onResumeLive: () => { resumed += 1 },
  }))
  const resumeBtn = replayTree.find((el) => el?.type === 'button' && el.children?.includes?.('REPLAY #2 · Live ↻'))
  assert.ok(resumeBtn)
  resumeBtn.props.onClick()
  assert.equal(resumed, 1)
})

test('OrchestrateToolbarControls renders inline pills without any second textarea, and ActiveMissionStrip stays hidden when idle', () => {
  const { OrchestrateToolbarControls, ActiveMissionStrip, setSessionOrchestrate } = loadUiV4()
  setSessionOrchestrate('sess-1', true)

  const toolbarTree = flatten(OrchestrateToolbarControls({
    sessionId: 'sess-1',
    useSessions: (sel) => sel({ byId: { 'sess-1': { cwd: 'E:\\Workspace\\Projects\\Axioren' } } }),
    useInput: (sel) => sel({ draft: 'Build Pomodoro app' }),
    openGraphTab: () => {},
  }))
  assert.ok(toolbarTree.some((el) => el?.props?.['data-axio-inline-toolbar'] === 'true'))
  assert.ok(toolbarTree.some((el) => el?.props?.['data-axio-mode-segment'] === 'true'))
  assert.ok(toolbarTree.some((el) => el?.props?.['data-axio-orchestrate-toggle'] === 'true'))
  assert.ok(toolbarTree.some((el) => el?.props?.['data-axio-swarm-config'] === 'true'))
  assert.equal(toolbarTree.some((el) => el?.props?.['data-axio-toolbar-graph'] === 'true'), false)
  assert.equal(toolbarTree.some((el) => el?.type === 'textarea'), false)

  // When idle and no plan preview / active run, ActiveMissionStrip returns null (no extra box above InputBar!)
  const stripResult = ActiveMissionStrip({
    sessionId: 'sess-1',
    useSessions: (sel) => sel({ byId: { 'sess-1': { cwd: 'E:\\Workspace\\Projects\\Axioren' } } }),
    useInput: (sel) => sel({ draft: 'Build Pomodoro app' }),
    openGraphTab: () => {},
  })
  assert.equal(stripResult, null)
})
