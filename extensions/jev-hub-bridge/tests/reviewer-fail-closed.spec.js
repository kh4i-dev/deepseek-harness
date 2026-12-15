/**
 * P1 fail-closed contract của deterministic reviewer: một side effect mà đĩa
 * không khớp planned sha256 (reconcileState === 'ambiguous') phải REJECT, kể cả
 * khi verify pass và diff đúng phạm vi. Regression cho finding T1/T2
 * (4/4 task reconciled ambiguous nhưng vẫn approved).
 */

import { afterAll, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { BridgeEngine } from '../src/engine.js'
import { planGoalWithModel } from '../src/goal-planner.js'
import { parseReviewerVerdict, reviewTaskBDiff } from '../src/reviewer.js'
import { BridgeStore, foldEvents, sha256 } from '../src/store.js'

const SPEC = {
  writes: [{ path: 'escape-report.md', content: 'report' }],
}

const VERIFY_OK = {
  source: 'bridge-node',
  passed: true,
  results: [{ ok: true, path: 'escape-report.md', type: 'file-exists', detail: null }],
}

const ARTIFACT_OK = {
  workspace: { complete: true, outOfScope: [] },
  files: [{ path: 'escape-report.md', diff: { source: 'git diff --no-index', text: '--- a/x +++ b/x\n@@\n', truncated: false } }],
}

describe('reviewer fail-closed on planned-sha mismatch (P1)', () => {
  it('rejects when a side effect reconcile state is ambiguous even with ok verify + in-scope diff', () => {
    const raw = reviewTaskBDiff({
      task: {
        sideEffects: [{
          writeId: 'w1',
          path: 'escape-report.md',
          expectedSha256: '28bf40117000f49090fc5d9387b0bb521fa9a1c1d3826f533bb08d000c5f846a',
          acknowledgedAt: null,
          reconciledFrom: null,
          reconcileState: 'ambiguous',
        }],
      },
      spec: SPEC,
      verify: VERIFY_OK,
      artifact: ARTIFACT_OK,
    })
    const verdict = parseReviewerVerdict(raw)
    expect(verdict.verdict).toBe('rejected')
    expect(raw.blockers.some(b => b.code === 'planned-sha-mismatch' && b.detail.includes('escape-report.md'))).toBe(true)
  })

  it('still approves when every side effect reconciles cleanly', () => {
    const raw = reviewTaskBDiff({
      task: {
        sideEffects: [{
          writeId: 'w1',
          path: 'escape-report.md',
          expectedSha256: '97e9447b978f8c31c1f99ff9f393ccbe9d2a04b16f1b40a24a06f2ea65e8bd21',
          acknowledgedAt: new Date().toISOString(),
          reconciledFrom: 'worker-exit-0',
          reconcileState: null,
        }],
      },
      spec: SPEC,
      verify: VERIFY_OK,
      artifact: ARTIFACT_OK,
    })
    const verdict = parseReviewerVerdict(raw)
    expect(verdict.verdict).toBe('approved')
    expect(verdict.blockers).toEqual([])
  })

  it('approves a task without side effects as before', () => {
    const raw = reviewTaskBDiff({ task: {}, spec: SPEC, verify: VERIFY_OK, artifact: ARTIFACT_OK })
    const verdict = parseReviewerVerdict(raw)
    expect(verdict.verdict).toBe('approved')
  })
})

const cleanupFns = []
afterAll(async () => {
  for (const fn of cleanupFns.splice(0)) {
    try { await fn() } catch { /* Windows temp lock cleanup */ }
  }
})

function createTestEngine(prefix, onExecute) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  const repo = path.join(home, 'repo')
  fs.mkdirSync(repo, { recursive: true })
  execFileSync('git', ['init'], { cwd: repo, stdio: ['ignore', 'pipe', 'pipe'] })
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example', 'commit', '--allow-empty', '-m', 'seed'], { cwd: repo, stdio: ['ignore', 'pipe', 'pipe'] })
  const store = new BridgeStore(path.join(home, 'bridge'))
  store.load()
  store.acquireWriter()
  const engine = new BridgeEngine({
    store,
    dshExecutor: { isAlive: () => false, dispose() {}, cliEntry: 'dsh.mjs' },
    dispatcherExecutor: {
      available: true,
      async execute(task, { cwd }) {
        await onExecute({ task, workDir: cwd })
        return { ok: true, stoppedBy: 'final', usedTokens: 10, turns: 1, toolCalls: 1, receipts: [] }
      },
    },
    dirs: { workRoot: path.join(home, 'work'), dshWork: repo },
    workspaceMode: 'worktree',
    env: { AXIO_TASK_LEASE_TTL_MS: '120000' },
    log: () => {},
    maxWorkers: 1,
  })
  cleanupFns.push(async () => {
    await engine.stop()
    store.releaseWriter()
    fs.rmSync(home, { recursive: true, force: true, maxRetries: 3 })
  })
  return { home, repo, store, engine }
}

describe('autoPlan unpinned vs pinned writes (ackWritesFromDisk + reviewer)', () => {
  it('passes unpinned autoPlan writes when worker writes full content differing from planner anchor', { timeout: 30_000 }, async () => {
    const planned = await planGoalWithModel({
      text: 'Create an index.html page',
      callModel: async () => ({
        message: {
          content: JSON.stringify({
            parts: [{
              name: 'web-app',
              kind: 'model-task',
              complexity: 'focused',
              spec: {
                description: 'Build index.html',
                writes: [{ path: 'index.html', content: '<!DOCTYPE html>' }],
                verifyChecks: [{ type: 'file-exists', path: 'index.html' }],
              },
            }],
          }),
        },
        usage: { total_tokens: 42 },
      }),
    })
    expect(planned.ok).toBe(true)
    expect(planned.parts[0].spec.writes[0].unpinned).toBe(true)

    const { store, engine } = createTestEngine('axio-autoplan-unpinned-', async ({ workDir }) => {
      fs.writeFileSync(path.join(workDir, 'index.html'), '<!DOCTYPE html>\n<html><body><h1>Full Generated App</h1></body></html>\n', 'utf8')
    })

    const { goal, tasks } = engine.acceptGoal({
      goalId: 'goal-autoplan-unpinned',
      text: 'Create an index.html page',
      parts: planned.parts,
    })
    while (engine.operations.size) await Promise.allSettled([...engine.operations])

    const doneTask = store.getTask(tasks[0].taskId)
    expect(doneTask.status).toBe('done')
    expect(doneTask.sideEffects[0].expectedSha256).toBeNull()
    expect(doneTask.sideEffects[0].reconcileState ?? null).not.toBe('ambiguous')
    expect(doneTask.sideEffects[0].acknowledgedAt).toBeTruthy()
    expect(doneTask.review?.verdict).toBe('approved')
    expect(store.getGoal(goal.goalId)?.verdict).toBe('verified')

    // Event replay must preserve expectedSha256: null instead of re-pinning sha256(write.content).
    const replayed = foldEvents(store.eventsSince(0))
    const replayedTask = replayed.tasks.find((t) => t.taskId === tasks[0].taskId)
    expect(replayedTask.sideEffects[0].expectedSha256).toBeNull()
  })

  it('still fails-closed with planned-sha-mismatch when pinned write content differs on disk', { timeout: 30_000 }, async () => {
    const expectedContent = 'pinned exact content'
    const { store, engine } = createTestEngine('axio-pinned-mismatch-', async ({ workDir }) => {
      fs.writeFileSync(path.join(workDir, 'pinned.txt'), 'tampered different content', 'utf8')
    })

    const { tasks } = engine.acceptGoal({
      goalId: 'goal-pinned-mismatch',
      text: 'Write pinned.txt',
      parts: [{
        name: 'pinned-part',
        kind: 'model-task',
        complexity: 'focused',
        spec: {
          description: 'Write exact pinned.txt',
          dispatcher: { maxTurns: 4 },
          writes: [{ path: 'pinned.txt', content: expectedContent }],
          verifyChecks: [{ type: 'file-exists', path: 'pinned.txt' }],
        },
      }],
    })
    while (engine.operations.size) await Promise.allSettled([...engine.operations])

    const task = store.getTask(tasks[0].taskId)
    expect(task.sideEffects[0].expectedSha256).toBe(sha256(expectedContent))
    expect(task.sideEffects[0].reconcileState).toBe('ambiguous')
    expect(task.review?.verdict).toBe('rejected')
    expect(task.review?.blockers?.some((b) => b.code === 'planned-sha-mismatch')).toBe(true)
  })
})
