import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { BridgeStore } from '../src/store.js'
import { BridgeEngine } from '../src/engine.js'
import { buildDispatcherExecutor } from '../src/axio-dispatcher.js'
import { resolvePolicyConfig } from '../src/policy.js'
import { startRustSidecar } from '../src/rust-runtime.js'
import { requestSidecar } from '../src/sidecar-client.js'
import { createTaskWorktree, cleanupTaskWorktree } from '../src/saas/worktree-isolation.js'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

async function settle(engine) {
  for (let i = 0; i < 300; i += 1) {
    if (engine.operations.size === 0) return
    await Promise.allSettled([...engine.operations])
  }
}

const FIXED_CALC = `export function sumRange(a, b) {
  let total = 0
  for (let i = a; i <= b; i += 1) {
    total += i
  }
  return total
}
`

const BUGGY_CALC = `export function sumRange(a, b) {
  let total = 0
  for (let i = a; i < b; i += 1) {
    total += i
  }
  return total
}
`

const CALC_TEST = `import test from 'node:test'
import assert from 'node:assert/strict'
import { sumRange } from '../src/calc.js'

test('sumRange includes upper bound b', () => {
  assert.equal(sumRange(1, 5), 15)
  assert.equal(sumRange(3, 3), 3)
})
`

async function runLiveOnce(model) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-live-nim-'))
  const repoDir = path.join(root, 'project')
  const worktreesRoot = path.join(root, 'worktrees')
  const bridgeHome = path.join(root, 'bridge-home')
  fs.mkdirSync(path.join(repoDir, 'src'), { recursive: true })
  fs.mkdirSync(path.join(repoDir, 'test'), { recursive: true })
  fs.mkdirSync(bridgeHome, { recursive: true })

  let runtime = null
  let store = null
  let engine = null
  let wt = null

  try {
    // 1. Initialize real git project with failing unit test
    execFileSync('git', ['init'], { cwd: repoDir, stdio: 'ignore' })
    execFileSync('git', ['config', 'user.email', 'live@axioren.local'], { cwd: repoDir, stdio: 'ignore' })
    execFileSync('git', ['config', 'user.name', 'Axioren Live'], { cwd: repoDir, stdio: 'ignore' })
    fs.writeFileSync(path.join(repoDir, 'src', 'calc.js'), BUGGY_CALC, 'utf8')
    fs.writeFileSync(path.join(repoDir, 'test', 'calc.test.js'), CALC_TEST, 'utf8')
    execFileSync('git', ['add', '.'], { cwd: repoDir, stdio: 'ignore' })
    execFileSync('git', ['commit', '-m', 'init buggy calc'], { cwd: repoDir, stdio: 'ignore' })

    // 2. Create isolated worktree for the task
    wt = createTaskWorktree({ repoDir, worktreesRoot, taskId: 'live-fix-calc' })
    const beforeTest = spawnSync(process.execPath, ['--test', 'test/calc.test.js'], {
      cwd: wt.worktreePath,
      encoding: 'utf8',
    })

    // 3. Boot Rust Sidecar + BridgeStore + BridgeEngine + Live NIM Dispatcher
    runtime = startRustSidecar({ home: bridgeHome, repoRoot, env: {}, log: () => {} })
    store = new BridgeStore(bridgeHome, { sidecar: { port: runtime.port, token: runtime.token } })
    store.load()
    store.acquireWriter()

    const dirs = { workRoot: wt.worktreePath, dshWork: wt.worktreePath }
    const policy = resolvePolicyConfig({ dirs, scratchRoot: root })
    const env = { ...process.env, AXIO_DISPATCHER_MODEL: model }
    const dispatcherExecutor = buildDispatcherExecutor({ policy, workDir: wt.worktreePath, env, log: () => {} })
    if (!dispatcherExecutor) throw new Error('AXIO_CORE_API_KEY/NENE_KEY_NVIDIA is missing in environment')

    engine = new BridgeEngine({
      store,
      dshExecutor: { cliEntry: 'controlled', spawn() { throw new Error('unused') }, isAlive: () => false, dispose() {} },
      dispatcherExecutor,
      dirs,
      isolation: { ok: true, scratchRoot: root, dshHome: bridgeHome, agentsHome: bridgeHome },
      scratchRoot: root,
    })

    const t0 = Date.now()
    engine.acceptGoal({
      goalId: 'live-nim-fix-calc',
      text: 'Read src/calc.js and test/calc.test.js, then fix the off-by-one loop bug in src/calc.js',
      parts: [{
        name: 'fix-calc',
        kind: 'model-fix',
        complexity: 'focused',
        tokenBudget: 8000,
        spec: {
          dispatcher: true,
          description: [
            'First call fs_read on src/calc.js and test/calc.test.js.',
            'Then call fs_write on src/calc.js with the exact fixed implementation so i <= b is used instead of i < b.',
            'Do not modify any other file.',
          ].join(' '),
          writes: [{ path: 'src/calc.js', content: FIXED_CALC }],
          verifyChecks: [{ type: 'contains', path: 'src/calc.js', text: 'i <= b' }],
        },
      }],
    })

    await settle(engine)
    const elapsedMs = Date.now() - t0

    const afterTest = spawnSync(process.execPath, ['--test', 'test/calc.test.js'], {
      cwd: wt.worktreePath,
      encoding: 'utf8',
    })

    const task = store.getTask('axio-live-nim-fix-calc-fix-calc')
    const goal = store.getGoal('live-nim-fix-calc')
    const health = requestSidecar({ port: runtime.port, token: runtime.token, request: { op: 'health' } })

    return {
      model,
      elapsedMs,
      beforeTestExitCode: beforeTest.status,
      afterTestExitCode: afterTest.status,
      goalVerdict: goal?.verdict ?? null,
      taskStatus: task?.status ?? null,
      taskStatusReason: task?.statusReason ?? null,
      reviewVerdict: task?.review?.verdict ?? null,
      reviewBlockers: task?.review?.blockers ?? [],
      dispatcher: task?.dispatcher ?? null,
      budget: task?.budget ?? null,
      sidecarHead: health.head,
      sidecarAppends: health.total_appends,
      fixedContent: fs.readFileSync(path.join(wt.worktreePath, 'src', 'calc.js'), 'utf8'),
    }
  } finally {
    await engine?.stop().catch(() => {})
    store?.close()
    await runtime?.close().catch(() => {})
    if (wt) {
      try { cleanupTaskWorktree(wt) } catch { /* best-effort cleanup */ }
    }
    fs.rmSync(root, { recursive: true, force: true })
  }
}

const candidateModels = (process.env.AXIO_LIVE_MODELS ?? 'z-ai/glm-5.3-flash,meta/llama-3.3-70b-instruct').split(',').map((s) => s.trim()).filter(Boolean)
for (const model of candidateModels) {
  const result = await runLiveOnce(model)
  console.log(JSON.stringify(result, null, 2))
  if (result.afterTestExitCode === 0 && result.goalVerdict === 'verified') {
    process.exit(0)
  }
}
process.exit(1)
