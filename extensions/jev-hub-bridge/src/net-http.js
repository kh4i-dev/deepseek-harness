// net-http.js — Mini HTTP/1.1 server trên node:net cho bridge.
//
// LÝ DO: trong process DSH web, `http.createServer().listen()` BỊ NOOP (observed
// 15/11: callback không chạy, socket không bind, không error event — probe trong
// bridge-home/plugin.log), trong khi `net.createServer().listen()` bind bình
// thường. Module `node:http` import qua loader của DSH bị thay thế/shim; `node:net`
// giữ nguyên bản. Bridge dùng net + parse HTTP/1.1 tối giản (request-line + headers
// + content-length body) — đủ cho GET/POST của UI slot và driver.
//
// Giới hạn (trung thực): hỗ trợ 1 request/connection (Connection: close), không
// chunked request, không keep-alive — đủ cho PoC GATE 1.

import net from 'node:net'

/**
 * @param {object} o
 * @param {number} o.port
 * @param {(ctx: { method: string, pathname: string, query: URLSearchParams, body: Buffer }) => Promise<{ status: number, body: unknown }>} handler
 * @param {(line: string) => void} log
 */
export function createMiniHttpServer({ port, handler, log }) {
  const server = net.createServer((socket) => {
    socket.on('error', () => { /* client ngắt — bỏ qua */ })
    let buffer = Buffer.alloc(0)
    let headerDone = false
    let requestLine = ''
    const headers = new Map()
    let pendingBodyBytes = 0
    let bodyChunks = []
    let bodyBytes = 0

    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk])
      if (!headerDone) {
        const idx = buffer.indexOf('\r\n\r\n')
        if (idx < 0) return
        const head = buffer.subarray(0, idx).toString('utf8')
        const rest = buffer.subarray(idx + 4)
        const lines = head.split('\r\n')
        requestLine = lines[0] ?? ''
        for (const line of lines.slice(1)) {
          const sep = line.indexOf(':')
          if (sep > 0) headers.set(line.slice(0, sep).trim().toLowerCase(), line.slice(sep + 1).trim())
        }
        pendingBodyBytes = Number(headers.get('content-length') ?? 0)
        headerDone = true
        buffer = rest
      }
      if (pendingBodyBytes > 0) {
        bodyChunks.push(buffer)
        bodyBytes += buffer.length
        buffer = Buffer.alloc(0)
        if (bodyBytes < pendingBodyBytes) return
      }
      const body = Buffer.concat(bodyChunks).subarray(0, pendingBodyBytes)
      const [method, target = '/'] = requestLine.split(' ')
      let pathname = target
      let query = new URLSearchParams()
      const qIdx = target.indexOf('?')
      if (qIdx >= 0) {
        pathname = target.slice(0, qIdx)
        query = new URLSearchParams(target.slice(qIdx + 1))
      }
      void Promise.resolve()
        .then(() => handler({ method: method ?? 'GET', pathname, query, body }))
        .then((result) => {
          const status = result.status ?? 200
          const text = `${status} ${status === 200 ? 'OK' : ''}`.trim()
          const payload = Buffer.from(JSON.stringify(result.body ?? {}), 'utf8')
          socket.write(`HTTP/1.1 ${text}\r\n`)
          socket.write(`content-type: application/json\r\n`)
          socket.write(`content-length: ${payload.length}\r\n`)
          socket.write('access-control-allow-origin: *\r\n')
          socket.write('access-control-allow-methods: GET,POST,OPTIONS\r\n')
          socket.write('access-control-allow-headers: content-type\r\n')
          socket.write('connection: close\r\n\r\n')
          socket.write(payload)
          socket.end()
        })
        .catch((error) => {
          const payload = Buffer.from(JSON.stringify({ ok: false, error: String(error) }), 'utf8')
          socket.write('HTTP/1.1 500 Internal Server Error\r\n')
          socket.write('content-type: application/json\r\n')
          socket.write(`content-length: ${payload.length}\r\n`)
          socket.write('connection: close\r\n\r\n')
          socket.write(payload)
          socket.end()
        })
    })
  })
  server.on('error', (error) => log(`mini-http server lỗi: ${String(error)}`))
  return server
}
