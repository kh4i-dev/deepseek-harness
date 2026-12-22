import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { BridgeGoal, BridgeTask, ModelsCatalog, OrchestrationSnapshotData, ProjectEntry } from '../types.ts'
import { EX_SHORT_NAME } from '../styles.ts'

export function shortModelName(id: string | null | undefined): string {
  if (!id || typeof id !== 'string') return 'Auto'
  const tail = id.includes('/') ? (id.split('/').pop() ?? id) : id
  return tail
    .replace(/-instruct$/i, '')
    .replace(/-30b-a3b$/i, '')
    .replace(/-1t-a52b$/i, '')
    .replace(/-480b-a35b$/i, '')
}

export function normalizePathKey(value: string | null | undefined): string {
  if (!value || typeof value !== 'string') return ''
  return value.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()
}

export function filterGoalsForWorkspace(goals: readonly BridgeGoal[] | undefined, workspacePath: string | null | undefined): BridgeGoal[] {
  const list = Array.isArray(goals) ? [...goals] : []
  if (!workspacePath) return list
  const target = normalizePathKey(workspacePath)
  return list.filter((g) => normalizePathKey(g.projectDir) === target)
}

export function resolveTaskModelOrExecutor(task: BridgeTask): string {
  const requested = task.requestedModel ?? null
  const m = task.status === 'running' && requested
    ? requested
    : task.dispatcher?.model ?? requested ?? task.spec?.dispatcher?.model
  if (m) return shortModelName(m)
  const ex = task.executor?.id ?? ''
  const name = EX_SHORT_NAME[ex] ?? (ex || 'worker')
  return task.cli?.model ? `${name} · ${shortModelName(task.cli.model)}` : name
}

interface CliModels {
  readonly models: readonly string[]
  readonly error: string | null
}

const NO_CLI_MODELS: CliModels = { models: [], error: null }
const cliModelRequests = new Map<string, Promise<CliModels>>()

async function fetchCliModels(agent: string): Promise<CliModels> {
  try {
    const res = await fetch(`/axio-bridge/cli-models?agent=${encodeURIComponent(agent)}`, { cache: 'no-store', credentials: 'same-origin' })
    const body = (await res.json().catch(() => null)) as { ok?: boolean; models?: string[]; error?: string } | null
    if (res.ok && body?.ok) return { models: body.models ?? [], error: null }
    cliModelRequests.delete(agent)
    return { models: [], error: `Model suggestions unavailable: ${body?.error ?? `HTTP ${res.status}`}` }
  } catch (error: unknown) {
    cliModelRequests.delete(agent)
    return { models: [], error: `Model suggestions unavailable: ${error instanceof Error ? error.message : String(error)}` }
  }
}

/** Model suggestions reported by one CLI agent; rows using the same agent share a single request. */
export function useCliModels(agent: string | null): CliModels {
  const [loaded, setLoaded] = useState<{ agent: string; value: CliModels } | null>(null)
  useEffect(() => {
    if (agent === null) return undefined
    let cancelled = false
    const request = cliModelRequests.get(agent) ?? fetchCliModels(agent)
    cliModelRequests.set(agent, request)
    void request.then((value) => { if (!cancelled) setLoaded({ agent, value }) })
    return () => { cancelled = true }
  }, [agent])
  return loaded !== null && loaded.agent === agent ? loaded.value : NO_CLI_MODELS
}

export function fmtBytes(value: number | null | undefined): string {
  const n = Number(value ?? 0)
  if (!Number.isFinite(n) || n <= 0) return '0 B'
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KiB`
  return `${(n / (1024 * 1024)).toFixed(1)} MiB`
}

export interface OrchestrationStoreState {
  ok: boolean
  data: OrchestrationSnapshotData | null
  error: string | null
  peerAuthRequired: boolean
  connection: 'connecting' | 'connected' | 'reconnecting' | 'disconnected'
  headSeq: number
  mode: 'live' | 'replay'
  replaySeq: number | null
  journalEvents: { seq: number; at?: string; type?: string; goalId?: string | null; taskId?: string | null }[]
  replayCache: Record<number, OrchestrationSnapshotData>
}

export function useStoreValue<T, R>(storeObj: { getSnapshot(): T; subscribe(fn: () => void): () => void }, selector: (snap: T) => R): R {
  const selRef = useRef(selector)
  selRef.current = selector
  const [, forceRender] = useReducer((n: number) => n + 1, 0)
  const currentSlice = selector(storeObj.getSnapshot())
  const renderedRef = useRef(currentSlice)
  renderedRef.current = currentSlice

  useEffect(() => {
    const sync = () => {
      const next = selRef.current(storeObj.getSnapshot())
      if (!Object.is(renderedRef.current, next)) {
        renderedRef.current = next
        forceRender()
      }
    }
    sync()
    return storeObj.subscribe(sync)
  }, [storeObj])

  return currentSlice
}

function createOrchestrationStore() {
  const store = createSnapshotStore<OrchestrationStoreState>({
    ok: false,
    data: null,
    error: null,
    peerAuthRequired: false,
    connection: 'connecting',
    headSeq: 0,
    mode: 'live',
    replaySeq: null,
    journalEvents: [],
    replayCache: {},
  })

  let consumers = 0
  let stopped = true
  let eventSource: EventSource | null = null
  let fallbackTimer: ReturnType<typeof setTimeout> | null = null
  let pollingEpoch = 0
  let debounceTimer: ReturnType<typeof setTimeout> | null = null
  let pendingFetch: Promise<OrchestrationSnapshotData | null> | null = null
  let headSeq = 0
  let failures = 0
  let liveSnapshot: OrchestrationSnapshotData | null = null
  let mode: 'live' | 'replay' = 'live'
  let replaySeq: number | null = null

  const authError = (status: number) => {
    store.update((draft) => {
      draft.ok = false
      draft.error = `same-origin bridge ${status} — an authenticated DSH session is required (Peer)`
      draft.peerAuthRequired = true
      draft.connection = 'disconnected'
    })
  }

  const applySnapshot = (body: OrchestrationSnapshotData, { isReplay = false, requestedSeq = null }: { isReplay?: boolean; requestedSeq?: number | null } = {}) => {
    const bodyHead = Number(body.headSeq ?? 0)
    headSeq = Math.max(headSeq, bodyHead)
    if (!isReplay) liveSnapshot = body
    store.update((draft) => {
      draft.ok = true
      draft.data = body
      draft.error = null
      draft.peerAuthRequired = false
      draft.connection = 'connected'
      draft.headSeq = headSeq
      draft.mode = isReplay ? 'replay' : 'live'
      draft.replaySeq = isReplay ? requestedSeq : null
      if (isReplay && requestedSeq != null) {
        draft.replayCache = { ...draft.replayCache, [requestedSeq]: body }
      }
      if (!isReplay && Array.isArray(body.timeline) && body.timeline.length > 0) {
        draft.journalEvents = body.timeline.slice(-500)
      }
    })
  }

  const fetchProjection = (seq: number | null = null): Promise<OrchestrationSnapshotData | null> => {
    if (typeof fetch !== 'function') return Promise.resolve(null)
    const isReplay = seq != null && Number.isFinite(Number(seq))
    const url = isReplay ? `/axio-bridge/orchestration?seq=${Number(seq)}` : '/axio-bridge/orchestration'
    if (!isReplay && pendingFetch) return pendingFetch
    const op = fetch(url, { cache: 'no-store', credentials: 'same-origin', signal: AbortSignal.timeout(8000) })
      .then(async (res) => {
        if (res.status === 401 || res.status === 403) { authError(res.status); return null }
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const body = (await res.json()) as OrchestrationSnapshotData & { error?: string }
        if (body.ok !== true) throw new Error(body.error ?? 'Orchestration data is not ready yet')
        if (isReplay) {
          const requestedSeq = Number(seq)
          if (mode !== 'replay' || replaySeq !== requestedSeq) {
            store.update((draft) => {
              draft.replayCache = { ...draft.replayCache, [requestedSeq]: body }
            })
            failures = 0
            return body
          }
          applySnapshot(body, { isReplay: true, requestedSeq })
        } else if (mode !== 'live') {
          liveSnapshot = body
          headSeq = Math.max(headSeq, Number(body.headSeq ?? 0))
          store.update((draft) => { draft.headSeq = headSeq })
        } else {
          applySnapshot(body, { isReplay: false, requestedSeq: null })
        }
        failures = 0
        return body
      })
      .catch((error: unknown) => {
        failures += 1
        store.update((draft) => {
          draft.connection = failures >= 3 ? 'disconnected' : 'reconnecting'
          draft.error = error instanceof Error ? error.message : String(error)
        })
        return null
      })
      .finally(() => { if (!isReplay) pendingFetch = null })
    if (!isReplay) pendingFetch = op
    return op
  }

  const scheduleCoalescedRefresh = () => {
    if (mode !== 'live' || debounceTimer) return
    debounceTimer = setTimeout(() => {
      debounceTimer = null
      if (!stopped && mode === 'live') void fetchProjection()
    }, 150)
  }

  const recordJournalEvent = (ev: { seq?: number; at?: string; type?: string; goalId?: string | null; taskId?: string | null }) => {
    if (!ev || !Number.isFinite(Number(ev.seq))) return
    const seq = Number(ev.seq)
    headSeq = Math.max(headSeq, seq)
    store.update((draft) => {
      draft.headSeq = headSeq
      draft.connection = 'connected'
      const list = draft.journalEvents ?? []
      if (!list.some((item) => item.seq === seq)) {
        draft.journalEvents = [...list.slice(-499), {
          seq,
          at: ev.at,
          type: ev.type,
          goalId: ev.goalId ?? null,
          taskId: ev.taskId ?? null,
        }]
      }
    })
  }

  const startPollingFallback = () => {
    if (fallbackTimer) return
    const epoch = ++pollingEpoch
    const tick = async () => {
      if (stopped || epoch !== pollingEpoch) return
      try {
        if (mode === 'live') {
          const res = await fetch(`/axio-bridge/events?since=${headSeq}`, { cache: 'no-store', credentials: 'same-origin', signal: AbortSignal.timeout(8000) })
          if (epoch !== pollingEpoch) return
          if (res.status === 401 || res.status === 403) {
            authError(res.status)
          } else {
            if (!res.ok) throw new Error(`HTTP ${res.status}`)
            const body = (await res.json()) as { events?: unknown[]; headSeq?: number }
            if (epoch !== pollingEpoch) return
            const fresh = Array.isArray(body.events) ? body.events : []
            const remoteHead = Number(body.headSeq ?? headSeq)
            if (fresh.length > 0 || remoteHead !== headSeq || !liveSnapshot) {
              await fetchProjection()
              if (epoch !== pollingEpoch) return
            } else {
              failures = 0
              store.update((draft) => { draft.connection = 'connected'; draft.error = null })
            }
          }
        }
      } catch (error: unknown) {
        if (epoch !== pollingEpoch) return
        failures += 1
        store.update((draft) => {
          draft.connection = failures >= 3 ? 'disconnected' : 'reconnecting'
          draft.error = error instanceof Error ? error.message : String(error)
        })
      }
      if (stopped || epoch !== pollingEpoch) return
      fallbackTimer = null
      fallbackTimer = setTimeout(() => { void tick() }, Math.min(2000 * Math.max(1, failures), 10000))
    }
    void tick()
  }

  const connectSse = () => {
    if (stopped) return
    if (typeof EventSource !== 'function') {
      startPollingFallback()
      return
    }
    try {
      const es = new EventSource(`/axio-bridge/stream?since=${headSeq}`, { withCredentials: true })
      eventSource = es
      es.addEventListener('init', (event) => {
        try {
          const parsed = JSON.parse((event as MessageEvent).data) as { events?: []; headSeq?: number }
          if (Array.isArray(parsed.events)) {
            for (const ev of parsed.events) recordJournalEvent(ev)
          }
          if (Number.isFinite(Number(parsed.headSeq))) headSeq = Math.max(headSeq, Number(parsed.headSeq))
          void fetchProjection()
        } catch {
          void fetchProjection()
        }
      })
      es.addEventListener('journal', (event) => {
        try {
          recordJournalEvent(JSON.parse((event as MessageEvent).data))
        } catch { /* ignore malformed frame */ }
        scheduleCoalescedRefresh()
      })
      es.onerror = () => {
        failures += 1
        store.update((draft) => {
          draft.connection = failures >= 3 ? 'disconnected' : 'reconnecting'
        })
        if (failures >= 3 && !fallbackTimer) {
          try { es.close() } catch { /* ignore */ }
          eventSource = null
          startPollingFallback()
        }
      }
    } catch {
      startPollingFallback()
    }
  }

  return {
    getSnapshot: store.getSnapshot,
    subscribe: store.subscribe,
    refresh: () => fetchProjection(mode === 'replay' ? replaySeq : null),
    setReplaySeq: (seq: number) => {
      const target = Number(seq)
      if (!Number.isFinite(target) || target < 0) return Promise.resolve(null)
      mode = 'replay'
      replaySeq = target
      const cached = store.getSnapshot().replayCache?.[target]
      if (cached) {
        applySnapshot(cached, { isReplay: true, requestedSeq: target })
        return Promise.resolve(cached)
      }
      return fetchProjection(target)
    },
    resumeLive: () => {
      mode = 'live'
      replaySeq = null
      if (liveSnapshot) applySnapshot(liveSnapshot, { isReplay: false })
      return fetchProjection()
    },
    start() {
      if (++consumers !== 1) return
      stopped = false
      void fetchProjection()
      connectSse()
    },
    stop() {
      if (--consumers !== 0) return
      stopped = true
      pollingEpoch += 1
      if (debounceTimer) { clearTimeout(debounceTimer); debounceTimer = null }
      if (fallbackTimer) { clearTimeout(fallbackTimer); fallbackTimer = null }
      if (eventSource) {
        try { eventSource.close() } catch { /* ignore */ }
        eventSource = null
      }
    },
  }
}

export const orchestration = createOrchestrationStore()

export const commandApi = {
  async surface() {
    try {
      const res = await fetch('/axio-bridge/command/surface', { cache: 'no-store', credentials: 'same-origin' })
      if (!res.ok) return { available: false, reason: `HTTP ${res.status}`, commands: [] as string[], stoppable: [] as { taskId: string; expectedFence: number; expectedStateVersion: number }[] }
      const body = (await res.json()) as { ok?: boolean; surface?: { commands?: string[] }; stoppable?: { taskId: string; expectedFence: number; expectedStateVersion: number }[] }
      if (body.ok !== true) return { available: false, reason: 'unavailable', commands: [] as string[], stoppable: [] as { taskId: string; expectedFence: number; expectedStateVersion: number }[] }
      return { available: true, commands: body.surface?.commands ?? [], stoppable: body.stoppable ?? [] }
    } catch (error: unknown) {
      return { available: false, reason: String(error), commands: [] as string[], stoppable: [] as { taskId: string; expectedFence: number; expectedStateVersion: number }[] }
    }
  },
  async send(command: string, payload: Record<string, unknown> = {}) {
    const requestId = `ui-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    try {
      const res = await fetch('/axio-bridge/command', {
        method: 'POST',
        cache: 'no-store',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ command, payload: { requestId, ...payload } }),
      })
      const body = await res.json().catch(() => null)
      return { status: res.status, requestId, body }
    } catch (error: unknown) {
      return { status: 0, requestId, body: { ok: false, code: 'NETWORK', reason: String(error) } }
    }
  },
}

const EMPTY_CATALOG: ModelsCatalog = {
  loaded: false,
  nimConfigured: false,
  defaultModel: null,
  groups: [],
  failures: [],
  models: [],
  byoaAgents: [],
  runtime: { workspaceMode: 'shared', maxWorkers: 2, reviewerMode: 'deterministic', sidecar: false },
  project: null,
}

const catalogStore = createSnapshotStore<ModelsCatalog>(EMPTY_CATALOG)
let catalogFetchedOnce = false

export async function refreshModelsCatalog(): Promise<void> {
  if (typeof fetch !== 'function') return
  try {
    const res = await fetch('/axio-bridge/models', { cache: 'no-store', credentials: 'same-origin' })
    if (!res.ok) return
    const body = (await res.json()) as Partial<ModelsCatalog> & { ok?: boolean; nimModels?: ModelsCatalog['models'] }
    if (body?.ok !== true) return
    const models = Array.isArray(body.models) ? body.models : (Array.isArray(body.nimModels) ? body.nimModels : [])
    catalogStore.set({
      loaded: true,
      nimConfigured: body.nimConfigured === true,
      defaultModel: body.defaultModel ?? models[0]?.id ?? null,
      groups: Array.isArray(body.groups) ? body.groups : [],
      failures: Array.isArray(body.failures) ? body.failures : [],
      models,
      byoaAgents: Array.isArray(body.byoaAgents) ? body.byoaAgents : [],
      runtime: body.runtime ?? EMPTY_CATALOG.runtime,
      project: body.project ?? null,
    })
  } catch { /* retain latest catalog */ }
}

export function useModelsCatalog(): ModelsCatalog & { refresh: () => Promise<void> } {
  const snap = useStoreValue(catalogStore, (s) => s)
  useEffect(() => {
    if (!catalogFetchedOnce) {
      catalogFetchedOnce = true
      void refreshModelsCatalog()
    }
  }, [])
  return { ...snap, refresh: refreshModelsCatalog }
}

export function useProjects() {
  const [state, setState] = useState<{ loaded: boolean; active: ProjectEntry | null; workspaces: readonly ProjectEntry[]; cwd: string }>({
    loaded: false, active: null, workspaces: [], cwd: '',
  })
  const refresh = useCallback(async () => {
    if (typeof fetch !== 'function') return null
    try {
      const res = await fetch('/axio-bridge/projects', { cache: 'no-store', credentials: 'same-origin' })
      if (!res.ok) return null
      const body = (await res.json()) as { ok?: boolean; active?: ProjectEntry | null; workspaces?: ProjectEntry[]; cwd?: string }
      if (body?.ok !== true) return null
      setState({ loaded: true, active: body.active ?? null, workspaces: body.workspaces ?? [], cwd: body.cwd ?? '' })
      return body
    } catch {
      return null
    }
  }, [])
  useEffect(() => { void refresh() }, [refresh])
  return { ...state, refresh, catalogSnapshot: catalogStore.getSnapshot }
}

export function subscribeModelsCatalog(listener: () => void): () => void {
  return catalogStore.subscribe(listener)
}

export function readModelsCatalogSnapshot(): ModelsCatalog {
  return catalogStore.getSnapshot()
}
