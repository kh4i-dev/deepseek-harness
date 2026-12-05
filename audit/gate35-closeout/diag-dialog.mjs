// Identify the auto-shown dialog: dump its DOM ancestry and data attributes.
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
const info = await evaluate(`(() => {
  const dialog = document.querySelector('[role="dialog"], dialog, [class*="overlay" i] [class*="surface" i]')
  if (!dialog) return { found: false, text: document.body.innerText.slice(0, 120) }
  const chain = []
  let el = dialog
  for (let i = 0; i < 6 && el; i += 1) { chain.push(el.tagName + '.' + String(el.className ?? '').slice(0, 80)); el = el.parentElement }
  return { found: true, title: dialog.querySelector('h1,h2,h3')?.textContent ?? null, chain, aria: dialog.getAttribute('aria-label') }
})()`)
console.log(JSON.stringify(info, null, 2))
// Buttons inside the dialog.
console.log('buttons:', await evaluate(`JSON.stringify([...(document.querySelector('[role="dialog"], dialog')?.querySelectorAll('button') ?? [])].map((b) => b.textContent))`))
ws.close()
process.exit(0)
