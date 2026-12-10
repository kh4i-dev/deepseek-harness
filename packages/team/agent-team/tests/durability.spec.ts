/**
 * Durability contract of the Team journal: `sync` confirms the dispatch/task
 * append on disk before returning, `async` tracks the flush and drains it at
 * teardown. Verified against real JSONL persistence, not an in-memory fake.
 */

import { describe, expect, it, vi } from 'vitest'
import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import AgentLoop from '@deepseek-ai/dsh-agent-loop'
import { mountAgentLoopTestDependencies } from '@deepseek-ai/dsh-agent-loop-testkit'
import type { SessionId } from '@deepseek-ai/dsh-session'
import * as JsonlSessionPersistence from '@deepseek-ai/dsh-session-persistence-jsonl'
import SubagentService from '@deepseek-ai/dsh-subagent'
import * as SubagentSpawn from '@deepseek-ai/dsh-subagent-spawn-in-process'
import { brandString } from '@deepseek-ai/dsh-brand'
import { mountWorkingDirectoryFixture } from '../../../subagent/subagent/tests/working-directory-fixture.ts'
import TeamService from '../src/index.ts'

// Persistence JSONL thật + git sweep: nới timeout cho máy tải cao.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })
import { TestSessionQuery } from './test-session-query.ts'

const roots: string[] = []
const contexts = new Set<Context>()

async function stack(config: { durabilityMode?: 'sync' | 'async' | 'exit' } = {}): Promise<{
  ctx: Context
  lead: Awaited<ReturnType<Context['agents']['create']>>['agent']
  root: string
}> {
  const root = mkdtempSync(join(tmpdir(), 'dsh-team-durability-'))
  roots.push(root)
  const ctx = new Context()
  contexts.add(ctx)
  await mountAgentLoopTestDependencies(ctx)
  await mountWorkingDirectoryFixture(ctx)
  await ctx.plugin(JsonlSessionPersistence, { root: join(root, 'jsonl'), compression: 'none' })
  await ctx.plugin(TestSessionQuery)
  await ctx.plugin(AgentLoop, { agents: [] })
  await ctx.plugin(SubagentService)
  await ctx.plugin(SubagentSpawn, { providerName: 'spawn' })
  await ctx.plugin(TeamService, config)
  const { agent: lead } = await ctx.agents.create({
    sessionId: brandString<SessionId>('durability-lead'),
    meta: { cwd: root },
    agentOptions: { provider: 'mock', model: 'mock' },
  })
  await ctx.agentTeams.setEnabled(lead, true)
  return { ctx, lead, root }
}

/** Count `team/task` events already written under the persistence root. */
function durableTeamTaskEvents(root: string): number {
  const dir = join(root, 'jsonl')
  if (!existsSync(dir)) return 0
  let count = 0
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) walk(path)
      else if (entry.name.endsWith('.jsonl')) {
        for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
          if (line.includes('"type":"team/task"')) count++
        }
      }
    }
  }
  walk(dir)
  return count
}

describe('Team journal durability', () => {
  it('sync mode confirms the task append on disk before createTask returns', async () => {
    const { ctx, lead, root } = await stack({ durabilityMode: 'sync' })
    try {
      await ctx.agentTeams.createTask(lead, { subject: 'sync task', description: 'confirmed on disk' })
      expect(durableTeamTaskEvents(root)).toBeGreaterThanOrEqual(1)
    } finally {
      contexts.delete(ctx)
      await ctx.fiber.dispose()
      await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
      roots.pop()
    }
  })

  it('async mode confirms the task append on disk immediately (R5 sync barrier)', async () => {
    const { ctx, lead, root } = await stack({ durabilityMode: 'async' })
    try {
      await ctx.agentTeams.createTask(lead, { subject: 'async task', description: 'sync barrier applies to every write' })
      // R5: mọi write qua journal là state-committing — sync barrier flush ngay
      // cả ở mode async; SIGKILL sau createTask không mất event.
      expect(durableTeamTaskEvents(root)).toBeGreaterThanOrEqual(1)
    } finally {
      contexts.delete(ctx)
      await ctx.fiber.dispose()
      await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
      roots.pop()
    }
  })

  it('exit mode confirms the task append on disk immediately (R5 sync barrier)', async () => {
    const { ctx, lead, root } = await stack({ durabilityMode: 'exit' })
    try {
      await ctx.agentTeams.createTask(lead, { subject: 'exit task', description: 'sync barrier applies to every write' })
      expect(durableTeamTaskEvents(root)).toBeGreaterThanOrEqual(1)
    } finally {
      contexts.delete(ctx)
      await ctx.fiber.dispose()
      await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
      roots.pop()
    }
  })
})
