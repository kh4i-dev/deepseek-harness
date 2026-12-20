import React, { memo, useState } from 'react'
import type { BridgeGoal, BridgeTask, ModelsCatalog, PlanPreview } from '../types.ts'
import { DOT_KIND, EX_SHORT_NAME, STATUS_LABEL } from '../styles.ts'
import { resolveTaskModelOrExecutor, shortModelName } from '../state/swarm-store.ts'
import { AxButton } from './Primitives.tsx'
import { DynamicLeaderPopover, DynamicPoolPopover } from './ModelPopovers.tsx'
import { PlanIcon, SandboxIcon, WorktreeIcon } from './Icons.tsx'
import { PlanPartAssignment } from './PlanPartAssignment.tsx'
import type { PartAssignment } from '../state/plan-assignment.ts'

function fmtClock(iso?: string | null): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

function computeElapsedLabel(goal: BridgeGoal | null, tasks: readonly BridgeTask[]): string {
  if (!goal?.createdAt) return 'Worked · idle'
  const start = Date.parse(goal.createdAt)
  if (!Number.isFinite(start)) return 'Worked · active'
  const end = goal.verdictAt ? Date.parse(goal.verdictAt) : Date.now()
  const sec = Math.max(1, Math.round(((Number.isFinite(end) ? end : Date.now()) - start) / 1000))
  if (sec < 60) return `Worked for ${sec}s`
  const m = Math.floor(sec / 60)
  const s = sec % 60
  return `Worked for ${m}m ${s}s${tasks.length > 0 ? ` · ${tasks.filter((t) => t.status === 'done').length}/${tasks.length} tasks` : ''}`
}

export interface CoordinatorPaneProps {
  currentGoal: BridgeGoal | null
  tasks: readonly BridgeTask[]
  activeCount: number
  blockedCount: number
  effectiveLeader: string | null
  catalog: ModelsCatalog
  workerPool: string[]
  workspaceMode: 'auto' | 'worktree' | 'shared'
  targetApp: string
  fullAccessEnabled: boolean
  draft: string
  planning: boolean
  submitting: boolean
  planned: PlanPreview | null
  inlineError: string | null
  setDraft: (value: string) => void
  onSelectTask: (taskId: string) => void
  onNewMission: () => void
  onPlan: () => void
  onDispatch: () => void
  onClearPlan: () => void
  onAssignPart: (index: number, next: PartAssignment) => void
  onOpenSandbox: () => void
  onCycleWorkspaceMode: () => void
  onChangeLeader: (modelId: string | null) => void
  onChangePool: (pool: string[]) => void
  onChangeTargetApp: (appId: string) => void
}

export const CoordinatorPane = memo(function CoordinatorPane({
  currentGoal,
  tasks,
  activeCount,
  blockedCount,
  effectiveLeader,
  catalog,
  workerPool,
  workspaceMode,
  targetApp,
  fullAccessEnabled,
  draft,
  planning,
  submitting,
  planned,
  inlineError,
  setDraft,
  onSelectTask,
  onNewMission,
  onPlan,
  onDispatch,
  onClearPlan,
  onAssignPart,
  onOpenSandbox,
  onCycleWorkspaceMode,
  onChangeLeader,
  onChangePool,
  onChangeTargetApp,
}: CoordinatorPaneProps) {
  const [expandedWorkers, setExpandedWorkers] = useState<Record<string, boolean>>({})
  const byoaAgents = catalog.byoaAgents ?? []
  const targetOptions = [
    { id: 'native', label: 'AXIOREN Native' },
    ...(['codex', 'antigravity', 'opencode', 'claude-code', 'gemini-cli'] as const).map((id) => {
      const hit = byoaAgents.find((a) => a.id === id)
      return {
        id,
        label: `${EX_SHORT_NAME[id] ?? id}${hit?.available ? ' (CLI)' : ''}`,
      }
    }),
  ]

  return (
    <section className="ax-orca-pane-main">
      <div className="ax-orca-tabstrip">
        <div className="ax-orca-tabs">
          <div className="ax-orca-tab" data-active="true">
            <span className="ax-dot" data-kind={activeCount > 0 ? 'ongoing' : (blockedCount > 0 ? 'error' : (currentGoal?.verdict === 'verified' ? 'done' : 'idle'))} />
            <span style={{ maxWidth: 280, overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {currentGoal ? (currentGoal.text ?? currentGoal.goalId) : 'New Coordinator Mission'}
            </span>
          </div>
          <button
            type="button"
            className="ax-orca-tab"
            title="Start a new multi-worker mission"
            onClick={onNewMission}
          >
            +
          </button>
        </div>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flex: '0 0 auto' }}>
          {targetApp !== 'native' ? (
            <span className="ax-pill" data-tone="accent">{EX_SHORT_NAME[targetApp] ?? targetApp}</span>
          ) : null}
          <span className="ax-caption ax-mono">{shortModelName(currentGoal?.plannerModel ?? effectiveLeader)}</span>
        </div>
      </div>

      <div className="ax-orca-thread">
        <div className="ax-orca-thread-inner">
          {!currentGoal ? (
            <div className="ax-empty">
              <div className="ax-orca-brand-badge" style={{ width: 28, height: 28, fontSize: 15, marginBottom: 4 }}>A</div>
              <h3>AXIOREN Parallel Coordinator</h3>
              <p>Describe a task below to orchestrate native Swarm workers or steer external CLIs like Codex, Antigravity, and OpenCode.</p>
            </div>
          ) : (
            <>
              <div
                style={{
                  padding: '9px 12px',
                  borderRadius: 8,
                  border: '1px solid rgba(255,255,255,0.08)',
                  background: 'var(--dsw-alias-bg-layer-1, #161617)',
                  fontSize: 13,
                  lineHeight: 1.5,
                }}
              >
                {currentGoal.text ?? currentGoal.goalId}
              </div>

              <div className="ax-orca-worked-row">
                <span>{`${computeElapsedLabel(currentGoal, tasks)} ›`}</span>
              </div>

              {tasks.map((t) => (
                <div
                  key={`spawn-${t.taskId}`}
                  className="ax-orca-spawn-row"
                  onClick={() => onSelectTask(t.taskId)}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0, overflow: 'hidden', flex: '1 1 auto' }}>
                    <span className="ax-dot" data-kind={DOT_KIND[t.status] ?? 'idle'} />
                    <span className="ax-caption" style={{ whiteSpace: 'nowrap', flex: '0 0 auto' }}>Started worker</span>
                    <span style={{ fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{`${t.name ?? t.taskId} ↗`}</span>
                  </span>
                  <span className="ax-caption ax-mono" style={{ whiteSpace: 'nowrap', flex: '0 0 auto' }}>{`${resolveTaskModelOrExecutor(t)} · ${fmtClock(currentGoal.createdAt)}`}</span>
                </div>
              ))}

              {tasks.map((t) => {
                const isCollapsed = expandedWorkers[t.taskId] === false
                const fileCount = t.artifact?.files?.length ?? 0
                const statusSummary = t.statusReason
                  ?? (t.verify?.passed === true
                    ? 'Verified on disk & runtime checks passed.'
                    : (t.status === 'running' ? 'Working inside isolated workspace…' : `Status: ${STATUS_LABEL[t.status] ?? t.status}`))
                return (
                  <div key={`upd-${t.taskId}`} className="ax-orca-update-card">
                    <div
                      className="ax-orca-update-head"
                      onClick={() => onSelectTask(t.taskId)}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                        <span className="ax-dot" data-kind={DOT_KIND[t.status] ?? 'idle'} />
                        <span className="ax-caption">Update from worker</span>
                        <span style={{ fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{`${t.name ?? t.taskId} ↗`}</span>
                      </span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flex: '0 0 auto' }}>
                        {fileCount > 0 ? <span className="ax-diff-pill">{`+${fileCount} files`}</span> : null}
                        <button
                          type="button"
                          className="ax-btn ax-btn-sm ax-btn-ghost"
                          onClick={(ev) => {
                            ev.stopPropagation()
                            setExpandedWorkers((m) => ({ ...m, [t.taskId]: isCollapsed }))
                          }}
                        >
                          {isCollapsed ? '▾' : '▴'}
                        </button>
                      </span>
                    </div>
                    {!isCollapsed ? (
                      <div className="ax-orca-update-body">
                        <div>{statusSummary}</div>
                        {t.workspace?.branch ? (
                          <div className="ax-orca-file-line">
                            <span className="ax-mono" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{`Worktree · ${t.workspace.branch}`}</span>
                            <span className="ax-caption">{t.merge?.status ?? 'active'}</span>
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                )
              })}
            </>
          )}

          {planned?.parts?.length ? (
            <div className="ax-orca-update-card" data-axio-plan-card="true">
              <div className="ax-orca-update-head">
                <span style={{ fontWeight: 500 }}>{`DAG Preview (${planned.parts.length} parts · ${shortModelName(planned.plannerModel)})`}</span>
                <div style={{ display: 'inline-flex', gap: 6 }}>
                  <AxButton label="Dispatch" size="sm" variant="primary" disabled={submitting} onClick={onDispatch} />
                  <AxButton label="✕" size="sm" variant="ghost" onClick={onClearPlan} />
                </div>
              </div>
              <div className="ax-orca-update-body">
                {planned.parts.map((p, idx) => (
                  <div key={p.name ?? idx} className="ax-orca-file-line">
                    <span>{`${idx + 1}. ${p.title ?? p.name}`}</span>
                    <PlanPartAssignment
                      part={p}
                      listId={`axio-studio-models-${idx}`}
                      targetApp={targetApp}
                      catalog={catalog}
                      disabled={submitting}
                      onAssign={(next) => onAssignPart(idx, next)}
                    />
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {inlineError ? (
            <div className="ax-caption" data-tone="bad" style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid rgba(239,68,68,0.35)' }}>
              {inlineError}
            </div>
          ) : null}
        </div>
      </div>

      <div className="ax-orca-composer-wrap">
        <div className="ax-orca-composer-inner">
          <div className="ax-orca-composer">
            <textarea
              placeholder="Ask anything, @ to mention files, / for commands — Enter launches parallel Swarm"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  onDispatch()
                }
              }}
            />
            <div className="ax-orca-composer-bar">
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                <select
                  aria-label="Target execution app or agent"
                  className="ax-target-select"
                  data-axio-target-select="true"
                  value={targetApp}
                  onChange={(e) => onChangeTargetApp(e.target.value)}
                  title="Steer task via AXIOREN Native Swarm or an external CLI (Codex, Antigravity, OpenCode, Claude Code, Gemini CLI)"
                >
                  {targetOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>{opt.label}</option>
                  ))}
                </select>
                <button
                  type="button"
                  className="ax-pill-btn"
                  disabled={!draft.trim() || planning}
                  onClick={onPlan}
                  title="Preview DAG decomposition before dispatching"
                >
                  <PlanIcon size={12} />
                  <span>{planning ? 'Planning…' : 'Plan'}</span>
                </button>
                <button
                  type="button"
                  className="ax-pill-btn"
                  onClick={onOpenSandbox}
                  title="Sandbox policy"
                  style={{ color: fullAccessEnabled ? '#eab308' : undefined }}
                >
                  <SandboxIcon size={12} />
                  <span>{fullAccessEnabled ? 'Full access ▾' : 'Workspace Write ▾'}</span>
                </button>
                <button
                  type="button"
                  className="ax-pill-btn"
                  onClick={onCycleWorkspaceMode}
                >
                  <WorktreeIcon size={12} />
                  <span>{`WT: ${workspaceMode}`}</span>
                </button>
              </div>

              <div className="ax-orca-composer-right">
                <DynamicLeaderPopover
                  value={effectiveLeader}
                  catalog={catalog}
                  onChange={onChangeLeader}
                />
                <DynamicPoolPopover
                  pool={workerPool}
                  leaderModel={effectiveLeader}
                  catalog={catalog}
                  onChangePool={onChangePool}
                />
                <button
                  type="button"
                  className="ax-orca-send-btn"
                  disabled={submitting || (!draft.trim() && !planned?.parts?.length)}
                  onClick={onDispatch}
                  title="Dispatch mission (Enter)"
                  aria-label="Send mission"
                >
                  ↑
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
})
