import { CdpPage } from './cdp.mjs'
const page = await CdpPage.attach('6af5da45-a8c8-83ec-89c2-36ac80318609')
const r = await page.evaluate(`(() => {
  const c = document.querySelector('[data-chatgpt-composer]')
  const editor = c ? c.querySelector('[contenteditable="true"]') : null
  const imgs = c ? c.querySelectorAll('img').length : -1
  const sendBtn = [...document.querySelectorAll('button')].find(b => /^(send|gửi)$/i.test(b.getAttribute('aria-label') || ''))
  const stopBtn = [...document.querySelectorAll('button')].some(b => /stop/i.test(b.getAttribute('aria-label') || ''))
  const userBubbles = document.querySelectorAll('[data-message-author-role="user"]').length
  const allBubbles = document.querySelectorAll('[data-message-id]').length
  return {
    editorText: editor ? editor.textContent : null,
    editorLen: editor ? editor.textContent.length : -1,
    chips: imgs,
    sendDisabled: sendBtn ? sendBtn.disabled : 'no-send-btn',
    stopPresent: stopBtn,
    userBubbles,
    allBubbles,
    lastUser: (() => { const els = document.querySelectorAll('[data-message-author-role="user"]'); const l = els[els.length-1]; return l ? (l.textContent||'').slice(0,120) : null })(),
  }
})()`)
console.log(JSON.stringify(r, null, 1))
await page.close()
process.exit(0)
