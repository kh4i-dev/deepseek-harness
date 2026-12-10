# R9 Report — Architect/Editor Mode (zero loop surgery)

## 1. Vòng & Phạm vi
`R9` | Files: `extensions/jev-hub-bridge/src/{prompt-sections.js, axio-dispatcher.js, engine.js, store.js}`, `tests/architect-editor.spec.js` (mới) | Seam: dispatcher prompt sections + run result → journal event | agent-loop SRC diff = 0, vendor diff = 0. **Không sửa loop** — chỉ prompt composition + 1 model call thuần trước tool-loop.

## 2. Thiết kế (Aider "separate architect/editor" áp vào orchestrator)
- `spec.dispatcher.architect === true` ⇒ trước khi editor tool-loop chạy, 1 model call THUẦN (không truyền tools — architect không ghi được gì) lập kế hoạch; plan vào section `ARCHITECT_PLAN` (order 75, sau OUTPUT_CONTRACT) của system prompt editor.
- Plan là bằng chứng durable: `execute()` trả kèm `architectPlan/architectModel` → engine emit `axio.task.architect.plan` → store fold vào `task.architect` (replay đọc được "editor đi theo kế hoạch nào").
- Fail-closed: architect call lỗi/plan rỗng ⇒ run chết sớm `stoppedBy='architect-plan-failed'` → task blocked durable — KHÔNG fallback im lặng sang editor-only.
- Mặc định tắt (`architect` absent) ⇒ hành vi editor không đổi byte (section ẩn khi plan rỗng).
- Token budget R8 bao luôn plan (vì plan nằm trong system prompt khi đo).

## 3. Bằng chứng (`tests/architect-editor.spec.js` 4/4 PASS)
1. Architect bật: đúng 1 call tools-less (nội dung prompt chứa ARCHITECT) trước; call sau có tools; system prompt editor chứa `ARCHITECT PLAN` + nội dung plan; đúng 1 event `axio.task.architect.plan`; fold `task.architect.plan` khớp.
2. Architect tắt: mọi call đều có tools (không call thuần), 0 plan event, `task.architect` null.
3. **Negative fail-closed**: architect 503 ⇒ task `blocked` với reason chứa `architect-plan-failed`, editor 0 call, 0 plan event.
4. Section ẩn khi plan rỗng/không truyền.

## 4. Regression
- Bridge vitest suite: **25/25 PASS** (7 files).
- agent-team + llm-failover + llm-retry: **138/138 PASS**.
- `git diff --check` = 0; agent-loop SRC diff = 0; commit SHA: (xem git log).
- Pre-existing legacy fails (E1/E3 dispatcher-executor, P6 /plan 503) đã chứng minh tồn tại từ trước R7 — không thuộc R9.

## 5. Còn lại
- R10: Real-Repo Swarm Soak Test (swarm thật trên repo thật, nhiều goal song song).
- R11: README pair (jev-hub-bridge) + Release v1.0.0-rc1.
