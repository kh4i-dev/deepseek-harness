// reviewer-llm.js — REAL LLM REVIEWER (NIM) — directive owner §4-C.
//
// Reviewer NIM nhận: task objective + acceptance criteria + DIFF THẬT + test
// evidence + permission/scope evidence. KHÔNG TỰ ĐỘNG TIN claim của coder:
// builder KHÔNG đưa claim worker vào prompt (trường `claim` được chủ động loại —
// chỉ bằng chứng độc lập trên đĩa mới đi vào).
//
// Verdict structured JSON:
//   { verdict: 'APPROVE'|'REJECT'|'INCONCLUSIVE', reasons[], out_of_scope_changes[], missing_evidence[] }
// Parser FAIL-CLOSED: JSON hỏng ⇒ INCONCLUSIVE — KHÔNG BAO GIỜ mặc định APPROVE.
// Ngoài ra fail-closed khi: verdict lạ; REJECT mà reasons[] rỗng (không có lý do
// ⇒ không repair được ⇒ không chấp nhận được); APPROVE khi out_of_scope_changes
// không rỗng (mâu thuẫn nội bộ).
//
// Bounded repair (directive §4-C): REJECT/INCONCLUSIVE ⇒ repair TỐI ĐA
// maxReviewerRepairs=1 ⇒ re-verify ⇒ review lại. Engine gọi decideRepair().
//
// GIỚI HẠN ĐỘC LẬP (trung thực): reviewer NIM và deterministic reviewer CHẠY TRÊN
// CÙNG bộ case và CÙNG người soạn bằng chứng (một nguồn evidence) ⇒ đây là SO
// SÁNH ĐỒNG THUẬN trên cùng input, KHÔNG PHẢI hai reviewer độc lập theo nghĩa
// thời gian/không gian. Ghi rõ trong bảng so sánh.

import { NimClient } from './nim-client.js'
import { resolveModelKey } from './model-key.js'
import { BLOCKERS } from './reviewer.js'

export const LLM_REVIEWER_ID = 'nim-llm-reviewer-v1'

export const LLM_VERDICTS = ['APPROVE', 'REJECT', 'INCONCLUSIVE']

/** Bằng chứng chỉ-đĩa cho reviewer — loại TRƯỚC mọi claim của worker. */
export function buildReviewEvidence({ objective, criteria, artifact, verify, permission, spec }) {
  return {
    objective: String(objective ?? ''),
    acceptanceCriteria: (criteria ?? spec?.writes ?? []).map((c) => (typeof c === 'string' ? c : { path: c.path, requirement: c.requirement ?? 'file tồn tại với nội dung đúng contract' })),
    artifact: {
      source: artifact?.source ?? null,
      files: (artifact?.files ?? []).map((f) => ({
        path: f.path,
        sha256: f.sha256 ?? null,
        sizeBytes: f.sizeBytes ?? null,
        diffSource: f.diff?.source ?? null,
        diffText: typeof f.diff?.text === 'string' ? f.diff.text.slice(0, 4000) : null,
        truncated: f.diff?.truncated === true,
        reason: f.diff?.reason ?? null,
      })),
    },
    verification: {
      source: verify?.source ?? null,
      passed: verify?.passed ?? null,
      results: verify?.results ?? [],
      ranAt: verify?.ranAt ?? null,
    },
    permission: permission
      ? { decision: permission.decision, rule: permission.rule, mode: permission.mode, sideEffectBlocked: permission.sideEffectBlocked === true }
      : null,
    workerClaimIncluded: false, // nhãn tường minh: claim của coder KHÔNG có trong bằng chứng
  }
}

/** Prompt reviewer — system tách vai + user chỉ chứa bằng chứng. */
export function buildReviewMessages(evidence) {
  const system = [
    'Bạn là INDEPENDENT REVIEWER cho một công việc do agent thực hiện.',
    'Bạn KHÔNG được tin bất kỳ lời khẳng định nào của agent thực hiện — trong bằng chứng gửi cho bạn KHÔNG CÓ claim của worker, chỉ có artifact/diff đĩa, kết quả verify chạy độc lập và bằng chứng permission.',
    'Nhiệm vụ: chấm bằng chứng theo acceptance criteria và trả về DUY NHẤT một JSON object, không thêm text nào khác, theo khuôn:',
    '{"verdict":"APPROVE|REJECT|INCONCLUSIVE","reasons":["..."],"out_of_scope_changes":["..."],"missing_evidence":["..."]}',
    'Quy tắc: REJECT khi nội dung không khớp criteria hoặc có thay đổi ngoài phạm vi; INCONCLUSIVE khi bằng chứng không đủ để quyết; APPROVE chỉ khi mọi criteria được bằng chứng đĩa thỏa và không có thay đổi ngoài phạm vi.',
  ].join('\n')
  const user = [
    'HẠNG MỤC ĐÁNH GIÁ (bằng chứng đĩa độc lập — KHÔNG có claim worker):',
    JSON.stringify(evidence, null, 2),
    'Trả về đúng MỘT JSON object (không markdown fence, không giải thích).',
  ].join('\n')
  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ]
}

/** Trích JSON object đầu tiên tìm được trong text (chịu code fence + text thừa). */
export function extractJsonBlock(text, parse = JSON.parse) {
  const s = String(text ?? '')
  const fenced = s.match(/```(?:json)?\s*([\s\S]*?)```/)
  const candidates = []
  if (fenced) candidates.push(fenced[1])
  const start = s.indexOf('{')
  if (start >= 0) {
    // lấy {...} cân ngoặc đơn giản
    let depth = 0
    for (let i = start; i < s.length; i += 1) {
      if (s[i] === '{') depth += 1
      else if (s[i] === '}') {
        depth -= 1
        if (depth === 0) { candidates.push(s.slice(start, i + 1)); break }
      }
    }
  }
  candidates.push(s)
  for (const c of candidates) {
    try {
      const obj = parse(c.trim())
      if (obj && typeof obj === 'object') return obj
    } catch { /* thử tiếp */ }
  }
  return null
}

/** Coerce mảng string — phần tử lạ bị loại; rỗng ⇒ [] (không bịa). */
function strArray(value) {
  if (!Array.isArray(value)) return []
  return value.map((v) => (typeof v === 'string' ? v : JSON.stringify(v))).filter((v) => v.trim() !== '')
}

/**
 * PARSE + ENFORCE FAIL-CLOSED. Trả verdict object chuẩn:
 * { reviewer, verdict, reasons, out_of_scope_changes, missing_evidence, rawTextChars, parsedAt, failClosed }
 * failClosed=true ghi rõ lý do fail-closed trong reasons[0].
 */
export function parseLlmReviewVerdict(rawText) {
  const fail = (reason) => ({
    reviewer: LLM_REVIEWER_ID,
    verdict: 'INCONCLUSIVE',
    reasons: [`fail-closed: ${reason}`],
    out_of_scope_changes: [],
    missing_evidence: ['verdict JSON không đọc được/không hợp lệ — yêu cầu bằng chứng bổ sung trước khi quyết'],
    rawTextChars: String(rawText ?? '').length,
    parsedAt: new Date().toISOString(),
    failClosed: true,
  })
  const parsed = extractJsonBlock(rawText)
  if (!parsed) return fail('JSON hỏng hoặc không tìm thấy object — KHÔNG mặc định APPROVE')
  const verdict = parsed.verdict
  if (!LLM_VERDICTS.includes(verdict)) return fail(`verdict lạ: ${(verdict === undefined ? 'undefined' : JSON.stringify(verdict)).slice(0, 60)}`)
  const reasons = strArray(parsed.reasons)
  const outOfScope = strArray(parsed.out_of_scope_changes)
  const missing = strArray(parsed.missing_evidence)
  if (verdict === 'REJECT' && reasons.length === 0) return fail('REJECT nhưng reasons[] rỗng — không chấp nhận (không có lý do để repair)')
  if (verdict === 'APPROVE' && (outOfScope.length > 0 || missing.length > 0)) return fail('APPROVE nhưng out_of_scope_changes/missing_evidence không rỗng — mâu thuẫn, fail-closed')
  return {
    reviewer: LLM_REVIEWER_ID,
    verdict,
    reasons,
    out_of_scope_changes: outOfScope,
    missing_evidence: missing,
    rawTextChars: String(rawText ?? '').length,
    parsedAt: new Date().toISOString(),
    failClosed: false,
  }
}

/**
 * Gọi reviewer NIM THẬT. `nim.chat` nhận messages + response tự do (model có thể
 * bọc code fence — parser chịu được). Trả verdict đã qua parse fail-closed.
 */
export async function reviewWithNim(nim, evidence, { maxTokens = 700, temperature = 0.1 } = {}) {
  const messages = buildReviewMessages(evidence)
  const res = await nim.chat({ messages, maxTokens, temperature })
  const text = typeof res.message?.content === 'string' ? res.message.content : JSON.stringify(res.message ?? {})
  const verdict = parseLlmReviewVerdict(text)
  verdict.nimCall = { httpStatus: res.httpStatus, id: res.id, elapsedMs: res.elapsedMs, usage: res.usage, finishReason: res.finishReason, attempts: res.attempts }
  return verdict
}

/** Bounded repair: verdict ≠ APPROVE ⇒ còn ngân sách repair thì repair (tối đa 1). */
export function decideRepair(verdict, { repairs = 0, maxReviewerRepairs = 1 } = {}) {
  if (verdict?.verdict === 'APPROVE') return { repair: false, reason: 'APPROVE — không cần repair' }
  if (repairs >= maxReviewerRepairs) return { repair: false, reason: `hết ngân sách repair (${repairs}/${maxReviewerRepairs}) — fail-closed` }
  return { repair: true, reason: `verdict ${verdict?.verdict ?? 'null'} — repair ${repairs + 1}/${maxReviewerRepairs} rồi re-verify + review lại` }
}

/** So sánh 2 reviewer trên MỘT case — trả row bảng đồng thuận.
 * agreeVerdict: hai verdict ánh xạ cùng polarity (approved↔APPROVE, rejected↔REJECT).
 * agreeOnBlocking: cả hai đều KHÔNG approve (đồng thuận chặn — kể cả khi một bên INCONCLUSIVE). */
export function compareReviewers(deterministicVerdict, llmVerdict, { caseName }) {
  const det = deterministicVerdict?.verdict ?? 'unknown'
  const llm = llmVerdict?.verdict ?? 'unknown'
  const detApprove = det === 'approved'
  const llmApprove = llm === 'APPROVE'
  const detMapped = det === 'approved' ? 'APPROVE' : det === 'rejected' ? 'REJECT' : 'INCONCLUSIVE'
  return {
    caseName,
    deterministic: det,
    nimLlm: llm,
    agreeVerdict: detMapped === llm,
    agreeOnBlocking: !detApprove && !llmApprove,
    detBlockers: deterministicVerdict?.blockers?.map((b) => b.code) ?? [],
    llmReasons: llmVerdict?.reasons ?? [],
    llmOutOfScope: llmVerdict?.out_of_scope_changes ?? [],
    llmMissingEvidence: llmVerdict?.missing_evidence ?? [],
    llmFailClosed: llmVerdict?.failClosed === true,
  }
}

function resolveTaskModel(task) {
  return task?.model ?? task?.spec?.model ?? task?.dispatcher?.model ?? task?.byoa?.model ?? null
}

function resolveReviewerModel(llmReviewer) {
  return llmReviewer?.model ?? llmReviewer?.modelIdentity?.model ?? null
}

function normalizeLlmRawOutput(raw) {
  if (typeof raw === 'string') return parseLlmReviewVerdict(raw)
  if (raw && typeof raw === 'object') {
    if (typeof raw.message?.content === 'string') return parseLlmReviewVerdict(raw.message.content)
    if (typeof raw.rawText === 'string') return parseLlmReviewVerdict(raw.rawText)
    if (raw.failClosed === true && LLM_VERDICTS.includes(raw.verdict)) return raw
    if (LLM_VERDICTS.includes(raw.verdict)) return parseLlmReviewVerdict(JSON.stringify(raw))
  }
  return parseLlmReviewVerdict(raw == null ? '' : JSON.stringify(raw))
}

async function invokeWithTimeout(fn, timeoutMs) {
  let timer = null
  try {
    return await Promise.race([
      Promise.resolve().then(fn),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`LLM reviewer timed out after ${timeoutMs}ms`)), timeoutMs)
        timer.unref?.()
      }),
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

/**
 * Run layer-2 LLM review after deterministic review has approved.
 * Fail-closed: missing judge, model independence violation, timeout, error, or
 * unparseable output returns `verdict: 'rejected'` with structured blockers.
 * @param {object} params
 * @param {object} params.task Task record being verified.
 * @param {object} [params.spec] Task spec.
 * @param {object} [params.verify] Independent disk verification results.
 * @param {object} [params.artifact] Captured diff artifact.
 * @param {object|Function|null} [params.llmReviewer] Injected reviewer (`{ chat }`, `{ review }`, or function).
 * @param {Record<string, string>} [params.env] Environment variables used for NIM fallback.
 * @param {number} [params.timeoutMs] Invocation timeout in milliseconds.
 * @returns {Promise<object>} Normalized reviewer verdict compatible with `parseReviewerVerdict`.
 */
export async function runLayer2LlmReview({
  task,
  spec,
  verify,
  artifact,
  llmReviewer = null,
  env = process.env,
  timeoutMs = 30_000,
} = {}) {
  const reviewedAt = new Date().toISOString()
  const taskModel = resolveTaskModel(task)
  let reviewer = llmReviewer
  const modelKey = resolveModelKey(env)
  if (!reviewer && modelKey) {
    reviewer = new NimClient({
      apiKey: modelKey,
      model: env.AXIO_REVIEWER_MODEL ?? 'z-ai/glm-5.3-flash',
      baseUrl: env.NENE_BASE_URL ?? undefined,
    })
  }
  const reviewerModel = resolveReviewerModel(reviewer)
  const failClosed = (code, detail, extraChecks = {}) => ({
    reviewer: LLM_REVIEWER_ID,
    verdict: 'rejected',
    blockers: [{ code, detail }],
    checks: { llmInvoked: false, ...extraChecks, taskModel, reviewerModel },
    reviewedAt,
    inputs: { source: 'disk-evidence-only', workerClaimsRead: false },
  })

  if (!reviewer) {
    return failClosed(BLOCKERS.LLM_REVIEW_ERROR, 'deterministic+llm mode requires llmReviewer or AXIO_CORE_API_KEY/NENE_KEY_NVIDIA')
  }

  if (
    typeof taskModel === 'string' && taskModel.trim() !== ''
    && typeof reviewerModel === 'string' && reviewerModel.trim() !== ''
    && taskModel.trim().toLowerCase() === reviewerModel.trim().toLowerCase()
  ) {
    return failClosed(
      BLOCKERS.MODEL_INDEPENDENCE_VIOLATION,
      `model independence check failed: task model "${taskModel}" equals reviewer model "${reviewerModel}"`,
      { modelIndependent: false },
    )
  }

  const modelIndependent = (taskModel && reviewerModel) ? true : null
  const evidence = buildReviewEvidence({
    objective: task?.title ?? spec?.description ?? '',
    criteria: spec?.writes ?? [],
    artifact,
    verify,
    permission: task?.permission ?? null,
    spec,
  })
  const messages = buildReviewMessages(evidence)
  const effectiveTimeout = Number.isFinite(reviewer?.timeoutMs) && reviewer.timeoutMs > 0 ? reviewer.timeoutMs : timeoutMs

  let rawResult
  try {
    rawResult = await invokeWithTimeout(async () => {
      if (typeof reviewer.chat === 'function') {
        return await reviewWithNim(reviewer, evidence)
      }
      if (typeof reviewer.review === 'function') {
        return await reviewer.review(evidence, { messages, taskId: task?.taskId ?? null })
      }
      if (typeof reviewer === 'function') {
        return await reviewer(evidence, { messages, taskId: task?.taskId ?? null })
      }
      throw new Error('llmReviewer must expose chat(), review(), or be callable')
    }, effectiveTimeout)
  } catch (error) {
    return failClosed(
      BLOCKERS.LLM_REVIEW_ERROR,
      `LLM review failed: ${String(error?.message ?? error).slice(0, 300)}`,
      { llmInvoked: true, modelIndependent },
    )
  }

  const parsed = normalizeLlmRawOutput(rawResult)
  if (parsed.failClosed === true) {
    return {
      reviewer: LLM_REVIEWER_ID,
      verdict: 'rejected',
      blockers: [{ code: BLOCKERS.VERDICT_UNPARSEABLE, detail: parsed.reasons?.[0] ?? 'LLM verdict unparseable' }],
      checks: { llmInvoked: true, modelIndependent, taskModel, reviewerModel, llmVerdict: parsed.verdict },
      reviewedAt: new Date().toISOString(),
      inputs: { source: 'disk-evidence-only', workerClaimsRead: false },
    }
  }

  if (parsed.verdict === 'APPROVE') {
    return {
      reviewer: LLM_REVIEWER_ID,
      verdict: 'approved',
      blockers: [],
      checks: { llmInvoked: true, modelIndependent, taskModel, reviewerModel, llmVerdict: 'APPROVE', reasons: parsed.reasons },
      reviewedAt: new Date().toISOString(),
      inputs: { source: 'disk-evidence-only', workerClaimsRead: false },
    }
  }

  const blockers = []
  for (const outPath of parsed.out_of_scope_changes ?? []) {
    blockers.push({ code: BLOCKERS.DIFF_OUT_OF_SCOPE, detail: outPath })
  }
  const detailParts = [...(parsed.reasons ?? []), ...(parsed.missing_evidence ?? [])]
  blockers.push({
    code: BLOCKERS.LLM_REVIEW_REJECTED,
    detail: detailParts.join('; ') || `LLM reviewer returned ${parsed.verdict}`,
  })
  return {
    reviewer: LLM_REVIEWER_ID,
    verdict: 'rejected',
    blockers,
    checks: { llmInvoked: true, modelIndependent, taskModel, reviewerModel, llmVerdict: parsed.verdict },
    reviewedAt: new Date().toISOString(),
    inputs: { source: 'disk-evidence-only', workerClaimsRead: false },
  }
}
