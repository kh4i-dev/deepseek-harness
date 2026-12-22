import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { PlanPreview, ToastMessage } from '../types.ts'
import { assignPart, defaultTargetApp, partsForDispatch } from './plan-assignment.ts'
import type { PartAssignment } from './plan-assignment.ts'
import { orchestration, readModelsCatalogSnapshot, subscribeModelsCatalog } from './swarm-store.ts'

export interface SessionModeState {
  orchestrateBySession: Record<string, boolean>
  cwdBySession: Record<string, string | null>
  planBySession: Record<string, PlanPreview | null>
  selectedMissionByProject: Record<string, string>
  leaderModel: string | null
  workerPool: string[]
  workspaceMode: 'auto' | 'worktree' | 'shared'
  targetApp: string
  submittingBySession: Record<string, boolean>
  inlineErrorBySession: Record<string, string | null>
  toast: ToastMessage | null
  requestedRightSubTab: 'graph' | 'swarm' | 'worktrees' | null
}

let initialPrefs: Pick<SessionModeState, 'leaderModel' | 'workerPool' | 'workspaceMode' | 'targetApp'> = {
  leaderModel: null,
  workerPool: [],
  workspaceMode: 'auto',
  targetApp: 'opencode',
}
/** Whether the user picked the target CLI; until then it follows `defaultTargetApp`. */
let targetAppChosen = false

try {
  if (typeof localStorage !== 'undefined') {
    // v4 always stored a target, 'native' unless changed, so only another value there was a choice.
    const saved = localStorage.getItem('axio.pool.v5')
    const raw = saved ?? localStorage.getItem('axio.pool.v4')
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<typeof initialPrefs>
      targetAppChosen = typeof parsed.targetApp === 'string' && parsed.targetApp.trim() !== '' && (saved !== null || parsed.targetApp !== 'native')
      initialPrefs = {
        leaderModel: typeof parsed.leaderModel === 'string' ? parsed.leaderModel : null,
        workerPool: Array.isArray(parsed.workerPool) ? parsed.workerPool : [],
        workspaceMode: parsed.workspaceMode === 'worktree' || parsed.workspaceMode === 'shared' ? parsed.workspaceMode : 'auto',
        targetApp: targetAppChosen && parsed.targetApp ? parsed.targetApp : 'opencode',
      }
    }
  }
} catch { /* storage blocked */ }

const SWARM_SESSIONS_KEY = 'axio.swarm-sessions.v1'
const MAX_SWARM_SESSIONS = 200

/** Sessions left in Swarm mode; without this a reload silently turned the next Enter into a Direct turn. */
function readSwarmSessions(): Record<string, boolean> {
  try {
    if (typeof localStorage === 'undefined') return {}
    const saved: unknown = JSON.parse(localStorage.getItem(SWARM_SESSIONS_KEY) ?? '[]')
    if (!Array.isArray(saved)) return {}
    return Object.fromEntries(saved.filter((id): id is string => typeof id === 'string').map((id) => [id, true]))
  } catch {
    return {}
  }
}

function persistSwarmSessions(): void {
  try {
    if (typeof localStorage === 'undefined') return
    const modes = sessionModeStore.getSnapshot().orchestrateBySession
    const on = Object.keys(modes).filter((id) => modes[id]).slice(-MAX_SWARM_SESSIONS)
    localStorage.setItem(SWARM_SESSIONS_KEY, JSON.stringify(on))
  } catch { /* storage blocked: the mode still holds until the page closes */ }
}

let toastTimer: ReturnType<typeof setTimeout> | null = null
let toastSeq = 0

export const sessionModeStore = createSnapshotStore<SessionModeState>({
  orchestrateBySession: readSwarmSessions(),
  cwdBySession: {},
  planBySession: {},
  selectedMissionByProject: {},
  submittingBySession: {},
  inlineErrorBySession: {},
  toast: null,
  requestedRightSubTab: null,
  ...initialPrefs,
})

subscribeModelsCatalog(() => {
  const catalog = readModelsCatalogSnapshot()
  if (targetAppChosen || !catalog.loaded) return
  const targetApp = defaultTargetApp(catalog.byoaAgents)
  if (sessionModeStore.getSnapshot().targetApp !== targetApp) sessionModeStore.update((d) => { d.targetApp = targetApp })
})

function persistPrefs(): void {
  try {
    if (typeof localStorage === 'undefined') return
    const s = sessionModeStore.getSnapshot()
    localStorage.setItem('axio.pool.v5', JSON.stringify({
      leaderModel: s.leaderModel,
      workerPool: s.workerPool,
      workspaceMode: s.workspaceMode,
      targetApp: targetAppChosen ? s.targetApp : null,
    }))
  } catch { /* ignore */ }
}

export function showToast(tone: ToastMessage['tone'], text: string): void {
  const id = ++toastSeq
  sessionModeStore.update((d) => { d.toast = { id, tone, text } })
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    if (sessionModeStore.getSnapshot().toast?.id === id) {
      sessionModeStore.update((d) => { d.toast = null })
    }
  }, 4000)
}

export function dismissToast(): void {
  if (toastTimer) { clearTimeout(toastTimer); toastTimer = null }
  sessionModeStore.update((d) => { d.toast = null })
}

export function toggleSessionOrchestrate(sessionId: string): void {
  if (!sessionId) return
  sessionModeStore.update((d) => {
    d.orchestrateBySession = { ...d.orchestrateBySession, [sessionId]: !d.orchestrateBySession[sessionId] }
    d.inlineErrorBySession = { ...d.inlineErrorBySession, [sessionId]: null }
  })
  persistSwarmSessions()
}

export function setSessionOrchestrate(sessionId: string, enabled: boolean): void {
  if (!sessionId) return
  sessionModeStore.update((d) => {
    const next = { ...d.orchestrateBySession }
    if (enabled) {
      delete next[sessionId]
      next[sessionId] = true
    } else {
      next[sessionId] = false
    }
    d.orchestrateBySession = next
    if (!enabled) {
      d.inlineErrorBySession = { ...d.inlineErrorBySession, [sessionId]: null }
    }
  })
  persistSwarmSessions()
}

export function recordSessionCwd(sessionId: string, cwd: string | null): void {
  if (!sessionId) return
  const current = sessionModeStore.getSnapshot().cwdBySession[sessionId]
  if (current === cwd) return
  sessionModeStore.update((d) => {
    d.cwdBySession = { ...d.cwdBySession, [sessionId]: cwd }
  })
}

export function setOrchestratePrefs(patch: Partial<Pick<SessionModeState, 'leaderModel' | 'workerPool' | 'workspaceMode' | 'targetApp'>>): void {
  if (patch.targetApp !== undefined) targetAppChosen = true
  sessionModeStore.update((d) => Object.assign(d, patch))
  persistPrefs()
}

export function setSessionPlan(sessionId: string, plan: PlanPreview | null): void {
  if (!sessionId) return
  sessionModeStore.update((d) => {
    d.planBySession = { ...d.planBySession, [sessionId]: plan }
  })
}

export function assignSessionPlanPart(sessionId: string, index: number, next: PartAssignment): void {
  const plan = sessionModeStore.getSnapshot().planBySession[sessionId]
  if (!plan) return
  setSessionPlan(sessionId, { ...plan, parts: plan.parts.map((part, i) => (i === index ? assignPart(part, next) : part)) })
}

function isTimeoutError(error: unknown): boolean {
  const name = typeof error === 'object' && error !== null && 'name' in error ? (error as { name?: unknown }).name : undefined
  return name === 'TimeoutError' || name === 'AbortError'
}

/** Permanently drop a task's worktree and branch after the operator confirms. */
export async function discardTaskWorktree(taskId: string, branch: string | null | undefined): Promise<void> {
  if (!window.confirm(`Discard ${branch ?? taskId}? Its worktree and branch are deleted and cannot be restored.`)) return
  try {
    const res = await fetch(`/axio-bridge/tasks/${encodeURIComponent(taskId)}/discard`, {
      method: 'POST',
      cache: 'no-store',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ reason: 'discarded by operator' }),
      signal: AbortSignal.timeout(30_000),
    })
    const body = (await res.json().catch(() => null)) as { ok?: boolean; discarded?: boolean; error?: string } | null
    if (res.ok && body?.discarded) showToast('ok', 'Worktree discarded')
    else if (res.ok && body?.ok) showToast('warn', 'This task has no worktree left to discard')
    else showToast('bad', body?.error ?? `Discard failed (HTTP ${res.status})`)
  } catch (error: unknown) {
    showToast('bad', isTimeoutError(error)
      ? 'Discard timed out; the server may still be changing this worktree.'
      : error instanceof Error ? error.message : String(error))
  }
  void orchestration.refresh()
}

export function setSessionInlineError(sessionId: string, error: string | null): void {
  if (!sessionId) return
  sessionModeStore.update((d) => {
    d.inlineErrorBySession = { ...d.inlineErrorBySession, [sessionId]: error }
  })
}

export function selectMissionForProject(projectKey: string, goalId: string): void {
  sessionModeStore.update((d) => {
    d.selectedMissionByProject = { ...d.selectedMissionByProject, [projectKey]: goalId }
  })
}

export function requestRightSubTab(tab: 'graph' | 'swarm' | 'worktrees' | null): void {
  sessionModeStore.update((d) => { d.requestedRightSubTab = tab })
}

export async function dispatchGoalFromSession({
  sessionId,
  text,
  cwdOverride,
  openGraphTab,
}: {
  sessionId: string
  text: string
  cwdOverride?: string | null
  openGraphTab?: (sid: string) => void
}): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  const s = sessionModeStore.getSnapshot()
  if (s.submittingBySession[sessionId]) {
    return { ok: false, error: 'Already submitting' }
  }
  sessionModeStore.update((d) => {
    d.submittingBySession = { ...d.submittingBySession, [sessionId]: true }
    d.inlineErrorBySession = { ...d.inlineErrorBySession, [sessionId]: null }
  })

  try {
    const catalog = readModelsCatalogSnapshot()
    const effectiveLeader = s.leaderModel ?? catalog.defaultModel ?? catalog.models[0]?.id ?? null
    const pool = s.workerPool.length > 0 ? s.workerPool : (effectiveLeader ? [effectiveLeader] : [])
    const cwd = cwdOverride ?? s.cwdBySession[sessionId] ?? catalog.project?.path ?? null
    const normPath = (p: string | null | undefined) => (p ?? '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase()
    let cwdIsGit: boolean | null = cwd && normPath(cwd) === normPath(catalog.project?.path)
      ? (typeof catalog.project?.isGit === 'boolean' ? catalog.project.isGit : null)
      : null
    if (s.workspaceMode === 'auto' && cwd && cwdIsGit === null) {
      try {
        const probe = await fetch('/axio-bridge/projects/select', {
          method: 'POST',
          cache: 'no-store',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ path: cwd, workspaceMode: 'auto' }),
          signal: AbortSignal.timeout(30_000),
        })
        const probeBody = (await probe.json().catch(() => null)) as { ok?: boolean; active?: { isGit?: boolean }; current?: { isGit?: boolean }; project?: { isGit?: boolean } } | null
        const probedIsGit = probeBody?.active?.isGit ?? probeBody?.current?.isGit ?? probeBody?.project?.isGit
        if (probe.ok && probeBody?.ok && typeof probedIsGit === 'boolean') {
          cwdIsGit = probedIsGit
        }
      } catch {
        // Fallback to 'auto' if project probe fails.
      }
    }
    const effectiveWorkspaceMode = s.workspaceMode === 'auto'
      ? (cwdIsGit === false ? 'shared' : (cwdIsGit === true ? 'worktree' : 'auto'))
      : s.workspaceMode

    const existingPlan = s.planBySession[sessionId] ?? null
    const targetApp = s.targetApp && s.targetApp !== 'native' ? s.targetApp : null
    const cleanText = text.trim()
    const payload = existingPlan?.parts?.length
      ? {
          text: cleanText,
          parts: partsForDispatch(existingPlan.parts, targetApp),
          cwd,
          sessionId,
          plannerModel: existingPlan.plannerModel ?? effectiveLeader,
          workspaceMode: effectiveWorkspaceMode,
        }
      : targetApp
        ? {
            text: cleanText,
            autoPlan: true,
            cwd,
            sessionId,
            plannerModel: `byoa:${targetApp}`,
            models: [`byoa:${targetApp}`],
            workspaceMode: effectiveWorkspaceMode,
          }
        : {
            text: cleanText,
            autoPlan: true,
            cwd,
            sessionId,
            plannerModel: effectiveLeader,
            models: pool,
            workspaceMode: effectiveWorkspaceMode,
          }

    const res = await fetch('/axio-bridge/goal', {
      method: 'POST',
      cache: 'no-store',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(130_000),
    })
    const body = (await res.json().catch(() => null)) as { ok?: boolean; error?: string; tasks?: unknown[] } | null
    if (!res.ok || body?.ok !== true) {
      const msg = body?.error ?? `Dispatch failed (HTTP ${res.status})`
      setSessionInlineError(sessionId, msg)
      return { ok: false, error: msg }
    }
    const count = body.tasks?.length ?? 0
    setSessionPlan(sessionId, null)
    showToast('ok', `Swarm started: ${count} worker${count === 1 ? '' : 's'}`)
    void orchestration.refresh()
    openGraphTab?.(sessionId)
    return { ok: true, count }
  } catch (error: unknown) {
    const timedOut = isTimeoutError(error)
    const msg = timedOut
      ? 'Mission dispatch timed out; the mission may still be created on the server.'
      : error instanceof Error ? error.message : String(error)
    setSessionInlineError(sessionId, msg)
    if (timedOut) void orchestration.refresh()
    return { ok: false, error: msg }
  } finally {
    sessionModeStore.update((d) => {
      d.submittingBySession = { ...d.submittingBySession, [sessionId]: false }
    })
  }
}
