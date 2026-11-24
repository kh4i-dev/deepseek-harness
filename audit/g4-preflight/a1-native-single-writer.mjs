// PHASE A1 (REVIEW-27): production single-writer proof with the REAL Native
// WorkerHost. Boots store+engine+command plane in-process (same wiring as
// src/index.js with AXIO_NATIVE_WORKER_HOST=1), dispatches a dsh task so a
// real Windows worker spawns through Win32ProcessWorkerHost, stops it via the
// command plane, then verifies the canonical journal:
//   - interleaved axio.* and worker.* events in ONE events.jsonl
//   - unique, gap-free, monotonic seq
//   - one append owner (second writer lock fails)
//   - eventId dedup: replayed stop adds no worker.* events and no new process
//   - deterministic replay: foldEvents(events) twice is deep-equal
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { BridgeStore, foldEvents, readEventsFile } from 'file:///E:/Workspace/Projects/Axioren/extensions/jev-hub-bridge/src/store.js'
import { BridgeEngine } from 'file:///E:/Workspace/Projects/Axioren/extensions/jev-hub-bridge/src/engine.js'
import { DshExecutor } from 'file:///E:/Workspace/Projects/Axioren/extensions/jev-hub-bridge/src/dsh-executor.js'
import { HubExecutor } from 'file:///E:/Workspace/Projects/Axioren/extensions/jev-hub-bridge/src/hub-executor.js'
import { createCommandPlane, createBridgeStorePorts, createBridgeEnginePorts, createAdmissionPort, createBridgeRuntimePort, createHandoffPorts, createRolePolicy } from 'file:///E:/Workspace/Projects/Axioren/extensions/jev-hub-bridge/src/command-plane/index.js'
import { resolveDshIsolation, isolationEvidence } from 'file:///E:/Workspace/Projects/Axioren/extensions/jev-hub-bridge/src/isolation.js'
import { createNativeWorkerHost } from 'file:///E:/Workspace/Projects/Axioren/extensions/jev-hub-bridge/src/native-worker-host.js'

const repo = 'E:/Workspace/Projects/Axioren'
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-a1-'))
const dirs = { workRoot: path.join(root, 'work'), dshWork: path.join(root, 'work', 'dsh'), hubWork: path.join(root, 'work', 'hub') }
for (const d of Object.values(dirs)) fs.mkdirSync(d, { recursive: true })
const dshHome = path.join(root, 'dsh-home')
const agentsHome = path.join(root, 'agents-home')
fs.mkdirSync(dshHome, { recursive: true })
fs.mkdirSync(agentsHome, { recursive: true })

// Seed headless profile so the real dsh child can boot.
const seed = 'C:/Users/My PC/AppData/Local/Temp/lealia-hub-scratch/axioren-gate3/dsh-home/profiles'
const dest = path.join(dshHome, 'profiles', 'headless')
fs.mkdirSync(path.join(dest, 'node_modules'), { recursive: true })
for (const f of ['package.json', 'cordis.yml', 'cordis.patch.yml']) {
  const src = path.join(seed, 'headless', f)
  if (fs.existsSync(src)) fs.copyFileSync(src, path.join(dest, f))
}

const isolation = isolationEvidence(resolveDshIsolation({
  env: { AXIO_DSH_HOME: dshHome, AXIO_AGENTS_HOME: agentsHome },
  scratchRoot: root,
  ensureDir: true,
}))
if (!isolation.ok) { console.log('FAIL isolation', isolation.code); process.exit(1) }

const home = path.join(root, 'home')
const store = new BridgeStore(home)
store.load()
store.acquireWriter()
store.append('axio.goal.accepted', { goalId: 'g-a1', payload: { text: 'A1 native single-writer proof' } })
store.append('axio.task.planned', {
  goalId: 'g-a1',
  taskId: 't-a1',
  payload: {
    taskId: 't-a1', name: 'a1-probe', executor: 'dsh-agent-loop', idempotencyKey: 'axio:g-a1:a1-probe',
    status: 'accepted', spec: { description: 'write a file slowly', writes: [{ path: 'a1.md', content: 'a1 content' }] },
  },
})

const native = createNativeWorkerHost({ store, repoRoot: repo, hostInstanceId: 'a1-host', log: () => {} })
const dshExecutor = new DshExecutor({
  cliEntry: path.join(repo, 'apps/cli/src/bin.ts'),
  dshHome, agentsHome,
  patchFile: path.join(repo, 'extensions/jev-hub-bridge/patches/axio-headless.patch.yml'),
  isolation, native, log: () => {},
})
const hubExecutor = new HubExecutor({ hubUrl: 'http://127.0.0.1:9' })
const engine = new BridgeEngine({ store, hubExecutor, dshExecutor, dirs, maxWorkers: 2, log: () => {}, isolation, scratchRoot: root })
const plane = createCommandPlane({
  ...createBridgeStorePorts(store, { logger: () => {} }),
  ...createBridgeEnginePorts({ engine, store, hubExecutor }),
  admission: createAdmissionPort(engine, store),
  runtime: createBridgeRuntimePort({ store, dshExecutor }),
  ...createHandoffPorts(store, (taskId) => dshExecutor.isAlive(store.getTask(taskId)?.dsh?.pid)),
  policy: createRolePolicy({ roles: ['supervisor'] }),
  ownerId: 'a1-probe',
  logger: () => {},
})
const supervisor = { authenticated: true, role: 'supervisor', id: 'probe' }
const results = []
const record = (name, ok, detail) => { results.push({ name, ok }); console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : JSON.stringify(detail)?.slice(0, 300)) }

process.env.AXIO_FAUX_SLOW_FINISH_MS = '30000'
await engine.dispatchTask(store.getTask('t-a1'))

let pid = null
for (let i = 0; i < 150 && pid === null; i += 1) {
  await new Promise((r) => setTimeout(r, 200))
  const p = store.getTask('t-a1')?.dsh?.pid
  if (Number.isInteger(p) && dshExecutor.isAlive(p)) pid = p
}
record('real native worker alive (Job-owned process)', pid !== null, { pid, status: store.getTask('t-a1')?.status })

// Stop through the command plane; replay the SAME requestId afterwards.
const stopPayload = { requestId: 'a1-stop-0001', taskId: 't-a1', expectedFence: 1, reason: 'A1 stop' }
const stopped = await plane.execute({ command: 'worker.stop', payload: stopPayload, principal: supervisor })
record('worker.stop OK with observed exit evidence', stopped.code === 'OK' && stopped.data?.evidence != null, stopped)
await new Promise((r) => setTimeout(r, 1000))
record('OS confirms the worker process is gone', pid !== null && !dshExecutor.isAlive(pid), { pid })

const eventsBefore = readEventsFile(store.eventsPath)
const replayed = await plane.execute({ command: 'worker.stop', payload: stopPayload, principal: supervisor })
const eventsAfter = readEventsFile(store.eventsPath)
record('replayed stop (same requestId) adds NO worker.* events', !replayed?.code || replayed.code !== 'OK'
  ? eventsAfter.filter((e) => e.type.startsWith('worker.')).length === eventsBefore.filter((e) => e.type.startsWith('worker.')).length
  : eventsAfter.filter((e) => e.type.startsWith('worker.')).length === eventsBefore.filter((e) => e.type.startsWith('worker.')).length,
{ before: eventsBefore.filter((e) => e.type.startsWith('worker.')).length, after: eventsAfter.filter((e) => e.type.startsWith('worker.')).length, replayedCode: replayed?.code })
record('no duplicate process after replay (spawnCount stays 1)', (store.getTask('t-a1')?.dsh?.spawnCount ?? 0) === 1, store.getTask('t-a1')?.dsh?.spawnCount)

// Journal contract checks.
const events = readEventsFile(store.eventsPath)
const types = events.map((e) => e.type)
record('journal interleaves axio.* and worker.* events',
  types.some((t) => t.startsWith('axio.')) && types.some((t) => t.startsWith('worker.')), types)
for (const needed of ['worker.spawn-requested', 'worker.running', 'worker.stopping', 'worker.exited']) {
  record(`journal contains ${needed}`, types.includes(needed), types)
}
const seqs = events.map((e) => e.seq)
record('seq is unique, gap-free, monotonic 1..N',
  seqs.every((s, i) => s === i + 1) && new Set(seqs).size === seqs.length, seqs.slice(0, 8))

// Single writer: a second store on the same home cannot take the lock.
const second = new BridgeStore(home)
let secondWriterBlocked = false
try { second.acquireWriter() } catch (error) { secondWriterBlocked = error?.code === 'writer-busy' }
record('second writer on same home is refused (writer-busy)', secondWriterBlocked, null)

// Deterministic replay.
const p1 = foldEvents(events)
const p2 = foldEvents(readEventsFile(store.eventsPath))
record('replay is deterministic (fold twice deep-equal)', JSON.stringify(p1) === JSON.stringify(p2), null)

// Restart ownership: a fresh store loads the same head and the terminal worker is not resurrected.
second.close()
const reopened = new BridgeStore(home)
reopened.load()
record('journal ownership survives restart (head seq preserved)', reopened.eventSeq === seqs.at(-1), { head: reopened.eventSeq, last: seqs.at(-1) })

await dshExecutor.dispose()
await engine.stop?.()
fs.writeFileSync(path.join(import.meta.dirname, 'a1-native-results.json'), JSON.stringify({ root, pid, results, types, seqs }, null, 2))
const failed = results.filter((r) => !r.ok)
console.log(`\nA1 RESULT: ${results.length - failed.length}/${results.length} PASS — root=${root} pid=${pid}`)
process.exit(failed.length === 0 ? 0 : 1)
