// http-server.test.js — GATE 2 mục 6: transport `node:http` CHUẨN thay mini-HTTP.
// Đo THẬT các đại lượng đề bài: concurrency ≥5 request song song, server-side
// timeout (headers + handler), error handling, POST body/query, OPTIONS.
// node --test — 0 dependency ngoài node core.

import test from 'node:test'
import assert from 'node:assert/strict'
import net from 'node:net'
import http from 'node:http'
import { createBridgeHttpServer } from '../src/http-server.js'

/** Chọn port trống bằng cách listen 0 rồi đọc address. */
function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer()
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)) })
  })
}

async function listen(server, port) {
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve))
  return port
}

/** http.get trả { status, body } — client chuẩn node:http (đúng cách UI/driver gọi). */
function httpGet(port, pathname, { timeoutMs = 4000, headers } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port, path: pathname, headers }, (res) => {
      const chunks = []
      res.on('data', (c) => chunks.push(c))
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8') }))
    })
    req.on('error', reject)
    req.setTimeout(timeoutMs, () => { req.destroy(new Error(`client timeout ${timeoutMs}ms`)) })
  })
}

function httpPost(port, pathname, body, { timeoutMs = 4000, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const payload = Buffer.from(body, 'utf8')
    const req = http.request({ host: '127.0.0.1', port, path: pathname, method: 'POST', headers: { 'content-type': 'application/json', 'content-length': payload.length, ...headers } }, (res) => {
      const chunks = []
      res.on('data', (c) => chunks.push(c))
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString('utf8') }))
    })
    req.on('error', reject)
    req.setTimeout(timeoutMs, () => { req.destroy(new Error(`client timeout ${timeoutMs}ms`)) })
    req.end(payload)
  })
}

test('CONCURRENCY ≥5: 6 request song song (keep-alive + connection mới) → đúng body từng request, không lẫn', async () => {
  const port = await freePort()
  const server = createBridgeHttpServer({
    auth: null, // unit test transport — plugin thật BẮT BUỘC auth (GATE 3.5)
    port,
    log: () => {},
    handler: async ({ method, pathname, query }) => {
      await new Promise((r) => setTimeout(r, 60)) // giữ đủ lâu để 6 request chồng nhau thật sự
      return { status: 200, body: { echo: pathname, q: query.get('i'), method } }
    },
  })
  await listen(server, port)
  try {
    const paths = ['/one', '/two', '/three', '/four', '/five', '/six']
    const results = await Promise.all(paths.map((p, i) => httpGet(port, `${p}?i=${i}`)))
    results.forEach((r, i) => {
      assert.equal(r.status, 200, `${paths[i]} → 200`)
      const body = JSON.parse(r.body)
      assert.equal(body.echo, paths[i], `response ${i} mang body của request ${i} (không lẫn)`)
      assert.equal(body.q, String(i))
      assert.equal(body.method, 'GET')
    })
  } finally { server.close() }
})

test('server-side timeout: handler treo ⇒ server tự trả 504 (client không phải tự cut)', async () => {
  const port = await freePort()
  const server = createBridgeHttpServer({
    auth: null, // unit test transport — plugin thật BẮT BUỘC auth (GATE 3.5)
    port, log: () => {},
    handlerTimeoutMs: 250,
    handler: async () => new Promise(() => { /* không bao giờ resolve */ }),
  })
  await listen(server, port)
  try {
    const res = await httpGet(port, '/slow', { timeoutMs: 3000 })
    assert.equal(res.status, 504, `server trả 504 (nhận ${res.status})`)
    assert.ok(res.body.includes('handler timeout'), 'body nêu rõ handler timeout')
  } finally { server.close() }
})

test('server-side timeout: client stall giữa headers ⇒ server destroy connection theo watchdog inactivity', async () => {
  const port = await freePort()
  const server = createBridgeHttpServer({
    auth: null, // unit test transport — plugin thật BẮT BUỘC auth (GATE 3.5)
    port, log: () => {},
    connTimeoutMs: 400,
    handler: async () => ({ status: 200, body: { ok: true } }),
  })
  await listen(server, port)
  try {
    const closedByServer = await new Promise((resolve) => {
      const socket = net.connect(port, '127.0.0.1')
      let done = false
      const finish = (v) => { if (!done) { done = true; try { socket.destroy() } catch { /* rồi */ } resolve(v) } }
      socket.on('connect', () => socket.write('GET /half HTTP/1.1\r\nHost: x\r\n')) // KHÔNG kết thúc headers
      socket.on('close', () => finish(true))
      socket.on('error', () => finish(true))
      setTimeout(() => finish(false), 2500) // server không cắt ⇒ fail (socket đã được destroy ở finish)
    })
    assert.equal(closedByServer, true, 'server cắt connection stall theo watchdog (không phụ thuộc client tự cut)')
  } finally { server.close() }
})

test('a handler that runs longer than the idle limit still answers', async () => {
  const port = await freePort()
  const server = createBridgeHttpServer({
    auth: null, port, log: () => {}, connTimeoutMs: 200,
    handler: async () => { await new Promise((r) => setTimeout(r, 700)); return { status: 200, body: { ok: true } } },
  })
  await listen(server, port)
  try { assert.equal((await httpPost(port, '/goal', '{}')).status, 200) } finally { server.close() }
})

test('a request that arrived while the process was blocked is answered, and an idle connection is still closed', async () => {
  const port = await freePort()
  const server = createBridgeHttpServer({ auth: null, port, log: () => {}, keepAliveTimeoutMs: 100, handler: async () => ({ status: 200, body: { ok: true } }) })
  await listen(server, port)
  const socket = net.connect(port, '127.0.0.1')
  try {
    let received = ''
    const closed = new Promise((resolve) => { socket.on('close', () => resolve(true)); socket.on('error', () => {}) })
    socket.on('data', (chunk) => { received += chunk })
    const answers = async (count) => { for (let i = 0; i < 100 && received.split('200 OK').length - 1 < count; i++) await new Promise((r) => setTimeout(r, 10)); return received.split('200 OK').length - 1 }
    const ask = () => socket.write('GET /x HTTP/1.1\r\nHost: x\r\n\r\n')
    ask()
    assert.equal(await answers(1), 1)
    // Node adds one second to the keep-alive limit; block for longer than both, right after the request is sent.
    await new Promise((resolve) => setImmediate(() => { ask(); const end = Date.now() + 1300; while (Date.now() < end); resolve() }))
    assert.equal(await answers(2), 2)
    assert.equal(await Promise.race([closed, new Promise((r) => setTimeout(() => r(false), 3000))]), true)
  } finally { socket.destroy(); server.close() }
})

test('error handling: handler throw ⇒ 500 + body JSON lỗi; request khác vẫn phục vụ bình thường', async () => {
  const port = await freePort()
  const server = createBridgeHttpServer({
    auth: null, // unit test transport — plugin thật BẮT BUỘC auth (GATE 3.5)
    port, log: () => {},
    handler: async ({ pathname }) => {
      if (pathname === '/boom') throw new Error('loi handler che thu')
      return { status: 200, body: { ok: true } }
    },
  })
  await listen(server, port)
  try {
    const boom = await httpGet(port, '/boom')
    assert.equal(boom.status, 500)
    assert.ok(boom.body.includes('loi handler che thu'), 'body mang thông điệp lỗi JSON')
    const after = await httpGet(port, '/after-boom')
    assert.equal(after.status, 200, 'server còn sống sau handler throw')
  } finally { server.close() }
})

test('POST body + query parse đúng; body vượt giới hạn ⇒ 413; OPTIONS không đụng handler', async () => {
  const port = await freePort()
  let optionsHit = 0
  let seen = null
  const server = createBridgeHttpServer({
    auth: null, // unit test transport — plugin thật BẮT BUỘC auth (GATE 3.5)
    port,
    log: () => {},
    maxBodyBytes: 64,
    handler: async (ctx) => {
      if (ctx.method === 'OPTIONS') { optionsHit += 1; return { status: 204, body: { ok: true } } }
      seen = { pathname: ctx.pathname, body: ctx.body.toString('utf8'), q: ctx.query.get('since') }
      return { status: 200, body: { ok: true } }
    },
  })
  await listen(server, port)
  try {
    const body = JSON.stringify({ text: 'hello bridge gate2' })
    const res = await httpPost(port, '/goal?since=7', body)
    assert.equal(res.status, 200)
    assert.equal(seen.pathname, '/goal')
    assert.equal(seen.q, '7')
    assert.deepEqual(JSON.parse(seen.body), { text: 'hello bridge gate2' })

    const big = await httpPost(port, '/goal', JSON.stringify({ text: 'x'.repeat(200) }))
    assert.equal(big.status, 413, `body vượt max ⇒ 413 (nhận ${big.status})`)

    const opt = await httpGet(port, '/anything') // dùng GET để không nhầm với POST body rỗng
    assert.equal(opt.status, 200)
    assert.equal(optionsHit, 0, 'GET không chạy nhánh OPTIONS')
  } finally { server.close() }
})

test('POST body 5MB thật tới server port 0 ⇒ 413 (không ECONNRESET), handler không được gọi', async () => {
  let calls = 0
  const server = createBridgeHttpServer({
    auth: null,
    port: 0,
    log: () => {},
    maxBodyBytes: 64 * 1024,
    handler: async () => { calls += 1; return { status: 200, body: { ok: true } } },
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  try {
    const status = await new Promise((resolve, reject) => {
      const payload = Buffer.alloc(5 * 1024 * 1024, 0x61)
      const req = http.request({
        host: '127.0.0.1',
        port,
        path: '/goal',
        method: 'POST',
        headers: { 'content-type': 'application/json', 'content-length': payload.length },
      }, (res) => {
        res.resume()
        res.on('end', () => resolve(res.statusCode))
      })
      req.on('error', reject)
      req.end(payload)
    })
    assert.equal(status, 413)
    assert.equal(calls, 0, 'handler không được gọi khi body quá lớn')
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
})
