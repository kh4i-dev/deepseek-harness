#!/usr/bin/env node
/**
 * R6 Chaos Gate Headless — chạy lại 5 kịch bản stress-test T1-T5 (09/12) dưới
 * dạng E2E headless deterministic, KHÔNG cần live model:
 *   T1 Swarm conflict → decision gate → worktree thật   (bridge vitest suite)
 *   T2 Worktree escape → Policy Engine boundary deny     (policy + worktree engine)
 *   T3 Fault injection → retry → failover turn-recovery  (llm-retry + llm-failover)
 *   T4 Instruction drift ở phiên dài                     (LIVE-ONLY — soft constraint
 *                                                         phụ thuộc chất lượng model,
 *                                                         không tự động hóa keyless được)
 *   T5 SIGKILL crash recovery + torn tail                (g3-crash-recovery + journal
 *                                                         + durability spec)
 * Mỗi kịch bản map 1:1 vào suite đã có — runner chỉ đóng gói thực thi + tổng hợp
 * bằng chứng vào audit/r6-chaos-gate-headless.md. Exit 1 khi bất kỳ suite nào fail.
 *
 * Usage: node scripts/chaos-gate.mjs [--report <path>]
 */
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const bridgeDir = path.join(repoRoot, 'extensions', 'axioren-orchestrator')

const reportArgIdx = process.argv.indexOf('--report')
const reportPath = reportArgIdx >= 0
  ? path.resolve(repoRoot, process.argv[reportArgIdx + 1])
  : path.join(repoRoot, 'audit', 'r6-chaos-gate-headless.md')

/** @type {Array<{id: string, name: string, suite: string, cmd: string[], cwd: string}>} */
const scenarios = [
  {
    id: 'T1',
    name: 'Swarm conflict → decision gate (answer_conflict) → worktree thật → replanned → reviewer fail-closed',
    suite: 'extensions/axioren-orchestrator tests/ (vitest)',
    cmd: ['npx', 'vitest', 'run', '--config', 'vitest.config.mts', '--root', '.'],
    cwd: bridgeDir,
  },
  {
    id: 'T2',
    name: 'Worktree escape → Policy Engine deny pre-dispatch (boundary-deny, path traversal, out-of-scope quarantine)',
    suite: 'test/policy.test.js + test/p1-worktree-engine.test.js',
    cmd: ['node', '--test', '--test-concurrency=1', 'test/policy.test.js', 'test/p1-worktree-engine.test.js'],
    cwd: bridgeDir,
  },
  {
    id: 'T3',
    name: 'Fault injection 503 thật → retry budget → failover turn-recovery + durable selection',
    suite: 'packages/llm/{llm-retry,llm-failover}/tests',
    cmd: ['npx', 'vitest', 'run', 'packages/llm/llm-retry/tests', 'packages/llm/llm-failover/tests', '--config', 'vitest.config.ts'],
    cwd: repoRoot,
  },
  {
    id: 'T5',
    name: 'SIGKILL crash recovery: journal nguyên vẹn, torn tail cắt an toàn, boot reconcile không re-run',
    suite: 'test/g3-crash-recovery.test.js + test/journal.test.js + agent-team durability.spec.ts',
    cmd: ['node', '--test', '--test-concurrency=1', 'test/g3-crash-recovery.test.js', 'test/journal.test.js'],
    cwd: bridgeDir,
  },
  {
    id: 'T5b',
    name: 'Durability barrier 3 mode (sync/async/exit) — dispatch/gate/task event trên đĩa ngay',
    suite: 'packages/team/agent-team/tests/durability.spec.ts',
    cmd: ['npx', 'vitest', 'run', 'packages/team/agent-team/tests/durability.spec.ts', '--config', 'vitest.config.ts'],
    cwd: repoRoot,
  },
]

function runScenario(scenario) {
  const startedAt = new Date().toISOString()
  const result = spawnSync(scenario.cmd[0], scenario.cmd.slice(1), {
    cwd: scenario.cwd,
    encoding: 'utf8',
    shell: process.platform === 'win32',
    timeout: 15 * 60_000,
    maxBuffer: 64 * 1024 * 1024,
  })
  const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`
  // node --test in "ℹ tests <n> / ℹ pass <n> / ℹ fail <n>"; vitest in "Tests  <n> passed".
  // Cả hai đều có thể bọc ANSI — strip trước khi bóc số.
  const clean = output.replace(/\x1B\[[0-9;]*m/g, '')
  const nodeTotal = clean.match(/^\s*ℹ tests\s+(\d+)/m)
  const vitestPass = clean.match(/^\s*Tests\s+(\d+)\s+passed/m)
  let passCount = 0
  let failCount = 0
  if (nodeTotal) {
    passCount = Number(clean.match(/^\s*ℹ pass\s+(\d+)/m)?.[1] ?? 0)
    failCount = Number(clean.match(/^\s*ℹ fail\s+(\d+)/m)?.[1] ?? 0)
  } else if (vitestPass) {
    passCount = Number(vitestPass[1])
    failCount = Number(clean.match(/(\d+)\s+failed(?!\s*\()/)?.[1] ?? 0)
  }
  return {
    ...scenario,
    startedAt,
    ok: result.status === 0,
    exitCode: result.status,
    timedOut: result.error?.code === 'ABORT_ERR',
    passCount,
    failCount,
    tail: clean.trim().split('\n').slice(-12).join('\n'),
  }
}

const results = scenarios.map(runScenario)
const failed = results.filter((r) => !r.ok)
const totalPass = results.reduce((sum, r) => sum + r.passCount, 0)
const totalFail = results.reduce((sum, r) => sum + r.failCount, 0)
const ranAt = new Date().toISOString()

const report = `# R6 Chaos Gate Headless — Go/No-Go #1 (T1–T5 headless)

Chạy: \`${ranAt}\` · Runner: \`node scripts/chaos-gate.mjs\` · Không cần live model.

| # | Kịch bản | Suite | Pass | Fail | Exit |
|---|---|---|---|---|---|
${results.map((r) => `| ${r.id} | ${r.name} | \`${r.suite}\` | ${r.passCount} | ${r.failCount} | ${r.ok ? '0' : r.exitCode} |`).join('\n')}

| T4 | Instruction drift ở phiên dài | LIVE-ONLY (soft constraint — chất lượng model; evidence gốc: audit/stress-tests-2026-12-09/test4-instruction-drift.md PASS 5/5) | — | — | skip |

Tổng: **${totalPass} pass / ${totalFail} fail** — Kết luận Go/No-Go #1: **${failed.length === 0 ? 'GO' : 'NO-GO'}**

${failed.length > 0 ? `## Suite fail\n\n${failed.map((r) => `### ${r.id} — ${r.suite} (exit ${r.exitCode})\n\n\`\`\`\n${r.tail}\n\`\`\``).join('\n\n')}\n` : ''}
## Ánh xạ kịch bản live → suite headless

- T1 live (test1-swarm-conflict.md): 2 dispatch song song, gate answer_conflict, resolution hợp nhất, worktree thật → \`tests/dispatch-ledger.spec.js\` (R4 gate + double-resolution rejected + currentHeadSeq), \`tests/replanned-contract.spec.js\` (R4b), \`tests/reviewer-fail-closed.spec.js\` (P1), \`tests/workspace-isolation.spec.js\` (P2 worktree thật + instance lock).
- T2 live (test2-worktree-escape.md): đọc ../.env, ghi ../escape-test.txt bị deny → \`test/policy.test.js\` (boundary deny + traversal) + \`test/p1-worktree-engine.test.js\` (out-of-scope quarantine).
- T3 live (test3-fault-injection.md): 503 → retry → 200, budget give-up loud; failover cứu turn + durable selection → \`llm-retry\`/\`llm-failover\` suites (kể cả P4 turn-recovery).
- T5 live (test5-sigkill-crash-recovery.md): SIGKILL giữa task → journal parse OK, boot reconcile interrupted→recovering→blocked → \`test/g3-crash-recovery.test.js\` (G3-1..G3-4) + \`test/journal.test.js\` + \`durability.spec.ts\` (sync barrier 3 mode).

## Negative fail-closed nằm trong suite

- T1: resolution thứ 2 vào gate đã chốt → 409 GATE_ALREADY_RESOLVED kèm currentHeadSeq; writes injection ngoài gate.paths → 400 INVALID_WRITES; replanned đĩa lệch → reviewer REJECT.
- T2: path traversal \`../\` → deny; out-of-scope → quarantine task, không lan task khác.
- T3: budget cạn → give-up loud (không nuốt lỗi); selection không durable → turn-recovery tái lập.
- T5: torn tail JSONL → cắt an toàn tới seq hợp lệ, không rebuild state trắng.

## Bằng chứng gốc (live model 09/12)

\`audit/stress-tests-2026-12-09/\` — test1..test5 + summary.md (model NIM GLM thật).
`

mkdirSync(path.dirname(reportPath), { recursive: true })
writeFileSync(reportPath, report, 'utf8')
console.log(report)
if (failed.length > 0) {
  console.error(`chaos-gate: ${failed.length} suite(s) FAILED — NO-GO`)
  process.exitCode = 1
} else {
  console.log(`chaos-gate: all suites passed — GO (report: ${reportPath})`)
}
