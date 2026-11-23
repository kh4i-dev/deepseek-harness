// Send a short nudge and wait for ChatGPT's response to the progress update.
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
const focus = `document.querySelector('[contenteditable="true"][role="textbox"]')?.focus()`
await send('Runtime.evaluate', { expression: focus })
await new Promise(r => setTimeout(r, 500))
await send('Input.insertText', { text: 'Trả lời progress update AXIOREN-REVIEW-15-PROGRESS phía trên: E02-A đã đóng (composition 5/5) và bug memory-retention đã sửa. Chấp nhận như REVIEW-15 progress không? Tiếp theo: host-loader introspection hay G4?' })
await new Promise(r => setTimeout(r, 800))
await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 })
// Chờ generate xong (stop button biến mất + text ổn định).
await new Promise(r => setTimeout(r, 60_000))
const check = await send('Runtime.evaluate', {
  expression: `JSON.stringify((() => {
    const stopBtn = !!document.querySelector('button[aria-label*="Stop"], button[aria-label*="stop"]')
    const main = document.querySelector('main')
    return { stopBtn, textLen: main ? main.innerText.length : 0 }
  })())`,
  returnByValue: true,
})
ws.close()
console.log('after wait:', check.result.value)
process.exit(0)
