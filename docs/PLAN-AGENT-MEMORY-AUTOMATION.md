# PLAN — Shared memory đa-CLI + tự động hoá vận hành (Axioren + Antigravity)

> Trạng thái: PROPOSAL để user nghiên cứu — chưa thực thi gì ngoài file này.
> Nguồn bằng chứng: khảo sát trực tiếp 08/12/2026 (mọi path/số liệu dưới đây đều đã `read`/verify).

---

## 0. Kết luận nhanh

1. **Đem về được không? — CÓ, hạ tầng đã sẵn 80%.** Vault `agents-shared` đã resolve được Axioren
   (`slug=axioren, known=true` → `C:\Users\My PC\agents-shared\projects\axioren`), và vault đó
   **đã được dùng nhiều** (MEMORY.md 105 KB, HANDOFF.md 91 KB, todo.md 41 KB).
2. **Vì sao Gemini/Antigravity "chưa ghi"?** Rule KHÔNG thiếu — `~/.gemini/GEMINI.md` đã chứa block
   `library-skill:block:memory` (resolve-project → đọc vault → update HANDOFF). Vấn đề: rule đó là
   **"lời dặn" mềm** (khác OpenCode, nơi agent thấy skill list + rule mỗi lượt và có tool cứng).
   Thiếu: (a) điểm vào 1-lệnh (bootstrap), (b) giao thức chống ghi đè lẫn nhau.
3. **"Share nhưng không cướp việc"** → cần PROTOCOL 3 lớp: CLAIM trước khi làm, LOCK khi ghi file
   chung, WRITE theo format chuẩn (§2). Không cần đổi hạ tầng, chỉ cần quy ước + 1 script lock.
4. 6 mục automation đều khả thi; hiệu chỉnh thực tế của bảng user xem §3 (có 2 lệnh trong bảng
   đã **stale** — không có `pnpm --dir studio dev` trong package.json thật).

---

## 1. Hiện trạng (bằng chứng)

| Thành phần | Trạng thái | Evidence |
|---|---|---|
| Vault Axioren | Active, nặng | `projects/axioren/`: MEMORY 105 KB, HANDOFF 91 KB (format "Cập nhật: <ngày> — <tóm tắt> + evidence", prepend), todo 41 KB, GOAL 4 KB |
| `PLAYBOOK.md` (repo) | Có, gọn (4 bullets) | 798 bytes — content đúng chất playbook (TDZ trap, canvas E2E, snapshot replay) |
| `AGENTS.md` (repo, 19.7 KB) | **KHÔNG trỏ tới vault/PLAYBOOK** | grep: không có `agents-shared`/`PLAYBOOK`/`HANDOFF` → agent chỉ đọc repo AGENTS.md sẽ không biết vault |
| `.opencode/` (repo) | Chưa tồn tại | → mục 2 (custom commands) là trắng |
| `.agents/notes/` (repo) | Có hệ thống notes: proposed/implemented/rejected/archived | tái sử dụng convention này, đừng chế mới |
| `lefthook.yml` | pre-commit jobs có sẵn (translation pairing, lint...) | điểm gắn stale-path lint (mục 3) |
| Antigravity | GEMINI.md 267 dòng có block memory + agents-shared + HANDOFF; 77 skill synced | rule có, nhưng mềm; chưa có bootstrap 1-lệnh |
| OpenCode plugins mẫu | `opencode-retry-window` (dùng `ctx.session.hook`), `opencode-todo` | ví dụ thật cho hook máy (mục 1, 4) |

---

## 2. Giao thức "viết chung không cướp việc" (đề xuất chốt)

Áp cho mọi CLI viết vào vault: OpenCode, Antigravity (Gemini), Codex/DSH, Claude.

### Lớp 1 — CLAIM việc (trước khi làm)
- Trong `projects/<slug>/tasks/todo.md`, khi nhận việc: gắn tag vào dòng việc —
  `[CLAIMED <tool>-<4ký tự session> <dd/MM HH:mm>]`.
- Việc đã CLAIM chưa RELEASE (<30') = của người khác, **không làm trùng**.

### Lớp 2 — LOCK file chung (trước khi ghi)
- Trước khi rewrite `HANDOFF.md` / sửa `MEMORY.md`: tạo `projects/<slug>/.locks/<file>.lock`
  chứa JSON `{"tool":"opencode","session":"ses_xxxx","pid":123,"time":"..."}`.
- Lock sống tối đa 30 phút; quá 30' = stale, ai cũng được phá và claim lại.
- Ghi xong xoá lock. Ghi bằng pattern **read → modify → atomic replace**, không ghi đè nguyên file
  mà không đọc.

### Lớp 3 — FORMAT ghi chuẩn
- `HANDOFF.md`: giữ đúng format hiện hành của vault — section mới prepend đầu file:
  `Cập nhật: <ngày> — <kết quả 1 dòng>` + bullets evidence (`— Observed: ...`).
- `MEMORY.md`: append fact mới có tag owner `[<tool>]`, định kỳ gộp dọn (ai dọn phải giữ tag gốc).
- `todo.md`: tick việc kèm `— Observed: <evidence 1 dòng>` (đang là quy ước sẵn của máy).

### Không dùng git cho vault (v1)
- Git sẽ cho audit trail + phát hiện conflict sớm, nhưng thêm 1 bước commit mỗi lần ghi → friction
  cao hơn lợi ích ở v1. Để v2 (optional) nếu thấy xung đột thật xảy ra ≥2 lần.

---

## 3. Plan 6 mục — theo thứ tự ưu tiên đã chốt (2 → 1 → 4 → 3 → 5 → 6)

### Mục 2 — Lệnh chuẩn project (rẻ nhất, làm ngay) — P1, ~30 phút
- Tạo `.opencode/command/` trong Axioren: `test.md`, `dev-web.md`, `dev-desktop.md`, `website.md`,
  `lint.md` — nội dung nhúng LỆNH THẬT từ `package.json` (đã verify tồn tại):
  `pnpm run test` / `dev:web` (tsx scripts/dev-web.ts --poll) / `dev:desktop` / `website:dev` / `lint`.
- **Hiệu chỉnh so với bảng gốc (đã chốt 08/12):** KHÔNG có `pnpm --dir studio dev`; **KHÔNG có
  `uvicorn 8520`** (grep toàn `python/` = 0 hit — `python/` là SDK thuần) → bỏ `serve.md`.
- Antigravity: ghi 1 mục "Lệnh chuẩn" vào cuối `PLAYBOOK.md` (repo) + 1 workflow/skill bootstrap nếu
  Antigravity hỗ trợ custom command (verify khi làm; nếu không → dùng PLAYBOOK là SSOT).
- **Verify:** mở OpenCode tại Axioren, gọi `/test` → chạy đúng lệnh mà không cần đọc PLAYBOOK.

### Mục 1 — Bootstrap mỗi phiên (hook session.start) — P2, 2–4 giờ (có verify API)
- OpenCode: plugin `opencode-project-boot` — nghe event `session.created`, chạy
  `resolve-project.ps1 -Cwd <worktree>`, inject ~10 dòng: slug + HANDOFF (top 3 section, cắt 60 dòng
  mỗi section) + todo (claimed/pending) + PLAYBOOK head. Dùng pattern `ctx.session.hook`/event bus
  như 2 plugin mẫu; **bắt buộc verify hook name trên docs V2 trước khi code** (bẫy đã gặp: API
  plugin thay đổi theo version — xem PLAYBOOK máy).
- Phương án rẻ thay thế (không plugin): command `/boot` + 1 dòng rule trong AGENTS.md máy
  "mở phiên tại project → chạy /boot trước khi làm". Chi phí 1 call/phiên, không bao giờ quên.
- Antigravity: hiện **không có hook tương đương** → làm skill `project-memory` (đặt
  `~/.gemini/config/skills/project-memory/`): SKILL.md chỉ ~15 dòng = chạy resolve-project + in
  summary 10 dòng + nhắc protocol §2. GEMINI.md thêm **1 dòng** trỏ skill (save token).

### Mục 4 — Memory write-back sau mốc (không mất context khi đổi agent) — P2, 1–2 giờ
- OpenCode: plugin lắng nghe `session.idle` → so mtime `todo.md`/tick mới nhất vs `HANDOFF.md`;
  nếu HANDOFF cũ hơn → log nhắc "chưa cập nhật HANDOFF" (hoặc auto-draft section từ todo đã tick,
  ghi vào `.locks/draft-HANDOFF.md` chờ agent duyệt rồi mới ghi chính).
- Antigravity/Codex: phụ thuộc rule mềm + skill bootstrap (mục 1) nhắc ở đầu phiên: "HANDOFF cũ hơn
  X giờ — version này bạn có cập nhật chưa?"
- Đều đi qua protocol §2 (lock + format).

### Mục 3 — Stale-path lint sau khi move repo — P3, 1–2 giờ + CẦN INPUT
- Script `scripts/stale-path-lint.mjs` (Node, không dependency mới): quét file
  `*.{json,yaml,yml,md,ts,js,mjs}` trong repo, tách absolute path `E:\...` / `C:\...`, so với
  **ALLOWLIST path hợp lệ** → ngoài danh sách = báo lỗi.
- Gắn `lefthook.yml` pre-commit job (mẫu đã có sẵn trong repo) + chạy tay theo đợt.
- **BLOCKED — cần user cung cấp danh sách path hợp lệ hiện tại** (vd: `E:\Workspace\Projects\*`,
  `E:\Workspace\Skills`, `E:\Tools\ToolOrbit`, `E:\Tools\reference\limit-break`, ...) để tránh báo giả.

### Mục 5 — /skill-sync (gộp 3 bước sync) — P3, ~30 phút
- Command `.opencode/command/skill-sync.md` (máy, không phải trong Axioren): chạy
  `sync-skills.ps1 -Push` (và `-Rules` khi có sửa rule) → verify `mismatch=0 missing=0` → nhắc
  cập nhật `SKILL-MAP.md` + `E:\Workspace\PLAYBOOK.md`.

### Mục 6 — Cron dọn định kỳ — P3, ~1 giờ
- MCP `automation`: job 22h hằng ngày — `sweep-orphans.ps1` dry-run → báo 1 dòng kết quả (chỉ kill
  khi >100MB mồ côi, có xác nhận); job Chủ nhật — `session-cleanup` + worktree prune.
- Tuân thủ giới hạn skill `mcp-ram-guard` (trần kill, dry-run trước, cấm process hệ thống).

---

## 4. Thứ tự thực hiện đề xuất

| # | Việc | File đích | Effort | Phụ thuộc |
|---|---|---|---|---|
| 1 | Mục 2 — commands Axioren | `.opencode/command/*.md` + PLAYBOOK "Lệnh chuẩn" | 30' | không |
| 2 | §2 Protocol — viết rule 6 dòng vào AGENTS.md máy + GEMINI.md | `~/.config/opencode/AGENTS.md`, `~/.gemini/GEMINI.md` | 20' | user duyệt §2 |
| 3 | Mục 1 — `/boot` (rẻ) rồi plugin hook (nếu verify API xong) | `~/.config/opencode/plugins/opencode-project-boot/` | 2–4h | #2 |
| 4 | Mục 1-Antigravity — skill `project-memory` | `~/.gemini/config/skills/project-memory/` | 30' | #2 |
| 5 | Mục 4 — hook idle nhắc HANDOFF | plugin (như #3) | 1–2h | #2, #3 |
| 6 | Mục 3 — stale-path lint | `scripts/stale-path-lint.mjs` + `lefthook.yml` | 1–2h | user đưa allowlist |
| 7 | Mục 5 + 6 — /skill-sync + cron | command + automation job | 1.5h | không |

---

## 5. Câu hỏi cần user chốt trước khi triển khai

1. **Duyệt protocol §2** (CLAIM/LOCK/FORMAT) — đồng ý thì tôi ghi 6 dòng rule vào AGENTS.md máy
   (OpenCode) + GEMINI.md (Antigravity) theo đúng format save-token.
2. **Allowlist path hợp lệ** cho mục 3 (danh sách gốc tuyệt đối đang dùng thật trên máy).
3. Lệnh serve thật của phần python (`uvicorn 8520`?) — không thấy trong package.json.
4. Có muốn `/boot` plugin-hook (tự động) hay chỉ command rẻ trước, quan sát 1 tuần rồi mới plugin?

## 6. Phạm vi KHÔNG làm
- Không sửa code Axioren (plan thuần để nghiên cứu).
- Không cài dependency mới; script viết bằng Node/PowerShell có sẵn.
- Không đụng vault của project khác; chỉ tạo `.locks/` + rule cho slug `axioren` khi được duyệt.
