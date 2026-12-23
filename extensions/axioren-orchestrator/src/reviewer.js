// reviewer.js — INDEPENDENT REVIEWER cho Task B (GATE 2.1 P1 — JEV-R-005 Q2,
// "GO — ưu tiên 1"; điều kiện 3).
//
// Đề bài: reviewer nhận DIFF THẬT + task contract + acceptance criteria; PASS chỉ
// khi: (a) diff đúng phạm vi; (b) không thay đổi ngoài task; (c) verification
// evidence hợp lệ; (d) verdict được parse + enforce fail-closed. Verdict REJECT
// chặn goal DONE + mở repair CÓ GIỚI HẠN (engine). Reviewer KHÔNG được lặp lại
// claim của coder — deterministic reviewer này chỉ đọc bằng chứng đĩa (artifact
// diff + verify results), KHÔNG đọc task.dsh.final (finalText của worker).
//
// TRUNG THỰC (mức tin cậy): đây là REVIEWER DETERMINISTIC cho test cơ chế —
// KHÔNG tuyên bố "LLM-independent review" khi chưa dùng model thật (Q1
// NEEDS_OWNER_APPROVAL — 0 lượt NIM). Khuôn verdict/blocked/parse giữ nguyên
// cho reviewer LLM sau này (chỉ thay implementation của reviewTaskBDiff).

export const REVIEWER_ID = 'deterministic-diff-v1'

/** Blocker codes — cố định để test/evidence khớp từng ca. */
export const BLOCKERS = {
  DIFF_MISSING: 'diff-missing', // artifact/diff không có
  DIFF_UNAVAILABLE: 'diff-unavailable', // có entry nhưng nguồn git/hub không trả diff
  DIFF_OUT_OF_SCOPE: 'diff-out-of-scope', // file nằm ngoài spec.writes của task
  VERIFY_EVIDENCE_INVALID: 'verify-evidence-invalid', // verify không pass / sai nguồn
  VERDICT_UNPARSEABLE: 'verdict-unparseable', // verdict không parse được — fail-closed
  LLM_REVIEW_ERROR: 'llm-review-error', // layer-2 LLM review error/timeout/unavailable — fail-closed
  LLM_REVIEW_REJECTED: 'llm-review-rejected', // layer-2 LLM reviewer rejected or inconclusive
  MODEL_INDEPENDENCE_VIOLATION: 'model-independence-violation', // task model equals reviewer model
  PLANNED_SHA_MISMATCH: 'planned-sha-mismatch', // đĩa không khớp planned sha256 (reconcile ambiguous) — P1 fail-closed
}

/**
 * Chấm 1 task B từ bằng chứng đĩa. Input chỉ gồm dữ liệu ĐỘC LẬP:
 *   spec     — task contract (spec.writes = acceptance criteria phạm vi file)
 *   verify   — kết quả verify node đã chạy THẬT (source, passed, results)
 *   artifact — diff thật đã capture (captureArtifactDiff: git diff --no-index)
 * KHÔNG nhận: claim của worker (dsh.final), hash tự khai, mô tả đầu vào.
 *
 * Trả verdict object THÔ (chưa qua parse) — engine phải đi qua parseReviewerVerdict.
 */
export function reviewTaskBDiff({ task, spec, verify, artifact }) {
  const blockers = []
  const checks = {
    diffPresent: false,
    diffSource: null,
    filesReviewed: 0,
    inScope: false,
    verifyEvidenceValid: false,
  }

  const workspace = artifact?.workspace
  if (workspace?.complete !== true) blockers.push({ code: 'inventory-incomplete', detail: workspace?.reason ?? 'before/after workspace inventory unavailable; external effects UNKNOWN' })
  else for (const change of workspace.outOfScope ?? []) blockers.push({ code: BLOCKERS.DIFF_OUT_OF_SCOPE, detail: `${change.kind}: ${change.path}` })

  // (P1 fail-closed) đĩa không khớp planned sha256 của một side effect nào:
  // verify và diff có thể nhìn ổn, nhưng planned-vs-disk lệch nghĩa là không
  // chứng minh được write nào đã xảy ra theo hợp đồng — chặn trước khi chấm.
  // Ngoại lệ duy nhất (R4b, 3 chốt ĐỒNG THỜI): side effect có replanned event
  // hợp lệ — (i) gateId trỏ gate đã resolved + khớp supersedesPlannedSha cũ;
  // (ii) dispatchId khớp dispatch hiện hành; (iii) đĩa khớp newPlannedSha.
  // Mọi case khác vẫn REJECTED.
  const diskShaByPath = new Map((artifact?.files ?? []).map((f) => [f.path, f.diskSha256 ?? null]))
  for (const effect of task?.sideEffects ?? []) {
    if (effect.reconcileState !== 'ambiguous') continue
    // Đĩa hiện hành khớp planned sha256 ⇒ write đã xảy ra theo hợp đồng: marker
    // 'ambiguous' của attempt trước là stale (repair đã ghi lại đúng nội dung) —
    // không raise blocker. Đĩa vẫn lệch planned sha (hoặc absent) ⇒ fail-closed như cũ.
    // KHÔNG áp dụng cho effect đã replanned: expectedSha256 của nó CHÍNH LÀ SHA mới,
    // khớp đĩa chỉ là chốt (iii) — vẫn phải qua chốt (i) và (ii) bên dưới.
    if (effect.replannedFrom == null && effect.expectedSha256 != null && diskShaByPath.get(effect.path) === effect.expectedSha256) continue
    // R4b 3 chốt: replanned event phải (i) trỏ gate đã resolved + khớp SHA cũ
    // mà nó ghi đè (effect.replannedSupersedesSha do engine ghi lúc phát),
    // (ii) dispatchId khớp dispatch hiện hành, (iii) đĩa khớp newPlannedSha.
    const replan = (task?.replannedEvents ?? []).find((r) =>
      r.path === effect.path
      && r.supersedesPlannedSha === effect.replannedSupersedesSha
      && r.gateId === task.gate?.gateId
      && task.gate?.status === 'resolved'
      && r.dispatchId === effect.replannedDispatchId
      && r.newPlannedSha === (diskShaByPath.get(effect.path) ?? null))
    if (!replan) {
      blockers.push({
        code: BLOCKERS.PLANNED_SHA_MISMATCH,
        detail: `${effect.path}: expected ${String(effect.expectedSha256 ?? '').slice(0, 12)} differs from disk (reconcile state ambiguous; no valid replanned contract)`,
      })
    }
  }

  // (c) verification evidence hợp lệ — verify node chạy thật + mọi check ok.
  const verifyOk = verify?.passed === true
    && verify?.source === 'bridge-node'
    && Array.isArray(verify?.results)
    && verify.results.length > 0
    && verify.results.every((r) => r.ok === true)
  checks.verifyEvidenceValid = verifyOk
  if (!verifyOk) {
    blockers.push({
      code: BLOCKERS.VERIFY_EVIDENCE_INVALID,
      detail: `verify source=${verify?.source ?? 'null'} passed=${verify?.passed ?? 'null'} results=${verify?.results?.length ?? 0}`,
    })
  }

  // (a)+(b) diff thật + đúng phạm vi.
  const files = Array.isArray(artifact?.files) ? artifact.files : []
  const allowed = new Set((spec?.writes ?? []).map((w) => String(w.path)))
  if (!artifact || files.length === 0) {
    blockers.push({ code: BLOCKERS.DIFF_MISSING, detail: 'artifact không có file nào — không có diff để chấm' })
  } else {
    checks.diffPresent = true
    let inScope = true
    for (const f of files) {
      checks.filesReviewed += 1
      const diff = f.diff ?? null
      const hasText = typeof diff?.text === 'string' && diff.text.trim() !== ''
      if (!hasText) {
        inScope = false
        blockers.push({ code: BLOCKERS.DIFF_UNAVAILABLE, detail: `${f.path}: diff source=${diff?.source ?? 'null'}${diff?.reason ? ` (${diff.reason})` : ''}` })
        continue
      }
      checks.diffSource = checks.diffSource ?? diff.source
      if (!allowed.has(String(f.path))) {
        inScope = false
        blockers.push({ code: BLOCKERS.DIFF_OUT_OF_SCOPE, detail: `${f.path} không nằm trong spec.writes của task` })
      }
    }
    checks.inScope = inScope
    if (!inScope && !blockers.some((b) => b.code === BLOCKERS.DIFF_UNAVAILABLE || b.code === BLOCKERS.DIFF_OUT_OF_SCOPE)) {
      blockers.push({ code: BLOCKERS.DIFF_OUT_OF_SCOPE, detail: 'phạm vi diff không xác định được' })
    }
  }

  // Fail-closed mặc định: chỉ approved khi KHÔNG có blocker nào.
  const verdict = blockers.length === 0 ? 'approved' : 'rejected'
  return {
    reviewer: REVIEWER_ID,
    verdict,
    blockers,
    checks,
    reviewedAt: new Date().toISOString(),
    inputs: { source: 'disk-evidence-only', workerClaimsRead: false },
  }
}

/**
 * PARSE + ENFORCE FAIL-CLOSED (điều kiện d): verdict phải parse được; object lạ/
 * thiếu/garbage ⇒ REJECTED với blocker 'verdict-unparseable'. Đây là ranh giới
 * mà reviewer LLM sau này cũng phải đi qua — parse KHÔNG tin văn bản trần.
 */
export function parseReviewerVerdict(raw) {
  const ok =
    raw && typeof raw === 'object'
    && (raw.verdict === 'approved' || raw.verdict === 'rejected')
    && typeof raw.reviewer === 'string' && raw.reviewer.trim() !== ''
    && Array.isArray(raw.blockers)
    && raw.reviewedAt != null
  if (!ok) {
    return {
      reviewer: REVIEWER_ID,
      verdict: 'rejected',
      blockers: [{ code: BLOCKERS.VERDICT_UNPARSEABLE, detail: `verdict không parse được (${raw == null ? 'null' : typeof raw}) — fail-closed` }],
      checks: { parsed: false },
      reviewedAt: new Date().toISOString(),
      inputs: { source: 'verdict-parser', workerClaimsRead: false },
    }
  }
  return { ...raw, checks: { ...raw.checks, parsed: true } }
}
