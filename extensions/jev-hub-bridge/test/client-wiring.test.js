// The client half registers UI slots; these assertions pin what the workspace
// exposes, which is the part two real defects escaped through:
//   - the Agents tab was wired to MembersView, so AgentsView was unreachable
//   - ReplayView existed but no tab reached it
// The bundle is a lazy-CJS factory, so it loads here against a stub loader with
// React's createElement recorded; no DOM and no framework are involved.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const BUNDLE = fileURLToPath(new URL('../lib/client.js', import.meta.url))

/**
 * Load the client bundle and capture every slot registration it performs.
 * @returns {{ registrations: {name: string, options: Record<string, unknown>}[], factory: Function }}
 */
function loadClient() {
  const registrations = []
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
    logger: { warn: () => undefined, info: () => undefined },
    get: () => undefined,
    reflect: { provide: () => () => undefined },
  }
  let factory
  const sandbox = {
    window: {
      __ModuleLoader__: {
        load: (definition) => { factory = definition.factory },
      },
    },
    console,
    fetch: () => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}) }),
    setInterval: () => 0,
    clearInterval: () => undefined,
    setTimeout: () => 0,
    clearTimeout: () => undefined,
    URL,
  }
  sandbox.globalThis = sandbox
  vm.runInNewContext(readFileSync(BUNDLE, 'utf8'), sandbox, { filename: BUNDLE })
  assert.equal(typeof factory, 'function', 'the bundle must register a factory')
  const hooks = { orchestration: { start: () => undefined, stop: () => undefined, refresh: () => Promise.resolve() } }
  const plugin = factory((id) => {
    if (id === 'react') {
      return {
        createElement: (type, props, ...children) => ({ type, props, children }),
        useCallback: (fn) => fn,
        useEffect: () => undefined,
        useMemo: (fn) => fn(),
        useState: (initial) => [typeof initial === 'function' ? initial() : initial, () => undefined],
      }
    }
    if (id === '@deepseek-ai/dsh-client-store') return { createSnapshotStore: () => ({ get: () => ({ data: null }), set: () => undefined, subscribe: () => () => undefined }) }
    return {}
  })
  plugin.apply(ctx)
  return { registrations, hooks }
}

test('the workspace registers its own main panel and a matching sidebar entry', () => {
  const { registrations } = loadClient()
  const main = registrations.filter((entry) => entry.name === 'main')
  assert.equal(main.length, 1, 'exactly one main panel')
  assert.equal(main[0].key, 'axio-workspace')
  // The sidebar lists panels by list id, and the id must equal the main key or
  // the panel has no way to be selected.
  const panelEntry = registrations.filter((entry) => entry.name === 'sidebar.panellist')
  assert.equal(panelEntry.length, 1)
  assert.equal(panelEntry[0].id, main[0].key, 'the panel-list id must address the main panel')
})

test('the product claims the brand slots instead of the shell default', () => {
  const { registrations } = loadClient()
  const names = registrations.map((entry) => entry.name)
  assert.ok(names.includes('sidebar.brand.mark'), 'the brand mark slot is claimed')
  assert.ok(names.includes('sidebar.brand.name'), 'the brand name slot is claimed')
})

test('every workspace tab renders its own view', () => {
  const source = readFileSync(BUNDLE, 'utf8')
  // The tab list and the render branches must agree: a tab whose key has no
  // branch is a dead control, and a branch with no tab is unreachable code.
  // The declaration carries nested brackets per entry, so read to the line that
  // closes the array on its own rather than to the first ']'.
  const tabRow = /const WORKSPACE_TABS = \[([\s\S]*?)\n\s*\]/.exec(source)
  assert.notEqual(tabRow, null, 'WORKSPACE_TABS is declared')
  const tabs = [...tabRow[1].matchAll(/\['([a-z]+)',/g)].map((match) => match[1])
  assert.deepEqual(tabs, ['work', 'board', 'graph', 'review', 'agents', 'replay', 'apps'])
  for (const tab of tabs) {
    assert.match(source, new RegExp(`tab === '${tab}'`), `tab ${tab} has a render branch`)
  }
})

test('the Agents tab renders agents, and members stay reachable beneath it', () => {
  const source = readFileSync(BUNDLE, 'utf8')
  // Anchor to the workspace branch: an unanchored search also matches the older
  // sidebar panel's agents branch and then asserts nothing about the workspace.
  const branch = /mode === 'orchestrate' && tab === 'agents'([\s\S]*?)\n\s*mode === 'orchestrate' && tab === 'replay'/.exec(source)
  assert.notEqual(branch, null, 'the workspace agents branch is present')
  const body = branch[1]
  assert.match(body, /h\(AgentsView, \{ data \}\)/, 'the agents tab renders the exchange log')
  assert.match(body, /h\(MembersView, \{ data \}\)/, 'executor membership stays reachable')
  // Order matters: the exchange log is the tab's subject, membership the appendix.
  assert.ok(body.indexOf('AgentsView') < body.indexOf('MembersView'), 'agents render above members')
})

test('the workspace keeps its own top rows from collapsing', () => {
  const source = readFileSync(BUNDLE, 'utf8')
  // The workspace is a fixed-height column; a shrinkable header or tab row
  // collapsed and made the tabs unclickable while still present in the DOM.
  const tabRow = /'data-axio-ws-tabs': 'true'[\s\S]{0,400}?flexShrink: 0/.exec(source)
  assert.notEqual(tabRow, null, 'the tab row does not shrink')
  const header = /h\('header', \{ style: \{ padding: [^}]*flexShrink: 0/.exec(source)
  assert.notEqual(header, null, 'the header does not shrink')
})
