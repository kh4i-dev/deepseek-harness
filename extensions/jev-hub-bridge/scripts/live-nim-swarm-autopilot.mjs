#!/usr/bin/env node
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { BridgeStore } from '../src/store.js'
import { BridgeEngine } from '../src/engine.js'
import { buildDispatcherExecutor } from '../src/axio-dispatcher.js'
import { resolveModelKey } from '../src/model-key.js'
import { resolvePolicyConfig } from '../src/policy.js'
import { startRustSidecar } from '../src/rust-runtime.js'
import { requestSidecar } from '../src/sidecar-client.js'
import { NimClient } from '../src/nim-client.js'
import { planGoalWithModel } from '../src/goal-planner.js'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

async function settle(engine, dispatcherExecutor, timeoutMs = 120_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (engine.operations.size === 0) {
      const unfinished = engine.store.state.tasks.filter((t) => !['done', 'failed', 'blocked', 'cancelled'].includes(t.status))
      if (unfinished.length === 0) return
    }
    if (engine.operations.size > 0) {
      await Promise.race([
        Promise.allSettled([...engine.operations]),
        new Promise((r) => setTimeout(r, 1000)),
      ])
    } else {
      await new Promise((r) => setTimeout(r, 250))
    }
  }
  for (const t of engine.store.state.tasks) {
    if (t.status === 'running') dispatcherExecutor.requestCancel(t.taskId)
  }
}

async function main() {
  if (!resolveModelKey(process.env)) {
    console.error('Missing AXIO_CORE_API_KEY/NENE_KEY_NVIDIA in environment')
    process.exit(1)
  }
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-swarm-autopilot-'))
  const repoDir = path.join(root, 'web-app')
  const worktreesRoot = path.join(root, 'worktrees')
  const bridgeHome = path.join(root, 'bridge-home')
  fs.mkdirSync(repoDir, { recursive: true })
  fs.mkdirSync(bridgeHome, { recursive: true })

  let runtime = null
  let store = null
  let engine = null
  try {
    execFileSync('git', ['init', '-b', 'main'], { cwd: repoDir, stdio: 'ignore' })
    execFileSync('git', ['config', 'user.email', 'autopilot@axioren.local'], { cwd: repoDir, stdio: 'ignore' })
    execFileSync('git', ['config', 'user.name', 'Axioren Autopilot'], { cwd: repoDir, stdio: 'ignore' })
    fs.writeFileSync(path.join(repoDir, 'package.json'), JSON.stringify({ name: 'axioren-autopilot-web', type: 'module', private: true }, null, 2) + '\n', 'utf8')
    fs.writeFileSync(path.join(repoDir, 'README.md'), '# AXIOREN Swarm Autopilot Web\n', 'utf8')
    execFileSync('git', ['add', '.'], { cwd: repoDir, stdio: 'ignore' })
    execFileSync('git', ['commit', '-m', 'init repo'], { cwd: repoDir, stdio: 'ignore' })

    runtime = startRustSidecar({ home: bridgeHome, repoRoot, env: {}, log: () => {} })
    store = new BridgeStore(bridgeHome, { sidecar: { port: runtime.port, token: runtime.token } })
    store.load()
    store.acquireWriter()

    const dirs = { workRoot: root, dshWork: repoDir }
    const policy = resolvePolicyConfig({ dirs, scratchRoot: root })
    const dispatcherExecutor = buildDispatcherExecutor({
      policy,
      workDir: repoDir,
      env: { ...process.env, AXIO_DISPATCHER_MAX_TOKENS: process.env.AXIO_DISPATCHER_MAX_TOKENS ?? '6144' },
      log: () => {},
    })

    engine = new BridgeEngine({
      store,
      dshExecutor: { cliEntry: 'controlled', spawn() { throw new Error('unused') }, isAlive: () => false, dispose() {} },
      dispatcherExecutor,
      dirs,
      worktreesRoot,
      workspaceMode: 'worktree',
      retainWorktree: true,
      maxWorkers: 3,
      isolation: { ok: true, scratchRoot: root, dshHome: bridgeHome, agentsHome: bridgeHome },
      scratchRoot: root,
    })

    const plannerNim = new NimClient({
      apiKey: resolveModelKey(process.env),
      model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
    })
    const availableModels = [
      'nvidia/nemotron-3.5-lightning-30b-a3b',
      'z-ai/glm-5.3-flash',
      'minimaxai/minimax-m3.1-flash',
    ]

    const goalPrompt = [
      'Create a minimal client-side counter & todo Web App with 4 files:',
      'index.html, styles.css, app.js (exporting createCounter), and test/app.test.mjs (node:test verifying createCounter).',
      'Make sure the UI task shares its DOM container ID via swarm_post and the JS task reads it via swarm_read before writing app.js.',
    ].join(' ')

    const t0 = Date.now()
    const plan = await planGoalWithModel({
      text: goalPrompt,
      workDir: repoDir,
      nim: plannerNim,
      availableModels,
      maxParts: 4,
    })
    const planElapsedMs = Date.now() - t0
    if (!plan.ok) {
      console.log(JSON.stringify({ ok: false, stage: 'plan', planElapsedMs, error: plan.error, code: plan.code }, null, 2))
      process.exit(1)
    }

    const accepted = engine.acceptGoal({
      goalId: 'live-swarm-autopilot',
      text: goalPrompt,
      parts: plan.parts,
    })

    await settle(engine, dispatcherExecutor, 180_000)
    const totalElapsedMs = Date.now() - t0

    const merges = []
    for (const t of store.state.tasks) {
      const current = store.getTask(t.taskId)
      if (current.status === 'done' && current.verdict === 'verified' && current.workspace?.branch) {
        merges.push({ taskId: current.taskId, name: current.name, ...engine.mergeTask(current.taskId, { targetBranch: 'main' }) })
      }
    }

    const swarmMessages = engine.swarm.read({ goalId: 'live-swarm-autopilot' }).messages
    const mergedFiles = fs.readdirSync(repoDir, { recursive: true })
      .map((p) => String(p).replace(/\\/g, '/'))
      .filter((p) => p !== '.git' && !p.startsWith('.git/') && !fs.statSync(path.join(repoDir, p)).isDirectory())

    const testFiles = mergedFiles.filter((f) => f.endsWith('.test.mjs') || f.endsWith('.test.js'))
    const testRun = testFiles.length > 0
      ? spawnSync(process.execPath, ['--test', ...testFiles], { cwd: repoDir, encoding: 'utf8' })
      : null

    const health = requestSidecar({ port: runtime.port, token: runtime.token, request: { op: 'health' } })
    const tasks = accepted.tasks.map((t) => {
      const latest = store.getTask(t.taskId)
      return {
        name: latest.name,
        dependsOn: latest.dependencies,
        requestedModel: latest.spec?.dispatcher?.model ?? null,
        actualModel: latest.dispatcher?.model ?? null,
        status: latest.status,
        verdict: latest.verdict,
        usedTokens: latest.dispatcher?.usedTokens ?? null,
        turns: latest.dispatcher?.turns ?? null,
        toolCalls: latest.dispatcher?.toolCalls ?? null,
        stoppedBy: latest.dispatcher?.stoppedBy ?? null,
        verifyPassed: latest.verification?.passed ?? null,
        verifyFailed: (latest.verification?.results ?? []).filter((r) => !r.ok),
        reviewVerdict: latest.review?.verdict ?? null,
        reviewBlockers: latest.review?.blockers ?? [],
        error: latest.dispatcher?.error ?? null,
      }
    })

    console.log(JSON.stringify({
      ok: true,
      planElapsedMs,
      totalElapsedMs,
      plannerModel: plan.plannerModel,
      plannerUsedTokens: plan.usedTokens,
      goalVerdict: store.getGoal('live-swarm-autopilot')?.verdict ?? null,
      sidecar: { head: health.head, appends: health.total_appends },
      tasks,
      swarmMessages,
      merges,
      mergedFiles,
      testRun: testRun ? { exitCode: testRun.status, stdout: testRun.stdout?.slice(0, 800), stderr: testRun.stderr?.slice(0, 400) } : null,
    }, null, 2))
  } finally {
    await Promise.race([engine?.stop().catch(() => {}), new Promise((r) => setTimeout(r, 3000))])
    store?.close()
    await Promise.race([runtime?.close().catch(() => {}), new Promise((r) => setTimeout(r, 2000))])
    try { fs.rmSync(root, { recursive: true, force: true }) } catch { /* best-effort cleanup */ }
  }
}

await main()
process.exit(0)
