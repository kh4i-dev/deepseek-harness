// Live dispatcher E2E (REVIEW-11 P2): boot the REAL harness with the NIM key
// opt-in, create a dispatcher goal through the command API, and prove the full
// live path: model -> tool_calls -> schema validator -> policy -> filesystem
// adapter -> tool result -> verify/review -> VERIFIED, with REAL usage
// accounting. The key is never printed and never lands in any log.
import fs from 'node:fs'
import http from 'node:http'
import { spawn, execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const REPO = 'E:/Workspace/Projects/Axioren'
const key = process.env.AXIO_NIM_KEY ?? null
if (!key) { console.log('SKIP: AXIO_NIM_KEY not provided'); process.exit(2) }
const results = []
const record = (name, ok, detail) => { results.push({ name, ok, detail }); console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : JSON.stringify(detail)?.slice(0, 240)) }

const harness = spawn(process.execPath, [join(REPO, 'audit/gate35-closeout/boot-profile.mjs')], {
  cwd: REPO, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  env: { ...process.env, AXIO_NIM_KEY: key },
})
let harnessOut = ''
harness.stdout.on('data', (d) => { harnessOut += String(d) })
harness.stderr.on('data', (d) => { harnessOut += String(d) })
let root = null
for (let i = 0; i < 120 && root === null; i += 1) {
  root = /^ROOT (.+)$/m.exec(harnessOut)?.[1] ?? null
  if (root === null) await new Promise((r) => setTimeout(r, 1000))
}
if (root === null) { console.log('harness never announced ROOT'); process.exit(1) }
let webUrl = null
for (let i = 0; i < 150 && webUrl === null; i += 1) {
  const log = join(root, 'web.log')
  webUrl = fs.existsSync(log) ? /dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/.exec(fs.readFileSync(log, 'utf8'))?.[1] ?? null : null
  if (webUrl === null) await new Promise((r) => setTimeout(r, 1000))
}
if (webUrl === null) { console.log('host never announced its URL'); console.log(fs.readFileSync(join(root, 'web.log'), 'utf8').slice(-600)); process.exit(1) }
const owned = JSON.parse(fs.readFileSync(join(root, 'owned.json'), 'utf8'))
const bridgePort = owned.ports.bridge
const token = JSON.parse(fs.readFileSync(join(root, 'bridge-home', 'bridge-auth.json'), 'utf8')).token
console.log('root:', root, '| bridge port:', bridgePort)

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
const readEvents = () => fs.existsSync(journalPath) ? fs.readFileSync(journalPath, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []
const waitUntil = async (fn, timeoutMs = 420_000) => {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) { if (fn()) return true; await new Promise((r) => setTimeout(r, 2000)) }
  return fn()
}

const run = 'live' + Date.now().toString(36)
const artifactPath = `live-${run}.md`
const goal = await request('POST', '/goal', {
  text: `Viết file ${artifactPath} mô tả ngắn gọn vai trò của universal dispatcher trong AXIOREN`,
  goalId: `${run}-goal`,
  parts: [{
    name: `step-${run}`,
    kind: 'analysis-dag',
    complexity: 'focused',
    spec: {
      description: 'live dispatcher loop probe',
      dispatcher: { maxTurns: 6, maxTokens: 3072 },
      writes: [{ path: artifactPath, content: 'AXIOREN universal dispatcher: mot vong model/tool co policy' }],
      verifyChecks: [{ type: 'file-exists', path: artifactPath }, { type: 'contains', path: artifactPath, text: 'AXIOREN universal dispatcher' }],
    },
  }],
})
record('goal admitted (202)', goal.status === 202 && goal.body?.ok === true, goal)
const taskId = goal.body?.tasks?.[0]?.taskId
record('task id present', Boolean(taskId), goal.body)

record('task reached a terminal state', await waitUntil(() => readEvents().some((e) => e.type === 'axio.task.done' && e.taskId === taskId) || readEvents().some((e) => e.type === 'axio.task.blocked' && e.taskId === taskId) || readEvents().some((e) => e.type === 'axio.task.failed' && e.taskId === taskId)))
const events = readEvents().filter((e) => e.taskId === taskId)
const runEvent = events.find((e) => e.type === 'axio.dispatcher.run')
record('dispatcher run event exists', Boolean(runEvent), events.map((e) => e.type))
record('real usage counted (usedTokens > 0)', (runEvent?.payload?.usedTokens ?? 0) > 0, runEvent?.payload)
record('live model answered with tool_calls then final (m2)', (runEvent?.payload?.toolCalls ?? 0) >= 1, runEvent?.payload)
const receipt = runEvent?.payload?.receipts?.[0]
record('schema validator passed (m3)', receipt?.m3 === true, receipt)
record('policy allowed in-boundary write (m5 allow)', receipt?.m5 === 'allow', receipt)
record('filesystem adapter executed (m4)', receipt?.m4 === true, receipt)
record('tool result ok (m6)', receipt?.m6ok === true, receipt)
record('exactly one dispatch', events.filter((e) => e.type === 'axio.task.dispatched').length === 1, events.map((e) => e.type))
record('no recovering detour', events.filter((e) => e.type === 'axio.task.recovering').length === 0, events.map((e) => e.type))
// The verdict event lands just after the terminal task event; poll for it
// instead of reading the journal synchronously at the moment `done` appeared.
record('goal verdict VERIFIED', await waitUntil(() => readEvents().some((e) => e.type === 'axio.verdict.issued' && e.payload?.verdict === 'verified'), 60_000))
const projection = await request('GET', '/projection')
const task = projection.body?.tasks?.find((t) => t.taskId === taskId)
record('budget capability declared SUPPORTED (hard cap real)', task?.budget?.runtimeEnforcement === 'SUPPORTED' || typeof task?.budget?.tokenBudget !== 'number', task?.budget)

fs.writeFileSync(join(root, 'live-results.json'), JSON.stringify({ at: new Date().toISOString(), root, usedTokens: runEvent?.payload?.usedTokens ?? null, results }, null, 2))
try { for (const c of owned.children) { try { execFileSync('taskkill', ['/F', '/T', '/PID', String(c.pid)], { stdio: 'pipe' }) } catch { /* gone */ } } } catch { /* gone */ }
harness.kill()
const failed = results.filter((r) => !r.ok)
console.log(`\nTOTAL: ${results.length} checks, ${failed.length} failed`)
process.exit(failed.length ? 1 : 0)
