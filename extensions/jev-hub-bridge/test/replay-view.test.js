import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

// Expose the unmodified view inside the bundle factory for isolated rendering.
function loadViews() {
  const source = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
    .replace('function apply(ctx) {', 'globalThis.__views = { ReplayView, WorkspaceStatusStrip, GraphView, GraphV2View, ReviewWorkspace, BoardView, AppsView, AgentsView, InspectorOverview }; function apply(ctx) {')
  let factory
  const sandbox = { window: { __ModuleLoader__: { load: (definition) => { factory = definition.factory } } }, console, URL, setTimeout, clearTimeout, setInterval, clearInterval, fetch: () => {} }
  vm.runInNewContext(source, sandbox)
  factory((id) => id === 'react'
    ? { createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }), useCallback: (fn) => fn, useEffect: () => {}, useMemo: (fn) => fn(), useState: (value) => [value, () => {}], useRef: () => ({ current: null }) }
    : id === '@deepseek-ai/dsh-client-store' ? { createSnapshotStore: () => ({ get: () => ({}), set: () => {}, subscribe: () => () => {} }) } : {})
  return sandbox.__views
}

function replayView() { return loadViews().ReplayView }

function flatten(node) {
  if (Array.isArray(node)) return node.flatMap(flatten)
  if (!node || typeof node !== 'object') return [node]
  return [node, ...flatten(node.children)]
}

test('empty Graph and Review actions open Work and hide empty graph controls', () => {
  const { GraphView, GraphV2View, ReviewWorkspace } = loadViews()
  let opened = 0
  const onCreateGoal = () => { opened++ }
  const props = { data: { views: { graph: { nodes: [], edges: [] }, board: { goals: [] } } }, graphV2: { nodes: [], edges: [] }, onCreateGoal }
  const trees = [GraphView, GraphV2View, ReviewWorkspace].map((View) => flatten(View(props)))
  for (const tree of trees) {
    const empty = tree.find((item) => item?.props?.what === 'Nothing to draw yet' || item?.props?.what === 'Nothing to review yet')
    assert.ok(empty)
    assert.equal(empty.props.action.props.label, 'Go to Work')
    empty.props.action.props.onClick()
  }
  assert.equal(opened, 3)
  assert.equal(trees[0].some((item) => item?.props?.['data-axio-graph-legend']), false)
  assert.equal(trees[1].some((item) => item?.props?.['data-axio-graphv2-filter']), false)
})

test('empty Replay journal offers a route to Work', () => {
  const Replay = replayView()
  let opened = 0
  const tree = flatten(Replay({ data: { headSeq: 0, timeline: [], views: { board: { goals: [] } } }, replaySeq: null, setReplaySeq: () => {}, onCreateGoal: () => { opened++ } }))
  const empty = tree.find((item) => item?.props?.what === 'No journal events yet')
  assert.ok(empty)
  empty.props.action.props.onClick()
  assert.equal(opened, 1)
})

test('Replay events expose names and move focus with arrow keys', () => {
  const Replay = replayView()
  const selected = []
  const first = { focus: () => { first.focused = true } }
  const second = { focus: () => { second.focused = true } }
  const rows = [first, second]
  const parentElement = { querySelectorAll: () => rows }
  first.parentElement = parentElement
  second.parentElement = parentElement
  const timeline = [{ seq: 1, type: 'axio.goal.accepted', goalId: 'g1' }, { seq: 2, type: 'axio.task.done', taskId: 't1', goalId: 'g1' }]
  const tree = flatten(Replay({ data: { headSeq: 2, timeline, views: { board: { goals: [] } } }, replaySeq: null, setReplaySeq: (seq) => selected.push(seq) }))
  const event = tree.find((item) => item?.props?.['data-axio-timeline-row'] === 1)
  assert.equal(event.props['aria-label'], 'Replay to event 1: axio.goal.accepted')
  event.props.onKeyDown({ key: 'ArrowDown', currentTarget: first, preventDefault: () => {} })
  assert.equal(second.focused, true)
  event.props.onKeyDown({ key: 'Enter', currentTarget: first, preventDefault: () => {} })
  assert.deepEqual(selected, [1])
})

test('Review goal heading opens the goal inspector', () => {
  const { ReviewWorkspace } = loadViews()
  const opened = []
  const tree = flatten(ReviewWorkspace({ data: { views: { board: { goals: [{ goalId: 'g1', text: 'Goal', tasks: [] }] } } }, onOpen: (target) => opened.push(target) }))
  const goal = tree.find((item) => item?.props?.['data-axio-review-goal-open'] === 'g1')
  assert.ok(goal)
  goal.props.onClick()
  assert.equal(opened.length, 1)
  assert.equal(opened[0].kind, 'goal')
  assert.equal(opened[0].id, 'g1')
})

test('Agent exchange opens Replay at its canonical event sequence', () => {
  const { AgentsView } = loadViews()
  const selected = []
  const data = { views: { agents: { exchanges: [{ seq: 7, kind: 'review', from: 'reviewer', to: 'worker', summary: 'approved', at: '2026-12-01T00:00:00Z' }] } } }
  const tree = flatten(AgentsView({ data, onOpenReplay: (seq) => selected.push(seq) }))
  const row = tree.find((item) => item?.props?.['data-axio-agent-seq'] === 7)
  assert.equal(row.props.type, 'button')
  assert.equal(row.props['aria-label'], 'Replay review exchange at event 7')
  row.props.onClick()
  assert.deepEqual(selected, [7])
})

test('admission pause stays available without a known state; unsupported commands stay disabled', () => {
  const { BoardView, AppsView, InspectorOverview } = loadViews()
  const controls = (state, commands, busy = false) => {
    const data = { views: { board: { goals: [], system: { dispatchState: state } }, apps: { system: { dispatchState: state }, executors: [] } } }
    const props = { data, commands: new Set(commands), busy, onCommand: () => {}, onOpen: () => {}, stoppable: [] }
    return [BoardView, AppsView, InspectorOverview].map((View) => flatten(View(props)).find((item) => item?.props?.attributes?.['data-axio-dispatch-cmd'] || item?.props?.attributes?.['data-axio-apps-cmd'] || item?.props?.attributes?.['data-axio-inspector-cmd']))
  }
  assert.ok(controls('open', ['dispatch.pause']).every((button) => button && !button.props.disabled))
  assert.ok(controls('paused', ['dispatch.resume']).every((button) => button && !button.props.disabled))
  assert.ok(controls('open', []).every((button) => button.props.disabled))
  assert.ok(controls('open', ['dispatch.pause'], true).every((button) => button.props.disabled))
  // Pause is the safe, idempotent direction: even on a fresh journal with an
  // UNKNOWN dispatch state the operator can always close admission (the engine
  // no-ops when it is already closed). Resume stays gated on a known pause.
  const unknown = controls(null, ['dispatch.pause'])
  assert.ok(unknown.slice(0, 2).every((button) => button && !button.props.disabled))
  assert.equal(unknown[2], undefined)
})

test('board goal heading opens with keyboard and ignores other keys', () => {
  const { BoardView } = loadViews()
  const opened = []
  const tree = flatten(BoardView({ data: { views: { board: { goals: [{ goalId: 'g1', text: 'Goal', tasks: [] }] } } }, onOpen: (target) => opened.push(target), commands: new Set(), stoppable: [], onCommand: () => {}, busy: false }))
  const heading = tree.find((item) => item?.props?.className === 'ax-goal-head')
  assert.equal(heading.props.tabIndex, 0)
  let prevented = 0
  for (const key of ['Enter', ' ', 'Escape']) heading.props.onKeyDown({ key, preventDefault: () => { prevented++ } })
  assert.equal(prevented, 2)
  assert.equal(opened.length, 2)
  assert.equal(opened[0].kind, 'goal')
  assert.equal(opened[0].id, 'g1')
})

test('same-row graph connectors attach to node sides in both directions', () => {
  const { GraphView } = loadViews()
  const nodes = [{ id: 'a', type: 'goal', row: 0, col: 0 }, { id: 'b', type: 'goal', row: 0, col: 1 }]
  const edges = [{ id: 'ab', from: 'a', to: 'b', kind: 'dependency' }, { id: 'ba', from: 'b', to: 'a', kind: 'dependency' }]
  const tree = flatten(GraphView({ data: { views: { graph: { nodes, edges } } } }))
  const paths = tree.filter((item) => item?.props?.['data-axio-edge'])
  assert.equal(paths.length, 2)
  assert.match(paths[0].props.d, /^M 200 52 C .* 240 52$/)
  assert.match(paths[1].props.d, /^M 240 52 C .* 200 52$/)
})

test('workspace status distinguishes missing counts from idle and active', () => {
  const { WorkspaceStatusStrip } = loadViews()
  const render = (snapshot) => flatten(WorkspaceStatusStrip({ useOrchestration: (select) => select(snapshot) }))
  const status = (snapshot) => render(snapshot).filter((item) => typeof item === 'string').join(' ')
  assert.match(status({ ok: true, data: {} }), /status unknown/)
  assert.match(status({ ok: true, data: { views: { board: { summary: { active: 0, blocked: 0 } } } } }), /idle/)
  assert.match(status({ ok: true, data: { views: { board: { summary: { active: 2, blocked: 0 } } } } }), /2 active/)
  assert.match(status({ ok: false, error: 'offline' }), /disconnected/)
})

test('Replay hides stale snapshot and offers retry on failure', () => {
  const Replay = replayView()
  let retried = 0
  const live = { headSeq: 5, timeline: [], views: { board: { goals: [] } } }
  const tree = flatten(Replay({ data: live, replaySeq: 3, replayData: { seq: 2, body: live }, replayError: { seq: 3 }, replayLoading: false, setReplaySeq: () => {}, onRetry: () => { retried++ } }))
  assert.ok(tree.some((item) => item?.props?.['data-axio-replay-unavailable'] === 'true' && item.props.role === 'alert'))
  assert.equal(tree.some((item) => item?.props?.attributes?.['data-axio-replay-snapshot']), false)
  const retry = tree.find((item) => item?.props?.label === 'Retry')
  assert.ok(retry)
  retry.props.onClick()
  assert.equal(retried, 1)
})

test('Replay does not show an old sequence error for a new selection', () => {
  const Replay = replayView()
  const tree = flatten(Replay({ data: { headSeq: 5, timeline: [] }, replaySeq: 4, replayData: null, replayError: { seq: 3 }, replayLoading: true, setReplaySeq: () => {} }))
  assert.ok(tree.some((item) => item?.props?.['data-axio-replay-unavailable'] === 'true' && item.props.role === 'status'))
  assert.equal(tree.some((item) => item?.props?.label === 'Retry'), false)
})

test('Replay does not render a snapshot beyond available history', () => {
  const Replay = replayView()
  const tree = flatten(Replay({ data: { headSeq: 5, timeline: [] }, replaySeq: 9, replayData: { seq: 9, body: { replay: { known: false } } }, replayLoading: false, replayError: null, setReplaySeq: () => {} }))
  assert.ok(tree.some((item) => typeof item === 'string' && item.includes('beyond the available history')))
  assert.equal(tree.some((item) => item?.props?.attributes?.['data-axio-replay-snapshot']), false)
})

test('Replay distinguishes missing graph counts from measured zero', () => {
  const Replay = replayView()
  const render = (views) => flatten(Replay({ data: { headSeq: 0, timeline: [], views }, replaySeq: null, replayData: null, replayLoading: false, replayError: null, setReplaySeq: () => {} })).filter((item) => typeof item === 'string').join(' ')
  assert.match(render({ board: { goals: [] }, graph: {}, agents: {} }), /UNKNOWN node · UNKNOWN edge · agents exchange: UNKNOWN/)
  assert.match(render({ board: { goals: [] }, graph: { counts: { nodes: 0, edges: 0 } }, agents: { exchanges: [] } }), /0 node · 0 edge · agents exchange: 0/)
})

test('Replay at live head disables forward controls', () => {
  const Replay = replayView()
  const tree = flatten(Replay({ data: { headSeq: 5, timeline: [] }, replaySeq: null, replayData: null, replayLoading: false, replayError: null, setReplaySeq: () => {} }))
  assert.equal(tree.find((item) => item?.props?.label === 'Next').props.disabled, true)
  assert.equal(tree.find((item) => item?.props?.label === 'Latest').props.disabled, true)
  assert.equal(tree.find((item) => item?.props?.label === 'Previous').props.disabled, false)
})
