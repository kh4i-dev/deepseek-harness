// Check whether the nudge was sent and whether ChatGPT replied.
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
const result = await send('Runtime.evaluate', {
  expression: `JSON.stringify((() => {
    const main = document.querySelector('main')
    const text = main ? main.innerText : ''
    const generating = !!document.querySelector('button[aria-label*="Stop"], button[data-testid*="stop"]')
    // Đếm lần xuất hiện của cụm nudge: composer cũ có 1, nếu gửi thêm thì >=2
    const nudgeCount = (text.match(/host-loader introspection hay G4/g) || []).length
    return { generating, textLen: text.length, nudgeCount, tail: text.slice(-900) }
  })())`,
  returnByValue: true,
})
ws.close()
const parsed = JSON.parse(result.result.value)
console.log('generating:', parsed.generating, '| nudgeCount:', parsed.nudgeCount, '| textLen:', parsed.textLen)
console.log('=== TAIL ===')
console.log(parsed.tail)
process.exit(0)
