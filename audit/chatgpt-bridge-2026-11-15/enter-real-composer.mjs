// Focus the REAL visible composer and press Enter to submit.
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
// Focus composer thật (click tâm nó).
const rectProbe = await send('Runtime.evaluate', {
  expression: `JSON.stringify((() => { const composers = [...document.querySelectorAll('[contenteditable="true"][role="textbox"]')]; const v = composers.find(c => { const r = c.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight && c.textContent.length > 50 }); if (!v) return null; const r = v.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), rt: Math.round(r.right), b: Math.round(r.bottom), len: v.textContent.length } })())`,
  returnByValue: true,
})
const rect = JSON.parse(rectProbe.result.value)
if (!rect) { console.log('no real composer with text'); ws.close(); process.exit(1) }
console.log('real composer:', JSON.stringify(rect))
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect.l + 80, y: rect.t + 15, button: 'left', clickCount: 1 })
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect.l + 80, y: rect.t + 15, button: 'left', clickCount: 1 })
await new Promise(r => setTimeout(r, 400))
// Đặt caret CUỐI text (Ctrl+End) rồi Enter.
await send('Input.dispatchKeyEvent', { type: 'keyDown', modifiers: 2, key: 'End', code: 'End', windowsVirtualKeyCode: 35 })
await send('Input.dispatchKeyEvent', { type: 'keyUp', modifiers: 2, key: 'End', code: 'End', windowsVirtualKeyCode: 35 })
await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
await new Promise(r => setTimeout(r, 5000))
// Verify: composer trống hoặc stop button xuất hiện.
const verify = await send('Runtime.evaluate', {
  expression: `JSON.stringify((() => {
    const composers = [...document.querySelectorAll('[contenteditable="true"][role="textbox"]')].map(c => c.textContent.length)
    const generating = !!document.querySelector('button[aria-label*="Stop"], button[data-testid*="stop"]')
    return { composers, generating }
  })())`,
  returnByValue: true,
})
ws.close()
console.log('verify:', verify.result.value)
process.exit(0)
