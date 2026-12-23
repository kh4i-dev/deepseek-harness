// http-server.js — Bridge HTTP server trên `node:http` CHUẨN (GATE 2, thay mini-HTTP).
//
// Lý do chuyển (JEV-R-004 Hardening mục 4 + GATE 2 đề bài): GATE 1.5 đã chứng minh
// `node:http` hoạt động trong process plugin profile `jev` (probe 2/2 boot — README
// §3.1), còn mini-HTTP trên node:net có giới hạn đã đo (1 request/connection, không
// chunked, không server-side timeout) — không đủ làm transport production.
//
// Tính năng GATE 2 (đề bài mục 6):
//   - Concurrency: node:http xử lý N connection song song nguyên bản (test ≥5).
//   - Server-side timeout, ĐO THẬT trên Node 24.22.1:
//       (a) handler timeout (AXIO_HTTP_HANDLER_TIMEOUT_MS) → 504 — server tự trả,
//           client không phải tự cut;
//       (b) connection watchdog inactivity (AXIO_HTTP_CONN_TIMEOUT_MS, mặc định
//           30s) — socket idle (kể cả stall giữa headers) bị server destroy.
//           LÝ DO KHÔNG dùng server.headersTimeout/requestTimeout: đo thật (probe
//           scratch `probe-timeout.mjs`, Node 24.22.1) hai knob này KHÔNG cắt
//           socket dở headers (300ms/800ms đặt rồi vẫn NOT-CLOSED sau 3s) —
//           chúng chỉ áp dụng sau khi request hoàn chỉnh; `connectionTimeout`
//           chưa tồn tại ở Node này (undefined). socket.setTimeout là cơ chế
//           inactivity thật, đo được.
//       (c) keep-alive idle: server.keepAliveTimeout (AXIO_HTTP_KEEPALIVE_TIMEOUT_MS).
//   - Error handling: handler throw ⇒ 500 JSON; body quá giới hạn ⇒ 413.
//
// GATE 3.5 (JEV-R-007 — Connection & Runtime Hardening):
//   - BỎ `access-control-allow-origin: '*'` (trap 23): wildcard CORS cho mọi trang
//     web ĐỌC chéo-origin phản hồi của bridge. Command endpoint không phát header
//     CORS nào — trình duyệt chéo-origin không đọc được; UI panel dùng route
//     same-origin trên webServer host (không đi server này).
//   - Auth gate (`o.auth` = { token, getWebOrigin } từ src/bridge-auth.js):
//     Host-loopback fence → sec-fetch-site fence → Origin fence → Bearer token.
//     KHÔNG auth ⇒ server KHÔNG bind (fail-closed — loopback không đồng nghĩa an toàn).
//   - OPTIONS vẫn trả 204 NHƯNG không kèm header CORS nào (preflight chéo-origin
//     sẽ bị trình duyệt chặn ngay sau đó).
//
// ROLLBACK: mini-HTTP (src/net-http.js) còn nguyên tại commit 424284e7 — xem
// README §"Rollback transport" để khôi phục từng bước. Bỏ auth: truyền
// `auth: null` chỉ dành cho unit test cục bộ — plugin thật LUÔN truyền auth.

import http from 'node:http'
import { checkCommandAuth } from './bridge-auth.js'

const DEFAULT_MAX_BODY = 1024 * 1024 // 1MB — body goal/verify không cần lớn hơn.

/**
 * @param {object} o
 * @param {number} o.port
 * @param {(ctx: { method: string, pathname: string, query: URLSearchParams, body: Buffer, headers: object }) => Promise<{ status: number, body: unknown }>} o.handler
 * @param {(line: string) => void} o.log
 * @param {number} [o.maxBodyBytes] — chặn body quá lớn (413) trước khi vào handler.
 * @param {number} [o.connTimeoutMs] — watchdog inactivity mức socket (destroy khi idle).
 * @param {number} [o.keepAliveTimeoutMs] — node:http server.keepAliveTimeout.
 * @param {number} [o.handlerTimeoutMs] — handler không trả trong hạn ⇒ 504 (server tự trả).
 * @param {number} [o.goalHandlerTimeoutMs] — budget riêng cho `/goal` + `/plan` (chạy AI
 *   Auto-Planner qua NIM, 16-30s+; lớn hơn `handlerTimeoutMs`) — cùng cơ chế 504.
 * @param {{ token: string, getWebOrigin: () => string|null }|null} [o.auth]
 *   — GATE 3.5: BẮT BUỘC khai báo tường minh cho bridge thật; bỏ sót (undefined)
 *   ⇒ lỗi ngay (fail-closed). `auth: null` là opt-out CHỈ cho unit test transport.
 */
export function createBridgeHttpServer({
  port,
  handler,
  log,
  auth,
  maxBodyBytes = Number(process.env.AXIO_HTTP_MAX_BODY ?? DEFAULT_MAX_BODY),
  connTimeoutMs = Number(process.env.AXIO_HTTP_CONN_TIMEOUT_MS ?? 30_000),
  keepAliveTimeoutMs = Number(process.env.AXIO_HTTP_KEEPALIVE_TIMEOUT_MS ?? 5_000),
  handlerTimeoutMs = Number(process.env.AXIO_HTTP_HANDLER_TIMEOUT_MS ?? 15_000),
  goalHandlerTimeoutMs = Number(process.env.AXIO_GOAL_HANDLER_TIMEOUT_MS ?? 120_000),
}) {
  if (auth === undefined) {
    throw new Error('http-server: missing auth — real bridge requires { token, getWebOrigin } (fail-closed; null only for unit test)')
  }
  const server = http.createServer((req, res) => {
    const chunks = []
    let bytes = 0
    let aborted = false
    req.on('error', () => { aborted = true })
    res.on('error', () => { /* client ngắt — bỏ qua */ })
    req.on('data', (c) => {
      if (aborted) return
      bytes += c.length
      if (bytes > maxBodyBytes) {
        aborted = true
        chunks.length = 0
        const payload = Buffer.from(JSON.stringify({ ok: false, error: `body exceeds ${maxBodyBytes} bytes` }), 'utf8')
        // Send the 413 now; keep draining so the client can read it, then end.
        const destroyTimer = setTimeout(() => { req.destroy() }, 2000)
        destroyTimer.unref()
        const clearDestroyTimer = () => clearTimeout(destroyTimer)
        if (!res.headersSent) {
          res.writeHead(413, { 'content-type': 'application/json', 'content-length': payload.length, 'connection': 'close' })
          res.write(payload)
        }
        req.once('end', () => {
          clearDestroyTimer()
          if (!res.writableEnded && !res.destroyed) res.end()
        })
        req.once('close', clearDestroyTimer)
        req.once('error', clearDestroyTimer)
        return
      }
      chunks.push(c)
    })
    req.on('end', () => {
      if (aborted) return
      // The request is complete: from here the handler limit (504) applies, not the idle limit.
      req.socket.setTimeout(0)
      const url = new URL(req.url ?? '/', 'http://127.0.0.1')
      const ctx = {
        method: req.method ?? 'GET',
        pathname: url.pathname,
        query: url.searchParams,
        body: Buffer.concat(chunks),
        headers: req.headers,
      }
      // GATE 3.5 auth gate — TRƯỚC handler. OPTIONS (preflight) trả 204 KHÔNG CORS.
      if (ctx.method === 'OPTIONS') {
        res.writeHead(204, { 'content-length': 0, 'connection': 'close' })
        res.end()
        return
      }
      if (auth) {
        const verdict = checkCommandAuth({ headers: ctx.headers, token: auth.token, getWebOrigin: auth.getWebOrigin })
        if (!verdict.ok) {
          log?.(`bridge http: TỪ CHỐI ${ctx.method} ${ctx.pathname} — ${verdict.rule}: ${verdict.reason}`)
          const payload = Buffer.from(JSON.stringify({ ok: false, error: verdict.reason, rule: verdict.rule }), 'utf8')
          res.writeHead(verdict.status, { 'content-type': 'application/json', 'content-length': payload.length, 'cache-control': 'no-store' })
          res.end(payload)
          return
        }
      }
      // Handler timeout: promise đua với timer — timer thắng ⇒ 504 và KHÔNG đụng
      // res nữa (handler muộn trả sẽ thấy res.writableEnded và tự bỏ qua).
      // Per-route budget: /goal + /plan chay AI Auto-Planner qua NIM (16-30s+)
      // nen dung budget rieng dai hon default 15s. Neu khong, timer 15s tra 504
      // truoc khi planner kip xong: ket qua admission (o ~20s) bi vut bo vi
      // `settled` da true - caller/UI khong bao gio nhan duoc goal.
      const handlerBudgetMs = ctx.pathname === '/goal' || ctx.pathname === '/plan' || ctx.pathname === '/chat'
        ? goalHandlerTimeoutMs
        : handlerTimeoutMs
      let settled = false
      const timer = setTimeout(() => {
        if (settled || res.writableEnded) return
        settled = true
        res.writeHead(504, { 'content-type': 'application/json', 'connection': 'close' })
        res.end(JSON.stringify({ ok: false, error: `handler timeout after ${handlerBudgetMs}ms` }))
      }, handlerBudgetMs)
      Promise.resolve()
        .then(() => handler(ctx))
        .then((result) => {
          clearTimeout(timer)
          if (settled || res.writableEnded || res.destroyed) return
          settled = true
          const status = result?.status ?? 200
          const payload = Buffer.from(JSON.stringify(result?.body ?? {}), 'utf8')
          // GATE 3.5: KHÔNG header CORS nào (trap 23 — wildcard '*' đã bỏ).
          res.writeHead(status, {
            'content-type': 'application/json',
            'content-length': payload.length,
            'cache-control': 'no-store',
          })
          res.end(payload)
        })
        .catch((error) => {
          clearTimeout(timer)
          if (settled || res.writableEnded || res.destroyed) return
          settled = true
          const payload = Buffer.from(JSON.stringify({ ok: false, error: String(error) }), 'utf8')
          res.writeHead(500, { 'content-type': 'application/json', 'content-length': payload.length })
          res.end(payload)
        })
    })
  })
  // Server-side timeout thật (đo được — xem header): watchdog inactivity mỗi
  // connection + keepAliveTimeout giữa các request trên connection keep-alive.
  // handlerTimeoutMs (504) đã gắn trong vòng xử lý request ở trên.
  server.keepAliveTimeout = keepAliveTimeoutMs
  if (connTimeoutMs > 0) server.on('connection', (socket) => socket.setTimeout(connTimeoutMs))
  // Handles both the idle limit above and the keep-alive limit. After synchronous work has blocked the
  // process, a timer can fire before a request that already arrived is read: read once, then decide.
  server.on('timeout', (socket) => {
    const { bytesRead, timeout } = socket
    setImmediate(() => {
      if (socket.destroyed) return
      if (socket.bytesRead !== bytesRead) {
        // Still the same limit means the request is not complete yet, so keep watching.
        if (socket.timeout === timeout) socket.setTimeout(timeout)
        return
      }
      log?.(`bridge http: closed a connection idle for ${timeout} ms`)
      socket.destroy()
    })
  })
  server.on('error', (error) => log?.(`bridge http server lỗi: ${String(error)}`))
  return server
}
