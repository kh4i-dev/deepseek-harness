import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { BridgeEngine } from '../../src/engine.js'
import { BridgeStore } from '../../src/store.js'
import { resolveDshIsolation, isolationEvidence } from '../../src/isolation.js'

const root = path.join(os.tmpdir(), `axio-dep-wt-${process.pid}`)
/** Test files call this from `after`. */
export const cleanup = () => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
export const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }).trim()

let counter = 0
/** Engine over a real repository. `workers` maps a task name to what its worker does in the worktree. */
export function fixture(workers, options = {}) {
  const base = path.join(root, String(++counter))
  const repo = path.join(base, 'repo')
  const home = path.join(base, 'home')
  fs.mkdirSync(repo, { recursive: true })
  fs.mkdirSync(home)
  git(repo, 'init', '-b', 'main')
  git(repo, 'config', 'user.name', 'Test')
  git(repo, 'config', 'user.email', 'test@example.com')
  git(repo, 'config', 'core.autocrlf', 'false')
  fs.writeFileSync(path.join(repo, 'base.txt'), 'base\n')
  git(repo, 'add', '.')
  git(repo, 'commit', '-m', 'init')

  const store = new BridgeStore(home)
  store.load()
  const dirs = { workRoot: path.join(base, 'work'), dshWork: repo, hubWork: path.join(base, 'hub') }
  fs.mkdirSync(dirs.workRoot)
  fs.mkdirSync(dirs.hubWork)
  const isolation = isolationEvidence(resolveDshIsolation({
    env: { AXIO_DSH_HOME: path.join(home, 'dsh-home'), AXIO_AGENTS_HOME: path.join(home, 'agents-home') },
    scratchRoot: home,
    ensureDir: true,
  }))
  const build = (target) => new BridgeEngine({
    store: target,
    hubExecutor: {},
    dshExecutor: {
      cliEntry: 'fake-dsh',
      spawn: ({ cwd }) => ({
        pid: 710000 + counter,
        outPath: 'out',
        errPath: 'err',
        exitPromise: Promise.resolve().then(() => {
          workers[target.state.tasks.find((t) => t.workspace?.dir === cwd).name]?.(cwd)
          return { code: 0, killed: false, stdoutTail: JSON.stringify({ type: 'final', text: 'ok', reason: 'stop' }), stderrTail: '' }
        }),
      }),
    },
    dispatcherExecutor: null, dirs, isolation, scratchRoot: base, maxWorkers: 3, workspaceMode: 'worktree', env: {},
    retainWorktree: true, autoCheckpoint: true, ...options,
  })
  return { repo, store, engine: build(store), build }
}

export const write = (name, text) => (cwd) => fs.writeFileSync(path.join(cwd, name), text)
export const part = (name, file, dependsOn = []) => ({
  name, kind: 'single-file-write', complexity: 'focused', preferredAgent: 'dsh-agent-loop', dependsOn,
  spec: { writes: [{ path: file, content: '', unpinned: true }], verifyChecks: [{ type: 'file-exists', path: file }] },
})

export async function settle(store, names) {
  const deadline = Date.now() + 30000
  const find = (name) => store.state.tasks.find((t) => t.name === name)
  while (Date.now() < deadline) {
    if (names.every((name) => ['done', 'blocked', 'failed'].includes(find(name)?.status))) return names.map(find)
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
  throw new Error(`tasks did not settle: ${names.map((n) => `${n}=${find(n)?.status} ${find(n)?.statusReason}`).join('; ')}`)
}

export const read = (task, name) => fs.readFileSync(path.join(task.workspace.dir, name), 'utf8')
