// Find the new send mechanism: enumerate ALL buttons with any data-testid.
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
// Gõ text để nút send xuất hiện (nút send chỉ active khi có nội dung).
await send('Runtime.evaluate', { expression: `document.querySelector('[contenteditable="true"][role="textbox"]')?.focus()` })
await new Promise(r => setTimeout(r, 300))
await send('Input.insertText', { text: 'Trả lời progress update AXIOREN-REVIEW-15-PROGRESS phía trên: chấp nhận như REVIEW-15 progress không? Tiếp theo: host-loader introspection hay G4?' })
await new Promise(r => setTimeout(r, 1000))
const result = await send('Runtime.evaluate', {
  expression: `JSON.stringify((() => {
    const all = [...document.querySelectorAll('button')]
      .filter(b => b.offsetParent !== null)
      .map(b => ({ testid: b.getAttribute('data-testid'), aria: b.getAttribute('aria-label'), disabled: b.disabled }))
      .filter(b => b.testid !== null || b.aria !== null)
    return { count: all.length, buttons: all }
  })())`,
  returnByValue: true,
})
ws.close()
console.log(result.result.value.slice(0, 2000))
process.exit(0)
