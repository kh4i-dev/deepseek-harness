// Dump the AXIOREN panel DOM state in the product tab.
import fs from 'node:fs'
import path from 'node:path'

const root = process.argv[2]
const webLog = fs.readFileSync(path.join(root, 'web.log'), 'utf8')
const webUrl = /dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/.exec(webLog)?.[1]
const newTabRes = await fetch(`http://127.0.0.1:9222/json/new?${encodeURIComponent(webUrl)}`, { method: 'PUT' })
const target = await newTabRes.json()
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
console.log('panels:', await evaluate("JSON.stringify([...document.querySelectorAll('[data-axio-panel]')].map((el) => ({ variant: el.getAttribute('data-axio-panel'), buttons: el.querySelectorAll('button').length })))"))
console.log('badge buttons:', await evaluate("document.querySelectorAll('button[data-axio-badge]').length"))
console.log('tabs:', await evaluate("JSON.stringify([...document.querySelectorAll('[data-axio-tab]')].map((b) => b.textContent))"))
await evaluate(`(() => {
  const btn = document.querySelector('button[data-axio-badge]')
  if (!btn) return false
  const propsKey = Object.keys(btn).find((k) => k.startsWith('__reactProps$'))
  if (!propsKey) return 'no-props'
  btn[propsKey].onClick({ preventDefault() {}, stopPropagation() {}, currentTarget: btn })
  return true
})()`)
await new Promise((r) => setTimeout(r, 1200))
console.log('after click tabs:', await evaluate("JSON.stringify([...document.querySelectorAll('[data-axio-tab]')].map((b) => b.textContent))"))
console.log('panel body present:', await evaluate("Boolean(document.querySelector('[data-axio-panel-body]'))"))
ws.close()
process.exit(0)
