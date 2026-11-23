// Scan for the clickable send target near (1297, 783) and click it.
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
const scanExpr = `JSON.stringify((() => {
  const out = []
  for (const dx of [0, 10, 20, 30, -10, 40]) {
    for (const dy of [0, 10, -10, 20, -20]) {
      const el = document.elementFromPoint(1297 + dx, 783 + dy)
      if (el) out.push({ x: 1297 + dx, y: 783 + dy, tag: el.tagName, cls: (el.className || '').toString().slice(0, 30) })
    }
  }
  return out
})())`
const scan = await send('Runtime.evaluate', { expression: scanExpr, returnByValue: true })
console.log('scan:', scan.result.value.slice(0, 800))
// Click trực tiếp pixel (1297, 783) và một số điểm lân cận.
for (const [x, y] of [[1297, 783], [1307, 783], [1297, 793], [1287, 783]]) {
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 })
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 })
  await new Promise(r => setTimeout(r, 1500))
  const check = await send('Runtime.evaluate', {
    expression: `JSON.stringify((() => { const composers = [...document.querySelectorAll('[contenteditable="true"][role="textbox"]')].map(c => c.textContent.length); return { composers, stopped: !!document.querySelector('button[aria-label*="Stop"]') } })())`,
    returnByValue: true,
  })
  const state = JSON.parse(check.result.value)
  console.log(`after click (${x},${y}):`, JSON.stringify(state))
  if (state.composers.some(l => l === 0)) { console.log('SENT ✓'); break }
}
ws.close()
process.exit(0)
