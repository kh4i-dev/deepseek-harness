// Composer safety guard. Every check is fail-closed: anything unproven stops the
// send. Selectors here were verified against the live conversation DOM:
//   composer container  [data-chatgpt-composer]
//   composer editor     [contenteditable="true"][role="textbox"][aria-label="Hỏi ChatGPT"]
//   canvas / writer     [data-oai-writing-block-surface], [data-writing-block-variant]
//   send control        button[aria-label="Gửi"] (replaces the voice button once text exists)
//   user turn           [data-conversation-role="user"] / [data-user-message-bubble]
import { delay } from './cdp.mjs'

export class GuardError extends Error {
  constructor(code, detail, evidence = {}) {
    super(`${code}: ${detail}`)
    this.name = 'GuardError'
    this.code = code
    this.detail = detail
    this.evidence = evidence
  }
}

const COMPOSER = '[data-chatgpt-composer] [contenteditable="true"][role="textbox"]'
const SEND_LABEL = /^(gửi|send)$/i
const STOP_LABEL = /^(dừng|stop|dừng tạo)$/i

// ProseMirror turns every payload newline into a paragraph break, so the editor
// renders `\n\n` where the payload had `\n`. Collapsing newline runs on both
// sides keeps the comparison exact for the text itself — any added, removed or
// altered word still differs — while staying independent of that rendering
// detail. Blank-line structure is the only thing this comparison cannot assert.
export const normalize = (value) => String(value ?? '')
  .replace(/\r\n/g, '\n')
  .replace(/\u00a0/g, ' ')
  .split('\n').map((line) => line.replace(/\s+$/, '')).join('\n')
  .replace(/\n+/g, '\n')
  .trim()

/** Empty the composer using the editor-native path and prove it took effect. */
export async function clearComposer(session) {
  await session.evaluate(`(() => {
    const editor = document.querySelector('[data-chatgpt-composer] [contenteditable="true"][role="textbox"]')
    if (!editor) return false
    editor.focus()
    document.execCommand('selectAll', false, null)
    document.execCommand('delete', false, null)
    return true
  })()`)
  await delay(400)
  const snapshot = await observe(session, null)
  return normalize(snapshot.editorText) === ''
}

/** One fresh observation of everything the guard and the verifier need. */
export async function observe(session, marker) {
  return session.evaluate(`(() => {
    const rect = (el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } }
    const marker = ${JSON.stringify(marker ?? null)}
    const container = document.querySelector('[data-chatgpt-composer]')
    const editor = container?.querySelector('[contenteditable="true"][role="textbox"]') ?? null
    const footer = container?.closest('[class*="ComposerLayoutFooter"]') ?? container
    const buttons = footer ? [...footer.querySelectorAll('button')].map((b) => ({
      ariaLabel: b.getAttribute('aria-label'), testid: b.getAttribute('data-testid'),
      disabled: b.disabled === true, ariaDisabled: b.getAttribute('aria-disabled') === 'true',
      rect: rect(b),
    })) : []
    const writingSurfaces = [...document.querySelectorAll('[data-oai-writing-block-surface], [data-writing-block-variant]')]
    const bubbles = [...document.querySelectorAll('[data-user-message-bubble]')]
    return {
      href: location.href,
      title: document.title,
      composerPresent: Boolean(container),
      editorPresent: Boolean(editor),
      editorAriaLabel: editor?.getAttribute('aria-label') ?? null,
      editorRole: editor?.getAttribute('role') ?? null,
      editorRect: editor ? rect(editor) : null,
      editorText: editor ? (editor.innerText || '') : null,
      editorInsideWritingBlock: Boolean(editor?.closest?.('[data-oai-writing-block-surface], [data-writing-block-variant]')),
      activeIsInsideWritingBlock: Boolean(document.activeElement?.closest?.('[data-oai-writing-block-surface], [data-writing-block-variant]')),
      writingSurfaceCount: writingSurfaces.length,
      buttons,
      sendButton: buttons.find((b) => ${SEND_LABEL.toString()}.test(b.ariaLabel ?? '')) ?? null,
      stopButton: buttons.find((b) => ${STOP_LABEL.toString()}.test(b.ariaLabel ?? '')) ?? null,
      userBubbleCount: bubbles.length,
      bubblesWithMarker: marker ? bubbles.filter((b) => (b.innerText || '').includes(marker)).length : null,
      bodyMarkerCount: marker ? ((document.body.innerText || '').split(marker).length - 1) : null,
      roleValues: [...document.querySelectorAll('[data-conversation-role]')].map((el) => el.getAttribute('data-conversation-role')),
    }
  })()`)
}

/** Require the tab to still be the intended conversation. */
function requireConversation(snapshot, conversationId, session) {
  const url = snapshot.href ?? ''
  if (!url.includes(`/c/${conversationId}`)) {
    throw new GuardError('WRONG_CONVERSATION', `tab url is ${url}`, { url, tabId: session.info.id })
  }
  if (snapshot.composerPresent !== true || snapshot.editorPresent !== true) {
    throw new GuardError('COMPOSER_NOT_FOUND', 'no verified composer editor in the page', snapshot)
  }
  if (snapshot.editorRole !== 'textbox') {
    throw new GuardError('COMPOSER_NOT_A_TEXTBOX', `editor role is ${snapshot.editorRole}`, snapshot)
  }
  if (snapshot.editorInsideWritingBlock === true || snapshot.activeIsInsideWritingBlock === true) {
    throw new GuardError('CANVAS_FOCUSED', 'the focused editor belongs to a writing block, not the conversation composer', snapshot)
  }
  const r = snapshot.editorRect
  if (!r || r.w <= 0 || r.h <= 0) throw new GuardError('COMPOSER_NOT_VISIBLE', `composer rect ${JSON.stringify(r)}`, snapshot)
}

/**
 * Type a payload into the verified conversation composer and return fresh
 * evidence. Refuses when the composer holds an owner draft, when the composer
 * cannot be verified, or when the readback does not match exactly. Never clicks
 * send — that is `guardedSend`'s separate step.
 */
export async function typePayload(session, { conversationId, body }) {
  const before = await observe(session, null)
  requireConversation(before, conversationId, session)

  if (normalize(before.editorText) !== '') {
    throw new GuardError('OWNER_DRAFT_PRESENT', 'the composer already holds text; refusing to overwrite it', { existing: before.editorText })
  }
  if (before.stopButton) {
    throw new GuardError('TURN_IN_FLIGHT', 'a stop control is present, a turn is already running', before)
  }

  await session.clickSelector(COMPOSER)
  await delay(150)
  await session.insertText(body)
  await delay(400)

  const after = await observe(session, null)
  requireConversation(after, conversationId, session)

  const typed = normalize(after.editorText)
  const wanted = normalize(body)
  if (typed !== wanted) {
    const composerCleared = await clearComposer(session)
    throw new GuardError('READBACK_MISMATCH', 'composer content does not match the payload exactly', {
      wantedHead: wanted.slice(0, 120), typedHead: typed.slice(0, 120), wantedLength: wanted.length, typedLength: typed.length, composerCleared,
    })
  }
  if (!after.sendButton || after.sendButton.disabled === true || after.sendButton.ariaDisabled === true) {
    const composerCleared = await clearComposer(session)
    throw new GuardError('SEND_CONTROL_UNAVAILABLE', 'no enabled send control after typing', { buttons: after.buttons, composerCleared })
  }
  return { before, after, typed }
}

/** Click send through a freshly observed target and verify the turn landed once. */
export async function guardedSend(session, { conversationId, body, marker }) {
  const typed = await typePayload(session, { conversationId, body })

  // Mark the live send button, then click that exact element.
  const marked = await session.evaluate(`(() => {
    for (const el of document.querySelectorAll('[data-axio-send-target]')) el.removeAttribute('data-axio-send-target')
    const container = document.querySelector('[data-chatgpt-composer]')
    const footer = container?.closest('[class*="ComposerLayoutFooter"]') ?? container
    const button = [...(footer?.querySelectorAll('button') ?? [])].find((b) => ${SEND_LABEL.toString()}.test(b.getAttribute('aria-label') ?? ''))
    if (!button) return null
    button.setAttribute('data-axio-send-target', '1')
    const r = button.getBoundingClientRect()
    return { ariaLabel: button.getAttribute('aria-label'), rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } }
  })()`)
  if (!marked) throw new GuardError('SEND_CONTROL_UNAVAILABLE', 'send control vanished between observation and click', typed)

  const clicked = await session.clickSelector('[data-axio-send-target]')

  // Verify the turn landed exactly once and the composer released.
  const deadline = Date.now() + 30_000
  let final = await observe(session, marker)
  while (Date.now() < deadline) {
    if ((final.bubblesWithMarker ?? 0) >= 1 && normalize(final.editorText) === '') break
    await delay(700)
    final = await observe(session, marker)
  }
  await session.evaluate(`document.querySelectorAll('[data-axio-send-target]').forEach((el) => el.removeAttribute('data-axio-send-target'))`)

  const evidence = {
    conversationId, marker,
    url: final.href,
    tabId: session.info.id,
    typedLength: typed.typed.length,
    sendControl: marked,
    clickPoint: clicked,
    userBubblesBefore: typed.before.userBubbleCount,
    userBubblesAfter: final.userBubbleCount,
    bubblesWithMarker: final.bubblesWithMarker,
    bodyMarkerCount: final.bodyMarkerCount,
    composerReleased: normalize(final.editorText) === '',
    canvasSurfacesBefore: typed.before.writingSurfaceCount,
    canvasSurfacesAfter: final.writingSurfaceCount,
  }
  if ((final.bubblesWithMarker ?? 0) !== 1) {
    throw new GuardError('SENT_NOT_ONCE', `expected the marker in exactly one user turn, saw ${final.bubblesWithMarker}`, evidence)
  }
  if (evidence.composerReleased !== true) throw new GuardError('COMPOSER_NOT_RELEASED', 'composer still holds text after send', evidence)
  return evidence
}

/** Read the user turns as rendered right now. */
export async function readUserBubbles(session) {
  return session.evaluate(`[...document.querySelectorAll('[data-user-message-bubble]')]
    .map((el) => (el.innerText || '').replace(/\\u00a0/g, ' ').trim())`)
}

/**
 * Read the assistant responses. `[data-dil-response]` holds one node per
 * assistant message with the rendered text and no screen-reader label, which the
 * 1x1 `[data-conversation-role]` markers do not provide.
 */
export async function readResponses(session) {
  return session.evaluate(`[...document.querySelectorAll('[data-dil-response]')]
    .map((el) => (el.innerText || '').replace(/\\u00a0/g, ' ').trim())`)
}
