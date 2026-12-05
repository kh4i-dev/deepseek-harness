// Dump the page console + body state to see why the panel stopped mounting.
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
const consoleLines = []
ws.addEventListener('message', (event) => {
  let msg
  try { msg = JSON.parse(event.data) } catch { return }
  if (msg.id && pending.has(msg.id)) { const { resolve, reject } = pending.get(msg.id); pending.delete(msg.id); msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result); return }
  if (msg.method === 'Runtime.consoleAPICalled') {
    const line = (msg.params.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 220)
    consoleLines.push(`[${msg.params.type}] ${line}`)
  }
  if (msg.method === 'Log.entryAdded') consoleLines.push(`[log.${msg.params.entry.level}] ${String(msg.params.entry.text).slice(0, 220)}`)
})
const send = (method, params = {}) => new Promise((resolve, reject) => { const id = nextId += 1; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })) })
const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.value
await send('Page.enable')
await send('Runtime.enable')
await send('Log.enable')
await new Promise((r) => setTimeout(r, 14000))
console.log('readyState:', await evaluate('document.readyState'))
console.log('root children:', await evaluate('document.getElementById("root")?.children?.length ?? -1'))
console.log('body text (300):', JSON.stringify(String(await evaluate('document.body.innerText') ?? '').slice(0, 300)))
console.log('console lines:')
for (const line of consoleLines.slice(-14)) console.log(' ', line)
ws.close()
process.exit(0)
