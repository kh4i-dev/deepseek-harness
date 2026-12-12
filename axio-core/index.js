// ESM entrypoint DUY NHẤT của axio-core ở Pha 1 (launch rule AGENTS.md:13):
// KHÔNG có bin trong package.json, KHÔNG argv escape — chỉ programmatic ESM entrypoint.
// Cách chạy: node --input-type=module -e "import('<abs path>/axio-core/index.js').then(m => m.runDirect({ prompt: '...' }))"
// hoặc trong test/bench: import { runLoop, runDirect } from '<path>/axio-core/index.js'
export { ContextFs, estimateTokens } from './src/context-fs.js'
export { buildSystemPrompt, runLoop } from './src/loop.js'
export { createHttpProvider, normalizeUsage, ProviderError } from './src/provider.js'
export { activeToolSchemas, execPrimitive, runPlanPrimitive, subloopPrimitive, validateTimeoutMs } from './src/primitives.js'

import { ContextFs } from './src/context-fs.js'
import { runLoop } from './src/loop.js'
import { createHttpProvider } from './src/provider.js'

/**
 * Chạy 1 task ở chế độ direct thuần: 1 lệnh ESM trên repo hiện hành,
 * không worktree/lease/engine.ev của bridge. Provider mặc định đọc env
 * DEEPSEEK_API_KEY / DEEPSEEK_BASE_URL / AXIO_MODEL; có thể inject provider riêng cho test/A-B.
 */
export async function runDirect({ prompt, cwd = process.cwd(), runId = `run-${Date.now()}`, provider, maxTimeoutMs = 300_000, ...rest }) {
  const ctxFs = ContextFs.forRun(cwd, runId)
  const prov = provider ?? createHttpProvider({
    baseUrl: process.env.DEEPSEEK_BASE_URL ?? 'https://api.deepseek.com',
    apiKey: process.env.DEEPSEEK_API_KEY,
    model: process.env.AXIO_MODEL ?? 'deepseek-v4-pro',
  })
  return runLoop({ provider: prov, prompt, cwd, ctxFs, runId, runRoot: cwd, maxTimeoutMs, emit: (t, p) => ctxFs.appendEvent(t, p), ...rest })
}
