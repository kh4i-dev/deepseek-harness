// Prove the live-worker Stop path end to end: a real DSH child is spawned with
// the faux worker held open, the command plane resolves it, stop reports the
// observed exit, and the child is really gone.
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { BridgeStore } from 'file:///E:/Workspace/Projects/Axioren/extensions/jev-hub-bridge/src/store.js'
import { BridgeEngine } from 'file:///E:/Workspace/Projects/Axioren/extensions/jev-hub-bridge/src/engine.js'
import { DshExecutor } from 'file:///E:/Workspace/Projects/Axioren/extensions/jev-hub-bridge/src/dsh-executor.js'
import { HubExecutor } from 'file:///E:/Workspace/Projects/Axioren/extensions/jev-hub-bridge/src/hub-executor.js'
import { createCommandPlane, createBridgeStorePorts, createBridgeEnginePorts, createAdmissionPort, createBridgeRuntimePort, createHandoffPorts, createRolePolicy } from 'file:///E:/Workspace/Projects/Axioren/extensions/jev-hub-bridge/src/command-plane/index.js'
import { resolveDshIsolation, isolationEvidence } from 'file:///E:/Workspace/Projects/Axioren/extensions/jev-hub-bridge/src/isolation.js'

const repo = 'E:/Workspace/Projects/Axioren'
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-live-stop-'))
const dirs = { workRoot: path.join(root, 'work'), dshWork: path.join(root, 'work', 'dsh'), hubWork: path.join(root, 'work', 'hub') }
for (const d of Object.values(dirs)) fs.mkdirSync(d, { recursive: true })
const dshHome = path.join(root, 'dsh-home')
const agentsHome = path.join(root, 'agents-home')
fs.mkdirSync(dshHome, { recursive: true })
fs.mkdirSync(agentsHome, { recursive: true })

// Seed the jev/headless profiles so the headless child can boot.
const seed = 'C:/Users/My PC/AppData/Local/Temp/lealia-hub-scratch/axioren-gate3/dsh-home/profiles'
for (const profile of ['jev', 'headless']) {
  const dest = path.join(dshHome, 'profiles', profile)
  fs.mkdirSync(path.join(dest, 'node_modules'), { recursive: true })
  for (const f of ['package.json', 'cordis.yml', 'cordis.patch.yml']) {
    const src = path.join(seed, profile, f)
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(dest, f))
  }
  const link = path.join(dest, 'node_modules/jev-hub-bridge')
  if (!fs.existsSync(link)) fs.symlinkSync(path.join(repo, 'extensions/jev-hub-bridge'), link, 'junction')
}

const isolation = isolationEvidence(resolveDshIsolation({
  env: { AXIO_DSH_HOME: dshHome, AXIO_AGENTS_HOME: agentsHome },
  scratchRoot: root,
  ensureDir: true,
}))
console.log('ISOLATION ok =', isolation.ok, isolation.ok ? '' : isolation.code)

const store = new BridgeStore(path.join(root, 'home'))
store.load()
store.acquireWriter()
store.append('axio.goal.accepted', { goalId: 'g-stop', payload: { text: 'live stop probe' } })
store.append('axio.task.planned', {
  goalId: 'g-stop',
  taskId: 't-stop',
  payload: {
    taskId: 't-stop', name: 'stop-probe', executor: 'dsh-agent-loop', idempotencyKey: 'axio:g-stop:stop-probe',
    status: 'accepted', spec: { description: 'write a file slowly', writes: [{ path: 'slow.md', content: 'live stop content' }] },
  },
})

const dshExecutor = new DshExecutor({
  cliEntry: path.join(repo, 'apps/cli/lib/bin.js'),
  dshHome, agentsHome,
  patchFile: path.join(repo, 'extensions/jev-hub-bridge/patches/axio-headless.patch.yml'),
  isolation, log: () => {},
})
const hubExecutor = new HubExecutor({ hubUrl: 'http://127.0.0.1:9' })
const engine = new BridgeEngine({ store, hubExecutor, dshExecutor, dirs, maxWorkers: 2, log: () => {}, isolation, scratchRoot: root })
const storePorts = createBridgeStorePorts(store, { logger: () => {} })
const plane = createCommandPlane({
  ...storePorts,
  ...createBridgeEnginePorts({ engine, store, hubExecutor }),
  admission: createAdmissionPort(engine, store),
  runtime: createBridgeRuntimePort({ store, dshExecutor }),
  ...createHandoffPorts(store, (taskId) => dshExecutor.isAlive(store.getTask(taskId)?.dsh?.pid)),
  policy: createRolePolicy({ roles: ['supervisor'] }),
  ownerId: 'live-stop-probe',
  logger: () => {},
})
const supervisor = { authenticated: true, role: 'supervisor', id: 'probe' }
const results = []
const record = (name, ok, detail) => { results.push({ name, ok }); console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : JSON.stringify(detail)?.slice(0, 200)) }

// Hold the worker open after its first turn so a stop has something to hit.
process.env.AXIO_FAUX_SLOW_FINISH_MS = '30000'
await engine.dispatchTask(store.getTask('t-stop'))

// Wait for a live child owned by the executor.
let pid = null
for (let i = 0; i < 100 && pid === null; i += 1) {
  await new Promise((r) => setTimeout(r, 200))
  const p = store.getTask('t-stop')?.dsh?.pid
  if (Number.isInteger(p) && dshExecutor.isAlive(p)) pid = p
}
record('a real DSH worker is alive', pid !== null, { pid, status: store.getTask('t-stop')?.status })
record('the worker is not yet finished while held open', store.getTask('t-stop')?.status === 'running', store.getTask('t-stop')?.status)

const surface = await plane.surface()
record('surface advertises worker.stop', surface.commands.includes('worker.stop'), surface.commands)

// The stop must resolve the worker itself (no handle id) and report real exit.
const stopped = await plane.execute({
  command: 'worker.stop',
  payload: { requestId: 'live-stop-0001', taskId: 't-stop', expectedFence: 1, reason: 'live stop probe' },
  principal: supervisor,
})
record('worker.stop acknowledged with observed exit', stopped.code === 'OK' && stopped.data?.evidence != null, stopped)
if (stopped.code === 'OK') {
  console.log('   exit evidence:', JSON.stringify(stopped.data.evidence))
  record('stop reported the observed termination signal', Boolean(stopped.data.evidence.signal), stopped.data.evidence)
}
await new Promise((r) => setTimeout(r, 800))
record('the child process is really gone', pid !== null && !dshExecutor.isAlive(pid), { pid })
record('stop left no live owned handle', (await (createBridgeRuntimePort({ store, dshExecutor })).handles('t-stop')).every((h) => h.alive !== true), null)

// A second stop for the same worker is refused (nothing left to stop).
const second = await plane.execute({
  command: 'worker.stop',
  payload: { requestId: 'live-stop-0002', taskId: 't-stop', expectedFence: 1, reason: 'second stop' },
  principal: supervisor,
})
record('a second stop is refused honestly', second.code !== 'OK', second)

const journal = fs.readFileSync(path.join(root, 'home', 'events.jsonl'), 'utf8')
record('journal recorded the dispatch and the command', journal.includes('axio.task.dispatched') && journal.includes('axio.command.completed'), null)

fs.writeFileSync(path.join(root, 'live-stop-results.json'), JSON.stringify({ at: new Date().toISOString(), results }, null, 2))
await dshExecutor.dispose().catch(() => {})
store.close()
const failed = results.filter((r) => !r.ok)
console.log(`\nTOTAL: ${results.length} checks, ${failed.length} failed`)
console.log('scratch:', root)
process.exit(failed.length ? 1 : 0)
