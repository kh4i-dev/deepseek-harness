// Read-only diagnostic: why does the send click not post? Hit-test the send
// button center, inspect overlays and focus. Sends nothing.
import { CdpPage } from './cdp.mjs'
import { CONVERSATION_ID } from './bridge.mjs'

const session = await CdpPage.attach(CONVERSATION_ID)
try {
  const out = await session.evaluate(`(() => {
    const rect = (el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } }
    const container = document.querySelector('[data-chatgpt-composer]')
    const footer = container?.closest('[class*="ComposerLayoutFooter"]') ?? container
    const send = [...(footer?.querySelectorAll('button') ?? [])].find((b) => /^(gửi|send)$/i.test(b.getAttribute('aria-label') ?? ''))
    const describe = (el) => el ? {
      tag: el.tagName,
      aria: el.getAttribute('aria-label'),
      testid: el.getAttribute('data-testid'),
      cls: String(el.className ?? '').slice(0, 90),
      rect: rect(el),
    } : null
    const target = send ? rect(send) : null
    const cx = target ? target.x + target.w / 2 : null
    const cy = target ? target.y + target.h / 2 : null
    const at = (cx !== null) ? document.elementFromPoint(cx, cy) : null
    const editor = document.querySelector('[data-chatgpt-composer] [contenteditable="true"][role="textbox"]')
    return {
      sendFound: Boolean(send),
      sendRect: target,
      clickPoint: cx !== null ? { x: cx, y: cy } : null,
      elementAtPoint: describe(at),
      elementAtPointIsSend: at === send || Boolean(at?.closest?.('button')) === Boolean(send),
      atClosestButton: describe(at?.closest?.('button')),
      activeElement: describe(document.activeElement),
      editorHasFocus: document.activeElement === editor,
      editorTextLength: (editor?.innerText ?? '').length,
      sendState: send ? { disabled: send.disabled, ariaDisabled: send.getAttribute('aria-disabled'), dataDisabled: send.getAttribute('data-disabled'), type: send.getAttribute('type'), form: send.getAttribute('form') } : null,
      footerButtons: [...(footer?.querySelectorAll('button') ?? [])].map((b) => ({ aria: b.getAttribute('aria-label'), testid: b.getAttribute('data-testid'), rect: rect(b) })),
      dialogs: [...document.querySelectorAll('[role=dialog]')].map((d) => ({ aria: d.getAttribute('aria-label'), rect: rect(d) })),
      viewport: { w: innerWidth, h: innerHeight, scrollY: scrollY, dpr: devicePixelRatio },
    }
  })()`)
  console.log(JSON.stringify(out, null, 2))
} finally {
  session.close()
}
