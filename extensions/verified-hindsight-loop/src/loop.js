/**
 * The deterministic inner-loop controller: breaker state, verification gating,
 * FAIL→PASS promotion, and scope-limited recall injection.
 *
 * Cordis-free by design — every method takes plain payloads, so the whole state
 * machine is testable without booting a harness. `index.js` wires these methods
 * onto the native tool/agent waterfalls.
 * @module verified-hindsight-loop/loop
 */
import path from 'node:path'
import { errorSignature, normalizeFailure } from './signature.js'
import { TraceStore } from './trace.js'
import { pruneFailureLog, runVerification } from './verification.js'
import { redactSecrets } from './scrubber.js'
import { HindsightClient } from './hindsight-client.js'

export const DEFAULT_VERIFY_TOOLS = ['*edit*', '*write*', '*patch*']

/**
 * Compile one glob-ish tool pattern (`*edit*`) into an anchored case-insensitive regex.
 * @param {string | RegExp} pattern - the pattern or a ready regex.
 * @returns {RegExp} the matcher.
 */
export function toToolMatcher(pattern) {
  if (pattern instanceof RegExp) return pattern
  const escaped = String(pattern).replace(/[.+?^${}()|[\]\\]/g, '\\$&').replaceAll('*', '.*')
  return new RegExp(`^${escaped}$`, 'i')
}

export function extractRecallItems(response) {
  if (response === null || response === undefined) return []
  const list = Array.isArray(response)
    ? response
    : (response.observations ?? response.items ?? response.memories ?? response.results ?? [])
  if (!Array.isArray(list)) return []
  return list.map((item) => {
    if (typeof item === 'string') return item
    if (item !== null && typeof item === 'object') {
      if (typeof item.content === 'string') return item.content
      if (typeof item.text === 'string') return item.text
      if (typeof item.memory === 'string') return item.memory
    }
    return ''
  }).filter(text => text !== '')
}

export function formatRecall(items, maxChars) {
  if (items.length === 0) return ''
  const header = 'Hindsight sandbox recall (verified lessons only):'
  let text = `${header}\n${items.map(item => `- ${item}`).join('\n')}`
  if (text.length > maxChars) text = `${text.slice(0, maxChars)}…`
  return text
}

/**
 * The model-facing circuit-breaker denial text, shared by the in-process
 * waterfall wiring and out-of-process hook adapters (which stage the same
 * reminder instead of hard-denying).
 * @param {{ tool?: string, streak: number, files: string[], signature?: string | null }} state - what tripped.
 * @returns {string} the full deny/reminder reason.
 */
export function breakerDenyReason({ tool, streak, files, signature }) {
  const fileText = files.length > 0 ? files.map(file => `\`${file}\``).join(', ') : 'these files'
  const subject = signature
    ? `tool \`${tool}\` failed ${streak} consecutive times with signature ${signature}`
    : `file \`${files[0]}\` was written ${streak} consecutive times without a passing verification`
  return [
    `CircuitBreaker: ${subject}.`,
    'STOP blind retrying. Required next actions:',
    '(1) restate the root-cause hypothesis;',
    `(2) recall knowledge for ${signature ? `signature ${signature} ` : ''}+ the current module (Hindsight sandbox tools, or the /verified-reflector skill);`,
    `(3) propose a fix strategy DIFFERENT from previous attempts before editing ${fileText} again.`,
  ].join(' ')
}

export class VerifiedLoopController {
  /**
   * @param {object} config - resolved sandbox configuration (see `index.js#resolveConfig`): traceDir, retentionDays, verifyMode ('off'|'on-edit'), verifyCommand, verifyTimeoutMs, maxFeedbackChars, breakerThreshold, breakerScope ('signature'|'tool'), verifyTools, recallEnabled, recallLimit, recallMaxChars, injectQueryMaxChars, repoRoot, now, hindsight {apiUrl, bank}, and injectable spawnImpl/fetchImpl/client.
   */
  constructor(config) {
    this.config = config
    this.matchers = (config.verifyTools ?? DEFAULT_VERIFY_TOOLS).map(toToolMatcher)
    this.trace = new TraceStore({ traceDir: config.traceDir, retentionDays: config.retentionDays, now: config.now })
    this.client = config.client ?? new HindsightClient({ ...(config.hindsight ?? {}), fetchImpl: config.fetchImpl })
    this.signatureStreaks = new Map()
    this.writeStreaks = new Map()
    this.pendingPromotions = new Map()
    this.sessions = new Map()
    this.retainedLessons = []
    this.lastRetainError = null
    this.lastRecallError = null
  }

  #sessionId(exec) {
    return exec?.agent?.session?.header?.id ?? exec?.sessionId ?? 'unknown'
  }

  #isWriteTool(name) {
    return this.matchers.some(matcher => matcher.test(String(name)))
  }

  #targetFiles(exec) {
    let args = exec?.arguments ?? {}
    if (typeof args === 'string') {
      try {
        args = JSON.parse(args)
      } catch {
        return []
      }
    }
    if (args === null || typeof args !== 'object') return []
    const files = []
    for (const key of ['file_path', 'path', 'target_file', 'file', 'files']) {
      const value = args[key]
      if (typeof value === 'string') files.push(value)
      else if (Array.isArray(value)) files.push(...value.filter(item => typeof item === 'string'))
    }
    return [...new Set(files)]
  }

  #deny(reason) {
    return {
      kind: 'deny',
      reason,
      info: { name: 'VerifiedLoopBreaker', code: 'REPEAT_FAILURE', reason },
    }
  }

  /**
   * Breaker gate for one pending tool call.
   * @param {object} exec - the pending execution (name, arguments, agent).
   * @returns {object | undefined} a `deny` decision when a trigger fires, else `undefined` (caller delegates via `next()`).
   */
  async onPreExecute(exec) {
    const files = this.#targetFiles(exec)
    for (const [signature, state] of this.signatureStreaks) {
      if (state.streak < this.config.breakerThreshold) continue
      if (this.config.breakerScope === 'tool' && state.tool !== exec.name) continue
      return this.#deny(breakerDenyReason({ tool: state.tool, streak: state.streak, files: state.files, signature }))
    }
    for (const file of files) {
      const streak = this.writeStreaks.get(file) ?? 0
      if (streak >= this.config.breakerThreshold) {
        return this.#deny(breakerDenyReason({ tool: exec.name, streak, files: [file], signature: null }))
      }
    }
    return undefined
  }

  /**
   * Result gate for one settled tool call: records the trace, runs the
   * verification gate for write tools, and promotes verified FAIL→PASS lessons.
   * @param {object} exec - the execution that ran.
   * @param {{ isError: boolean, error?: object, content?: unknown, value?: unknown }} result - the dispatch outcome.
   * @returns {object | undefined} a `block` decision when verification failed, else `undefined`.
   */
  async onPostExecute(exec, result) {
    const sessionId = this.#sessionId(exec)
    const files = this.#targetFiles(exec)
    const isWrite = this.#isWriteTool(exec.name)
    if (result.isError) {
      const failure = { error: result.error, content: result.content }
      const signature = errorSignature(failure)
      const normalized = normalizeFailure(failure)
      const state = this.signatureStreaks.get(signature) ?? { streak: 0, tool: exec.name, files: [] }
      state.streak += 1
      state.tool = exec.name
      state.files = files
      this.signatureStreaks.set(signature, state)
      const pending = this.pendingPromotions.get(signature)
      this.pendingPromotions.set(signature, {
        signature,
        normalized,
        tool: exec.name,
        files: [...new Set([...(pending?.files ?? []), ...files])],
        failCount: (pending?.failCount ?? 0) + 1,
        firstFailTs: pending?.firstFailTs ?? this.config.now(),
      })
      this.trace.append(sessionId, {
        ts: this.config.now(), phase: 'tool-fail', toolName: exec.name, targetFiles: files,
        isError: true, errorCode: result.error?.code ?? null, errorSignature: signature,
        errorNormalized: normalized, checkStatus: 'FAIL',
      })
      if (isWrite) {
        for (const file of files) this.writeStreaks.set(file, (this.writeStreaks.get(file) ?? 0) + 1)
      }
      return undefined
    }
    this.trace.append(sessionId, {
      ts: this.config.now(), phase: 'tool-ok', toolName: exec.name, targetFiles: files,
      isError: false, checkStatus: 'PENDING',
    })
    if (isWrite && files.length > 0 && this.config.verifyMode === 'on-edit') {
      const verification = await runVerification({
        commandTemplate: this.config.verifyCommand,
        files,
        cwd: this.config.repoRoot,
        timeoutMs: this.config.verifyTimeoutMs,
        spawnImpl: this.config.spawnImpl,
      })
      if (verification.exitCode !== 0) {
        const pruned = pruneFailureLog(verification.output, this.config.maxFeedbackChars)
        // A deterministic check failure is itself a FAIL with a signature:
        // hosts whose tool results stay invisible (per-invocation hook adapters)
        // still get breaker counters and the FAIL→PASS promotion signal from it.
        const failure = { error: { name: 'VerifyError', code: 'CHECK_FAILED' }, content: [{ type: 'text', text: pruned }] }
        const signature = errorSignature(failure)
        const normalized = normalizeFailure(failure)
        const failState = this.signatureStreaks.get(signature) ?? { streak: 0, tool: exec.name, files: [] }
        failState.streak += 1
        failState.tool = exec.name
        failState.files = [...new Set([...failState.files, ...files])]
        this.signatureStreaks.set(signature, failState)
        const pendingFail = this.pendingPromotions.get(signature)
        this.pendingPromotions.set(signature, {
          signature,
          normalized,
          tool: exec.name,
          files: [...new Set([...(pendingFail?.files ?? []), ...files])],
          failCount: (pendingFail?.failCount ?? 0) + 1,
          firstFailTs: pendingFail?.firstFailTs ?? this.config.now(),
        })
        for (const file of files) this.writeStreaks.set(file, (this.writeStreaks.get(file) ?? 0) + 1)
        this.trace.append(sessionId, {
          ts: this.config.now(), phase: 'verify-fail', toolName: exec.name, targetFiles: files,
          verifyCommand: this.config.verifyCommand, checkStatus: 'FAIL', exitCode: verification.exitCode,
          errorSignature: signature, errorNormalized: normalized,
        })
        return {
          kind: 'block',
          feedback: [{ type: 'text', text: `VerificationGate: the check FAILED after editing ${files.map(file => `\`${file}\``).join(', ')}.\n${pruned}` }],
          info: { name: 'VerificationGate', code: 'CHECK_FAILED' },
        }
      }
      this.trace.append(sessionId, {
        ts: this.config.now(), phase: 'verify-pass', toolName: exec.name, targetFiles: files,
        verifyCommand: this.config.verifyCommand, checkStatus: 'PASS', exitCode: 0,
      })
      for (const file of files) this.writeStreaks.delete(file)
      for (const [signature, pending] of [...this.pendingPromotions]) {
        if (!pending.files.some(file => files.includes(file))) continue
        this.signatureStreaks.delete(signature)
        this.pendingPromotions.delete(signature)
        await this.#promote(pending, files)
      }
    }
    return undefined
  }

  async #promote(pending, verifiedFiles) {
    const lesson = {
      module: this.#moduleOf(verifiedFiles[0] ?? pending.files[0]),
      errorSignature: pending.signature,
      rootCauseSignal: pending.normalized,
      verifiedFixDiffSummary: `files: ${verifiedFiles.join(', ')}; failCount: ${pending.failCount}; tool: ${pending.tool}`,
      verificationCommand: this.config.verifyCommand,
      verified: true,
    }
    const scrubbed = redactSecrets(lesson, { repoRoot: this.config.repoRoot })
    this.retainedLessons.push(scrubbed.value)
    const content = [
      `[verified-fix] ${scrubbed.value.rootCauseSignal}`,
      `module: ${scrubbed.value.module}`,
      `fix: ${scrubbed.value.verifiedFixDiffSummary}`,
      `verification: \`${scrubbed.value.verificationCommand}\``,
    ].join('\n')
    try {
      await this.client.retain([{
        content,
        metadata: scrubbed.value,
        tags: ['verified-fix', `module:${scrubbed.value.module}`],
      }])
    } catch (error) {
      // A retain failure must never break the agent loop; the scrubbed lesson
      // stays in `retainedLessons` so a later flush/retry can pick it up.
      this.lastRetainError = String(error)
    }
  }

  #moduleOf(file) {
    if (!file) return 'unknown'
    const relative = path.relative(this.config.repoRoot, file).split(path.sep).join('/')
    if (relative.startsWith('packages/')) return relative.split('/').slice(0, 3).join('/')
    const parts = relative.split('/').filter(part => part !== '' && part !== '.' && part !== '..')
    if (parts.length > 1) return parts.slice(0, 2).join('/')
    return parts[0] ?? 'root'
  }

  #session(sessionId) {
    let session = this.sessions.get(sessionId)
    if (session === undefined) {
      session = { lastPromptKey: null, injectedCount: 0, reinject: false, lastInjected: null }
      this.sessions.set(sessionId, session)
    }
    return session
  }

  #lastUserPrompt(messages) {
    if (!Array.isArray(messages)) return null
    for (let index = messages.length - 1; index >= 0; index--) {
      const message = messages[index]
      const source = message?.source
      if (source !== undefined && source !== null && typeof source === 'object' && source.kind !== 'user') continue
      let text = ''
      if (typeof message?.content === 'string') text = message.content
      else if (Array.isArray(message?.content)) text = message.content.map(block => (block?.type === 'text' ? block.text : '')).join('\n')
      if (text.trim() !== '') return text
    }
    return null
  }

  /**
   * Build the recall injection for one pre-step decision (first prompt of a
   * session, or the first prompt after a compaction).
   * @param {string} sessionId - the session identifier.
   * @param {object[]} messages - the claimed step messages.
   * @returns {Promise<object | null>} a synthetic user message (`source.kind: 'verified-loop-recall'`) or null when injection is skipped.
   */
  async recallInjection(sessionId, messages) {
    if (!this.config.recallEnabled) return null
    const prompt = this.#lastUserPrompt(messages)
    if (prompt === null) return null
    const session = this.#session(sessionId)
    const promptKey = `${sessionId}:${prompt.slice(0, 200)}`
    if (session.lastPromptKey === promptKey) return null
    const isReinject = session.reinject
    const shouldInject = isReinject || session.injectedCount === 0
    session.lastPromptKey = promptKey
    if (!shouldInject) return null
    session.injectedCount += 1
    session.reinject = false
    let items = []
    try {
      const response = await this.client.recall({
        query: prompt.slice(0, this.config.injectQueryMaxChars),
        limit: this.config.recallLimit,
      })
      items = extractRecallItems(response)
    } catch (error) {
      // A recall failure degrades to no injection; the loop is never blocked by memory.
      this.lastRecallError = String(error)
      return null
    }
    const text = formatRecall(items, this.config.recallMaxChars)
    if (text === '') return null
    if (!isReinject && session.lastInjected === text) return null
    session.lastInjected = text
    return { content: [{ type: 'text', text }], source: { kind: 'verified-loop-recall' } }
  }

  /**
   * Mark a session so the NEXT prompt re-injects recall (compaction = new session start).
   * @param {string} sessionId - the compacted session identifier.
   * @returns {void}
   */
  noteCompaction(sessionId) {
    this.#session(sessionId).reinject = true
  }

  /**
   * Snapshot of breaker state (for status reporting).
   * @returns {{ signatureStreaks: number, writeStreaks: number, pendingPromotions: number, retainedLessons: number }} the counters.
   */
  status() {
    return {
      signatureStreaks: this.signatureStreaks.size,
      writeStreaks: this.writeStreaks.size,
      pendingPromotions: this.pendingPromotions.size,
      retainedLessons: this.retainedLessons.length,
    }
  }

  /**
   * Clear breaker counters (traces are kept).
   * @returns {void}
   */
  reset() {
    this.signatureStreaks.clear()
    this.writeStreaks.clear()
    this.pendingPromotions.clear()
  }

  /**
   * Serialize the mutable state (breaker streaks, write streaks, pending
   * promotions, per-session recall bookkeeping) for out-of-process hosts
   * (e.g. per-invocation hook runners) that must persist between calls.
   * @returns {object} a JSON-serializable snapshot.
   */
  snapshot() {
    return {
      version: 1,
      signatureStreaks: [...this.signatureStreaks],
      writeStreaks: [...this.writeStreaks],
      pendingPromotions: [...this.pendingPromotions],
      sessions: [...this.sessions],
    }
  }

  /**
   * Rehydrate state from a {@link snapshot}. Unknown shapes are ignored
   * field-by-field so an older snapshot never breaks a newer controller.
   * @param {object} snap - a snapshot produced by {@link snapshot}.
   * @returns {void}
   */
  restore(snap) {
    this.signatureStreaks.clear()
    this.writeStreaks.clear()
    this.pendingPromotions.clear()
    this.sessions.clear()
    if (snap === null || typeof snap !== 'object') return
    for (const [key, value] of snap.signatureStreaks ?? []) this.signatureStreaks.set(key, value)
    for (const [key, value] of snap.writeStreaks ?? []) this.writeStreaks.set(key, value)
    for (const [key, value] of snap.pendingPromotions ?? []) this.pendingPromotions.set(key, value)
    for (const [key, value] of snap.sessions ?? []) this.sessions.set(key, value)
  }
}
