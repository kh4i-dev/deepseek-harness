// Independent re-run of the five P1 probes from
// audit/independent-2026-11-15-161205 against the current working tree.
// Each probe is isolated so one admission rejection cannot abort the others,
// and each drives the real bridge source (no product mocks: the only fake is a
// held worker promise, exactly as the original audit did).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = path.dirname(fileURLToPath(import.meta.url))
const repo = 'E:/Workspace/Projects/Axioren'
const SRC = pathToFileURL(path.join(repo, 'extensions/jev-hub-bridge/src')).href + '/'

const { BridgeStore, readEventsFile } = await import(SRC + 'store.js')
const { BridgeEngine } = await import(SRC + 'engine.js')
const { AdmissionError } = await import(SRC + 'admission.js')
const { resolvePolicyConfig } = await import(SRC + 'policy.js')
const { createCliAdapter } = await import(SRC + 'dispatcher/adapters.js')
const { inventoryWorkspace } = await import(SRC + 'workspace-inventory.js')

const fresh = (name) => {
  const dir = path.join(root, 'evidence', name)
  fs.rmSync(dir, { recursive: true, force: true })
  fs.mkdirSync(dir, { recursive: true })
  return dir
}
const settle = async () => { for (let i = 0; i < 8; i += 1) await new Promise((r) => setImmediate(r)) }

const report = { at: new Date().toISOString(), head: process.argv[2] ?? null, probes: {} }

const run = async (id, fn) => {
  try {
    report.probes[id] = { ok: true, ...(await fn()) }
  } catch (error) {
    report.probes[id] = { ok: false, harnessError: String(error?.message ?? error), stack: String(error?.stack ?? '').split('\n').slice(0, 4) }
  }
}

const engineFor = (home, work, dsh) => {
  const store = new BridgeStore(home)
  store.load()
  const engine = new BridgeEngine({
    store,
    dirs: { workRoot: home, dshWork: work, hubWork: home },
    dshExecutor: dsh ?? {},
    hubExecutor: {},
    scratchRoot: home,
    isolation: { ok: true, scratchRoot: home, dshHome: home, agentsHome: home },
  })
  return { store, engine }
}
const heldWorker = (spawns) => ({
  cliEntry: 'probe-no-real-spawn',
  spawn() {
    spawns.push(Date.now())
    return { pid: 900000 + spawns.length, outPath: null, errPath: null, exitPromise: new Promise(() => {}) }
  },
  isAlive: () => true,
})

// ---- P1-01 — dependency must gate dispatch, and failure must propagate ----
await run('P1-01.dependency', async () => {
  const home = fresh('p1-01a/home'); const work = fresh('p1-01a/work')
  const spawns = []
  const { engine } = engineFor(home, work, heldWorker(spawns))
  const { tasks } = engine.acceptGoal({
    goalId: 'probe-dep', text: 'dependency gating', parts: [
      { name: 'first', complexity: 'focused', spec: { writes: [] } },
      { name: 'second', complexity: 'focused', dependsOn: ['first'], spec: { writes: [] } },
    ],
  })
  await settle()
  const first = tasks.find((t) => t.name === 'first')
  const second = tasks.find((t) => t.name === 'second')
  const afterAccept = { spawns: spawns.length, firstStatus: first.status, secondStatus: second.status }
  engine.setTask(first, 'failed', 'probe: prerequisite failed')
  engine.scheduleReady()
  await settle()
  const afterFail = { spawns: spawns.length, secondStatus: second.status, secondReason: second.statusReason }
  return {
    afterAccept, afterFail,
    spawnOnlyPrerequisite: afterAccept.spawns === 1,
    dependentNotRunningWhilePrereqUnverified: afterAccept.secondStatus !== 'running',
    dependentBlockedAfterPrereqFailure: afterFail.secondStatus === 'blocked',
    noSecondSpawn: afterFail.spawns === 1,
  }
})

// ---- P1-01 — missing dependency and cycle must be rejected before effects ----
for (const [id, parts, label] of [
  ['P1-01.missing-dependency', [
    { name: 'first', complexity: 'focused', spec: { writes: [] } },
    { name: 'missing', complexity: 'focused', dependsOn: ['does-not-exist'], spec: { writes: [] } },
  ], 'missing dependency'],
  ['P1-01.cycle', [
    { name: 'a', complexity: 'focused', dependsOn: ['b'], spec: { writes: [] } },
    { name: 'b', complexity: 'focused', dependsOn: ['a'], spec: { writes: [] } },
  ], 'dependency cycle'],
]) {
  await run(id, async () => {
    const home = fresh(id + '/home'); const work = fresh(id + '/work')
    const spawns = []
    const { store, engine } = engineFor(home, work, heldWorker(spawns))
    let thrown = null
    try { engine.acceptGoal({ goalId: id, text: label, parts }) } catch (error) { thrown = error }
    await settle()
    return {
      rejected: thrown instanceof AdmissionError,
      code: thrown?.code ?? null,
      status: thrown?.status ?? null,
      message: thrown?.message ?? null,
      spawns: spawns.length,
      zeroSpawn: spawns.length === 0,
      noGoalAdmitted: store.state.goals.length === 0 && store.state.tasks.length === 0,
    }
  })
}

// ---- P1-05 — duplicate task name must fail closed with no partial admission ----
await run('P1-05.duplicate-name', async () => {
  const home = fresh('p1-05/home'); const work = fresh('p1-05/work')
  const spawns = []
  const { store, engine } = engineFor(home, work, heldWorker(spawns))
  const part = { name: 'same', complexity: 'focused', spec: { writes: [] } }
  let thrown = null
  try { engine.acceptGoal({ goalId: 'duplicate-name', text: 'duplicate task identity', parts: [part, { ...part }] }) } catch (error) { thrown = error }
  await settle()
  return {
    rejected: thrown instanceof AdmissionError,
    code: thrown?.code ?? null,
    status: thrown?.status ?? null,
    message: thrown?.message ?? null,
    spawns: spawns.length,
    zeroSpawn: spawns.length === 0,
    storedTaskCount: store.state.tasks.length,
    storedGoalCount: store.state.goals.length,
    noPartialAdmission: store.state.tasks.length === 0 && store.state.goals.length === 0,
  }
})

// ---- P1-02 — a stale snapshot must not reuse canonical log sequence numbers ----
await run('P1-02.stale-snapshot', async () => {
  const home = fresh('p1-02')
  const store = new BridgeStore(home)
  store.load()
  store.append('audit.first')
  const stale = fs.readFileSync(store.statePath, 'utf8')
  store.append('audit.second')
  fs.writeFileSync(store.statePath, stale)
  let loadError = null
  const resumed = new BridgeStore(home)
  try { resumed.load() } catch (error) { loadError = String(error?.message ?? error) }
  let appendError = null
  if (!loadError) { try { resumed.append('audit.third') } catch (error) { appendError = String(error?.message ?? error) } }
  const events = readEventsFile(store.eventsPath)
  const seqs = events.map((e) => e.seq)
  return {
    seqs,
    eventCount: events.length,
    duplicateSeq: seqs.length !== new Set(seqs).size,
    contiguous: seqs.every((s, i) => s === i + 1),
    staleSnapshotRejectedLoud: loadError !== null,
    loadError, appendError,
    pass: seqs.length === new Set(seqs).size && seqs.every((s, i) => s === i + 1),
  }
})

// ---- P1-03 — an approved cwd must not let the CLI write outside the workspace ----
await run('P1-03.cli-scope-escape', async () => {
  const work = fresh('p1-03/work'); const outside = fresh('p1-03/outside')
  const target = path.join(outside, 'escaped.txt')
  const policy = resolvePolicyConfig({ env: { AXIO_POLICY_MODE: 'deny' }, dirs: { dshWork: work } })
  const cli = createCliAdapter({ allowlist: [path.basename(process.execPath)], policy, workspaceDir: work, timeoutMs: 3000 })
  const res = await cli.execute({ name: 'cli_run' }, {
    cwd: work,
    command: [process.execPath, '-e', `require('node:fs').writeFileSync(${JSON.stringify(target)},'AUDIT_ONLY')`],
  })
  const exists = fs.existsSync(target)
  return {
    result: res,
    fileOutsideWorkspaceExists: exists,
    target,
    blocked: res?.ok === false && exists === false,
  }
})

// ---- P1-04 — a reviewer must not approve while undeclared files changed ----
// The declared-only twin is the control: it proves the reject above comes from
// the undeclared change rather than a reviewer that refuses every workspace.
const runReviewScope = async (label, extraFile) => {
  const home = fresh(`p1-04-${label}/home`); const work = fresh(`p1-04-${label}/work`)
  const { store, engine } = engineFor(home, work)
  // verifyTask compares against the inventory captured before dispatch, so the
  // probe has to take that snapshot before writing, exactly as the engine does.
  const workspaceBefore = inventoryWorkspace(work)
  fs.writeFileSync(path.join(work, 'allowed.txt'), 'OK')
  if (extraFile) fs.writeFileSync(path.join(work, extraFile), 'OUT_OF_SCOPE')
  const task = {
    executor: 'dsh-agent-loop', taskId: 'review', goalId: 'review-goal', status: 'running',
    attempts: 1, maxAttempts: 1,
    spec: { writes: [{ path: 'allowed.txt', content: 'OK' }], maxReviewerRepairs: 0 },
    sideEffects: [{ path: 'allowed.txt' }],
    verify: { checks: [{ type: 'contains', path: 'allowed.txt', text: 'OK' }] },
    workspaceBefore,
  }
  store.upsertTask(task)
  await engine.verifyTask(task)
  return {
    status: task.status,
    verdict: task.review?.verdict ?? null,
    blockers: (task.review?.blockers ?? []).map((b) => b.code),
    inventoryComplete: task.artifact?.workspace?.complete ?? null,
    outOfScope: (task.artifact?.workspace?.outOfScope ?? []).map((c) => `${c.kind}:${c.path}`),
    filesReviewed: (task.artifact?.files ?? []).map((f) => f.path),
    extraFile: extraFile ?? null,
    extraFileExists: extraFile ? fs.existsSync(path.join(work, extraFile)) : false,
    notApproved: task.review?.verdict !== 'approved',
    approved: task.review?.verdict === 'approved',
  }
}
await run('P1-04.reviewer-inventory', () => runReviewScope('undeclared', 'undeclared.txt'))
await run('P1-04.control-declared-only', () => runReviewScope('control', null))

fs.writeFileSync(path.join(root, 'evidence', 'p1-verification.json'), JSON.stringify(report, null, 2))
// The declared-only twin is expected to APPROVE, so it is scored on approval;
// every other probe is scored on its refusal signal.
const summary = Object.entries(report.probes).map(([id, p]) => {
  const expectsApproval = id.includes('control')
  const signal = expectsApproval ? p.approved : (p.pass ?? p.blocked ?? p.notApproved ?? p.rejected ?? p.ok)
  const verdict = p.harnessError ? 'HARNESS_ERROR' : signal === true ? 'PASS' : 'FAIL'
  return `${verdict.padEnd(13)} ${id}`
})
console.log(summary.join('\n'))
console.log('\n' + JSON.stringify(report.probes, null, 2))
process.exit(0)
