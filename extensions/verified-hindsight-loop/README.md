# verified-hindsight-loop

Plugin Cordis out-of-tree cho sandbox "Verified Inner Loop + Hindsight" (nghiên cứu Pha 3, xem `docs/02-fork-blueprint.md`). Vòng lặp tất định cho MỘT agent: trace tạm theo phiên, circuit breaker chống sửa mù, verification gate tất định sau khi ghi file, và **chỉ retain vào Hindsight những bài học đã kiểm chứng FAIL→PASS** — với bank sandbox explicit, không bao giờ chạm bank dự án thật.

## Guardrails (bất biến)

1. **Verified-only retain**: chỉ state machine `FAIL(sig S) → edit → verify PASS` mới được retain; log fail thô không bao giờ rời máy.
2. **Scrubber bắt buộc**: mọi payload qua regex secret + `.env` value matching + entropy pass TRƯỚC khi gọi Hindsight.
3. **Sandbox bank explicit**: mọi URL ghi vào `/v1/default/banks/coding-agent%3A%3Asandbox-test/...` — bank luôn là tham số bắt buộc của client, không suy diễn từ repo.
4. **Zero core changes**: chỉ dùng seam native (`tools/pre-execute`, `tools/post-execute`, `agent/pre-step`, `agent/created`) — audit chi tiết trong `docs/01-seam-audit.md`.

## Kiến trúc

| Module | Vai trò |
|---|---|
| `src/index.js` | Function plugin (`name`/`inject`/`apply`): wire listeners + `resolveConfig` (defaults ← patch config ← ENV `VLOOP_*`, fail-loud) |
| `src/loop.js` | `VerifiedLoopController` — Cordis-free: breaker state machine, verification gate, promotion, recall injection |
| `src/signature.js` | `errorSignature`: chuẩn hóa tất định (bỏ số/version/timestamp/hex/size rồi sha256-10) |
| `src/trace.js` | `TraceStore`: JSONL tạm theo phiên, retention purge — không model-visible, không durable |
| `src/scrubber.js` | `redactSecrets`: pattern + env + entropy, `[REDACTED:<type>]` |
| `src/verification.js` | `runVerification` (template `{files}`/`{package}`, timeout) + `pruneFailureLog` (chỉ giữ `file:line` + error signal, cap ký tự) |
| `src/hindsight-client.js` | REST client tối thiểu: `retain` (POST `/memories`, async) + `recall` (POST `/memories/recall`), route theo bundle adapter chính chủ 0.9.1 |

Listener wiring:

- `tools/pre-execute` → breaker: ≥3 FAIL liên tiếp cùng signature (hoặc ≥3 lần ghi cùng file không PASS xen kẽ) ⇒ `{kind:'deny', info:{code:'REPEAT_FAILURE'}}` kèm reason ép chẩn đoán root-cause + gợi ý recall.
- `tools/post-execute` → write tool + `verifyMode: on-edit` ⇒ chạy verify; exit≠0 ⇒ `{kind:'block', feedback:<log đã prune>, info:{code:'CHECK_FAILED'}}`; exit=0 ⇒ trace PASS + reset counters + promotion (nếu có pending FAIL cùng file) ⇒ scrub ⇒ retain.
- `agent/pre-step` → recall injection: prompt đầu phiên hoặc prompt đầu sau compaction (`agent/created` source `compact`) ⇒ append user message `source.kind: 'verified-loop-recall'` (durable + logged; dedup theo prompt và theo text).
- `tools/result` KHÔNG dùng — kết quả freeze sau `finalizeContent`; gate quyết định ở `post-execute` là đủ.

## Cấu hình (ENV `VLOOP_*` thắng patch config)

| ENV | Default | Ý nghĩa |
|---|---|---|
| `VLOOP_DISABLED` | `0` | `1`/`true` = không đăng ký listener |
| `VLOOP_TRACE_DIR` | `.dsh/verified-loop/traces` | thư mục JSONL tạm |
| `VLOOP_RETENTION_DAYS` | `7` | purge trace cũ |
| `VLOOP_VERIFY_MODE` | `on-edit` | `off` \| `on-edit` |
| `VLOOP_VERIFY_COMMAND` | `pnpm vitest related {files} --run` | lệnh verify (template `{files}`/`{package}`) |
| `VLOOP_VERIFY_TIMEOUT_MS` | `120000` | timeout verify |
| `VLOOP_MAX_FEEDBACK_CHARS` | `4000` | cap log đã prune |
| `VLOOP_BREAKER_THRESHOLD` | `3` | số lần fail liên tiếp chạm breaker |
| `VLOOP_BREAKER_SCOPE` | `signature` | `signature` \| `tool` |
| `VLOOP_RECALL_ENABLED` | `1` | tắt/bật inject recall |
| `VLOOP_RECALL_LIMIT` / `VLOOP_RECALL_MAX_CHARS` / `VLOOP_INJECT_QUERY_MAX_CHARS` | `3` / `2000` / `500` | ngân sách recall |
| `VLOOP_REPO_ROOT` | `process.cwd()` | gốc để tính module + `.env` |
| `VLOOP_HINDSIGHT_URL` | `http://127.0.0.1:9077` | daemon URL |
| `VLOOP_SANDBOX_BANK` | `coding-agent::sandbox-test` | bank sandbox — KHÔNG đổi thành bank thật |

## Mount

```yaml
# overlay --patch hoặc bundle qua dsh plugin add (package declare dsh.bundle):
- insert:
    - id: verified-hindsight-loop
      name: 'verified-hindsight-loop'   # resolved từ node_modules của profile
```

## Multi-harness deployment (OpenCode + Antigravity)

Core `src/` harness-agnostic. Ba adapter đã triển khai + smoke test thật (17/12/2026):

| Harness | Adapter | Vị trí | Trạng thái |
|---|---|---|---|
| Axioren/DSH | plugin Cordis này | junction `~\.dsh\profiles\headless\node_modules\verified-hindsight-loop` + dòng insert trong `cordis.patch.yml` của profile | Verified: `--dump-config` liệt kê row + boot thật chạm LLM-401 với plugin load sạch |
| OpenCode | v2 plugin — hooks `tool.execute.before/after`, `chat.message`, `event` | `~\.config\opencode\plugins\verified-hindsight-loop\` + entry trong `opencode.json` `plugins[]` | Đã đăng ký; effect từ lần khởi động OpenCode kế tiếp. Breaker = HARD (throw trong `tool.execute.before` — contract env-protection của docs) |
| Antigravity | lifecycle hooks — SessionStart/UserPromptSubmit/PostToolUse/PreInvocation | `E:\Workspace\Tools\Plugin\verified-hindsight-loop\` (cài vào IDE như `antigravity-dsh-harness`) | E2E verified với daemon thật: verify-fail → `injectSteps`; FAIL→PASS → retain HTTP 200. Breaker = ADVISORY (Antigravity không có PreToolUse) |

Adapter ngoài repo import core qua `VLOOP_CORE_PATH` (default `E:/Workspace/Projects/Axioren/extensions/verified-hindsight-loop/src`) — một nguồn lõi duy nhất, ba wiring.

**Wire contract (đo với daemon thật `:9077`, không suy đoán)**: retain = `POST /v1/default/banks/<encoded-bank>/memories` body `{items:[{content, metadata, tags}], async:true}` → `{success, operation_id}`; **mọi value trong `metadata` phải là STRING** (non-string → HTTP 422 `string_type`) — `HindsightClient.retain` coerce tại transport boundary; recall = `POST .../memories/recall` → `{results:[...]}`.

## Test

```sh
# từ extensions/verified-hindsight-loop (dùng vitest binary của repo root):
<repo-root>/node_modules/.bin/vitest run
```

28 test / 3 file, trong đó 2 kịch bản bắt buộc của nhiệm vụ: `scenario-1-circuit-breaker.spec.js` (3 fail cùng signature → lần 4 bị deny; **0 lần retain**) và `scenario-2-retain-promotion.spec.js` (FAIL chứa `sk-test-fake-1234567890` → PASS → đúng 1 retain `verified:true`, secret bị `[REDACTED:api-key]`, recall lại được; verify FAIL → block feedback đã prune, 0 retain).

## Known Limitations and Deferred Work

- Chưa có `/verify-loop` command (`ctx.commands`) — `controller.status()/reset()/snapshot()/restore()` đã có sẵn, wiring là việc nhỏ.
- Verify đồng bộ từng call ghi; chưa debounce nhiều edit trong cùng step.
- Reflector Skill (`.agents/skills/verified-reflector/`) đọc trace + Hindsight và xuất patch đề xuất — chưa có phần nào tự động hóa việc phân loại Rule/Skill vs Hook (có chủ đích: người duyệt tay theo nhiệm vụ).
- Plugin này là sandbox nghiên cứu (experimental): chưa pass REAL-composition test theo policy `packages/` — wiring test dùng fake ctx thu listener; boot thật đã verify cho profile headless (dump-config + boot chạm LLM-401).
- OpenCode adapter: feedback khi verification fail chỉ append best-effort nếu host expose output string mutable; bằng chứng durable luôn là trace + log.
- Antigravity adapter: không có hook compaction → recall re-arm chỉ theo SessionStart; PostToolUse không expose tool result → tín hiệu FAIL đến từ verification gate (verify-fail tự đăng ký signature/streak trong core).
- Mount hiện chỉ áp cho profile `headless`; profile khác (`web`/`desktop`/`acp`) cần junction + patch line tương tự (cùng 2 bước).
