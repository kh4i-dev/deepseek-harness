/**
 * jev-hub-bridge client bundle — UI slot `sidebar.footer.action` (DSH web).
 *
 * GATE 3 (JEV-R-006) — AXIOREN Orchestration Workspace: tabs
 * Board · Members · Graph · Replay · Agents.
 *
 * MỘT NGUỐN (AGENTS §5.1): panel poll MỘT endpoint `/orchestration` của bridge;
 * toàn bộ view (board/members/graph/agents) dựng sẵn server-side trong
 * src/orchestration-views.js — UI CHỈ hiển thị, KHÔNG tự đếm/tự suy lại.
 * Graph Replay = `/orchestration?seq=N` — dựng lại trạng thái TẠI seq bằng
 * foldEvents (đọc-thuần), KHÔNG thực thi lại side effect.
 * Dữ liệu thiếu ⇒ hiển thị UNKNOWN (luật §2) — không suy diễn, không rỗng im lặng.
 *
 * Viết tay ở lazy-CJS factory format (window.__ModuleLoader__.load) theo hợp
 * đồng packages/client/modules — React 18 qua require, KHÔNG dependency mới,
 * KHÔNG framework thứ hai. Styling qua token --dsh-* có fallback (light/dark).
 */
;(function (global) {
  'use strict'
  const target = global.__ModuleLoader__
  if (!target || typeof target.load !== 'function') {
    throw new Error('jev-hub-bridge client: window.__ModuleLoader__.load unavailable')
  }
  target.load({
    id: 'jev-hub-bridge',
    factory: function (require) {
      const React = require('react')
      const { createElement: h, useCallback, useEffect, useMemo, useState } = React
      const { createSnapshotStore } = require('@deepseek-ai/dsh-client-store')

      const UNKNOWN = 'UNKNOWN'
      // Theme-aware roles, declared before every table that reads them: these
      // are consts, so a reference above this point is a temporal-dead-zone
      // ReferenceError that takes the whole plugin half down. The host publishes
      // the tokens for both schemes, which is what keeps dark mode readable
      // (pinned light-theme literals measured 2.85:1 on dark). The fallbacks are
      // light-scheme values and only apply outside a themed host.
      const MUTED = 'var(--dsw-alias-label-secondary, var(--dsh-text-muted, #57606a))'
      const BORDER = 'var(--dsw-alias-border-l4, var(--dsh-border, #d0d7de))'
      const ACCENT = 'var(--dsw-alias-brand-text, var(--dsw-alias-link, #0969da))'
      const OK = 'var(--dsw-alias-state-success-primary, #1a7f37)'
      const BAD = 'var(--dsw-alias-state-error-primary, #cf222e)'
      const WARN = 'var(--dsw-alias-state-warn-label, #9a6700)'
      // One type scale for every AXIOREN surface. The workspace is the primary
      // reading surface, so its smallest step is 12px: 10px body text was the
      // clearest complaint about the first render.
      const TYPE = { title: 20, heading: 16, body: 13, meta: 12, micro: 11 }
      const STATUS_ORDER = ['accepted', 'running', 'interrupted', 'recovering', 'verifying', 'done', 'blocked', 'failed', 'cancelled']
      const STATUS_LABEL = {
        accepted: 'Accepted', running: 'Đang chạy', interrupted: 'Interrupted', recovering: 'Recovering',
        verifying: 'Verifying', done: 'Done', blocked: 'Blocked', failed: 'Rejected', cancelled: 'Cancelled',
      }
      const DOT = {
        accepted: 'idle', running: 'ongoing', interrupted: 'error', recovering: 'warning',
        verifying: 'ongoing', done: 'done', blocked: 'error', failed: 'error', cancelled: 'idle',
      }
      const STATUS_COLOR = {
        done: OK, running: ACCENT, verifying: ACCENT, interrupted: WARN,
        recovering: WARN, blocked: BAD, failed: BAD, accepted: MUTED, cancelled: MUTED,
      }
      const VERDICT_LABEL = { verified: 'VERIFIED', rejected: 'REJECTED', blocked: 'BLOCKED' }
      const EDGE_STYLE = {
        delegation: { stroke: ACCENT, dash: null },
        dependency: { stroke: WARN, dash: '5,4' },
        review: { stroke: WARN, dash: '2,3' },
        recovery: { stroke: BAD, dash: null },
        artifact: { stroke: MUTED, dash: '1,3' },
      }


      function statusRank(status) {
        const i = STATUS_ORDER.indexOf(status)
        return i < 0 ? 99 : i
      }

      /* ---------------- store + polling (MỘT endpoint — SAME-ORIGIN) ---------------- */

      // GATE 3.5 (JEV-R-007): HẾT port discovery. Cũ: query ?axio-bridge →
      // window.__AXIO_BRIDGE_PORT__ → localStorage 'axio-bridge-port' → mặc định
      // 19614, fetch tuyệt đối http://127.0.0.1:<port> (trap 20 — app strip query
      // sau boot, localStorage là "kênh bền" tự chế). Mới: fetch TƯƠNG ĐỐI
      // `/axio-bridge/orchestration` — route do plugin đăng ký trên webServer của
      // host (auth: 'required' — Peer cookie phiên DSH do host quản). Endpoint
      // xác định theo profile/session (route sống trong process profile đó);
      // KHÔNG đọc port từ giá trị trang web nào, KHÔNG port-scanning, KHÔNG
      // localStorage. 401 = phiên DSH chưa xác thực — hiển thị trạng thái, không đoán.
      function createOrchestrationStore() {
        const store = createSnapshotStore({ ok: false, data: null, error: null, peerAuthRequired: false })
        let timer = null
        const poll = async () => {
          try {
            const res = await fetch('/axio-bridge/orchestration', { cache: 'no-store', credentials: 'same-origin' })
            if (res.status === 401 || res.status === 403) {
              store.update((draft) => {
                draft.ok = false
                draft.data = null
                draft.error = `same-origin bridge ${res.status} — cần phiên DSH đã xác thực (Peer)`
                draft.peerAuthRequired = true
              })
              return
            }
            const body = await res.json()
            store.update((draft) => { draft.ok = body.ok === true; draft.data = body; draft.error = null; draft.peerAuthRequired = false })
          } catch (error) {
            store.update((draft) => { draft.error = String(error); draft.peerAuthRequired = false })
          }
        }
        return {
          getSnapshot: store.getSnapshot,
          subscribe: store.subscribe,
          refresh() { return poll() },
          start() { if (timer === null) { void poll(); timer = setInterval(() => { void poll() }, 2000) } },
          stop() { if (timer !== null) { clearInterval(timer); timer = null } },
        }
      }

      const orchestration = createOrchestrationStore()

      /* ---------------- command API (narrow command path — SAME-ORIGIN POST) ---------------- */

      // ChatGPT REVIEW-3 Q3: UI KHÔNG BAO GIỜ append events.jsonl. Mọi mutation
      // đi qua POST /axio-bridge/command (Peer cookie + fences của host) —
      // requestId sinh phía UI, plane ghi receipt durable ⇒ replay sau disconnect
      // trả lại kết quả cũ, không side-effect trùng. Surface gọi trước để enable
      // nút theo đúng những gì backend thực sự hỗ trợ — không fake button.
      function createCommandApi() {
        const newRequestId = () => `ui-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
        async function surface() {
          try {
            const res = await fetch('/axio-bridge/command/surface', { cache: 'no-store', credentials: 'same-origin' })
            if (res.status === 401 || res.status === 403) return { available: false, reason: `peer auth ${res.status} — cần phiên DSH đã xác thực`, commands: [] }
            if (!res.ok) return { available: false, reason: `surface HTTP ${res.status}`, commands: [] }
            const body = await res.json()
            if (body.ok !== true) return { available: false, reason: body.reason ?? 'surface unavailable', commands: [] }
            return { available: true, commands: body.surface?.commands ?? [], writer: body.writer ?? null, eventSeq: body.eventSeq ?? null, stoppable: body.stoppable ?? [] }
          } catch (error) {
            return { available: false, reason: String(error), commands: [] }
          }
        }
        async function send(command, payload = {}) {
          const requestId = newRequestId()
          try {
            const res = await fetch('/axio-bridge/command', {
              method: 'POST',
              cache: 'no-store',
              credentials: 'same-origin',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ command, payload: { requestId, ...payload } }),
            })
            const body = await res.json().catch(() => null)
            return { status: res.status, requestId, body }
          } catch (error) {
            return { status: 0, requestId, body: { ok: false, code: 'NETWORK', reason: String(error) } }
          }
        }
        return { surface, send }
      }

      const commandApi = createCommandApi()

      /* ---------------- primitives ---------------- */

      function Unknown({ what }) {
        return h('span', {
          'data-axio-unknown': 'true',
          title: what ? `thiếu dữ liệu: ${what} — không suy diễn (luật §2)` : 'thiếu dữ liệu — không suy diễn',
          style: {
            display: 'inline-block', fontSize: 9, fontWeight: 700, letterSpacing: 0.4,
            padding: '0 5px', borderRadius: 4, color: WARN,
            border: '1px dashed #9a6700', verticalAlign: 'middle',
          },
        }, UNKNOWN)
      }

      function Field({ label, value, what }) {
        return h('div', { style: { fontSize: TYPE.meta, marginTop: 2, color: MUTED } },
          `${label}: `,
          value == null || value === '' ? h(Unknown, { what: what ?? label }) : String(value))
      }

      function StatusChip({ status }) {
        const p = require('@deepseek-ai/dsh-client-ui-primitives')
        const color = STATUS_COLOR[status] ?? MUTED
        return h('span', {
          'data-axio-status-chip': status ?? UNKNOWN,
          style: {
            display: 'inline-flex', alignItems: 'center', padding: '1px 8px', borderRadius: 10,
            fontSize: TYPE.meta, color, background: `color-mix(in srgb, ${color} 12%, transparent)`,
          },
        },
          h(p.StateDot, { state: DOT[status] ?? 'idle', size: 8 }),
          h('span', { style: { marginLeft: 5 } }, status == null ? h(Unknown, { what: 'status' }) : (STATUS_LABEL[status] ?? status)))
      }

      /* ---------------- BOARD ---------------- */

      // Nút command của task: chỉ hiện khi backend surface xác nhận command tồn tại,
      // và chỉ enable cho trạng thái plane thật sự nhận (accepted → assign/cancel;
      // running + có fence trong stoppable → stop worker). Q2 REVIEW-7: UI KHÔNG
      // bao giờ thấy PID/handle — chỉ gửi taskId + fence + state version.
      function TaskCommandRow({ task, commands, stoppable, onCommand, busy }) {
        if (!commands || commands.size === 0) return null
        const canAssign = commands.has('task.assign') && task.status === 'accepted'
        const canCancel = commands.has('task.cancel') && task.status === 'accepted'
        const stopInfo = (stoppable ?? []).find((s) => s.taskId === task.taskId) ?? null
        const canStop = commands.has('worker.stop') && task.status === 'running' && stopInfo != null
        if (!canAssign && !canCancel && !canStop) return null
        const btn = (label, command, enabled, title, extraPayload) => h('button', {
          type: 'button',
          'data-axio-task-cmd': `${task.taskId}:${command}`,
          disabled: !enabled || busy,
          title,
          onClick: (e) => { e.stopPropagation(); onCommand(command, { taskId: task.taskId, ...(extraPayload ?? {}) }) },
          style: {
            fontSize: TYPE.meta, padding: '1px 7px', borderRadius: 5, cursor: enabled && !busy ? 'pointer' : 'not-allowed',
            border: `1px solid ${BORDER}`, background: 'transparent', color: MUTED, opacity: enabled && !busy ? 1 : 0.45,
          },
        }, label)
        return h('div', { style: { display: 'flex', gap: 4, marginTop: 4 } },
          canAssign ? btn('Assign', 'task.assign', true, 'Giao task này cho executor qua command plane (lease + fence)') : null,
          canCancel ? btn('Cancel', 'task.cancel', true, 'Huỷ task chưa chạy (accepted) qua command plane') : null,
          canStop ? btn('Stop worker', 'worker.stop', true, 'Dừng worker thật của task này — backend tự resolve process, chỉ báo hoàn tất khi exit được quan sát', { expectedFence: stopInfo.expectedFence, expectedStateVersion: stopInfo.expectedStateVersion }) : null)
      }

      function TaskCard({ task, onOpen, selected, commands, stoppable, onCommand, busy }) {
        const deps = task.dependencies ?? []
        const identity = task.executor?.identity
        const identityText = !identity
          ? null
          : identity.kind === 'hub'
            ? `hub ${identity.hubTaskId ?? UNKNOWN}${identity.runId ? ` · run ${identity.runId}` : ''}`
            : identity.kind === 'dsh'
              ? `pid ${identity.pid ?? UNKNOWN} · spawn ×${identity.spawnCount ?? 0}`
              : null
        const usage = task.usage
        return h('div', {
          'data-axio-task': task.taskId,
          'data-axio-status': task.status,
          'data-axio-executor': task.executor?.id ?? 'none',
          onClick: () => onOpen(task.taskId),
          style: {
            border: `1px solid ${selected ? ACCENT : BORDER}`, borderRadius: 8, padding: '6px 8px',
            marginBottom: 6, cursor: 'pointer', background: selected ? 'color-mix(in srgb, #0969da 6%, transparent)' : 'transparent',
          },
        },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline' } },
            h('span', { style: { fontWeight: 600, fontSize: 12 } }, task.name ?? task.taskId),
            h(StatusChip, { status: task.status })),
          h('div', { style: { fontSize: TYPE.meta, color: MUTED, marginTop: 2 } },
            (task.executor?.id == null ? h('span', null, 'executor: ', h(Unknown, { what: 'executor' })) : (task.executor.id === 'hub-orchestrator' ? 'Hub orchestrator' : task.executor.id === 'dsh-agent-loop' ? 'DSH agent-loop' : task.executor.id)),
            identityText ? ` · ${identityText}` : '',
            ` · attempt ${task.attempts?.count ?? 0}/${task.attempts?.max ?? '?'} · dispatch ×${task.attempts?.dispatchCount ?? 0} · spawn ×${task.attempts?.spawnCount ?? 0}`),
          deps.length > 0
            ? h('div', { style: { fontSize: TYPE.meta, marginTop: 2, color: WARN } }, `phụ thuộc: ${deps.join(', ')}`)
            : null,
          task.statusReason
            ? h('div', { style: { fontSize: TYPE.meta, marginTop: 2, color: MUTED } }, String(task.statusReason).slice(0, 150))
            : null,
          h('div', { style: { fontSize: TYPE.meta, marginTop: 2 } },
            'verify: ',
            task.verify?.source == null
              ? h(Unknown, { what: 'verify source' })
              : h('span', { 'data-axio-verify': String(task.verify.passed) }, `${task.verify.source} → ${task.verify.passed === true ? 'PASS' : task.verify.passed === false ? 'FAIL' : h(Unknown, { what: 'verify passed' })}`)),
          task.review?.verdict
            ? h('div', {
                'data-axio-review': task.review.verdict,
                style: { fontSize: TYPE.meta, marginTop: 2, color: task.review.verdict === 'approved' ? MUTED : BAD },
              },
              `review: ${task.review.verdict} · repair ${task.review.repairsUsed ?? 0}/${task.review.maxRepairs ?? '?'}`
              + ((task.review.blockers ?? []).length ? ` · blockers: ${task.review.blockers.map((b) => b.code ?? b).join(', ')}` : ''))
            : null,
          task.recovery?.recovered
            ? h('div', { style: { fontSize: TYPE.meta, marginTop: 2, color: WARN } },
                `recovery: interrupted ×${task.recovery.interruptedCount ?? 0} · reconcile ×${task.recovery.reconcileCount ?? 0}`)
            : null,
          // GATE 3.5 mục 9 (census): task Hub hiển thị quan hệ với run Hub —
          // subtask nội bộ của Hub (chủ sở hữu: Hub daemon), không phải bridge task.
          task.hubSubtasks
            ? h('div', { 'data-axio-hub-subtasks': typeof task.hubSubtasks.count === 'number' ? String(task.hubSubtasks.count) : UNKNOWN, style: { fontSize: TYPE.meta, marginTop: 2, color: MUTED } },
                'Hub subtasks (run nội bộ): ',
                typeof task.hubSubtasks.count === 'number'
                  ? `${task.hubSubtasks.count}${Array.isArray(task.hubSubtasks.nodes) && task.hubSubtasks.nodes.length ? ` — ${task.hubSubtasks.nodes.map((n) => `${n.title ?? n.id ?? '?'}:${n.status ?? '?'}`).join(', ')}` : ''}`
                  : h(Unknown, { what: 'axio.task.hub.subtasks (event cũ trước GATE 3.5)' }))
            : null,
          usage
            ? h('div', { style: { fontSize: TYPE.meta, marginTop: 2 } },
                'usage: ',
                usage.tokensUnknown === true
                  ? h('span', null, 'tokens ', h(Unknown, { what: 'usage (tokensUnknown)' }))
                  : h('span', null, `${usage.usedTokens ?? 0} tokens`))
            : null,
          task.verdict ? h('div', { style: { fontSize: TYPE.meta, marginTop: 2, fontWeight: 600 } }, `verdict: ${VERDICT_LABEL[task.verdict] ?? task.verdict}`) : null,
          h(TaskCommandRow, { task, commands, stoppable, onCommand, busy }),
        )
      }

      function TaskDetail({ task, replaySeq, onClose }) {
        if (!task) return null
        const d = task.detail ?? {}
        const verify = d.verify ?? {}
        const files = d.artifact?.files ?? []
        return h('div', { 'data-axio-detail': 'true', 'data-axio-detail-task': task.taskId, style: { border: `1px solid #0969da`, borderRadius: 8, padding: '8px 10px', marginBottom: 8, background: 'color-mix(in srgb, #0969da 4%, transparent)' } },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' } },
            h('span', { style: { fontWeight: 700, fontSize: 12 } }, `chi tiết: ${task.name ?? task.taskId}`),
            h('button', { type: 'button', 'data-axio-detail-close': 'true', onClick: onClose, style: { border: `1px solid ${BORDER}`, background: 'transparent', borderRadius: 6, cursor: 'pointer', fontSize: TYPE.meta, padding: '2px 8px' } }, 'đóng')),
          h('div', { style: { fontSize: TYPE.meta, color: MUTED, marginTop: 2 } },
            replaySeq != null ? `bằng chứng TẠI eventSeq ${replaySeq} (replay — chỉ event đã ghi)` : 'bằng chứng từ events (một nguồn)'),
          // VERIFY EVIDENCE
          h('div', { 'data-axio-detail-verify': verify.passed == null ? UNKNOWN : String(verify.passed), style: { fontSize: TYPE.meta, marginTop: 4 } },
            'verification: ',
            verify.source == null && verify.passed == null
              ? h(Unknown, { what: 'verify event' })
              : h('span', null, `${verify.source ?? UNKNOWN} → ${verify.passed == null ? UNKNOWN : verify.passed === true ? 'PASS' : 'FAIL'}`)),
          Array.isArray(verify.results) && verify.results.length > 0
            ? h('div', { style: { fontSize: TYPE.meta, marginTop: 2, color: MUTED } },
                verify.results.map((r, i) => h('div', { key: i, style: { color: r.ok ? OK : BAD } }, `${r.ok ? '✓' : '✗'} ${r.type} ${r.path ?? ''}${r.detail ? ` — ${String(r.detail).slice(0, 90)}` : ''}`)))
            : (verify.results != null ? h('div', { style: { fontSize: TYPE.meta, color: MUTED } }, 'results rỗng (0 check)') : null),
          // REVIEW HISTORY
          (d.reviews ?? []).length > 0
            ? h('div', { 'data-axio-detail-review': 'true', style: { fontSize: TYPE.meta, marginTop: 4 } },
                d.reviews.map((r, i) => h('div', { key: i, style: { color: r.verdict === 'approved' ? OK : BAD } },
                  `seq ${r.seq} · review ${r.verdict ?? UNKNOWN} [${r.reviewer ?? UNKNOWN}]${(r.blockers ?? []).length ? ` · ${(r.blockers ?? []).map((b) => b.code ?? b).join(', ')}` : ''}`)))
            : null,
          (d.repairs ?? []).length > 0
            ? h('div', { style: { fontSize: TYPE.meta, marginTop: 2, color: WARN } },
                d.repairs.map((r, i) => h('div', { key: i }, `seq ${r.seq} · repair ${r.repairs ?? UNKNOWN}/${r.maxRepairs ?? UNKNOWN} → attempt ${r.nextAttempt ?? UNKNOWN}${r.bounded ? ' (bounded)' : ''}`)))
            : null,
          // ARTIFACT + DIFF (acceptance 5)
          files.length > 0
            ? h('div', { style: { marginTop: 4 } },
                files.map((f) => h('details', { key: f.path, 'data-axio-diff': f.path, style: { marginTop: 2 } },
                  h('summary', { style: { cursor: 'pointer', color: MUTED, fontSize: 11 } },
                    `diff ${f.path}${f.sizeBytes != null ? ` · ${f.sizeBytes}B` : ''} · ${f.diffSource ?? UNKNOWN}`),
                  typeof f.diffText === 'string'
                    ? h('pre', {
                        'data-axio-diff-text': 'true',
                        style: { fontSize: TYPE.meta, background: `color-mix(in srgb, ${MUTED} 8%, transparent)`, padding: '4px 6px', borderRadius: 6, overflow: 'auto', maxHeight: 140, whiteSpace: 'pre-wrap', margin: '3px 0 0' },
                      }, f.diffText + (f.truncated ? '\n… (đã cắt 4000 ký tự)' : ''))
                    : h('div', { style: { fontSize: TYPE.meta, marginTop: 2 } }, 'nội dung diff: ', h(Unknown, { what: 'diffText trong event' })))))
            : h('div', { style: { fontSize: TYPE.meta, marginTop: 4 } }, 'artifact: ', h(Unknown, { what: 'artifact.diff event' })),
          // SIDE EFFECTS
          (d.sideEffects ?? []).length > 0
            ? h('div', { style: { fontSize: TYPE.meta, marginTop: 4, color: MUTED } },
                d.sideEffects.map((w, i) => h('div', { key: i }, `${w.writeId} · ${w.path} · ${w.state ?? UNKNOWN}${w.reconciledFrom ? ' (reconciled)' : w.acknowledgedAt ? ' ✓ack' : ' ⧗chưa-ack'}`)))
            : null,
          // TRANSITIONS
          (d.transitions ?? []).length > 0
            ? h('details', { style: { marginTop: 4 }, 'data-axio-detail-transitions': 'true' },
                h('summary', { style: { cursor: 'pointer', color: MUTED, fontSize: 10 } }, `transitions (${d.transitions.length})`),
                d.transitions.map((t, i) => h('div', { key: i, style: { fontSize: TYPE.meta, color: MUTED } },
                  `seq ${t.seq} · ${t.from ?? '·'} → ${t.to}${t.reason ? ` — ${String(t.reason).slice(0, 90)}` : ''}`)))
            : null,
        )
      }

      function BoardView({ data, onOpen, detailTask, replaySeq, commands, stoppable, onCommand, busy }) {
        const board = data?.views?.board
        const census = data?.views?.census
        const goals = board?.goals ?? []
        const canPause = commands?.has?.('dispatch.pause') === true
        const canResume = commands?.has?.('dispatch.resume') === true
        const gateBtn = (label, command, enabled, title) => h('button', {
          type: 'button',
          'data-axio-dispatch-cmd': command,
          disabled: !enabled || busy,
          title,
          onClick: () => onCommand(command, {}),
          style: {
            fontSize: TYPE.meta, padding: '4px 10px', borderRadius: 6, cursor: enabled && !busy ? 'pointer' : 'not-allowed',
            border: `1px solid ${BORDER}`, background: 'transparent', color: MUTED, opacity: enabled && !busy ? 1 : 0.45,
          },
        }, label)
        return h('div', { 'data-axio-view': 'board' },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginBottom: 6 } },
            h('div', { style: { fontSize: TYPE.meta, color: MUTED } },
              `goals ${board?.summary?.goals ?? 0} · tasks ${board?.summary?.tasks ?? 0} · đang chạy ${board?.summary?.active ?? 0} · done ${board?.summary?.done ?? 0} · blocked ${board?.summary?.blocked ?? 0} · failed ${board?.summary?.failed ?? 0} — nguồn: ${board?.source ?? UNKNOWN}`),
            h('div', { style: { display: 'flex', gap: 4 } },
              gateBtn('⏸ Pause dispatch', 'dispatch.pause', canPause, 'Đóng admission: không task mới được dispatch (task đang chạy không bị đụng tới)'),
              gateBtn('▶ Resume dispatch', 'dispatch.resume', canResume, 'Mở lại admission: engine tự schedule lại task sẵn sàng'))),
          // The census is diagnostic detail, not primary content: it collapses
          // into a disclosure so the board reads as goals and tasks first.
          h('details', { 'data-axio-census': 'true', style: { fontSize: TYPE.meta, color: MUTED, marginBottom: 12 } },
            h('summary', { style: { cursor: 'pointer' } },
              `${census?.boardCards ?? UNKNOWN} goal · ${census?.tasks ?? UNKNOWN} task · ${census?.members ?? UNKNOWN} executor`,
              census?.reconcile
                ? (census.reconcile.consistent ? ' ✓ khớp' : ' ⚠ mất khớp đếm')
                : ''),
            h('div', { style: { marginTop: 4, lineHeight: 1.5 } },
              'Board card = goal · member = nhóm executor · Hub subtask là run nội bộ bên trong Hub, không phải bridge task.',
              h('div', { style: { marginTop: 2 } }, census?.relationNote ?? h(Unknown, { what: 'census relationNote' })))),
          goals.length === 0
            ? h('div', { 'data-axio-empty': 'true', style: { border: `1px dashed ${BORDER}`, borderRadius: 8, padding: '28px 20px', textAlign: 'center', color: MUTED } },
                h('div', { style: { fontSize: TYPE.heading, fontWeight: 600, marginBottom: 6 } }, 'Chưa có goal nào'),
                h('div', { style: { fontSize: TYPE.body } }, 'Mở tab Work để tạo goal đầu tiên — engine sẽ route và chạy nó.'))
            : null,
          goals.map((goal) => h('div', { key: goal.goalId, 'data-axio-goal': goal.goalId, style: { marginBottom: 10 } },
            h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 } },
              h('span', { style: { fontWeight: 600, fontSize: TYPE.body } }, String(goal.text ?? goal.goalId).slice(0, 72)),
              h('span', { style: { display: 'flex', gap: 6, alignItems: 'baseline' } },
                h('span', { 'data-axio-goal-tasks': String(goal.tasks?.length ?? 0), style: { fontSize: TYPE.meta, color: MUTED } }, `${goal.tasks?.length ?? 0} task`),
                goal.verdict
                  ? h('span', { 'data-axio-verdict': goal.verdict, style: { fontSize: TYPE.meta, fontWeight: 700, letterSpacing: 0.4, color: goal.verdict === 'verified' ? OK : BAD } }, VERDICT_LABEL[goal.verdict] ?? goal.verdict)
                  : null)),
            h('div', { style: { fontSize: TYPE.meta, color: MUTED } }, goal.goalId),
            goal.tasks.map((t) => h(TaskCard, { key: t.taskId, task: t, onOpen, selected: t.taskId === detailTask, commands, stoppable, onCommand, busy })))))
      }

      /* ---------------- MEMBERS ---------------- */

      function MembersView({ data }) {
        const members = data?.views?.members?.members ?? []
        return h('div', { 'data-axio-view': 'members' },
          h('div', { style: { fontSize: TYPE.meta, color: MUTED, marginBottom: 6 } }, `members ${members.length} — nguồn: ${data?.views?.members?.source ?? UNKNOWN}`),
          members.length === 0 ? h('div', { style: { color: MUTED, fontSize: 12 } }, 'chưa có member nào') : null,
          members.map((m) => h('div', { key: m.id, 'data-axio-member': m.id, 'data-axio-health': m.health?.state ?? UNKNOWN, style: { border: `1px solid ${BORDER}`, borderRadius: 8, padding: '6px 8px', marginBottom: 6 } },
            h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' } },
              h('span', { style: { fontWeight: 600, fontSize: 12 } }, m.id),
              h('span', { 'data-axio-member-health': m.health?.state ?? UNKNOWN, style: { fontSize: TYPE.meta, fontWeight: 700, color: m.health?.state === 'ok' ? OK : m.health?.state === 'degraded' ? BAD : m.health?.state === UNKNOWN ? undefined : WARN } },
                `health: ${m.health?.state ?? ''}`)),
            m.title ? h('div', { style: { fontSize: TYPE.meta, color: MUTED, marginTop: 2 } }, m.title) : null,
            h('div', { style: { fontSize: TYPE.meta, marginTop: 2 } }, 'app: ', m.app == null ? h(Unknown, { what: 'app' }) : m.app),
            h('div', { style: { fontSize: TYPE.meta, marginTop: 2 } }, 'model: ', h(Unknown, { what: 'model (không nằm trong event)' })),
            h('div', { style: { fontSize: TYPE.meta, marginTop: 2, color: MUTED } },
              'capabilities: ', Array.isArray(m.capabilities) && m.capabilities.length ? m.capabilities.join(' · ') : h(Unknown, { what: 'capabilities catalog' })),
            h('div', { style: { fontSize: TYPE.meta, marginTop: 2 } },
              'identity: ',
              (m.identity?.pids?.length ? `pid ${m.identity.pids.join(', ')}` : null)
              ?? (m.identity?.hubTaskIds?.length ? `hubTask ${m.identity.hubTaskIds.join(', ')}` : null)
              ?? h(Unknown, { what: 'executor identity' }),
              m.identity?.spawnCount ? ` · spawn ×${m.identity.spawnCount}` : ''),
            h('div', { style: { fontSize: TYPE.meta, marginTop: 2 } },
              `sở hữu ${m.ownershipCount} task · attempts: dispatch ×${m.attempts?.dispatchCount ?? 0} · spawn ×${m.attempts?.spawnCount ?? 0}`),
            h('div', { style: { fontSize: TYPE.meta, marginTop: 2 } },
              'usage: ',
              m.usage?.tokensUnknown === true
                ? h('span', null, 'tokens ', h(Unknown, { what: 'usage member' }))
                : h('span', null, `${m.usage?.usedTokens ?? 0} tokens (known)`)),
            h('div', { style: { fontSize: TYPE.meta, marginTop: 2, color: MUTED } },
              'health basis: ', m.health?.basis ?? h(Unknown, { what: 'health basis' })),
            (m.tasks ?? []).length > 0
              ? h('div', { style: { fontSize: TYPE.meta, marginTop: 3 } },
                  m.tasks.map((t) => h('div', { key: t.taskId },
                    h('span', { style: { color: STATUS_COLOR[t.status] ?? MUTED, fontWeight: 600 } }, STATUS_LABEL[t.status] ?? t.status),
                    ` — ${t.name} (${t.taskId})`)))
              : null,
          )))
      }

      /* ---------------- GRAPH ---------------- */

      function GraphView({ data, onOpenNode, detailTask, replaySeq }) {
        const graph = data?.views?.graph
        const nodes = graph?.nodes ?? []
        const edges = graph?.edges ?? []
        // Wider columns and rows than the sidebar-era defaults: the graph now
        // owns a full-width column, and 132px columns left most of it empty.
        const L = graph?.layout ?? { rowHeight: 92, nodeWidth: 168, nodeHeight: 52, colWidth: 216, padding: 24 }
        const maxRow = nodes.reduce((m, n) => Math.max(m, n.row ?? 0), 0)
        const maxCol = nodes.reduce((m, n) => Math.max(m, n.col ?? 0), 0)
        const width = L.padding * 2 + (maxCol + 1) * L.colWidth
        const height = L.padding * 2 + (maxRow + 1) * L.rowHeight
        const pos = (n) => ({
          x: L.padding + (n.col ?? 0) * L.colWidth,
          y: L.padding + (n.row ?? 0) * L.rowHeight,
        })
        const nodeFill = (n) => {
          if (n.type === 'worker') return `color-mix(in srgb, ${STATUS_COLOR[n.status] ?? MUTED} 10%, transparent)`
          if (n.type === 'goal') return `color-mix(in srgb, ${ACCENT} 10%, transparent)`
          if (n.type === 'planner') return `color-mix(in srgb, ${WARN} 10%, transparent)`
          if (n.type === 'reviewer') return `color-mix(in srgb, ${WARN} 12%, transparent)`
          if (n.type === 'artifact') return `color-mix(in srgb, ${MUTED} 8%, transparent)`
          return `color-mix(in srgb, ${BAD} 8%, transparent)`
        }
        // SVG không hiểu color-mix trong mọi trường hợp — dùng fill đậm nhạt qua opacity.
        const fillFor = (n) => {
          if (n.type === 'worker') return STATUS_COLOR[n.status] ?? MUTED
          if (n.type === 'goal') return ACCENT
          if (n.type === 'planner') return WARN
          if (n.type === 'reviewer') return WARN
          if (n.type === 'artifact') return MUTED
          return BAD
        }
        const byId = new Map(nodes.map((n) => [n.id, n]))
        return h('div', { 'data-axio-view': 'graph' },
          h('div', { style: { fontSize: TYPE.meta, color: MUTED, marginBottom: 4 } },
            `graph ${graph?.counts?.nodes ?? 0} node · ${graph?.counts?.edges ?? 0} edge — kinds: ${Object.entries(graph?.counts?.byKind ?? {}).map(([k, v]) => `${k}×${v}`).join(' · ') || UNKNOWN}`),
          h('div', { style: { fontSize: TYPE.meta, color: MUTED, marginBottom: 6 } },
            'edge: ', Object.entries(EDGE_STYLE).map(([k, s]) => h('span', { key: k, style: { marginRight: 8 } },
              h('span', { style: { display: 'inline-block', width: 16, height: 0, borderTop: `2px ${s.dash ? 'dashed' : 'solid'} ${s.stroke}`, verticalAlign: 'middle', marginRight: 3 } }), k))),
          nodes.length === 0
            ? h(EmptyState, {
                what: 'Chưa có gì để vẽ',
                hint: 'Graph dựng từ chính events của journal: goal, task, worker, reviewer và artifact xuất hiện ở đây khi có công việc chạy.',
              })
            : null,
          // The canvas takes the height the workspace gives it; a fixed 300px cap
          // forced scrolling inside a column that had room to spare.
          h('div', { 'data-axio-graph-scroll': 'true', style: { overflow: 'auto', minHeight: 260, height: 'calc(100% - 96px)', border: `1px solid ${BORDER}`, borderRadius: 8 } },
            h('svg', { 'data-axio-graph': 'true', width, height, style: { display: 'block' } },
              h('defs', null,
                Object.entries(EDGE_STYLE).map(([k, s]) => h('marker', { key: k, id: `axio-arrow-${k}`, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 6, markerHeight: 6, orient: 'auto-start-reverse' },
                  h('path', { d: 'M 0 0 L 10 5 L 0 10 z', fill: s.stroke })))),
              edges.map((e) => {
                const a = byId.get(e.from); const b = byId.get(e.to)
                if (!a || !b) return null
                const pa = pos(a); const pb = pos(b)
                const x1 = pa.x + L.nodeWidth / 2; const y1 = pa.y + L.nodeHeight
                const x2 = pb.x + L.nodeWidth / 2; const y2 = pb.y
                const s = EDGE_STYLE[e.kind] ?? EDGE_STYLE.artifact
                return h('line', {
                  key: e.id, 'data-axio-edge': e.kind, x1, y1, x2, y2,
                  stroke: s.stroke, strokeWidth: e.kind === 'recovery' ? 2 : 1.2,
                  strokeDasharray: s.dash ?? undefined, markerEnd: `url(#axio-arrow-${e.kind})`,
                })
              }),
              nodes.map((n) => {
                const p = pos(n)
                const isWorker = n.type === 'worker'
                const clickable = isWorker && typeof onOpenNode === 'function'
                const label = h('text', { x: L.nodeWidth / 2, y: isWorker ? 17 : 22, textAnchor: 'middle', fontSize: TYPE.meta, fontWeight: 600, fill: 'currentColor' },
                  String(n.label ?? n.id).slice(0, 20))
                const sub = isWorker
                  ? h('text', { x: L.nodeWidth / 2, y: 32, textAnchor: 'middle', fontSize: 9, fill: STATUS_COLOR[n.status] ?? MUTED },
                      `${STATUS_LABEL[n.status] ?? n.status ?? UNKNOWN}${n.executor ? ` · ${n.executor === 'hub-orchestrator' ? 'hub' : 'dsh'}` : ''}`)
                  : (n.type === 'planner' && Array.isArray(n.rules) && n.rules.length
                      ? h('text', { x: L.nodeWidth / 2, y: 32, textAnchor: 'middle', fontSize: 8, fill: MUTED }, n.rules.join(', ').slice(0, 26))
                      : null)
                return h('g', {
                  key: n.id,
                  'data-axio-node': n.id,
                  'data-axio-node-type': n.type,
                  transform: `translate(${p.x}, ${p.y})`,
                  onClick: clickable ? () => onOpenNode(n.taskId) : undefined,
                  style: { cursor: clickable ? 'pointer' : 'default' },
                },
                  h('rect', {
                    width: L.nodeWidth, height: L.nodeHeight, rx: 8,
                    fill: fillFor(n), fillOpacity: n.type === 'unknown' ? 0.08 : 0.12,
                    stroke: n.type === 'worker' && n.taskId === detailTask ? ACCENT : fillFor(n),
                    strokeOpacity: 0.8, strokeWidth: n.type === 'worker' && n.taskId === detailTask ? 2 : 1,
                    strokeDasharray: n.type === 'unknown' ? '4,3' : undefined,
                  }),
                  label,
                  sub)
              }))))
      }

      /* ---------------- REPLAY ---------------- */

      function ReplayView({ data, replaySeq, setReplaySeq, replayData, replayLoading }) {
        const timeline = data?.timeline ?? []
        const headSeq = data?.headSeq ?? 0
        // marker crash: seq của event interrupted ĐẦU TIÊN (trước đó 1 nhịp = TRƯỚC crash)
        const crashSeq = timeline.find((e) => e.type === 'axio.task.interrupted')?.seq ?? null
        const shown = replayData ?? data
        const board = shown?.views?.board
        // tasks nằm trong goals[].tasks (board view shape) — flatten để snapshot hiển thị.
        const snapTasks = (board?.goals ?? []).flatMap((g) => g.tasks ?? [])
        return h('div', { 'data-axio-view': 'replay' },
          h('div', { style: { fontSize: TYPE.meta, color: MUTED, marginBottom: 6 } },
            `Graph Replay — dựng lại trạng thái TẠI eventSeq bằng foldEvents (đọc-thuần, KHÔNG thực thi lại side effect). head = ${headSeq}`),
          h('div', { style: { display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center', marginBottom: 6 } },
            h('button', { type: 'button', 'data-axio-replay-live': 'true', onClick: () => setReplaySeq(null), style: stepperBtn(replaySeq == null) }, '● LIVE'),
            h('button', { type: 'button', 'data-axio-replay-first': 'true', onClick: () => setReplaySeq(0), style: stepperBtn(false) }, '|◀'),
            h('button', { type: 'button', 'data-axio-replay-prev': 'true', onClick: () => setReplaySeq((s) => Math.max(0, (s ?? headSeq) - 1)), style: stepperBtn(false) }, '◀'),
            h('span', { 'data-axio-replay-seq': 'current', style: { fontSize: TYPE.meta, fontWeight: 700, padding: '2px 8px', border: `1px solid ${BORDER}`, borderRadius: 6, minWidth: 84, textAlign: 'center' } },
              replaySeq == null ? `live @ ${headSeq}` : `seq ${replaySeq}/${headSeq}`),
            h('button', { type: 'button', 'data-axio-replay-next': 'true', onClick: () => setReplaySeq((s) => Math.min(headSeq, (s ?? 0) + 1)), style: stepperBtn(false) }, '▶'),
            h('button', { type: 'button', 'data-axio-replay-head': 'true', onClick: () => setReplaySeq(headSeq), style: stepperBtn(false) }, '▶|'),
            crashSeq != null
              ? [
                  h('button', { type: 'button', key: 'bc', 'data-axio-replay-marker': 'before-crash', onClick: () => setReplaySeq(Math.max(0, crashSeq - 1)), style: stepperBtn(false) }, 'TRƯỚC crash'),
                  h('button', { type: 'button', key: 'ar', 'data-axio-replay-marker': 'after-recovery', onClick: () => setReplaySeq(headSeq), style: stepperBtn(false) }, 'SAU recovery'),
                ]
              : h('span', { style: { fontSize: TYPE.meta, color: MUTED } }, '(không có event crash trong lịch sử — marker tắt)')),
          h('div', { 'data-axio-replay-snapshot': 'true', style: { border: `1px solid ${BORDER}`, borderRadius: 8, padding: '6px 8px', marginBottom: 6 } },
            h('div', { style: { fontSize: TYPE.meta, color: MUTED } },
              replayLoading ? 'đang dựng lại…' : replaySeq == null ? 'đang xem TRỰC TIẾP (live)' : `snapshot @ seq ${replaySeq}${shown?.replay?.known === false ? ' — seq NGOÀI head: dữ liệu hiển thị UNKNOWN' : ''}`),
            h('div', { style: { fontSize: TYPE.meta, marginTop: 4 } },
              'trạng thái: ',
              snapTasks.length === 0
                ? h('span', { style: { color: MUTED } }, 'chưa có task (events rỗng tại seq này)')
                : snapTasks.map((t) => h('span', { key: t.taskId, 'data-axio-replay-task-status': `${t.name}:${t.status}`, style: { marginRight: 8 } },
                    h('span', { style: { color: STATUS_COLOR[t.status] ?? MUTED, fontWeight: 600 } }, STATUS_LABEL[t.status] ?? t.status),
                    ` ${t.name}`))),
            h('div', { style: { fontSize: TYPE.meta, marginTop: 4 } },
              'goal verdict: ',
              (board?.goals ?? []).map((g) => g.verdict).filter(Boolean).length
                ? (board?.goals ?? []).map((g) => h('span', { key: g.goalId, 'data-axio-replay-goal-verdict': g.verdict ?? UNKNOWN, style: { marginRight: 8, fontWeight: 700, color: g.verdict === 'verified' ? OK : g.verdict ? BAD : MUTED } }, g.verdict ?? UNKNOWN))
                : h('span', { style: { color: MUTED } }, 'chưa có verdict')),
            h('div', { style: { fontSize: TYPE.meta, color: MUTED, marginTop: 4 } },
              `graph: ${shown?.views?.graph?.counts?.nodes ?? 0} node · ${shown?.views?.graph?.counts?.edges ?? 0} edge · agents exchange: ${shown?.views?.agents?.exchanges?.length ?? 0}`)),
          h('div', { 'data-axio-replay-timeline': 'true', style: { maxHeight: 170, overflow: 'auto', border: `1px solid ${BORDER}`, borderRadius: 8 } },
            timeline.length === 0 ? h('div', { style: { padding: 6, fontSize: TYPE.meta, color: MUTED } }, 'chưa có event') : null,
            [...timeline].reverse().map((e) => h('div', {
              key: e.seq,
              'data-axio-timeline-row': e.seq,
              onClick: () => setReplaySeq(e.seq),
              style: {
                display: 'flex', gap: 6, fontSize: TYPE.meta, padding: '2px 6px', cursor: 'pointer',
                background: replaySeq === e.seq ? 'color-mix(in srgb, #0969da 10%, transparent)' : 'transparent',
                borderBottom: `1px solid color-mix(in srgb, ${MUTED} 10%, transparent)`,
              },
            },
              h('span', { style: { fontWeight: 700, minWidth: 30 } }, e.seq),
              h('span', { style: { minWidth: 150, fontFamily: 'monospace' } }, e.type),
              h('span', { style: { color: MUTED } }, e.taskId ? String(e.taskId).split('-').slice(-1)[0] : (e.goalId ? 'goal' : ''))))))
      }

      function stepperBtn(active) {
        return {
          border: `1px solid ${active ? ACCENT : BORDER}`, background: active ? 'color-mix(in srgb, #0969da 10%, transparent)' : 'transparent',
          borderRadius: 6, cursor: 'pointer', fontSize: TYPE.meta, padding: '2px 7px',
          // kế thừa màu chữ host — fallback #1f2328 gần-đen sẽ vô hình trên dark (observed)
          color: 'inherit',
        }
      }

      /* ---------------- SHARED AGENT BOARD ---------------- */

      /**
       * Shared empty state. A one-line message in a full-width column reads as a
       * broken surface, so every view states what is missing and what produces
       * it rather than leaving the area blank.
       */
      function EmptyState({ what, hint }) {
        return h('div', {
          'data-axio-empty': 'true',
          style: { border: `1px dashed ${BORDER}`, borderRadius: 8, padding: '28px 20px', textAlign: 'center', color: MUTED, maxWidth: 640, margin: '0 auto' },
        },
          h('div', { style: { fontSize: TYPE.heading, fontWeight: 600, marginBottom: 6 } }, what),
          h('div', { style: { fontSize: TYPE.body } }, hint))
      }

      function AgentsView({ data }) {
        const agents = data?.views?.agents
        const rows = agents?.exchanges ?? []
        const kindColor = { review: WARN, repair: BAD, recovery: WARN, reconcile: ACCENT, verdict: OK }
        return h('div', { 'data-axio-view': 'agents' },
          h('div', { style: { fontSize: TYPE.meta, color: MUTED, marginBottom: 10 } },
            `${rows.length} exchange — nguồn: ${agents?.source ?? UNKNOWN}. ${agents?.note ?? ''}`),
          rows.length === 0
            ? h(EmptyState, {
                what: 'Chưa có trao đổi giữa các agent',
                hint: 'Mỗi lần reviewer chấm, repair chạy, hay recovery/reconcile xảy ra, trao đổi tương ứng xuất hiện ở đây kèm seq để đối chiếu journal.',
              })
            : null,
          rows.map((x) => h('div', { key: x.seq, 'data-axio-agent-row': x.kind, 'data-axio-agent-seq': x.seq, style: { border: `1px solid ${BORDER}`, borderLeft: `3px solid ${kindColor[x.kind] ?? MUTED}`, borderRadius: 6, padding: '4px 8px', marginBottom: 4 } },
            h('div', { style: { fontSize: TYPE.meta, color: MUTED, display: 'flex', gap: 6 } },
              h('span', { style: { fontWeight: 700 } }, `#${x.seq}`),
              h('span', { style: { fontWeight: 700, color: kindColor[x.kind] ?? MUTED } }, x.kind),
              h('span', null, new Date(x.at).toLocaleTimeString())),
            h('div', { style: { fontSize: TYPE.meta, marginTop: 1 } },
              h('span', { style: { fontWeight: 600 } }, x.from), ' → ', h('span', { style: { fontWeight: 600 } }, x.to ?? UNKNOWN)),
            h('div', { style: { fontSize: TYPE.meta, color: MUTED, marginTop: 1 } }, x.summary))))
      }

      /* ---------------- GOAL CENTER (tạo goal từ UI — cùng permissions Peer) ---------------- */

      // Routing contract quyết executor (R1/R2) — composer chỉ khai nghiệp vụ:
      // multi-step + verify độc lập ⇒ Hub orchestrator; trivial/focused ⇒ DSH
      // agent-loop (dispatch DSH bị host này từ chối vì sẽ spawn model-backed CLI —
      // hiển thị đúng lý do, không giả vờ gửi được).
      function GoalView({ busy, onCreateGoal, lastAck }) {
        const [text, setText] = useState('')
        const [artifactPath, setArtifactPath] = useState('')
        const [complexity, setComplexity] = useState('multi-step')
        const [independent, setIndependent] = useState(true)
        const routeHint = complexity === 'multi-step'
          ? (independent ? 'R1 → Hub orchestrator (verify/review độc lập theo run)' : 'multi-step không khai verify → vẫn R1 khi needsIndependentVerify')
          : 'R2 → DSH agent-loop'
        // A task can only verify an artifact it declared: without a write spec
        // the reviewer rejects with diff-missing, so the composer states the
        // artifact up front instead of guaranteeing a failed goal.
        const needsArtifact = complexity === 'focused'
        const canCreate = text.trim().length > 0 && !busy && (!needsArtifact || artifactPath.trim().length > 0)
        return h('div', { 'data-axio-view': 'goal' },
          h('div', { style: { fontSize: TYPE.meta, color: MUTED, marginBottom: 6 } },
            'Tạo goal qua POST /goal (same-origin, Peer auth). Executor do routing contract quyết — UI không tự chọn executor.'),
          h('textarea', {
            'data-axio-goal-text': 'true',
            value: text,
            placeholder: 'Mô tả goal cần orchestrate…',
            onChange: (e) => setText(e.target.value),
            rows: 3,
            style: { width: '100%', fontSize: 12, padding: '6px 8px', borderRadius: 6, border: `1px solid ${BORDER}`, background: 'transparent', color: 'inherit', resize: 'vertical' },
          }),
          h('div', { style: { display: 'flex', gap: 6, alignItems: 'center', marginTop: 6, flexWrap: 'wrap' } },
            h('label', { style: { fontSize: TYPE.meta, color: MUTED } }, 'complexity:',
              h('select', {
                'data-axio-goal-complexity': 'true',
                value: complexity,
                onChange: (e) => setComplexity(e.target.value),
                style: { marginLeft: 4, fontSize: TYPE.meta, padding: '1px 4px', borderRadius: 4, border: `1px solid ${BORDER}`, background: 'transparent', color: 'inherit' },
              },
                h('option', { value: 'multi-step' }, 'multi-step'),
                h('option', { value: 'focused' }, 'focused'),
                h('option', { value: 'dispatcher' }, 'dispatcher (model + tools)'))),
            complexity === 'multi-step'
              ? h('label', { style: { fontSize: TYPE.meta, color: MUTED, display: 'flex', alignItems: 'center', gap: 3 } },
                  h('input', { type: 'checkbox', 'data-axio-goal-verify': 'true', checked: independent, onChange: (e) => setIndependent(e.target.checked) }), 'verify độc lập')
              : h('label', { style: { fontSize: TYPE.meta, color: MUTED, display: 'flex', alignItems: 'center', gap: 3 } }, 'artifact:',
                  h('input', {
                    type: 'text',
                    'data-axio-goal-artifact': 'true',
                    value: artifactPath,
                    placeholder: 'notes/out.md',
                    onChange: (e) => setArtifactPath(e.target.value),
                    style: { marginLeft: 4, width: 140, fontSize: TYPE.meta, padding: '1px 5px', borderRadius: 4, border: `1px solid ${BORDER}`, background: 'transparent', color: 'inherit' },
                  })),
            h('button', {
              type: 'button',
              'data-axio-goal-create': 'true',
              disabled: !canCreate,
              onClick: () => onCreateGoal({ text: text.trim(), artifactPath: artifactPath.trim(), complexity, needsIndependentVerify: complexity === 'multi-step' ? independent : undefined }),
              style: {
                fontSize: TYPE.meta, padding: '3px 10px', borderRadius: 5, cursor: canCreate ? 'pointer' : 'not-allowed',
                border: `1px solid ${ACCENT}`, color: canCreate ? '#ffffff' : MUTED, background: canCreate ? ACCENT : 'transparent', opacity: canCreate ? 1 : 0.5,
              },
            }, busy ? 'đang gửi…' : 'Tạo goal')),
          h('div', { style: { fontSize: TYPE.meta, color: MUTED, marginTop: 4 } }, routeHint),
          lastAck
            ? h('div', {
                'data-axio-goal-ack': lastAck.ok ? 'ok' : 'error',
                style: {
                  fontSize: TYPE.meta, marginTop: 6, padding: '5px 8px', borderRadius: 6,
                  border: `1px solid ${lastAck.ok ? OK : BAD}`,
                  color: lastAck.ok ? OK : BAD,
                },
              },
              lastAck.text)
            : null)
      }

      /* ---------------- PANEL ---------------- */

      const TABS = [
        ['board', 'Board'], ['goal', 'Goal'], ['members', 'Members'], ['graph', 'Graph'], ['replay', 'Replay'], ['agents', 'Agents'],
      ]

      function AxioPanel({ wide, useOrchestration }) {
        // useOrchestration = selector hook do ui-renderer tổng hợp từ inject
        // `hooks: { orchestration }` (cùng cơ chế useProjection của host kit).
        const snapshot = useOrchestration((s) => s)
        const [open, setOpen] = useState(false)
        const [tab, setTab] = useState('board')
        const [detailTask, setDetailTask] = useState(null)
        const [replaySeq, setReplaySeqState] = useState(null)
        const [replayData, setReplayData] = useState(null)
        const [replayLoading, setReplayLoading] = useState(false)
        // Command layer state: surface quyết nút nào enable; feedback hiển thị
        // đúng code + reason của plane (OK/DUPLICATE/ refusal) — không tự bịa.
        const [commands, setCommands] = useState(() => new Set())
        const [stoppable, setStoppable] = useState([])
        const [commandWriter, setCommandWriter] = useState(null)
        const [commandBusy, setCommandBusy] = useState(false)
        const [commandFeedback, setCommandFeedback] = useState(null)

        const refreshSurface = useCallback(() => {
          commandApi.surface().then((s) => {
            setCommands(new Set(s.available ? s.commands : []))
            setStoppable(s.available ? (s.stoppable ?? []) : [])
            setCommandWriter(s.available ? (s.writer ?? 'bridge-host') : null)
          })
        }, [])

        // The surface is the authority for which controls may act, and it changes
        // as work starts and finishes (a task becomes stoppable only once it is
        // running). Refreshing it once on mount left the panel permanently unable
        // to offer Stop for a worker the operator could see running, so it
        // follows the same cadence as the projection the panel displays.
        useEffect(() => {
          refreshSurface()
          const timer = setInterval(() => { refreshSurface() }, 2000)
          return () => { clearInterval(timer) }
        }, [refreshSurface])

        // Một nguồn gửi: hiện kết quả thật (kể cả refusal), refresh surface +
        // projection sau ack. requestId luôn hiển thị để đối chiếu với journal.
        const runCommand = useCallback(async (command, payload) => {
          setCommandBusy(true)
          setCommandFeedback({ pending: true, text: `đang gửi ${command}…` })
          try {
            const out = await commandApi.send(command, payload)
            const ok = out.body?.ok === true
            const code = out.body?.code ?? (ok ? 'OK' : `HTTP ${out.status}`)
            setCommandFeedback({
              ok,
              text: `${ok ? '✓' : '✗'} ${command} [${code}] · requestId ${out.requestId}`
                + (ok && out.body?.duplicate ? ' (DUPLICATE — trả lại kết quả đã ghi)' : '')
                + (ok ? '' : ` — ${out.body?.reason ?? 'không có lý do từ server'}`),
            })
          } finally {
            setCommandBusy(false)
            refreshSurface()
            void orchestration.refresh()
          }
        }, [refreshSurface])

        const createGoal = useCallback(async ({ text, artifactPath, complexity, needsIndependentVerify }) => {
          setCommandBusy(true)
          setCommandFeedback({ pending: true, text: 'đang tạo goal…' })
          try {
            // A declared write is what the verifier and reviewer can check; the
            // content doubles as the worker's instruction for a focused task.
            const writes = artifactPath
              ? [{ path: artifactPath, content: text.slice(0, 4000) }]
              : undefined
            const res = await fetch('/axio-bridge/goal', {
              method: 'POST',
              cache: 'no-store',
              credentials: 'same-origin',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({
                text,
                parts: [{
                  name: `step-${Date.now().toString(36)}`,
                  kind: 'analysis-dag',
                  complexity: complexity === 'dispatcher' ? 'focused' : complexity,
                  ...(needsIndependentVerify ? { needsIndependentVerify: true } : {}),
                  spec: {
                    description: text.slice(0, 200),
                    // 'dispatcher' = universal dispatcher chạy vòng model/tool với
                    // model thật (REVIEW-11 P2); thiếu key ⇒ task blocked có verdict.
                    ...(complexity === 'dispatcher' ? { dispatcher: { maxTurns: 6 } } : {}),
                    ...(writes ? { writes } : {}),
                    ...(writes ? { verifyChecks: [{ type: 'file-exists', path: artifactPath }, { type: 'contains', path: artifactPath, text: text.slice(0, 60) }] } : {}),
                  },
                }],
              }),
            })
            const body = await res.json().catch(() => null)
            const ok = res.status === 202 && body?.ok === true
            setCommandFeedback({
              ok,
              text: ok
                ? `✓ goal ${body.goalId} — ${body.tasks.length} task: ${body.tasks.map((t) => `${t.taskId}(${t.executor}, ${t.status})`).join(', ')}`
                : `✗ tạo goal thất bại HTTP ${res.status} — ${body?.error ?? 'không có lỗi trả về'}`,
            })
          } finally {
            setCommandBusy(false)
            void orchestration.refresh()
          }
        }, [])

        const setReplaySeq = useCallback((next) => {
          setReplaySeqState((prev) => {
            const value = typeof next === 'function' ? next(prev) : next
            return value
          })
        }, [])

        // fetch snapshot replay khi replaySeq đổi (một nguồn: cùng endpoint ?seq=)
        useEffect(() => {
          if (replaySeq == null) { setReplayData(null); return undefined }
          let cancelled = false
          setReplayLoading(true)
          fetch(`/axio-bridge/orchestration?seq=${replaySeq}`, { cache: 'no-store', credentials: 'same-origin' })
            .then((r) => r.json())
            .then((body) => { if (!cancelled) setReplayData(body) })
            .catch(() => { if (!cancelled) setReplayData(null) })
            .finally(() => { if (!cancelled) setReplayLoading(false) })
          return () => { cancelled = true }
        }, [replaySeq])

        useEffect(() => { orchestration.start(); return () => orchestration.stop() }, [])

        const data = replaySeq == null ? snapshot.data : (replayData ?? snapshot.data)
        const goals = data?.views?.board?.goals ?? []
        const tasks = data?.views?.board?.tasks ?? []
        const activeCount = data?.views?.board?.summary?.active ?? 0
        const detailTaskObj = useMemo(() => {
          for (const g of goals) for (const t of g.tasks ?? []) if (t.taskId === detailTask) return t
          return null
        }, [goals, detailTask])

        const openNode = useCallback((taskId) => { setDetailTask(taskId) }, [])
        const openTask = useCallback((taskId) => { setDetailTask((prev) => (prev === taskId ? null : taskId)) }, [])

        if (!wide) {
          return h('div', { 'data-axio-panel': 'rail' },
            h('button', { type: 'button', 'data-axio-badge': activeCount, onClick: () => setOpen((v) => !v), style: { width: '100%', padding: '6px 0' } }, `A${activeCount}`))
        }
        return h('div', { 'data-axio-panel': 'wide', style: { padding: '4px 12px 8px' } },
          h('button', {
            type: 'button',
            'data-axio-badge': activeCount,
            'aria-expanded': open,
            onClick: () => setOpen((v) => !v),
            style: {
              width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              fontSize: 12, padding: '5px 8px', borderRadius: 6,
              border: `1px solid ${BORDER}`, background: 'transparent', cursor: 'pointer',
            },
          },
            h('span', null, `AXIOREN workspace (${data?.views?.board?.summary?.tasks ?? 0} task)`),
            h('span', null, activeCount > 0 ? `${activeCount} đang chạy` : snapshot.error ? 'mất nối' : 'rảnh')),
          open && h('div', { 'data-axio-panel-body': true, style: { marginTop: 6, maxHeight: 460, overflow: 'auto', fontSize: 12 } },
            snapshot.error ? h('div', { role: 'alert', style: { color: BAD } }, `bridge không đọc được: ${snapshot.error}`) : null,
            replaySeq != null
              ? h('div', { 'data-axio-replay-banner': 'true', style: { background: 'color-mix(in srgb, #8250df 10%, transparent)', border: `1px solid #8250df`, borderRadius: 6, padding: '3px 8px', marginBottom: 6, fontSize: 11 } },
                  `REPLAY @ seq ${replaySeq}/${data?.headSeq ?? '?'} — trạng thái dựng lại từ events, KHÔNG thực thi lại side effect`,
                  h('button', { type: 'button', 'data-axio-replay-exit': 'true', onClick: () => setReplaySeq(null), style: { ...stepperBtn(false), marginLeft: 6 } }, 'về LIVE'))
              : null,
            h('div', { 'data-axio-tabs': 'true', style: { display: 'flex', gap: 4, marginBottom: 8, flexWrap: 'wrap' } },
              TABS.map(([id, label]) => h('button', {
                type: 'button', key: id,
                'data-axio-tab': id,
                'aria-pressed': tab === id,
                onClick: () => setTab(id),
                style: stepperBtn(tab === id),
              }, label))),
            detailTaskObj
              ? h(TaskDetail, { task: detailTaskObj, replaySeq, onClose: () => setDetailTask(null) })
              : null,
            commandFeedback
              ? h('div', {
                  'data-axio-command-feedback': commandFeedback.pending ? 'pending' : commandFeedback.ok ? 'ok' : 'error',
                  role: 'status',
                  style: {
                    fontSize: TYPE.meta, padding: '4px 8px', borderRadius: 6, marginBottom: 6,
                    border: `1px solid ${commandFeedback.pending ? BORDER : commandFeedback.ok ? OK : BAD}`,
                    color: commandFeedback.pending ? MUTED : commandFeedback.ok ? OK : BAD,
                  },
                }, commandFeedback.text)
              : null,
            commandWriter == null
              ? h('div', { 'data-axio-command-unavailable': 'true', style: { fontSize: TYPE.meta, color: MUTED, marginBottom: 6 } },
                  'command plane chưa khả dụng cho trang này (surface lỗi hoặc writer khác đang giữ journal) — các nút can thiệp bị vô hiệu hoá, không có lệnh nào được gửi.')
              : null,
            tab === 'board' ? h(BoardView, { data, onOpen: openTask, detailTask, replaySeq, commands, stoppable, onCommand: runCommand, busy: commandBusy }) : null,
            tab === 'goal' ? h(GoalView, { busy: commandBusy, onCreateGoal: createGoal, lastAck: commandFeedback }) : null,
            tab === 'members' ? h(MembersView, { data }) : null,
            tab === 'graph' ? h(GraphView, { data, onOpenNode: openNode, detailTask, replaySeq }) : null,
            tab === 'replay' ? h(ReplayView, { data, replaySeq, setReplaySeq, replayData, replayLoading }) : null,
            tab === 'agents' ? h(AgentsView, { data }) : null,
            tasks.length === 0 && !snapshot.error && replaySeq == null
              ? h('div', { style: { color: MUTED } }, 'chưa có goal nào — tạo ở tab Goal hoặc POST /goal của bridge')
              : null),
        )
      }

      /* ---------------- WORKSPACE (main area — full width) ---------------- */

      // The orchestration surfaces belong in the main workspace, not squeezed
      // into the sidebar: `main` is a root-scoped keyed slot, so registering a
      // key gives a full-width panel the sidebar navigates to. The sidebar keeps
      // a compact summary entry so the workspace is one click away.
      const WORKSPACE_TABS = [
        ['work', 'Work'], ['board', 'Board'], ['graph', 'Graph'], ['review', 'Review'],
        ['agents', 'Agents'], ['replay', 'Replay'], ['apps', 'Apps'],
      ]

      /* ---------------- APPS (executor registry + system) ---------------- */

      // Một executor/app = catalog thiết kế (contract.js) + điều budget executor
      // TỰ TUYÊN BỐ trong journal (axio.task.budget.declared) + ownership/health
      // từ projection. Chưa từng chạy ⇒ budget UNKNOWN (luật §2 — không suy từ env).
      function ExecutorCard({ ex }) {
        const declared = ex.declared
        return h('div', { 'data-axio-app': ex.id, style: { border: `1px solid ${BORDER}`, borderRadius: 8, padding: '10px 12px' } },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 } },
            h('div', { style: { fontSize: TYPE.body, fontWeight: 600 } }, ex.title ?? ex.id),
            h(StatusChip, { status: ex.health?.state })),
          ex.app ? h('div', { style: { fontSize: TYPE.meta, color: MUTED, marginTop: 2 } }, ex.app) : null,
          h('div', { style: { fontSize: TYPE.meta, color: MUTED, marginTop: 6 } },
            'capabilities: ',
            (ex.capabilities ?? []).length > 0 ? (ex.capabilities ?? []).join(', ') : h(Unknown, { what: 'capabilities' })),
          h('div', { style: { fontSize: TYPE.meta, color: MUTED, marginTop: 2 } },
            declared
              ? `budget: ${declared.runtimeEnforcement ?? UNKNOWN} — hardCap ${String(declared.hardCap)} · usageSignal ${String(declared.usageSignal)}`
              : h('span', null, 'budget: ', h(Unknown, { what: 'budget capability (executor chưa từng chạy)' }))),
          h('div', { style: { fontSize: TYPE.meta, color: MUTED, marginTop: 2 } },
            `tasks: ${ex.ownershipCount} · health: ${ex.health?.state ?? UNKNOWN}${ex.health?.basis ? ` — ${ex.health.basis}` : ''}`),
        )
      }

      function AppsView({ data, commands, onCommand, busy, writer }) {
        const apps = data?.views?.apps ?? null
        const sys = apps?.system ?? null
        const canPause = commands?.has?.('dispatch.pause') === true
        const canResume = commands?.has?.('dispatch.resume') === true
        const executors = apps?.executors ?? []
        const fact = (label, value) => h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: TYPE.meta, marginTop: 3 } },
          h('span', { style: { color: MUTED } }, label),
          h('span', null, value))
        return h('div', { 'data-axio-view': 'apps' },
          h('div', { style: { fontSize: 12, color: MUTED, marginBottom: 10 } },
            `${executors.length} executor · nguồn: ${apps?.source ?? UNKNOWN}`),
          executors.length > 0
            ? h('div', { style: { display: 'grid', gap: 10, maxWidth: 760 } }, executors.map((ex) => h(ExecutorCard, { key: ex.id, ex })))
            : h(EmptyState, { what: 'executor registry', hint: 'Danh sách đến từ catalog + journal; chưa có executor nào xuất hiện.' }),
          h('div', { 'data-axio-apps-system': 'true', style: { marginTop: 18, paddingTop: 14, borderTop: `1px solid ${BORDER}`, maxWidth: 760 } },
            h('div', { style: { fontSize: TYPE.heading, fontWeight: 600, marginBottom: 6 } }, 'System'),
            h('div', { style: { display: 'flex', gap: 6, marginBottom: 8 } },
              h('button', {
                type: 'button', 'data-axio-apps-cmd': 'dispatch.pause', disabled: !canPause || busy,
                onClick: () => onCommand('dispatch.pause', {}),
                title: 'Đóng admission: không task mới được dispatch (task đang chạy không bị đụng tới)',
                style: { fontSize: TYPE.meta, padding: '4px 10px', borderRadius: 6, cursor: canPause && !busy ? 'pointer' : 'not-allowed', border: `1px solid ${BORDER}`, background: 'transparent', color: MUTED, opacity: canPause && !busy ? 1 : 0.45 },
              }, '⏸ Pause dispatch'),
              h('button', {
                type: 'button', 'data-axio-apps-cmd': 'dispatch.resume', disabled: !canResume || busy,
                onClick: () => onCommand('dispatch.resume', {}),
                title: 'Mở lại admission: engine tự schedule lại task sẵn sàng',
                style: { fontSize: TYPE.meta, padding: '4px 10px', borderRadius: 6, cursor: canResume && !busy ? 'pointer' : 'not-allowed', border: `1px solid ${BORDER}`, background: 'transparent', color: MUTED, opacity: canResume && !busy ? 1 : 0.45 },
              }, '▶ Resume dispatch')),
            sys ? [
              fact('journal events', String(sys.eventCount ?? UNKNOWN)),
              fact('journal headSeq', String(sys.headSeq ?? UNKNOWN)),
              fact('projection eventSeq', String(sys.eventSeq ?? UNKNOWN)),
              fact('goals / tasks', `${sys.goals ?? UNKNOWN} / ${sys.tasks ?? UNKNOWN}`),
              fact('dispatch pauses / resumes', `${sys.dispatchPauseCount ?? UNKNOWN} / ${sys.dispatchResumeCount ?? UNKNOWN}`),
              fact('budget declarations', String(sys.budgetDeclarations ?? UNKNOWN)),
              fact('journal writer', writer ?? h(Unknown, { what: 'writer (surface)' })),
              fact('generatedAt', sys.generatedAt ?? h(Unknown, { what: 'generatedAt' })),
            ] : h(Unknown, { what: 'system facts (views.apps)' })),
        )
      }

      function WorkspacePanel({ useOrchestration, openConversation }) {
        const snapshot = useOrchestration((s) => s)
        const [mode, setMode] = useState('orchestrate')
        const [tab, setTab] = useState('board')
        const [detailTask, setDetailTask] = useState(null)
        const [commands, setCommands] = useState(() => new Set())
        const [stoppable, setStoppable] = useState([])
        const [busy, setBusy] = useState(false)
        const [feedback, setFeedback] = useState(null)
        const [commandWriter, setCommandWriter] = useState(null)

        const [replaySeq, setReplaySeq] = useState(null)
        const [replayData, setReplayData] = useState(null)
        const [replayLoading, setReplayLoading] = useState(false)

        const refreshSurface = useCallback(() => {
          commandApi.surface().then((s) => {
            setCommands(new Set(s.available ? s.commands : []))
            setStoppable(s.available ? (s.stoppable ?? []) : [])
            setCommandWriter(s.available ? (s.writer ?? 'bridge-host') : null)
          })
        }, [])
        useEffect(() => {
          refreshSurface()
          const timer = setInterval(() => { refreshSurface() }, 2000)
          return () => { clearInterval(timer) }
        }, [refreshSurface])
        useEffect(() => { orchestration.start(); return () => orchestration.stop() }, [])
        // Replay reads the same endpoint with ?seq= so the workspace shows a fold
        // of recorded events; it never re-executes a side effect.
        useEffect(() => {
          if (replaySeq == null) { setReplayData(null); return undefined }
          let cancelled = false
          setReplayLoading(true)
          fetch(`/axio-bridge/orchestration?seq=${replaySeq}`, { cache: 'no-store', credentials: 'same-origin' })
            .then((r) => r.json())
            .then((body) => { if (!cancelled) setReplayData(body) })
            .catch(() => { if (!cancelled) setReplayData(null) })
            .finally(() => { if (!cancelled) setReplayLoading(false) })
          return () => { cancelled = true }
        }, [replaySeq])

        const data = snapshot.data
        const goals = data?.views?.board?.goals ?? []
        const detailTaskObj = useMemo(() => {
          for (const goal of goals) for (const task of goal.tasks ?? []) if (task.taskId === detailTask) return task
          return null
        }, [goals, detailTask])

        const runCommand = useCallback(async (command, payload) => {
          setBusy(true)
          setFeedback({ pending: true, text: `đang gửi ${command}…` })
          try {
            const out = await commandApi.send(command, payload)
            const ok = out.body?.ok === true
            const code = out.body?.code ?? (ok ? 'OK' : `HTTP ${out.status}`)
            setFeedback({
              ok,
              text: `${ok ? '✓' : '✗'} ${command} [${code}] · requestId ${out.requestId}`
                + (ok && out.body?.duplicate ? ' (DUPLICATE)' : '')
                + (ok ? '' : ` — ${out.body?.reason ?? 'không có lý do từ server'}`),
            })
          } finally {
            setBusy(false)
            refreshSurface()
            void orchestration.refresh()
          }
        }, [refreshSurface])

        const createGoal = useCallback(async ({ text, artifactPath, complexity, needsIndependentVerify }) => {
          setBusy(true)
          setFeedback({ pending: true, text: 'đang tạo goal…' })
          try {
            const writes = artifactPath ? [{ path: artifactPath, content: text.slice(0, 4000) }] : undefined
            const res = await fetch('/axio-bridge/goal', {
              method: 'POST', cache: 'no-store', credentials: 'same-origin',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({
                text,
                parts: [{
                  name: `step-${Date.now().toString(36)}`, kind: 'analysis-dag', complexity,
                  ...(needsIndependentVerify ? { needsIndependentVerify: true } : {}),
                  spec: {
                    description: text.slice(0, 200),
                    ...(writes ? { writes } : {}),
                    ...(writes ? { verifyChecks: [{ type: 'file-exists', path: artifactPath }, { type: 'contains', path: artifactPath, text: text.slice(0, 60) }] } : {}),
                  },
                }],
              }),
            })
            const body = await res.json().catch(() => null)
            const ok = res.status === 202 && body?.ok === true
            setFeedback({
              ok,
              text: ok
                ? `✓ goal ${body.goalId} — ${body.tasks.length} task: ${body.tasks.map((t) => `${t.taskId}(${t.executor}, ${t.status})`).join(', ')}`
                : `✗ tạo goal thất bại HTTP ${res.status} — ${body?.error ?? 'không có lỗi trả về'}`,
            })
          } finally {
            setBusy(false)
            void orchestration.refresh()
          }
        }, [])

        const summary = data?.views?.board?.summary
        // Direct is the single-session assistant path, which the shell already
        // owns under the Conversation panel; Orchestrate is this workspace.
        // The switch states that split rather than duplicating a chat surface.
        // The switch is a self-consistent island: the host header keeps a light
        // surface in dark mode, so the unselected label inherited dark tokens
        // (white) over it and measured 1.05:1. Both states therefore state a
        // color that contrasts with this component's own surface, and the
        // container paints that surface from the same pair.
        const modeRow = h('div', {
          'data-axio-mode-switch': 'true', role: 'tablist', 'aria-label': 'Chế độ',
          style: {
            display: 'inline-flex', border: `1px solid ${BORDER}`, borderRadius: 6, overflow: 'hidden',
            background: 'var(--dsw-alias-bg-base, transparent)',
          },
        },
          [['direct', 'Direct'], ['orchestrate', 'Orchestrate']].map(([id, label]) => h('button', {
            type: 'button', key: id, role: 'tab', 'data-axio-mode': id, 'aria-selected': mode === id,
            onClick: () => setMode(id),
            style: {
              // Fixed pill pair, not theme tokens. In this host's dark scheme the
              // accent token resolves near-white, so a token-painted selected
              // pill became white text on a white fill (measured 1.05:1). Both
              // states therefore pin the fill and the foreground together, which
              // is legible in either scheme.
              border: mode === id ? '1px solid #0b5cad' : '1px solid #d5dae0',
              background: mode === id ? '#0b5cad' : '#eef1f5',
              color: mode === id ? '#ffffff' : '#1f2328',
              cursor: 'pointer',
              padding: '4px 12px', fontSize: TYPE.meta, fontWeight: mode === id ? 600 : 400,
            },
          }, label)))
        // flexShrink: 0 on the header and this row: the workspace is a fixed
        // height column, so a shrinkable row collapsed to zero height and the
        // tabs became unclickable while still being present in the DOM.
        const tabsRow = h('div', { 'data-axio-ws-tabs': 'true', role: 'tablist', style: { display: 'flex', gap: 2, borderBottom: `1px solid ${BORDER}`, padding: '0 16px', flexShrink: 0 } },
          WORKSPACE_TABS.map(([id, label]) => h('button', {
            type: 'button', key: id, role: 'tab', 'data-axio-ws-tab': id, 'aria-selected': tab === id,
            onClick: () => setTab(id),
            style: {
              border: 'none', borderBottom: `2px solid ${tab === id ? ACCENT : 'transparent'}`,
              background: 'transparent', color: tab === id ? 'inherit' : MUTED, cursor: 'pointer',
              padding: '8px 12px', fontSize: 13, fontWeight: tab === id ? 600 : 400,
            },
          }, label)))

        return h('div', { 'data-axio-workspace': 'true', style: { display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, color: 'inherit' } },
          h('header', { style: { padding: '16px 20px 10px', flexShrink: 0 } },
            h('div', { style: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' } },
              h('div', { style: { display: 'flex', alignItems: 'center', gap: 14 } },
                h('h1', { style: { fontSize: 20, fontWeight: 600, margin: 0 } }, 'AXIOREN'),
                modeRow),
              // Status pills rather than a run-on line: the same counts, but each
              // one is scannable and only the ones that carry signal are shown.
              h('div', { 'data-axio-ws-summary': 'true', style: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' } },
                [
                  ['goal', summary?.goals ?? 0, MUTED],
                  ['task', summary?.tasks ?? 0, MUTED],
                  ['đang chạy', summary?.active ?? 0, summary?.active ? OK : MUTED],
                  ['done', summary?.done ?? 0, summary?.done ? OK : MUTED],
                  ['blocked', summary?.blocked ?? 0, summary?.blocked ? BAD : MUTED],
                  ['failed', summary?.failed ?? 0, summary?.failed ? BAD : MUTED],
                ]
                  .filter(([, value, tone]) => value > 0 || tone === MUTED)
                  .map(([label, value, tone]) => h('span', {
                    key: label,
                    'data-axio-summary-pill': label,
                    style: {
                      fontSize: TYPE.meta, padding: '2px 9px', borderRadius: 999,
                      border: `1px solid ${BORDER}`, color: tone, whiteSpace: 'nowrap',
                    },
                  }, `${label} ${value}`)))),
            snapshot.error ? h('div', { role: 'alert', style: { color: BAD, fontSize: 12, marginTop: 6 } }, `bridge không đọc được: ${snapshot.error}`) : null),
          // Direct has no tab row of its own: the assistant surface is the
          // shell's Conversation panel, which the mode panel links to.
          mode === 'orchestrate' ? tabsRow : null,
          h('div', { style: { flex: 1, minHeight: 0, display: 'flex' } },
            h('div', { 'data-axio-ws-main': 'true', style: { flex: 1, minWidth: 0, overflow: 'auto', padding: '16px 20px 24px' } },
              feedback ? h('div', {
                'data-axio-command-feedback': feedback.pending ? 'pending' : feedback.ok ? 'ok' : 'error',
                role: 'status',
                style: { fontSize: 12, padding: '6px 10px', borderRadius: 6, marginBottom: 12, border: `1px solid ${feedback.pending ? BORDER : feedback.ok ? OK : BAD}`, color: feedback.pending ? MUTED : feedback.ok ? OK : BAD },
              }, feedback.text) : null,
              mode === 'direct' ? h(DirectModePanel, { onBackToConversation: openConversation }) : null,
              mode === 'orchestrate' && tab === 'work' ? h(GoalView, { busy, onCreateGoal: createGoal, lastAck: feedback }) : null,
              mode === 'orchestrate' && tab === 'board' ? h(BoardView, { data, onOpen: (id) => setDetailTask((prev) => prev === id ? null : id), detailTask, replaySeq: null, commands, stoppable, onCommand: runCommand, busy }) : null,
              mode === 'orchestrate' && tab === 'graph' ? h(GraphView, { data, onOpenNode: setDetailTask, detailTask, replaySeq: null }) : null,
              mode === 'orchestrate' && tab === 'review' ? h(ReviewWorkspace, { data, onOpen: setDetailTask, detailTask }) : null,
              mode === 'orchestrate' && tab === 'agents'
                ? h('div', null,
                    h(AgentsView, { data }),
                    h('div', { style: { marginTop: 18, paddingTop: 14, borderTop: `1px solid ${BORDER}` } },
                      h(MembersView, { data })))
                : null,
              mode === 'orchestrate' && tab === 'replay'
                ? h(ReplayView, { data, replaySeq, setReplaySeq, replayData, replayLoading })
                : null,
              mode === 'orchestrate' && tab === 'apps'
                ? h(AppsView, { data, commands, onCommand: runCommand, busy, writer: commandWriter })
                : null),
            h('aside', { 'data-axio-ws-inspector': 'true', style: { width: 380, flexShrink: 0, borderLeft: `1px solid ${BORDER}`, overflow: 'auto', padding: '16px' } },
              detailTaskObj
                ? h(TaskDetail, { task: detailTaskObj, replaySeq: null, onClose: () => setDetailTask(null) })
                : h(InspectorOverview, { data, commands, busy, onCommand: runCommand, onOpen: (id) => setDetailTask(id) }))),
        )
      }

      /**
       * Direct Mode: the single-session assistant path. The shell owns that
       * surface as the Conversation panel, so this states the split and offers
       * the way there instead of rendering a second, fake composer.
       */
      function DirectModePanel({ onBackToConversation }) {
        return h('div', { 'data-axio-direct': 'true', style: { padding: '24px 4px', maxWidth: 620 } },
          h('h2', { style: { fontSize: 16, fontWeight: 600, margin: '0 0 8px' } }, 'Direct'),
          h('p', { style: { fontSize: 13, color: MUTED, lineHeight: 1.6, margin: '0 0 14px' } },
            'Một session, một assistant: chat, model picker, tools và session. Đây là đường làm việc trực tiếp của AXIOREN và nó nằm ở panel Conversation của shell — cùng composer, cùng permission, cùng session log, không có bản sao thứ hai.'),
          h('p', { style: { fontSize: 13, color: MUTED, lineHeight: 1.6, margin: '0 0 18px' } },
            h('strong', { style: { color: 'inherit' } }, 'Orchestrate'),
            ' mới là nơi điều phối: goal, executor, board, graph, review và evidence — mọi mutation đi qua command API của bridge.'),
          h('button', {
            type: 'button',
            'data-axio-direct-open': 'true',
            onClick: onBackToConversation,
            style: {
              fontSize: 13, padding: '7px 14px', borderRadius: 6, cursor: 'pointer',
              border: `1px solid ${ACCENT}`, background: ACCENT, color: '#ffffff',
            },
          }, 'Mở Conversation'))
      }

      /**
       * What the inspector shows when no task is selected: the runtime's own
       * counts plus the most recent goals, so an idle workspace still orients
       * the operator instead of showing an empty column.
       */
      function InspectorOverview({ data, commands, busy, onCommand, onOpen }) {
        const board = data?.views?.board
        const goals = board?.goals ?? []
        const recent = [...goals].slice(-5).reverse()
        const canPause = commands?.has?.('dispatch.pause') === true
        const canResume = commands?.has?.('dispatch.resume') === true
        const metric = (label, value) => h('div', { style: { display: 'flex', justifyContent: 'space-between', padding: '3px 0' } },
          h('span', { style: { color: MUTED } }, label),
          h('span', { style: { fontWeight: 600 } }, String(value)))
        return h('div', { 'data-axio-inspector-overview': 'true' },
          h('h3', { style: { fontSize: TYPE.body, fontWeight: 600, margin: '0 0 8px' } }, 'Runtime'),
          h('div', { style: { fontSize: TYPE.meta, marginBottom: 14 } },
            metric('goal', board?.summary?.goals ?? 0),
            metric('task', board?.summary?.tasks ?? 0),
            metric('đang chạy', board?.summary?.active ?? 0),
            metric('done', board?.summary?.done ?? 0),
            metric('blocked', board?.summary?.blocked ?? 0),
            metric('failed', board?.summary?.failed ?? 0)),
          h('div', { style: { display: 'flex', gap: 6, marginBottom: 16 } },
            h('button', {
              type: 'button', 'data-axio-inspector-cmd': 'dispatch.pause', disabled: !canPause || busy,
              onClick: () => onCommand('dispatch.pause', {}),
              style: { fontSize: TYPE.meta, padding: '4px 10px', borderRadius: 6, cursor: canPause && !busy ? 'pointer' : 'not-allowed', border: `1px solid ${BORDER}`, background: 'transparent', color: 'inherit', opacity: canPause && !busy ? 1 : 0.5 },
            }, 'Pause dispatch'),
            h('button', {
              type: 'button', 'data-axio-inspector-cmd': 'dispatch.resume', disabled: !canResume || busy,
              onClick: () => onCommand('dispatch.resume', {}),
              style: { fontSize: TYPE.meta, padding: '4px 10px', borderRadius: 6, cursor: canResume && !busy ? 'pointer' : 'not-allowed', border: `1px solid ${BORDER}`, background: 'transparent', color: 'inherit', opacity: canResume && !busy ? 1 : 0.5 },
            }, 'Resume dispatch')),
          h('h3', { style: { fontSize: TYPE.body, fontWeight: 600, margin: '0 0 8px' } }, 'Goal gần đây'),
          recent.length === 0
            ? h('div', { style: { fontSize: TYPE.meta, color: MUTED } }, 'Chưa có goal nào. Mở tab Work để tạo goal đầu tiên.')
            : recent.map((goal) => h('button', {
                type: 'button', key: goal.goalId, 'data-axio-inspector-goal': goal.goalId,
                onClick: () => { const first = (goal.tasks ?? [])[0]; if (first) onOpen(first.taskId) },
                style: { display: 'block', width: '100%', textAlign: 'left', marginBottom: 6, cursor: 'pointer', border: `1px solid ${BORDER}`, borderRadius: 6, background: 'transparent', color: 'inherit', padding: '6px 8px', fontSize: TYPE.meta },
              },
                h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: 8 } },
                  h('span', null, String(goal.text ?? goal.goalId).slice(0, 40)),
                  h('span', { style: { color: goal.verdict === 'verified' ? OK : goal.verdict ? BAD : MUTED, fontWeight: 600 } },
                    goal.verdict ? (VERDICT_LABEL[goal.verdict] ?? goal.verdict) : 'đang chạy')),
                h('div', { style: { color: MUTED, marginTop: 2 } }, `${goal.tasks?.length ?? 0} task`))))
      }

      /** Review workspace: verdicts and evidence across every goal, at a glance. */
      function ReviewWorkspace({ data, onOpen, detailTask }) {
        const goals = data?.views?.board?.goals ?? []
        const decided = goals.filter((goal) => goal.verdict)
        return h('div', { 'data-axio-review': 'true' },
          h('div', { style: { fontSize: 12, color: MUTED, marginBottom: 10 } },
            `${decided.length}/${goals.length} goal có verdict · nguồn: ${data?.views?.board?.source ?? UNKNOWN}`),
          goals.length === 0 ? h('div', { style: { color: MUTED, fontSize: 13 } }, 'chưa có goal nào để review') : null,
          goals.map((goal) => h('div', {
            key: goal.goalId, 'data-axio-review-goal': goal.goalId,
            style: { border: `1px solid ${BORDER}`, borderRadius: 8, padding: '10px 12px', marginBottom: 8 },
          },
            h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 } },
              h('span', { style: { fontSize: 13, fontWeight: 600 } }, String(goal.text ?? goal.goalId).slice(0, 80)),
              goal.verdict
                ? h('span', { 'data-axio-review-verdict': goal.verdict, style: { fontSize: TYPE.meta, fontWeight: 700, letterSpacing: 0.4, color: goal.verdict === 'verified' ? OK : BAD } }, VERDICT_LABEL[goal.verdict] ?? goal.verdict)
                : h('span', { style: { fontSize: TYPE.meta, color: MUTED } }, 'chưa có verdict')),
            h('div', { style: { fontSize: TYPE.meta, color: MUTED, marginTop: 4 } }, goal.goalId),
            (goal.tasks ?? []).map((task) => h('button', {
              type: 'button', key: task.taskId, 'data-axio-review-task': task.taskId,
              onClick: () => onOpen(task.taskId),
              style: {
                display: 'block', width: '100%', textAlign: 'left', marginTop: 6, cursor: 'pointer',
                border: `1px solid ${task.taskId === detailTask ? ACCENT : BORDER}`, borderRadius: 6,
                background: 'transparent', color: 'inherit', padding: '6px 8px', fontSize: 12,
              },
            },
              h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: 8 } },
                h('span', null, task.name ?? task.taskId),
                h('span', { style: { color: STATUS_COLOR[task.status] ?? MUTED, fontWeight: 600 } }, STATUS_LABEL[task.status] ?? task.status)),
              h('div', { style: { fontSize: TYPE.meta, color: MUTED, marginTop: 2 } },
                `verify: ${task.verify?.source ?? UNKNOWN} → ${task.verify?.passed === true ? 'PASS' : task.verify?.passed === false ? 'FAIL' : UNKNOWN}`
                + (task.review?.verdict ? ` · review: ${task.review.verdict}` : ''))))))
        )
      }

      /** Compact sidebar status: what the workspace is doing, nothing more. */
      function WorkspaceStatusStrip({ useOrchestration }) {
        const snapshot = useOrchestration((s) => s)
        useEffect(() => { orchestration.start(); return () => orchestration.stop() }, [])
        const summary = snapshot.data?.views?.board?.summary
        const running = summary?.active ?? 0
        const blocked = summary?.blocked ?? 0
        const state = snapshot.error ? 'mất kết nối' : running > 0 ? `${running} đang chạy` : blocked > 0 ? `${blocked} blocked` : 'rảnh'
        return h('div', {
          'data-axio-status-strip': 'true',
          title: 'AXIOREN workspace — mở từ thanh điều hướng bên trên',
          style: { display: 'flex', alignItems: 'center', gap: 6, padding: '6px 10px', fontSize: 12, color: MUTED },
        },
          h('span', {
            'aria-hidden': 'true',
            style: { width: 7, height: 7, borderRadius: '50%', background: snapshot.error ? BAD : running > 0 ? ACCENT : blocked > 0 ? BAD : OK },
          }),
          h('span', null, `AXIOREN · ${state}`),
          h('span', { style: { marginLeft: 'auto', color: MUTED } }, `${summary?.tasks ?? 0} task`))
      }

      /** The AXIOREN mark: the shell's brand slot occupant. */
      function AxioBrandMark({ size }) {
        return h('span', {
          'data-axio-brand-mark': 'true',
          'aria-hidden': 'true',
          style: {
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            width: size, height: size, borderRadius: Math.round(size * 0.28),
            background: '#0b5cad', color: '#ffffff',
            fontSize: Math.round(size * 0.62), fontWeight: 700, lineHeight: 1,
          },
        }, 'A')
      }

      /**
       * The AXIOREN brand name. The shell's default names the DSH build, which
       * is the runtime this deployment uses rather than the product, so the
       * product claims its own name here through the slot the shell declares for
       * exactly this replacement.
       */
      function AxioBrandName() {
        return h('span', {
          'data-axio-brand-name': 'true',
          style: { fontSize: 13, fontWeight: 600, letterSpacing: 0.2 },
        }, 'AXIOREN')
      }

      /** Sidebar panel icon: the AXIOREN mark in the panel list. */
      function WorkspacePanelIcon({ size, active }) {
        return h('span', {
          'data-axio-panel-icon': 'true',
          'aria-hidden': 'true',
          style: {
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            width: size, height: size, fontSize: Math.round(size * 0.72), fontWeight: 700,
            letterSpacing: -0.5, color: active ? ACCENT : 'inherit',
          },
        }, 'A')
      }

      function apply(ctx) {
        // Full-width workspace in the main area: `main` is a root-scoped keyed
        // slot, so this key owns the whole central column instead of a sidebar
        // corner. Navigation is a separate registration in `sidebar.panellist`
        // whose list id must equal this main panel key.
        // Direct Mode hands back to the shell's own Conversation panel through
        // the layout service; a null selection is that panel by contract.
        const openConversation = () => {
          const layout = ctx.get('layout')
          if (layout === undefined) return
          try { layout.selectPanel(null) } catch (error) { ctx.logger?.warn?.(`AXIOREN: could not open Conversation: ${String(error)}`) }
        }
        ctx.slots.inject('main', () => ctx.slots.register(
          { name: 'main', key: 'axio-workspace', inject: () => ({ hooks: { orchestration }, openConversation }) },
          WorkspacePanel,
        ))
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register(
          { name: 'sidebar.panellist', id: 'axio-workspace', order: 20, label: 'AXIOREN' },
          WorkspacePanelIcon,
        ))
        // Product branding through the slots the shell declares for replacement:
        // the default names the DSH build, which is the runtime, not the product.
        ctx.slots.inject('sidebar.brand.mark', () => ctx.slots.register(
          { name: 'sidebar.brand.mark' },
          AxioBrandMark,
        ))
        ctx.slots.inject('sidebar.brand.name', () => ctx.slots.register(
          { name: 'sidebar.brand.name' },
          AxioBrandName,
        ))
        // The sidebar keeps only a compact status strip: the workspace itself
        // lives in the main area, and the panel list already navigates there, so
        // a second full panel here would be a duplicate entry point.
        ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
          name: 'sidebar.footer.action',
          id: 'axio-workspace-status',
          order: 50,
          inject: () => ({ hooks: { orchestration } }),
        }, WorkspaceStatusStrip))
      }

      return { apply, inject: ['slots'] }
    },
  })
})(typeof window !== 'undefined' ? window : globalThis)
