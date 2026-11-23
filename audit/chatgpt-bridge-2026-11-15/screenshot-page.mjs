// Screenshot the current page (composer visible).
import fs from 'node:fs'
const CONV_ID = '6af5da45-a8c8-83ec-89c2-36ac80318609'
const pages = await (await fetch('http://127.0.0.1:9223/json/list')).json()
const tab = pages.filter(p => p.type === 'page' && p.url.includes(`/c/${CONV_ID}`))[0]
const ws = new WebSocket(tab.webSocketDebuggerUrl)
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j })
ws.send(JSON.stringify({ id: 1, method: 'Page.captureScreenshot', params: { format: 'png' } }))
const msg = await new Promise(r => { ws.onmessage = e => { const d = JSON.parse(e.data); if (d.id === 1) r(d) } })
fs.writeFileSync('composer-shot.png', Buffer.from(msg.result.data, 'base64'))
ws.close()
console.log('screenshot saved:', fs.statSync('composer-shot.png').size, 'bytes')
process.exit(0)
