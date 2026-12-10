# RESEARCH — Gánh nặng agent trong Axioren (số liệu đo thật)

> Đo ngày 08/12/2026 bằng quét filesystem + `git ls-files` (không đoán). Token ước tính = bytes/4
> (docs tiếng Anh). File này là dữ liệu đầu vào cho `docs/PLAN-AGENT-MEMORY-AUTOMATION.md`.

---

## 1. Tóm tắt 5 con số

| Chỉ số | Giá trị | Ý nghĩa |
|---|---|---|
| Context boot tối thiểu | **~10–20k tokens/phiên** | AGENTS.md + vault (HANDOFF/todo) + PLAYBOOK, chưa kể rule máy |
| `package.json` | **217 scripts** (22.2 KB ≈ 5.5k tok) | discovery lệnh là chi phí lặp lại lớn nhất |
| `.agents/notes/` | **4,334 file / 21.5 MB** | khối tri thức agent lớn nhất repo, chưa có index |
| Rác root (untracked) | **~2.4 MB / 12+ file** | main.js 1,170 KB, vendor.js 724 KB… → noise cho mọi glob/ls |
| Vault `projects/axioren` | **241 KB** (MEMORY 105 + HANDOFF 91 + todo 41 + GOAL 4) | chỉ prepend, chưa có compaction |

---

## 2. Số liệu chi tiết (đã đo)

### 2a. Context load mỗi phiên agent mới

| File | KB | ~Tokens | Ghi chú |
|---|---|---|---|
| `AGENTS.md` | 19.2 | 4,925 | 11 sections: Commands, Review rules, Conventions… — always-loaded với Claude/Codex |
| `PLAYBOOK.md` | 0.8 | 200 | gọn, đúng chất |
| Vault `HANDOFF.md` | 91.5 | ~5–10k (top sections) | format "Cập nhật: <ngày>", prepend; mốc DAY 6 vẫn ở top |
| Vault `todo.md` | 41.7 | ~10k (scan full) | format `- [x] <việc> — Observed: <evidence>` |
| Vault `MEMORY.md` | 105.6 | grep-on-demand | |
| Vault `GOAL.md` | 4.0 | ~1k | |
| Root docs còn lại (ROADMAP 22.3KB, CAPABILITY_CONTRACTS 18.2KB, ARCHITECTURE 17.8KB, ADAPTIVE_ROUTING 9.5KB…) | 140+ | ~35k | chỉ load khi cần — nhưng 2 file MIGRATION_* (30.7KB) là docs "một lần đã xong" |

### 2b. Khối artifact do agent tạo

| Vùng | File | Size | Ghi chú |
|---|---|---|---|
| `.agents/notes/archived/` | 2,870 | — | architecture 558, bug-fix 546, feature 921, process 366, simplification 279, testing 120 |
| `.agents/notes/implemented/` | 1,356 | — | architecture 816, feature 234, process 123… |
| `.agents/notes/proposed/` | 156 | — | đang chờ quyết |
| `.agents/notes/rejected/` | 24 | — | |
| `.agents/skills/` | **23 skills** | — | dsh-* (code-review, pr-description, ci-test-reliability, doc-writing…) |
| `.github/` | 75 file | 666 KB | workflows 36 (CI), review-ownership 16, issue-management 11, stale-pr 2 — đã tự động hoá phần PR/issue |
| `.playwright-mcp/` | 13 | 545 KB | artifact session browser — nên gitignore/dọn định kỳ |
| `.claude/` + `.superpowers/` + `.dsh-build/` + `.playwright-cli/` | 19 | 34 KB | nhỏ |

### 2c. Rác root — untracked, git KHÔNG track (verify bằng `git ls-files`)

| File | KB | Bản chất |
|---|---|---|
| `main.js` | 1,170 | build artifact — nguy cơ agent đọc nhầm với bundle thật |
| `vendor.js` | 724 | build artifact |
| `original-client.js` | 179 | snapshot cũ |
| `web_ui.html`, `main.css`, `vendor.css` | ~46 | build output |
| `ui_screenshot*.png` ×4 | ~280 | ảnh probe |
| `test-output.txt`, `cookies.txt`, `CONOUT$` | ~21 | rác probe/redirect |

→ Tổng ~2.4 MB junk ngoài git, làm nhiễu `ls`/`glob`/`rg` của agent và rủi ro nhầm artifact cũ là source thật.

---

## 3. Gánh nặng nằm ở đâu (xếp theo mức độ)

1. **Discovery lệnh (mỗi lần, mỗi agent):** 217 scripts → đọc 5.5k tok `package.json` chỉ để nhớ cú pháp.
   *Giải pháp:* mục 2 của PLAN — `/test`, `/dev-web`, `/dev-desktop`, `/lint` → 0 token tra cứu.
2. **Boot mỗi phiên:** 3–4 tool calls + 10–20k tok (resolve → HANDOFF → todo → PLAYBOOK), hay bị bỏ qua khi vội.
   *Giải pháp:* mục 1 — plugin hook `session.created` (OpenCode) / skill `project-memory` (Antigravity, đã cài 08/12) → 1 call + ~2k tok summary.
3. **Ghi vault sau mốc:** rule có nhưng dễ quên; HANDOFF chỉ prepend (91KB, chưa compaction) → agent mới đọc top được, agent cũ grep chậm dần.
   *Giải pháp:* mục 4 — hook `session.idle` nhắc; + policy compaction: HANDOFF section >30 ngày → chuyển `notes/archived/process/` hoặc `docs/history/`.
4. **Search artifact:** 4,334 notes (21.5MB) + vault 241KB — tri thức trùng lặp với `docs/`, không có index tổng.
   *Giải pháp:* manifest index cho notes (name, category, status, date, summary 1 dòng) → rg trong 1 file thay vì quét 4,334 file; định kỳ gộp notes "implemented" đã ≥N ngày mà nội dung đã nằm trong docs.
5. **Hygiene root:** 2.4MB junk untracked + 545KB playwright artifacts → nhiễu tìm kiếm + rủi ro nhầm file.
   *Giải pháp:* mục 3 mở rộng — `stale-path-lint` + hygiene check (root chỉ cho phép danh sách file trắng); xoá junk sau khi user duyệt (không mất gì vì untracked).

---

## 4. Đã tự động hoá sẵn (không làm lại)

- `.github/workflows` ×36: CI gates toàn bộ matrix
- `.github/review-ownership` + `issue-management` + `stale-pull-requests`: script hoá review/issue/stale-PR (có test riêng)
- `lefthook.yml` pre-commit: translation pairing, archived-notes verify, lint staged
- `.agents/notes` lifecycle: proposed → implemented/rejected → archived (có verify script)

→ Khoảng trống thật sự là **vòng lặp agent cục bộ** (boot, lệnh, memory, dọn rác) — đúng 6 mục PLAN.

---

## 5. Khuyến nghị tóm tắt

| # | Hành động | Mục PLAN | Effort | Giảm được |
|---|---|---|---|---|
| 1 | `/test` `/dev-web` `/dev-desktop` `/lint` commands | 2 | 30' | ~5.5k tok/lần tra lệnh |
| 2 | Bootstrap: plugin hook (OpenCode) + skill `project-memory` (Antigravity — ĐÃ CÀI 08/12) | 1 | 2–4h | 3–4 calls + ~8–18k tok/phiên |
| 3 | Hook idle nhắc HANDOFF + compaction policy 30 ngày | 4 | 1–2h | mất context khi đổi agent |
| 4 | Manifest index cho 4,334 notes | mới | 1–2h | search từ giây → mili-giây |
| 5 | stale-path + hygiene lint (cần ALLOWLIST từ user) | 3 | 1–2h | bắt sớm path chết |
| 6 | Xoá root junk (untracked — an toàn git, cần user gật) | mới | 10' | noise glob/rg |

## 6. Kết quả chốt (08/12 — user đã duyệt)

1. ✅ **Root junk ĐÃ XOÁ**: 13 file + 2 thư mục rác (`%TEMP%`, `~` — literal) = 15 mục, **2,424.3 KB**
   giải phóng; từng mục verify untracked trước khi xoá; git tree không đổi.
2. ✅ **Policy archive: 30 ngày** — notes `implemented/` >30 ngày mà nội dung đã có trong `docs/` →
   chuyển `archived/<cat>/`; HANDOFF section >30 ngày → `projects\<slug>\archive\`. Đã ghi vào
   block memory (rule mọi CLI) + PLAN mục 4.
3. ❌ **`uvicorn 8520` KHÔNG tồn tại trong repo** (grep toàn `python/` — 0 hit; `python/` là SDK
   `deepseek_harness` thuần). Bảng automation gốc đã stale → bỏ mục `serve.md`.
4. ✅ **Protocol CLAIM/LOCK ĐÃ CÀI cho 6 CLI**: block `library-skill\rules\blocks\memory.md` +
   `sync-skills.ps1 -Rules` → OpenCode AGENTS.md, `.agents`, `.claude/CLAUDE.md`, `.codex`,
   `.dsh`, `.gemini/GEMINI.md` đều có protocol (verify 08/12).
