import { mountWorkingDirectoryFixture } from './working-directory-fixture.ts'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, mkdir, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeFileSync } from 'node:fs'
import { Context } from '@deepseek-ai/cordis'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import type { Agent } from '@deepseek-ai/dsh-agent'
import AgentLoop from '@deepseek-ai/dsh-agent-loop'
import { mountAgentLoopTestDependencies } from '@deepseek-ai/dsh-agent-loop-testkit'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { ContentBlock } from '@deepseek-ai/dsh-llm'
import { createActivationWorktree, sweepOrphanWorktrees, SubagentError, type WorktreeIsolation } from '@deepseek-ai/dsh-subagent'
import type { SessionId } from '@deepseek-ai/dsh-session'
import * as JsonlSessionPersistence from '@deepseek-ai/dsh-session-persistence-jsonl'
import * as Spawn from '@deepseek-ai/dsh-subagent-spawn-in-process'
import { MockAdapter, textResponse } from '../../../core/agent-loop/tests/mock-adapter.ts'
import SubagentRuntime from '../src/index.ts'
import { TestSessionQuery } from './test-session-query.ts'

// Các test này chạy git thật + sweep nhiều bước: 5s mặc định bị vượt khi máy
// tải cao (đã gặp khi chạy gộp suite) — nới lên 30s cho riêng file này.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

/** Run git in `directory` and return trimmed stdout. */
function git(directory: string, args: string[]): string {
  return execFileSync('git', args, { cwd: directory, encoding: 'utf8', windowsHide: true }).trim()
}

/** Unix-normalize a Windows path so git output and node paths compare equal. */
function normalize(path: string): string {
  return path.replace(/\\/g, '/')
}

async function fixture({ repository = true }: { repository?: boolean } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'dsh-worktree-'))
  const origin = join(root, 'repo')
  await mkdir(origin, { recursive: true })
  if (repository) {
    git(origin, ['init'])
    git(origin, ['-c', 'user.name=test', '-c', 'user.email=test@example.com', 'commit', '--allow-empty', '-m', 'init'])
  }
  const ctx = new Context()
  onTestFinished(async () => {
    await ctx.fiber.dispose()
    await rm(root, { recursive: true, force: true })
  })
  await mountAgentLoopTestDependencies(ctx, { workingDirectory: true })
  await ctx.plugin(AgentLoop, { agents: [] })
  await ctx.plugin(JsonlSessionPersistence, { root: join(root, 'sessions') })
  await ctx.plugin(TestSessionQuery)
  await mountWorkingDirectoryFixture(ctx)
  await ctx.plugin(SubagentRuntime)
  await ctx.plugin(Spawn, { providerName: 'spawn' })
  const adapter = new MockAdapter([textResponse('parent'), textResponse('child')])
  ctx.llm.registerAdapter(['mock'], adapter)
  const { agent: parent } = await ctx.agents.create({
    sessionId: brandString<SessionId>('worktree-parent'),
    meta: { cwd: origin },
    agentOptions: { provider: 'mock', model: 'mock' },
  })
  return { ctx, parent, origin }
}

/** Start one caller-delivered spawn child with an optional name and isolation mode. */
async function startChild(
  ctx: Context,
  parent: Agent,
  options: { name?: string; isolation?: WorktreeIsolation; provider?: string } = {},
) {
  const activation = await ctx.subagents.startActivation({
    provider: 'spawn', label: 'worktree child', delivery: 'caller',
    parent, prompt: [{ type: 'text', text: 'child' }] satisfies ContentBlock[],
    signal: new AbortController().signal,
    ...options,
  })
  return { ...activation, localAgent: ctx.agents.get(activation.childId)! }
}

describe('subagent worktree isolation', () => {
  it('runs an isolated child in a fresh worktree on a dedicated branch', async () => {
    const { ctx, parent, origin } = await fixture()
    const run = await startChild(ctx, parent, { name: 'worker', isolation: 'worktree' })
    const cwd = ctx.workingDirectory.get(run.localAgent.session)
    onTestFinished(() => rm(cwd, { recursive: true, force: true }))

    expect(existsSync(cwd)).toBe(true)
    // Enforcement through working-directory.set: the child's tool calls resolve here.
    const worktreeDir = await realpath(cwd)
    expect(normalize(worktreeDir)).not.toBe(normalize(await realpath(origin)))
    const toplevel = git(cwd, ['rev-parse', '--show-toplevel'])
    expect(normalize(await realpath(toplevel))).toBe(normalize(worktreeDir))
    expect(git(cwd, ['branch', '--show-current'])).toMatch(/^axio-worker-worker-\d+$/)
    // The branch and the linked worktree are visible from the parent repository.
    expect(git(origin, ['branch', '--list', 'axio-worker-*'])).not.toBe('')
    expect(git(origin, ['worktree', 'list', '--porcelain'])).toContain(normalize(worktreeDir))
  })

  it('removes a clean worktree and deletes its branch at disposal', async () => {
    const { ctx, parent, origin } = await fixture()
    const run = await startChild(ctx, parent, { name: 'cleaner', isolation: 'worktree' })
    const cwd = ctx.workingDirectory.get(run.localAgent.session)

    await run.result
    await vi.waitFor(() => { expect(ctx.agents.get(run.childId)).toBeUndefined() })
    expect(existsSync(cwd)).toBe(false)
    expect(git(origin, ['branch', '--list', 'axio-worker-*'])).toBe('')
    expect(git(origin, ['worktree', 'list', '--porcelain'])).not.toContain(normalize(cwd))
  })

  it('keeps a worktree whose child left untracked changes', async () => {
    const { ctx, parent } = await fixture()
    const run = await startChild(ctx, parent, { name: 'writer', isolation: 'worktree' })
    const cwd = ctx.workingDirectory.get(run.localAgent.session)
    onTestFinished(() => rm(cwd, { recursive: true, force: true }))
    await writeFile(join(cwd, 'finding.txt'), 'kept', 'utf8')

    await run.result
    await vi.waitFor(() => { expect(ctx.agents.get(run.childId)).toBeUndefined() })
    expect(existsSync(cwd)).toBe(true)
    expect(existsSync(join(cwd, 'finding.txt'))).toBe(true)
  })

  it('keeps a worktree whose child committed on its branch', async () => {
    const { ctx, parent } = await fixture()
    const run = await startChild(ctx, parent, { name: 'committer', isolation: 'worktree' })
    const cwd = ctx.workingDirectory.get(run.localAgent.session)
    onTestFinished(() => rm(cwd, { recursive: true, force: true }))
    git(cwd, ['-c', 'user.name=child', '-c', 'user.email=child@example.com', 'commit', '--allow-empty', '-m', 'wip'])

    await run.result
    await vi.waitFor(() => { expect(ctx.agents.get(run.childId)).toBeUndefined() })
    expect(existsSync(cwd)).toBe(true)
    // The branch survives with the child's commit for later inspection.
    expect(git(cwd, ['log', '-1', '--format=%s'])).toBe('wip')
  })

  it('rejects worktree isolation outside a git repository', async () => {
    const { ctx, parent } = await fixture({ repository: false })
    const failure: unknown = await startChild(ctx, parent, { name: 'orphan', isolation: 'worktree' }).then(
      () => { throw new Error('expected the start to reject') },
      error => error,
    )
    expect(failure).toBeInstanceOf(SubagentError)
    expect((failure as SubagentError).code).toBe('WORKTREE_NOT_GIT')
    // The failed start rolled back without publishing a child.
    expect(ctx.agents.list().map(agent => agent.id)).toEqual([parent.id])
  })

  it('rejects worktree isolation for a provider without the capability', async () => {
    const { ctx, parent } = await fixture()
    const unregister = ctx.subagents.registerProvider({
      name: 'no-worktree',
      capabilities: { agentOptions: true, agentPreset: false, outputSchema: true, depthLimit: true, worktreeIsolation: false },
      inheritsParentContext: false,
      prepareContinuable: () => Promise.resolve({}),
    })
    try {
      const failure: unknown = await startChild(ctx, parent, { provider: 'no-worktree', isolation: 'worktree' }).then(
        () => { throw new Error('expected the start to reject') },
        error => error,
      )
      expect(failure).toBeInstanceOf(SubagentError)
      expect((failure as SubagentError).code).toBe('UNSUPPORTED_CAPABILITY')
      expect((failure as SubagentError).message).toContain('worktreeIsolation')
      expect(ctx.agents.list().map(agent => agent.id)).toEqual([parent.id])
    } finally {
      unregister()
    }
  })

  it('keeps an explicitly non-isolated child in the resolved directory', async () => {
    const { ctx, parent, origin } = await fixture()
    const run = await startChild(ctx, parent, { isolation: 'none' })

    expect(await realpath(ctx.workingDirectory.get(run.localAgent.session))).toBe(await realpath(origin))
    await run.result
    await vi.waitFor(() => { expect(ctx.agents.get(run.childId)).toBeUndefined() })
    expect(git(origin, ['branch', '--list', 'axio-worker-*'])).toBe('')
  })

  it('the boot sweep settles untouched orphans and keeps modified ones', async () => {
    const { origin } = await fixture()
    // Two orphans: one the child left untouched, one the child modified.
    const untouched = createActivationWorktree({ base: origin, name: 'sweep-clean', signal: new AbortController().signal })
    const modified = createActivationWorktree({ base: origin, name: 'sweep-dirty', signal: new AbortController().signal })
    writeFileSync(join(modified.path, 'child-change.txt'), 'keep me')

    expect(existsSync(untouched.path)).toBe(true)
    expect(existsSync(modified.path)).toBe(true)

    const cleaned = sweepOrphanWorktrees(new AbortController().signal)
    expect(cleaned).toBeGreaterThanOrEqual(1)
    expect(existsSync(untouched.path)).toBe(false)
    expect(existsSync(join(untouched.path, '..', 'axio-worktree.json'))).toBe(false)
    expect(git(origin, ['branch', '--list', untouched.branch])).toBe('')
    // The modified worktree and its branch are kept for inspection.
    expect(existsSync(modified.path)).toBe(true)
    expect(existsSync(join(modified.path, 'child-change.txt'))).toBe(true)
    expect(git(origin, ['branch', '--list', modified.branch])).not.toBe('')

    await modified.cleanup()
  })
})
