// Type into the REAL visible composer and click its send button.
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
// 1. Tìm composer HIỂN THỊ (rect trong viewport).
const findExpr = `JSON.stringify((() => {
  const composers = [...document.querySelectorAll('[contenteditable="true"][role="textbox"]')]
  const visible = composers.find(c => { const r = c.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight && r.height > 0 })
  if (!visible) return null
  const r = visible.getBoundingClientRect()
  return { l: Math.round(r.left), t: Math.round(r.top), rt: Math.round(r.right), b: Math.round(r.bottom) }
})())`
let rect = JSON.parse((await send('Runtime.evaluate', { expression: findExpr, returnByValue: true })).result.value)
if (!rect) throw new Error('no visible composer')
console.log('visible composer rect:', JSON.stringify(rect))
// 2. Click focus composer thật.
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: Math.round(rect.l + 100), y: Math.round(rect.t + 20), button: 'left', clickCount: 1 })
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: Math.round(rect.l + 100), y: Math.round(rect.t + 20), button: 'left', clickCount: 1 })
await new Promise(r => setTimeout(r, 500))
// 3. Gõ nudge.
await send('Input.insertText', { text: 'Trả lời progress update AXIOREN-REVIEW-15-PROGRESS phía trên: E02-A đã đóng (composition 5/5), bug memory-retention đã sửa. Chấp nhận như REVIEW-15 progress không? Tiếp theo: host-loader introspection hay G4?' })
await new Promise(r => setTimeout(r, 1200))
const lenCheck = await send('Runtime.evaluate', {
  expression: `JSON.stringify((() => { const composers = [...document.querySelectorAll('[contenteditable="true"][role="textbox"]')]; return composers.map(c => c.textContent.length) })())`,
  returnByValue: true,
})
console.log('composer lens after typing:', lenCheck.result.value)
// 4. Click nút send: góc phải của composer thật (y giữa composer).
const sendX = Math.round(rect.rt - 30)
const sendY = Math.round(rect.t + (rect.b - rect.t) / 2)
console.log('clicking send at:', sendX, sendY)
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: sendX, y: sendY, button: 'left', clickCount: 1 })
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: sendX, y: sendY, button: 'left', clickCount: 1 })
await new Promise(r => setTimeout(r, 5000))
// 5. Verify.
const verify = await send('Runtime.evaluate', {
  expression: `JSON.stringify((() => {
    const composers = [...document.querySelectorAll('[contenteditable="true"][role="textbox"]')].map(c => c.textContent.length)
    const main = document.querySelector('main')
    return { composers, nudgeInConv: main ? main.innerText.includes('host-loader introspection hay G4') : false }
  })())`,
  returnByValue: true,
})
ws.close()
console.log('verify:', verify.result.value)
process.exit(0)
