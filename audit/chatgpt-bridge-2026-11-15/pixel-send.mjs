// Pixel-based send: click the send button by coordinates (bypasses selectors).
const CONV_ID = '6af5da45-a8c8-83ec-89c2-36ac80318609'
const pages = await (await fetch('http://127.0.0.1:9223/json/list')).json()
const tab = pages.filter(p => p.type === 'page' && p.url.includes(`/c/${CONV_ID}`))[0]
if (!tab) throw new Error('no conversation tab')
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
// Đảm bảo composer visible + có text.
await send('Runtime.evaluate', { expression: `(() => { const c = document.querySelector('[contenteditable="true"][role="textbox"]'); c?.scrollIntoView({ block: 'nearest' }); c?.focus(); return c?.textContent.length ?? 0 })()`, returnByValue: true })
await new Promise(r => setTimeout(r, 800))
let len = await (async () => { const r = await send('Runtime.evaluate', { expression: `document.querySelector('[contenteditable="true"][role="textbox"]')?.textContent?.length ?? 0`, returnByValue: true }); return r.result.value })()
console.log('composer len before:', len)
if (len < 50) {
  await send('Input.insertText', { text: 'Trả lời progress update AXIOREN-REVIEW-15-PROGRESS phía trên: chấp nhận như REVIEW-15 progress không? Tiếp theo: host-loader introspection hay G4?' })
  await new Promise(r => setTimeout(r, 1000))
  len = await (async () => { const r = await send('Runtime.evaluate', { expression: `document.querySelector('[contenteditable="true"][role="textbox"]')?.textContent?.length ?? 0`, returnByValue: true }); return r.result.value })()
  console.log('composer len after type:', len)
}
// Click theo pixels: góc phải-dưới của composer.
const composer = await (async () => {
  const r = await send('Runtime.evaluate', { expression: `(() => { const c = document.querySelector('[contenteditable="true"][role="textbox"]'); c.scrollIntoView({ block: 'nearest' }); const r = c.getBoundingClientRect(); return JSON.stringify({ l: r.left, t: r.top, r: r.right, b: r.bottom }) })()`, returnByValue: true })
  return JSON.parse(r.result.value)
})()
console.log('composer rect:', JSON.stringify(composer))
const clickX = Math.round(composer.r - 30)
const clickY = Math.round(composer.b - 26)
console.log('clicking at:', clickX, clickY)
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: clickX, y: clickY, button: 'left', clickCount: 1 })
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: clickX, y: clickY, button: 'left', clickCount: 1 })
await new Promise(r => setTimeout(r, 3000))
const final = await (async () => { const r = await send('Runtime.evaluate', { expression: `document.querySelector('[contenteditable="true"][role="textbox"]')?.textContent?.length ?? 0`, returnByValue: true }); return r.result.value })()
ws.close()
console.log('COMPOSER AFTER PIXEL CLICK:', final)
console.log(final === 0 ? 'SENT ✓' : 'NOT SENT')
process.exit(0)
