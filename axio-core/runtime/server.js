// axio-core/runtime/server.js — Pha 3b: local HTTP/SSE daemon cho axio-core standalone.
// CHỈ import axio-core/index.js + node builtins (boundary gate: axio-core/test/boundary.test.js).
// Bind 127.0.0.1; auth Bearer fail-closed (timingSafeEqual trên SHA-256 để bất biến độ dài);
// graceful shutdown dọn 100% timer/SSE listener (0 timer leak).
import http from 'node:http'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ContextFs, createHttpProvider, runLoop } from '../index.js'

export const SERVER_VERSION = 'axio-core-runtime-1.0.0-rc2'
const PING_INTERVAL_MS = 15_000
const SSE_POLL_MS = 150

function safeEqual(a, b) {
  const ha = createHash('sha256').update(String(a)).digest()
  const hb = createHash('sha256').update(String(b ?? '')).digest()
  return timingSafeEqual(ha, hb)
}

/** Validate POST /runs payload fail-closed; trả { ok: true, value } hoặc { ok: false, code, message }. */
function validateRunPayload(body) {
  const prompt = body?.prompt
  if (typeof prompt !== 'string' || prompt.length === 0) return { ok: false, code: 'invalid-prompt', message: 'prompt bắt buộc là chuỗi không rỗng' }
  const mode = body?.mode ?? 'direct'
  if (mode !== 'direct' && mode !== 'orchestrated') return { ok: false, code: 'invalid-mode', message: `mode phải là 'direct' | 'orchestrated', nhận ${JSON.stringify(mode)}` }
  const rawCwd = body?.cwd
  if (typeof rawCwd !== 'string' || rawCwd.length === 0) return { ok: false, code: 'invalid-cwd', message: 'cwd bắt buộc là đường dẫn tuyệt đối tồn tại' }
  const cwd = resolve(rawCwd)
  if (!existsSync(cwd) || !statSync(cwd).isDirectory()) return { ok: false, code: 'invalid-cwd', message: `cwd không tồn tại/không phải thư mục: ${cwd}` }
  const memoKey = body?.memoKey
  if (memoKey !== undefined && (typeof memoKey !== 'string' || memoKey.length === 0)) return { ok: false, code: 'invalid-memo-key', message: 'memoKey phải là chuỗi không rỗng' }
  const maxTurns = body?.maxTurns ?? 25
  if (!Number.isInteger(maxTurns) || maxTurns < 1 || maxTurns > 25) return { ok: false, code: 'invalid-max-turns', message: 'maxTurns phải là số nguyên 1..25' }
  const requestTimeoutMs = body?.requestTimeoutMs
  if (requestTimeoutMs !== undefined && (!Number.isInteger(requestTimeoutMs) || requestTimeoutMs <= 0)) return { ok: false, code: 'invalid-request-timeout', message: 'requestTimeoutMs phải là số nguyên dương ms' }
  return { ok: true, value: { prompt, mode, cwd, memoKey, maxTurns, requestTimeoutMs } }
}

/** API key runtime: ưu tiên AXIO_CORE_API_KEY, fallback NENE_KEY_NVIDIA (tương thích ngược). */
export function resolveApiKey(env = process.env) {
  return env.AXIO_CORE_API_KEY || env.NENE_KEY_NVIDIA
}

/**
 * Tạo daemon HTTP/SSE. cfg: { token?, provider?, cwd?, maxTimeoutMs?, maxPlanWakes?, log? }.
 * token thiếu ⇒ sinh ngẫu nhiên; provider thiếu ⇒ NIM từ env (createHttpProvider).
 * Trả { server, port, token, close(): Promise<void>, runs: Map }.
 */
export function createAxioCoreServer(cfg = {}) {
  const token = cfg.token ?? randomBytes(24).toString('hex')
  const defaultCwd = typeof cfg.cwd === 'string' && cfg.cwd ? resolve(cfg.cwd) : null
  const uiHtmlPath = join(dirname(fileURLToPath(import.meta.url)), '..', 'ui', 'index.html')
  const provider = cfg.provider ?? createHttpProvider({
    baseUrl: process.env.AXIO_CORE_BASE_URL ?? 'https://integrate.api.nvidia.com/v1',
    apiKey: resolveApiKey(),
    model: process.env.AXIO_CORE_MODEL ?? 'z-ai/glm-5.3-flash',
    requestTimeoutMs: cfg.requestTimeoutMs,
  })
  const runs = new Map()
  const idempotency = new Map()
  const log = cfg.log ?? (() => {})
  let server = null
  const sseClients = new Set() // { res, runId, sent, ping }

  function bearerOf(req) {
    const header = req.headers.authorization ?? ''
    return header.startsWith('Bearer ') ? header.slice(7) : null
  }

  function recordView(record) {
    return { runId: record.runId, idempotencyKey: record.idempotencyKey ?? null, status: record.status, cancelled: record.cancelled === true, result: record.result, events: record.events }
  }

  async function handleRun(record, body) {
    const ctxFs = ContextFs.forRun(body.cwd, record.runId)
    try {
      const res = await runLoop({
        provider, prompt: body.prompt, cwd: body.cwd, ctxFs, runId: record.runId, runRoot: body.cwd,
        emit: (type, payload) => record.events.push({ ts: Date.now(), type, ...(payload ?? {}) }),
        ...(body.memoKey ? { memoKey: body.memoKey } : {}),
        requireExecution: body.mode === 'orchestrated',
        ...(Number.isInteger(body.maxTurns) ? { maxTurns: body.maxTurns } : {}),
        ...(cfg.maxTimeoutMs !== undefined ? { maxTimeoutMs: cfg.maxTimeoutMs } : {}),
        ...(cfg.maxPlanWakes !== undefined ? { maxPlanWakes: cfg.maxPlanWakes } : {}),
        signal: record.controller.signal,
      })
      record.result = {
        status: res.status, reason: res.reason ?? null, output: res.output ?? null, stats: res.stats, refs: res.refs,
        ...(res.error ? { error: res.error } : {}),
        ...(res.reason === 'provider-timeout' ? { requestTimeoutMs: res.requestTimeoutMs, elapsedMs: res.elapsedMs } : {}),
      }
      record.status = res.status === 'done' ? 'done' : `blocked:${res.reason ?? 'unknown'}`
    } catch (error) {
      const isTimeout = error?.code === 'provider-timeout'
      record.result = { status: 'blocked', reason: isTimeout ? 'provider-timeout' : 'executor-error', error: String(error?.message ?? error).slice(0, 300), ...(isTimeout ? { requestTimeoutMs: error.requestTimeoutMs, elapsedMs: error.elapsedMs } : {}) }
      record.status = isTimeout ? 'blocked:provider-timeout' : 'blocked:executor-error'
    }
    record.controller = null
    log(`run ${record.runId} finished: ${record.status}`)
  }

  function readBody(req) {
    return new Promise((resolveBody, rejectBody) => {
      let raw = ''
      req.on('data', (chunk) => { raw += chunk; if (raw.length > 1_000_000) { rejectBody(new Error('body quá lớn')); req.destroy() } })
      req.on('end', () => resolveBody(raw))
      req.on('error', rejectBody)
    })
  }

  function json(res, code, payload) {
    res.writeHead(code, { 'content-type': 'application/json' })
    res.end(JSON.stringify(payload))
  }

  function startSse(res, record) {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' })
    const client = { res, runId: record.runId, sent: 0, ping: null }
    const flush = () => {
      while (client.sent < record.events.length) {
        res.write(`data: ${JSON.stringify(record.events[client.sent])}\n\n`)
        client.sent += 1
      }
      if (record.status !== 'running') {
        res.write(`event: done\ndata: ${JSON.stringify({ runId: record.runId, status: record.status })}\n\n`)
        res.end()
        clearInterval(client.ping)
        sseClients.delete(client)
      }
    }
    client.ping = setInterval(() => res.write(': ping\n\n'), PING_INTERVAL_MS)
    sseClients.add(client)
    res.on('close', () => { clearInterval(client.ping); sseClients.delete(client) }) // 0 timer/listener leak khi client ngắt
    flush()
    const poll = setInterval(flush, SSE_POLL_MS)
    client.poll = poll
    res.on('close', () => clearInterval(poll))
  }

  async function route(req, res) {
    // Chống URL-authority confusion: path bắt đầu '//' khiến new URL() hiểu là authority-relative
    // (pathname dính về '/') — reject 400 trước mọi nhánh (GET / mở công khai nhưng không mở rộng).
    if ((req.url ?? '').startsWith('//')) return json(res, 400, { error: 'malformed path', code: 'bad-path' })
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    const parts = url.pathname.split('/').filter(Boolean)
    // GET / (v1.1): static UI shell — KHÔNG auth (HTML tĩnh, 0 token/secret/run data nhúng);
    // mọi endpoint dữ liệu/điều khiển phía dưới vẫn khóa Bearer fail-closed.
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/ui')) {
      try {
        const html = readFileSync(uiHtmlPath)
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })
        return res.end(html)
      } catch {
        return json(res, 404, { error: 'ui/index.html không tìm thấy — axio-core bị đóng gói thiếu ui/', code: 'ui-missing' })
      }
    }
    if (!safeEqual(token, bearerOf(req))) return json(res, 401, { error: 'unauthorized', code: 'unauthorized' })

    if (req.method === 'GET' && url.pathname === '/health') {
      return json(res, 200, { ok: true, version: SERVER_VERSION, runsRunning: [...runs.values()].filter((r) => r.status === 'running').length, runsTotal: runs.size, defaultCwd })
    }

    // GET /plans?cwd=<dir> (v1.1): kho SavedPlan HarnessMM đã memoize tại cwd — auth bắt buộc.
    if (req.method === 'GET' && url.pathname === '/plans') {
      const rawCwd = url.searchParams.get('cwd')
      if (typeof rawCwd !== 'string' || rawCwd.length === 0) return json(res, 422, { error: 'thiếu query ?cwd=<dir>', code: 'invalid-cwd' })
      const plansRoot = resolve(rawCwd, '.axio', 'plans')
      if (!existsSync(plansRoot) || !statSync(plansRoot).isDirectory()) return json(res, 200, { cwd: plansRoot, plans: [] })
      const plans = readdirSync(plansRoot).filter((f) => f.endsWith('.json')).map((f) => {
        const full = join(plansRoot, f)
        let parsed = {}
        try { parsed = JSON.parse(readFileSync(full, 'utf8')) } catch { /* file hỏng — trả rỗng các field */ }
        return {
          memoKey: f.replace(/\.json$/, ''),
          stepCount: Array.isArray(parsed.steps) ? parsed.steps.length : null,
          updatedAt: statSync(full).mtime.toISOString(),
          steps: Array.isArray(parsed.steps) ? parsed.steps.map((s) => ({ id: s?.id ?? null, cmd: typeof s?.cmd === 'string' ? s.cmd : null, check: s?.check ?? null })) : [],
        }
      }).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      return json(res, 200, { cwd: plansRoot, plans })
    }

    if (req.method === 'POST' && url.pathname === '/runs') {
      const body = await readBody(req).then((raw) => JSON.parse(raw || '{}')).catch(() => null)
      if (body === null) return json(res, 422, { error: 'body không phải JSON hợp lệ', code: 'invalid-body' })
      const v = validateRunPayload(body)
      if (!v.ok) return json(res, 422, { error: v.message, code: v.code })
      const idemKey = req.headers['idempotency-key']
      if (typeof idemKey === 'string' && idemKey.length > 0 && idempotency.has(idemKey)) {
        return json(res, 200, { ...recordView(runs.get(idempotency.get(idemKey))), replayed: true })
      }
      const runId = `run-${Date.now()}-${randomBytes(4).toString('hex')}`
      const record = { runId, status: 'running', cancelled: false, result: null, events: [], controller: new AbortController(), idempotencyKey: typeof idemKey === 'string' ? idemKey : null }
      runs.set(runId, record)
      if (record.idempotencyKey) idempotency.set(record.idempotencyKey, runId)
      void handleRun(record, v.value).catch(() => {})
      return json(res, 202, recordView(record))
    }

    if (parts[0] === 'runs' && parts.length >= 2 && runs.has(parts[1])) {
      const record = runs.get(parts[1])
      if (req.method === 'GET' && parts.length === 2) return json(res, 200, recordView(record))
      if (req.method === 'GET' && parts[2] === 'events') return startSse(res, record)
      if (req.method === 'POST' && parts[2] === 'cancel') {
        if (record.status === 'running') {
          record.cancelled = true
          record.controller?.abort() // runLoop thấy ở biên turn/tool-call kế ⇒ blocked 'cancelled'
        }
        return json(res, 200, { runId: record.runId, cancelled: record.cancelled, status: record.status })
      }
    }
    return json(res, 404, { error: `không tìm thấy ${req.method} ${url.pathname}`, code: 'not-found' })
  }

  server = http.createServer((req, res) => { route(req, res).catch((error) => json(res, 500, { error: String(error?.message ?? error).slice(0, 300), code: 'internal' })) })
  const close = () => new Promise((resolveClose) => {
    for (const client of sseClients) { clearInterval(client.ping); clearInterval(client.poll); try { client.res.end() } catch { /* client đã ngắt */ } }
    sseClients.clear()
    for (const record of runs.values()) { if (record.status === 'running') { record.cancelled = true; record.controller?.abort() } }
    // Ép đóng mọi keep-alive connection còn mở (fetch agent giữ socket) — shutdown không chờ.
    server.closeAllConnections?.()
    server.close(() => resolveClose())
  })
  return { server, token, runs, close }
}

/** Khởi động daemon bind 127.0.0.1 (port 0 = động). Trả { server, port, token, close }. */
export function startAxioCoreServer(cfg = {}) {
  const handle = createAxioCoreServer(cfg)
  return new Promise((resolveStart, rejectStart) => {
    handle.server.once('error', rejectStart)
    handle.server.listen(cfg.port ?? 0, '127.0.0.1', () => {
      const { port } = handle.server.address()
      resolveStart({ ...handle, port })
    })
  })
}
