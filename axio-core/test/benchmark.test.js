// A/B Benchmark Gate (số thật, stub provider + lệnh local thật):
// cùng 1 task 4 bước (edit/verify) so sánh vòng lặp Standard (gọi LLM sau MỖI bước,
// static prefix = prompt dispatcher thật của harness đo qua child process) với axio-core direct
// (Freehand prefix + run_plan). Bảng 4 chỉ số: staticPrefixTokens, llmCalls, skippedLlmCalls, totalTokens.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import {mkdtempSync, rmSync } from 'node:fs'

// v1.0.1 temp teardown hygiene: mọi mkdtemp tự đăng ký và được dọn sau suite
// (rmSync maxRetries:3 retryDelay:50 — chống EBUSY/EPERM khi Windows còn giữ handle).
import { mkdtempSync as mkTempRaw } from 'node:fs'
const TEMP_DIRS = []
const mkTempDir = (...args) => { const dir = mkTempRaw(...args); TEMP_DIRS.push(dir); return dir }
after(() => { for (const dir of TEMP_DIRS) { try { rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 }) } catch { /* handle còn mở trên Windows — temp-hygiene gate sẽ đo */ } } })
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { ContextFs, estimateTokens } from '../src/context-fs.js'
import { buildSystemPrompt, runLoop } from '../src/loop.js'
import { execPrimitive } from '../src/primitives.js'

const STEPS = [
  { id: 's1', cmd: `node -e "require('fs').writeFileSync('f.txt','a')"`, check: { type: 'exit0' } },
  { id: 's2', cmd: `node -e "require('fs').appendFileSync('f.txt','b')"`, check: { type: 'exit0' } },
  { id: 's3', cmd: `node -e "process.stdout.write(require('fs').readFileSync('f.txt','utf8'))"`, check: { type: 'stdout_regex', pattern: '^ab$' } },
  { id: 's4', cmd: `node -e "process.exit(0)"`, check: { type: 'exit0' } },
]

// Đo static prefix THẬT của harness: spawn child node import động prompt-sections.js của bridge
// (test file này KHÔNG import extensions/ — boundary gate vẫn sạch; đường dẫn truyền qua argv).
function measureHarnessPrefixTokens() {
  const bridgeUrl = new URL('../../extensions/axioren-orchestrator/src/prompt-sections.js', import.meta.url).href
  const childCode = [
    'const m = await import(process.argv.at(-1))',
    'const r = m.buildDispatcherSections({ task: { spec: { writes: [{ path: "demo.ts" }] } }, swarm: null })',
    'const text = m.joinSections(r.sections)',
    'process.stdout.write(JSON.stringify({ tokens: m.estimateTokens(text), chars: text.length }))',
  ].join(';')
  const out = spawnSync(process.execPath, ['--input-type=module', '-e', childCode, bridgeUrl], { encoding: 'utf8', timeout: 30_000 })
  assert.equal(out.status, 0, `child đo prefix lỗi: ${out.stderr}`)
  return JSON.parse(out.stdout).tokens
}

function stubProvider(script) {
  let i = 0
  return {
    async complete() {
      const step = script[Math.min(i, script.length - 1)]
      i += 1
      return {
        text: step.text ?? '',
        assistantMessage: { role: 'assistant', content: step.text ?? null, tool_calls: step.toolCalls ?? [] },
        toolCalls: step.toolCalls ?? [],
        usage: { prompt_tokens: 0, completion_tokens: 0, total_tokens: step.tokens, costUsd: step.tokens / 1_000_000 },
      }
    },
  }
}

function execDeps(cwd, runRoot) {
  return {
    cwd,
    maxTimeoutMs: 300_000,
    ctxFs: ContextFs.forRun(runRoot, 'bench'),
    stats: { llmCalls: 0, skippedLlmCalls: 0, planHits: 0, planWakes: 0, tokensUsed: 0, costUsd: 0 },
    depth: 0, maxDepth: 1, maxPlanWakes: 3, turn: 1,
    meta: () => ({ turn: 1, maxTurns: 25, tokensUsed: 0, costUsd: 0, llmCalls: 0, skippedLlmCalls: 0, planHits: 0 }),
    spawnImpl: spawn,
  }
}

test('A/B Benchmark Gate: axio-core direct (run_plan) vs Standard loop trên cùng task 4 bước', async () => {
  const work = mkTempDir(join(tmpdir(), 'axio-bench-'))
  const runRoot = mkTempDir(join(tmpdir(), 'axio-benchrun-'))

  // --- Standard loop: gọi LLM sau MỖI bước, prefix = harness dispatcher prompt thật ---
  const harnessPrefix = measureHarnessPrefixTokens()
  const standard = { staticPrefixTokens: harnessPrefix, llmCalls: 0, skippedLlmCalls: 0, totalTokens: 0 }
  const deps = execDeps(work, runRoot)
  for (const step of STEPS) {
    standard.llmCalls += 1
    standard.totalTokens += harnessPrefix + 50 // prefix static + 50 token cho turn
    const r = await execPrimitive({ cmd: step.cmd }, { ...deps, turn: standard.llmCalls })
    assert.equal(r.ok, true, `standard step ${step.id} phải pass: ${r.stderr}`)
  }
  standard.llmCalls += 1 // lượt kết thúc không tool call
  standard.totalTokens += harnessPrefix + 10

  // --- axio-core direct: 1 lượt nộp run_plan chạy cả 4 bước, 1 lượt kết thúc ---
  // staticPrefix = system prompt only (trong API OpenAI-compatible, tools là tham số riêng,
  // không nằm trong messages ⇒ không tính vào prefix tokens của messages)
  const axioPrefix = estimateTokens(buildSystemPrompt({ cwd: work, maxTimeoutMs: 300_000 }))
  const provider = stubProvider([
    { toolCalls: [{ id: 'c1', function: { name: 'run_plan', arguments: JSON.stringify({ planId: 'bench-4step', steps: STEPS }) } }], tokens: axioPrefix + 60 },
    { text: 'hoàn thành 4 bước', tokens: axioPrefix + 10 },
  ])
  const res = await runLoop({
    provider, prompt: 'edit + verify task 4 bước', cwd: work,
    ctxFs: ContextFs.forRun(runRoot, 'axio'), runRoot, runId: 'axio',
  })
  assert.equal(res.status, 'done')
  const planMsg = res.messages.find((m) => m.role === 'tool' && m.name === 'run_plan')
  assert.equal(JSON.parse(planMsg.content).ok, true)
  const axio = { staticPrefixTokens: axioPrefix, llmCalls: res.stats.llmCalls, skippedLlmCalls: res.stats.skippedLlmCalls, totalTokens: res.stats.tokensUsed }

  console.log('\n  A/B Benchmark Gate (task 4 bước edit/verify, số thật):')
  console.log('  | chỉ số              | Standard (LLM mỗi bước) | axio-core direct (run_plan) |')
  console.log(`  | staticPrefixTokens  | ${String(standard.staticPrefixTokens).padEnd(22)} | ${String(axio.staticPrefixTokens).padEnd(27)} |`)
  console.log(`  | llmCalls            | ${String(standard.llmCalls).padEnd(22)} | ${String(axio.llmCalls).padEnd(27)} |`)
  console.log(`  | skippedLlmCalls     | ${String(standard.skippedLlmCalls).padEnd(22)} | ${String(axio.skippedLlmCalls).padEnd(27)} |`)
  console.log(`  | totalTokens         | ${String(standard.totalTokens).padEnd(22)} | ${String(axio.totalTokens).padEnd(27)} |\n`)

  assert.ok(axio.llmCalls < standard.llmCalls, 'axio-core phải ít LLM call hơn rõ rệt')
  assert.equal(axio.skippedLlmCalls, 3, '4 bước pass ⇒ 3 bước không tốn LLM call')
  assert.ok(axio.totalTokens < standard.totalTokens, 'tổng token axio-core phải thấp hơn (prefix nhỏ hơn + ít call hơn)')
})
