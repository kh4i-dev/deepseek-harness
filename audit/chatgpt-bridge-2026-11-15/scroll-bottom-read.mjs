// Scroll the conversation to the bottom, then read the latest blocks.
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
// Scroll mọi scroll container trong main xuống đáy.
await send('Runtime.evaluate', { expression: `(() => { const main = document.querySelector('main'); if (main) { const scrollers = [main, ...main.querySelectorAll('*')].filter(el => el.scrollHeight > el.clientHeight + 100); for (const s of scrollers) s.scrollTop = s.scrollHeight } window.scrollTo(0, document.body.scrollHeight) })()` })
await new Promise(r => setTimeout(r, 2500))
const result = await send('Runtime.evaluate', {
  expression: `JSON.stringify((() => {
    const main = document.querySelector('main')
    const text = main ? main.innerText : ''
    return { textLen: text.length, tail: text.slice(-2500) }
  })())`,
  returnByValue: true,
})
ws.close()
const parsed = JSON.parse(result.result.value)
console.log('textLen:', parsed.textLen)
console.log('=== TAIL ===')
console.log(parsed.tail)
process.exit(0)
