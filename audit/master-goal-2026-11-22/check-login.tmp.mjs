const convId = '6af5da45-a8c8-83ec-89c2-36ac80318609'
const pages = await fetch('http://127.0.0.1:9223/json/list').then(r => r.json())
const tab = pages.filter(x => x.type === 'page' && x.url.includes(`/c/${convId}`))[0]
if (!tab) { console.log('TAB NOT FOUND'); process.exit(1) }
const ws = new WebSocket(tab.webSocketDebuggerUrl)
await new Promise(r => ws.onopen = r)
const expr = `JSON.stringify({
  hasComposer: !!document.querySelector('[contenteditable="true"][role="textbox"]'),
  hasLogin: !!document.querySelector('[data-testid="login-button"]'),
  title: document.title.slice(0, 50),
  url: location.href.slice(0, 90)
})`
ws.send(JSON.stringify({ id: 2, method: 'Runtime.evaluate', params: { expression: expr, returnByValue: true } }))
const msg = await new Promise(r => { ws.onmessage = e => { const d = JSON.parse(e.data); if (d.id === 2) r(d) }; setTimeout(() => r(null), 5000) })
ws.close()
if (msg?.result?.result?.value) console.log(msg.result.result.value)
else console.log('eval failed:', JSON.stringify(msg?.result ?? msg).slice(0, 200))
process.exit(0)
