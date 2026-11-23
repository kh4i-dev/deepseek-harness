// Extract the reply that follows the progress message, wherever it sits in the DOM.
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
    const marker = 'REVIEW-15 progress: E02-A closed'
    const at = text.indexOf(marker)
    if (at < 0) return { found: false, textLen: text.length }
    return { found: true, after: text.slice(at, at + 2200) }
  })())`,
  returnByValue: true,
})
ws.close()
console.log(result.result.value)
process.exit(0)
