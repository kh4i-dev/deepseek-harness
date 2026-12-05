// Gate 3.5R close-out E2E on the REAL profile: goal create -> engine dispatch ->
// projection -> pause/resume -> worker.stop semantics -> restart dedupe.
// Drives the real bridge HTTP server with the scratch profile's own token.
import fs from 'node:fs'
import http from 'node:http'

const root = process.argv[2]
if (!root) { console.error('usage: node real-profile-e2e.mjs <scratch-root>'); process.exit(1) }
const token = JSON.parse(fs.readFileSync(`${root}/bridge-home/bridge-auth.json`, 'utf8')).token
const bridgePort = 31812
const base = `http://127.0.0.1:${bridgePort}`
const authed = { Authorization: `Bearer ${token}`, 'content-type': 'application/json' }

function request(method, urlPath, body) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? null : Buffer.from(JSON.stringify(body), 'utf8')
    const req = http.request(base + urlPath, { method, headers: payload ? { ...authed, 'content-length': payload.length } : { Authorization: `Bearer ${token}` } }, (res) => {
      const chunks = []
      res.on('data', (c) => chunks.push(c))
      res.on('end', () => {
        let parsed = null
        try { parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { parsed = null }
        resolve({ status: res.statusCode, body: parsed })
      })
    })
    req.on('error', reject)
    if (payload) req.write(payload)
    req.end()
  })
}
const waitUntil = async (fn, timeoutMs = 15000) => {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) { if (fn()) return true; await new Promise((r) => setTimeout(r, 200)) }
  return fn()
}
const run = 'r' + Date.now().toString(36)
const results = []
const record = (name, ok, detail) => { results.push({ name, ok, detail }); console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : JSON.stringify(detail)?.slice(0, 200)) }

// 1. Create a goal from the command path (UI composer does exactly this).
const goal = await request('POST', '/goal', {
  text: 'gate35 closeout goal',
  goalId: `${run}-goal`,
  parts: [
    { name: 'probe', kind: 'analysis-dag', complexity: 'multi-step', needsIndependentVerify: true, spec: { description: 'hub task via real profile' } },
  ],
})
record('goal admitted (202)', goal.status === 202 && goal.body?.ok === true, goal)
const taskId = goal.body?.tasks?.[0]?.taskId
record('task id present', Boolean(taskId), goal.body)

// 2. Engine auto-dispatch: task reaches running through a real dispatch event.
const dispatched = await waitUntil(() => false, 1) // placeholder no-op
const projection = await request('GET', '/projection')
const task = projection.body?.tasks?.find((t) => t.taskId === taskId)
record('engine dispatched the task (running)', task?.status === 'running', task)
record('dispatch attempt recorded', task?.attempts === 1, task)

// 3. Command plane sees it as stoppable (running + fence).
const surface = await request('GET', '/command/surface')
const stoppable = surface.body?.stoppable?.find((s) => s.taskId === taskId)
record('task is stoppable with fence+stateVersion', Boolean(stoppable?.expectedFence && Number.isInteger(stoppable?.expectedStateVersion)), surface.body)

// 4. Duplicate goal id: idempotent admission, no re-dispatch.
const dup = await request('POST', '/goal', { text: 'gate35 closeout goal', goalId: `${run}-goal`, parts: [{ name: 'probe', kind: 'analysis-dag', complexity: 'multi-step', needsIndependentVerify: true, spec: { description: 'x' } }] })
record('duplicate goalId -> 409 no re-dispatch', dup.status === 409, dup)

// 5. dispatch.pause with the current state version, then a stale one.
const head = surface.body.eventSeq
const paused = await request('POST', '/command', { command: 'dispatch.pause', payload: { requestId: `${run}-pause`, expectedSeq: head, reason: 'operator pause (closeout)' } })
record('pause with fresh expectedSeq -> 200', paused.status === 200, paused)
const stalePause = await request('POST', '/command', { command: 'dispatch.pause', payload: { requestId: `${run}-pause-stale`, expectedSeq: 1, reason: 'stale view' } })
record('pause with stale expectedSeq -> 409', stalePause.status === 409, stalePause)

// 6. Resume, then duplicate requestId replay across the SAME process.
const resumed = await request('POST', '/command', { command: 'dispatch.resume', payload: { requestId: `${run}-resume`, reason: 'operator resume' } })
record('resume -> 200', resumed.status === 200, resumed)
// Byte-identical payload replay (the fingerprint covers the payload, so a
// different reason is a CONFLICT by design — asserted separately).
const replay = await request('POST', '/command', { command: 'dispatch.pause', payload: { requestId: `${run}-pause`, expectedSeq: head, reason: 'operator pause (closeout)' } })
record('same requestId identical payload -> DUPLICATE 200', replay.status === 200 && replay.body?.duplicate === true, replay)
const conflict = await request('POST', '/command', { command: 'dispatch.pause', payload: { requestId: `${run}-pause`, expectedSeq: head, reason: 'payload khac' } })
record('same requestId different payload -> 409 CONFLICT', conflict.status === 409 && conflict.body?.code === 'CONFLICT', conflict)

// 7. worker.stop semantics: re-read the surface first (pause/resume advanced the
// journal), then stop the hub-only task — no live DSH worker -> honest refusal.
const surface2 = await request('GET', '/command/surface')
const stoppable2 = surface2.body?.stoppable?.find((s) => s.taskId === taskId)
record('task still stoppable after gate commands', Boolean(stoppable2?.expectedFence && Number.isInteger(stoppable2?.expectedStateVersion)), surface2.body)
const staleStop = await request('POST', '/command', { command: 'worker.stop', payload: { requestId: `${run}-stop-stale`, taskId, expectedFence: stoppable2.expectedFence, expectedStateVersion: stoppable.expectedStateVersion, reason: 'stale state version probe' } })
record('worker.stop with stale stateVersion -> 409 CONFLICT', staleStop.status === 409 && staleStop.body?.code === 'CONFLICT', staleStop)
const stop = await request('POST', '/command', { command: 'worker.stop', payload: { requestId: `${run}-stop`, taskId, expectedFence: stoppable2.expectedFence, expectedStateVersion: stoppable2.expectedStateVersion, reason: 'closeout stop probe' } })
record('worker.stop on hub-only task -> honest 409 BLOCKED', stop.status === 409 && stop.body?.code === 'BLOCKED', stop)

// 8. Restart the bridge host is exercised separately (restart-host.mjs);
// here we assert the journal is intact and receipts recorded.
const journal = fs.readFileSync(`${root}/bridge-home/events.jsonl`, 'utf8')
record('journal has goal accepted', journal.includes('axio.goal.accepted'), null)
record('journal has dispatched event', journal.includes('axio.task.dispatched'), null)
record('journal has command receipts', journal.includes('axio.command.accepted') && journal.includes('axio.command.completed'), null)
record('journal has gate events', journal.includes('axio.dispatch.paused') && journal.includes('axio.dispatch.resumed'), null)

fs.writeFileSync(`${root}/e2e-results.json`, JSON.stringify({ at: new Date().toISOString(), results }, null, 2))
const failed = results.filter((r) => !r.ok)
console.log(`\nTOTAL: ${results.length} checks, ${failed.length} failed`)
process.exit(failed.length ? 1 : 0)
