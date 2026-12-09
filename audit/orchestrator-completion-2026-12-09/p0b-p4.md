# Hoàn thiện orchestrator — P0b + P4 (lộ trình Gemini) — 09/12/2026

Tiếp theo `audit/stress-tests-2026-12-09/` — thực thi phần khả thi của lộ trình Gemini trong `gemini-consultation.md`.

## P0b — Profile headless load plugin mới `[DONE + verified]`

**Root cause** (không phải node_modules profile cache): `packages/bundle/base/package.json` **thiếu** `@deepseek-ai/dsh-llm-failover` trong `dependencies` — plugin được mount trong `base/cordis.patch.yml` từ GĐ0 nhưng pnpm không link vào `packages/bundle/base/node_modules/`. Loader (`vendor/loader/src/resolve.ts`) tạo helper `import.meta.resolve` anchor tại scope gần nhất của baseUrl (base bundle package) → resolution đi qua `packages/bundle/base/node_modules` → bare specifier `@deepseek-ai/dsh-llm-failover` ModuleNotFoundError. `dsh-llm-retry` có trong deps nên OK — giải thích nghịch lý "retry OK, failover FAIL" trong stress test.

**Fix**: thêm `"@deepseek-ai/dsh-llm-failover": "workspace:*"` vào `packages/bundle/base/package.json` + `pnpm install` (21s).

**Verify runtime**: headless profile SẠCH (`DSH_HOME` mới, không junction thủ công) + patch NIM → 0 warning did-not-activate, task hoàn thành "OK" (`t3g-runA.out` tiền thân `p0b-run.out`).

## P4 — Failover select-at-turn-recovery + durable selection `[DONE + verified e2e live]`

### Khám phá đã sửa root cause

1. **`AgentModel.select()` ĐÃ durable** (model-selection.ts:113-116 — append `model/selection`, projection fold `pending`) — evidence T3 cũ ("pending: null") sai vì plugin chưa activate (P0b). Re-run với plugin active: projcache `pending: nemotron` đúng.
2. **`applyConfiguredRoute` (agent-loop) ghi đè recorded selection khi resume** — mỗi resume/restore, config route (glm) được `select()` lại, đè pending failover (nemotron). Đây là lý do resume đi lại route chết.
3. **RequestErrorAction không mang selection** — step capture selection một lần; retry trong cùng step dùng captured selection cũ → không thể failover in-turn.

### Thay đổi code

| File | Thay đổi |
|---|---|
| `packages/core/agent/src/runtime-types.ts` | `Model` thêm `recorded(): Readonly<ModelSelection> \| null` (JSDoc đầy đủ); `RequestErrorAction = { kind: 'retry'; selection?: ModelSelection } \| undefined` |
| `packages/core/agent/src/model-selection.ts` | `AgentModel.recorded()` impl (readState pending ?? lastUsed) |
| `packages/core/agent-loop/src/agent.ts` | step retry-loop dùng biến `selection` mutable; retry action `selection` !== undefined → iteration kế prepareRequest trên route mới |
| `packages/core/agent-loop/src/index.ts` | `applyConfiguredRoute`: **recorded route khác config → giữ recorded** (failover/UI choice sống qua resume); explicit effort cùng route vẫn áp dụng (case 2 của `it.each` giữ nguyên hành vi) |
| `packages/llm/llm-failover/src/index.ts` | sau `select()`: `return { kind: 'retry', selection: {...} }` — cứu turn đang chạy; hết chain → turn giữ failure |
| `packages/test-support/agent-loop-testkit/src/model.ts` | stub thêm `recorded` (build fix) |
| `packages/llm/llm-failover/README.md` + `README.zh.md` | Summary/Implementation/Model Experience/Limitations cập nhật hành vi retry-in-turn (bilingual pair đồng bộ) |

### Bằng chứng e2e live (fault proxy 503 GLM vĩnh viễn, NIM thật)

Run A (`t3g`, session `session-e2a835e4`): proxy `glm 503 ×7 → nemotron 200` → **turn completed, answer "READY", exit 0** — failover cứu turn đang chạy (trước đây: turn chết).
Run B (resume same session, hỏi code word): tự chữa lên nemotron trong turn → **answer "CORVO"** — mạch ngữ cảnh giữ nguyên qua failover.
Run C (resume, "Say PONG"): **answer "PONG"** — 2 resume liên tiếp đều tự phục hồi.

### Tests

- Suite liên quan: **801 passed / 1 skipped (pre-existing) — 50 files** (testkit, core/agent, agent-loop, llm-retry, llm-failover, bundle/base, agent-team).
- Tests mới/cập nhật: failover.spec retry-in-turn expectation + composition test "recovers the failed request on the fallback inside the same turn"; coverage-edges "a retry action with a selection moves the retry onto the new route" (assert request #2 model = fallback); config-session-id `it.each` thêm "keeps a recorded failover route across resume".
- `build:artifacts`: **8 gates PASS** (sau khi sửa thêm 4 lỗi TS pre-existing của agent-team — xem dưới).

### Agent-team compile fixes (pre-existing build break từ GĐ2)

`build:artifacts` trước đó FAIL trên `packages/team/agent-team` — 4 nhóm lỗi TS: `parsePersisted` union thiếu `team/dispatch`/`team/gate` (projection.ts:147), `ctx.effect(async () => ...)` không trả Disposable (index.ts:83 — đổi thành `Promise<Disposable>` với dispose drainFlushes), `TeamDispatchId`/`TeamGateId` unused imports, 3 chỗ `?? state.tasks[0]`/`gates[0]` không narrow undefined (thay bằng fail-loud `TeamError('task not found')` + helper `gateTask()`). `agent-team tsc -b` exit 0; suite 82/82 pass.

## Follow-up ghi nhận (không giả định nguyên nhân)

- **Resume vẫn phát ≤6 request đến primary chết trước khi tự chữa lên fallback** (t3g-B/C: glm 503 ×6 → nemotron). Kết quả cuối đúng (CORVO/PONG trên nemotron), nhưng request đầu của resume chưa đi thẳng fallback — cần instrumentation để xác định seam (llm-retry budget state per-session hay thời điểm projection replay). Làm phiên sau với debug log.
- P0a (commit baseline nhánh rust): **chờ lệnh commit của chủ project** — không tự commit theo quy ước.
- P1 (side-effect hash + reviewer fail-closed), P2 (worktree isolation thật trong dispatcher), P3 (GĐ2 vào orchestrator path): thuộc `extensions/jev-hub-bridge` — phiên jev đang sở hữu, không sửa trong phiên này (đã nêu trong HANDOFF).
