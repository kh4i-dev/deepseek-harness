// One-shot submit of the already-typed AXIOREN-REVIEW-12 draft through
// overlay-bypassing submit paths (DOM click, then Enter key), each verified
// exactly-once. The draft is verified against the saved payload before any
// submit; nothing is retyped.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { CdpPage, delay } from './cdp.mjs'
import { observe, normalize, GuardError } from './guard.mjs'
import { CONVERSATION_ID, loadState, saveState } from './bridge.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const requestId = 'AXIOREN-REVIEW-12'
const body = fs.readFileSync(path.join(here, 'evidence', `sent-${requestId}.txt`), 'utf8')

const session = await CdpPage.attach(CONVERSATION_ID)
const attempts = []
const state = loadState()
try {
  const before = await observe(session, requestId)
  if ((before.bubblesWithMarker ?? 0) !== 0) {
    throw new GuardError('MARKER_ALREADY_PRESENT', `marker already in ${before.bubblesWithMarker} user turn(s); refusing to send again`)
  }
  if (normalize(before.editorText) !== normalize(body)) {
    throw new GuardError('DRAFT_MISMATCH', 'composer draft does not match the saved payload exactly', {
      draft: normalize(before.editorText).length, payload: normalize(body).length,
    })
  }

  /** Wait for the turn to land exactly once and the composer to release. */
  const waitForLanding = async (label) => {
    const deadline = Date.now() + 30_000
    let final = await observe(session, requestId)
    while (Date.now() < deadline) {
      if ((final.bubblesWithMarker ?? 0) >= 1 && normalize(final.editorText) === '') break
      await delay(700)
      final = await observe(session, requestId)
    }
    attempts.push({
      label,
      bubblesWithMarker: final.bubblesWithMarker,
      composerReleased: normalize(final.editorText) === '',
      userBubblesAfter: final.userBubbleCount,
    })
    if ((final.bubblesWithMarker ?? 0) === 1 && normalize(final.editorText) === '') return final
    return null
  }

  // Path 1: DOM click on the send button — the click event bubbles to the
  // React root regardless of what overlays the button for hit-testing.
  const clicked = await session.evaluate(`(() => {
    const container = document.querySelector('[data-chatgpt-composer]')
    const footer = container?.closest('[class*="ComposerLayoutFooter"]') ?? container
    const send = [...(footer?.querySelectorAll('button') ?? [])].find((b) => /^(gửi|send)$/i.test(b.getAttribute('aria-label') ?? ''))
    if (!send || send.disabled) return false
    send.click()
    return true
  })()`)
  attempts.push({ label: 'dom-click-dispatched', ok: clicked === true })
  let final = clicked === true ? await waitForLanding('dom-click') : null

  // Path 2: focus the composer and press Enter through real input events.
  if (final === null) {
    await session.clickSelector('[data-chatgpt-composer] [contenteditable="true"][role="textbox"]')
    await delay(200)
    for (const type of ['keyDown', 'keyUp']) {
      await session.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13, text: '\r' })
    }
    final = await waitForLanding('enter-key')
  }

  if (final === null) {
    throw new GuardError('SUBMIT_FAILED', 'neither DOM click nor Enter key posted the draft', { attempts })
  }

  state.requests[requestId] = {
    ...(state.requests[requestId] ?? {}),
    status: 'sent',
    sentAt: new Date().toISOString(),
    userBubbles: final.userBubbleCount,
    submitPath: attempts.filter((a) => a.bubblesWithMarker !== undefined).at(-1)?.label,
  }
  state.lastSentMessageId = `${requestId}@${final.userBubbleCount}`
  state.checkpoint = { stage: 'CHATGPT_WEB_REQUEST', requestId, at: new Date().toISOString() }
  state.bridgeStatus = 'AWAITING_RESPONSE'
  saveState(state)
  console.log('SENT', JSON.stringify({ requestId, via: attempts.filter((a) => a.bubblesWithMarker !== undefined).at(-1)?.label, userBubbles: final.userBubbleCount }, null, 2))
} catch (error) {
  state.lastBridgeError = { requestId, code: error.code ?? error.name, message: error.message, at: new Date().toISOString() }
  saveState(state)
  console.log('ATTEMPTS', JSON.stringify(attempts, null, 2))
  throw error
} finally {
  session.close()
}
