// bridge-auth.test.js — GATE 3.5 (JEV-R-007): auth/origin/CSRF của command endpoint.
//
// Assertion đo ĐÚNG đại lượng (AGENTS §3): status code + rule của từng fence —
// không assert "có lỗi" chung chung. Token không bao giờ xuất hiện nguyên vẹn
// trong assertion message.

import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { createBridgeHttpServer } from '../src/http-server.js'
import { checkCommandAuth, resolveBridgeToken, tokenMatches, bearerOf } from '../src/bridge-auth.js'

const WEB_ORIGIN = 'http://127.0.0.1:31612'
const ok = { getWebOrigin: () => WEB_ORIGIN }

test('B1 — token: sinh lần đầu, DÙNG LẠI qua restart, env ghi đè', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-auth-b1-'))
  const a = resolveBridgeToken({ authHome: home })
  assert.equal(a.source, 'created')
  assert.ok(a.token.length >= 32, 'token >= 256-bit base64url')
  assert.ok(fs.existsSync(a.path), 'bridge-auth.json tồn tại trong AXIO_HOME')
  const b = resolveBridgeToken({ authHome: home })
  assert.equal(b.source, 'file')
  assert.equal(b.token, a.token, 'restart dùng lại token cùng profile (không phá driver)')
  const c = resolveBridgeToken({ authHome: home, envToken: 'env-session-token-0123456789abcdef' })
  assert.equal(c.source, 'env')
  assert.equal(c.token, 'env-session-token-0123456789abcdef', 'AXIO_BRIDGE_TOKEN ghi đè theo session')
  assert.equal(c.path, null)
  // Fingerprint không lộ token
  assert.notEqual(a.fingerprint, a.token)
  assert.equal(a.fingerprint.length, 8)
})

test('B2 — tokenMatches timing-safe: đúng/sai/khác độ dài/rỗng', () => {
  assert.equal(tokenMatches('abc123', 'abc123'), true)
  assert.equal(tokenMatches('abc124', 'abc123'), false)
  assert.equal(tokenMatches('abc', 'abc123'), false)
  assert.equal(tokenMatches('', 'abc123'), false)
  assert.equal(tokenMatches(null, 'abc123'), false)
  assert.equal(bearerOf({ authorization: 'Bearer tok-1' }), 'tok-1')
  assert.equal(bearerOf({ authorization: 'bearer tok-1' }), 'tok-1')
  assert.equal(bearerOf({ authorization: 'Basic xyz' }), null)
  assert.equal(bearerOf({}), null)
})

test('B3 — auth matrix: thiếu token 401 · sai token 401 · đúng token không Origin OK', () => {
  const verdict = (headers) => checkCommandAuth({ headers, token: 'tok-correct-0123456789', getWebOrigin: ok.getWebOrigin })
  const noToken = verdict({ host: '127.0.0.1:19614' })
  assert.equal(noToken.ok, false)
  assert.equal(noToken.status, 401)
  assert.equal(noToken.rule, 'token')
  const wrong = verdict({ host: '127.0.0.1:19614', authorization: 'Bearer tok-wrong' })
  assert.equal(wrong.ok, false)
  assert.equal(wrong.status, 401)
  const right = verdict({ host: '127.0.0.1:19614', authorization: 'Bearer tok-correct-0123456789' })
  assert.equal(right.ok, true)
  // /health cũng phải token — loopback không đồng nghĩa an toàn
  const health = verdict({ host: '127.0.0.1:19614', authorization: 'Bearer nope' })
  assert.equal(health.status, 401)
})

test('B4 — Origin fence: Origin lạ 403 · Origin đúng OK · không xác định webOrigin ⇒ fail-closed', () => {
  const token = 'Bearer tok-correct-0123456789'
  const base = { host: '127.0.0.1:19614', authorization: token }
  const evil = checkCommandAuth({ headers: { ...base, origin: 'http://evil.example' }, token: 'tok-correct-0123456789', getWebOrigin: ok.getWebOrigin })
  assert.equal(evil.ok, false)
  assert.equal(evil.status, 403)
  assert.equal(evil.rule, 'origin')
  const crossProfile = checkCommandAuth({ headers: { ...base, origin: 'http://127.0.0.1:31613' }, token: 'tok-correct-0123456789', getWebOrigin: ok.getWebOrigin })
  assert.equal(crossProfile.ok, false, 'Origin của profile KHÁC (port khác) bị từ chối')
  assert.equal(crossProfile.rule, 'origin')
  const same = checkCommandAuth({ headers: { ...base, origin: WEB_ORIGIN }, token: 'tok-correct-0123456789', getWebOrigin: ok.getWebOrigin })
  assert.equal(same.ok, true)
  const unverifiable = checkCommandAuth({ headers: { ...base, origin: WEB_ORIGIN }, token: 'tok-correct-0123456789', getWebOrigin: () => null })
  assert.equal(unverifiable.ok, false, 'không xác định được webOrigin ⇒ từ chối mọi Origin (fail-closed)')
  assert.equal(unverifiable.rule, 'origin')
  // "null" origin (sandboxed iframe/file:) — KHÔNG phải Origin hợp lệ của profile
  const opaque = checkCommandAuth({ headers: { ...base, origin: 'null' }, token: 'tok-correct-0123456789', getWebOrigin: ok.getWebOrigin })
  assert.equal(opaque.ok, false)
})

test('B5 — CSRF + DNS-rebinding fence: sec-fetch-site cross-site 403 · Host ngoài loopback 403', () => {
  const token = 'Bearer tok-correct-0123456789'
  const base = { host: '127.0.0.1:19614', authorization: token }
  const csrf = checkCommandAuth({ headers: { ...base, 'sec-fetch-site': 'cross-site', origin: 'http://evil.example' }, token: 'tok-correct-0123456789', getWebOrigin: ok.getWebOrigin })
  assert.equal(csrf.ok, false)
  assert.equal(csrf.rule, 'cross-site')
  // Cross-site bị từ chối KỂ khi Origin trùng (marker mạnh hơn)
  const csrfSame = checkCommandAuth({ headers: { ...base, 'sec-fetch-site': 'cross-site', origin: WEB_ORIGIN }, token: 'tok-correct-0123456789', getWebOrigin: ok.getWebOrigin })
  assert.equal(csrfSame.rule, 'cross-site')
  // DNS rebinding: Host là domain kẻ tấn công dù socket tới 127.0.0.1
  for (const host of ['attacker.example', 'attacker.example:19614', '0x7f.0.0.1:19614', '', undefined]) {
    const v = checkCommandAuth({ headers: { ...base, host }, token: 'tok-correct-0123456789', getWebOrigin: ok.getWebOrigin })
    assert.equal(v.ok, false, `Host ${JSON.stringify(host)} phải bị chặn`)
    assert.equal(v.rule, 'host-loopback')
  }
  // localhost + [::1] vẫn hợp lệ
  assert.equal(checkCommandAuth({ headers: { host: 'localhost:19614', authorization: 'Bearer tok-correct-0123456789' }, token: 'tok-correct-0123456789', getWebOrigin: ok.getWebOrigin }).ok, true)
  assert.equal(checkCommandAuth({ headers: { host: '[::1]:19614', authorization: 'Bearer tok-correct-0123456789' }, token: 'tok-correct-0123456789', getWebOrigin: ok.getWebOrigin }).ok, true)
})

test('B6 — server thật với auth: 401 không token · 200 đúng token · KHÔNG header CORS', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-auth-b6-'))
  const { token } = resolveBridgeToken({ authHome: home })
  const seen = []
  const server = createBridgeHttpServer({
    port: 0,
    log: () => {},
    auth: { token, getWebOrigin: () => WEB_ORIGIN },
    handler: async ({ pathname }) => { seen.push(pathname); return { status: 200, body: { ok: true, pathname } } },
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  try {
    const base = `http://127.0.0.1:${port}`
    const noToken = await fetch(`${base}/health`)
    assert.equal(noToken.status, 401)
    const body401 = await noToken.json()
    assert.equal(body401.rule, 'token')
    const good = await fetch(`${base}/health`, { headers: { authorization: `Bearer ${token}` } })
    assert.equal(good.status, 200)
    assert.equal((await good.json()).pathname, '/health')
    assert.equal(good.headers.get('access-control-allow-origin'), null, 'response hợp lệ cũng không phát CORS (trap 23)')
    // node:http trực tiếp — kiểm soát header đầy đủ (fetch không cho set Origin)
    const raw = (headers) => new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, path: '/health', method: 'GET', headers }, (res) => {
        const chunks = []
        res.on('data', (c) => chunks.push(c))
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }))
      })
      req.on('error', reject)
      req.end()
    })
    const evil = await raw({ host: `127.0.0.1:${port}`, origin: 'http://evil.example', authorization: `Bearer ${token}` })
    assert.equal(evil.status, 403, 'Origin lạ ⇒ 403')
    assert.equal(evil.headers['access-control-allow-origin'], undefined, 'KHÔNG CORS wildcard (trap 23)')
    const same = await raw({ host: `127.0.0.1:${port}`, origin: WEB_ORIGIN, authorization: `Bearer ${token}` })
    assert.equal(same.status, 200, 'Origin trùng gốc web profile ⇒ OK')
    const preRes = await new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, path: '/goal', method: 'OPTIONS', headers: { origin: 'http://evil.example' } }, (res) => {
        res.resume()
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers }))
      })
      req.on('error', reject)
      req.end()
    })
    assert.equal(preRes.status, 204, 'OPTIONS trả 204')
    assert.equal(preRes.headers['access-control-allow-origin'], undefined, 'preflight KHÔNG CORS ⇒ trình duyệt chặn request thật')
    assert.deepEqual(seen, ['/health', '/health'], 'auth fence chặn TRƯỚC handler — request không hợp lệ không tới handler')
  } finally {
    await new Promise((resolve) => server.close(resolve))
    server.closeAllConnections?.()
    fs.rmSync(home, { recursive: true, force: true })
  }
})

test('B7 — server không auth (undefined) chết ngay: fail-closed, không bind', async () => {
  assert.throws(
    () => createBridgeHttpServer({ port: 0, log: () => {}, handler: async () => ({ status: 200, body: {} }), auth: undefined }),
    /missing auth/,
  )
})
