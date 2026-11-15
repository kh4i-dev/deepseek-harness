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
// ROLLBACK: mini-HTTP (src/net-http.js) còn nguyên tại commit 424284e7 — xem
// README §"Rollback transport" để khôi phục từng bước.

import http from 'node:http'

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
 */
export function createBridgeHttpServer({
  port,
  handler,
  log,
  maxBodyBytes = Number(process.env.AXIO_HTTP_MAX_BODY ?? DEFAULT_MAX_BODY),
  connTimeoutMs = Number(process.env.AXIO_HTTP_CONN_TIMEOUT_MS ?? 30_000),
  keepAliveTimeoutMs = Number(process.env.AXIO_HTTP_KEEPALIVE_TIMEOUT_MS ?? 5_000),
  handlerTimeoutMs = Number(process.env.AXIO_HTTP_HANDLER_TIMEOUT_MS ?? 15_000),
}) {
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
        res.writeHead(413, { 'content-type': 'application/json', 'connection': 'close' })
        res.end(JSON.stringify({ ok: false, error: `body vượt ${maxBodyBytes} bytes` }))
        req.destroy()
        return
      }
      chunks.push(c)
    })
    req.on('end', () => {
      if (aborted) return
      const url = new URL(req.url ?? '/', 'http://127.0.0.1')
      const ctx = {
        method: req.method ?? 'GET',
        pathname: url.pathname,
        query: url.searchParams,
        body: Buffer.concat(chunks),
        headers: req.headers,
      }
      // Handler timeout: promise đua với timer — timer thắng ⇒ 504 và KHÔNG đụng
      // res nữa (handler muộn trả sẽ thấy res.writableEnded và tự bỏ qua).
      let settled = false
      const timer = setTimeout(() => {
        if (settled || res.writableEnded) return
        settled = true
        res.writeHead(504, { 'content-type': 'application/json', 'connection': 'close' })
        res.end(JSON.stringify({ ok: false, error: `handler timeout sau ${handlerTimeoutMs}ms` }))
      }, handlerTimeoutMs)
      Promise.resolve()
        .then(() => handler(ctx))
        .then((result) => {
          clearTimeout(timer)
          if (settled || res.writableEnded || res.destroyed) return
          settled = true
          const status = result?.status ?? 200
          const payload = Buffer.from(JSON.stringify(result?.body ?? {}), 'utf8')
          res.writeHead(status, {
            'content-type': 'application/json',
            'content-length': payload.length,
            'access-control-allow-origin': '*',
            'access-control-allow-methods': 'GET,POST,OPTIONS',
            'access-control-allow-headers': 'content-type',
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
  server.on('connection', (socket) => {
    if (connTimeoutMs > 0) {
      socket.setTimeout(connTimeoutMs)
      socket.on('timeout', () => {
        log?.(`bridge http: destroy connection idle quá ${connTimeoutMs}ms`)
        socket.destroy()
      })
    }
  })
  server.on('error', (error) => log?.(`bridge http server lỗi: ${String(error)}`))
  return server
}
