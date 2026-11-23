// Probe the composer area buttons to find the real send button.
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
// Gõ text trước để nút send xuất hiện.
await send('Runtime.evaluate', { expression: `document.querySelector('[contenteditable="true"][role="textbox"]')?.focus()` })
await new Promise(r => setTimeout(r, 300))
await send('Input.insertText', { text: 'Trả lời progress update AXIOREN-REVIEW-15-PROGRESS phía trên: chấp nhận như REVIEW-15 progress không? Tiếp theo: host-loader introspection hay G4?' })
await new Promise(r => setTimeout(r, 1000))
const result = await send('Runtime.evaluate', {
  expression: `JSON.stringify((() => {
    const composer = document.querySelector('[contenteditable="true"][role="textbox"]')
    const form = composer?.closest('form')
    const scope = form ?? composer?.parentElement?.parentElement?.parentElement ?? document
    const buttons = [...scope.querySelectorAll('button')].map(b => ({
      label: b.getAttribute('aria-label') ?? b.textContent.trim().slice(0, 30),
      disabled: b.disabled,
      type: b.type ?? '',
    }))
    return { composerLen: composer?.textContent.length ?? 0, hasForm: !!form, buttons: buttons.slice(0, 12) }
  })())`,
  returnByValue: true,
})
ws.close()
console.log(result.result.value)
process.exit(0)
