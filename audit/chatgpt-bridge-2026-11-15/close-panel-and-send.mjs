// Close the WGB companion panel, then click the unblocked send button.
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
// 1. Tìm nút đóng panel WGB (nút X gần "WGB//COMPANION") — quét button có aria close.
const closeProbe = await send('Runtime.evaluate', {
  expression: `JSON.stringify((() => {
    const closers = [...document.querySelectorAll('button')].filter(b => {
      const aria = (b.getAttribute('aria-label') ?? '').toLowerCase()
      return (aria.includes('close') || aria.includes('đóng')) && b.offsetParent !== null
    }).map(b => { const r = b.getBoundingClientRect(); return { aria: b.getAttribute('aria-label'), x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) } })
    return closers
  })())`,
  returnByValue: true,
})
console.log('close candidates:', closeProbe.result.value)
const closers = JSON.parse(closeProbe.result.value)
if (closers.length > 0) {
  const c = closers[0]
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: c.x, y: c.y, button: 'left', clickCount: 1 })
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: c.x, y: c.y, button: 'left', clickCount: 1 })
  await new Promise(r => setTimeout(r, 1000))
  console.log('closed panel at', c.x, c.y)
}
// 2. Composer thật vẫn có text? Nếu không, gõ lại.
const stateProbe = await send('Runtime.evaluate', {
  expression: `JSON.stringify((() => {
    const composers = [...document.querySelectorAll('[contenteditable="true"][role="textbox"]')]
    const visible = composers.find(c => { const r = c.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight && r.height > 0 })
    return { len: visible ? visible.textContent.length : -1 }
  })())`,
  returnByValue: true,
})
const st = JSON.parse(stateProbe.result.value)
console.log('visible composer len:', st.len)
if (st.len < 50) {
  // Focus + gõ lại.
  const rectProbe = await send('Runtime.evaluate', {
    expression: `JSON.stringify((() => { const composers = [...document.querySelectorAll('[contenteditable="true"][role="textbox"]')]; const v = composers.find(c => { const r = c.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight }); const r = v.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), rt: Math.round(r.right), b: Math.round(r.bottom) } })())`,
    returnByValue: true,
  })
  const rect = JSON.parse(rectProbe.result.value)
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect.l + 100, y: rect.t + 20, button: 'left', clickCount: 1 })
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect.l + 100, y: rect.t + 20, button: 'left', clickCount: 1 })
  await new Promise(r => setTimeout(r, 400))
  await send('Input.insertText', { text: 'Trả lời progress update AXIOREN-REVIEW-15-PROGRESS phía trên: E02-A đã đóng (composition 5/5), bug memory-retention đã sửa. Chấp nhận như REVIEW-15 progress không? Tiếp theo: host-loader introspection hay G4?' })
  await new Promise(r => setTimeout(r, 1000))
}
// 3. Click nút send (giờ không còn panel che).
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 1297, y: 783, button: 'left', clickCount: 1 })
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 1297, y: 783, button: 'left', clickCount: 1 })
await new Promise(r => setTimeout(r, 5000))
// 4. Verify.
const verify = await send('Runtime.evaluate', {
  expression: `JSON.stringify((() => {
    const composers = [...document.querySelectorAll('[contenteditable="true"][role="textbox"]')].map(c => c.textContent.length)
    const main = document.querySelector('main')
    return { composers, stopped: !!document.querySelector('button[aria-label*="Stop"]') }
  })())`,
  returnByValue: true,
})
ws.close()
console.log('verify:', verify.result.value)
process.exit(0)
