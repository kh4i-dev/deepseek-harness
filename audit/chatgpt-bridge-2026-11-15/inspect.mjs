// Read-only reconnaissance of the live conversation DOM, to build the composer
// guard against real selectors instead of guessed ones.
import { CdpPage } from './cdp.mjs'

const CONVERSATION = process.argv[2] ?? '6af5da45-a8c8-83ec-89c2-36ac80318609'
const session = await CdpPage.attach(CONVERSATION)

const probe = `(() => {
  const rect = (el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } }
  const describe = (el) => el ? {
    tag: el.tagName, id: el.id || null,
    cls: typeof el.className === 'string' ? el.className.slice(0, 120) : null,
    editable: el.getAttribute('contenteditable'),
    testid: el.getAttribute('data-testid'),
    role: el.getAttribute('role'),
    ariaLabel: el.getAttribute('aria-label'),
    rect: rect(el),
  } : null
  const editables = [...document.querySelectorAll('[contenteditable="true"]')].map(describe)
  const buttons = [...document.querySelectorAll('button')].map((b) => ({
    testid: b.getAttribute('data-testid'), ariaLabel: b.getAttribute('aria-label'),
    disabled: b.disabled, rect: rect(b),
  })).filter((b) => b.rect.w > 0 && b.rect.h > 0)
  const messages = [...document.querySelectorAll('[data-message-author-role]')].map((m) => ({
    role: m.getAttribute('data-message-author-role'),
    id: m.getAttribute('data-message-id'),
    text: (m.innerText || '').trim().slice(0, 120),
  }))
  return {
    href: location.href,
    title: document.title,
    readyState: document.readyState,
    visibilityState: document.visibilityState,
    activeElement: describe(document.activeElement),
    promptTextarea: describe(document.querySelector('#prompt-textarea')),
    contentEditables: editables,
    visibleButtons: buttons.slice(0, 25),
    sendButton: describe(document.querySelector('[data-testid="send-button"]')),
    composerSubmit: describe(document.querySelector('#composer-submit-button')),
    stopButton: describe(document.querySelector('[data-testid="stop-button"]')),
    writingBlocks: document.querySelectorAll('.writing-block, [data-testid="writing-block"]').length,
    canvasFullscreen: Boolean(document.querySelector('#custom-canvas, [data-testid*="canvas"]')),
    injectedFullscreenCss: [...document.querySelectorAll('style')].some((s) => /writing-block|canvas/i.test(s.textContent || '')),
    messageCount: messages.length,
    lastMessages: messages.slice(-3),
    streaming: Boolean(document.querySelector('[data-testid="stop-button"]')),
  }
})()`

const report = await session.evaluate(probe)
console.log(JSON.stringify({ tab: session.info, ...report }, null, 2))
session.close()
