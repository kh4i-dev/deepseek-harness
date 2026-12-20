import { execFileSync, spawn } from 'node:child_process'
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { TenantManager } from '../src/saas/tenant-manager.js'
import { createTaskWorktree, cleanupTaskWorktree } from '../src/saas/worktree-isolation.js'
import { TenantModelRouter } from '../src/saas/tenant-router.js'
import { A2ADelegationBroker } from '../src/saas/a2a-delegation.js'

test('G4-1: 10 parallel tenants remain isolated with strict auth fence and zero cross-leak', async (t) => {
  const baseRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-g4-tenants-'))
  const mgr = new TenantManager({ baseRoot })
  t.after(() => {
    mgr.closeAll()
    fs.rmSync(baseRoot, { recursive: true, force: true })
  })

  const created = await Promise.all(
    Array.from({ length: 10 }, (_, idx) =>
      Promise.resolve().then(() => mgr.createTenant({ tenantId: `tenant-${idx}`, name: `Tenant ${idx}` })),
    ),
  )
  assert.equal(created.length, 10)
  assert.equal(mgr.listTenants().length, 10)

  // Write unique goal events per tenant concurrently
  await Promise.all(
    created.map((tInfo, idx) =>
      Promise.resolve().then(() => {
        const auth = mgr.authorize(tInfo.tenantId, tInfo.apiToken)
        auth.store.append('axio.goal.accepted', {
          goalId: `goal-only-${idx}`,
          payload: { text: `secret-for-${idx}` },
        })
      }),
    ),
  )

  for (let idx = 0; idx < 10; idx += 1) {
    const events = mgr.exportTenantJournal(`tenant-${idx}`)
    assert.equal(events.length, 2)
    assert.equal(events[1].goalId, `goal-only-${idx}`)
    // Cross-tenant token must fail closed
    const otherIdx = (idx + 1) % 10
    assert.throws(
      () => mgr.authorize(`tenant-${idx}`, created[otherIdx].apiToken),
      (err) => err.code === 'TENANT_UNAUTHORIZED',
    )
  }

  mgr.suspendTenant('tenant-0', 'billing overdue')
  assert.throws(
    () => mgr.authorize('tenant-0', created[0].apiToken),
    (err) => err.code === 'TENANT_SUSPENDED',
  )
  mgr.resumeTenant('tenant-0')
  assert.equal(mgr.authorize('tenant-0', created[0].apiToken).status, 'active')
})

test('G4-2: git worktree isolation runs parallel tasks cleanly and cleans up branches', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-g4-wt-'))
  const repoDir = path.join(root, 'repo')
  const worktreesRoot = path.join(root, 'worktrees')
  fs.mkdirSync(repoDir, { recursive: true })
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))

  execFileSync('git', ['init'], { cwd: repoDir, stdio: 'ignore' })
  execFileSync('git', ['config', 'user.email', 'test@axioren.local'], { cwd: repoDir, stdio: 'ignore' })
  execFileSync('git', ['config', 'user.name', 'Axioren Test'], { cwd: repoDir, stdio: 'ignore' })
  fs.writeFileSync(path.join(repoDir, 'base.txt'), 'base\n', 'utf8')
  execFileSync('git', ['add', 'base.txt'], { cwd: repoDir, stdio: 'ignore' })
  execFileSync('git', ['commit', '-m', 'init'], { cwd: repoDir, stdio: 'ignore' })

  const wtA = createTaskWorktree({ repoDir, worktreesRoot, taskId: 'task-alpha' })
  const wtB = createTaskWorktree({ repoDir, worktreesRoot, taskId: 'task-beta' })

  fs.writeFileSync(path.join(wtA.worktreePath, 'only-a.txt'), 'alpha', 'utf8')
  fs.writeFileSync(path.join(wtB.worktreePath, 'only-b.txt'), 'beta', 'utf8')
  assert.equal(fs.existsSync(path.join(wtB.worktreePath, 'only-a.txt')), false)
  assert.equal(fs.existsSync(path.join(repoDir, 'only-a.txt')), false)

  const cleanA = cleanupTaskWorktree(wtA)
  const cleanB = cleanupTaskWorktree(wtB)
  assert.equal(cleanA.removed, true)
  assert.equal(cleanA.branchDeleted, true)
  assert.equal(cleanB.removed, true)
  assert.equal(fs.existsSync(wtA.worktreePath), false)
  assert.equal(fs.existsSync(wtB.worktreePath), false)
})

test('a worktree folder held open by another process does not fail the cleanup', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-g4-held-'))
  const repoDir = path.join(root, 'repo')
  fs.mkdirSync(repoDir)
  const git = (...args) => execFileSync('git', args, { cwd: repoDir, stdio: 'pipe', encoding: 'utf8', windowsHide: true })
  git('init')
  git('-c', 'user.name=T', '-c', 'user.email=t@example.com', 'commit', '--allow-empty', '-m', 'init')
  const wt = createTaskWorktree({ repoDir, worktreesRoot: path.join(root, 'worktrees'), taskId: 'held' })
  fs.writeFileSync(path.join(wt.worktreePath, 'out.txt'), 'x')

  // A process whose working directory is the worktree keeps Windows from deleting the folder.
  const holder = spawn(process.execPath, ['-e', 'console.log("ready"); setInterval(() => {}, 1000)'], { cwd: wt.worktreePath, stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true })
  const exited = new Promise((resolve) => holder.once('exit', resolve))
  t.after(async () => {
    holder.kill()
    await exited
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  })
  await new Promise((resolve) => holder.stdout.once('data', resolve))

  const res = cleanupTaskWorktree(wt)
  assert.equal(res.branchDeleted, true)
  assert.equal(res.removed, !fs.existsSync(wt.worktreePath))
  if (!res.removed) assert.deepEqual(fs.readdirSync(wt.worktreePath), [])
  assert.equal(git('worktree', 'list', '--porcelain').match(/^worktree /gm).length, 1)
})

test('G4-3: per-tenant model routing isolates catalogs and never exposes raw keys', () => {
  const router = new TenantModelRouter()
  router.configureTenant('tenant-a', {
    provider: 'nvidia-nim',
    model: 'nvidia/llama-3.3-nemotron-super-49b',
    apiKey: 'nvapi-secret-a',
  })
  router.configureTenant('tenant-b', {
    provider: 'nvidia-nim',
    model: 'z-ai/glm-5.3-flash',
    apiKey: 'nvapi-secret-b',
  })

  const descA = router.describeTenantConfig('tenant-a')
  assert.equal(descA.hasApiKey, true)
  assert.equal(JSON.stringify(descA).includes('nvapi-secret-a'), false)

  const routeA = router.resolveRoute('tenant-a')
  const routeB = router.resolveRoute('tenant-b')
  assert.equal(routeA.model, 'nvidia/llama-3.3-nemotron-super-49b')
  assert.equal(routeA.getApiKey(), 'nvapi-secret-a')
  assert.equal(routeB.model, 'z-ai/glm-5.3-flash')
  assert.equal(routeB.getApiKey(), 'nvapi-secret-b')

  assert.throws(
    () => router.resolveRoute('tenant-a', { requestedModel: 'z-ai/glm-5.3-flash' }),
    (err) => err.code === 'MODEL_NOT_ALLOWED',
  )
})

test('G4-4: A2A delegation enforces allow-list, auth fence, idempotency, and dual-journal audit', (t) => {
  const baseRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-g4-a2a-'))
  const mgr = new TenantManager({ baseRoot })
  t.after(() => {
    mgr.closeAll()
    fs.rmSync(baseRoot, { recursive: true, force: true })
  })

  const tA = mgr.createTenant({ tenantId: 'tenant-src' })
  const tB = mgr.createTenant({ tenantId: 'tenant-dst' })
  const broker = new A2ADelegationBroker({ tenantManager: mgr })

  assert.throws(
    () => broker.delegate({
      fromTenantId: 'tenant-src',
      fromToken: tA.apiToken,
      toTenantId: 'tenant-dst',
      taskSpec: { title: 'audit code' },
      requestId: 'req-1',
    }),
    (err) => err.code === 'A2A_FORBIDDEN',
  )

  broker.allowDelegation('tenant-src', 'tenant-dst')
  const first = broker.delegate({
    fromTenantId: 'tenant-src',
    fromToken: tA.apiToken,
    toTenantId: 'tenant-dst',
    taskSpec: { title: 'audit code' },
    requestId: 'req-1',
  })
  assert.equal(first.ok, true)
  assert.equal(first.duplicate, false)

  const replay = broker.delegate({
    fromTenantId: 'tenant-src',
    fromToken: tA.apiToken,
    toTenantId: 'tenant-dst',
    taskSpec: { title: 'audit code' },
    requestId: 'req-1',
  })
  assert.equal(replay.duplicate, true)
  assert.equal(replay.delegationId, first.delegationId)

  const srcJournal = mgr.exportTenantJournal('tenant-src')
  const dstJournal = mgr.exportTenantJournal('tenant-dst')
  assert.ok(srcJournal.some((e) => e.type === 'axio.a2a.delegated' && e.payload.direction === 'outbound'))
  assert.ok(dstJournal.some((e) => e.type === 'axio.a2a.delegated' && e.payload.direction === 'inbound'))
  assert.equal(JSON.stringify(dstJournal).includes(tA.apiToken), false)
})
