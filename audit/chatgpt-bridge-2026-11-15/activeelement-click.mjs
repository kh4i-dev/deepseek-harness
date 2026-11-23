// Tab×2 to the Send button, then activeElement.click() directly.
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
// Focus composer thật (có text 126 chars).
const rectProbe = await send('Runtime.evaluate', {
  expression: `JSON.stringify((() => { const composers = [...document.querySelectorAll('[contenteditable="true"][role="textbox"]')]; const v = composers.find(c => { const r = c.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight && c.textContent.length > 50 }); if (!v) return null; const r = v.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), b: Math.round(r.bottom) } })())`,
  returnByValue: true,
})
const rect = JSON.parse(rectProbe.result.value)
if (!rect) { console.log('no real composer with text'); ws.close(); process.exit(1) }
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect.l + 80, y: rect.t + 15, button: 'left', clickCount: 1 })
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect.l + 80, y: rect.t + 15, button: 'left', clickCount: 1 })
await new Promise(r => setTimeout(r, 400))
// Tab×2 → Send.
for (let i = 0; i < 2; i += 1) {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
  await new Promise(r => setTimeout(r, 200))
}
// activeElement.click() trực tiếp.
const clickResult = await send('Runtime.evaluate', {
  expression: `JSON.stringify((() => { const a = document.activeElement; const aria = a.getAttribute('aria-label'); a.click(); return { clicked: aria } })())`,
  returnByValue: true,
})
console.log('clicked:', clickResult.result.value)
await new Promise(r => setTimeout(r, 6000))
const verify = await send('Runtime.evaluate', {
  expression: `JSON.stringify({ composers: [...document.querySelectorAll('[contenteditable="true"][role="textbox"]')].map(c => c.textContent.length), generating: !!document.querySelector('button[aria-label*="Stop"]') })`,
  returnByValue: true,
})
ws.close()
console.log('verify:', verify.result.value)
process.exit(0)
