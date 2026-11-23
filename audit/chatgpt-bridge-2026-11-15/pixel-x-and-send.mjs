// Pixel-click the WGB panel X, then the send button.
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
const click = async (x, y) => {
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 })
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 })
  await new Promise(r => setTimeout(r, 1200))
}
// 1. Đóng panel WGB (X icon).
await click(1446, 481)
// 2. Composer còn text không?
const state = await send('Runtime.evaluate', {
  expression: `JSON.stringify((() => { const composers = [...document.querySelectorAll('[contenteditable="true"][role="textbox"]')]; const v = composers.find(c => { const r = c.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight }); return { len: v ? v.textContent.length : -1, top: v ? Math.round(v.getBoundingClientRect().top) : -1, right: v ? Math.round(v.getBoundingClientRect().right) : -1 } })())`,
  returnByValue: true,
})
const st = JSON.parse(state.result.value)
console.log('composer state:', JSON.stringify(st))
// 3. Nếu còn text → click send ở góc phải composer bar (thử vài điểm).
if (st.len > 50) {
  for (const [x, y] of [[st.right + 60, st.top + 20], [st.right + 40, st.top + 15], [1297, 783], [1300, 790]]) {
    await click(x, y)
    const check = await send('Runtime.evaluate', {
      expression: `JSON.stringify((() => { const composers = [...document.querySelectorAll('[contenteditable="true"][role="textbox"]')].map(c => c.textContent.length); return { composers, stopped: !!document.querySelector('button[aria-label*="Stop"]') } })())`,
      returnByValue: true,
    })
    const s = JSON.parse(check.result.value)
    console.log(`after click (${x},${y}):`, JSON.stringify(s))
    if (s.composers.some(l => l === 0)) { console.log('SENT ✓'); break }
  }
}
ws.close()
process.exit(0)
