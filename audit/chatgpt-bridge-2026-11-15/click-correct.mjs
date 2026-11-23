// Click the send button at the correct CSS coordinates (1297, 783).
const CONV_ID = '6af5da45-a8c8-83ec-89c2-36ac80318609'
const pages = await (await fetch('http://127.0.0.1:9223/json/list')).json()
const tab = pages.filter(p => p.type === 'page' && p.url.includes(`/c/${CONV_ID}`))[0]
const ws = new WebSocket(tab.webSocketDebuggerUrl)
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j })
let msgId = 0
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++msgId
  ws.send(JSON.stringify({ id, method, params }))
  const handler = (event) => {
    const d = JSON.parse(event.data)
    if (d.id === id) { ws.removeEventListener('message', handler); d.error ? reject(new Error(d.error.message)) : resolve(d.result) }
  }
  ws.addEventListener('message', handler)
})
// Xem elementFromPoint tại (1297, 783) là gì trước khi click.
const probe = await send('Runtime.evaluate', {
  expression: `JSON.stringify((() => { const el = document.elementFromPoint(1297, 783); return el ? { tag: el.tagName, aria: el.getAttribute ? el.getAttribute("aria-label") : null, cls: (el.className || "").toString().slice(0, 50) } : null })())`,
  returnByValue: true,
})
console.log('element at (1297,783):', probe.result.value)
// Click.
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 1297, y: 783, button: 'left', clickCount: 1 })
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 1297, y: 783, button: 'left', clickCount: 1 })
await new Promise(r => setTimeout(r, 5000))
// Verify: tìm composer đang hiển thị (rect trong viewport) và trạng thái của nó.
const verify = await send('Runtime.evaluate', {
  expression: `JSON.stringify((() => {
    const composers = [...document.querySelectorAll('[contenteditable="true"][role="textbox"]')]
    const visible = composers.map(c => { const r = c.getBoundingClientRect(); return { len: c.textContent.length, top: Math.round(r.top), inView: r.top >= 0 && r.bottom <= window.innerHeight } })
    const main = document.querySelector('main')
    return { composers: visible, nudgeInConv: main ? main.innerText.includes('host-loader introspection hay G4') : false }
  })())`,
  returnByValue: true,
})
ws.close()
console.log('verify:', verify.result.value)
process.exit(0)
