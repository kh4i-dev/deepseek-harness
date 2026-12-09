# P1 — Side-effect hash contract + reviewer fail-closed — **ĐÃ VÁ trong phiên này (Neon gỡ quyền 10/12)**

## Trạng thái: ĐÃ VÁ + TEST PASS (3/3)

## Lỗ hổng (bằng chứng runtime T1/T2 + orch3 probe)

Journal: 4/4 task `axio.task.reconciled` với `state: "ambiguous"` (planned sha256 ≠ đĩa — `store.js:570` `inspectWrite`), nhưng `axio.task.review` vẫn `verdict: "approved"` → `axio.verdict.issued: "verified"`.

**Đường lỗ hổng chính xác:** `engine.js` `ackWritesFromDisk()` (dòng 1843-1860) — sau worker exit 0, nhánh `else` (đĩa ≠ planned) **chỉ emit `axio.task.reconciled`**, không đánh dấu gì lên `task.sideEffects` → reviewer (`reviewer.js` `reviewTaskBDiff`) không thấy → approved.

(Phân biệt: `#reconcileDiskEffects` (dòng 1499-1540, đường crash-recovery) ĐÃ fail-closed qua `anyAmbiguous` → blocked. Lỗ hổng chỉ ở đường `ackWritesFromDisk` bình thường.)

## Vá đã áp

1. **`src/engine.js` `ackWritesFromDisk`** — nhánh ambiguous thêm `w.reconcileState = 'ambiguous'` (đánh dấu lên side effect, kèm comment P1).
2. **`src/reviewer.js`** — `BLOCKERS.PLANNED_SHA_MISMATCH = 'planned-sha-mismatch'` + trong `reviewTaskBDiff`: bất kỳ `task.sideEffects[].reconcileState === 'ambiguous'` → blocker → `verdict: 'rejected'` (fail-closed, không chế độ warning).

## Test

`extensions/jev-hub-bridge/tests/reviewer-fail-closed.spec.js` — **3/3 PASS** (vitest config riêng `vitest.config.mts` vì repo root vitest không include extensions):
- ambiguous side effect + verify pass + diff in-scope → **rejected** với blocker `planned-sha-mismatch` (trước vá: approved — regression của finding T1/T2).
- side effect reconcile sạch (hash khớp, `reconciledFrom` recovery) → vẫn approved (không over-tighten).
- task không side effects → approved như cũ.

## Lưu ý hành vi

REJECT chặt hơn → task có planned-sha lệch sẽ blocked thay vì approved-sai. Nguyên nhân gốc planned sha lệch (CRLF/formatter trong planner ghi `expectedSha256`) là việc kế tiếp cho phiên thực thi — reviewer giờ là lớp chặn, không phải lớp hợp lý hóa.
