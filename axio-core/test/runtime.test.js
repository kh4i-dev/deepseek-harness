// Test Pha 3b runtime standalone (server.js + cli.js): chạy cô lập — port động 127.0.0.1,
// stub NIM-compatible provider qua HTTP local, thư mục tạm riêng từng test.
// Phủ: auth fail-closed, validation/idempotency 422, HTTP+SSE flow, cross-runId SavedPlan
// pre-hit (planHits===1, llmCalls===0), provider-timeout fail-closed, cancel sạch, CLI smoke.
import assert from 'node:assert/strict'
import http from 'node:http'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'

// v1.0.1 temp teardown hygiene: mọi mkdtemp tự đăng ký và được dọn sau suite
// (rmSync maxRetries:3 retryDelay:50 — chống EBUSY/EPERM khi Windows còn giữ handle).
import { mkdtempSync as mkTempRaw } from 'node:fs'
const TEMP_DIRS = []
const mkTempDir = (...args) => { const dir = mkTempRaw(...args); TEMP_DIRS.push(dir); return dir }
after(() => { for (const dir of TEMP_DIRS) { try { rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 }) } catch { /* handle còn mở trên Windows — temp-hygiene gate sẽ đo */ } } })
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { after, test } from 'node:test'
import { createHttpProvider } from '../src/provider.js'
import { startAxioCoreServer, resolveApiKey } from '../runtime/server.js'

const RUNTIME_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'runtime')
const AUTH = { authorization: 'Bearer test-token-123' }

/** Stub NIM-compatible: POST /chat/completions trả theo script (mỗi call 1 phần tử). */
async function startStubNim(script) {
  let i = 0
  const calls = []
  const authHeaders = []
  const server = http.createServer((req, res) => {
    if (req.url !== '/chat/completions') { res.writeHead(404); res.end(); return }
    authHeaders.push(req.headers.authorization ?? null)
    let raw = ''
    req.on('data', (c) => { raw += c })
    req.on('end', () => {
      calls.push(JSON.parse(raw))
      const step = script[Math.min(i, script.length - 1)]
      i += 1
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ choices: [{ message: { content: step.text ?? null, tool_calls: step.toolCalls ?? [] } }], usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } }))
    })
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return { server, port: server.address().port, calls, authHeaders, close: () => new Promise((r) => server.close(r)) }
}

const tc = (id, name, args) => ({ id, type: 'function', function: { name, arguments: JSON.stringify(args) } })
/** Poll a run until it has a result; a fixed sleep failed whenever the machine was slow to start its commands. */
async function finishedRun(port, runId) {
  const deadline = Date.now() + 20_000
  for (;;) {
    const view = await (await bearerFetch(port, `/runs/${runId}`)).json()
    if (view.result || Date.now() > deadline) return view
    await new Promise((r) => setTimeout(r, 50))
  }
}
const W = (s) => `node -e "require('fs').writeFileSync('${s}','ok')"`
const bearerFetch = (port, path, { method = 'GET', headers = {}, body } = {}) => fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { ...AUTH, ...headers }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(20_000) })

test('runtime auth fail-closed: thiếu/sai token ⇒ 401; đúng Bearer ⇒ 200', async () => {
  const handle = await startAxioCoreServer({ token: 'test-token-123', provider: { model: 'x', complete: async () => ({}) } })
  try {
    const none = await fetch(`http://127.0.0.1:${handle.port}/health`)
    assert.equal(none.status, 401)
    const wrong = await fetch(`http://127.0.0.1:${handle.port}/health`, { headers: { authorization: 'Bearer sai-roài' } })
    assert.equal(wrong.status, 401)
    const ok = await bearerFetch(handle.port, '/health')
    assert.equal(ok.status, 200)
    const health = await ok.json()
    assert.equal(health.ok, true)
    assert.ok(String(health.version).startsWith('axio-core-runtime-'))
  } finally { await handle.close() }
})

test('runtime validation 422 fail-closed + Idempotency-Key chống bắn trùng', async () => {
  const stub = await startStubNim([{ text: 'done' }])
  const handle = await startAxioCoreServer({ token: 'test-token-123', provider: createHttpProvider({ baseUrl: `http://127.0.0.1:${stub.port}`, apiKey: 'k', model: 'stub', requestTimeoutMs: 5000 }) })
  const cwd = mkTempDir(join(tmpdir(), 'axio-rt-valid-'))
  try {
    for (const [body, code] of [
      [{ prompt: '', mode: 'direct', cwd }, 'invalid-prompt'],
      [{ prompt: 'x', mode: 'hỏng', cwd }, 'invalid-mode'],
      [{ prompt: 'x', mode: 'direct', cwd: 'không-tồn-tại-xyz' }, 'invalid-cwd'],
      [{ prompt: 'x', mode: 'direct', cwd, requestTimeoutMs: -5 }, 'invalid-request-timeout'],
      [{ prompt: 'x', mode: 'direct', cwd, maxTurns: 99 }, 'invalid-max-turns'],
    ]) {
      const res = await bearerFetch(handle.port, '/runs', { method: 'POST', body })
      assert.equal(res.status, 422, `payload ${JSON.stringify(body).slice(0, 60)} phải 422`)
      const payload = await res.json()
      assert.equal(payload.code, code)
    }
    // Idempotency: cùng Idempotency-Key ⇒ cùng runId, không chạy trùng (stub chỉ được gọi 1 lần)
    const body = { prompt: 'nhiệm vụ idempotent', mode: 'direct', cwd }
    const r1 = await bearerFetch(handle.port, '/runs', { method: 'POST', headers: { 'idempotency-key': 'idem-1' }, body })
    assert.equal(r1.status, 202)
    const run1 = await r1.json()
    const r2 = await bearerFetch(handle.port, '/runs', { method: 'POST', headers: { 'idempotency-key': 'idem-1' }, body })
    const run2 = await r2.json()
    assert.equal(run2.replayed, true)
    assert.equal(run2.runId, run1.runId, 'cùng Idempotency-Key phải trả cùng runId')
    await new Promise((r) => setTimeout(r, 300))
    assert.ok(stub.calls.length >= 1 && stub.calls.length <= 1, `stub chỉ chạy 1 lần cho idempotency (thấy ${stub.calls.length})`)
  } finally { await handle.close(); await stub.close(); rmSync(cwd, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }) }
})

test('runtime HTTP + SSE flow: POST /runs direct ⇒ done + stats; SSE catch-up + dọn listener khi ngắt', async () => {
  const stub = await startStubNim([{ text: 'hoàn tất direct' }])
  const handle = await startAxioCoreServer({ token: 'test-token-123', provider: createHttpProvider({ baseUrl: `http://127.0.0.1:${stub.port}`, apiKey: 'k', model: 'stub', requestTimeoutMs: 5000 }) })
  const cwd = mkTempDir(join(tmpdir(), 'axio-rt-flow-'))
  try {
    const timersBefore = process.getActiveResourcesInfo().filter((r) => r === 'Timeout').length
    const create = await bearerFetch(handle.port, '/runs', { method: 'POST', body: { prompt: 'việc direct', mode: 'direct', cwd } })
    assert.equal(create.status, 202)
    const run = await create.json()
    assert.equal(run.status, 'running')
    // SSE: connect ngay — nhận catch-up + frame done
    const sse = await bearerFetch(handle.port, `/runs/${run.runId}/events`)
    assert.equal(sse.headers.get('content-type'), 'text/event-stream')
    const raw = await sse.text() // đọc tới khi server end (run done ⇒ frame event: done)
    assert.ok(raw.includes('data: '), 'SSE phải có catch-up event')
    assert.ok(raw.includes('event: done'), 'SSE phải kết thúc bằng frame done')

    const view = await (await bearerFetch(handle.port, `/runs/${run.runId}`)).json()
    assert.equal(view.result.status, 'done')
    assert.equal(view.result.output, 'hoàn tất direct')
    for (const k of ['llmCalls', 'skippedLlmCalls', 'planHits', 'tokensUsed', 'costUsd']) assert.ok(k in view.result.stats, `stats thiếu ${k}`)
    assert.ok(view.events.some((e) => e.type === 'loop.llm.turn'))
    // Client ngắt ⇒ 0 ping/poll timer sót
    await new Promise((r) => setTimeout(r, 300))
    const timersAfter = process.getActiveResourcesInfo().filter((r) => r === 'Timeout').length
    assert.ok(timersAfter <= timersBefore, `timer leak sau SSE close (before=${timersBefore}, after=${timersAfter})`)
  } finally { await handle.close(); await stub.close(); rmSync(cwd, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }) }
})

test('runtime cross-runId SavedPlan pre-hit: Run 2 qua daemon ⇒ planHits===1, llmCalls===0', async () => {
  const stub = await startStubNim([
    { toolCalls: [tc('c1', 'run_plan', { planId: 'rt-plan', memoKey: 'rt-k1', steps: [
      { id: 's1', cmd: W('a.txt'), check: { type: 'exit0' } },
      { id: 's2', cmd: W('b.txt'), check: { type: 'exit0' } },
    ] })] },
    { text: 'lượt 1 xong' },
  ])
  const handle = await startAxioCoreServer({ token: 'test-token-123', provider: createHttpProvider({ baseUrl: `http://127.0.0.1:${stub.port}`, apiKey: 'k', model: 'stub', requestTimeoutMs: 10_000 }) })
  const cwd = mkTempDir(join(tmpdir(), 'axio-rt-memo-'))
  try {
    const r1 = await (await bearerFetch(handle.port, '/runs', { method: 'POST', body: { prompt: 'lượt 1', mode: 'orchestrated', cwd, memoKey: 'rt-k1', maxTurns: 6 } })).json()
    const view1 = await finishedRun(handle.port, r1.runId)
    assert.equal(view1.result.status, 'done', `lượt 1 phải done: ${JSON.stringify(view1.result).slice(0, 200)}`)
    assert.equal(view1.result.stats.planHits, 0)
    assert.ok(existsSync(join(cwd, '.axio', 'plans', 'rt-k1.json')), 'lượt 1 phải auto-save SavedPlan kho chung')
    // Run 2: runId MỚI (không idempotency key), cùng memoKey ⇒ pre-hit 0 LLM
    const r2 = await (await bearerFetch(handle.port, '/runs', { method: 'POST', body: { prompt: 'lượt 2 pre-hit', mode: 'orchestrated', cwd, memoKey: 'rt-k1', maxTurns: 6 } })).json()
    assert.notEqual(r2.runId, r1.runId, '2 lượt phải là 2 runId khác nhau')
    const view2 = await finishedRun(handle.port, r2.runId)
    assert.equal(view2.result.status, 'done')
    assert.equal(view2.result.stats.planHits, 1, `planHits phải === 1: ${JSON.stringify(view2.result.stats)}`)
    assert.equal(view2.result.stats.llmCalls, 0, `llmCalls phải === 0 (pre-hit): ${JSON.stringify(view2.result.stats)}`)
    assert.equal(view2.result.stats.skippedLlmCalls, 1)
    assert.ok(existsSync(join(cwd, 'a.txt')) && existsSync(join(cwd, 'b.txt')), 'steps re-verify thật')
  } finally { await handle.close(); await stub.close(); rmSync(cwd, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }) }
})

test('runtime provider timeout + cancel: stall ⇒ blocked provider-timeout; cancel ⇒ blocked cancelled, 0 leak', async () => {
  // (a) Provider stall (server giữ kết nối, không respond) + requestTimeoutMs nhỏ ⇒ provider-timeout
  const holding = http.createServer(() => { /* cố tình không respond */ })
  holding.listen(0, '127.0.0.1')
  await once(holding, 'listening')
  const handleHold = await startAxioCoreServer({ token: 'test-token-123', provider: createHttpProvider({ baseUrl: `http://127.0.0.1:${holding.address().port}`, apiKey: 'k', model: 'stub', requestTimeoutMs: 200 }) })
  const cwd1 = mkTempDir(join(tmpdir(), 'axio-rt-timeout-'))
  try {
    const run = await (await bearerFetch(handleHold.port, '/runs', { method: 'POST', body: { prompt: 'stall', mode: 'direct', cwd: cwd1 } })).json()
    await new Promise((r) => setTimeout(r, 600))
    const view = await (await bearerFetch(handleHold.port, `/runs/${run.runId}`)).json()
    assert.equal(view.status, 'blocked:provider-timeout')
    assert.equal(view.result.reason, 'provider-timeout')
    assert.equal(view.result.requestTimeoutMs, 200)
  } finally { await handleHold.close(); rmSync(cwd1, { recursive: true, force: true }) }
  await new Promise((r) => holding.close(r))
  // (b) Cancel: run đang exec 2s ⇒ POST cancel ⇒ run kết thúc blocked 'cancelled' (không LLM thừa)
  const stub = await startStubNim([{ toolCalls: [tc('c1', 'exec', { cmd: 'node -e "setTimeout(()=>{},2000)"', timeoutMs: 8000 })] }, { text: 'KHÔNG ĐƯỢC GỌI TIẾP' }])
  const handle = await startAxioCoreServer({ token: 'test-token-123', provider: createHttpProvider({ baseUrl: `http://127.0.0.1:${stub.port}`, apiKey: 'k', model: 'stub', requestTimeoutMs: 10_000 }) })
  const cwd2 = mkTempDir(join(tmpdir(), 'axio-rt-cancel-'))
  try {
    const timersBefore = process.getActiveResourcesInfo().filter((r) => r === 'Timeout').length
    const run = await (await bearerFetch(handle.port, '/runs', { method: 'POST', body: { prompt: 'cancel probe', mode: 'direct', cwd: cwd2 } })).json()
    await new Promise((r) => setTimeout(r, 300))
    const cancel = await bearerFetch(handle.port, `/runs/${run.runId}/cancel`, { method: 'POST' })
    assert.equal(cancel.status, 200)
    assert.equal((await cancel.json()).cancelled, true)
    await new Promise((r) => setTimeout(r, 2500)) // đợi exec hiện tại thoát ⇒ runLoop thấy signal
    const view = await (await bearerFetch(handle.port, `/runs/${run.runId}`)).json()
    assert.equal(view.status, 'blocked:cancelled', `status=${view.status}`)
    assert.equal(view.result.reason, 'cancelled')
    assert.equal(stub.calls.length, 1, 'cancel phải chặn LLM call tiếp theo')
    await new Promise((r) => setTimeout(r, 200))
    const timersAfter = process.getActiveResourcesInfo().filter((r) => r === 'Timeout').length
    assert.ok(timersAfter <= timersBefore, `timer leak sau cancel (before=${timersBefore}, after=${timersAfter})`)
  } finally { await handle.close(); await stub.close(); rmSync(cwd2, { recursive: true, force: true }) }
})

test('runtime CLI smoke: status + run (stub NIM qua env) — exit code & JSON chuẩn', async () => {
  const cliPath = join(RUNTIME_DIR, 'cli.js')
  const stub = await startStubNim([{ text: 'cli direct ok' }])
  const cwd = mkTempDir(join(tmpdir(), 'axio-rt-cli-'))
  writeFileSync(join(cwd, 'seed.txt'), 'x')
  try {
    // status: đọc .axio/ của cwd (chưa có run) ⇒ JSON runs=[] + savedPlans=[]
    const st = spawn(process.execPath, [cliPath, 'status', '--run-dir', cwd], { stdio: ['ignore', 'pipe', 'pipe'] })
    const stOut = JSON.parse(await new Promise((resolve, reject) => {
      let raw = ''
      st.stdout.on('data', (d) => { raw += d })
      st.on('exit', (code) => { if (code === 0) resolve(raw); else reject(new Error(`status exit ${code}`)) })
      st.on('error', reject)
    }))
    assert.deepEqual(stOut.runs, [])
    assert.deepEqual(stOut.savedPlans, [])
    // run direct qua stub NIM (env trỏ AXIO_CORE_BASE_URL về stub) ⇒ exit 0 + JSON status done
    const child = spawn(process.execPath, [cliPath, 'run', '--mode', 'direct', '--cwd', cwd, '--prompt', 'việc CLI'], {
      env: { ...process.env, NENE_KEY_NVIDIA: 'k', AXIO_CORE_BASE_URL: `http://127.0.0.1:${stub.port}`, AXIO_PROVIDER_TIMEOUT_MS: '8000' },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let raw = ''
    child.stdout.on('data', (d) => { raw += d })
    const code = await new Promise((resolve, reject) => { child.on('exit', (c) => resolve(c)); child.on('error', reject) })
    assert.equal(code, 0, `CLI run phải exit 0; stdout=${raw.slice(0, 200)}`)
    const parsed = JSON.parse(raw.trim().split('\n').at(-1))
    assert.equal(parsed.status, 'done')
    assert.equal(parsed.output, 'cli direct ok')
    // usage sai ⇒ exit 2
    const bad = spawn(process.execPath, [cliPath, 'không-có-lệnh-này'], { stdio: ['ignore', 'pipe', 'pipe'] })
    const badCode = await new Promise((resolve) => bad.on('exit', (c) => resolve(c)))
    assert.equal(badCode, 2)
  } finally { await stub.close(); rmSync(cwd, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }) }
})


test('runtime provider key: AXIO_CORE_API_KEY ưu tiên NENE_KEY_NVIDIA (cli run + daemon)', async () => {
  const cliPath = join(RUNTIME_DIR, 'cli.js')
  const stub = await startStubNim([{ text: 'key ok' }])
  const cwd = mkTempDir(join(tmpdir(), 'axio-rt-key-'))
  const env = {
    ...process.env,
    AXIO_CORE_BASE_URL: `http://127.0.0.1:${stub.port}`,
    AXIO_CORE_MODEL: 'stub',
    AXIO_CORE_API_KEY: 'axio-preferred',
    NENE_KEY_NVIDIA: 'nene-legacy',
    AXIO_PROVIDER_TIMEOUT_MS: '8000',
  }
  const waitUntil = async (predicate, timeoutMs) => {
    const deadline = Date.now() + timeoutMs
    while (!predicate()) {
      if (Date.now() > deadline) return false
      await new Promise((r) => setTimeout(r, 25))
    }
    return true
  }
  try {
    // (a) cli.js run — provider dựng trong cli.js
    const runChild = spawn(process.execPath, [cliPath, 'run', '--mode', 'direct', '--cwd', cwd, '--prompt', 'key probe'], { env, stdio: ['ignore', 'pipe', 'ignore'] })
    let runOut = ''
    runChild.stdout.on('data', (d) => { runOut += d })
    const runCode = await new Promise((resolve, reject) => { runChild.on('exit', (c) => resolve(c)); runChild.on('error', reject) })
    assert.equal(runCode, 0, `cli run phải exit 0; stdout=${runOut.slice(0, 200)}`)
    assert.equal(stub.authHeaders[0], 'Bearer axio-preferred', 'cli.js run phải dùng AXIO_CORE_API_KEY')
    // (b) daemon ui — provider dựng trong server.js
    const daemon = spawn(process.execPath, [cliPath, 'ui', '--port', '0', '--cwd', cwd, '--stdin-shutdown'], { env, stdio: ['pipe', 'pipe', 'ignore'] })
    try {
      const boot = await new Promise((resolve, reject) => {
        let raw = ''
        daemon.stdout.on('data', (d) => {
          raw += d
          try { resolve(JSON.parse(raw.trim().split('\n').at(-1))) } catch { /* chờ JSON đầy đủ */ }
        })
        daemon.on('exit', (code) => reject(new Error(`ui thoát sớm code=${code}: ${raw.slice(0, 200)}`)))
        setTimeout(() => reject(new Error(`ui không in boot JSON: ${raw.slice(0, 200)}`)), 8000).unref()
      })
      const created = await fetch(`http://127.0.0.1:${boot.port}/runs`, {
        method: 'POST',
        headers: { authorization: `Bearer ${boot.token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ prompt: 'key probe', mode: 'direct', cwd }),
      })
      assert.equal(created.status, 202)
      assert.ok(await waitUntil(() => stub.authHeaders.length >= 2, 8000), 'daemon phải gọi provider')
      assert.equal(stub.authHeaders[1], 'Bearer axio-preferred', 'daemon phải dùng AXIO_CORE_API_KEY')
    } finally {
      daemon.stdin.end()
      if (daemon.exitCode === null && daemon.signalCode === null) await new Promise((resolve) => daemon.on('exit', resolve))
    }
    // (c) tương thích ngược: chỉ NENE_KEY_NVIDIA ⇒ vẫn dùng key đó
    assert.equal(resolveApiKey({ AXIO_CORE_API_KEY: '', NENE_KEY_NVIDIA: 'nene-legacy' }), 'nene-legacy')
    assert.equal(resolveApiKey({ AXIO_CORE_API_KEY: 'axio-preferred', NENE_KEY_NVIDIA: 'nene-legacy' }), 'axio-preferred')
  } finally { await stub.close(); rmSync(cwd, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }) }
})


test('v1.1 GET /: static UI shell 200 text/html no-store — 0 token/secret nhúng', async () => {
  const handle = await startAxioCoreServer({ token: 'secret-token-abc', provider: { model: 'x', complete: async () => ({}) } })
  try {
    const res = await fetch(`http://127.0.0.1:${handle.port}/`)
    assert.equal(res.status, 200)
    assert.ok(res.headers.get('content-type').includes('text/html'))
    assert.equal(res.headers.get('cache-control'), 'no-store')
    const html = await res.text()
    assert.ok(html.includes('axio-core Web Console'), 'phải là shell console')
    assert.ok(!html.includes('secret-token-abc'), 'HTML KHÔNG được nhúng Bearer token')
    assert.ok(!html.includes('localStorage.'), 'HTML không dùng localStorage')
    assert.ok(!html.includes('http://') && !html.includes('https://'), 'HTML không URL internet')
    const noAuth = await fetch(`http://127.0.0.1:${handle.port}/runs`)
    assert.equal(noAuth.status, 401, 'endpoint dữ liệu vẫn khóa Bearer')
    // URL-authority confusion: '//' đầu path phải bị 400, không được rơi về GET / 200
    const smuggle = await fetch(`http://127.0.0.1:${handle.port}//health`)
    assert.equal(smuggle.status, 400, `'//health' phải 400 (bad-path)`)
  } finally { await handle.close() }
})

test('v1.1 GET /plans: 401 fail-closed; 422 thiếu cwd; 200 trả SavedPlan sau run orchestrated pass', async () => {
  const stub = await startStubNim([
    { toolCalls: [tc('c1', 'run_plan', { planId: 'plans-plan', memoKey: 'plans-k1', steps: [
      { id: 's1', cmd: W('p.txt'), check: { type: 'exit0' } },
    ] })] },
    { text: 'xong' },
  ])
  const handle = await startAxioCoreServer({ token: 'test-token-123', provider: createHttpProvider({ baseUrl: `http://127.0.0.1:${stub.port}`, apiKey: 'k', model: 'stub', requestTimeoutMs: 8000 }) })
  const cwd = mkTempDir(join(tmpdir(), 'axio-rt-plans-'))
  try {
    const noAuth = await fetch(`http://127.0.0.1:${handle.port}/plans?cwd=${encodeURIComponent(cwd)}`)
    assert.equal(noAuth.status, 401)
    const badCwd = await bearerFetch(handle.port, '/plans')
    assert.equal(badCwd.status, 422)
    const empty = await (await bearerFetch(handle.port, `/plans?cwd=${encodeURIComponent(cwd)}`)).json()
    assert.deepEqual(empty.plans, [])
    const run = await (await bearerFetch(handle.port, '/runs', { method: 'POST', body: { prompt: 'plans probe', mode: 'orchestrated', cwd, memoKey: 'plans-k1', maxTurns: 6 } })).json()
    await new Promise((r) => setTimeout(r, 300))
    const listed = await (await bearerFetch(handle.port, `/plans?cwd=${encodeURIComponent(cwd)}`)).json()
    assert.equal(listed.plans.length, 1)
    assert.equal(listed.plans[0].memoKey, 'plans-k1')
    assert.equal(listed.plans[0].stepCount, 1)
    assert.ok(Array.isArray(listed.plans[0].steps) && listed.plans[0].steps[0].id === 's1')
    assert.ok(listed.plans[0].updatedAt)
    const runView = await (await bearerFetch(handle.port, `/runs/${run.runId}`)).json()
    assert.equal(runView.result.status, 'done')
    const traversal = await bearerFetch(handle.port, `/plans?cwd=${encodeURIComponent(join(cwd, '..', '..', 'nonexistent-dir-xyz'))}`)
    assert.ok([200, 422].includes(traversal.status))
  } finally { await handle.close(); await stub.close(); rmSync(cwd, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }) }
})

test('v1.1 CLI ui smoke: spawn cli.js ui ⇒ URL+token stdout, GET / 200, SIGTERM exit 0 sạch', async () => {
  const cliPath = join(RUNTIME_DIR, 'cli.js')
  const cwd = mkTempDir(join(tmpdir(), 'axio-rt-ui-'))
  const child = spawn(process.execPath, [cliPath, 'ui', '--port', '0', '--token', 'ui-smoke-token', '--cwd', cwd, '--stdin-shutdown'], {
    env: { ...process.env, NENE_KEY_NVIDIA: 'k' },
    stdio: ['pipe', 'pipe', 'pipe'], // stdin pipe + --stdin-shutdown: parent điều khiển dừng sạch
  })
  try {
    const boot = await new Promise((resolve, reject) => {
      let raw = ''
      child.stdout.on('data', (d) => {
        raw += d
        try { resolve(JSON.parse(raw.trim().split('\n').at(-1))) } catch { /* chờ JSON đầy đủ */ }
      })
      child.on('exit', (code) => reject(new Error(`ui thoát sớm code=${code}: ${raw.slice(0, 200)}`)))
      setTimeout(() => reject(new Error(`ui không in boot JSON: ${raw.slice(0, 200)}`)), 8000).unref()
    })
    assert.ok(boot.url.endsWith('/'), `URL phải trỏ UI shell: ${boot.url}`)
    assert.ok(typeof boot.token === 'string' && boot.token.length > 0)
    assert.equal(boot.defaultCwd, cwd)
    const page = await fetch(boot.url)
    assert.equal(page.status, 200)
    assert.ok((await page.text()).includes('axio-core Web Console'))
    const data401 = await fetch(`http://127.0.0.1:${boot.port}/health`)
    assert.equal(data401.status, 401, 'endpoint dữ liệu vẫn khóa Bearer')
    const smuggle = await fetch(`${boot.url}/health`) // '//' path ⇒ bad-path 400, không rơi về GET /
    assert.equal(smuggle.status, 400)
    // Windows không phân phát SIGTERM của kill() — đóng stdin = lệnh dừng sạch (graceful, exit 0)
    child.stdin.end()
    const exitCode = await new Promise((resolve, reject) => {
      const guard = setTimeout(() => reject(new Error('ui không thoát sau stdin close')), 8000)
      guard.unref()
      child.on('exit', (c) => { clearTimeout(guard); resolve(c) })
    })
    assert.equal(exitCode, 0, `stdin close phải shutdown sạch exit 0, nhận ${exitCode}`)
  } finally { try { child.kill() } catch { /* đã thoát */ } rmSync(cwd, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }) }
})
