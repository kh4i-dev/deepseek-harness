import { CdpPage } from './cdp.mjs'
const page = await CdpPage.attach('6af5da45-a8c8-83ec-89c2-36ac80318609')
const r = await page.evaluate(`({
  bodyLen: document.body.innerText.length,
  msgs: document.querySelectorAll('[data-message-author-role]').length,
  userMsgs: document.querySelectorAll('[data-message-author-role="user"]').length,
  composer: !!document.querySelector('[data-chatgpt-composer]'),
  title: document.title,
  url: location.href,
})`)
console.log(JSON.stringify(r, null, 1))
const tail = await page.evaluate(`(() => {
  const els = document.querySelectorAll('[data-message-author-role="user"]')
  const l = els[els.length - 1]
  return l ? l.textContent.slice(0, 200) : null
})()`)
console.log('last user bubble:', JSON.stringify(tail))
await page.close()
process.exit(0)
