// evidence.mjs — bộ ghi kết quả cho một case acceptance.
//
// Mỗi check là một phát biểu kiểm chứng được, có trạng thái riêng:
//   pass    — đã quan sát thấy hành vi đúng trên app thật
//   fail    — quan sát thấy hành vi sai (kèm bằng chứng)
//   blocked — capability backend chưa tồn tại; KHÔNG thay bằng mock để lấy PASS
//   skip    — không chạy được trong môi trường này (kèm lý do cụ thể)
// Case không bao giờ tự nhận PASS nếu chỉ có blocked/skip.

/** Tạo context cho một case. */
export function createCase(options) {
  const { id, title, kind, covers } = options
  const checks = []
  const evidence = {}
  const artifacts = []
  const startedAt = new Date()

  const push = (name, status, detail) => {
    checks.push({ name, status, detail: detail ?? null, at: new Date().toISOString() })
    return status
  }

  const context = {
    id,
    title,
    kind,
    covers,
    checks,
    evidence,
    artifacts,
    startedAt,
    /** Ghi một bằng chứng có cấu trúc (sẽ vào evidence JSON). */
    record(key, value) {
      evidence[key] = value
      return value
    },
    /** Ghi đường dẫn artifact (screenshot, log) để runner sao chép ra ngoài. */
    artifact(name, filePath) {
      artifacts.push({ name, path: filePath })
      return filePath
    },
    ok(name, condition, detail) {
      return push(name, condition ? 'pass' : 'fail', condition ? detail : (detail ?? 'điều kiện không đúng'))
    },
    eq(name, actual, expected, detail) {
      const equal = JSON.stringify(actual) === JSON.stringify(expected)
      return push(name, equal ? 'pass' : 'fail', equal ? (detail ?? null) : { expected, actual, note: detail ?? null })
    },
    /** So khớp có kiểm tra kiểu: dùng cho số/chuỗi để không lọt 200 vs '200'. */
    eqStrict(name, actual, expected, detail) {
      const equal = Object.is(actual, expected)
      return push(name, equal ? 'pass' : 'fail', equal ? (detail ?? null) : { expected, actual: actual === undefined ? '<undefined>' : actual, note: detail ?? null })
    },
    skip(name, reason) {
      return push(name, 'skip', reason)
    },
    blocked(name, reason) {
      return push(name, 'blocked', reason)
    },
    /** Chạy một phát biểu; exception => fail có thông điệp, không làm sập case. */
    async check(name, fn) {
      try {
        const result = await fn()
        if (result === false) return push(name, 'fail', 'phát biểu trả về false')
        return push(name, 'pass', typeof result === 'string' ? result : null)
      } catch (error) {
        return push(name, 'fail', error?.message ?? String(error))
      }
    },
  }

  context.finish = (error) => {
    if (error) push('case-error', 'fail', error?.stack ?? String(error))
    const counts = { pass: 0, fail: 0, blocked: 0, skip: 0 }
    for (const check of checks) counts[check.status] += 1
    let status
    if (counts.fail > 0) status = 'FAIL'
    else if (counts.blocked > 0) status = counts.pass > 0 ? 'PARTIAL' : 'BLOCKED'
    else if (counts.pass > 0) status = 'PASS'
    else status = 'SKIP'
    return {
      id, title, kind, covers,
      status,
      counts,
      startedAt: startedAt.toISOString(),
      elapsedMs: Date.now() - startedAt.getTime(),
      checks,
      evidence,
      artifacts,
    }
  }

  return context
}
