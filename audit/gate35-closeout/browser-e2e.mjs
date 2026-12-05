// Gate 3.5R browser E2E: drive the REAL AXIOREN web app in the running Brave
// (new tab on localhost — the ChatGPT conversation is never touched).
// Goal create through the panel composer UI -> engine dispatch -> board update.
// The panel may remount on slot redeclaration, so every step re-asserts its
// precondition and retries the whole flow a bounded number of times.
import fs from 'node:fs'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const root = process.argv[2]
if (!root) { console.error('usage: node browser-e2e.mjs <scratch-root>'); process.exit(1) }
const webLog = fs.readFileSync(path.join(root, 'web.log'), 'utf8')
const webUrl = /dsh web: (http:\/\/127\.0\.0\.1:\d+\/\?token=\S+)/.exec(webLog)?.[1]
if (!webUrl) { console.error('web url not found'); process.exit(1) }

const target = await (await fetch(`http://127.0.0.1:9222/json/new?${encodeURIComponent(webUrl)}`, { method: 'PUT' })).json()
const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((r, j) => { const t = setTimeout(() => j(new Error('connect timeout')), 10000); ws.addEventListener('open', () => { clearTimeout(t); r() }, { once: true }); ws.addEventListener('error', () => { clearTimeout(t); j(new Error('connect error')) }, { once: true }) })
let nextId = 1
const pending = new Map()
ws.addEventListener('message', (event) => {
  let msg
  try { msg = JSON.parse(event.data) } catch { return }
  if (msg.id && pending.has(msg.id)) { const { resolve, reject } = pending.get(msg.id); pending.delete(msg.id); msg.error ? reject(new Error(`CDP ${msg.error.message}`)) : resolve(msg.result) }
})
const send = (method, params = {}) => new Promise((resolve, reject) => { const id = nextId += 1; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })) })
const evaluate = async (expression) => {
  const out = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
  if (out.exceptionDetails) throw new Error(`page eval failed: ${out.exceptionDetails.exception?.description ?? out.exceptionDetails.text}`)
  return out.result?.value
}

await send('Page.enable')
await send('Runtime.enable')
// A /json/new tab opens in the background: hidden pages never paint, and the
// shell's layout ticks depend on paint. Bring the tab to the foreground.
await send('Page.bringToFront', {})

const results = []
const record = (name, ok, detail) => { results.push({ name, ok, detail: detail ?? null }); console.log(ok ? 'PASS' : 'FAIL', name, ok ? '' : JSON.stringify(detail)?.slice(0, 240)) }

// Wait for the app to finish booting and the panel to mount.
let sawPanel = false
for (let i = 0; i < 60 && !sawPanel; i += 1) {
  await delay(1000)
  try { sawPanel = await evaluate("Boolean(document.querySelector('button[data-axio-badge]'))") } catch { sawPanel = false }
}
record('AXIOREN panel mounted in the real web app', sawPanel)
if (!sawPanel) { ws.close(); fs.writeFileSync(`${root}/browser-e2e-results.json`, JSON.stringify({ results }, null, 2)); process.exit(1) }

const goalText = `browser e2e goal ${Date.now().toString(36)}`
const clickReact = (selector) => evaluate(`(() => {
  const el = document.querySelector(${JSON.stringify(selector)})
  if (!el) return false
  const propsKey = Object.keys(el).find((k) => k.startsWith('__reactProps$'))
  if (propsKey && typeof el[propsKey].onClick === 'function') {
    el[propsKey].onClick({ preventDefault() {}, stopPropagation() {}, currentTarget: el })
    return 'react-props'
  }
  const rect = el.getBoundingClientRect()
  const base = { bubbles: true, cancelable: true, composed: true, clientX: rect.x + rect.width / 2, clientY: rect.y + rect.height / 2, button: 0 }
  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
    el.dispatchEvent(type.startsWith('pointer') ? new PointerEvent(type, { ...base, pointerId: 1, isPrimary: true }) : new MouseEvent(type, base))
  }
  return 'full-sequence'
})()`)

// Complete flow attempt: toggle -> Goal tab -> type -> create. Each attempt
// re-asserts from the toggle because a remount collapses the open panel.
let ack = null
let boardSaw = false
for (let attempt = 1; attempt <= 4 && ack === null; attempt += 1) {
  await clickReact('button[data-axio-badge]')
  // Tabs may take a frame; verify they persist, re-toggling on a collapse.
  let tabsOpen = false
  for (let i = 0; i < 10 && !tabsOpen; i += 1) {
    await delay(300)
    const count = await evaluate("document.querySelectorAll('[data-axio-tab]').length")
    if (count === 0) await clickReact('button[data-axio-badge]')
    else tabsOpen = true
  }
  if (!tabsOpen) { console.log(`attempt ${attempt}: tabs never opened`); continue }
  await clickReact('[data-axio-tab="goal"]')
  await delay(400)
  const ready = await evaluate("Boolean(document.querySelector('[data-axio-goal-text]'))")
  if (!ready) { console.log(`attempt ${attempt}: composer not rendered`); continue }
  await evaluate(`(() => {
    const ta = document.querySelector('[data-axio-goal-text]')
    const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set
    setter.call(ta, ${JSON.stringify(goalText)})
    ta.dispatchEvent(new Event('input', { bubbles: true }))
  })()`)
  await clickReact('[data-axio-goal-create]')
  for (let i = 0; i < 12 && ack === null; i += 1) {
    await delay(1000)
    ack = await evaluate("(() => { const el = document.querySelector('[data-axio-goal-ack]'); return el ? { kind: el.getAttribute('data-axio-goal-ack'), text: el.textContent.slice(0, 200) } : null })()")
  }
}
record('goal creation ack shown', Boolean(ack), ack)
record('ack is success', ack?.kind === 'ok', ack)

for (let i = 0; i < 15 && !boardSaw; i += 1) {
  await delay(1000)
  boardSaw = await evaluate(`document.querySelector('[data-axio-goal]')?.textContent?.includes(${JSON.stringify(goalText.slice(0, 24))}) === true`)
}
record('new goal visible on the Board projection', boardSaw)

// Screenshots: default theme + forced dark class (recorded honestly).
const shot = async (name) => {
  const out = await send('Page.captureScreenshot', { format: 'png' })
  fs.writeFileSync(path.join(root, name), Buffer.from(out.data, 'base64'))
}
await shot('browser-e2e-light.png')
await evaluate("document.documentElement.classList.add('dark'); document.body?.classList?.add('dark')")
await delay(400)
await shot('browser-e2e-dark.png')
record('dark screenshot captured', fs.existsSync(path.join(root, 'browser-e2e-dark.png')))
await evaluate("document.documentElement.classList.remove('dark'); document.body?.classList?.remove('dark')")

ws.close()
fs.writeFileSync(`${root}/browser-e2e-results.json`, JSON.stringify({ results }, null, 2))
const failed = results.filter((r) => !r.ok)
console.log(`\nTOTAL: ${results.length} checks, ${failed.length} failed`)
process.exit(failed.length ? 1 : 0)
