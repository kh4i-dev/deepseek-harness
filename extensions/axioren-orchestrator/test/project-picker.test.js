import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { BridgeStore } from '../src/store.js'
import { BridgeEngine } from '../src/engine.js'
import { DispatcherExecutor } from '../src/axio-dispatcher.js'
import { resolvePolicyConfig } from '../src/policy.js'
import { NimClient } from '../src/nim-client.js'
import { createBridgeHandler } from '../src/routes.js'
import {
  createCommandPlane,
  createBridgeStorePorts,
  createBridgeEnginePorts,
  createAdmissionPort,
  createBridgeRuntimePort,
  createHandoffPorts,
  createRolePolicy,
} from '../src/command-plane/index.js'

test('Project Picker: engine.setProject & HTTP /projects, /fs/browse, /projects/select switch projects; workspaceMode auto kế thừa mode hiện hành (R2)', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-proj-picker-'))
  const initialWork = path.join(root, 'initial-plain')
  const newRepoDir = path.join(root, 'projects', 'brand-new-web')
  const secondRepoDir = path.join(root, 'projects', 'second-git')
  const home = path.join(root, 'home')
  fs.mkdirSync(initialWork, { recursive: true })
  fs.mkdirSync(path.join(root, 'projects'), { recursive: true })
  fs.mkdirSync(home, { recursive: true })

  const store = new BridgeStore(home)
  store.load()
  const policy = resolvePolicyConfig({ dirs: { workRoot: root, dshWork: initialWork }, scratchRoot: root })
  const dshExecutor = { cliEntry: 'controlled', spawn() { throw new Error('unused') }, isAlive: () => false, dispose() {} }
  const nim = new NimClient({ apiKey: 'test-only', model: 'nim-test' })
  const dispatcherExecutor = new DispatcherExecutor({ policy, workDir: initialWork, nim, callModel: async () => ({ httpStatus: 200, message: { content: 'ok' }, usage: { total_tokens: 1 } }) })
  const engine = new BridgeEngine({
    store,
    dshExecutor,
    dispatcherExecutor,
    dirs: { workRoot: root, dshWork: initialWork },
    workspaceMode: 'shared',
    maxWorkers: 2,
    isolation: { ok: true, scratchRoot: root, dshHome: home, agentsHome: home },
    scratchRoot: root,
  })
  const commandPlane = createCommandPlane({
    ...createBridgeStorePorts(store),
    ...createBridgeEnginePorts({ engine, store }),
    admission: createAdmissionPort(engine, store),
    runtime: createBridgeRuntimePort({ store, dshExecutor }),
    ...createHandoffPorts(store, () => false),
    policy: createRolePolicy({ roles: ['supervisor'] }),
    ownerId: 'proj-picker-test',
  })

  const hostWorkspaces = [{ id: 'ws-1', title: 'Initial Plain', path: initialWork }]
  const handler = createBridgeHandler({
    store,
    engine,
    commandPlane,
    instanceId: 'proj-picker-inst',
    listHostWorkspaces: () => hostWorkspaces,
    registerHostWorkspace: async (dirPath, title) => {
      if (!hostWorkspaces.some((w) => w.path.toLowerCase() === dirPath.toLowerCase())) {
        hostWorkspaces.push({ id: `ws-${hostWorkspaces.length + 1}`, title, path: dirPath })
      }
    },
  })

  try {
    // 1. Initial state: plain folder => shared mode, maxWorkers=2
    const initRes = await handler({ method: 'GET', pathname: '/projects', query: new URLSearchParams(), body: {} })
    assert.equal(initRes.status, 200)
    assert.equal(initRes.body.active.path, path.resolve(initialWork))
    assert.equal(initRes.body.active.isGit, false)
    assert.equal(initRes.body.active.workspaceMode, 'shared')

    // 2. Browse directory lists child directories
    const browseRes = await handler({ method: 'GET', pathname: '/fs/browse', query: new URLSearchParams({ path: root }), body: {} })
    assert.equal(browseRes.status, 200)
    assert.equal(browseRes.body.ok, true)
    assert.ok(Array.isArray(browseRes.body.roots) && browseRes.body.roots.length > 0)
    assert.ok(browseRes.body.dirs.some((d) => d.name === 'projects'))

    // 3. Reject nonexistent directory when createDir is false
    const missingRes = await handler({ method: 'POST', pathname: '/projects/select', query: new URLSearchParams(), body: { path: path.join(root, 'does-not-exist') } })
    assert.equal(missingRes.status, 404)
    assert.equal(missingRes.body.code, 'NOT_FOUND')

    // 4. Reject explicit worktree mode on a non-git folder without initGit
    const noGitRes = await handler({ method: 'POST', pathname: '/projects/select', query: new URLSearchParams(), body: { path: initialWork, workspaceMode: 'worktree' } })
    assert.equal(noGitRes.status, 422)
    assert.equal(noGitRes.body.code, 'NOT_A_GIT_REPO')

    // 5. Create + init Git + switch project với 'auto' => KẾ THỪA mode hiện hành (R2:
    // 'auto' KHÔNG auto-upgrade git repo sang worktree — mode launcher không bị đè),
    // maxWorkers giữ nguyên; project vẫn switch + sync vào hostWorkspaces & dispatcher.workDir.
    const selectRes = await handler({
      method: 'POST',
      pathname: '/projects/select',
      query: new URLSearchParams(),
      body: { path: newRepoDir, createDir: true, initGit: true, workspaceMode: 'auto' },
    })
    assert.equal(selectRes.status, 200)
    assert.equal(selectRes.body.active.path, path.resolve(newRepoDir))
    assert.equal(selectRes.body.active.isGit, true)
    assert.equal(selectRes.body.active.workspaceMode, 'shared', "R2: 'auto' kế thừa mode hiện hành (shared) thay vì auto-upgrade sang worktree")
    assert.equal(selectRes.body.active.maxWorkers, 2)
    assert.equal(dispatcherExecutor.workDir, path.resolve(newRepoDir))
    assert.ok(hostWorkspaces.some((w) => w.path === path.resolve(newRepoDir)))
    assert.ok(selectRes.body.workspaces.some((w) => w.path === path.resolve(newRepoDir) && w.active === true && w.isGit === true))

    // 6. Git repo thứ hai với 'auto' => cũng kế thừa shared (kế thừa không phụ thuộc repo).
    const inheritSharedRes = await handler({
      method: 'POST',
      pathname: '/projects/select',
      query: new URLSearchParams(),
      body: { path: secondRepoDir, createDir: true, initGit: true, workspaceMode: 'auto' },
    })
    assert.equal(inheritSharedRes.status, 200)
    assert.equal(inheritSharedRes.body.active.workspaceMode, 'shared', "R2: 'auto' trên git repo mới vẫn kế thừa shared")
    assert.equal(inheritSharedRes.body.active.maxWorkers, 2)

    // 7. Explicit 'worktree' trên git repo vẫn upgrade như cũ (chỉ 'auto' bị R2 chặn auto-upgrade).
    const explicitWorktreeRes = await handler({
      method: 'POST',
      pathname: '/projects/select',
      query: new URLSearchParams(),
      body: { path: secondRepoDir, workspaceMode: 'worktree' },
    })
    assert.equal(explicitWorktreeRes.status, 200)
    assert.equal(explicitWorktreeRes.body.active.workspaceMode, 'worktree')
    assert.ok(explicitWorktreeRes.body.active.maxWorkers >= 4)

    // 8. 'auto' khi mode hiện hành là worktree => kế thừa worktree (không rớt về shared —
    // đúng regression R2 chống lại: boot worktree → goal 'auto' → dispatch shared).
    const inheritWorktreeRes = await handler({
      method: 'POST',
      pathname: '/projects/select',
      query: new URLSearchParams(),
      body: { path: newRepoDir, workspaceMode: 'auto' },
    })
    assert.equal(inheritWorktreeRes.status, 200)
    assert.equal(inheritWorktreeRes.body.active.path, path.resolve(newRepoDir))
    assert.equal(inheritWorktreeRes.body.active.workspaceMode, 'worktree', "R2: 'auto' kế thừa mode hiện hành (worktree)")
    assert.ok(inheritWorktreeRes.body.active.maxWorkers >= 4)

    // 9. A worker limit the user set is not raised.
    engine.env = { ...engine.env, AXIO_MAX_WORKERS: '2' }
    engine.maxWorkers = 2
    const limitedRes = await handler({ method: 'POST', pathname: '/projects/select', query: new URLSearchParams(), body: { path: secondRepoDir, workspaceMode: 'worktree' } })
    assert.equal(limitedRes.body.active.workspaceMode, 'worktree')
    assert.equal(limitedRes.body.active.maxWorkers, 2)
  } finally {
    await engine.stop()
    store.close()
    fs.rmSync(root, { recursive: true, force: true })
  }
})
