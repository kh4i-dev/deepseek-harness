// @vitest-environment jsdom
// Regression tests cho sidebar.footer.action entry `axio-workspace-status`:
//  - B1 (phía server đã fix bằng executorKeyOfTask): popover render apps.executors
//    KHÔNG crash React error #31 khi mở.
//  - B2: aria-label của status strip đếm blocked từ views.board.summary (cùng
//    nguồn với board), không đếm riêng goal mới nhất.
import { test, expect, vi, afterEach } from 'vitest'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'

vi.mock('@deepseek-ai/dsh-client-store', async () => await import('../../../packages/client/store/src/index.ts'))

// Payload mô phỏng đúng shape server trả về SAU fix B1: goal cuối KHÔNG có task
// blocked nhưng summary.blocked=1 + failed=1 (nằm ở goal trước) — B2 phải hiện
// "2 blocked". apps.executors chỉ chứa id string (server đã gom {id:null} vào
// 'unknown'); popover mở không được crash.
const ORCH = {
  ok: true,
  headSeq: 9,
  timeline: [{ seq: 9, at: '2026-12-11T00:00:00Z', type: 'axio.task.blocked', goalId: 'g0', taskId: 't0' }],
  views: {
    board: {
      goals: [
        {
          goalId: 'g0',
          status: 'blocked',
          tasks: [
            { taskId: 't0', name: 'old', status: 'blocked', executor: { id: null, identity: { kind: 'dsh', pid: 1 } } },
            { taskId: 't1', name: 'old2', status: 'failed', executor: { id: null, identity: null } },
          ],
        },
        { goalId: 'g1', status: 'done', tasks: [{ taskId: 't2', name: 'new', status: 'done', executor: { id: 'dsh-agent-loop', identity: { kind: 'dsh', pid: 2 } } }] },
      ],
      summary: { goals: 2, tasks: 3, active: 0, done: 1, blocked: 1, failed: 1, byStatus: { blocked: 1, failed: 1, done: 1 } },
    },
    apps: {
      executors: [
        { id: 'unknown', title: null, app: null, ownershipCount: 2 },
        { id: 'dsh-agent-loop', title: 'DSH agent-loop', app: 'dsh', ownershipCount: 1, availability: { state: 'HEALTHY' } },
      ],
      system: { dispatchState: 'open', eventCount: 9, headSeq: 9, goals: 2, tasks: 3 },
    },
  },
}

const MODELS = {
  ok: true,
  groups: [{ id: 'nim', name: 'NIM', models: [{ id: 'm1', name: 'Model 1' }] }],
  models: [{ id: 'm1', name: 'Model 1' }],
  byoaAgents: [],
  defaultModel: 'm1',
  nimConfigured: true,
  loaded: true,
  project: null,
}

function stubFetch() {
  return vi.fn(async (url) => {
    const u = String(url)
    let body = { ok: true }
    if (u.startsWith('/axio-bridge/orchestration')) body = ORCH
    else if (u.startsWith('/axio-bridge/events')) body = { events: [], headSeq: 9 }
    else if (u.startsWith('/axio-bridge/command/surface')) body = { ok: true, surface: { commands: ['adapter.test'] }, stoppable: [] }
    else if (u.startsWith('/axio-bridge/adapters')) body = { ok: true, adapters: [{ id: 'dsh-agent-loop', displayName: 'DSH agent loop', probe: { state: 'HEALTHY' }, availability: { state: 'HEALTHY' } }] }
    else if (u.startsWith('/axio-bridge/models')) body = MODELS
    return { ok: true, status: 200, json: async () => body }
  })
}

afterEach(() => {
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

test('status strip: popover không crash với executor id là object, aria-label khớp summary.blocked', async () => {
  vi.stubGlobal('fetch', stubFetch())
  vi.stubGlobal('EventSource', class { constructor() {} addEventListener() {} close() {} set onerror(v) {} })
  globalThis.IS_REACT_ACT_ENVIRONMENT = true

  const mod = await import('../src/client/index.tsx')
  const Comp = mod.__v4.WorkspaceStatusStrip
  expect(typeof Comp).toBe('function')

  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)

  const errors = []
  const origError = console.error
  console.error = (...args) => { errors.push(args.map(String).join(' ')) }

  await act(async () => { root.render(React.createElement(Comp, { wide: true, onOpenInspector: () => {} })) })
  await act(async () => { await new Promise((r) => setTimeout(r, 30)) })

  const strip = container.querySelector('[data-axio-status-strip]')
  expect(strip).toBeTruthy()
  // B2: summary.blocked=1 + failed=1 (nằm ở goal trước, goal cuối không có) →
  // strip phải khớp summary, tách blocked/failed như board: "1 blocked · 1 failed"
  expect(strip.getAttribute('aria-label')).toBe('AXIOREN Engines (1 blocked · 1 failed)')

  // B1: mở popover (render ProvidersPopoverBody với apps.executors) — không crash
  await act(async () => { strip.click() })
  await act(async () => { await new Promise((r) => setTimeout(r, 30)) })

  console.error = origError
  const crash = errors.filter((e) => e.includes('Objects are not valid as a React child') || e.includes('Minified React error #31'))
  expect(crash).toEqual([])
  expect(container.querySelector('[data-axio-status-strip]')).toBeTruthy()
  expect(document.querySelector('[data-axio-provider-row="dsh-agent-loop"]')).toBeTruthy()

  await act(async () => { root.unmount() })
})
