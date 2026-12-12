// axio-core loop: vòng lặp turn thuần. Mọi dependency qua tham số cfg —
// không event-bus, không plugin-registry. Journal chỉ là hàm emit/journalEmit do caller bơm vào.
import { ContextFs } from './context-fs.js'
import { activeToolSchemas, execOnlySchemas, execPrimitive, runPlanPrimitive, subloopPrimitive } from './primitives.js'

export const DEFAULT_MAX_TURNS = 25
export const DEFAULT_MAX_PLAN_WAKES = 3
export const DEFAULT_MAX_DEPTH = 1
export const DEFAULT_MAX_TIMEOUT_MS = 300_000

/** System prompt cố định ~200 từ: môi trường + đúng 3 primitive + đọc artifact bằng rg/sed + nghiệm thu. */
export function buildSystemPrompt({ cwd, maxTimeoutMs, mode = 'direct' }) {
  return [
    `Bạn là agent chạy ở chế độ ${mode} trong cwd=${cwd} (OS=${process.platform}, shell mặc định của hệ thống).`,
    `Bạn có ĐÚNG 3 công cụ: exec (chạy lệnh shell, tự chọn timeoutMs, trần ${maxTimeoutMs}ms), run_plan (mảng bước tuyến tính + check, không rẽ nhánh), subloop (đọc/review cô lập, tối đa 6 turn, chỉ 1 cấp).`,
    `Không có tool đọc file rời: dùng exec với rg/sed/grep để đọc và lọc dữ liệu.`,
    `Output của lệnh >4KB đã bị spill ra artifacts/ — đọc phần còn lại bằng rg/sed trên file artifact thay vì in lại toàn bộ.`,
    `Mọi tool result có trường _meta (elapsedMs, timeoutMs, turn, maxTurns, tokensUsed, costUsd, llmCalls, skippedLlmCalls, planHits) — dùng nó để tự điều chỉnh chiến lược.`,
    `Nghiệm thu: hoàn thành đúng yêu cầu; mọi lệnh kiểm chứng (test/typecheck/build) phải exit 0 trước khi kết thúc.`,
  ].join('\n')
}

function collectRefs(messages) {
  const refs = []
  for (const m of messages) {
    if (m.role !== 'tool' || typeof m.content !== 'string') continue
    try {
      const r = JSON.parse(m.content)
      if (r.artifactPath) refs.push(r.artifactPath)
    } catch (parseErr) { /* tool result không phải JSON hợp lệ: bỏ qua khi gom refs */ }
  }
  return refs
}

function parseToolCall(call) {
  const name = call.function?.name ?? call.name ?? ''
  let args = {}
  const raw = call.function?.arguments ?? call.arguments ?? '{}'
  try { args = JSON.parse(raw) } catch (parseErr) { args = { __parseError: String(parseErr) } }
  return { id: call.id ?? `call-${Date.now()}`, name, args }
}

/**
 * runLoop(cfg): 1 vòng lặp agent tối giản.
 * cfg: { provider, prompt, cwd, ctxFs, emit, grantCheck, maxTimeoutMs, maxTurns, maxPlanWakes,
 *        maxDepth, contextWindowTokens, depth, runRoot, runId, spawnImpl, systemPrompt }
 * Trả { status: 'done'|'blocked', output?, reason?, stats, refs, messages }.
 */
export async function runLoop(cfg) {
  const {
    provider, prompt, cwd = process.cwd(), ctxFs, emit = () => {},
    grantCheck = null, maxTimeoutMs = DEFAULT_MAX_TIMEOUT_MS,
    maxTurns = DEFAULT_MAX_TURNS, maxPlanWakes = DEFAULT_MAX_PLAN_WAKES, maxDepth = DEFAULT_MAX_DEPTH,
    contextWindowTokens = 128_000, depth = 0, runRoot = cwd, runId = `run-${Date.now()}`,
    spawnImpl, systemPrompt = buildSystemPrompt({ cwd, maxTimeoutMs, mode: depth > 0 ? 'subloop' : 'direct' }),
  } = cfg
  if (!provider || typeof provider.complete !== 'function') throw new Error('runLoop cần provider có complete()')
  if (!ctxFs) throw new Error('runLoop cần ctxFs (ContextFs)')
  const stats = { llmCalls: 0, skippedLlmCalls: 0, planHits: 0, planWakes: 0, tokensUsed: 0, costUsd: 0 }
  const messages = [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: String(prompt) },
  ]
  const toolSchemas = depth >= maxDepth ? execOnlySchemas() : activeToolSchemas()
  const depsFor = (turn) => ({
    cwd, maxTimeoutMs, grantCheck, ctxFs, stats, depth, maxDepth, maxPlanWakes, turn, spawnImpl,
    meta: () => ({ turn, maxTurns, tokensUsed: stats.tokensUsed, costUsd: stats.costUsd, llmCalls: stats.llmCalls, skippedLlmCalls: stats.skippedLlmCalls, planHits: stats.planHits }),
  })
  for (let turn = 1; turn <= maxTurns; turn++) {
    const pruned = ctxFs.pruneMessages(messages, { contextWindowTokens })
    const res = await provider.complete({ messages: pruned, tools: toolSchemas })
    stats.llmCalls += 1
    stats.tokensUsed += res.usage?.totalTokens ?? res.usage?.total_tokens ?? 0
    stats.costUsd += res.usage?.costUsd ?? 0
    emit('loop.llm.turn', { turn, usage: res.usage })
    ctxFs.appendEvent('loop.llm.turn', { turn, usage: res.usage })
    messages.push(res.assistantMessage ?? { role: 'assistant', content: res.text })
    if (!res.toolCalls?.length) {
      ctxFs.writeState({ status: 'done', stats })
      return { status: 'done', output: res.text, stats, refs: collectRefs(messages), messages }
    }
    for (const call of res.toolCalls) {
      const { id, name, args } = parseToolCall(call)
      const deps = depsFor(turn)
      let result
      if (name === 'exec') {
        result = await execPrimitive(args, deps)
      } else if (name === 'run_plan' && depth < maxDepth) {
        result = await runPlanPrimitive(args, deps)
      } else if (name === 'subloop' && depth < maxDepth) {
        const subFs = ContextFs.forRun(runRoot, `${runId}-sub-${turn}`)
        result = await subloopPrimitive(args, {
          ...deps,
          runInnerLoop: async ({ goal, maxTurns: mt }) => {
            const inner = await runLoop({ ...cfg, prompt: goal, maxTurns: mt, depth: depth + 1, ctxFs: subFs, runId: `${runId}-sub-${turn}`, runRoot })
            return { status: inner.status, output: inner.output, refs: inner.refs, artifactPath: subFs.runDir }
          },
        })
      } else {
        result = { ok: false, errorCode: 'tool-not-available', stderr: `tool '${name}' không khả dụng ở depth=${depth}`, _meta: deps.meta() }
      }
      result._meta = { elapsedMs: 0, timeoutMs: 0, ...deps.meta(), ...result._meta } // hợp đồng: mọi tool result đủ 10 trường _meta
      emit(`tool.${name}`, { turn, ok: result.ok })
      ctxFs.appendEvent(`tool.${name}`, { turn, ok: result.ok, errorCode: result.errorCode })
      messages.push({ role: 'tool', tool_call_id: id, name, content: JSON.stringify(result) })
      if (result.blocked) {
        ctxFs.writeState({ status: 'blocked', reason: result.reason, stats })
        return { status: 'blocked', reason: result.reason, stats, refs: collectRefs(messages), messages }
      }
    }
  }
  ctxFs.writeState({ status: 'blocked', reason: 'max-turns-exceeded', stats })
  return { status: 'blocked', reason: 'max-turns-exceeded', stats, refs: collectRefs(messages), messages }
}
