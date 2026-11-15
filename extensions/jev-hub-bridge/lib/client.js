/**
 * jev-hub-bridge client bundle — UI slot `sidebar.footer.action` (DSH web).
 *
 * Viết tay ở lazy-CJS factory format (window.__ModuleLoader__.load) theo
 * hợp đồng packages/client/modules — PoC GATE 1 không cần pipeline build.
 * Panel poll projection của bridge (HTTP riêng của plugin, CORS allow) và
 * hiển thị trạng thái THẬT của goal → 2 task: Interrupted → Recovering →
 * Verifying → Done/Blocked (không tự suy/số liệu nào — luật §5.1).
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
      const { createElement: h, useEffect, useMemo, useState } = React
      const { createSnapshotStore } = require('@deepseek-ai/dsh-client-store')

      const STATUS_ORDER = ['accepted', 'running', 'interrupted', 'recovering', 'verifying', 'done', 'blocked', 'failed', 'cancelled']
      const STATUS_LABEL = {
        accepted: 'Accepted',
        running: 'Đang chạy',
        interrupted: 'Interrupted',
        recovering: 'Recovering',
        verifying: 'Verifying',
        done: 'Done',
        blocked: 'Blocked',
        failed: 'Rejected',
        cancelled: 'Cancelled',
      }
      const DOT = {
        accepted: 'idle', running: 'ongoing', interrupted: 'error', recovering: 'warning',
        verifying: 'ongoing', done: 'done', blocked: 'error', failed: 'error', cancelled: 'idle',
      }
      const VERDICT_LABEL = { verified: 'VERIFIED', rejected: 'REJECTED', blocked: 'BLOCKED' }
      const EXECUTOR_LABEL = { 'hub-orchestrator': 'Hub orchestrator', 'dsh-agent-loop': 'DSH agent-loop' }

      function statusRank(status) {
        const i = STATUS_ORDER.indexOf(status)
        return i < 0 ? 99 : i
      }

      /** Store + poll projection của bridge. */
      function createProjectionStore(port) {
        const store = createSnapshotStore({ ok: false, goals: [], tasks: [], eventSeq: 0, error: null })
        let timer = null
        const poll = async () => {
          try {
            const res = await fetch(`http://127.0.0.1:${port}/projection`, { cache: 'no-store' })
            const body = await res.json()
            store.update((draft) => {
              draft.ok = body.ok === true
              draft.goals = body.goals ?? []
              draft.tasks = body.tasks ?? []
              draft.eventSeq = body.eventSeq ?? 0
              draft.error = null
            })
          } catch (error) {
            store.update((draft) => { draft.error = String(error) })
          }
        }
        return {
          getSnapshot: store.getSnapshot,
          subscribe: store.subscribe,
          start() { if (timer === null) { void poll(); timer = setInterval(() => { void poll() }, 2000) } },
          stop() { if (timer !== null) { clearInterval(timer); timer = null } },
        }
      }

      function detectBridgePort() {
        // Port bridge được server chèn vào trang qua meta? — PoC: đọc từ
        // query ?axio-bridge=<port> hoặc localStorage, mặc định 19614.
        try {
          const q = new URLSearchParams(global.location?.search ?? '').get('axio-bridge')
          if (q) return Number(q)
          const saved = global.localStorage?.getItem('axio-bridge-port')
          if (saved) return Number(saved)
        } catch { /* không đọc được */ }
        return 19614
      }

      const port = detectBridgePort()
      const projection = createProjectionStore(port)

      function StatusChip({ status }) {
        const p = require('@deepseek-ai/dsh-client-ui-primitives')
        return h('span', { style: chipStyle(status) },
          h(p.StateDot, { state: DOT[status] ?? 'idle', size: 8 }),
          h('span', { style: { marginLeft: 5 } }, STATUS_LABEL[status] ?? status))
      }

      function chipStyle(status) {
        const colors = {
          done: '#1a7f37', running: '#0969da', verifying: '#0969da',
          interrupted: '#9a3412', recovering: '#9a6700', blocked: '#cf222e',
          failed: '#cf222e', accepted: '#57606a', cancelled: '#57606a',
        }
        return {
          display: 'inline-flex', alignItems: 'center', padding: '1px 8px', borderRadius: 10,
          fontSize: 11, color: colors[status] ?? '#57606a',
          background: `color-mix(in srgb, ${colors[status] ?? '#57606a'} 12%, transparent)`,
        }
      }

      function TaskRow({ task }) {
        const effects = task.sideEffects ?? []
        const artifactFiles = task.artifact?.files ?? []
        const review = task.hub?.verifyEvidence?.review ?? null
        const hubVerification = task.hub?.verifyEvidence?.verification ?? null
        const perm = task.permission ?? null
        return h('div', {
          'data-axio-task': task.taskId,
          'data-axio-status': task.status,
          'data-axio-executor': task.executor ?? 'none',
          style: { border: '1px solid var(--dsh-border, #d0d7de)', borderRadius: 8, padding: '6px 8px', marginBottom: 6 },
        },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline' } },
            h('span', { style: { fontWeight: 600, fontSize: 12 } }, `${task.name ?? task.taskId}`),
            h(StatusChip, { status: task.status })),
          h('div', { style: { fontSize: 11, color: 'var(--dsh-text-muted, #57606a)', marginTop: 2 } },
            `${EXECUTOR_LABEL[task.executor] ?? task.executor ?? '—'} · attempt ${task.attempts ?? 0}/${task.maxAttempts ?? '?'}`),
          task.statusReason
            ? h('div', { style: { fontSize: 11, marginTop: 2, color: 'var(--dsh-text-muted, #57606a)' } }, String(task.statusReason).slice(0, 160))
            : null,
          // VERIFY EVIDENCE (GATE 2 mục 8): nguồn verify + reviewer + blockers.
          task.verify?.source
            ? h('div', {
                'data-axio-verify-source': task.verify.source,
                style: { fontSize: 11, marginTop: 2 },
              },
              `verify: ${task.verify.source} → ${task.verify.passed === true ? 'PASS' : task.verify.passed === false ? 'FAIL' : '?'}`,
              hubVerification ? ` · verify.js: ${hubVerification.passed === true ? 'đạt' : 'chưa đạt'}` : '',
              review ? ` · reviewer: ${review.approved === true ? 'duyệt' : 'yêu cầu chỉnh sửa'}${Array.isArray(review.findings) && review.findings.length ? ` (${review.findings.length} blocker)` : ''}${review.by ? ` [${review.by}]` : ''}` : '')
            : null,
          // REVIEW ĐỘC LẬP Task B (GATE 2.1 P1): reviewer deterministic diff-aware —
          // verdict + số repair đã dùng trong ngân sách (REJECT → repair → PASS).
          task.review
            ? h('div', {
                'data-axio-review': task.review.verdict ?? 'unknown',
                style: { fontSize: 11, marginTop: 2, color: task.review.verdict === 'approved' ? 'var(--dsh-text-muted, #57606a)' : '#cf222e' },
              },
              `review: ${task.review.verdict} [${task.review.reviewer ?? 'n/a'}]`
                + ` · repair ${task.review.repairs ?? 0}/${task.review.maxRepairs ?? '?'}`
                + ((task.review.blockers ?? []).length ? ` · blockers: ${(task.review.blockers ?? []).map((b) => b.code).join(', ')}` : ''))
            : null,
          // PERMISSION EVIDENCE (GATE 2 mục 7): ranh giới ghi chặn side effect.
          perm
            ? h('div', {
                'data-axio-permission': perm.decision,
                style: { fontSize: 11, marginTop: 2, color: perm.decision === 'allow' ? 'var(--dsh-text-muted, #57606a)' : '#cf222e' },
              },
              `permission: ${perm.decision} (mode=${perm.mode}) — side effect bị chặn: ${(perm.violations ?? []).map((v) => v.path).join(', ') || 'n/a'}`)
            : null,
          task.verdict ? h('div', { style: { fontSize: 11, marginTop: 2 } }, `verdict: ${task.verdict}`) : null,
          task.budget?.tokensUnknown
            ? h('div', { style: { fontSize: 11, marginTop: 2 } }, 'budget: tokens unknown (không bịa số)')
            : (task.budget?.usedTokens != null ? h('div', { style: { fontSize: 11, marginTop: 2 } }, `tokens used: ${task.budget.usedTokens}`) : null),
          effects.length > 0 ? h('div', { style: { fontSize: 11, marginTop: 2 } },
            effects.map((w) => `${w.path}${w.acknowledgedAt ? ' ✓ack' : ' ⧗chưa-ack'}${w.reconciledFrom ? ` (reconciled: ${w.reconciledFrom})` : ''}`).join(' · ')) : null,
          // DIFF EVIDENCE (GATE 2 điều kiện 2): diff thật, không chỉ hash.
          artifactFiles.length > 0
            ? h('div', { style: { fontSize: 11, marginTop: 3 } },
                artifactFiles.map((f) => h('details', { key: f.path, 'data-axio-diff': f.path, style: { marginTop: 2 } },
                  h('summary', { style: { cursor: 'pointer', color: 'var(--dsh-text-muted, #57606a)' } },
                    `diff ${f.path}${f.sizeBytes != null ? ` · ${f.sizeBytes}B` : ''} · ${f.diff?.source ?? 'không có diff'}`),
                  f.diff?.text
                    ? h('pre', { style: { fontSize: 10, background: 'color-mix(in srgb, var(--dsh-text-muted, #57606a) 8%, transparent)', padding: '4px 6px', borderRadius: 6, overflow: 'auto', maxHeight: 140, whiteSpace: 'pre-wrap', margin: '3px 0 0' } },
                        String(f.diff.text).slice(0, 800) + (f.diff.truncated ? '\n… (đã cắt — xem evidence JSON)' : ''))
                    : h('div', { style: { color: 'var(--dsh-text-muted, #57606a)', marginTop: 2 } }, f.diff?.reason ?? 'không có nội dung diff'))))
            : null,
        )
      }

      function AxioPanel({ wide, useProjection }) {
        const snapshot = useProjection((s) => s)
        const [open, setOpen] = useState(false)
        const goals = snapshot.goals ?? []
        const tasks = snapshot.tasks ?? []
        const active = goals.filter((g) => g.verdict == null)
        const settled = goals.filter((g) => g.verdict != null)
        const count = tasks.filter((t) => !['done', 'blocked', 'failed', 'cancelled'].includes(t.status)).length
        const byGoal = useMemo(() => {
          const map = new Map()
          for (const t of tasks) {
            if (!map.has(t.goalId)) map.set(t.goalId, [])
            map.get(t.goalId).push(t)
          }
          for (const list of map.values()) list.sort((a, b) => statusRank(a.status) - statusRank(b.status))
          return map
        }, [tasks])

        useEffect(() => { projection.start(); return () => projection.stop() }, [])

        if (!wide) {
          return h('div', { 'data-axio-panel': 'rail' },
            h('button', { type: 'button', 'data-axio-badge': count, onClick: () => setOpen((v) => !v), style: { width: '100%', padding: '6px 0' } }, `A${count}`))
        }
        return h('div', { 'data-axio-panel': 'wide', style: { padding: '4px 12px 8px' } },
          h('button', {
            type: 'button',
            'data-axio-badge': count,
            'aria-expanded': open,
            onClick: () => setOpen((v) => !v),
            style: {
              width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              fontSize: 12, padding: '5px 8px', borderRadius: 6,
              border: '1px solid var(--dsh-border, #d0d7de)', background: 'transparent', cursor: 'pointer',
            },
          },
            h('span', null, `AXIOREN goals (${goals.length})`),
            h('span', null, count > 0 ? `${count} đang chạy` : 'rảnh')),
          open && h('div', { 'data-axio-panel-body': true, style: { marginTop: 6, maxHeight: 320, overflow: 'auto', fontSize: 12 } },
            snapshot.error ? h('div', { role: 'alert', style: { color: '#cf222e' } }, `bridge không đọc được: ${snapshot.error}`) : null,
            goals.length === 0 && !snapshot.error ? h('div', { style: { color: 'var(--dsh-text-muted, #57606a)' } }, 'chưa có goal nào') : null,
            [...active, ...settled].map((goal) => h('div', { key: goal.goalId, 'data-axio-goal': goal.goalId, style: { marginBottom: 10 } },
              h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 } },
                h('span', { style: { fontWeight: 600 } }, String(goal.text ?? goal.goalId).slice(0, 46)),
                goal.verdict ? h('span', { 'data-axio-verdict': goal.verdict, style: { fontSize: 10, fontWeight: 700, letterSpacing: 0.4, color: goal.verdict === 'verified' ? '#1a7f37' : '#cf222e' } }, VERDICT_LABEL[goal.verdict] ?? goal.verdict) : null),
              h('div', { style: { fontSize: 10, color: 'var(--dsh-text-muted, #57606a)' } }, `${goal.goalId} · eventSeq ${snapshot.eventSeq}`),
              h('div', { style: { marginTop: 4 } }, (byGoal.get(goal.goalId) ?? []).map((t) => h(TaskRow, { key: t.taskId, task: t }))))))
        )
      }

      function apply(ctx) {
        ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
          name: 'sidebar.footer.action',
          id: 'axio-goal-panel',
          order: 50,
          inject: () => ({ hooks: { projection } }),
        }, AxioPanel))
      }

      return { apply, inject: ['slots'] }
    },
  })
})(typeof window !== 'undefined' ? window : globalThis)
