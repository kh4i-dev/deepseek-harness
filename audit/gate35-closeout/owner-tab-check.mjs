// Attach to the OWNER's already-open AXIOREN tab (read-only: evaluate + screenshot,
// no clicks) and record the live panel state as UI evidence.
import fs from 'node:fs'
import path from 'node:path'

const root = process.argv[2]
const pages = await (await fetch('http://127.0.0.1:9222/json/list')).json()
const axio = pages.filter((p) => p.type === 'page' && p.url.includes('127.0.0.1:31811'))
console.log('axioren tabs:', axio.length)
if (!axio.length) { console.log('no open AXIOREN tab'); process.exit(0) }
const target = axio[0]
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
const evaluate = async (expression) => {
  const out = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (out.exceptionDetails) return { evalError: out.exceptionDetails.exception?.description?.slice(0, 120) ?? out.exceptionDetails.text }
  return out.result?.value
}
await send('Page.enable')
const state = await evaluate(`(() => {
  const badge = document.querySelector('button[data-axio-badge]')
  const tabs = [...document.querySelectorAll('[data-axio-tab]')].map((b) => b.textContent)
  const goals = [...document.querySelectorAll('[data-axio-goal]')].map((g) => (g.textContent ?? '').slice(0, 60))
  const signInDialog = Boolean(document.querySelector('[role="dialog"]'))
  return {
    panelMounted: Boolean(badge) || tabs.length > 0,
    tabs,
    goalCount: document.querySelectorAll('[data-axio-goal]').length,
    goalTitles: goals.slice(0, 4),
    signInDialogPresent: signInDialog,
    title: document.title,
  }
})()`)
console.log('STATE:', JSON.stringify(state, null, 2))
const shot = await send('Page.captureScreenshot', { format: 'png' })
fs.writeFileSync(path.join(root, 'owner-tab-live.png'), Buffer.from(shot.data, 'base64'))
console.log('screenshot saved: owner-tab-live.png')
ws.close()
process.exit(0)
