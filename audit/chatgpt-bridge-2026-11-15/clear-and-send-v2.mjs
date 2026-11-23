// Clear composer, type nudge, find and click the real send button.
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
const focus = `document.querySelector('[contenteditable="true"][role="textbox"]')?.focus()`
// 1. Clear accumulated text.
await send('Runtime.evaluate', { expression: focus })
await new Promise(r => setTimeout(r, 300))
await send('Input.dispatchKeyEvent', { type: 'keyDown', modifiers: 2, key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65 })
await send('Input.dispatchKeyEvent', { type: 'keyUp', modifiers: 2, key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65 })
await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46 })
await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46 })
await new Promise(r => setTimeout(r, 400))
// 2. Type the nudge.
await send('Input.insertText', { text: 'Trả lời progress update AXIOREN-REVIEW-15-PROGRESS phía trên: chấp nhận như REVIEW-15 progress không? Tiếp theo: host-loader introspection hay G4?' })
await new Promise(r => setTimeout(r, 800))
// 3. Find the send button across the whole document.
const probe = await send('Runtime.evaluate', {
  expression: `JSON.stringify((() => {
    const composer = document.querySelector('[contenteditable="true"][role="textbox"]')
    const candidates = [...document.querySelectorAll('button')]
      .filter(b => {
        const label = (b.getAttribute('aria-label') ?? b.getAttribute('data-testid') ?? '').toLowerCase()
        return label.includes('send') || label.includes('gửi') || label.includes('submit')
      })
      .map(b => ({ label: b.getAttribute('aria-label') ?? b.getAttribute('data-testid'), disabled: b.disabled, visible: b.offsetParent !== null }))
    return { composerLen: composer?.textContent.length ?? 0, candidates }
  })())`,
  returnByValue: true,
})
console.log('PROBE:', probe.result.value.slice(0, 500))
const parsed = JSON.parse(probe.result.value)
const btn = parsed.candidates.find(b => b.visible && !b.disabled)
if (!btn) { ws.close(); throw new Error('no enabled visible send button: ' + probe.result.value.slice(0, 300)) }
// 4. Click it.
await send('Runtime.evaluate', {
  expression: `(() => {
    const btn = [...document.querySelectorAll('button')].find(b => {
      const label = (b.getAttribute('aria-label') ?? b.getAttribute('data-testid') ?? '').toLowerCase()
      return (label.includes('send') || label.includes('gửi') || label.includes('submit')) && !b.disabled && b.offsetParent !== null
    })
    btn?.click()
    return btn ? 'clicked: ' + (btn.getAttribute('aria-label') ?? btn.getAttribute('data-testid')) : 'none'
  })()`,
  returnByValue: true,
})
await new Promise(r => setTimeout(r, 3000))
const final = await send('Runtime.evaluate', { expression: `document.querySelector('[contenteditable="true"][role="textbox"]')?.textContent?.length ?? 0`, returnByValue: true })
ws.close()
console.log('COMPOSER AFTER CLICK:', final.result.value)
console.log(final.result.value === 0 ? 'SENT ✓' : 'NOT SENT')
process.exit(0)
