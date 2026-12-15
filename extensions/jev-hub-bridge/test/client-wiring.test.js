// Client wiring tests for AXIOREN UI v4 (Single Composer 1B + React Flow & Dagre + Graph-First Project Studio).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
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
    useSyncExternalStore: (_sub, getSnap) => getSnap(),
  }
}

function loadClient({ withSidebarRight = true, withConversation = true } = {}) {
  const registrations = []
  const rightTabs = []
  const interceptors = []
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
    get: (name) => name === 'layout' ? { selectPanel: () => undefined } : undefined,
    reflect: { provide: () => () => undefined },
  }
  let factory
  const sandbox = {
    window: { __ModuleLoader__: { load: (definition) => { factory = definition.factory } } },
    console,
    fetch: () => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}) }),
    setInterval: () => 0,
    clearInterval: () => undefined,
    setTimeout: () => 0,
    clearTimeout: () => undefined,
    URL,
    AbortSignal: globalThis.AbortSignal,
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
  return { registrations, rightTabs, interceptors, plugin }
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
