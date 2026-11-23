// Final send: click composer by pixel, type, click the round send button by pixel.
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
  await new Promise(r => setTimeout(r, 600))
}
// 1. Click vào composer (trung tâm hàng composer).
await click(1200, 1375)
// 2. Gõ text.
await send('Input.insertText', { text: 'Trả lời progress update AXIOREN-REVIEW-15-PROGRESS phía trên: E02-A đã đóng (composition 5/5), bug memory-retention đã sửa. Chấp nhận như REVIEW-15 progress không? Tiếp theo: host-loader introspection hay G4?' })
await new Promise(r => setTimeout(r, 1200))
// 3. Xác nhận text vào composer.
const lenCheck = await send('Runtime.evaluate', { expression: `document.querySelector('[contenteditable="true"][role="textbox"]')?.textContent?.length ?? 0`, returnByValue: true })
console.log('composer len:', lenCheck.result.value)
// 4. Click nút tròn send (pixel theo screenshot).
await click(2270, 1370)
await new Promise(r => setTimeout(r, 4000))
// 5. Verify: composer trống lại + text đã vào conversation.
const verify = await send('Runtime.evaluate', { expression: `JSON.stringify({ composerLen: document.querySelector('[contenteditable="true"][role="textbox"]')?.textContent?.length ?? 0, hasReview15Nudge: document.querySelector('main')?.innerText.includes('host-loader introspection hay G4') })`, returnByValue: true })
ws.close()
console.log(verify.result.value)
process.exit(0)
