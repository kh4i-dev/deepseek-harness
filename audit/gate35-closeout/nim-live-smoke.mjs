// Live NIM smoke: ONE real chat call through the bridge's NimClient to prove
// model discovery, auth, usage accounting and latency. The key arrives via env
// (NENE_KEY_NVIDIA) and is NEVER printed — no secret reaches stdout/evidence.
import { NimClient } from '../../extensions/jev-hub-bridge/src/nim-client.js'

const apiKey = process.env.NENE_KEY_NVIDIA
if (!apiKey) { console.log('SKIP: NENE_KEY_NVIDIA not present in this process env'); process.exit(2) }
const nim = new NimClient({ apiKey, model: process.env.AXIO_DISPATCHER_MODEL ?? 'z-ai/glm-5.3-flash', maxRetries: 0, timeoutMs: 60_000, log: () => {} })
const t0 = Date.now()
try {
  const res = await nim.chat({
    messages: [{ role: 'user', content: 'Trả lời đúng một từ: OK' }],
    maxTokens: 8,
    temperature: 0,
  })
  const content = typeof res.message?.content === 'string' ? res.message.content : JSON.stringify(res.message?.content ?? null)
  console.log('SMOKE', JSON.stringify({
    httpStatus: res.httpStatus,
    model: res.model,
    finishReason: res.finishReason,
    usage: res.usage,
    elapsedMs: res.elapsedMs,
    totalElapsedMs: Date.now() - t0,
    contentHead: content.slice(0, 60),
  }, null, 2))
  console.log('client usage accumulator:', JSON.stringify(nim.usage))
  process.exit(res.httpStatus === 200 ? 0 : 1)
} catch (error) {
  console.log('SMOKE_FAILED', JSON.stringify({ message: String(error.message).slice(0, 200), status: error.status ?? null }))
  process.exit(1)
}
