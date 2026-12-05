// R1 runtime crash injection: kill the REAL bridge host while a task is held in
// `verifying`, boot a second host over the SAME journal, and prove the boot
// recovery reuses the recorded baseline — the write is not repeated, no second
// worker is spawned, and the goal settles honestly.
// The verifying window is opened by AXIO_FAUX_SLOW_VERIFY_MS (one-shot engine
// test hook, default 0 — deployment never sets it).
import fs from 'node:fs'
import http from 'node:http'
import { spawn, execFileSync } from 'node:child_process'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'

const REPO = 'E:/Workspace/Projects/Axioren'
const SLOW_VERIFY_MS = 15_000
const results = []
const record = (name, ok, detail) => { results.push({ name, ok, detail }); console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : JSON.stringify(detail)?.slice(0, 240)) }

// --- boot host #1 through the real harness with the slow-verify hook set ---
const harness = spawn(process.execPath, [join(REPO, 'audit/gate35-closeout/boot-profile.mjs')], {
  cwd: REPO, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  env: { ...process.env, AXIO_FAUX_SLOW_VERIFY_MS: String(SLOW_VERIFY_MS) },
})
let harnessOut = ''
harness.stdout.on('data', (d) => { harnessOut += String(d) })
harness.stderr.on('data', (d) => { harnessOut += String(d) })
let root = null
for (let i = 0; i < 120 && root === null; i += 1) {
  root = /^ROOT (.+)$/m.exec(harnessOut)?.[1] ?? null
  if (root === null) await new Promise((r) => setTimeout(r, 1000))
}
if (root === null) { console.log('harness never announced ROOT'); console.log(harnessOut.slice(-800)); harness.kill(); process.exit(1) }
let webUrl = null
for (let i = 0; i < 120 && webUrl === null; i += 1) {
  const log = join(root, 'web.log')
  webUrl = fs.existsSync(log) ? /dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/.exec(fs.readFileSync(log, 'utf8'))?.[1] ?? null : null
  if (webUrl === null) await new Promise((r) => setTimeout(r, 1000))
}
if (webUrl === null) { console.log('host #1 never announced its URL'); process.exit(1) }
const owned = JSON.parse(fs.readFileSync(join(root, 'owned.json'), 'utf8'))
const webPid = owned.children.find((c) => c.label === 'web')?.pid
const bridgePort = owned.ports.bridge ?? (owned.ports.web + 1)
const token = JSON.parse(fs.readFileSync(join(root, 'bridge-home', 'bridge-auth.json'), 'utf8')).token
console.log('root:', root, '| bridge port:', bridgePort, '| web pid:', webPid)

const request = (method, urlPath, body) => new Promise((resolve, reject) => {
  const payload = body === undefined ? null : Buffer.from(JSON.stringify(body), 'utf8')
  const req = http.request(`http://127.0.0.1:${bridgePort}${urlPath}`, {
    method, headers: payload ? { Authorization: `Bearer ${token}`, 'content-type': 'application/json', 'content-length': payload.length } : { Authorization: `Bearer ${token}` },
  }, (res) => {
    const chunks = []
    res.on('data', (c) => chunks.push(c))
    res.on('end', () => { let parsed = null; try { parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { parsed = null } resolve({ status: res.statusCode, body: parsed }) })
  })
  req.on('error', reject)
  if (payload) req.write(payload)
  req.end()
})
const journalPath = join(root, 'bridge-home', 'events.jsonl')
const readEvents = () => fs.existsSync(journalPath)
  ? fs.readFileSync(journalPath, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line))
  : []
const waitUntil = async (fn, timeoutMs = 60_000) => {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) { if (fn()) return true; await new Promise((r) => setTimeout(r, 250)) }
  return fn()
}
const alive = (pid) => { try { process.kill(pid, 0); return true } catch { return false } }

// --- create a focused DSH goal through the command API (the composer path) ---
const run = 'r1' + Date.now().toString(36)
const artifactPath = `r1-${run}.md`
const artifactFull = join(root, 'work', 'dsh', artifactPath)
const goal = await request('POST', '/goal', {
  text: 'r1 runtime restart probe',
  goalId: `${run}-goal`,
  parts: [{
    name: `step-${run}`,
    kind: 'analysis-dag',
    complexity: 'focused',
    spec: {
      description: 'r1 runtime restart probe',
      writes: [{ path: artifactPath, content: 'r1 runtime restart probe baseline' }],
      verifyChecks: [{ type: 'file-exists', path: artifactPath }, { type: 'contains', path: artifactPath, text: 'r1 runtime restart probe baseline' }],
    },
  }],
})
record('goal admitted (202)', goal.status === 202 && goal.body?.ok === true, goal)
const taskId = goal.body?.tasks?.[0]?.taskId
record('task id present', Boolean(taskId), goal.body)

// --- wait for the verifying window, then SIGKILL the whole host tree ---
record('task reached verifying', await waitUntil(() => readEvents().some((e) => e.type === 'axio.task.verifying' && e.taskId === taskId), 120_000))
const verifyingAt = readEvents().filter((e) => e.taskId === taskId)
record('kill landed before the terminal event', !verifyingAt.some((e) => e.type === 'axio.task.done'), verifyingAt.map((e) => e.type))
if (!fs.existsSync(artifactFull)) { console.log(`artifact missing at ${artifactFull} — cannot prove the write baseline`); process.exit(1) }
const shaBefore = createHash('sha256').update(fs.readFileSync(artifactFull, 'utf8')).digest('hex')
const mtimeBefore = fs.statSync(artifactFull).mtimeMs
try { execFileSync('taskkill', ['/F', '/T', '/PID', String(webPid)], { stdio: 'pipe' }) } catch (error) { record('host #1 killed', false, String(error).slice(0, 160)) }
await new Promise((r) => setTimeout(r, 2000))
record('host #1 is gone', !alive(webPid), { pid: webPid })

// --- boot host #2 over the SAME journal/home (no slow-verify hook) ---
const freePort = () => new Promise((resolve, reject) => {
  const probe = createServer(); probe.unref()
  probe.on('error', reject)
  probe.listen(0, '127.0.0.1', () => { const { port } = probe.address(); probe.close(() => resolve(port)) })
})
const webPort2 = await freePort()
const env2 = {
  ...process.env,
  TEMP: join(root, 'tmp'), TMP: join(root, 'tmp'),
  DSH_HOME: join(root, 'dsh-home'), DSH_AGENTS_HOME: join(root, 'agents-home'), DSH_TELEMETRY_DISABLED: '1',
  AXIO_HOME: join(root, 'bridge-home'), AXIO_WORK_ROOT: join(root, 'work'),
  AXIO_DSH_WORK: join(root, 'work/dsh'), AXIO_HUB_WORK: join(root, 'work/hub'),
  AXIO_SCRATCH_ROOT: root, AXIO_DSH_HOME: join(root, 'dsh-home'), AXIO_AGENTS_HOME: join(root, 'agents-home'),
  AXIO_CLI_ENTRY: join(REPO, 'apps/cli/lib/bin.js'),
  AXIO_PATCH_FILE: join(REPO, 'extensions/jev-hub-bridge/patches/axio-headless.patch.yml'),
  AXIO_BRIDGE_PORT: String(webPort2 + 1),
  // No hub daemon in boot #2: the recovering task is DSH-routed; a hub-routed
  // task would report an honest rejected verdict instead of hiding anything.
  AXIO_HUB_URL: 'http://127.0.0.1:1',
}
delete env2.AXIO_FAUX_SLOW_VERIFY_MS
delete env2.AXIO_FAUX_SLOW_FINISH_MS
const out2 = fs.openSync(join(root, 'web2.log'), 'a')
const web2 = spawn(process.execPath, ['--import', 'tsx/esm', 'apps/cli/src/bin.ts', '--profile', 'jev', '--host', '127.0.0.1', '--port', String(webPort2), '--no-open'], { cwd: REPO, env: env2, stdio: ['ignore', out2, out2], windowsHide: true })
fs.closeSync(out2)
let url2 = null
for (let i = 0; i < 120 && url2 === null; i += 1) {
  url2 = /dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/.exec(fs.readFileSync(join(root, 'web2.log'), 'utf8'))?.[1] ?? null
  if (url2 === null) await new Promise((r) => setTimeout(r, 1000))
}
record('host #2 booted over the same journal', url2 !== null, (fs.readFileSync(join(root, 'web2.log'), 'utf8').slice(-300)))
const bridgePort2 = webPort2 + 1
const request2 = (method, urlPath) => new Promise((resolve, reject) => {
  const req = http.request(`http://127.0.0.1:${bridgePort2}${urlPath}`, { method, headers: { Authorization: `Bearer ${token}` } }, (res) => {
    const chunks = []
    res.on('data', (c) => chunks.push(c))
    res.on('end', () => { let parsed = null; try { parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { parsed = null } resolve({ status: res.statusCode, body: parsed }) })
  })
  req.on('error', reject)
  req.end()
})

// --- recovery must resume verify, never re-run the worker ---
record('task settled done after recovery', await waitUntil(() => readEvents().some((e) => e.type === 'axio.task.done' && e.taskId === taskId), 90_000))
record('goal verdict issued', await waitUntil(() => readEvents().some((e) => e.type === 'axio.verdict.issued' && e.payload?.verdict === 'verified'), 30_000))
const events = readEvents().filter((e) => e.taskId === taskId)
record('exactly one dispatch across the crash', events.filter((e) => e.type === 'axio.task.dispatched').length === 1, events.map((e) => e.type))
record('no second spawn intent', events.filter((e) => e.type === 'axio.task.spawn.intent').length === 1, events.map((e) => e.type))
record('no recovering detour', events.filter((e) => e.type === 'axio.task.recovering').length === 0, events.map((e) => e.type))
const shaAfter = createHash('sha256').update(fs.readFileSync(artifactFull, 'utf8')).digest('hex')
record('artifact write NOT repeated (sha unchanged)', shaAfter === shaBefore, { shaBefore, shaAfter })
record('artifact mtime unchanged', fs.statSync(artifactFull).mtimeMs === mtimeBefore, { mtimeBefore, mtimeAfter: fs.statSync(artifactFull).mtimeMs })
const projection2 = await request2('GET', '/projection')
const task2 = projection2.body?.tasks?.find((t) => t.taskId === taskId)
record('projection holds the terminal task', task2?.status === 'done' && task2?.verdict != null, task2)
const seqs = readEvents().map((e) => e.seq)
record('journal seq contiguous across the restart', seqs.every((s, i) => i === 0 || s === seqs[i - 1] + 1), { head: seqs.at(-1) })

fs.writeFileSync(join(root, 'r1-results.json'), JSON.stringify({ at: new Date().toISOString(), root, results }, null, 2))
try { for (const c of owned.children) { try { execFileSync('taskkill', ['/F', '/T', '/PID', String(c.pid)], { stdio: 'pipe' }) } catch { /* gone */ } } execFileSync('taskkill', ['/F', '/T', '/PID', String(web2.pid)], { stdio: 'pipe' }) } catch { /* gone */ }
harness.kill()
const failed = results.filter((r) => !r.ok)
console.log(`\nTOTAL: ${results.length} checks, ${failed.length} failed`)
process.exit(failed.length ? 1 : 0)
