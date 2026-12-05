// Measure how long the panel body stays open after a React-props toggle.
import fs from 'node:fs'
import path from 'node:path'

const root = process.argv[2]
const webLog = fs.readFileSync(path.join(root, 'web.log'), 'utf8')
const webUrl = /dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/.exec(webLog)?.[1]
const target = await (await fetch(`http://127.0.0.1:9222/json/new?${encodeURIComponent(webUrl)}`, { method: 'PUT' })).json()
const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((r, j) => { const t = setTimeout(() => j(new Error('timeout')), 10000); ws.addEventListener('open', () => { clearTimeout(t); r() }, { once: true }); ws.addEventListener('error', j, { once: true }) })
let nextId = 1
const pending = new Map()
ws.addEventListener('message', (event) => {
  let msg
  try { msg = JSON.parse(event.data) } catch { return }
  if (msg.id && pending.has(msg.id)) { const { resolve, reject } = pending.get(msg.id); pending.delete(msg.id); msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result) }
})
const send = (method, params = {}) => new Promise((resolve, reject) => { const id = nextId += 1; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })) })
const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.value
await send('Page.enable')
await new Promise((r) => setTimeout(r, 9000))
await evaluate(`(() => {
  const btn = document.querySelector('button[data-axio-badge]')
  const propsKey = Object.keys(btn).find((k) => k.startsWith('__reactProps$'))
  btn[propsKey].onClick({ preventDefault() {}, stopPropagation() {}, currentTarget: btn })
})()`)
for (const ms of [100, 400, 900, 1600, 2500, 3600, 4900]) {
  await new Promise((r) => setTimeout(r, ms === 100 ? 100 : ms - [100, 400, 900, 1600, 2500, 3600][[100, 400, 900, 1600, 2500, 3600].indexOf(ms)] ?? 0))
  const tabs = await evaluate("document.querySelectorAll('[data-axio-tab]').length")
  console.log(`t+${ms}ms tabs:`, tabs)
}
ws.close()
process.exit(0)
