// net-http.test.js — GATE 1.5 mục 4: mini-HTTP trên node:net — đo THẬT concurrency,
// timeout, error handling, và GIỚI HẠN (1 request/connection, không chunked).
// Kết quả này là bằng chứng cho quyết định "KHÔNG dùng mini-HTTP làm transport
// production" (JEV-R-004 Hardening mục 4).

import test from 'node:test'
import assert from 'node:assert/strict'
import net from 'node:net'
import http from 'node:http'
import { createMiniHttpServer } from '../src/net-http.js'

/** Chọn port trống bằng cách listen 0 rồi đọc address. */
function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer()
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)) })
  })
}

/** Gửi thô 1 request HTTP/1.1 qua socket, đọc TOÀN BỘ response rồi đóng. */
function rawRequest(port, raw, { timeoutMs = 4000 } = {}) {
  return new Promise((resolve, reject) => {
    const socket = net.connect(port, '127.0.0.1')
    const chunks = []
    const timer = setTimeout(() => { socket.destroy(); reject(new Error(`client timeout ${timeoutMs}ms`)) }, timeoutMs)
    socket.on('data', (c) => chunks.push(c))
    socket.on('close', () => { clearTimeout(timer); resolve(Buffer.concat(chunks).toString('utf8')) })
    socket.on('error', (e) => { clearTimeout(timer); reject(e) })
    socket.write(raw)
  })
}

/** Request bằng http.client thật (để đo như một client chuẩn). */
function httpGet(port, pathname, { timeoutMs = 4000 } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port, path: pathname }, (res) => {
      const chunks = []
      res.on('data', (c) => chunks.push(c))
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8') }))
    })
    req.on('error', reject)
    req.setTimeout(timeoutMs, () => { req.destroy(new Error(`client timeout ${timeoutMs}ms`)) })
  })
}

test('mini-HTTP: 2 request SONG SONG (2 connection) → cả 2 trả đúng, không lẫn body', async () => {
  const port = await freePort()
  const server = createMiniHttpServer({
    port,
    log: () => {},
    handler: async ({ pathname }) => {
      await new Promise((r) => setTimeout(r, 80)) // giữ handler đủ lâu để 2 request chồng nhau
      return { status: 200, body: { echo: pathname } }
    },
  })
  server.listen(port, '127.0.0.1')
  await new Promise((r) => setTimeout(r, 60))

  const mk = (p) => rawRequest(port, `GET ${p} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`)
  const [a, b] = await Promise.all([mk('/one'), mk('/two')])
  assert.ok(a.includes('HTTP/1.1 200'), 'request 1 → 200')
  assert.ok(a.includes('"echo":"/one"') && !a.includes('/two'), 'response 1 mang body của request 1')
  assert.ok(b.includes('HTTP/1.1 200'), 'request 2 → 200')
  assert.ok(b.includes('"echo":"/two"') && !b.includes('/one'), 'response 2 mang body của request 2')
  server.close()
})

test('GIỚI HẠN: 2 request liên tiếp TRÊN CÙNG connection → request thứ 2 bị bỏ (1 request/connection)', async () => {
  const port = await freePort()
  let handled = 0
  const server = createMiniHttpServer({ port, log: () => {}, handler: async () => { handled += 1; return { status: 200, body: { n: handled } } } })
  server.listen(port, '127.0.0.1')
  await new Promise((r) => setTimeout(r, 60))

  const raw = 'GET /a HTTP/1.1\r\nHost: x\r\n\r\nGET /b HTTP/1.1\r\nHost: x\r\n\r\n'
  const res = await rawRequest(port, raw)
  assert.equal((res.match(/HTTP\/1\.1 200/g) ?? []).length, 1, 'chỉ MỘT response trên connection (không keep-alive)')
  assert.equal(handled, 1, 'handler chỉ chạy 1 lần cho connection pipelined')
  server.close()
})

test('GIỚI HẠN: không có server-side timeout — handler treo ⇒ client phải tự cut (đo bằng client timeout)', async () => {
  const port = await freePort()
  const server = createMiniHttpServer({
    port, log: () => {},
    handler: async () => new Promise(() => { /* không bao giờ resolve */ }),
  })
  server.listen(port, '127.0.0.1')
  await new Promise((r) => setTimeout(r, 60))

  await assert.rejects(
    () => rawRequest(port, 'GET /slow HTTP/1.1\r\nHost: x\r\n\r\n', { timeoutMs: 400 }),
    /client timeout 400ms/,
    'client tự cắt sau 400ms — server KHÔNG có timeout riêng (giới hạn đã tài liệu hoá)',
  )
  server.close()
})

test('error handling: handler throw ⇒ 500 + body JSON lỗi, connection vẫn đóng sạch', async () => {
  const port = await freePort()
  const server = createMiniHttpServer({
    port, log: () => {},
    handler: async () => { throw new Error('loi handler che thu') },
  })
  server.listen(port, '127.0.0.1')
  await new Promise((r) => setTimeout(r, 60))

  const res = await rawRequest(port, 'GET /boom HTTP/1.1\r\nHost: x\r\n\r\n')
  assert.ok(res.includes('HTTP/1.1 500'), 'trả 500')
  assert.ok(res.includes('loi handler che thu'), 'body mang thông điệp lỗi (JSON)')
  server.close()
})

test('POST body content-length parse đúng; query string parse đúng', async () => {
  const port = await freePort()
  let seen = null
  const server = createMiniHttpServer({
    port, log: () => {},
    handler: async (ctx) => { seen = { pathname: ctx.pathname, body: ctx.body.toString('utf8'), q: ctx.query.get('since') }; return { status: 200, body: { ok: true } } },
  })
  server.listen(port, '127.0.0.1')
  await new Promise((r) => setTimeout(r, 60))

  const body = JSON.stringify({ text: 'hello bridge' })
  const raw = `POST /goal?since=7 HTTP/1.1\r\nHost: x\r\ncontent-type: application/json\r\ncontent-length: ${Buffer.byteLength(body)}\r\n\r\n${body}`
  const res = await rawRequest(port, raw)
  assert.ok(res.includes('HTTP/1.1 200'))
  assert.equal(seen.pathname, '/goal')
  assert.equal(seen.q, '7')
  assert.deepEqual(JSON.parse(seen.body), { text: 'hello bridge' })
  server.close()
})

test('ĐỐI CHIẾU node:http THẬT trong cùng process test: cùng 2 request song song qua http.client (bằng chứng http hoạt động — hardening mục 4)', async () => {
  // Bằng chứng bổ sung cho root-cause http noop: trong process Node thường,
  // http.createServer hoạt động đầy đủ; mini-HTTP chỉ là phương án dự phòng.
  const port = await freePort()
  const server = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ via: 'node-http', path: req.url })) })
  await new Promise((r) => server.listen(port, '127.0.0.1', r))
  const [a, b] = await Promise.all([httpGet(port, '/x1'), httpGet(port, '/x2')])
  assert.equal(a.status, 200)
  assert.deepEqual(JSON.parse(a.body), { via: 'node-http', path: '/x1' })
  assert.deepEqual(JSON.parse(b.body), { via: 'node-http', path: '/x2' })
  server.close()
})
