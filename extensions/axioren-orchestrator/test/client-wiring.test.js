// Client wiring tests for AXIOREN UI v4 (Single Composer 1B + React Flow & Dagre + Graph-First Project Studio).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const BUNDLE = fileURLToPath(new URL('../lib/client.js', import.meta.url))

function createReactStub() {
  return {
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
    Fragment: 'Fragment',
    createContext: (def) => ({ Provider: 'ContextProvider', Consumer: 'ContextConsumer', _currentValue: def }),
    useContext: (ctx) => ctx?._currentValue,
    forwardRef: (fn) => fn,
    memo: (c) => c,
    useCallback: (fn) => fn,
    useEffect: () => undefined,
    useLayoutEffect: () => undefined,
    useMemo: (fn) => fn(),
    useRef: (initial) => ({ current: initial ?? null }),
    useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => undefined],
    useReducer: (reducer, initial) => [reducer(initial), () => undefined],
    useSyncExternalStore: (_sub, getSnap) => getSnap(),
  }
}

function loadClient({ withSidebarRight = true, withConversation = true, savedSelection = null, storage = new Map(), projection = {}, services = {}, fetchImpl = null, abortSignal = globalThis.AbortSignal } = {}) {
  const selectedPanels = []
  const requests = []
  const intervals = []
  const registrations = []
  const rightTabs = []
  const interceptors = []
  const timeouts = []
  let nextTimeoutId = 1
  const slots = {
    inject: (_slot, fn) => { fn() },
    register: (options) => { registrations.push(options); return () => undefined },
    provideRoot: () => () => undefined,
    entries: () => [],
    entriesOfSlot: () => [],
    subscribe: () => () => undefined,
    installLocale: () => undefined,
  }
  const ctx = {
    slots,
    effect: (fn) => fn(),
    inject: (deps, fn) => {
      if (deps.includes('sidebarRightTabs') && withSidebarRight) {
        fn({
          effect: (f) => f(),
          sidebarRightTabs: { register: (tab) => { rightTabs.push(tab); return () => undefined } },
        })
      }
      if (deps.includes('conversation') && withConversation) {
        fn({
          conversation: {
            registerSubmitInterceptor: (handler) => { interceptors.push(handler); return () => undefined },
          },
        })
      }
    },
    logger: { warn: () => undefined, info: () => undefined },
    get: (name) => name === 'layout' ? { selectPanel: (key) => { selectedPanels.push(key) } } : services[name],
    reflect: { provide: () => () => undefined },
  }
  let factory
  const sandbox = {
    window: { __ModuleLoader__: { load: (definition) => { factory = definition.factory } }, confirm: () => true },
    console,
    fetch: (url, init) => {
      requests.push({ url, body: init?.body ? JSON.parse(init.body) : null, init })
      if (typeof fetchImpl === 'function') return fetchImpl(url, init)
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(projection) })
    },
    localStorage: { getItem: (key) => (key === 'dsh.sessions.current' ? savedSelection : storage.get(key) ?? null), setItem: (key, value) => { storage.set(key, value) } },
    setInterval: (fn) => { intervals.push(fn); return 0 },
    clearInterval: () => undefined,
    setTimeout: (fn, ms) => {
      const entry = { id: nextTimeoutId++, fn, ms: ms ?? 0, cleared: false, fired: false }
      timeouts.push(entry)
      return entry.id
    },
    clearTimeout: (id) => {
      const entry = timeouts.find((item) => item.id === id)
      if (entry) entry.cleared = true
    },
    URL,
    AbortSignal: abortSignal,
    structuredClone: globalThis.structuredClone,
  }
  sandbox.globalThis = sandbox
  vm.runInNewContext(readFileSync(BUNDLE, 'utf8'), sandbox, { filename: BUNDLE })
  assert.equal(typeof factory, 'function', 'the bundle must register a factory')
  const reactStub = createReactStub()
  const plugin = factory((id) => {
    if (id === 'react') return reactStub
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
            subscribe: () => () => undefined,
          }
        },
      }
    }
    return {}
  })
  plugin.apply(ctx)
  const activeTimeouts = () => timeouts.filter((entry) => !entry.cleared && !entry.fired)
  const runNextTimeout = async () => {
    const entry = activeTimeouts()[0]
    if (!entry) return false
    entry.fired = true
    entry.fn()
    await new Promise((resolve) => setImmediate(resolve))
    return true
  }
  return {
    registrations, rightTabs, interceptors, plugin, selectedPanels, requests, timeouts,
    tick: () => { for (const fn of intervals) fn() },
    activeTimeouts,
    runNextTimeout,
  }
}

function deferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => { resolve = res; reject = rej })
  return { promise, resolve, reject }
}

function jsonResponse(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) }
}

test('UI v8 registers Unified Single-Shell controls, interceptor, footer Providers trigger, Toast/Radial overlays, and Right Sidebar Inspector tab', () => {
  const { registrations, rightTabs, interceptors } = loadClient()

  // Unified Single-Shell: exactly one global main panel — 'axio-workspace'
  // (G5/D2, opened by the synced ui-sidebar navigation row) — with its single
  // sidebar.panellist entry; no other fullscreen studio panel returns.
  const mainEntries = registrations.filter((entry) => entry.name === 'main')
  assert.equal(mainEntries.length, 1)
  assert.equal(mainEntries[0].key, 'axio-workspace')
  const panellistEntries = registrations.filter((entry) => entry.name === 'sidebar.panellist')
  assert.equal(panellistEntries.length, 1)
  assert.equal(panellistEntries[0].id, 'axio-workspace')
  assert.equal(panellistEntries[0].order, -100)

  assert.equal(registrations.some((e) => e.name === 'sidebar.footer.action' && e.id === 'axio-workspace-status'), true)
  assert.equal(registrations.some((e) => e.name === 'conversation.input.left' && e.id === 'axio-orchestrate-controls'), true)
  assert.equal(registrations.some((e) => e.name === 'conversation.input.dock' && e.id === 'axio-active-mission-strip'), true)
  const placeholderEntry = registrations.find(
    (e) => e.name === 'conversation.input.placeholder' && e.id === 'axio-orchestrate-placeholder',
  )
  assert.ok(placeholderEntry, 'must register conversation.input.placeholder')
  assert.equal(typeof placeholderEntry.select, 'function', 'chain slot requires select(owner)')
  assert.equal(placeholderEntry.select({ sessionId: 'sess-1' }), 'sess-1')
  assert.equal(placeholderEntry.select({}), null)
  assert.equal(registrations.some((e) => e.name === 'conversation.session.header.actions' && e.id === 'axio-header-graph'), true)
  assert.equal(registrations.some((e) => e.name === 'shell.overlay' && e.id === 'axio-toast-banner'), true)
  assert.equal(registrations.some((e) => e.name === 'shell.overlay' && e.id === 'axio-radial-menu'), true)
  assert.equal(registrations.some((e) => e.name === 'sidebar.right.pane.tab' && e.key === 'axio-graph'), true)

  assert.equal(rightTabs.length, 1)
  assert.equal(rightTabs[0].id, 'axio-graph')
  assert.equal(rightTabs[0].priority, 'extension')
  assert.equal(interceptors.length, 1, 'must register single-composer submit interceptor')
})

test('the bridge registers AXIOREN crystal/element brand identity on sidebar and hero slots', () => {
  const { registrations } = loadClient()
  assert.equal(registrations.some((e) => e.name === 'sidebar.brand.mark' && e.id === 'axio-sidebar-mark' && e.priority === -10), true)
  assert.equal(registrations.some((e) => e.name === 'sidebar.brand.name' && e.id === 'axio-sidebar-name' && e.priority === -10), true)
  assert.equal(registrations.some((e) => e.name === 'conversation.hero.brand.mark' && e.id === 'axio-element-mark' && e.priority === -10), true)
  assert.equal(registrations.some((e) => e.name === 'conversation.hero.brand.name' && e.id === 'axio-element-name' && e.priority === -10), true)
})

test('UI v8 eliminates hardcoded NIM presets, duplicate ProjectPicker, and second composer textarea', () => {
  const source = readFileSync(BUNDLE, 'utf8')
  assert.doesNotMatch(source, /FALLBACK_NIM_MODELS/)
  assert.doesNotMatch(source, /TEAM_PRESETS/)
  assert.doesNotMatch(source, /3 Fast NIM/)
  assert.doesNotMatch(source, /function ProjectPicker\(/)
  assert.doesNotMatch(source, /ax-dispatch-textarea/)
})

test('UI v8 bundles React Flow + Dagre, SSE stream client, PortalPopover, Segmented Mode Switcher, Swarm Config, and Inspector tab', () => {
  const source = readFileSync(BUNDLE, 'utf8')
  assert.match(source, /EventSource\(`\/axio-bridge\/stream\?since=/)
  assert.match(source, /react-flow/)
  assert.match(source, /PortalPopover/)
  assert.match(source, /ax-mode-seg/)
  assert.match(source, /data-axio-swarm-config/)
  assert.match(source, /OrchestrateToolbarControls/)
  assert.match(source, /ActiveMissionStrip/)
  assert.match(source, /RightSidebarGraphTab/)
  assert.match(source, /ax-orchestrate-panel/)
  assert.match(source, /data-axio-workspace/)
})

test('every ax- class the components use has a rule in the stylesheet', () => {
  const root = fileURLToPath(new URL('../src/client/', import.meta.url))
  const styles = readFileSync(`${root}styles.ts`, 'utf8')
  const defined = new Set([...styles.matchAll(/\.(ax-[a-z0-9-]+)/g)].map((m) => m[1]))
  const missing = new Set()
  for (const file of readdirSync(root, { recursive: true }).filter((name) => name.endsWith('.tsx'))) {
    for (const [, names] of readFileSync(`${root}${file}`, 'utf8').matchAll(/className="([^"]+)"/g)) {
      for (const name of names.split(/\s+/)) if (name.startsWith('ax-') && !defined.has(name)) missing.add(`${file}: ${name}`)
    }
  }
  assert.deepEqual([...missing], [])
})

test('a reload keeps the open conversation; only a first boot lands on the workspace panel', () => {
  const landed = (saved) => {
    const { selectedPanels, tick } = loadClient({ savedSelection: saved })
    tick()
    return selectedPanels
  }
  assert.deepEqual(landed(null), ['axio-workspace'])
  assert.deepEqual(landed('{}'), ['axio-workspace'])
  assert.deepEqual(landed('{"sessionId":"session-1"}'), [])
})

test('a session left in Swarm mode is still in Swarm mode after a reload', () => {
  const storage = new Map()
  const { setSessionOrchestrate } = loadClient({ storage }).plugin.__v4
  setSessionOrchestrate('s-swarm', true)
  setSessionOrchestrate('s-direct', true)
  setSessionOrchestrate('s-direct', false)
  const reloaded = loadClient({ storage }).plugin.__v4.sessionModeStore.getSnapshot().orchestrateBySession
  assert.deepEqual({ ...reloaded }, { 's-swarm': true })
})

/** Expand function components and collect every text leaf of a stub-rendered tree. */
function textOf(node) {
  if (node === null || node === undefined || typeof node === 'boolean') return ''
  if (typeof node !== 'object') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join(' ')
  if (typeof node.type === 'function') return textOf(node.type({ ...node.props, children: node.children }))
  return node.children.map(textOf).join(' ')
}

test('a running mission is shown above the composer in Swarm mode, with the reason of a blocked worker', async () => {
  const goal = {
    goalId: 'goal-1', sessionId: 'sess-1', text: 'Add two helpers',
    tasks: [
      { taskId: 't1', name: 'add-clamp', status: 'running', executor: { assigned: 'opencode' } },
      { taskId: 't2', name: 'add-docs', status: 'blocked', statusReason: 'token budget reached', executor: { assigned: 'axio-dispatcher' } },
    ],
  }
  const { plugin } = loadClient({ projection: { ok: true, headSeq: 3, timeline: [], views: { board: { goals: [goal] } } } })
  const { ActiveMissionStrip, orchestration, setSessionOrchestrate } = plugin.__v4
  await orchestration.refresh()
  assert.equal(ActiveMissionStrip({ sessionId: 'sess-1' }), null, 'direct chat keeps the composer clean')

  setSessionOrchestrate('sess-1', true)
  const shown = textOf(ActiveMissionStrip({ sessionId: 'sess-1' }))
  for (const expected of ['Add two helpers', 'add-clamp', 'add-docs', 'token budget reached', '0/2 done']) {
    assert.ok(shown.includes(expected), `${expected} missing from: ${shown}`)
  }
  assert.equal(ActiveMissionStrip({ sessionId: 'sess-2' }), null, 'another session does not show this mission')
})

test('a running task shows its requested model, then the actual dispatcher model after completion', async () => {
  const render = async (task) => {
    const goal = { goalId: 'goal-m', sessionId: 'sess-m', text: 'Model mission', tasks: [task] }
    const { plugin } = loadClient({ projection: { ok: true, headSeq: 3, timeline: [], views: { board: { goals: [goal] } } } })
    const { ActiveMissionStrip, orchestration, setSessionOrchestrate } = plugin.__v4
    await orchestration.refresh()
    setSessionOrchestrate('sess-m', true)
    return textOf(ActiveMissionStrip({ sessionId: 'sess-m' }))
  }
  const running = await render({ taskId: 't1', name: 'work', status: 'running', requestedModel: 'vendor/requested-model', executor: { assigned: 'axio-dispatcher' } })
  assert.ok(running.includes('requested-model'), `requested model missing from: ${running}`)
  assert.ok(!running.includes('Dispatcher'), `running task must not show Dispatcher: ${running}`)

  const done = await render({ taskId: 't1', name: 'work', status: 'done', requestedModel: 'vendor/requested-model', dispatcher: { model: 'vendor/actual-model' }, executor: { assigned: 'axio-dispatcher' } })
  assert.ok(done.includes('actual-model'), `actual model missing from: ${done}`)
  assert.ok(!done.includes('requested-model'), `finished task must show the actual model: ${done}`)
})

/** First element of a stub-rendered tree that the predicate accepts. */
function findElement(node, accepts) {
  if (node === null || typeof node !== 'object') return null
  if (Array.isArray(node)) return node.map((child) => findElement(child, accepts)).find(Boolean) ?? null
  if (accepts(node)) return node
  return findElement(typeof node.type === 'function' ? node.type({ ...node.props, children: node.children }) : node.children, accepts)
}

test('the Orchestrate panel reopens the session of a mission, and New session does not land on that session again', async () => {
  const goal = { goalId: 'goal-1', sessionId: 'sess-1', text: 'Add two helpers', tasks: [{ taskId: 't1', status: 'running' }] }
  const opened = []
  const created = []
  let reused = 0
  const services = {
    uiWorkspace: { openSession: (id) => opened.push(id), startSession: () => { reused += 1 } },
    sessions: { create: async (request) => { created.push({ ...request }); return 'sess-new' } },
    workspaces: { list: { getSnapshot: () => ({ items: [{ workspaceId: 'ws-1', sessionIds: ['sess-1'] }] }) } },
  }
  const client = loadClient({
    services, savedSelection: JSON.stringify({ sessionId: 'sess-1' }),
    projection: { ok: true, headSeq: 3, timeline: [], views: { board: { goals: [goal] } } },
  })
  const { OrchestrateWorkspacePanel, orchestration, sessionModeStore } = client.plugin.__v4
  const actions = client.registrations.find((entry) => entry.name === 'main').inject()
  actions.onNewSession()
  assert.equal(reused, 1, 'without a mission the shell decides which session to open')

  await orchestration.refresh()
  const row = findElement({ type: OrchestrateWorkspacePanel, props: actions, children: [] }, (node) => node.type === 'button' && textOf(node).includes('Add two helpers'))
  row.props.onClick()
  assert.deepEqual(opened, ['sess-1'])
  assert.equal(sessionModeStore.getSnapshot().orchestrateBySession['sess-1'], true)

  actions.onNewSession()
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(created, [{ workspaceId: 'ws-1' }])
  assert.deepEqual(opened, ['sess-1', 'sess-new'])
  assert.equal(reused, 1)
})

test('Stop on a mission stops every running worker, not only the first', async () => {
  const tasks = ['t1', 't2', 't3'].map((taskId) => ({ taskId, name: taskId, status: 'running', executor: { assigned: 'axio-dispatcher' } }))
  const { plugin, requests } = loadClient({
    projection: {
      ok: true, headSeq: 9, timeline: [], surface: { commands: ['worker.stop'] },
      stoppable: tasks.map(({ taskId }) => ({ taskId, expectedFence: 1, expectedStateVersion: 9 })),
      views: { board: { goals: [{ goalId: 'goal-1', sessionId: 'sess-1', text: 'x', tasks }] } },
    },
  })
  const { ActiveMissionStrip, orchestration, setSessionOrchestrate } = plugin.__v4
  await orchestration.refresh()
  setSessionOrchestrate('sess-1', true)
  findElement(ActiveMissionStrip({ sessionId: 'sess-1' }), (el) => el.type === 'button' && textOf(el).trim() === 'Stop').props.onClick()
  await new Promise((resolve) => setImmediate(resolve))

  const stops = requests.filter((r) => r.body?.command === 'worker.stop').map((r) => r.body.payload)
  assert.deepEqual(stops.map((p) => p.taskId), ['t1', 't2', 't3'])
  assert.ok(stops.every((p) => p.expectedFence === 1 && !('expectedStateVersion' in p)), 'the journal head moves with every stop')
})

test('Stop says so when only checks are left to finish', async () => {
  const { plugin, requests } = loadClient({
    projection: {
      ok: true, headSeq: 9, timeline: [], surface: { commands: ['worker.stop'] }, stoppable: [],
      views: { board: { goals: [{ goalId: 'goal-1', sessionId: 'sess-1', text: 'x', tasks: [{ taskId: 't1', name: 't1', status: 'running', executor: { assigned: 'axio-dispatcher' } }] }] } },
    },
  })
  const { ActiveMissionStrip, orchestration, sessionModeStore, setSessionOrchestrate } = plugin.__v4
  await orchestration.refresh()
  setSessionOrchestrate('sess-1', true)
  findElement(ActiveMissionStrip({ sessionId: 'sess-1' }), (el) => el.type === 'button' && textOf(el).trim() === 'Stop').props.onClick()
  await new Promise((resolve) => setImmediate(resolve))
  assert.match(JSON.stringify(sessionModeStore.getSnapshot()), /No worker is running/)
  assert.equal(requests.some((r) => r.body?.command === 'worker.stop'), false)
})

test('graph padding is a percentage: React Flow 13 truncates a ratio such as 0.24 to zero pixels', () => {
  const source = readFileSync(new URL('../src/client/components/TopologyFlow.tsx', import.meta.url), 'utf8')
  assert.doesNotMatch(source, /padding:\s*0\.\d/)
})

test('a task stopped by the operator is shown as Stopped with an idle dot, not Blocked', async () => {
  const goal = {
    goalId: 'goal-stop', sessionId: 'sess-stop', text: 'Stop me',
    tasks: [
      { taskId: 't1', name: 'stop-me', status: 'blocked', statusReason: 'cancelled by operator: stopped by user' },
      { taskId: 't2', name: 'real-block', status: 'blocked', statusReason: 'token budget reached' },
    ],
  }
  const { plugin } = loadClient({ projection: { ok: true, headSeq: 3, timeline: [], views: { board: { goals: [goal] } } } })
  const { ActiveMissionStrip, orchestration, setSessionOrchestrate } = plugin.__v4
  await orchestration.refresh()
  setSessionOrchestrate('sess-stop', true)
  const strip = ActiveMissionStrip({ sessionId: 'sess-stop' })
  const stoppedRow = findElement(strip, (node) => node.type === 'div' && node.props?.className === 'ax-dock-worker-row' && textOf(node).includes('stop-me'))
  assert.ok(stoppedRow)
  assert.match(textOf(stoppedRow), /Stopped/)
  assert.doesNotMatch(textOf(stoppedRow), /Blocked/)
  assert.equal(findElement(stoppedRow, (node) => node.type === 'span' && node.props?.className === 'ax-dot').props['data-kind'], 'idle')
  const blockedRow = findElement(strip, (node) => node.type === 'div' && node.props?.className === 'ax-dock-worker-row' && textOf(node).includes('real-block'))
  assert.match(textOf(blockedRow), /Blocked/)
  assert.equal(findElement(blockedRow, (node) => node.type === 'span' && node.props?.className === 'ax-dot').props['data-kind'], 'error')
})

test('Verify & Merge Gate stays verifying while any task is unfinished, and shows the verdict only afterwards', () => {
  const { buildMissionFlowGraph } = loadClient().plugin.__v4
  for (const status of ['accepted', 'running', 'verifying', 'recovering', 'interrupted']) {
    const graph = buildMissionFlowGraph({
      goal: { goalId: 'goal-gate', verdict: 'rejected', tasks: [{ taskId: 't1', status }] },
      exchanges: [], direction: 'TB', layers: { dag: true, swarm: false, diff: false },
    })
    const gate = graph.nodes.find((n) => n.data.id === 'gate:goal-gate')
    assert.equal(gate.data.status, 'verifying', status)
    assert.equal(gate.data.tone, 'accent', status)
    assert.equal(gate.data.subtitle, '0/1 verified', status)
  }
  const settled = buildMissionFlowGraph({
    goal: { goalId: 'goal-done', verdict: 'rejected', tasks: [{ taskId: 't1', status: 'done' }] },
    exchanges: [], direction: 'TB', layers: { dag: true, swarm: false, diff: false },
  })
  const gate = settled.nodes.find((n) => n.data.id === 'gate:goal-done')
  assert.equal(gate.data.status, 'failed')
  assert.equal(gate.data.tone, 'bad')
  assert.equal(gate.data.subtitle, 'REJECTED')
})

test('an operator-stopped task renders stopped in the graph and task components, while status logic stays blocked', () => {
  const { buildMissionFlowGraph } = loadClient().plugin.__v4
  const goal = { goalId: 'goal-w', tasks: [{ taskId: 't1', name: 'stopped-worker', status: 'blocked', statusReason: 'cancelled by operator: stop', executor: { id: 'opencode' } }] }
  const graph = buildMissionFlowGraph({ goal, exchanges: [], direction: 'TB', layers: { dag: true, swarm: false, diff: false } })
  const worker = graph.nodes.find((n) => n.data.id === 't1')
  assert.equal(worker.data.status, 'stopped')
  assert.equal(worker.data.tone, 'muted')
  const swarmSource = readFileSync(new URL('../src/client/components/SwarmAndWorktrees.tsx', import.meta.url), 'utf8')
  const sidebarSource = readFileSync(new URL('../src/client/components/UnifiedSidebar.tsx', import.meta.url), 'utf8')
  assert.match(swarmSource, /StatusChip status=\{displayStatus\(task\)\}/)
  assert.match(sidebarSource, /DOT_KIND\[displayStatus\(t\)\]/)
})

test('late live and replay responses do not overwrite the mode the user is viewing', async () => {
  const liveDeferred = deferred()
  const replay5Deferred = deferred()
  const replay3Deferred = deferred()
  let liveCalls = 0
  const { plugin } = loadClient({
    fetchImpl: (url) => {
      if (url === '/axio-bridge/orchestration') {
        liveCalls += 1
        if (liveCalls === 1) return liveDeferred.promise
        return Promise.resolve(jsonResponse({ ok: true, headSeq: 10 + liveCalls, marker: `live-${10 + liveCalls}`, timeline: [] }))
      }
      if (url === '/axio-bridge/orchestration?seq=5') return replay5Deferred.promise
      if (url === '/axio-bridge/orchestration?seq=3') return replay3Deferred.promise
      throw new Error(`unexpected ${url}`)
    },
  })
  const { orchestration } = plugin.__v4
  const livePending = orchestration.refresh()
  const replayPending = orchestration.setReplaySeq(5)
  replay5Deferred.resolve(jsonResponse({ ok: true, headSeq: 5, marker: 'replay-5', timeline: [] }))
  await replayPending
  liveDeferred.resolve(jsonResponse({ ok: true, headSeq: 9, marker: 'live-9', timeline: [] }))
  await livePending
  let snapshot = orchestration.getSnapshot()
  assert.equal(snapshot.mode, 'replay')
  assert.equal(snapshot.replaySeq, 5)
  assert.equal(snapshot.data.marker, 'replay-5', 'a late live response must not replace the replay view')

  const resumePending = orchestration.resumeLive()
  snapshot = orchestration.getSnapshot()
  assert.equal(snapshot.mode, 'live')
  assert.equal(snapshot.data.marker, 'live-9', 'the late live snapshot is kept for resume')
  assert.equal(snapshot.headSeq, 9)
  await resumePending

  const replay3Pending = orchestration.setReplaySeq(3)
  const liveAgain = orchestration.resumeLive()
  replay3Deferred.resolve(jsonResponse({ ok: true, headSeq: 3, marker: 'replay-3', timeline: [] }))
  await replay3Pending
  await liveAgain
  snapshot = orchestration.getSnapshot()
  assert.equal(snapshot.mode, 'live')
  assert.equal(snapshot.replaySeq, null)
  assert.equal(snapshot.data.marker, `live-${10 + liveCalls}`, 'a late replay response must not replace the live view')
  assert.equal(snapshot.replayCache[3]?.marker, 'replay-3')
})

test('polling fallback keeps polling across replay and auth errors, and resets failures on an empty success', async () => {
  let eventsMode = 'empty'
  let eventsCalls = 0
  let firstLive = true
  const live = deferred()
  const client = loadClient({
    fetchImpl: (url) => {
      if (url === '/axio-bridge/orchestration') {
        if (firstLive) {
          firstLive = false
          return Promise.resolve(jsonResponse({ ok: true, headSeq: 1, timeline: [] }))
        }
        return live.promise
      }
      if (url === '/axio-bridge/orchestration?seq=5') {
        return Promise.resolve(jsonResponse({ ok: true, headSeq: 1, timeline: [] }))
      }
      if (url.startsWith('/axio-bridge/events?since=')) {
        eventsCalls += 1
        if (eventsMode === 'fail') return Promise.reject(new Error('offline'))
        if (eventsMode === 'unauthorized') return Promise.resolve(jsonResponse({}, 401))
        return Promise.resolve(jsonResponse({ events: [], headSeq: 1 }))
      }
      throw new Error(`unexpected ${url}`)
    },
  })
  const { orchestration } = client.plugin.__v4
  await orchestration.refresh()
  orchestration.start()
  await new Promise((resolve) => setImmediate(resolve))
  assert.ok(client.activeTimeouts().length > 0, 'polling starts a timer')
  const pollTimer = client.activeTimeouts().at(-1)
  assert.equal(pollTimer.ms, 2000)

  await orchestration.setReplaySeq(5)
  assert.equal(await client.runNextTimeout(), true)
  assert.ok(client.activeTimeouts().length > 0, 'a tick during replay must still re-arm polling')

  orchestration.resumeLive()
  eventsMode = 'unauthorized'
  assert.equal(await client.runNextTimeout(), true)
  assert.ok(client.activeTimeouts().length > 0, 'a 401/403 tick must still re-arm polling')

  eventsMode = 'fail'
  await client.runNextTimeout()
  await client.runNextTimeout()
  eventsMode = 'empty'
  await client.runNextTimeout()
  assert.equal(client.activeTimeouts().at(-1).ms, 2000, 'an empty successful poll resets the backoff')
  assert.ok(eventsCalls >= 5)
})

test('stop then start while a poll fetch is in flight keeps one polling loop', async () => {
  const firstPoll = deferred()
  const secondPoll = deferred()
  let pollCalls = 0
  let firstLive = true
  const live = deferred()
  const client = loadClient({
    fetchImpl: (url) => {
      if (url === '/axio-bridge/orchestration') {
        if (firstLive) {
          firstLive = false
          return Promise.resolve(jsonResponse({ ok: true, headSeq: 1, timeline: [] }))
        }
        return live.promise
      }
      if (url.startsWith('/axio-bridge/events?since=')) {
        pollCalls += 1
        return pollCalls === 1 ? firstPoll.promise : secondPoll.promise
      }
      throw new Error(`unexpected ${url}`)
    },
  })
  const { orchestration } = client.plugin.__v4
  await orchestration.refresh()
  orchestration.start()
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(pollCalls, 1)
  orchestration.stop()
  orchestration.start()
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(pollCalls, 2)

  firstPoll.resolve(jsonResponse({ events: [], headSeq: 1 }))
  await new Promise((resolve) => setImmediate(resolve))
  secondPoll.resolve(jsonResponse({ events: [], headSeq: 1 }))
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(client.activeTimeouts().length, 1, 'stale poll generation must not schedule a second loop')
})

test('dispatch passes timeout signals and reports that a timed-out mission may still be created', async () => {
  const timeoutCalls = []
  const fakeAbortSignal = {
    timeout: (ms) => {
      const controller = new globalThis.AbortController()
      timeoutCalls.push({ ms, signal: controller.signal })
      return controller.signal
    },
  }
  let probeSignal = null
  let goalSignal = null
  let discardSignal = null
  let orchestrationCalls = 0
  const { plugin } = loadClient({
    abortSignal: fakeAbortSignal,
    fetchImpl: (url, init) => {
      if (url === '/axio-bridge/projects/select') {
        probeSignal = init.signal
        return Promise.resolve(jsonResponse({ ok: true, active: { isGit: true } }))
      }
      if (url === '/axio-bridge/goal') {
        goalSignal = init.signal
        return Promise.reject(Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' }))
      }
      if (url === '/axio-bridge/orchestration') {
        orchestrationCalls += 1
        return Promise.resolve(jsonResponse({ ok: true, headSeq: 1, timeline: [] }))
      }
      if (url === '/axio-bridge/tasks/t1/discard') {
        discardSignal = init.signal
        return Promise.resolve(jsonResponse({ ok: true, discarded: true }))
      }
      throw new Error(`unexpected ${url}`)
    },
  })
  const { dispatchGoalFromSession, discardTaskWorktree, sessionModeStore } = plugin.__v4
  const result = await dispatchGoalFromSession({ sessionId: 'sess-timeout', text: 'build', cwdOverride: '/repo' })
  assert.equal(result.ok, false)
  assert.match(result.error, /timed out/i)
  assert.match(result.error, /mission may still be created on the server/i)
  assert.match(sessionModeStore.getSnapshot().inlineErrorBySession['sess-timeout'], /timed out/i)
  assert.ok(orchestrationCalls >= 1, 'a timed-out dispatch refreshes orchestration')
  const msFor = (signal) => timeoutCalls.find((call) => call.signal === signal)?.ms
  assert.equal(msFor(probeSignal), 30000)
  assert.equal(msFor(goalSignal), 130000)
  await discardTaskWorktree('t1', 'branch-x')
  assert.equal(msFor(discardSignal), 30000)
})

test('re-enabling an old Swarm session moves it to the end of the latest order', () => {
  const { plugin } = loadClient()
  const { setSessionOrchestrate, sessionModeStore } = plugin.__v4
  setSessionOrchestrate('old', true)
  setSessionOrchestrate('new', true)
  setSessionOrchestrate('old', true)
  const modes = sessionModeStore.getSnapshot().orchestrateBySession
  assert.deepEqual(Object.keys(modes).filter((id) => modes[id]), ['new', 'old'])
})

test('New session beside a mission ignores a second click while creation is in flight', async () => {
  const created = []
  const opened = []
  const firstCreate = deferred()
  let createCalls = 0
  const services = {
    uiWorkspace: { openSession: (id) => opened.push(id), startSession: () => undefined },
    sessions: {
      create: (request) => {
        createCalls += 1
        created.push({ ...request })
        return createCalls === 1 ? firstCreate.promise : Promise.resolve('sess-second')
      },
    },
    workspaces: { list: { getSnapshot: () => ({ items: [{ workspaceId: 'ws-1', sessionIds: ['sess-1'] }] }) } },
  }
  const client = loadClient({
    services,
    savedSelection: JSON.stringify({ sessionId: 'sess-1' }),
    projection: { ok: true, headSeq: 3, timeline: [], views: { board: { goals: [{ goalId: 'goal-1', sessionId: 'sess-1', text: 'x', tasks: [] }] } } },
  })
  const { orchestration } = client.plugin.__v4
  await orchestration.refresh()
  const actions = client.registrations.find((entry) => entry.name === 'main').inject()
  actions.onNewSession()
  actions.onNewSession()
  assert.equal(created.length, 1, 'the second click joins the in-flight creation')
  firstCreate.resolve('sess-new')
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(opened, ['sess-new'])
  actions.onNewSession()
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(created.length, 2, 'a click after completion creates a new session again')
  assert.deepEqual(opened, ['sess-new', 'sess-second'])
})
