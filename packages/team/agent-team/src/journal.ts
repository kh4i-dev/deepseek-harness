/** Serialized Team transactions over the exact live Lead Session log. */

import type { Agent } from '@deepseek-ai/dsh-agent'
import type { ProjectionHandle } from '@deepseek-ai/dsh-session-projection'
import type { Context } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session'
import type { TeamProjectionState, TeamState } from './projection.ts'

import { brandString } from '@deepseek-ai/dsh-brand'
import type { TeamId } from './types.ts'
import { TeamError } from './error.ts'
import type { TeamDispatchSnapshot, TeamGateSnapshot, TeamTaskSnapshot } from './types.ts'

/** Owns per-Lead transaction order and committed Team event publication. */
export class TeamJournal {
  private readonly tails = new Map<SessionId, Promise<void>>()
  private readonly pendingFlushes = new Set<Promise<void>>()

  /**
   * @param ctx - Team service context with the injected Session service.
   * @param teamProjectionHandle - Team state registration owned by the Team service.
   */
  constructor(
    private readonly ctx: Context,
    private readonly teamProjectionHandle: ProjectionHandle<TeamProjectionState>,
  ) {
  }

  /**
   * Read authoritative Team state for one exact live Lead.
   * @param root - exact live Team Lead.
   * @returns current projected state selected by the Lead Team id.
   * @throws {TeamError} `TEAM_STATE_CORRUPT` when the durable Team projection has failed.
   */
  state(root: Agent): TeamState {
    const projection = this.teamProjectionHandle.stateOf(root.session)
    if (projection.failure !== undefined) throw new TeamError(projection.failure, 'TEAM_STATE_CORRUPT')
    return projection
  }

  /**
   * Serialize one Lead's asynchronous mutation operation.
   * @param rootId - Lead Session identity selecting the transaction queue.
   * @param operation - complete read-check-append operation.
   * @returns the operation result.
   */
  async transact<T>(rootId: SessionId, operation: () => Promise<T>): Promise<T> {
    const prior = this.tails.get(rootId) ?? Promise.resolve()
    const run = prior.then(operation, operation)
    const tail = run.then(() => undefined, () => undefined)
    this.tails.set(rootId, tail)
    try {
      return await run
    } finally {
      if (this.tails.get(rootId) === tail) this.tails.delete(rootId)
    }
  }

  /**
   * Append and flush one task revision.
   * @param root - live tree root whose Session stores the task.
   * @param task - complete committed task revision.
   * @throws TEAM_TASK_PERSISTENCE_UNCONFIRMED after append when flush fails or has no listener; read the task before retrying.
   */
  async appendAndFlush(root: Agent, task: TeamTaskSnapshot): Promise<void> {
    root.session.append('team/task', { version: 2, teamId: brandString<TeamId>(root.id), task })
    await this.flushBarrier(root, `task "${task.id}" revision ${task.revision}`, 'read the task before retrying')
  }

  /**
   * Append and flush one dispatch attempt lifecycle event.
   * @param root - live tree root whose Session stores the dispatch.
   * @param dispatch - complete committed dispatch snapshot.
   */
  async appendDispatchAndFlush(root: Agent, dispatch: TeamDispatchSnapshot): Promise<void> {
    root.session.append('team/dispatch', { version: 1, teamId: brandString<TeamId>(root.id), dispatch })
    await this.flushBarrier(root, `dispatch "${dispatch.id}"`, 'read the dispatch before retrying')
  }

  /**
   * Append and flush one decision gate lifecycle event.
   * @param root - live tree root whose Session stores the gate.
   * @param gate - complete committed gate snapshot.
   */
  async appendGateAndFlush(root: Agent, gate: TeamGateSnapshot): Promise<void> {
    root.session.append('team/gate', { version: 1, teamId: brandString<TeamId>(root.id), gate })
    await this.flushBarrier(root, `gate "${gate.id}"`, 'read the gate before retrying')
  }

  /**
   * R5 durability sync barrier: dispatch/gate/task events là state-committing —
   * LUÔN sync flush bất kể durabilityMode; SIGKILL sau khi append không được
   * mất bằng chứng ledger. Chỉ event tần suất cao (text delta, log stream)
   * mới được phép async/exit.
   * @param root - live tree root.
   * @param subject - human-readable subject for the error message.
   * @param retryHint - tells the caller what to read before retrying.
   */
  private async flushBarrier(root: Agent, subject: string, retryHint: string): Promise<void> {
    await this.doFlush(root, subject, retryHint)
  }

  /**
   * Drain all pending async flushes (called at teardown). Rejects on the first
   * failure so the caller knows persistence was incomplete.
   */
  async drainFlushes(): Promise<void> {
    const all = [...this.pendingFlushes]
    if (all.length === 0) return
    this.pendingFlushes.clear()
    await Promise.all(all)
  }

  private async doFlush(root: Agent, subject: string, retryHint: string): Promise<void> {
    try {
      const participated = await this.ctx.sessions.flush(root.session)
      if (!participated) throw new Error('No session durability listener participated')
    } catch (error: unknown) {
      throw new TeamError(
        `${subject} is visible, but persistence was not confirmed; ${retryHint}`,
        'TEAM_TASK_PERSISTENCE_UNCONFIRMED',
        { cause: error },
      )
    }
  }
}
