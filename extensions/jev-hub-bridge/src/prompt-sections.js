/**
 * R8: section-based dispatcher prompt — nguyên tắc 3.3 (section-based, never
 * monolithic persona) áp vào executor tool-loop. Mỗi khối prompt là một section
 * có tên + order cố định (DISPATCHER_SECTION_ORDERS); system prompt ghép theo
 * order, và mỗi run đo token budget fail-loud TRƯỚC khi gọi model (run vượt
 * ngân sách chết sớm với stoppedBy='prompt-budget', không đốt token).
 */

/** Canonical order của các section trong system prompt dispatcher. */
export const DISPATCHER_SECTION_ORDERS = {
  ROLE: -100,
  WRITE_CONTRACT: -50,
  SWARM_POLICY: 0,
  OUTPUT_CONTRACT: 50,
  ARCHITECT_PLAN: 75,
}

/** Ước lượng thô chars/token cho tiếng Việt + code (thiên về an toàn: 4). */
export const PROMPT_CHARS_PER_TOKEN = 4

/**
 * What the previous attempt got wrong, for the prompt of a repair attempt. Every executor needs it:
 * without it a repair repeats the same prompt and has no reason to produce anything different.
 * @param {object} task
 * @returns {string[]} empty when there is nothing to repair
 */
export function buildRepairLines(task) {
  const failedChecks = (task.verify?.results ?? []).filter((r) => r && r.ok === false)
  const reviewBlockers = task.review?.blockers ?? []
  const isRepair = (task.review?.repairs ?? 0) > 0 || failedChecks.length > 0 || reviewBlockers.length > 0
  const repairLines = []
  if (isRepair && (failedChecks.length > 0 || reviewBlockers.length > 0)) {
    repairLines.push(
      '',
      'REPAIR FEEDBACK (bắt buộc sửa dứt điểm các lỗi kiểm thử/duyệt dưới đây rồi ghi lại file hoàn chỉnh):',
    )
    for (const fc of failedChecks) {
      repairLines.push(`- [verify:${fc.type}] ${fc.path}: ${fc.detail ?? 'failed'}`)
    }
    for (const b of reviewBlockers) {
      repairLines.push(`- [reviewer:${b.code}] ${b.detail ?? ''}`)
    }
    repairLines.push(
      'Hướng dẫn sửa: Đọc lại các file hiện có trong workspace (ví dụ bằng fs_read). Nếu HTML nạp <script src="app.js"> thường (không có type="module"), KHÔNG dùng `export`/`import`; nếu dùng `type="module"`, phải đảm bảo không gọi hàm module-scope từ inline HTML handler mà không gắn `window.*`. Đảm bảo DOM ID/selector khớp giữa HTML và JS.',
    )
  }
  return repairLines
}

/**
 * Dựng các section prompt cho 1 lần execute của dispatcher.
 * @param {object} input
 * @param {object} input.task - task đang chạy (spec.writes / verifyChecks).
 * @param {object|null} input.swarm - swarm board (null ⇒ không section swarm).
 * @returns {{sections: Array<{name: string, order: number, text: string}>, repairLines: string[]}}
 */
export function buildDispatcherSections({ task, swarm, architectPlan = null }) {
  const contractWrites = task.spec?.writes ?? []
  const fallbackChecks = contractWrites.length === 0
    ? (task.spec?.verifyChecks ?? []).filter((c) => typeof c?.path === 'string' && c.path.trim())
    : []
  const writeContract = contractWrites.length > 0
    ? contractWrites.map((w) => (
      w.content
        ? `- ${w.path}: file PHẢI tồn tại và PHẢI chứa nguyên văn dòng: "${String(w.content).slice(0, 200)}"`
        : `- ${w.path}: file PHẢI tồn tại và có nội dung hoàn chỉnh trong workspace`
    )).join('\n')
    : (fallbackChecks.length > 0
      ? fallbackChecks.map((c) => `- ${c.path}: file PHẢI tồn tại theo tiêu chí verify trong workspace`).join('\n')
      : '- (không có khai báo write cụ thể — hãy ghi artifact mô tả kết quả vào output.md)')
  const repairLines = buildRepairLines(task)
  const sections = [
    {
      name: 'ROLE',
      order: DISPATCHER_SECTION_ORDERS.ROLE,
      text: 'Bạn là executor tool-loop của AXIOREN. Workspace là thư mục hiện hành; mọi path tool là TƯƠNG ĐỐI trong workspace.',
    },
    {
      name: 'WRITE_CONTRACT',
      order: DISPATCHER_SECTION_ORDERS.WRITE_CONTRACT,
      text: `Hợp đồng write đã khai (bắt buộc tuân thủ):\n${writeContract}`,
    },
    ...(swarm ? [{
      name: 'SWARM_POLICY',
      order: DISPATCHER_SECTION_ORDERS.SWARM_POLICY,
      text: 'Swarm board khả dụng: gọi swarm_read để đọc interface/ID/export từ worker khác trước khi viết và gọi swarm_post chia sẻ hợp đồng bạn vừa tạo.',
    }] : []),
    {
      name: 'OUTPUT_CONTRACT',
      order: DISPATCHER_SECTION_ORDERS.OUTPUT_CONTRACT,
      text: [
        'Viết code đầy đủ sẵn sàng chạy thực tế (KHÔNG viết stub/placeholder tối giản), đảm bảo cú pháp JS hợp lệ và khớp chính xác DOM ID / class / script links giữa các file.',
        'CHỈ ghi đúng các đường dẫn file trong Hợp đồng write (KHÔNG tự ý tạo thêm file báo cáo/tóm tắt ngoài danh sách đó, nếu không reviewer sẽ reject diff-out-of-scope).',
        'Hãy hoàn thành bằng fs_write rồi kết thúc bằng câu trả lời không còn tool_call. KHÔNG ghi ra ngoài workspace.',
      ].join('\n'),
    },
    ...(typeof architectPlan === 'string' && architectPlan.trim() !== '' ? [{
      name: 'ARCHITECT_PLAN',
      order: DISPATCHER_SECTION_ORDERS.ARCHITECT_PLAN,
      text: `ARCHITECT PLAN (bắt buộc đi theo đúng kế hoạch này):\n${architectPlan}`,
    }] : []),
  ]
  return { sections, repairLines }
}

/**
 * Ghép sections theo order tăng dần (ổn định, không phụ thuộc thứ tự mảng).
 * @param {Array<{name: string, order: number, text: string}>} sections
 * @returns {string}
 */
export function joinSections(sections) {
  return [...sections]
    .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
    .map((s) => s.text)
    .join('\n')
}

/**
 * Ước lượng token của prompt (chars / PROMPT_CHARS_PER_TOKEN, làm tròn lên).
 * @param {string} text
 * @returns {number}
 */
export function estimateTokens(text) {
  return Math.ceil(text.length / PROMPT_CHARS_PER_TOKEN)
}

/**
 * Kiểm tra token budget fail-loud của system prompt cho 1 run.
 * @param {Array<{name: string, order: number, text: string}>} sections
 * @param {number} maxTokens - budget token tối đa cho system prompt.
 * @returns {{ok: true, tokens: number} | {ok: false, tokens: number, over: Array<{name: string, tokens: number, budget: number}>}}
 */
export function checkPromptTokenBudget(sections, maxTokens) {
  const tokens = estimateTokens(joinSections(sections))
  if (tokens <= maxTokens) return { ok: true, tokens }
  const over = [...sections]
    .sort((a, b) => a.order - b.order)
    .map((s) => ({ name: s.name, tokens: estimateTokens(s.text), budget: maxTokens }))
    .filter((s) => s.tokens > maxTokens)
  return { ok: false, tokens, over: over.length > 0 ? over : [{ name: 'TOTAL', tokens, budget: maxTokens }] }
}
