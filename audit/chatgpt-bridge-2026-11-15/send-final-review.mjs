// FINAL HANDOFF (goal §8): the single AXIOREN-FINAL-INDEPENDENT-REVIEW message.
// Uses the existing bridge helpers only — sendReview guards duplicate request
// ids, tab identity and owner drafts; awaitResponse correlates the reply.
import { writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { sendReview, awaitResponse, loadState, nextRequestId } from './bridge.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const state = loadState()
const requestId = nextRequestId(state)

const body = `AXIOREN-FINAL-INDEPENDENT-REVIEW

Bạn đã chỉ thị dừng vòng 150 lượt và chỉ gửi một báo cáo khi goal hoàn tất. Báo cáo cuối đây. Bạn là independent final reviewer — đề nghị audit độc lập, KHÔNG chấm điểm hình thức trước.

1) HEAD/tree/baseline/commits
- Branch master, HEAD e883d608d54d81d63b56fb80d260fbaf4bdfa442, tree 6c9f40cbad97fc7979d1dea50f0c23698339a0aa.
- Baseline tham chiếu: G0 freeze 6d1b709a (audit/g0-source-freeze/MANIFEST.md) → REVIEW-35 ConPTY 4ffb8709 → 7 checkpoint của goal này: 2ace0b7e (component library 17 factories + drift guard + WCAG fail-loud, 20 tests), 54595b0f (ConPTY probes fail-fast), 83972e54 (FIX sản phẩm thật: pause bị khoá khi dispatchState UNKNOWN — pause là hướng an toàn/idempotent nên phải luôn khả dụng; e2e pause-across-reload xanh lại; landed Phase B client 936 dòng), b35ec0e4 + e883d608 (capture script), 9449bfe7 + 520a4660 (ConPTY/bridge work carried, hooks green).
- Working tree sạch trừ audit/chatgpt-bridge-2026-11-15/state/bridge-state.json (runtime state cục bộ, có giải trình).

2) Kiến trúc cuối
- Orchestrate workspace 7 view (Work/Board/Graph/Review/Agents/Replay/Apps) + Direct; design system tokens → CSS generator → component library có drift guard.
- Command plane: một writer trên canonical events.jsonl; requestId idempotent, lease fencing, admission gate, adapter registry — journalled, replay-safe.
- Native WorkerHost: creation-time Job, structured stdio + ConPTY, bounded I/O, lifecycle fold vào canonical journal (G1.4).
- Observability: derived-only consumer, secret không bao giờ vào span (negative-tested).
- 3 executor thật (dsh-agent-loop / hub-orchestrator / axio-dispatcher), routing theo availability + operator disable, không faux fallback.

3) Đã sửa (điểm nhấn) — toàn bộ ma trận P0/P1/P2 REVIEW-35..72 trong BACKLOG.md; nổi bật: fix pause-on-UNKNOWN tìm ra bằng e2e chính goal này; ConPTY flaky probes giờ fail-fast; Graph edges cùng hàng; Replay timeline; accessible names + hit targets; honest UNKNOWN (không bao giờ 0/healthy giả).

4) Acceptance matrix
- Extension suite 306/306 PASS (node --test, @ HEAD).
- Worker-host 77/77 PASS (registry, G1.2/G1.3/G1.4, stdio, ConPTY D2).
- Observability 9/9 PASS (composition + privacy negatives).
- Command-plane e2e trên app thật: 11 passed / 2 skipped (2 test live-model tự skip — không có credentials); native-worker + pwsh-approval + direct-mode files PASS.
- UI sweep: 16/16 view đạt (7 view + Direct × Light/Dark) với journal replay thật fold end-to-end (131 events → store 6 goals/6 tasks → UI Goals 6/Done 4/Blocked 1/Failed 1; Graph 29 node · 31 edge "built only from canonical events"); 0 console errors.
- BLOCKED trung thực: ARCH-07 live-model chain — không có credentials trong env (không tự cấp paid key). Còn PARTIAL có disposition: ARCH-01 unification (một loop owner/attempt ĐÃ enforce bằng cấu trúc + journal pair; việc route dispatcher qua DSH AgentLoop service là việc mở).
- Full 247-file Windows web lane: 123 failures pre-existing có control-run evidence, ngoài phạm vi goal.

5) Runtime evidence
- audit/chatgpt-bridge-2026-11-15/phase-d-evidence/: 20 screenshot thật (Light/Dark, có dữ liệu), results.json (reached flags, 0 console errors, 6 verdicts đọc lại từ journal), EVIDENCE.md (mapping acceptance), HANDOFF.md (bản đầy đủ).
- Lưu ý minh bạch: một nghi phạm "journal replay không fold" của tôi đã bị RETRACT — root cause là env var chưa set + sai tab id trong capture script; replay path fold đúng end-to-end (snapshot state.json: eventSeq 131, 6 goals).

6) Screenshot: e2e-work-goal-realdata-light/dark/narrow.png (goal VERIFIED thật), e2e-board-detail-realdata-light.png, axioren-{work-goal,board,graph,review,agents,replay,apps,direct}-{light,dark}.png.

7) Rủi ro tự đánh giá: UI sweep chứng minh trên 1 máy Windows (CI sở hữu matrix); torn/partial foreign journal chỉ pinned bằng unit (A01–A10) chứ chưa exercised trực quan; ARCH-01 unification là nợ kiến trúc có chủ đích.

8) Đề nghị: audit độc lập — đối chiếu claims với commits/journal/screenshots, re-run lane nào bạn thấy quyết định, rồi cho FINAL PASS / CONDITIONAL PASS / FAIL kèm lý do. Không dùng điểm số làm điều kiện; ưu tiên by evidence.`

console.log(`requestId: ${requestId}`)
await sendReview({ requestId, body })
console.log('sent; awaiting correlated response...')
const response = await awaitResponse({ requestId, timeoutMs: 420_000 })
const outFile = join(here, 'evidence', `response-${requestId}.txt`)
writeFileSync(outFile, typeof response === 'string' ? response : JSON.stringify(response, null, 2) + '\n')
console.log(`response saved: ${outFile}`)
console.log(typeof response === 'string' ? response.slice(0, 1500) : JSON.stringify(response).slice(0, 1500))
