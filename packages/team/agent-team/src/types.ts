/** Public Agent Teams identities, durable records, and service request values. */

import type { Branded } from '@deepseek-ai/dsh-brand'
import type { ContentBlock } from '@deepseek-ai/dsh-llm/types'
import type { SessionId } from '@deepseek-ai/dsh-session/types'

/** Identifies the implicit team rooted at one top-level Session. */
export type TeamId = Branded<'TeamId'>

/**
 * Brand one root Session identity as its implicit Team identity.
 * @param id - Root Session identity.
 * @returns the same string branded as a Team identity.
 */
export function TeamId(id: SessionId | string): TeamId {
  return id as TeamId
}

/** Stable identifier for one task in a Team. */
export type TeamTaskId = Branded<'TeamTaskId'>

/**
 * Brand a validated task id.
 * @param id - Team-local task identity.
 * @returns the same string branded as a Team task identity.
 */
export function TeamTaskId(id: string): TeamTaskId {
  return id as TeamTaskId
}

/** Stable identifier for one dispatch attempt of a Team task. */
export type TeamDispatchId = Branded<'TeamDispatchId'>

/**
 * Brand a dispatch attempt id.
 * @param id - Team-local dispatch identity.
 * @returns the same string branded as a Team dispatch identity.
 */
export function TeamDispatchId(id: string): TeamDispatchId {
  return id as TeamDispatchId
}

/** Stable identifier for one decision gate in a Team. */
export type TeamGateId = Branded<'TeamGateId'>

/**
 * Brand a decision gate id.
 * @param id - Team-local gate identity.
 * @returns the same string branded as a Team gate identity.
 */
export function TeamGateId(id: string): TeamGateId {
  return id as TeamGateId
}

/** Stable identifier for one durable peer message. */
export type TeamMessageId = Branded<'TeamMessageId'>

/**
 * Brand a generated peer-message id.
 * @param id - Durable mailbox message identity.
 * @returns the same string branded as a Team message identity.
 */
export function TeamMessageId(id: string): TeamMessageId {
  return id as TeamMessageId
}

/**
 * Teammate lifecycle. Continuable children of the Lead are always `active`;
 * `provisioning` and `failed` appear only in historical roster records.
 */
export type TeamMemberPhase = 'provisioning' | 'active' | 'failed'

/** Historical roster value written by earlier Team builds on every teammate lifecycle change. */
export interface TeamMemberSnapshot {
  readonly id: SessionId
  readonly name: string
  readonly description: string
  readonly provider: string
  readonly context: 'fresh' | 'fork'
  readonly phase: TeamMemberPhase
  readonly error?: string
}

/** Durable task lifecycle. */
export type TeamTaskStatus = 'pending' | 'in_progress' | 'completed' | 'deleted'

/** Whole durable task snapshot; every mutation increments {@link revision}. */
export interface TeamTaskSnapshot {
  readonly id: TeamTaskId
  readonly revision: number
  readonly subject: string
  readonly description: string
  readonly status: TeamTaskStatus
  readonly ownerId?: SessionId
  /** Immutable agent path captured at assignment; absent on unnamed historical owners. */
  readonly ownerName?: string
  readonly blockedBy: TeamTaskId[]
  readonly writeScopes: string[]
}

/** Lifecycle of one dispatch attempt. */
export type TeamDispatchStatus = 'dispatched' | 'succeeded' | 'failed'

/**
 * One execution attempt of a Team task on a live Agent. Separates the
 * work item (task) from each try so stale results cannot settle the
 * wrong attempt and retries address a specific dispatch.
 */
export interface TeamDispatchSnapshot {
  readonly id: TeamDispatchId
  readonly taskId: TeamTaskId
  readonly status: TeamDispatchStatus
  /** Live Agent identity that received this dispatch attempt. */
  readonly ownerId: SessionId
  /** Agent path captured at dispatch; absent on unnamed dispatches. */
  readonly ownerName?: string
}

/** Lifecycle of one decision gate. */
export type TeamGateStatus = 'open' | 'resolved'

/**
 * A blocking question owned by the Team Lead that holds one task
 * until resolved. First resolution wins; a repeat of the same value
 * is a success, a different value is a conflict.
 */
export interface TeamGateSnapshot {
  readonly id: TeamGateId
  readonly taskId: TeamTaskId
  readonly question: string
  readonly options: string[]
  readonly resolution?: string
  readonly status: TeamGateStatus
}

/** Runtime-enriched task view returned to tools and hosts. */
export interface TeamTaskView {
  readonly id: TeamTaskId
  readonly revision: number
  readonly subject: string
  readonly description: string
  readonly status: TeamTaskStatus
  readonly blockedBy: TeamTaskId[]
  readonly writeScopes: string[]
  readonly ownerId?: SessionId
  /** Immutable agent path captured at assignment; absent on unnamed historical owners. */
  readonly ownerName?: string
  readonly ready: boolean
  readonly writeScopeWarnings: string[]
}

/**
 * Durable Team state published to browser clients through the Lead Session's
 * `agentTeam` projection. `failure` names the first rejected persisted Team
 * record; tasks then stay at the last valid state.
 */
export interface TeamProjection {
  readonly enabled: boolean
  readonly tasks: TeamTaskView[]
  readonly failure?: string
}

declare module '@deepseek-ai/dsh-session-projection/types' {
  interface SessionProjectionMap {
    /** Saved selection and non-deleted task board of the Team rooted at the projected Session. */
    agentTeam: TeamProjection
  }
}

/** One peer message recorded by the historical Team mailbox. */
export interface TeamMessageSnapshot {
  readonly id: TeamMessageId
  readonly senderId: SessionId
  readonly senderName: string
  readonly targetId: SessionId
  readonly content: ContentBlock[]
}

/** Source recorded by a target Session for one historical Team mailbox delivery. */
export interface TeamMessageSource {
  readonly kind: 'team-message'
  readonly teamId: TeamId
  readonly messageId: TeamMessageId
  readonly senderId: SessionId
  readonly senderName: string
}

declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    'team-message': TeamMessageSource
  }
}

/** Durability mode for Team journal writes. */
export type DurabilityMode = 'sync' | 'async' | 'exit'

/** Team-service defaults and deployment limits. */
export interface Config {
  /** Enable new roots without a saved selection before their first step; defaults to false. Resumes retain saved mode. */
  readonly defaultEnabled?: boolean
  /** Maximum non-deleted tasks retained by one Team. */
  readonly maxTasks?: number
  /**
   * Durability mode for journal writes. `sync` flushes after every write
   * (default); `async` flushes without blocking; `exit` only at teardown.
   */
  readonly durabilityMode?: DurabilityMode
}

/** Input for creating one shared task. */
export interface CreateTeamTaskRequest {
  readonly subject: string
  readonly description: string
  readonly blockedBy?: readonly TeamTaskId[]
  readonly writeScopes?: readonly string[]
}

/** Supported task mutation actions. */
export type TeamTaskAction =
  | 'claim'
  | 'release'
  | 'edit'
  | 'set_dependencies'
  | 'complete'
  | 'reopen'
  | 'reassign'
  | 'delete'
  | 'settle_attempt'
  | 'gate_create'
  | 'gate_resolve'

/** Compare-and-set mutation of one shared task. */
export interface UpdateTeamTaskRequest {
  readonly taskId: TeamTaskId
  readonly expectedRevision: number
  readonly action: TeamTaskAction
  readonly subject?: string
  readonly description?: string
  readonly blockedBy?: readonly TeamTaskId[]
  readonly writeScopes?: readonly string[]
  readonly owner?: SessionId
  /** Dispatch fields for `settle_attempt`. */
  readonly dispatchId?: TeamDispatchId
  readonly dispatchStatus?: 'succeeded' | 'failed'
  /** Gate fields for `gate_create` / `gate_resolve`. */
  readonly gateQuestion?: string
  readonly gateOptions?: readonly string[]
  readonly gateResolution?: string
}

declare module '@deepseek-ai/dsh-session/types' {
  interface SessionEventMap {
    /** User-selected Team mode; child Agents use the selection of their runtime root. */
    'team/mode': { enabled: boolean }
    /** Historical teammate lifecycle value; new teammates are continuable entries in the Lead's subagent catalog. */
    'team/member': { version: 2; teamId: TeamId; member: TeamMemberSnapshot }
    /** Whole shared-task value, stored only in the Team Lead Session. */
    'team/task': { version: 2; teamId: TeamId; task: TeamTaskSnapshot }
    /** One dispatch attempt lifecycle, stored only in the Team Lead Session. */
    'team/dispatch': { version: 1; teamId: TeamId; dispatch: TeamDispatchSnapshot }
    /** One decision gate lifecycle, stored only in the Team Lead Session. */
    'team/gate': { version: 1; teamId: TeamId; gate: TeamGateSnapshot }
    /** Historical mailbox enqueue; new sends use the target Agent inbox. */
    'team/message/queued': { version: 2; teamId: TeamId; message: TeamMessageSnapshot }
    /** Historical acknowledgement that the target Session recorded a queued message. */
    'team/message/delivered': {
      version: 2
      teamId: TeamId
      messageId: TeamMessageId
      targetId: SessionId
    }
  }
}
