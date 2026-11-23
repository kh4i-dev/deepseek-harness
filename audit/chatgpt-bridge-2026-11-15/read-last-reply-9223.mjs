// Read the last assistant reply from the conversation on :9223.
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
// ChatGPT renders assistant messages in [data-message-author-role="assistant"].
const result = await send('Runtime.evaluate', {
  expression: `JSON.stringify((() => {
    const msgs = [...document.querySelectorAll('[data-message-author-role="assistant"]')]
    const last = msgs[msgs.length - 1]
    return { count: msgs.length, text: last ? last.innerText.slice(0, 6000) : '' }
  })())`,
  returnByValue: true,
})
ws.close()
const parsed = JSON.parse(result.result.value)
console.log('ASSISTANT MESSAGES:', parsed.count)
console.log('=== LAST REPLY ===')
console.log(parsed.text)
process.exit(0)
