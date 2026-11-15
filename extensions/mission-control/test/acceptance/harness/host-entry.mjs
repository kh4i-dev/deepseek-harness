// host-entry.mjs — entry của process con mount Mission Control THẬT.
//
// Process này import `src/index.js` (đúng đường mà dsh host gọi: Cordis `apply(ctx)`)
// và chạy HTTP listener thật. Parent điều khiển qua stdin để có thể dispose ĐÚNG
// lúc một quan sát đang chạy — điều không thể làm nếu mount trong process test.
//
// Giao thức (một JSON object mỗi dòng, stdout):
//   {"event":"ready","origin":"http://127.0.0.1:<port>"}
//   {"event":"pong"}
//   {"event":"disposed","elapsedMs":<n>}
//   {"event":"dispose-failed","message":"..."}
// Mọi log của sản phẩm đi ra stdout dưới dạng {"event":"log"|"warn","message"}.

import { apply } from '../../../src/index.js'

const emit = payload => process.stdout.write(`${JSON.stringify(payload)}\n`)

let dispose = null
const startedAt = Date.now()

const ctx = {
  logger: {
    info(message) {
      const prefix = 'Mission Control observation panel: '
      if (typeof message === 'string' && message.startsWith(prefix)) emit({ event: 'ready', origin: message.slice(prefix.length).trim() })
      else emit({ event: 'log', message: String(message) })
    },
    warn(message) {
      emit({ event: 'warn', message: String(message) })
    },
  },
  effect(factory) {
    dispose = factory()
  },
}

try {
  await apply(ctx)
  emit({ event: 'mounted', elapsedMs: Date.now() - startedAt })
} catch (error) {
  emit({ event: 'mount-failed', message: error?.message ?? String(error) })
  process.exit(2)
}

let disposing = null
async function runDispose() {
  if (disposing) return disposing
  disposing = (async () => {
    const started = Date.now()
    try {
      if (typeof dispose !== 'function') throw new Error('không có disposer — ctx.effect không được gọi')
      await dispose()
      emit({ event: 'disposed', elapsedMs: Date.now() - started })
    } catch (error) {
      emit({ event: 'dispose-failed', message: error?.message ?? String(error) })
      process.exit(3)
    }
  })()
  return disposing
}

let buffer = ''
process.stdin.setEncoding('utf8')
process.stdin.on('data', chunk => {
  buffer += chunk
  let index
  while ((index = buffer.indexOf('\n')) !== -1) {
    const line = buffer.slice(0, index).trim()
    buffer = buffer.slice(index + 1)
    if (line === '') continue
    let command = null
    try { command = JSON.parse(line) } catch { emit({ event: 'warn', message: `lệnh không phải JSON: ${line.slice(0, 80)}` }) }
    if (command?.cmd === 'ping') emit({ event: 'pong' })
    if (command?.cmd === 'dispose') void runDispose().then(() => process.exit(0))
  }
})

process.on('SIGTERM', () => { void runDispose().then(() => process.exit(0)) })
process.on('SIGINT', () => { void runDispose().then(() => process.exit(0)) })
