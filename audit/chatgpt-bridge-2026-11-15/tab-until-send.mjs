// Tab loop until activeElement is the Send button, then click it.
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
// Focus composer thật.
const rectProbe = await send('Runtime.evaluate', {
  expression: `JSON.stringify((() => { const composers = [...document.querySelectorAll('[contenteditable="true"][role="textbox"]')]; const v = composers.find(c => { const r = c.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight && c.textContent.length > 50 }); if (!v) return null; const r = v.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top) } })())`,
  returnByValue: true,
})
const rect = JSON.parse(rectProbe.result.value)
if (!rect) { console.log('no real composer with text'); ws.close(); process.exit(1) }
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect.l + 80, y: rect.t + 15, button: 'left', clickCount: 1 })
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect.l + 80, y: rect.t + 15, button: 'left', clickCount: 1 })
await new Promise(r => setTimeout(r, 400))
// Tab loop: tối đa 8 lần, dừng khi activeElement = Send.
let found = false
for (let i = 0; i < 8 && !found; i += 1) {
  const p = await send('Runtime.evaluate', { expression: `JSON.stringify({ aria: document.activeElement.getAttribute('aria-label'), tag: document.activeElement.tagName })`, returnByValue: true })
  const cur = JSON.parse(p.result.value)
  console.log(`[${i}] focus:`, p.result.value)
  if (cur.aria === 'Send') { found = true; break }
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 })
  await new Promise(r => setTimeout(r, 250))
}
if (!found) {
  // Vòng cuối: nếu Tab đã đi qua hết mà chưa thấy, đọc lại một lần nữa.
  const p = await send('Runtime.evaluate', { expression: `JSON.stringify({ aria: document.activeElement.getAttribute('aria-label') })`, returnByValue: true })
  console.log('final focus:', p.result.value)
  found = JSON.parse(p.result.value).aria === 'Send'
}
if (found) {
  const clickResult = await send('Runtime.evaluate', { expression: `JSON.stringify({ clicked: document.activeElement.getAttribute('aria-label') })`, returnByValue: true })
  console.log('clicking:', clickResult.result.value)
  await send('Runtime.evaluate', { expression: `document.activeElement.click()` })
  await new Promise(r => setTimeout(r, 6000))
  const verify = await send('Runtime.evaluate', {
    expression: `JSON.stringify({ composers: [...document.querySelectorAll('[contenteditable="true"][role="textbox"]')].map(c => c.textContent.length), generating: !!document.querySelector('button[aria-label*="Stop"]') })`,
    returnByValue: true,
  })
  console.log('verify:', verify.result.value)
} else {
  console.log('Send button not reached via Tab')
}
ws.close()
process.exit(0)
