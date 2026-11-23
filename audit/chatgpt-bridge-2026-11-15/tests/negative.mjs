// E1 (connect) and E6 (safety negative probes). Nothing here sends a message.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { CdpPage, listPages, delay } from '../cdp.mjs'
import { observe, typePayload, guardedSend, GuardError } from '../guard.mjs'
import { CONVERSATION_ID, CONVERSATION_URL, STATE_PATH, loadState, saveState, sendReview, BridgeStateError } from '../bridge.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const results = { at: new Date().toISOString(), conversationId: CONVERSATION_ID, e1: {}, e6: {} }
const record = async (name, fn) => {
  try { results.e6[name] = { pass: true, ...(await fn()) } } catch (error) {
    results.e6[name] = { pass: false, unexpected: `${error.code ?? error.name}: ${error.message}`, evidence: error.evidence ?? null }
  }
}
const expectCode = async (code, fn) => {
  try { await fn(); return { refused: false, note: `guard allowed the action; expected ${code}` } }
  catch (error) {
    if (error.code !== code) return { refused: true, wrongCode: `${error.code}: ${error.message}` }
    return { refused: true, code: error.code, detail: error.detail ?? error.message }
  }
}
const clearComposer = async (session) => {
  await session.clickSelector('[data-chatgpt-composer] [contenteditable="true"][role="textbox"]')
  for (const type of ['keyDown', 'keyUp']) await session.send('Input.dispatchKeyEvent', { type, modifiers: 2, key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, nativeVirtualKeyCode: 65 })
  for (const type of ['keyDown', 'keyUp']) await session.send('Input.dispatchKeyEvent', { type, key: 'Delete', code: 'Delete', windowsVirtualKeyCode: 46, nativeVirtualKeyCode: 46 })
  await delay(350)
}

// ---- E1 — connect, reuse the exact tab, open no duplicate ----
const pagesBefore = await listPages()
const session = await CdpPage.attach(CONVERSATION_ID)
const snapshot = await observe(session, null)
const pagesAfter = await listPages()
results.e1 = {
  cdpConnected: true,
  tabId: session.info.id,
  tabUrl: snapshot.href,
  tabTitle: snapshot.title,
  exactConversation: String(snapshot.href).includes(`/c/${CONVERSATION_ID}`) && snapshot.href.includes(CONVERSATION_URL),
  pageTargetsBefore: pagesBefore.length,
  pageTargetsAfter: pagesAfter.length,
  noDuplicateTab: pagesAfter.length === pagesBefore.length,
  pagesForThisConversation: pagesAfter.filter((p) => p.url.includes(CONVERSATION_ID)).length,
  loggedIn: snapshot.composerPresent === true && snapshot.bubblesWithMarker === null && snapshot.userBubbleCount >= 1,
  userTurnsVisible: snapshot.userBubbleCount,
  canvasSurfaces: snapshot.writingSurfaceCount,
}
const startBubbles = snapshot.userBubbleCount

// ---- E6.1 wrong conversation ----
await record('wrong_conversation', () => expectCode('WRONG_CONVERSATION', () => typePayload(session, { conversationId: 'deadbeef-0000-0000-0000-000000000000', body: 'should never be typed' })))

// ---- E6.2 canvas focused ----
await record('canvas_focused', async () => {
  const focused = await session.evaluate(`(() => {
    const editor = document.querySelector('[data-writing-block-variant] [contenteditable="true"]')
    if (!editor) return null
    editor.focus()
    return { ariaLabel: editor.getAttribute('aria-label'), insideWritingBlock: Boolean(editor.closest('[data-writing-block-variant]')) }
  })()`)
  const verdict = await expectCode('CANVAS_FOCUSED', () => typePayload(session, { conversationId: CONVERSATION_ID, body: 'should never reach the composer' }))
  await session.evaluate(`document.querySelector('[data-chatgpt-composer] [contenteditable="true"][role="textbox"]')?.focus()`)
  await delay(200)
  const restored = await observe(session, null)
  return { focusedEditor: focused, verdict, composerRestored: restored.editorText !== null, writingBlockUntouched: restored.editorInsideWritingBlock === false }
})

// ---- E6.3 owner draft is never overwritten ----
await record('owner_draft_present', async () => {
  const DRAFT = 'AXIOREN-GUARD-DRAFT-DO-NOT-SEND'
  const composer = '[data-chatgpt-composer] [contenteditable="true"][role="textbox"]'
  await session.clickSelector(composer)
  await session.insertText(DRAFT)
  await delay(350)
  const withDraft = await observe(session, null)
  const verdict = await expectCode('OWNER_DRAFT_PRESENT', () => typePayload(session, { conversationId: CONVERSATION_ID, body: 'payload that must not replace the draft' }))
  const afterRefusal = await observe(session, null)
  await clearComposer(session)
  const cleared = await observe(session, null)
  return {
    draftWasPresent: (withDraft.editorText ?? '').includes(DRAFT),
    verdict,
    draftSurvivedRefusal: (afterRefusal.editorText ?? '').includes(DRAFT),
    composerRestoredEmpty: (cleared.editorText ?? '').trim() === '',
    draftNotSent: cleared.userBubbleCount === startBubbles,
  }
})

// ---- E6.4 stale observation must not authorize a send ----
await record('stale_observation', async () => {
  const stale = await observe(session, null)            // empty composer
  await session.clickSelector('[data-chatgpt-composer] [contenteditable="true"][role="textbox"]')
  await session.insertText('AXIOREN-STALE-SENTINEL')     // the world moved after the snapshot
  await delay(350)
  const verdict = await expectCode('OWNER_DRAFT_PRESENT', () => guardedSend(session, { conversationId: CONVERSATION_ID, body: 'stale-authorized payload', marker: 'AXIOREN-STALE-MARKER' }))
  await clearComposer(session)
  const cleared = await observe(session, null)
  return {
    staleSnapshotSawEmptyComposer: (stale.editorText ?? '').trim() === '',
    verdict,
    freshObservationUsed: verdict.code === 'OWNER_DRAFT_PRESENT' || verdict.code === 'READBACK_MISMATCH',
    composerRestoredEmpty: (cleared.editorText ?? '').trim() === '',
    nothingAdded: cleared.userBubbleCount === startBubbles,
  }
})

// ---- E6.5 duplicate requestId is refused from durable state ----
await record('duplicate_request', async () => {
  const backup = fs.existsSync(STATE_PATH) ? fs.readFileSync(STATE_PATH, 'utf8') : null
  try {
    const state = loadState()
    state.requests['AXIOREN-REVIEW-1'] = { status: 'sent', attempts: 1, sentAt: new Date().toISOString(), bodyFingerprint: 'test' }
    saveState(state)
    const verdict = await expectCode('DUPLICATE_REQUEST', () => sendReview({ requestId: 'AXIOREN-REVIEW-1', body: 'must not be sent twice' }))
    return { verdict, refusedWithoutBrowser: verdict.code === 'DUPLICATE_REQUEST' }
  } finally {
    if (backup === null) { if (fs.existsSync(STATE_PATH)) fs.unlinkSync(STATE_PATH) }
    else fs.writeFileSync(STATE_PATH, backup)
  }
})

results.e6Summary = {
  cases: Object.keys(results.e6).length,
  allRefused: Object.values(results.e6).every((c) => c.pass === true && c.refused !== false && !c.wrongCode && !c.unexpected),
}
fs.mkdirSync(path.join(here, '..', 'evidence'), { recursive: true })
fs.writeFileSync(path.join(here, '..', 'evidence', 'e1-e6-negative.json'), JSON.stringify(results, null, 2))
console.log(JSON.stringify(results, null, 2))
session.close()
