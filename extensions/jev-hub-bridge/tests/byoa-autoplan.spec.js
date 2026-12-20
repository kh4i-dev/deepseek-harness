import { afterAll, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { BridgeEngine } from '../src/engine.js'
import { planGoalWithModel } from '../src/goal-planner.js'
import { NimClient } from '../src/nim-client.js'
import { resolvePlannerNim } from '../src/routes.js'
import { BridgeStore } from '../src/store.js'
import { ExecutorRegistry } from '../src/executors/registry.js'

const cleanupFns = []
afterAll(async () => {
  for (const fn of cleanupFns.splice(0)) {
    try { await fn() } catch { /* Windows temp lock cleanup */ }
  }
})

function createByoaTestEngine() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-byoa-autoplan-'))
  const repo = path.join(home, 'repo')
  fs.mkdirSync(repo, { recursive: true })
  execFileSync('git', ['init'], { cwd: repo, stdio: ['ignore', 'pipe', 'pipe'] })
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example', 'commit', '--allow-empty', '-m', 'seed'], { cwd: repo, stdio: ['ignore', 'pipe', 'pipe'] })

  const store = new BridgeStore(path.join(home, 'bridge'))
  store.load()
  store.acquireWriter()

  const registry = new ExecutorRegistry()
  registry.register({
    id: 'opencode',
    label: 'OpenCode CLI',
    binary: 'opencode',
    budgetCapability: { hardCap: false, usageSignal: false, reason: 'test stub' },
    async detect() {
      return { available: true, version: '1.0.0', binaryPath: '/usr/bin/opencode' }
    },
    start({ cwd }) {
      const done = Promise.resolve().then(() => {
        fs.writeFileSync(path.join(cwd, 'index.html'), '<!DOCTYPE html><html><body>ok</body></html>\n', 'utf8')
        return { ok: true, exitCode: 0, output: 'done' }
      })
      return { pid: 12345, done, kill() {} }
    },
  })

  const engine = new BridgeEngine({
    store,
    executorRegistry: registry,
    dshExecutor: { isAlive: () => false, dispose() {}, cliEntry: 'dsh.mjs' },
    dispatcherExecutor: {
      available: true,
      async execute() {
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

describe('BYOA CLI routing and Swarm auto-planning', () => {
  it('routes byoa:opencode in availableModels to preferredAgent=opencode and executor=opencode without leaking into dispatcher.model', { timeout: 30_000 }, async () => {
    const planned = await planGoalWithModel({
      text: 'Create index.html with OpenCode',
      availableModels: ['byoa:opencode'],
      callModel: async () => ({
        message: {
          content: JSON.stringify({
            parts: [{
              name: 'web-app',
              kind: 'model-task',
              complexity: 'focused',
              spec: {
                description: 'Build index.html',
                dispatcher: { model: 'byoa:opencode', fallbackModels: ['byoa:opencode'] },
                writes: [{ path: 'index.html', content: '<!DOCTYPE html>' }],
                verifyChecks: [{ type: 'file-exists', path: 'index.html' }],
              },
            }],
          }),
        },
        usage: { total_tokens: 50 },
      }),
    })

    expect(planned.ok).toBe(true)
    expect(planned.parts).toHaveLength(1)
    const part = planned.parts[0]
    expect(part.preferredAgent).toBe('opencode')
    expect(part.spec.preferredAgent).toBe('opencode')
    expect(part.spec.dispatcher.model).toBeUndefined()
    expect(part.spec.dispatcher.fallbackModels).toBeUndefined()

    const { engine } = createByoaTestEngine()
    const { tasks } = engine.acceptGoal({
      goalId: 'goal-byoa-opencode',
      text: 'Create index.html with OpenCode',
      parts: planned.parts,
    })

    expect(tasks).toHaveLength(1)
    expect(tasks[0].executor).toBe('opencode')
    while (engine.operations.size) await Promise.allSettled([...engine.operations])
  })

  it('resolvePlannerNim never passes byoa:opencode to NimClient and uses the qwen4 fast planner on nvidia.com for byoa, empty or slow reasoning models', () => {
    const baseNim = new NimClient({
      apiKey: 'test-key',
      baseUrl: 'https://integrate.api.nvidia.com/v1',
      model: 'meta/llama-3.3-70b-instruct',
    })
    const engine = { dispatcher: { nim: baseNim } }

    const fromByoa = resolvePlannerNim(engine, 'byoa:opencode')
    expect(fromByoa).not.toBeNull()
    expect(fromByoa.model).toBe('qwen/qwen4-35b-a3b')
    expect(fromByoa.model.startsWith('byoa:')).toBe(false)

    const fromSlow = resolvePlannerNim(engine, 'minimaxai/minimax-m3.1-flash')
    expect(fromSlow).not.toBeNull()
    expect(fromSlow.model).toBe('qwen/qwen4-35b-a3b')

    const fromEmpty = resolvePlannerNim(engine, '')
    expect(fromEmpty).not.toBeNull()
    expect(fromEmpty.model).toBe('qwen/qwen4-35b-a3b')

    const fromCustom = resolvePlannerNim(engine, 'qwen/qwen2.5-coder-32b-instruct')
    expect(fromCustom).not.toBeNull()
    expect(fromCustom.model).toBe('qwen/qwen2.5-coder-32b-instruct')

    const nonNvidiaNim = new NimClient({
      apiKey: 'test-key',
      baseUrl: 'https://api.example.com/v1',
      model: 'custom/fast-model',
    })
    const nonNvidiaEngine = { dispatcher: { nim: nonNvidiaNim } }
    expect(resolvePlannerNim(nonNvidiaEngine, 'byoa:opencode')).toBe(nonNvidiaNim)
    const requested = resolvePlannerNim(nonNvidiaEngine, 'z-ai/glm-5.3-flash')
    expect(requested).not.toBeNull()
    expect(requested.model).toBe('z-ai/glm-5.3-flash')
    expect(requested.baseUrl).toBe(nonNvidiaNim.baseUrl)
  })
})
