// chat-route.test.js — POST /chat (Direct chat v1 của P6 UI): hợp đồng route với
// NimClient stub. KHÔNG gọi mạng — model thật chỉ được nghiệm thu live.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createBridgeHandler } from '../src/routes.js'

const QUERY = new URLSearchParams()

function handlerWith(nim) {
  return createBridgeHandler({
    store: {},
    engine: { dispatcher: nim === undefined ? {} : { nim } },
    commandPlane: null,
    instanceId: 'chat-test',
  })
}

const chatBody = (extra = {}) => ({
  method: 'POST',
  pathname: '/chat',
  query: QUERY,
  body: { model: 'z-ai/glm-5.3-flash', messages: [{ role: 'user', content: 'xin chao' }], ...extra },
})

test('/chat trả message + usage + finishReason từ NIM, giữ model nguyên văn', async () => {
  const calls = []
  const nim = {
    model: 'z-ai/glm-5.3-flash',
    async chat(opts) {
      calls.push(opts)
      return { model: 'z-ai/glm-5.3-flash', message: 'Xin chào!', finishReason: 'stop', usage: { total_tokens: 42 }, elapsedMs: 123 }
    },
  }
  const res = await handlerWith(nim)(chatBody())
  assert.equal(res.status, 200)
  assert.equal(res.body.ok, true)
  assert.equal(res.body.message, 'Xin chào!')
  assert.equal(res.body.reasoning, null)
  assert.equal(res.body.finishReason, 'stop')
  assert.deepEqual(res.body.usage, { total_tokens: 42 })
  assert.equal(res.body.elapsedMs, 123)
  assert.equal(calls.length, 1)
  assert.deepEqual(calls[0].messages, [{ role: 'user', content: 'xin chao' }])
  assert.equal(calls[0].maxTokens, 2048)
})

test('/chat message dạng OpenAI object ⇒ tách content + reasoning_content', async () => {
  const nim = {
    model: 'z-ai/glm-5.3-flash',
    async chat() {
      return { message: { role: 'assistant', content: 'noi dung', reasoning_content: 'suc suy nghi' }, finishReason: 'stop' }
    },
  }
  const res = await handlerWith(nim)(chatBody())
  assert.equal(res.status, 200)
  assert.equal(res.body.message, 'noi dung')
  assert.equal(res.body.reasoning, 'suc suy nghi')
})

test('/chat thiếu model ⇒ 422 INVALID_COMMAND, không gọi NIM', async () => {
  let called = false
  const nim = { model: 'm', async chat() { called = true; return {} } }
  const res = await handlerWith(nim)(chatBody({ model: '   ' }))
  assert.equal(res.status, 422)
  assert.equal(res.body.code, 'INVALID_COMMAND')
  assert.equal(called, false)
})

test('/chat messages rỗng hoặc toàn rác ⇒ 422, không gọi NIM', async () => {
  let called = false
  const nim = { model: 'm', async chat() { called = true; return {} } }
  const handle = handlerWith(nim)
  const empty = await handle({ ...chatBody(), body: { model: 'm', messages: [] } })
  assert.equal(empty.status, 422)
  const junk = await handle({ ...chatBody(), body: { model: 'm', messages: [null, 42, { role: 'user' }] } })
  assert.equal(junk.status, 422)
  assert.equal(called, false)
})

test('/chat chưa cấu hình NIM ⇒ 503 NIM_UNAVAILABLE (fail-closed, không đoán key)', async () => {
  const res = await handlerWith(undefined)(chatBody())
  assert.equal(res.status, 503)
  assert.equal(res.body.code, 'NIM_UNAVAILABLE')
})

test('/chat lỗi provider ⇒ trả status + code CHAT_FAILED, message nguyên nhân inline', async () => {
  const nim = {
    model: 'z-ai/glm-5.3-flash',
    async chat() {
      const error = new Error('429 rate limited')
      error.status = 429
      throw error
    },
  }
  const res = await handlerWith(nim)(chatBody())
  assert.equal(res.status, 429)
  assert.equal(res.body.ok, false)
  assert.equal(res.body.code, 'CHAT_FAILED')
  assert.match(res.body.error, /429 rate limited/)
})

test('/chat circuit open ⇒ code CIRCUIT_OPEN', async () => {
  const nim = {
    model: 'z-ai/glm-5.3-flash',
    async chat() {
      const error = new Error('circuit OPEN cho model')
      error.circuitOpen = true
      throw error
    },
  }
  const res = await handlerWith(nim)(chatBody())
  assert.equal(res.body.code, 'CIRCUIT_OPEN')
})

test('/chat maxTokens vượt trần ⇒ kẹp về 8192', async () => {
  const calls = []
  const nim = {
    model: 'z-ai/glm-5.3-flash',
    async chat(opts) { calls.push(opts); return { message: 'ok' } },
  }
  const res = await handlerWith(nim)(chatBody({ maxTokens: 99999 }))
  assert.equal(res.status, 200)
  assert.equal(calls[0].maxTokens, 8192)
})

test('/chat model khác base mà base thiếu apiKey ⇒ 502 CHAT_FAILED (không sập 500, không gọi mạng)', async () => {
  const baseNim = { model: 'base-model' /* không apiKey — NimClient fail-closed khi dựng */ }
  const res = await handlerWith(baseNim)(chatBody({ model: 'other-model' }))
  assert.equal(res.status, 502)
  assert.equal(res.body.code, 'CHAT_FAILED')
  assert.match(res.body.error, /apiKey/i)
})