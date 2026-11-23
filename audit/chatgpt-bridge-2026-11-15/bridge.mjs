// Persistent bidirectional bridge state. The browser is only ever touched when
// the durable state says the request has not been sent yet, so a reconnect or a
// retry can never duplicate a message.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { CdpPage, delay } from './cdp.mjs'
import { guardedSend, observe, readResponses, readUserBubbles, GuardError } from './guard.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
export const STATE_PATH = path.join(here, 'state', 'bridge-state.json')
export const CONVERSATION_ID = '6af5da45-a8c8-83ec-89c2-36ac80318609'
export const CONVERSATION_URL = `https://chatgpt.com/c/${CONVERSATION_ID}`

const fingerprint = (value) => createHash('sha256').update(String(value)).digest('hex').slice(0, 16)

export class BridgeStateError extends Error {
  constructor(code, detail) { super(`${code}: ${detail}`); this.name = 'BridgeStateError'; this.code = code }
}

const emptyState = () => ({
  version: 1,
  conversationId: CONVERSATION_ID,
  conversationUrl: CONVERSATION_URL,
  goalId: null,
  browserSessionId: null,
  lastSentMessageId: null,
  lastSentFingerprint: null,
  lastReceivedResponseId: null,
  lastReceivedFingerprint: null,
  checkpoint: null,
  pendingRequests: {},
  requests: {},
  retryCounters: {},
  lastBridgeError: null,
  bridgeStatus: 'NEW',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
})

export function loadState() {
  if (!fs.existsSync(STATE_PATH)) return emptyState()
  const parsed = JSON.parse(fs.readFileSync(STATE_PATH, 'utf8'))
  if (parsed.version !== 1) throw new BridgeStateError('STATE_VERSION', `unsupported state version ${parsed.version}`)
  if (parsed.conversationId !== CONVERSATION_ID) throw new BridgeStateError('STATE_CONVERSATION', 'state belongs to another conversation')
  return { ...emptyState(), ...parsed }
}

export function saveState(state) {
  fs.mkdirSync(path.dirname(STATE_PATH), { recursive: true })
  state.updatedAt = new Date().toISOString()
  const tmp = `${STATE_PATH}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2))
  fs.renameSync(tmp, STATE_PATH)
  return state
}

export function nextRequestId(state) {
  const used = Object.keys(state.requests).filter((id) => /^AXIOREN-REVIEW-\d+$/.test(id))
    .map((id) => Number(id.replace('AXIOREN-REVIEW-', '')))
  const next = used.length ? Math.max(...used) + 1 : 1
  return `AXIOREN-REVIEW-${next}`
}

/** Compose the review body sent into the conversation. */
export function composeReview({ requestId, phase, gitHead, gitDirty, goalStatus, changes, tests, findings, questions, nextActions }) {
  return [
    `AXIOREN-REVIEW request ${requestId}`,
    '',
    'AXIOREN BRIDGE ONLINE — INDEPENDENT AUDIT REMEDIATION',
    '',
    `Phase / gate: ${phase}`,
    `Git HEAD: ${gitHead} (${gitDirty})`,
    `Goal status: ${goalStatus}`,
    '',
    'Changes since the previous review:',
    ...changes.map((c) => `- ${c}`),
    '',
    'Tests and runtime evidence:',
    ...tests.map((t) => `- ${t}`),
    '',
    'Findings / blockers:',
    ...findings.map((f) => `- ${f}`),
    '',
    'Questions I need you to assess:',
    ...questions.map((q, i) => `${i + 1}. ${q}`),
    '',
    'Planned next actions:',
    ...nextActions.map((n) => `- ${n}`),
  ].join('\n')
}

/** Attach to the existing conversation tab, reusing it. */
export async function attach() {
  const session = await CdpPage.attach(CONVERSATION_ID)
  const snapshot = await observe(session, null)
  if (!String(snapshot.href).includes(`/c/${CONVERSATION_ID}`)) {
    session.close()
    throw new GuardError('WRONG_CONVERSATION', `attached tab is ${snapshot.href}`, { href: snapshot.href })
  }
  return { session, snapshot }
}

/**
 * Send one review, exactly once. A duplicate requestId is refused from durable
 * state without touching the browser.
 */
export async function sendReview({ requestId, body, goalId = null }) {
  const state = loadState()
  state.goalId = goalId ?? state.goalId
  const existing = state.requests[requestId]
  if (existing?.status === 'sent' || existing?.status === 'answered') {
    throw new BridgeStateError('DUPLICATE_REQUEST', `${requestId} was already ${existing.status}`)
  }

  const marker = requestId
  const { session, snapshot } = await attach()
  state.browserSessionId = session.info.id
  state.requests[requestId] = {
    status: 'pending', attempts: 1, bodyLength: body.length,
    bodyFingerprint: fingerprint(body), sentAt: null, createdAt: new Date().toISOString(),
  }
  state.pendingRequests[requestId] = { since: new Date().toISOString(), attempts: 1 }
  saveState(state)

  try {
    const evidence = await guardedSend(session, { conversationId: CONVERSATION_ID, body, marker })
    const after = await observe(session, marker)
    state.requests[requestId] = {
      ...state.requests[requestId], status: 'sent', sentAt: new Date().toISOString(),
      userBubbles: after.userBubbleCount,
    }
    state.lastSentMessageId = `${requestId}@${evidence.userBubblesAfter}`
    state.lastSentFingerprint = fingerprint(body)
    state.checkpoint = { stage: 'CHATGPT_WEB_REQUEST', requestId, at: new Date().toISOString() }
    state.bridgeStatus = 'AWAITING_RESPONSE'
    delete state.pendingRequests[requestId]
    saveState(state)
    return { evidence, snapshotBefore: { href: snapshot.href, userBubbleCount: snapshot.userBubbleCount } }
  } catch (error) {
    state.requests[requestId] = { ...state.requests[requestId], status: 'failed', error: `${error.code ?? error.name}: ${error.message}` }
    state.lastBridgeError = { requestId, code: error.code ?? error.name, message: error.message, at: new Date().toISOString() }
    state.retryCounters[requestId] = (state.retryCounters[requestId] ?? 0) + 1
    saveState(state)
    throw error
  } finally {
    session.close()
  }
}

/**
 * Wait for the assistant turn that answers `requestId`. Returns the rendered
 * text plus the identity of the turn that carried it.
 */
export async function awaitResponse({ requestId, timeoutMs = 180_000, pollMs = 2000 }) {
  const state = loadState()
  if (state.requests[requestId]?.status === 'answered') return state.requests[requestId].response
  const { session } = await attach()
  try {
    const before = await observe(session, requestId)
    if ((before.bubblesWithMarker ?? 0) !== 1) {
      throw new GuardError('MARKER_NOT_PRESENT', `expected the request marker exactly once, saw ${before.bubblesWithMarker}`)
    }
    // The transcript is virtualized: an older answer can leave the DOM when a new
    // one arrives, so the response count is not monotonic. Attribution therefore
    // uses the request-id echo in the answer, with a fallback of "the last answer
    // changed after this request was sent".
    const baselineResponses = await readResponses(session)
    const baselineLast = baselineResponses[baselineResponses.length - 1] ?? ''
    const userBubbles = (await readUserBubbles(session)).length
    const deadline = Date.now() + timeoutMs
    let previous = ''
    let stable = 0
    // Replies already stored in state are never candidates again: with list
    // virtualization the newest answer can be the ONLY one in the DOM at attach
    // time, so "changed after send" is not a reliable signal on its own.
    const processed = new Set(Object.values(state.requests ?? {}).map((r) => r?.response?.fingerprint).filter(Boolean))
    while (Date.now() < deadline) {
      const responses = await readResponses(session)
      const last = responses[responses.length - 1] ?? ''
      const lastFingerprint = fingerprint(last)
      // Structural echo: the answer HEADERS with the request id or carries an
      // explicit "Review ID: <id>" line. A reply that merely MENTIONS the next
      // id in a closing line ("NEXT REPORT: AXIOREN-REVIEW-8") does not match.
      const strongEcho = last.trimStart().startsWith(requestId) || last.includes(`Review ID: ${requestId}`)
      const changedAfterSend = last !== '' && last !== baselineLast
      const attributed = (strongEcho || changedAfterSend) && !processed.has(lastFingerprint)
      if (attributed) {
        if (last === previous) stable += 1; else stable = 0
        previous = last
        const stillRunning = (await observe(session, requestId)).stopButton !== null
        if (stable >= 2 && !stillRunning && last.trim()) {
          const response = {
            turnIndex: responses.length - 1,
            responseId: `response-${fingerprint(last)}`,
            fingerprint: fingerprint(last),
            text: last,
            attribution: strongEcho ? 'request-id-echo' : 'new-answer-after-send',
            echoesRequest: strongEcho,
            userBubbles,
            receivedAt: new Date().toISOString(),
          }
          state.requests[requestId] = { ...state.requests[requestId], status: 'answered', response }
          state.lastReceivedResponseId = response.responseId
          state.lastReceivedFingerprint = response.fingerprint
          state.checkpoint = { stage: 'CHATGPT_RESPONSE_RECEIVED', requestId, at: response.receivedAt }
          state.bridgeStatus = 'RESPONSE_RECEIVED'
          saveState(state)
          return response
        }
      }
      await delay(pollMs)
    }
    throw new GuardError('RESPONSE_TIMEOUT', `no completed assistant turn within ${timeoutMs} ms for ${requestId}`)
  } finally {
    session.close()
  }
}
