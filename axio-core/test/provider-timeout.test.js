// Test provider request timeout (Pha 3a Mục A): NIM stall treo 120s phải bị hủy dứt điểm.
// Stub HTTP server giữ kết nối lâu hơn requestTimeoutMs ⇒ ProviderError code 'provider-timeout'
// trong < 500ms; input sai kiểu reject fail-closed TRƯỚC fetch; 0 timer treo/0 socket sót.
import assert from 'node:assert/strict'
import http from 'node:http'
import { once } from 'node:events'
import { test } from 'node:test'
import { createHttpProvider, resolveRequestTimeoutMs, ProviderError, DEFAULT_REQUEST_TIMEOUT_MS } from '../src/provider.js'

test('provider-timeout: server giữ kết nối 2s, requestTimeoutMs 150 ⇒ fail-closed < 500ms, 0 timer/0 socket sót', async () => {
  const server = http.createServer(() => { /* cố tình KHÔNG respond — mô phỏng NIM stall */ })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const port = server.address().port
  try {
    const provider = createHttpProvider({ baseUrl: `http://127.0.0.1:${port}`, apiKey: 'k', model: 'stub', requestTimeoutMs: 150 })
    const t0 = Date.now()
    await assert.rejects(
      provider.complete({ messages: [{ role: 'user', content: 'hi' }], tools: [] }),
      (err) => {
        assert.ok(err instanceof ProviderError)
        assert.equal(err.code, 'provider-timeout')
        assert.equal(err.requestTimeoutMs, 150)
        assert.ok(err.elapsedMs >= 140, `elapsedMs=${err.elapsedMs} phải >= ~150`)
        return true
      },
    )
    const elapsed = Date.now() - t0
    assert.ok(elapsed < 500, `phải fail trong < 500ms, thực tế ${elapsed}ms`)
    // 0 timer treo: sau khi hủy, process KHÔNG còn handle Timeout nào sống
    await new Promise((r) => setTimeout(r, 30))
    assert.ok(!process.getActiveResourcesInfo().includes('Timeout'), 'còn timer sống sau timeout — leak')
    // 0 socket mở sót: server.close() trong finally chờ mọi connection client đã hủy được dọn
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
})

test('invalid requestTimeoutMs reject fail-closed TRƯỚC fetch (0/-1/NaN/ chuỗi/Infinity)', () => {
  let fetchCalled = 0
  const fetchImpl = async () => { fetchCalled += 1; throw new Error('KHÔNG ĐƯỢC gọi fetch') }
  for (const bad of [0, -1, 1.5, NaN, 'abc', Infinity]) {
    assert.throws(
      () => createHttpProvider({ baseUrl: 'http://127.0.0.1:9', apiKey: 'k', model: 'm', requestTimeoutMs: bad, fetchImpl }),
      (err) => err instanceof ProviderError && err.code === 'invalid-request-timeout',
      `phải từ chối ${String(bad)}`,
    )
  }
  assert.equal(fetchCalled, 0, 'reject phải xảy ra trước fetch')
})

test('env override AXIO_PROVIDER_TIMEOUT_MS + mặc định 60s (resolveRequestTimeoutMs)', () => {
  assert.equal(resolveRequestTimeoutMs(undefined, {}), 60_000)
  assert.equal(DEFAULT_REQUEST_TIMEOUT_MS, 60_000)
  assert.equal(resolveRequestTimeoutMs(undefined, { AXIO_PROVIDER_TIMEOUT_MS: '250' }), 250)
  assert.equal(resolveRequestTimeoutMs(5_000, { AXIO_PROVIDER_TIMEOUT_MS: '999' }), 5_000, 'cfg thắng env')
  assert.equal(resolveRequestTimeoutMs('', {}), 60_000, 'env rỗng ⇒ mặc định')
  assert.throws(() => resolveRequestTimeoutMs(undefined, { AXIO_PROVIDER_TIMEOUT_MS: 'x' }), /không hợp lệ/)
  assert.throws(() => resolveRequestTimeoutMs(undefined, { AXIO_PROVIDER_TIMEOUT_MS: '0' }), /không hợp lệ/)
})

test('happy path: fetchImpl ok ⇒ đủ shape + provider không để timer sống sau complete', async () => {
  const fetchImpl = async () => ({ ok: true, text: async () => JSON.stringify({ choices: [{ message: { content: 'ok', tool_calls: [] } }], usage: { total_tokens: 10 } }) })
  const provider = createHttpProvider({ baseUrl: 'http://stub', apiKey: 'k', model: 'm', requestTimeoutMs: 1000, fetchImpl })
  const res = await provider.complete({ messages: [], tools: [] })
  assert.equal(res.text, 'ok')
  assert.equal(res.usage.totalTokens, 10)
  assert.ok(!process.getActiveResourcesInfo().includes('Timeout'), 'clearTimeout trong finally phải dọn timer')
})
