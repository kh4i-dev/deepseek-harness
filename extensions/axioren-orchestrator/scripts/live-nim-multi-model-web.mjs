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

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

async function settle(engine, dispatcherExecutor, timeoutMs = 90_000) {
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
    if (t.status === 'running') {
      dispatcherExecutor.requestCancel(t.taskId)
    }
  }
}

function buildParts() {
  return [
    {
      name: 'html-shell',
      kind: 'model-web-part',
      complexity: 'focused',
      tokenBudget: 12000,
      spec: {
        dispatcher: { model: 'minimaxai/minimax-m3.1-flash', maxTurns: 6, maxTokens: 3072 },
        description: [
          'Create a complete, semantic, accessible single-page Web App HTML file at index.html using fs_write.',
          'Requirements: start with <!DOCTYPE html>, include <title>AXIOREN Board</title>, link styles.css, load app.js as type="module", and include a #app root container with header, task composer form, filter controls, and task list container.',
          'Modify ONLY index.html.',
        ].join(' '),
        writes: [{ path: 'index.html', content: '<!DOCTYPE html>' }],
        verifyChecks: [
          { type: 'file-exists', path: 'index.html' },
          { type: 'contains', path: 'index.html', text: '<title>AXIOREN Board</title>' },
          { type: 'contains', path: 'index.html', text: 'styles.css' },
          { type: 'contains', path: 'index.html', text: 'app.js' },
          { type: 'contains', path: 'index.html', text: 'id="app"' },
        ],
      },
    },
    {
      name: 'styles',
      kind: 'model-web-part',
      complexity: 'focused',
      tokenBudget: 12000,
      spec: {
        dispatcher: { model: 'z-ai/glm-5.3-flash', maxTurns: 6, maxTokens: 3072 },
        description: [
          'Create a clean, responsive stylesheet at styles.css using fs_write.',
          'Requirements: start with a :root { CSS custom properties block defining surface, text, border, and accent tokens }, style .axio-board and .axio-card cleanly for both desktop and mobile widths without garish gradients.',
          'Modify ONLY styles.css.',
        ].join(' '),
        writes: [{ path: 'styles.css', content: ':root {' }],
        verifyChecks: [
          { type: 'file-exists', path: 'styles.css' },
          { type: 'contains', path: 'styles.css', text: ':root' },
          { type: 'contains', path: 'styles.css', text: '.axio-board' },
        ],
      },
    },
    {
      name: 'app-logic',
      kind: 'model-web-part',
      complexity: 'focused',
      tokenBudget: 12000,
      spec: {
        dispatcher: { model: 'mistralai/mistral-large-4-1t-a52b', maxTurns: 6, maxTokens: 3072 },
        description: [
          'Create a pure ES module client controller at app.js using fs_write.',
          'Requirements: export function createTaskStore(initial = []) returning { addTask(title), toggleTask(id), filterTasks(status), listTasks() }, and safely wire DOM mount only when typeof document !== "undefined".',
          'Modify ONLY app.js.',
        ].join(' '),
        writes: [{ path: 'app.js', content: 'export function createTaskStore' }],
        verifyChecks: [
          { type: 'file-exists', path: 'app.js' },
          { type: 'contains', path: 'app.js', text: 'export function createTaskStore' },
        ],
      },
    },
    {
      name: 'smoke-test',
      kind: 'model-web-part',
      complexity: 'focused',
      tokenBudget: 12000,
      spec: {
        dispatcher: { model: 'nvidia/nemotron-3.5-lightning-30b-a3b', maxTurns: 6, maxTokens: 3072 },
        description: [
          'Create a Node built-in test file at test/smoke.test.mjs using fs_write.',
          'Requirements: start with import test from \'node:test\', import assert from \'node:assert/strict\', import fs from \'node:fs\', verify index.html and styles.css exist on disk relative to process.cwd(), and if app.js exists import createTaskStore and assert addTask/toggleTask work.',
          'Modify ONLY test/smoke.test.mjs.',
        ].join(' '),
        writes: [{ path: 'test/smoke.test.mjs', content: "import test from 'node:test'" }],
        verifyChecks: [
          { type: 'file-exists', path: 'test/smoke.test.mjs' },
          { type: 'contains', path: 'test/smoke.test.mjs', text: "import test from 'node:test'" },
        ],
      },
    },
  ]
}

async function main() {
  if (!resolveModelKey(process.env)) {
    console.error('Missing AXIO_CORE_API_KEY/NENE_KEY_NVIDIA in environment')
    process.exit(1)
  }
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-live-web-'))
  const repoDir = path.join(root, 'web-project')
  const worktreesRoot = path.join(root, 'worktrees')
  const bridgeHome = path.join(root, 'bridge-home')
  fs.mkdirSync(repoDir, { recursive: true })
  fs.mkdirSync(bridgeHome, { recursive: true })

  let runtime = null
  let store = null
  let engine = null
  try {
    execFileSync('git', ['init', '-b', 'main'], { cwd: repoDir, stdio: 'ignore' })
    execFileSync('git', ['config', 'user.email', 'live@axioren.local'], { cwd: repoDir, stdio: 'ignore' })
    execFileSync('git', ['config', 'user.name', 'Axioren Live'], { cwd: repoDir, stdio: 'ignore' })
    fs.writeFileSync(path.join(repoDir, 'package.json'), JSON.stringify({ name: 'axioren-board-demo', type: 'module', private: true }, null, 2) + '\n', 'utf8')
    fs.writeFileSync(path.join(repoDir, 'README.md'), '# AXIOREN Board Demo\n', 'utf8')
    execFileSync('git', ['add', '.'], { cwd: repoDir, stdio: 'ignore' })
    execFileSync('git', ['commit', '-m', 'init web project'], { cwd: repoDir, stdio: 'ignore' })

    runtime = startRustSidecar({ home: bridgeHome, repoRoot, env: {}, log: () => {} })
    store = new BridgeStore(bridgeHome, { sidecar: { port: runtime.port, token: runtime.token } })
    store.load()
    store.acquireWriter()

    const dirs = { workRoot: root, dshWork: repoDir }
    const policy = resolvePolicyConfig({ dirs, scratchRoot: root })
    const dispatcherExecutor = buildDispatcherExecutor({ policy, workDir: repoDir, env: process.env, log: () => {} })

    engine = new BridgeEngine({
      store,
      dshExecutor: { cliEntry: 'controlled', spawn() { throw new Error('unused') }, isAlive: () => false, dispose() {} },
      dispatcherExecutor,
      dirs,
      worktreesRoot,
      workspaceMode: 'worktree',
      retainWorktree: true,
      autoCheckpoint: true,
      maxWorkers: 4,
      isolation: { ok: true, scratchRoot: root, dshHome: bridgeHome, agentsHome: bridgeHome },
      scratchRoot: root,
    })

    const t0 = Date.now()
    const accepted = engine.acceptGoal({
      goalId: 'live-multi-model-web',
      text: 'Build a minimal responsive AXIOREN Board web app in parallel using MiniMax, GLM, Mistral, and Nemotron on isolated git worktrees',
      parts: buildParts(),
    })

    await settle(engine, dispatcherExecutor, 90_000)
    const elapsedMs = Date.now() - t0

    const merges = []
    for (const t of store.state.tasks) {
      const current = store.getTask(t.taskId)
      if (current.status === 'done' && current.verdict === 'verified' && current.workspace?.branch) {
        if (!Array.isArray(current.checkpoints) || current.checkpoints.length === 0) {
          engine.checkpointTask(current.taskId, { message: `checkpoint ${current.name} before merge` })
        }
        merges.push({ taskId: current.taskId, name: current.name, ...engine.mergeTask(current.taskId, { targetBranch: 'main' }) })
      }
    }

    const smokeTestExists = fs.existsSync(path.join(repoDir, 'test', 'smoke.test.mjs'))
    const smokeRun = smokeTestExists
      ? spawnSync(process.execPath, ['--test', 'test/smoke.test.mjs'], { cwd: repoDir, encoding: 'utf8' })
      : null

    const health = requestSidecar({ port: runtime.port, token: runtime.token, request: { op: 'health' } })
    const taskSummaries = accepted.tasks.map((t) => {
      const latest = store.getTask(t.taskId)
      return {
        name: latest.name,
        requestedModel: latest.spec?.dispatcher?.model ?? null,
        actualModel: latest.dispatcher?.model ?? null,
        status: latest.status,
        verdict: latest.verdict,
        statusReason: latest.statusReason ?? null,
        usedTokens: latest.dispatcher?.usedTokens ?? null,
        turns: latest.dispatcher?.turns ?? null,
        toolCalls: latest.dispatcher?.toolCalls ?? null,
        stoppedBy: latest.dispatcher?.stoppedBy ?? null,
        error: latest.dispatcher?.error ?? null,
        reviewVerdict: latest.review?.verdict ?? null,
        reviewBlockers: latest.review?.blockers ?? [],
        branch: latest.workspace?.branch ?? null,
        checkpoints: (latest.checkpoints ?? []).length,
      }
    })

    const mergedFiles = fs.readdirSync(repoDir, { recursive: true })
      .filter((p) => p !== '.git' && !String(p).startsWith(`.git${path.sep}`))
    console.log(JSON.stringify({
      elapsedMs,
      goalVerdict: store.getGoal('live-multi-model-web')?.verdict ?? null,
      sidecar: { head: health.head, appends: health.total_appends },
      tasks: taskSummaries,
      merges,
      mergedFiles,
      smokeTest: smokeRun ? { exitCode: smokeRun.status, stdout: smokeRun.stdout?.slice(0, 600), stderr: smokeRun.stderr?.slice(0, 400) } : null,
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
