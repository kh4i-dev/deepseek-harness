// Deep probe: find the actual message container structure on the new ChatGPT DOM.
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
    const probe = (sel) => ({ sel, count: document.querySelectorAll(sel).length })
    const candidates = [
      '[data-testid^="conversation-turn"]',
      '[data-testid="conversation-turn"]',
      'div[data-message-id]',
      '.markdown',
      '[class*="markdown"]',
      'main div[class*="turn"]',
      '[data-message-author-role]',
      'article',
      'main',
    ]
    const counts = candidates.map(probe)
    // Thu tim container chua markdown nhieu nhat
    const md = [...document.querySelectorAll('.markdown, [class*="markdown"]')]
    const lastMd = md[md.length - 1]
    return {
      counts,
      markdownCount: md.length,
      lastMarkdownHead: lastMd ? lastMd.innerText.slice(0, 400) : null,
    }
  })())`,
  returnByValue: true,
})
ws.close()
console.log(result.result.value)
process.exit(0)
