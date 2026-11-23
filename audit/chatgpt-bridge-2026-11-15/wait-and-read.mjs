// Wait for generation to complete, then read ChatGPT's response.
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
// Chờ generation xong (tối đa 3 phút).
let generating = true
for (let i = 0; i < 36 && generating; i += 1) {
  await new Promise(r => setTimeout(r, 5000))
  const p = await send('Runtime.evaluate', { expression: `!!document.querySelector('button[aria-label*="Stop"]')`, returnByValue: true })
  generating = p.result.value === true
  console.log(`[${i * 5}s] generating: ${generating}`)
}
// Đọc text blocks cuối (response của ChatGPT).
const result = await send('Runtime.evaluate', {
  expression: `JSON.stringify((() => {
    const blocks = [...document.querySelectorAll('main p, main h1, main h2, main h3, main li')]
      .filter(el => (el.innerText || '').trim().length > 0)
    return { count: blocks.length, last: blocks.slice(-25).map(el => el.innerText.trim().slice(0, 180)) }
  })())`,
  returnByValue: true,
})
ws.close()
console.log(result.result.value)
process.exit(0)
