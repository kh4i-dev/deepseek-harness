// Read the tail of the conversation text to check whether the progress update landed.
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
const result = await send('Runtime.evaluate', {
  expression: `JSON.stringify((() => {
    const main = document.querySelector('main')
    const text = main ? main.innerText : ''
    return {
      tail: text.slice(-1800),
      hasReview15: text.includes('AXIOREN-REVIEW-15-PROGRESS'),
      hasMemoryFix: text.includes('memory-only mode') || text.includes('bounded ring'),
    }
  })())`,
  returnByValue: true,
})
ws.close()
const parsed = JSON.parse(result.result.value)
console.log('hasReview15:', parsed.hasReview15, '| hasMemoryFix:', parsed.hasMemoryFix)
console.log('=== TAIL ===')
console.log(parsed.tail)
process.exit(0)
