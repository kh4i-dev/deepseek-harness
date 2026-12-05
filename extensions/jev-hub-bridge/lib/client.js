/**
 * jev-hub-bridge client bundle — the AXIOREN Orchestrate workspace (DSH web).
 *
 * GATE 3 (JEV-R-006) — AXIOREN Orchestration Workspace: tabs
 * Work · Board · Graph · Review · Agents · Replay · Apps.
 *
 * MỘT NGUỒN (AGENTS §5.1): panel poll MỘT endpoint `/orchestration` của bridge;
 * toàn bộ view (board/members/graph/agents) dựng sẵn server-side trong
 * src/orchestration-views.js — UI CHỈ hiển thị, KHÔNG tự đếm/tự suy lại.
 * Graph Replay = `/orchestration?seq=N` — dựng lại trạng thái TẠI seq bằng
 * foldEvents (đọc-thuần), KHÔNG thực thi lại side effect.
 * Dữ liệu thiếu ⇒ hiển thị UNKNOWN (luật §2) — không suy diễn, không rỗng im lặng.
 *
 * Ghi tay ở lazy-CJS factory format (window.__ModuleLoader__.load) theo hợp
 * đồng packages/client/modules — React 18 qua require, KHÔNG dependency mới,
 * KHÔNG framework thứ hai.
 *
 * DESIGN SYSTEM — "Modern Minimal Productivity Workspace" (see
 * audit/ui-redesign/design-system.md). The workspace owns no color of its own:
 * every value is a theme alias, and every state tone has a separate MARK color
 * (graphics, 3:1) and INK color (text, 4.5:1) because the theme's state aliases
 * are tuned for marks — green-500 on white measures 2.28:1 and fails AA as
 * text. The ink tone mixes the state hue toward the theme's own primary ink,
 * so light and dark stay correct without a second palette.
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
      const { createElement: h, useCallback, useEffect, useMemo, useRef, useState } = React
      const { createSnapshotStore } = require('@deepseek-ai/dsh-client-store')

      const UNKNOWN = 'UNKNOWN'
      /** Compact byte count for telemetry rows (Inspector Worker I/O). */
      const fmtBytes = (value) => {
        const n = Number(value ?? 0)
        if (!Number.isFinite(n) || n <= 0) return '0 B'
        if (n < 1024) return `${n} B`
        if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KiB`
        return `${(n / (1024 * 1024)).toFixed(1)} MiB`
      }
      // Theme-aware roles, declared before every table that reads them: these
      // are consts, so a reference above this point is a temporal-dead-zone
      // ReferenceError that takes the whole plugin half down. The host publishes
      // the tokens for both schemes, which is what keeps dark mode readable
      // (pinned light-theme literals measured 2.85:1 on dark). The fallbacks are
      // light-scheme values and only apply outside a themed host.
      const MUTED = 'var(--dsw-alias-label-secondary, var(--dsh-text-muted, #57606a))'
      const BORDER = 'var(--dsw-alias-border-l4, var(--dsh-border, #d0d7de))'
      const ACCENT = 'var(--dsw-alias-link, var(--dsw-alias-link, #0969da))'
      const OK = 'var(--dsw-alias-state-success-primary, #1a7f37)'
      const BAD = 'var(--dsw-alias-state-error-primary, #cf222e)'
      const WARN = 'var(--dsw-alias-state-warn-label, #9a6700)'
      // One type scale for every AXIOREN surface. The workspace is the primary
      // reading surface, so its smallest step is 12px: 10px body text was the
      // clearest complaint about the first render.
      const TYPE = { title: 20, heading: 16, body: 13, meta: 12, micro: 12 }
      const STATUS_ORDER = ['accepted', 'running', 'interrupted', 'recovering', 'verifying', 'done', 'merge_conflict', 'blocked', 'failed', 'cancelled']
      const STATUS_LABEL = {
        accepted: 'Accepted', running: 'Running', interrupted: 'Interrupted', recovering: 'Recovering',
        verifying: 'Verifying', done: 'Done', merge_conflict: 'Merge conflict', blocked: 'Blocked', failed: 'Rejected', cancelled: 'Cancelled',
      }
      const DOT = {
        accepted: 'idle', running: 'ongoing', interrupted: 'error', recovering: 'warning',
        verifying: 'ongoing', done: 'done', merge_conflict: 'error', blocked: 'error', failed: 'error', cancelled: 'idle',
      }
      // Tone is a design-system value, not a color: the stylesheet owns the
      // mark/ink pair for every tone so no view can invent a color again.
      const STATUS_TONE = {
        done: 'ok', running: 'accent', verifying: 'accent', interrupted: 'warn',
        recovering: 'warn', merge_conflict: 'bad', blocked: 'bad', failed: 'bad', accepted: 'muted', cancelled: 'muted',
      }
      const VERDICT_LABEL = { verified: 'VERIFIED', rejected: 'REJECTED', blocked: 'BLOCKED' }
      const VERDICT_TONE = { verified: 'ok', rejected: 'bad', blocked: 'warn' }
      const EDGE_STYLE = {
        delegation: { stroke: 'accent', dash: null },
        dependency: { stroke: 'warn', dash: '5,4' },
        review: { stroke: 'warn', dash: '2,3' },
        recovery: { stroke: 'bad', dash: null },
        artifact: { stroke: 'muted', dash: '1,3' },
      }
      const EXECUTOR_LABEL = {
        'dsh-agent-loop': 'DSH agent-loop',
        'axio-dispatcher': 'Universal dispatcher',
        'claude-code': 'Claude Code CLI',
        codex: 'Codex CLI',
        opencode: 'OpenCode CLI',
        'gemini-cli': 'Gemini CLI',
        dispatcher: 'Dispatcher',
      }
      // Short executor name shown in the card head; adapter/runtime is surfaced
      // only in details so the row stays compact.
      const EX_SHORT_NAME = {
        'dsh-agent-loop': 'DSH loop',
        'axio-dispatcher': 'Dispatcher',
        'claude-code': 'Claude Code',
        codex: 'Codex',
        opencode: 'OpenCode',
        'gemini-cli': 'Gemini CLI',
      }
      // Availability derived by orchestration-views — single source of truth (§2 rule).
      const AVAILABILITY_LABEL = { UNSUPPORTED: 'UNSUPPORTED', UNKNOWN: 'UNKNOWN', OFFLINE: 'OFFLINE', HEALTHY: 'HEALTHY' }
      const AVAILABILITY_TONE = { UNSUPPORTED: 'bad', UNKNOWN: 'warn', OFFLINE: 'bad', HEALTHY: 'ok' }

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
        // P1 live sync (master goal 2026-11-22): CÙNG transport HTTP hiện có,
        // không WebSocket thứ hai. Vòng lặp: (1) head-check rẻ qua
        // `/events?since=<headSeq>` — rỗng ⇒ không làm gì (idle không tốn gì);
        // (2) có event mới ⇒ fetch full projection (server là projection owner)
        // và thay snapshot. Gap (head nhảy qua headSeq+1) ⇒ full refetch là
        // reconciliation an toàn. Mất kết nối: GIỮ last-good data, hiển thị
        // reconnecting/disconnected trung thực, backoff 1s→10s.
        const store = createSnapshotStore({ ok: false, data: null, error: null, peerAuthRequired: false, connection: 'connecting', headSeq: 0 })
        let consumers = 0
        let pending = null
        let stopped = true
        let headSeq = 0
        let failures = 0
        let backoffMs = 0
        let hasSnapshot = false
        const authError = (res) => {
          store.update((draft) => {
            draft.ok = false
            draft.data = null
            draft.error = `same-origin bridge ${res.status} — an authenticated DSH session is required (Peer)`
            draft.peerAuthRequired = true
            draft.connection = 'disconnected'
          })
        }
        const applySnapshot = (body) => {
          headSeq = Math.max(headSeq, Number(body.headSeq ?? body.eventSeq ?? 0))
          hasSnapshot = true
          store.update((draft) => {
            draft.ok = true
            draft.data = body
            draft.error = null
            draft.peerAuthRequired = false
            draft.connection = 'connected'
          })
        }
        const fetchProjection = async () => {
          // Timeout 8s: một fetch treo không được phép kẹt vòng sync (pending
          // dedupe sẽ chờ vĩnh viễn) — reject ⇒ backoff ⇒ retry.
          const res = await fetch('/axio-bridge/orchestration', { cache: 'no-store', credentials: 'same-origin', signal: AbortSignal.timeout(8000) })
          if (res.status === 401 || res.status === 403) { authError(res); return }
          if (!res.ok) throw new Error(`HTTP ${res.status}`)
          const body = await res.json()
          if (body.ok !== true) throw new Error(body.error ?? 'Orchestration data is not ready yet')
          applySnapshot(body)
        }
        const poll = async () => {
          try {
            const res = await fetch(`/axio-bridge/events?since=${headSeq}`, { cache: 'no-store', credentials: 'same-origin', signal: AbortSignal.timeout(8000) })
            if (res.status === 401 || res.status === 403) { authError(res); return }
            if (!res.ok) throw new Error(`HTTP ${res.status}`)
            const body = await res.json()
            if (body.ok !== true) throw new Error(body.error ?? 'events endpoint is not ready yet')
            failures = 0
            backoffMs = 0
            const fresh = Array.isArray(body.events) ? body.events : []
            const head = Number(body.headSeq ?? fresh.at(-1)?.seq ?? headSeq)
            // Idle chỉ khi ĐÃ có snapshot: journal rỗng lúc boot vẫn phải fetch
            // projection MỘT lần (views + writer + surface), nếu không UI kẹt
            // không có dữ liệu và nút tạo goal không bao giờ enable.
            if (fresh.length === 0 && head === headSeq && hasSnapshot) {
              store.update((draft) => { draft.connection = draft.ok ? 'connected' : draft.connection })
              return
            }
            // Gap (event đầu trả về vượt headSeq+1) hoặc đơn giản là có event
            // mới ⇒ snapshot thay thế toàn phần — server là projection owner,
            // client không tự fold (tránh hai nguồn projection).
            await fetchProjection()
          } catch (error) {
            failures += 1
            backoffMs = failures >= 3 ? Math.min(backoffMs ? backoffMs * 2 : 4000, 10000) : 1000
            store.update((draft) => {
              // Giữ last-good data — chỉ trạng thái kết nối và lỗi thay đổi.
              draft.connection = failures >= 3 ? 'disconnected' : 'reconnecting'
              draft.error = String(error)
            })
          }
        }
        const tick = () => { pending ??= poll().finally(() => { pending = null }) }
        const loop = async () => {
          while (!stopped) {
            tick()
            await new Promise((resolve) => setTimeout(resolve, backoffMs || 2000))
          }
        }
        const refresh = () => tick()
        return {
          getSnapshot: store.getSnapshot,
          subscribe: store.subscribe,
          refresh,
          start() {
            if (++consumers !== 1) return
            stopped = false
            void loop()
          },
          stop() {
            if (--consumers !== 0) return
            stopped = true
          },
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
            if (res.status === 401 || res.status === 403) return { available: false, reason: `peer auth ${res.status} — an authenticated DSH session is required`, commands: [] }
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

      /* ---------------- design system: stylesheet ---------------- */

      // The whole workspace is one tokenized sheet. Views carry meaning through
      // data attributes; the sheet owns every measurement, so no view can
      // reintroduce a bespoke size, radius, or color.
      const WORKSPACE_CSS = `
/* AXIOREN workspace — "Quiet Workspace" design system.
   Flat surfaces, hairline edges, DSW alias tokens only: the host theme owns
   light/dark; this sheet owns layout, geometry, and the component set. */
[data-axio-workspace] {
  /* Theme aliases: the workspace never defines a color of its own. */
  --axio-bg: var(--dsw-alias-bg-base);
  --axio-card: var(--dsw-alias-bg-layer-1);
  --axio-sunken: var(--dsw-alias-bg-layer-2);
  --axio-ink: var(--dsw-alias-label-primary);
  --axio-ink-2: var(--dsw-alias-label-secondary);
  --axio-line: var(--dsw-alias-border-l2);
  --axio-line-soft: var(--dsw-alias-border-l1);
  --axio-line-strong: var(--dsw-alias-border-l4);
  --axio-accent: var(--dsw-alias-link);
  --axio-on-accent: var(--dsw-alias-label-primary-foreground);
  --axio-wash: color-mix(in srgb, var(--axio-ink) 5%, transparent);
  --axio-hover: var(--dsw-alias-interactive-bg-hover);

  /* Dark mode contrast boost: secondary text and subtle elements need more contrast in dark mode.
     The DSW aliases provide base tokens, but dark mode secondary text often falls below 4.5:1. */
  @media (prefers-color-scheme: dark) {
    --axio-ink-2: color-mix(in srgb, var(--dsw-alias-label-primary) 70%, var(--dsw-alias-bg-base));
    --axio-line: var(--dsw-alias-border-l3);
    --axio-line-soft: var(--dsw-alias-border-l2);
  }

  /* State tones: MARK paints graphics (3:1), INK paints text (4.5:1).
     The theme's state aliases are mark colors — green-500 measures 2.28:1 on
     white — so the ink tone mixes the hue toward the theme's own primary ink
     and stays correct in both schemes without a second palette. */
  --axio-ok-mark: var(--dsw-alias-state-success-primary);
  --axio-ok-ink: color-mix(in srgb, var(--dsw-alias-state-success-primary) 60%, var(--dsw-alias-label-primary));
  --axio-warn-mark: var(--dsw-alias-state-warn-label);
  --axio-warn-ink: color-mix(in srgb, var(--dsw-alias-state-warn-label) 60%, var(--dsw-alias-label-primary));
  --axio-bad-mark: var(--dsw-alias-state-error-primary);
  --axio-bad-ink: color-mix(in srgb, var(--dsw-alias-state-error-primary) 72%, var(--dsw-alias-label-primary));
  --axio-accent-mark: var(--dsw-alias-link);
  --axio-accent-ink: color-mix(in srgb, var(--dsw-alias-link) 60%, var(--dsw-alias-label-primary));

  --axio-r-ctl: var(--dsw-radius-sm);
  --axio-r-field: var(--dsw-radius-md);
  --axio-r-card: var(--dsw-radius-lg);
  --axio-inset: clamp(16px, 4cqi, 40px);
  --axio-measure: 68ch;

  container-type: inline-size;
  box-sizing: border-box;
  min-height: 100%;
  padding-block-end: 56px;
  padding-top: var(--dsh-frame-top-clearance, 0px);
  background: var(--axio-bg);
  color: var(--axio-ink);
  font-size: 13px;
  line-height: 1.5;
}
[data-axio-workspace] *,
[data-axio-workspace] *::before,
[data-axio-workspace] *::after { box-sizing: border-box; }

[data-axio-ws-header], [data-axio-ws-summary], [data-axio-ws-tabs],
[data-axio-ws-body], [data-axio-runtime-error] {
  max-width: 1440px;
  margin-inline: auto;
  padding-inline: var(--axio-inset);
}

/* Chrome: the toolbar, the metric rail, and the tab row travel together and
   stay reachable while a long board scrolls under them. */
[data-axio-ws-chrome] {
  position: sticky;
  top: var(--dsh-frame-top-clearance, 0px);
  z-index: 3;
  background: var(--axio-bg);
  border-bottom: 1px solid var(--axio-line-soft);
}

/* Compact toolbar: title, runtime state, and the header actions. */
[data-axio-ws-header] {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px 16px;
  padding-block: 16px 10px;
}
[data-axio-ws-header] > div:first-child {
  display: flex;
  align-items: baseline;
  gap: 12px;
  min-width: 0;
}
[data-axio-ws-header] h1 {
  margin: 0;
  font-size: 20px;
  font-weight: 500;
  letter-spacing: -0.01em;
  line-height: 1.2;
}
[data-axio-runtime-state] {
  margin: 0;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--axio-ink-2);
}
[data-axio-runtime-state]::before {
  content: '';
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: var(--axio-ink-2);
}
[data-axio-runtime-state='ready'] { color: var(--axio-ok-ink); }
[data-axio-runtime-state='ready']::before { background: var(--axio-ok-mark); }
[data-axio-runtime-state='offline'] { color: var(--axio-bad-ink); }
[data-axio-runtime-state='offline']::before { background: var(--axio-bad-mark); }
[data-sidebar-drawer] [data-axio-ws-header] {
  padding-block-start: max(12px, calc(52px - var(--dsh-frame-top-clearance, 0px)));
}

/* Metric rail: six counts read as one run of numbers, separated by hairlines
   instead of boxed pills. */
[data-axio-ws-summary] {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 0;
  margin: 0;
  padding-block: 0 8px;
}
[data-axio-summary-pill] {
  display: flex;
  align-items: baseline;
  gap: 6px;
  padding: 0 14px;
  border-left: 1px solid var(--axio-line-soft);
}
[data-axio-summary-pill]:first-child { padding-inline-start: 0; border-left: none; }
[data-axio-summary-pill] dt { font-size: 12px; color: var(--axio-ink-2); }
[data-axio-summary-pill] dd { margin: 0; font-size: 13px; font-weight: 500; font-variant-numeric: tabular-nums; }
[data-axio-metric-tone='active'] dd { color: var(--axio-accent-ink); }
[data-axio-metric-tone='done'] dd { color: var(--axio-ok-ink); }
[data-axio-metric-tone='blocked'] dd { color: var(--axio-warn-ink); }
[data-axio-metric-tone='failed'] dd { color: var(--axio-bad-ink); }

/* Underline tabs. */
[data-axio-ws-tabs] {
  display: flex;
  flex-wrap: wrap;
  gap: 2px;
}
[data-axio-workspace] [data-axio-ws-tab] {
  min-height: 36px;
  padding: 0 12px;
  border: none;
  border-bottom: 2px solid transparent;
  border-radius: 0;
  background: transparent;
  color: var(--axio-ink-2);
  font-size: 13px;
  font-weight: 500;
}
[data-axio-workspace] [data-axio-ws-tab][aria-current='page'] {
  border-bottom-color: var(--axio-accent);
  color: var(--axio-ink);
}

/* Body: main column plus a sticky inspector. */
[data-axio-ws-body] {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(300px, 32%);
  align-items: start;
  gap: 24px;
  padding-block: 20px 40px;
}
[data-axio-ws-main], [data-axio-ws-inspector] { min-width: 0; overflow-wrap: anywhere; }
[data-axio-ws-inspector] {
  position: sticky;
  top: calc(var(--dsh-frame-top-clearance, 0px) + 132px);
  max-height: calc(100vh - var(--dsh-frame-top-clearance, 0px) - 152px);
  overflow-y: auto;
  padding: 16px;
  border: 1px solid var(--axio-line);
  border-radius: var(--axio-r-card);
  background: var(--axio-card);
}

/* Section heads: the only header treatment inside a view. */
.ax-section-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 4px 12px;
  margin: 0 0 10px;
}
.ax-section-head h2,
.ax-section-head h3 {
  margin: 0;
  font-size: 14px;
  font-weight: 500;
  line-height: 1.35;
}
.ax-section-head .ax-caption {
  font-size: 12px;
  color: var(--axio-ink-2);
}
.ax-caption { font-size: 12px; color: var(--axio-ink-2); }
.ax-body-text {
  font-size: 13px;
  color: var(--axio-ink-2);
  max-width: var(--axio-measure);
}

/* Card: fill plus a hairline, never a shadow. */
.ax-card {
  padding: 14px 16px;
  border: 1px solid var(--axio-line);
  border-radius: var(--axio-r-card);
  background: var(--axio-card);
}

/* Key/value rows: the single treatment for facts. */
.ax-kv { display: grid; gap: 6px; }
.ax-kv-row {
  display: grid;
  grid-template-columns: minmax(84px, 38%) minmax(0, 1fr);
  gap: 10px;
  align-items: baseline;
  font-size: 12px;
}
.ax-kv-key { color: var(--axio-ink-2); }
.ax-kv-value { color: var(--axio-ink); overflow-wrap: anywhere; }
.ax-kv-value[data-tone='ok'] { color: var(--axio-ok-ink); }
.ax-kv-value[data-tone='warn'] { color: var(--axio-warn-ink); }
.ax-kv-value[data-tone='bad'] { color: var(--axio-bad-ink); }
.ax-kv-value[data-tone='accent'] { color: var(--axio-accent-ink); }

/* Chips. */
.ax-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 1px 8px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 500;
  line-height: 18px;
  white-space: nowrap;
  color: var(--axio-ink-2);
  background: var(--axio-wash);
}
.ax-chip[data-tone='ok'] { color: var(--axio-ok-ink); }
.ax-chip[data-tone='warn'] { color: var(--axio-warn-ink); }
.ax-chip[data-tone='bad'] { color: var(--axio-bad-ink); }
.ax-chip[data-tone='accent'] { color: var(--axio-accent-ink); }
.ax-chip--verdict { letter-spacing: 0.3px; }
/* Availability badge — derived state surfaced by orchestration-views */
.ax-avail-badge { display: inline-flex; align-items: center; gap: 4px; padding: 1px 7px; border-radius: 999px; font-size: 12px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase; line-height: 18px; background: var(--axio-wash); color: var(--axio-ink-2); }
.ax-avail-badge[data-tone='ok'] { color: var(--axio-ok-ink); }
.ax-avail-badge[data-tone='warn'] { color: var(--axio-warn-ink); }
.ax-avail-badge[data-tone='bad'] { color: var(--axio-bad-ink); }
.ax-diagnostics-box { margin-block-start: 12px; padding: 8px 10px; border: 1px dashed var(--axio-line-strong); border-radius: var(--axio-r-field); font-size: 12px; color: var(--axio-ink-2); background: var(--axio-sunken); }
.ax-diagnostics-box summary { cursor: pointer; font-weight: 500; color: var(--axio-ink-2); user-select: none; list-style: none; display: flex; align-items: center; gap: 6px; }
.ax-diagnostics-box summary::-webkit-details-marker { display: none; }
.ax-diagnostics-box summary::before { content: '▸'; display: inline-block; transition: transform 120ms; }
.ax-diagnostics-box[open] summary::before { transform: rotate(90deg); }
.ax-fact-chip {
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  padding: 1px 8px;
  border-radius: var(--axio-r-ctl);
  font-size: 12px;
  color: var(--axio-ink-2);
  background: var(--axio-wash);
}
.ax-fact-chip b { font-weight: 500; color: var(--axio-ink); }
.ax-fact-chip[data-tone='ok'] b { color: var(--axio-ok-ink); }
.ax-fact-chip[data-tone='bad'] b { color: var(--axio-bad-ink); }
.ax-fact-chip[data-tone='warn'] b { color: var(--axio-warn-ink); }

/* Unknown marker: missing data is stated, never guessed. */
[data-axio-unknown] {
  display: inline-block;
  font-size: 12px;
  font-weight: 500;
  padding: 0 5px;
  border-radius: var(--axio-r-ctl);
  color: var(--axio-warn-ink);
  border: 1px dashed var(--axio-warn-mark);
}

/* Controls: one ghost baseline; the composer action is the only filled button. */
[data-axio-workspace] button {
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  min-height: 32px;
  padding: 0 12px;
  border: 1px solid var(--axio-line-strong);
  border-radius: var(--axio-r-ctl);
  background: transparent;
  color: var(--axio-ink);
}
[data-axio-workspace] button:enabled { cursor: pointer; }
[data-axio-workspace] button:disabled { opacity: 0.45; cursor: default; }
[data-axio-workspace] .ax-btn-primary {
  border-color: transparent;
  background: var(--dsw-alias-button-primary-fill);
  color: var(--axio-on-accent);
}
[data-axio-workspace] .ax-btn-ghost {
  border-color: transparent;
  color: var(--axio-ink);
  background: color-mix(in srgb, var(--axio-ink) 8%, transparent);
}
[data-axio-workspace] .ax-btn-ghost:enabled:hover {
  background: color-mix(in srgb, var(--axio-ink) 12%, transparent);
}
[data-axio-workspace] .ax-btn-ghost:enabled:active {
  background: color-mix(in srgb, var(--axio-ink) 16%, transparent);
}
[data-axio-workspace] .ax-btn-sm { min-height: 28px; padding: 0 9px; }
[data-axio-workspace] :is(button, textarea, input, select, summary, [tabindex]):focus-visible {
  outline: 2px solid var(--axio-accent);
  outline-offset: 2px;
}

/* Runtime error and command feedback. */
[data-axio-runtime-error] {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
  padding-block: 12px 0;
  font-size: 12px;
  color: var(--axio-bad-ink);
}
[data-axio-command-feedback] {
  --axio-notice-tone: var(--axio-accent);
  margin-block-end: 14px;
  padding: 9px 12px;
  border: 1px solid color-mix(in srgb, var(--axio-notice-tone) 32%, var(--axio-line));
  border-radius: var(--axio-r-field);
  background: color-mix(in srgb, var(--axio-notice-tone) 8%, transparent);
  font-size: 12px;
  overflow-wrap: anywhere;
}
[data-axio-command-feedback='ok'] { --axio-notice-tone: var(--axio-ok-mark); }
[data-axio-command-feedback='error'] { --axio-notice-tone: var(--axio-bad-mark); }
.ax-feedback-code {
  font-family: var(--ds-font-family-code, ui-monospace, monospace);
  font-size: 12px;
  color: var(--axio-ink-2);
}

/* Goal composer. */
[data-axio-workspace] [data-axio-view='goal'] {
  display: grid;
  gap: 14px;
  padding: 20px;
  border: 1px solid var(--axio-line);
  border-radius: var(--axio-r-card);
  background: var(--axio-card);
  max-width: 760px;
}
[data-axio-goal-text], [data-axio-goal-options] select, [data-axio-goal-artifact],
[data-axio-goal-options] input[type='number'] {
  min-width: 0;
  max-width: 100%;
  padding: 8px 10px;
  border: 1px solid var(--axio-line-strong);
  border-radius: var(--axio-r-field);
  background: var(--axio-bg);
  color: var(--axio-ink);
  font: inherit;
  font-size: 13px;
}
[data-axio-goal-text] { width: 100%; min-height: 112px; padding: 10px 12px; resize: vertical; }
[data-axio-goal-text]::placeholder { color: var(--axio-ink-2); }
[data-axio-goal-options] {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  gap: 12px 16px;
  padding-block-start: 14px;
  border-top: 1px solid var(--axio-line-soft);
}
[data-axio-goal-options] label { display: grid; gap: 4px; font-size: 12px; color: var(--axio-ink-2); }
[data-axio-goal-options] label:has(input[type='checkbox']) { display: flex; align-items: center; gap: 8px; min-height: 32px; }
/* Checkbox 16px: kích thước thị giác thoải mái; vùng click thực = cả label
   (min-height 32px) — đo ở effective target, không chỉ bounding box của input. */
[data-axio-goal-options] input[type='checkbox'] { width: 16px; height: 16px; accent-color: var(--dsw-alias-button-primary-fill); }
[data-axio-goal-options] small { color: var(--axio-ink-2); font-size: 12px; max-width: 42ch; }
[data-axio-workspace] [data-axio-goal-create] {
  margin-inline-start: auto;
  border-color: transparent;
  background: var(--dsw-alias-button-primary-fill);
  color: var(--axio-on-accent);
}
.ax-ack {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 9px 12px;
  border-radius: var(--axio-r-field);
  font-size: 12px;
  overflow-wrap: anywhere;
}
.ax-ack[data-tone='ok'] {
  border: 1px solid color-mix(in srgb, var(--axio-ok-mark) 32%, var(--axio-line));
  background: color-mix(in srgb, var(--axio-ok-mark) 8%, transparent);
  color: var(--axio-ok-ink);
}
.ax-ack[data-tone='bad'] {
  border: 1px solid color-mix(in srgb, var(--axio-bad-mark) 32%, var(--axio-line));
  background: color-mix(in srgb, var(--axio-bad-mark) 8%, transparent);
  color: var(--axio-bad-ink);
}

/* Inspector content. */
[data-axio-inspector-overview] h3, [data-axio-detail-title] {
  margin: 0 0 8px;
  font-size: 14px;
  font-weight: 500;
  overflow-wrap: anywhere;
}
[data-axio-inspector-actions] { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 18px; }
[data-axio-inspector-goal] {
  display: block;
  width: 100%;
  padding: 8px 10px;
  margin-block-start: 6px;
  text-align: start;
  font-size: 12px;
  border-radius: var(--axio-r-field);
}
.ax-inspector-section { margin-block-end: 18px; }
.ax-inspector-section:last-child { margin-block-end: 0; }
.ax-inspector-section > h4 {
  margin: 0 0 8px;
  font-size: 12px;
  font-weight: 500;
  color: var(--axio-ink-2);
}
.ax-detail-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  margin-block-end: 4px;
}

/* Board. */
[data-axio-board-header] {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}
[data-axio-goal] {
  padding: 16px;
  margin-block-end: 12px;
  border: 1px solid var(--axio-line);
  border-radius: var(--axio-r-card);
  background: var(--axio-card);
}
[data-axio-goal] > .ax-goal-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-block-end: 10px;
}
[data-axio-board-title] {
  margin: 0;
  font-size: 14px;
  font-weight: 500;
  line-height: 1.4;
  overflow-wrap: anywhere;
  max-width: var(--axio-measure);
}
.ax-goal-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-block-start: 4px;
  font-size: 12px;
  color: var(--axio-ink-2);
}
[data-axio-task] {
  display: block;
  width: 100%;
  text-align: start;
  margin-block-start: 6px;
  padding: 10px 12px;
  border: none;
  border-radius: var(--axio-r-field);
  background: var(--axio-sunken);
}
[data-axio-task] [data-axio-task-open] {
  /* Hit target >= 24px (REVIEW-14 A3): padding mở vùng click, margin âm giữ
     nhịp layout và cạnh trái của hàng — text button vẫn compact như thiết kế. */
  min-height: 24px;
  padding: 2px 6px;
  margin-block: -2px;
  margin-inline: -6px;
  border: none;
  border-radius: var(--axio-r-field, 6px);
  background: transparent;
  font-size: 13px;
  font-weight: 500;
  text-align: start;
  color: var(--axio-ink);
}
[data-axio-task][data-axio-selected] {
  box-shadow: inset 2px 0 0 var(--axio-accent);
}
.ax-task-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
}
.ax-task-facts {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-block-start: 8px;
}
.ax-task-note {
  margin-block-start: 6px;
  font-size: 12px;
  color: var(--axio-ink-2);
  max-width: var(--axio-measure);
}
[data-axio-workspace] [data-axio-task-cmd] {
  margin-block-start: 10px;
  margin-inline-end: 6px;
}

/* Graph. */
[data-axio-graph-header] {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
}
[data-axio-graph-controls] { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
[data-axio-graph-controls] button { min-height: 28px; padding-inline: 10px; }
[data-axio-graph-legend] {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 14px;
  margin-block-end: 10px;
  font-size: 12px;
  color: var(--axio-ink-2);
}
.ax-legend-item { display: inline-flex; align-items: center; gap: 6px; }
.ax-legend-swatch {
  display: inline-block;
  width: 16px;
  height: 0;
  border-top-width: 2px;
  border-top-style: solid;
  border-top-color: var(--axio-ink-2);
}
.ax-legend-swatch[data-tone='accent'] { border-top-color: var(--axio-accent-mark); }
.ax-legend-swatch[data-tone='warn'] { border-top-color: var(--axio-warn-mark); }
.ax-legend-swatch[data-tone='bad'] { border-top-color: var(--axio-bad-mark); }
.ax-legend-swatch[data-tone='muted'] { border-top-color: var(--axio-ink-2); }
[data-axio-graph-scroll] {
  height: clamp(300px, 58vh, 660px);
  overflow: auto;
  border: 1px solid var(--axio-line);
  border-radius: var(--axio-r-field);
  background:
    radial-gradient(circle, color-mix(in srgb, var(--axio-ink) 12%, transparent) 1px, transparent 1px) 0 0 / 18px 18px,
    var(--axio-card);
  cursor: grab;
  user-select: none;
}
[data-axio-graph-scroll][data-panning] { cursor: grabbing; }
[data-axio-graph] { display: block; }
.ax-node { color: var(--axio-ink); }
.ax-node[data-tone='ok'] { color: var(--axio-ok-ink); }
.ax-node[data-tone='warn'] { color: var(--axio-warn-ink); }
.ax-node[data-tone='bad'] { color: var(--axio-bad-ink); }
.ax-node[data-tone='accent'] { color: var(--axio-accent-ink); }
.ax-node[data-tone='muted'] { color: var(--axio-ink-2); }
.ax-node rect {
  fill: var(--axio-node-fill, var(--axio-wash));
  stroke: var(--axio-node-stroke, var(--axio-line-strong));
  stroke-width: 1;
}
.ax-node[data-tone='ok'] rect { --axio-node-fill: color-mix(in srgb, var(--axio-ok-mark) 14%, transparent); --axio-node-stroke: var(--axio-ok-mark); }
.ax-node[data-tone='warn'] rect { --axio-node-fill: color-mix(in srgb, var(--axio-warn-mark) 14%, transparent); --axio-node-stroke: var(--axio-warn-mark); }
.ax-node[data-tone='bad'] rect { --axio-node-fill: color-mix(in srgb, var(--axio-bad-mark) 14%, transparent); --axio-node-stroke: var(--axio-bad-mark); }
.ax-node[data-tone='accent'] rect { --axio-node-fill: color-mix(in srgb, var(--axio-accent-mark) 14%, transparent); --axio-node-stroke: var(--axio-accent-mark); }
.ax-node[data-tone='muted'] rect { --axio-node-fill: var(--axio-wash); --axio-node-stroke: var(--axio-line-strong); }
.ax-node-label { fill: var(--axio-ink); font-weight: 500; }
.ax-node-sub { fill: currentColor; }
/* Edges and their arrowheads read the same ink tones as the legend, so a
   color difference is never the only carrier of the edge kind (the dash
   pattern and the legend label carry it too). */
.ax-edge[data-tone='accent'] { stroke: var(--axio-accent-ink); }
.ax-edge[data-tone='warn'] { stroke: var(--axio-warn-ink); }
.ax-edge[data-tone='bad'] { stroke: var(--axio-bad-ink); }
.ax-edge[data-tone='muted'] { stroke: var(--axio-ink-2); }
.ax-edge-marker[data-tone='accent'] { fill: var(--axio-accent-ink); }
.ax-edge-marker[data-tone='warn'] { fill: var(--axio-warn-ink); }
.ax-edge-marker[data-tone='bad'] { fill: var(--axio-bad-ink); }
.ax-edge-marker[data-tone='muted'] { fill: var(--axio-ink-2); }
.ax-node-sub { fill: currentColor; }
.ax-node[data-selected='true'] rect { stroke: var(--axio-accent); stroke-width: 2; }
[data-axio-node][role='button'] { cursor: pointer; }
[data-axio-node]:focus-visible rect { stroke: var(--axio-accent); stroke-width: 2; outline: none; }

/* Replay. */
.ax-stepper {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-block-end: 12px;
}
.ax-stepper button { min-height: 28px; padding: 0 10px; }
.ax-stepper button[aria-pressed='true'] {
  border-color: var(--axio-accent);
  color: var(--axio-accent-ink);
  background: color-mix(in srgb, var(--axio-accent-mark) 10%, transparent);
}
.ax-stepper-readout {
  font-family: var(--ds-font-family-code, ui-monospace, monospace);
  font-size: 12px;
  padding: 2px 8px;
  border: 1px solid var(--axio-line);
  border-radius: var(--axio-r-ctl);
  min-width: 96px;
  text-align: center;
}
.ax-timeline {
  max-height: 220px;
  overflow: auto;
  border: 1px solid var(--axio-line);
  border-radius: var(--axio-r-field);
  padding: 8px;
}
.ax-timeline-row {
  display: grid;
  grid-template-columns: 40px minmax(0, 1fr) 120px;
  gap: 10px;
  width: 100%;
  padding: 6px 10px;
  border: none;
  border-bottom: 1px solid var(--axio-line-soft);
  background: transparent;
  color: var(--axio-ink-2);
  font-size: 12px;
  text-align: start;
  border-radius: 0;
  position: relative;
}
.ax-timeline-row:last-child { border-bottom: none; }
.ax-timeline-row[aria-current='true'] { background: color-mix(in srgb, var(--axio-accent-mark) 10%, transparent); color: var(--axio-ink); }
.ax-timeline-row[aria-current='true']::before {
  content: '';
  position: absolute;
  left: -8px;
  top: 0;
  bottom: 0;
  width: 3px;
  background: var(--axio-accent-mark);
  border-radius: 2px;
}
.ax-timeline-seq { font-family: var(--ds-font-family-code, ui-monospace, monospace); color: var(--axio-ink); }
.ax-timeline-type { font-family: var(--ds-font-family-code, ui-monospace, monospace); overflow-wrap: anywhere; }

/* Timeline visual track */
.ax-timeline-track {
  position: relative;
  margin-bottom: 8px;
  padding-left: 8px;
}
.ax-timeline-track::before {
  content: '';
  position: absolute;
  left: 3px;
  top: 0;
  bottom: 0;
  width: 2px;
  background: var(--axio-line);
  border-radius: 1px;
}
.ax-timeline-event {
  position: relative;
  padding-left: 16px;
  margin-bottom: 4px;
}
.ax-timeline-event::before {
  content: '';
  position: absolute;
  left: -5px;
  top: 4px;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  border: 2px solid var(--axio-card);
}
.ax-timeline-event[aria-current='true']::before {
  background: var(--axio-accent-mark);
  border-color: var(--axio-accent-mark);
}

/* Lists shared by agents, members, executors, and review. */
.ax-list { display: grid; gap: 8px; }
.ax-review-task {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 32px;
  margin-block-start: 6px;
  padding: 6px 10px;
  text-align: start;
}
.ax-row {
  display: grid;
  gap: 4px;
  padding: 10px 12px;
  border: 1px solid var(--axio-line);
  border-radius: var(--axio-r-field);
  background: var(--axio-card);
  font-size: 12px;
}
.ax-row-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
}
.ax-row-title { font-size: 13px; font-weight: 500; color: var(--axio-ink); }
.ax-row-meta { color: var(--axio-ink-2); overflow-wrap: anywhere; }

/* Empty and loading states. */
[data-axio-empty] {
  display: grid;
  gap: 6px;
  justify-items: center;
  padding: 32px 20px;
  text-align: center;
  border: 1px dashed var(--axio-line-strong);
  border-radius: var(--axio-r-card);
  color: var(--axio-ink-2);
  max-width: 560px;
  margin: 0 auto;
}
[data-axio-empty] .ax-empty-title { font-size: 14px; font-weight: 500; color: var(--axio-ink); }
[data-axio-empty] .ax-empty-hint { font-size: 13px; max-width: 46ch; }
.ax-skeleton { display: grid; gap: 8px; max-width: 640px; }
.ax-skeleton-row {
  height: 12px;
  border-radius: var(--axio-r-ctl);
  background: linear-gradient(90deg, var(--axio-wash) 25%, color-mix(in srgb, var(--axio-ink) 10%, transparent) 37%, var(--axio-wash) 63%);
  background-size: 400% 100%;
  animation: ax-shimmer 1.6s ease-in-out infinite;
}
.ax-skeleton-row:nth-child(2) { width: 82%; }
.ax-skeleton-row:nth-child(3) { width: 64%; }
@keyframes ax-shimmer {
  0% { background-position: 100% 50%; }
  100% { background-position: 0 50%; }
}
@media (prefers-reduced-motion: reduce) {
  .ax-skeleton-row { animation: none; }
}

/* Diff block. */
.ax-diff {
  font-family: var(--ds-font-family-code, ui-monospace, monospace);
  font-size: 12px;
  line-height: 1.5;
  padding: 8px 10px;
  border-radius: var(--axio-r-field);
  background: var(--axio-wash);
  color: var(--axio-ink);
  overflow: auto;
  max-height: 180px;
  white-space: pre-wrap;
  margin: 6px 0 0;
}
.ax-details { margin-block-start: 8px; }
.ax-details > summary { cursor: pointer; font-size: 12px; color: var(--axio-ink-2); }
.ax-details[open] > summary { margin-block-end: 6px; }
/* Graph V2 overview (P2): flow stages với connector riêng — không animation
   cho node đã xong (data-tone điều khiển màu, status không phụ thuộc màu). */
[data-axio-graphv2-flow] { display: flex; flex-direction: column; gap: 14px; }
[data-axio-graphv2-stage] { display: flex; flex-direction: column; gap: 6px; padding: 10px 12px; border: 1px solid var(--axio-line); border-radius: var(--axio-r-card); background: var(--axio-card); }
[data-axio-graphv2-flow] [data-axio-graphv2-stage] + [data-axio-graphv2-stage] { position: relative; }
[data-axio-graphv2-flow] [data-axio-graphv2-stage] + [data-axio-graphv2-stage]::before { content: '↓'; position: absolute; inset-block-start: -14px; inset-inline-start: 18px; font-size: 12px; color: var(--axio-ink-2); }
[data-axio-graphv2-node] { cursor: default; }
button[data-axio-graphv2-task] { cursor: pointer; }
.ax-graphv2-minimap { margin-block-start: 18px; padding: 12px; border: 1px solid var(--axio-line); border-radius: var(--axio-r-card); background: var(--axio-sunken); }
.ax-graphv2-minimap svg { display: block; width: 100%; max-height: 440px; margin-block-start: 8px; }
.ax-minimap-edge { stroke: var(--axio-ink-2); stroke-width: 3; }
.ax-minimap-node rect { fill: var(--axio-card); stroke: var(--axio-line-strong); stroke-width: 2; }
.ax-minimap-node[data-selected='true'] rect { stroke: var(--axio-accent); stroke-width: 5; }
.ax-minimap-node[role='button'] { cursor: pointer; }
.ax-minimap-node:focus-visible rect { stroke: var(--axio-accent); stroke-width: 5; outline: none; }
[data-axio-graphv2-detail] { margin-block-start: 14px; }
/* Filter select: hit target >= 24px (REVIEW-14 standard) — cùng họ field với
   goal composer (padding + min-height theo design token). */
#axio-graphv2-status-filter { min-height: 28px; padding: 2px 8px; border-radius: var(--axio-r-field, 6px); }

/* Hover and pointer-affordance states (pointer devices only). */
@media (hover: hover) {
  [data-axio-workspace] button:enabled:hover { background: var(--axio-hover); }
  [data-axio-workspace] .ax-btn-primary:enabled:hover { background: var(--dsw-alias-button-primary-hover); }
  [data-axio-workspace] [data-axio-ws-tab]:enabled:hover { background: transparent; color: var(--axio-ink); }
  [data-axio-workspace] [data-axio-task-open]:enabled:hover { background: transparent; color: var(--axio-accent-ink); }
  [data-axio-workspace] [data-axio-inspector-goal]:enabled:hover,
  [data-axio-workspace] [data-axio-task]:hover { background: var(--axio-hover); }
  [data-axio-workspace] [data-axio-node][role='button']:hover rect { stroke: var(--axio-accent); }
}

/* Narrow containers: the inspector stacks under the main column. */
@container (width < 980px) {
  [data-axio-ws-body] { grid-template-columns: minmax(0, 1fr); }
  [data-axio-ws-inspector] { position: static; max-height: none; }
}
@container (width < 560px) {
  [data-axio-ws-header] { padding-block: 12px 8px; }
  [data-axio-workspace] [data-axio-view='goal'] { padding: 14px; }
}

/* ────────────────────────────────────────────────────────────────────────
   DESIGN SYSTEM — AXIOREN unified component library
   Utility classes for layout, spacing, typography, color, radius, shadow,
   transition, focus, overflow, position, z-index, responsive, print.
   ──────────────────────────────────────────────────────────────────────── */

/* Display */
.ds-flex { display: flex; }
.ds-inline-flex { display: inline-flex; }
.ds-grid { display: grid; }
.ds-block { display: block; }
.ds-inline-block { display: inline-block; }
.ds-hidden { display: none; }

/* Flex Direction */
.ds-flex-row { flex-direction: row; }
.ds-flex-col { flex-direction: column; }
.ds-flex-row-reverse { flex-direction: row-reverse; }
.ds-flex-col-reverse { flex-direction: column-reverse; }

/* Flex Wrap */
.ds-flex-wrap { flex-wrap: wrap; }
.ds-flex-nowrap { flex-wrap: nowrap; }

/* Min Width */
.ds-min-w-0 { min-width: 0; }

/* Flex Shrink */
.ds-shrink-0 { flex-shrink: 0; }

/* Word Break */
.ds-break-words { word-break: break-word; }

/* Justify Content */
.ds-justify-start { justify-content: flex-start; }
.ds-justify-center { justify-content: center; }
.ds-justify-end { justify-content: flex-end; }
.ds-justify-between { justify-content: space-between; }
.ds-justify-around { justify-content: space-around; }
.ds-justify-evenly { justify-content: space-evenly; }

/* Align Items */
.ds-items-start { align-items: flex-start; }
.ds-items-center { align-items: center; }
.ds-items-end { align-items: flex-end; }
.ds-items-stretch { align-items: stretch; }
.ds-items-baseline { align-items: baseline; }

/* Align Self */
.ds-self-auto { align-self: auto; }
.ds-self-start { align-self: flex-start; }
.ds-self-center { align-self: center; }
.ds-self-end { align-self: flex-end; }
.ds-self-stretch { align-self: stretch; }

/* Gap */
.ds-gap-0 { gap: 0; }
.ds-gap-1 { gap: 4px; }
.ds-gap-2 { gap: 8px; }
.ds-gap-3 { gap: 12px; }
.ds-gap-4 { gap: 16px; }
.ds-gap-5 { gap: 24px; }
.ds-gap-6 { gap: 32px; }

/* Padding */
.ds-p-0 { padding: 0; }
.ds-p-1 { padding: 4px; }
.ds-p-2 { padding: 8px; }
.ds-p-3 { padding: 12px; }
.ds-p-4 { padding: 16px; }
.ds-p-5 { padding: 24px; }
.ds-p-6 { padding: 32px; }

.ds-px-1 { padding-inline: 4px; }
.ds-px-2 { padding-inline: 8px; }
.ds-px-3 { padding-inline: 12px; }
.ds-px-4 { padding-inline: 16px; }
.ds-px-5 { padding-inline: 24px; }

.ds-py-1 { padding-block: 4px; }
.ds-py-2 { padding-block: 8px; }
.ds-py-3 { padding-block: 12px; }
.ds-py-4 { padding-block: 16px; }
.ds-py-5 { padding-block: 24px; }

.ds-pt-1 { padding-block-start: 4px; }
.ds-pt-2 { padding-block-start: 8px; }
.ds-pt-3 { padding-block-start: 12px; }
.ds-pt-4 { padding-block-start: 16px; }

.ds-pb-1 { padding-block-end: 4px; }
.ds-pb-2 { padding-block-end: 8px; }
.ds-pb-3 { padding-block-end: 12px; }
.ds-pb-4 { padding-block-end: 16px; }

.ds-pl-1 { padding-inline-start: 4px; }
.ds-pl-2 { padding-inline-start: 8px; }
.ds-pl-3 { padding-inline-start: 12px; }
.ds-pl-4 { padding-inline-start: 16px; }

.ds-pr-1 { padding-inline-end: 4px; }
.ds-pr-2 { padding-inline-end: 8px; }
.ds-pr-3 { padding-inline-end: 12px; }
.ds-pr-4 { padding-inline-end: 16px; }

/* Margin */
.ds-m-0 { margin: 0; }
.ds-m-auto { margin: auto; }
.ds-mx-auto { margin-inline: auto; }
.ds-my-auto { margin-block: auto; }

.ds-mt-1 { margin-block-start: 4px; }
.ds-mt-2 { margin-block-start: 8px; }
.ds-mt-3 { margin-block-start: 12px; }
.ds-mt-4 { margin-block-start: 16px; }
.ds-mt-5 { margin-block-start: 24px; }

.ds-mb-1 { margin-block-end: 4px; }
.ds-mb-2 { margin-block-end: 8px; }
.ds-mb-3 { margin-block-end: 12px; }
.ds-mb-4 { margin-block-end: 16px; }
.ds-mb-5 { margin-block-end: 24px; }

.ds-ml-1 { margin-inline-start: 4px; }
.ds-ml-2 { margin-inline-start: 8px; }
.ds-ml-3 { margin-inline-start: 12px; }
.ds-ml-4 { margin-inline-start: 16px; }

.ds-mr-1 { margin-inline-end: 4px; }
.ds-mr-2 { margin-inline-end: 8px; }
.ds-mr-3 { margin-inline-end: 12px; }
.ds-mr-4 { margin-inline-end: 16px; }

.ds-mx-1 { margin-inline: 4px; }
.ds-mx-2 { margin-inline: 8px; }
.ds-mx-3 { margin-inline: 12px; }
.ds-mx-4 { margin-inline: 16px; }

.ds-my-1 { margin-block: 4px; }
.ds-my-2 { margin-block: 8px; }
.ds-my-3 { margin-block: 12px; }
.ds-my-4 { margin-block: 16px; }

/* Typography */
.ds-text-xs { font-size: 11px; }
.ds-text-sm { font-size: 12px; }
.ds-text-base { font-size: 13px; }
.ds-text-md { font-size: 14px; }
.ds-text-lg { font-size: 16px; }
.ds-text-xl { font-size: 20px; }
.ds-text-xxl { font-size: 24px; }

.ds-font-normal { font-weight: 400; }
.ds-font-medium { font-weight: 500; }
.ds-font-semibold { font-weight: 600; }
.ds-font-bold { font-weight: 700; }

.ds-text-primary { color: var(--axio-ink); }
.ds-text-secondary { color: var(--axio-ink-2); }
.ds-text-muted { color: var(--axio-ink-2); }
.ds-text-accent { color: var(--axio-accent); }
.ds-text-success { color: var(--axio-ok-ink); }
.ds-text-warning { color: var(--axio-warn-ink); }
.ds-text-error { color: var(--axio-bad-ink); }

.ds-leading-tight { line-height: 1.2; }
.ds-leading-normal { line-height: 1.5; }
.ds-leading-relaxed { line-height: 1.6; }

.ds-truncate { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-truncate-2 { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.ds-truncate-3 { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }

/* Border Radius */
.ds-rounded-none { border-radius: 0; }
.ds-rounded-sm { border-radius: var(--dsw-radius-sm, 4px); }
.ds-rounded-md { border-radius: var(--dsw-radius-md, 6px); }
.ds-rounded-lg { border-radius: var(--dsw-radius-lg, 8px); }
.ds-rounded-xl { border-radius: var(--dsw-radius-xl, 12px); }
.ds-rounded-full { border-radius: 9999px; }

/* Shadows */
.ds-shadow-none { box-shadow: none; }
.ds-shadow-xs { box-shadow: 0 1px 2px color-mix(in srgb, var(--axio-ink) 5%, transparent); }
.ds-shadow-sm { box-shadow: 0 1px 3px color-mix(in srgb, var(--axio-ink) 8%, transparent); }
.ds-shadow-md { box-shadow: 0 4px 8px color-mix(in srgb, var(--axio-ink) 10%, transparent); }
.ds-shadow-lg { box-shadow: 0 8px 16px color-mix(in srgb, var(--axio-ink) 12%, transparent); }
.ds-shadow-xl { box-shadow: 0 16px 24px color-mix(in srgb, var(--axio-ink) 14%, transparent); }

/* Transitions */
.ds-transition-fast { transition: all 120ms ease; }
.ds-transition-normal { transition: all 160ms ease; }
.ds-transition-slow { transition: all 240ms ease; }
.ds-transition-all { transition: all 160ms ease; }

/* Focus Visible */
.ds-focus-visible:focus-visible {
  outline: 2px solid var(--axio-accent);
  outline-offset: 2px;
}

/* Border Colors */
.ds-border-t { border-top-width: 1px; border-top-style: solid; }
.ds-border-b { border-bottom-width: 1px; border-bottom-style: solid; }
.ds-border-l { border-left-width: 1px; border-left-style: solid; }
.ds-border-r { border-right-width: 1px; border-right-style: solid; }
.ds-border { border-width: 1px; border-style: solid; }

.ds-border-soft { border-color: var(--axio-line-soft); }
.ds-border-strong { border-color: var(--axio-line-strong); }
.ds-border { border-color: var(--axio-line); }

/* Interactive States */
.ds-hover:hover { cursor: pointer; }
.ds-disabled { opacity: 0.45; cursor: default; pointer-events: none; }

/* Text Alignment */
.ds-text-left { text-align: left; }
.ds-text-center { text-align: center; }
.ds-text-right { text-align: right; }
.ds-text-justify { text-align: justify; }

/* Overflow */
.ds-overflow-hidden { overflow: hidden; }
.ds-overflow-auto { overflow: auto; }
.ds-overflow-scroll { overflow: scroll; }
.ds-truncate { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* Position */
.ds-relative { position: relative; }
.ds-absolute { position: absolute; }
.ds-fixed { position: fixed; }
.ds-sticky { position: sticky; }

.ds-inset-0 { inset: 0; }

/* Z-Index */
.ds-z-dropdown { z-index: 100; }
.ds-z-sticky { z-index: 200; }
.ds-z-modal { z-index: 300; }
.ds-z-popover { z-index: 400; }
.ds-z-tooltip { z-index: 500; }
.ds-z-toast { z-index: 600; }
.ds-z-modal-overlay { z-index: 700; }

/* Responsive */
@media (max-width: 639px) {
  .ds-hidden-xs { display: none; }
}
@media (min-width: 640px) {
  .ds-hidden-sm { display: none; }
}
@media (min-width: 768px) {
  .ds-hidden-md { display: none; }
}
@media (min-width: 1024px) {
  .ds-hidden-lg { display: none; }
}
@media (min-width: 1280px) {
  .ds-hidden-xl { display: none; }
}
@media (min-width: 1536px) {
  .ds-hidden-xxl { display: none; }
}

/* Print */
@media print {
  .ds-print-hidden { display: none !important; }
  .ds-print-block { display: block !important; }
}

/* ────────────────────────────────────────────────────────────────────────
   COMPONENT STYLES — Pre-built, consistent components
   ──────────────────────────────────────────────────────────────────────── */

/* Button */
.ds-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  font-weight: 500;
  border: 1px solid transparent;
  border-radius: var(--dsw-radius-sm, 4px);
  cursor: pointer;
  transition: all 160ms ease;
  text-decoration: none;
  white-space: nowrap;
}

.ds-btn:disabled { opacity: 0.45; cursor: default; }

.ds-btn-sm {
  min-height: 28px;
  padding: 4px 9px;
  font-size: 12px;
  padding-inline: 9px;
}

.ds-btn-md {
  min-height: 36px;
  padding: 8px 12px;
  font-size: 13px;
}

.ds-btn-lg {
  min-height: 44px;
  padding: 10px 16px;
  font-size: 14px;
}

.ds-btn-primary {
  background: var(--dsw-alias-button-primary-fill);
  color: var(--dsw-alias-label-primary-foreground);
  border-color: transparent;
}
.ds-btn-primary:hover:not(:disabled) {
  background: var(--dsw-alias-button-primary-hover);
}

.ds-btn-outline {
  background: transparent;
  color: var(--axio-ink);
  border-color: var(--axio-line-strong);
}
.ds-btn-outline:hover:not(:disabled) {
  background: var(--axio-hover);
}

.ds-btn-ghost {
  background: color-mix(in srgb, var(--axio-ink) 8%, transparent);
  color: var(--axio-ink);
  border-color: transparent;
}
.ds-btn-ghost:hover:not(:disabled) {
  background: color-mix(in srgb, var(--axio-ink) 12%, transparent);
}
.ds-btn-ghost:active:not(:disabled) {
  background: color-mix(in srgb, var(--axio-ink) 16%, transparent);
}

.ds-btn-danger {
  background: color-mix(in srgb, var(--axio-bad-mark) 8%, transparent);
  color: var(--axio-bad-ink);
  border: 1px solid color-mix(in srgb, var(--axio-bad-mark) 32%, var(--axio-line));
}
.ds-btn-danger:hover:not(:disabled) {
  background: color-mix(in srgb, var(--axio-bad-mark) 12%, transparent);
}

/* Input */
.ds-input {
  width: 100%;
  min-height: 36px;
  padding: 8px 12px;
  font-size: 13px;
  color: var(--axio-ink);
  background: var(--axio-bg);
  border: 1px solid var(--axio-line);
  border-radius: var(--dsw-radius-md, 6px);
  transition: all 160ms ease;
}
.ds-input::placeholder { color: var(--axio-ink-2); }
.ds-input:focus { outline: none; border-color: var(--axio-accent); box-shadow: 0 0 0 2px color-mix(in srgb, var(--axio-accent) 20%, transparent); }
.ds-input:disabled { opacity: 0.45; cursor: not-allowed; }
.ds-input[aria-invalid="true"] { border-color: var(--axio-bad-mark); }
.ds-input-sm { min-height: 28px; padding: 6px 10px; font-size: 12px; }
.ds-input-lg { min-height: 44px; padding: 10px 14px; font-size: 14px; }

/* Textarea */
.ds-textarea {
  min-height: 112px;
  padding: 10px 12px;
  font-size: 13px;
  resize: vertical;
  font-family: inherit;
}

/* Select */
.ds-select {
  min-height: 36px;
  padding: 8px 12px;
  font-size: 13px;
  appearance: none;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%2357606a' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: right 12px center;
  padding-inline-end: 36px;
}

/* Card */
.ds-card {
  background: var(--axio-card);
  border: 1px solid var(--axio-line);
  border-radius: var(--dsw-radius-lg, 8px);
  padding: 16px;
  background-clip: padding-box;
}

/* Badge / Chip */
.ds-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 7px;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  line-height: 18px;
  border-radius: 9999px;
}
.ds-badge-sm { padding: 1px 6px; font-size: 11px; }
.ds-badge-lg { padding: 2px 10px; font-size: 13px; }

/* Status Chip (with tone) */
.ds-status-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  font-size: 12px;
  font-weight: 500;
  border-radius: 9999px;
}
.ds-status-chip[data-tone="ok"] { color: var(--axio-ok-ink); background: color-mix(in srgb, var(--axio-ok-mark) 14%, transparent); border: 1px solid var(--axio-ok-mark); }
.ds-status-chip[data-tone="warn"] { color: var(--axio-warn-ink); background: color-mix(in srgb, var(--axio-warn-mark) 14%, transparent); border: 1px solid var(--axio-warn-mark); }
.ds-status-chip[data-tone="bad"] { color: var(--axio-bad-ink); background: color-mix(in srgb, var(--axio-bad-mark) 14%, transparent); border: 1px solid var(--axio-bad-mark); }
.ds-status-chip[data-tone="accent"] { color: var(--axio-accent-ink); background: color-mix(in srgb, var(--axio-accent-mark) 14%, transparent); border: 1px solid var(--axio-accent-mark); }
.ds-status-chip[data-tone="muted"] { color: var(--axio-ink-2); background: var(--axio-wash); border: 1px solid var(--axio-line); }

/* Avatar */
.ds-avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 9999px;
  overflow: hidden;
  background: var(--axio-wash);
  color: var(--axio-ink);
  font-weight: 500;
}
.ds-avatar-xs { width: 24px; height: 24px; font-size: 10px; }
.ds-avatar-sm { width: 32px; height: 32px; font-size: 12px; }
.ds-avatar-md { width: 40px; height: 40px; font-size: 14px; }
.ds-avatar-lg { width: 48px; height: 48px; font-size: 16px; }
.ds-avatar-xl { width: 56px; height: 56px; font-size: 18px; }

/* Skeleton */
.ds-skeleton {
  background: linear-gradient(90deg, var(--axio-wash) 25%, color-mix(in srgb, var(--axio-ink) 10%, transparent) 37%, var(--axio-wash) 63%);
  background-size: 200% 100%;
  animation: ds-skeleton-shimmer 1.5s infinite;
  border-radius: var(--dsw-radius-sm, 4px);
}
@keyframes ds-skeleton-shimmer {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}
.ds-skeleton-text { height: 12px; border-radius: 4px; }
.ds-skeleton-circle { border-radius: 50%; }
.ds-skeleton-rect { border-radius: var(--dsw-radius-sm, 4px); }

/* Divider */
.ds-divider { border: 0; border-top: 1px solid var(--axio-line); }
.ds-divider-soft { border-top: 1px solid var(--axio-line-soft); }
.ds-divider-strong { border-top: 1px solid var(--axio-line-strong); }
.ds-divider-dashed { border-top: 1px dashed var(--axio-line-strong); }

/* Tooltip */
.ds-tooltip {
  position: absolute;
  z-index: 500;
  padding: 6px 10px;
  font-size: 12px;
  color: var(--axio-bg);
  background: var(--axio-ink);
  border-radius: var(--dsw-radius-sm, 4px);
  white-space: nowrap;
  pointer-events: none;
}

/* Toast */
.ds-toast {
  padding: 12px 16px;
  border-radius: var(--dsw-radius-md, 6px);
  background: var(--axio-card);
  border: 1px solid var(--axio-line);
  box-shadow: 0 4px 12px color-mix(in srgb, var(--axio-ink) 10%, transparent);
}

/* Modal */
.ds-modal-overlay {
  position: fixed;
  inset: 0;
  z-index: 700;
  background: color-mix(in srgb, var(--axio-ink) 50%, transparent);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}
.ds-modal {
  background: var(--axio-card);
  border-radius: var(--dsw-radius-lg, 8px);
  padding: 24px;
  max-width: 560px;
  width: 100%;
  max-height: 90vh;
  overflow-y: auto;
  box-shadow: 0 24px 48px color-mix(in srgb, var(--axio-ink) 20%, transparent);
}

/* Dropdown / Popover */
.ds-dropdown {
  position: absolute;
  z-index: 400;
  min-width: 200px;
  background: var(--axio-card);
  border: 1px solid var(--axio-line);
  border-radius: var(--dsw-radius-md, 6px);
  box-shadow: 0 8px 24px color-mix(in srgb, var(--axio-ink) 12%, transparent);
  padding: 8px;
}
.ds-dropdown-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  font-size: 13px;
  color: var(--axio-ink);
  border-radius: var(--dsw-radius-sm, 4px);
  cursor: pointer;
  transition: background 120ms ease;
}
.ds-dropdown-item:hover { background: var(--axio-hover); }
.ds-dropdown-item:focus-visible { outline: 2px solid var(--axio-accent); outline-offset: -2px; }
.ds-dropdown-divider { height: 1px; background: var(--axio-line-soft); margin: 4px 0; }

/* Tabs */
.ds-tabs {
  display: flex;
  gap: 8px;
  border-bottom: 1px solid var(--axio-line-soft);
}
.ds-tab {
  padding: 8px 16px;
  font-size: 13px;
  font-weight: 500;
  color: var(--axio-ink-2);
  background: transparent;
  border: none;
  cursor: pointer;
  transition: color 120ms ease;
  border-bottom: 2px solid transparent;
  margin-bottom: -1px;
}
.ds-tab:hover { color: var(--axio-ink); }
.ds-tab[aria-selected="true"] {
  color: var(--axio-accent);
  border-bottom-color: var(--axio-accent);
}
.ds-tab:focus-visible { outline: 2px solid var(--axio-accent); outline-offset: -2px; }

/* List */
.ds-list {
  display: grid;
  gap: 8px;
}
.ds-list-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  border-radius: var(--dsw-radius-sm, 4px);
  transition: background 120ms ease;
}
.ds-list-item:hover { background: var(--axio-hover); }
.ds-list-item:focus-visible { outline: 2px solid var(--axio-accent); outline-offset: -2px; }

/* Table */
.ds-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}
.ds-table th {
  text-align: left;
  padding: 8px 12px;
  font-size: 12px;
  font-weight: 500;
  color: var(--axio-ink-2);
  border-bottom: 1px solid var(--axio-line-soft);
  white-space: nowrap;
}
.ds-table td {
  padding: 8px 12px;
  border-bottom: 1px solid var(--axio-line-soft);
}
.ds-table tbody tr:hover { background: var(--axio-hover); }
.ds-table tbody tr:last-child td { border-bottom: 0; }

/* Empty State */
.ds-empty-state {
  display: grid;
  gap: 6px;
  justify-items: center;
  padding: 32px 20px;
  text-align: center;
  border: 1px dashed var(--axio-line-strong);
  border-radius: var(--dsw-radius-lg, 8px);
  color: var(--axio-ink-2);
  max-width: 560px;
  margin: 0 auto;
}
.ds-empty-state-title { font-size: 14px; font-weight: 500; color: var(--axio-ink); }
.ds-empty-state-hint { font-size: 13px; max-width: 46ch; }
.ds-empty-state-action { margin-top: 8px; }

/* Scrollbar */
.ds-scrollbar-thin {
  scrollbar-width: thin;
  scrollbar-color: var(--axio-line) transparent;
}
.ds-scrollbar-thin::-webkit-scrollbar { width: 8px; height: 8px; }
.ds-scrollbar-thin::-webkit-scrollbar-track { background: transparent; }
.ds-scrollbar-thin::-webkit-scrollbar-thumb {
  background: var(--axio-line);
  border-radius: 4px;
  border: 2px solid transparent;
  background-clip: content-box;
}
.ds-scrollbar-thin::-webkit-scrollbar-thumb:hover { background: var(--axio-line-strong); }

/* Skip Link */
.ds-skip-link {
  position: absolute;
  top: -100%;
  left: 0;
  padding: 12px 24px;
  background: var(--axio-accent);
  color: var(--axio-on-accent);
  z-index: 10000;
  font-weight: 500;
  border-radius: 0 0 var(--dsw-radius-md) 0;
  transition: top 160ms ease;
}
.ds-skip-link:focus { top: 0; }
`

      /* ---------------- primitives ---------------- */

      /**
       * The workspace button. One control, three weights: a ghost for
       * navigation, an outline for actions, a filled primary for the one
       * committing action in a surface.
       */
      function AxButton({ label, onClick, variant = 'outline', size, disabled, title, type = 'button', attributes }) {
        const classes = ['ax-btn-' + variant]
        if (size === 'sm') classes.push('ax-btn-sm')
        return h('button', {
          type,
          className: classes.join(' '),
          disabled: disabled === true,
          title,
          onClick,
          ...(attributes ?? {}),
        }, label)
      }

      /** Status capsule: a state dot plus the human status name. */
      function StatusChip({ status }) {
        const p = require('@deepseek-ai/dsh-client-ui-primitives')
        const tone = STATUS_TONE[status] ?? 'muted'
        return h('span', {
          'data-axio-status-chip': status ?? UNKNOWN,
          'data-tone': tone,
          className: 'ax-chip',
        },
          h(p.StateDot, { state: DOT[status] ?? 'idle', size: 8 }),
          h('span', null, status == null ? h(Unknown, { what: 'status' }) : (STATUS_LABEL[status] ?? status)))
      }

      /** Verdict capsule for a goal's reviewed outcome. */
      function VerdictChip({ verdict }) {
        if (!verdict) return null
        return h('span', {
          'data-axio-verdict': verdict,
          'data-tone': VERDICT_TONE[verdict] ?? 'muted',
          className: 'ax-chip ax-chip--verdict',
        }, VERDICT_LABEL[verdict] ?? verdict)
      }

      /** A single fact: a label and its value, in one quiet capsule. */
      function FactChip({ label, value, tone }) {
        return h('span', { className: 'ax-fact-chip', 'data-tone': tone }, label, h('b', null, value))
      }

      /** Section head: title, optional caption, optional trailing actions. */
      function SectionHead({ title, caption, actions, level = 'h2', id }) {
        return h('div', { className: 'ax-section-head' },
          h(level, { id }, title),
          caption ? h('span', { className: 'ax-caption' }, caption) : null,
          actions ?? null)
      }

      /** Key/value rows: the one treatment for facts in the inspector. */
      function KeyVal({ rows }) {
        return h('div', { className: 'ax-kv' },
          rows.filter((row) => row != null).map((row, index) => h('div', { key: index, className: 'ax-kv-row' },
            h('span', { className: 'ax-kv-key' }, row.key),
            h('span', { className: 'ax-kv-value', 'data-tone': row.tone }, row.value))))
      }

      /** A fill-and-hairline container; never a shadow. */
      function Card({ children, attributes }) {
        return h('div', { className: 'ax-card', ...(attributes ?? {}) }, children)
      }

      /** Missing data is stated, never guessed. */
      function Unknown({ what }) {
        return h('span', {
          'data-axio-unknown': 'true',
          title: what ? `missing data: ${what} — shown as UNKNOWN rather than guessed` : 'missing data — shown as UNKNOWN rather than guessed',
        }, UNKNOWN)
      }

      /**
       * Shared empty state. A one-line message in a full-width column reads as
       * a broken surface, so every view states what is missing and what
       * produces it rather than leaving the area blank.
       */
      function EmptyState({ what, hint, action }) {
        return h('div', { 'data-axio-empty': 'true' },
          h('div', { className: 'ax-empty-title' }, what),
          hint ? h('div', { className: 'ax-empty-hint' }, hint) : null,
          action ?? null)
      }

      /** First-load placeholder: the shape of the content without its values. */
      function Skeleton({ rows = 3 }) {
        return h('div', { 'data-axio-loading': 'true', className: 'ax-skeleton', 'aria-hidden': 'true' },
          Array.from({ length: rows }, (_, index) => h('div', { key: index, className: 'ax-skeleton-row' })))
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
        const btn = (label, command, enabled, title, extraPayload) => h(AxButton, {
          label,
          size: 'sm',
          disabled: !enabled || busy,
          title,
          onClick: (event) => { event?.stopPropagation?.(); onCommand(command, { taskId: task.taskId, ...(extraPayload ?? {}) }) },
          attributes: { 'data-axio-task-cmd': `${task.taskId}:${command}` },
        })
        return h('div', null,
          canAssign ? btn('Assign', 'task.assign', true, 'Assign this task to an executor through the command plane (lease + fence)') : null,
          canCancel ? btn('Cancel', 'task.cancel', true, 'Cancel a not-yet-running (accepted) task through the command plane') : null,
          canStop ? btn('Stop worker', 'worker.stop', true, "Stop this task's real worker — the backend resolves the process itself and reports completion only once the exit is observed", { expectedFence: stopInfo.expectedFence, expectedStateVersion: stopInfo.expectedStateVersion }) : null)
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
        const verifyTone = task.verify?.passed === true ? 'ok' : task.verify?.passed === false ? 'bad' : undefined
        const reviewTone = task.review?.verdict === 'approved' ? 'ok' : task.review?.verdict ? 'bad' : undefined
        return h('div', {
          'data-axio-task': task.taskId,
          'data-axio-status': task.status,
          'data-axio-executor': task.executor?.id ?? 'none',
          'data-axio-selected': selected || undefined,
        },
          h('div', { className: 'ax-task-head' },
            h('button', {
              type: 'button',
              'data-axio-task-open': 'true',
              'aria-expanded': selected || false,
              onClick: (event) => { event?.stopPropagation?.(); onOpen({ kind: 'task', id: task.taskId }) },
            }, task.name ?? task.taskId),
            h(StatusChip, { status: task.status })),
          h('div', { className: 'ax-task-facts' },
            h(FactChip, { label: 'executor', value: task.executor?.id == null ? UNKNOWN : (EXECUTOR_LABEL[task.executor.id] ?? task.executor.id) }),
            h(FactChip, {
              label: 'verify',
              tone: verifyTone,
              value: task.verify?.source == null
                ? UNKNOWN
                : `${task.verify.source} → ${task.verify.passed === true ? 'PASS' : task.verify.passed === false ? 'FAIL' : UNKNOWN}`,
            }),
            task.review?.verdict
              ? h(FactChip, { label: 'review', tone: reviewTone, value: task.review.verdict })
              : null,
            deps.length > 0
              ? h(FactChip, { label: 'deps', value: String(deps.length) })
              : null),
          deps.length > 0
            ? h('div', { className: 'ax-task-note' }, 'depends on: ', deps.join(', '))
            : null,
          task.statusReason
            ? h('div', { className: 'ax-task-note' }, String(task.statusReason).slice(0, 150))
            : null,
          task.hubSubtasks
            ? h('div', { className: 'ax-task-note' },
              'Hub subtasks (internal run): ',
              typeof task.hubSubtasks.count === 'number'
                ? `${task.hubSubtasks.count}${Array.isArray(task.hubSubtasks.nodes) && task.hubSubtasks.nodes.length ? ` — ${task.hubSubtasks.nodes.map((n) => `${n.title ?? n.id ?? '?'}:${n.status ?? '?'}`).join(', ')}` : ''}`
                : h(Unknown, { what: 'axio.task.hub.subtasks (event predating GATE 3.5)' }))
            : null,
          identityText ? h('div', { className: 'ax-task-note' }, identityText) : null,
          task.verdict ? h('div', { className: 'ax-task-note' }, 'verdict: ', h(VerdictChip, { verdict: task.verdict })) : null,
          h(TaskCommandRow, { task, commands, stoppable, onCommand, busy }))
      }

      /** Worktree diff, checkpoints, rollback, merge, and PR controls for a task. */
      function TaskWorktreeSection({ task, replaySeq, commands, onCommand, busy }) {
        const [diffState, setDiffState] = useState(null)
        const [checkpointsState, setCheckpointsState] = useState(null)
        const [prOpen, setPrOpen] = useState(false)
        const [prTitle, setPrTitle] = useState('')
        const [prBase, setPrBase] = useState('')
        const taskId = task?.taskId ?? null

        useEffect(() => {
          if (!taskId || replaySeq != null || typeof fetch !== 'function') return undefined
          let cancelled = false
          fetch(`/axio-bridge/tasks/${encodeURIComponent(taskId)}/diff`, { cache: 'no-store', credentials: 'same-origin' })
            .then((r) => r.json().catch(() => null).then((body) => ({ ok: r.ok, status: r.status, body })))
            .then((res) => { if (!cancelled) setDiffState(res) })
            .catch(() => { if (!cancelled) setDiffState({ ok: false, status: 0, body: null }) })
          fetch(`/axio-bridge/tasks/${encodeURIComponent(taskId)}/checkpoints`, { cache: 'no-store', credentials: 'same-origin' })
            .then((r) => r.json().catch(() => null).then((body) => ({ ok: r.ok, status: r.status, body })))
            .then((res) => { if (!cancelled) setCheckpointsState(res) })
            .catch(() => { if (!cancelled) setCheckpointsState({ ok: false, status: 0, body: null }) })
          return () => { cancelled = true }
        }, [taskId, replaySeq, task?.status, task?.checkpoints?.length])

        if (!task) return null
        const ws = task.workspace ?? task.detail?.workspace ?? null
        const merge = task.merge ?? task.detail?.merge ?? null
        const checkpoints = Array.isArray(checkpointsState?.body?.checkpoints)
          ? checkpointsState.body.checkpoints
          : (Array.isArray(task.checkpoints) ? task.checkpoints : (task.detail?.checkpoints ?? []))
        const diffBody = diffState?.body ?? null
        const diffFiles = Array.isArray(diffBody?.files) ? diffBody.files : []
        const hasBranch = Boolean(ws?.branch || diffBody?.branch)
        const fence = Math.max(1, Number(task.attempts?.count ?? 1))
        const canRollback = commands?.has?.('task.rollback') === true && replaySeq == null
        const canMerge = commands?.has?.('task.merge') === true && hasBranch && replaySeq == null
        const canPr = commands?.has?.('task.pr') === true && hasBranch && replaySeq == null

        return h('div', { className: 'ax-inspector-section', 'data-axio-detail-worktree': 'true' },
          h('h4', null, 'Worktree & Git'),
          h(KeyVal, {
            rows: [
              ws ? { key: 'workspace', value: `${ws.mode ?? UNKNOWN} · ${ws.status ?? UNKNOWN}${ws.branch ? ` · ${ws.branch}` : ''}` } : null,
              merge ? {
                key: 'merge',
                tone: merge.status === 'merged' ? 'ok' : merge.status === 'merge_conflict' ? 'bad' : undefined,
                value: merge.status === 'merge_conflict'
                  ? `conflict (${(merge.conflicts ?? []).join(', ') || UNKNOWN})`
                  : `${merge.status ?? UNKNOWN}${merge.sha ? ` (${String(merge.sha).slice(0, 8)})` : ''}`,
              } : null,
            ],
          }),
          diffBody?.ok
            ? h('details', { className: 'ax-details ds-mt-2', 'data-axio-worktree-diff': taskId, open: Boolean(diffBody.patch) },
              h('summary', null, `Worktree diff (${diffFiles.length} file${diffFiles.length === 1 ? '' : 's'}${diffBody.branch ? ` · ${diffBody.branch}` : ''})`),
              diffBody.stat ? h('div', { className: 'ax-row-meta ds-mt-1' }, diffBody.stat) : null,
              diffFiles.length > 0
                ? h('div', { className: 'ax-list ds-mt-2' }, diffFiles.map((f, i) => h('div', { key: f.path ?? i, className: 'ax-row' },
                  h('div', { className: 'ax-row-head' },
                    h('span', { className: 'ax-row-title' }, `${f.status ?? '?'} ${f.path ?? UNKNOWN}`),
                    h('span', { className: 'ax-row-meta' }, `+${f.additions ?? 0} / -${f.deletions ?? 0}`)))))
                : null,
              typeof diffBody.patch === 'string' && diffBody.patch.length > 0
                ? h('pre', { className: 'ax-diff ds-mt-2', 'data-axio-worktree-patch': 'true' }, diffBody.patch.slice(0, 8000))
                : h('div', { className: 'ax-row-meta ds-mt-1' }, 'No worktree patch changes.'))
            : null,
          h('div', { className: 'ds-mt-2', 'data-axio-checkpoints': taskId },
            h('div', { className: 'ax-row-meta' }, `Checkpoints (${checkpoints.length})`),
            checkpoints.length > 0
              ? h('div', { className: 'ax-list ds-mt-1' }, checkpoints.map((cp, i) => h('div', { key: cp.ref ?? cp.sha ?? i, className: 'ax-row', 'data-axio-checkpoint-row': String(cp.turn ?? i) },
                h('div', { className: 'ax-row-head' },
                  h('span', { className: 'ax-row-title' }, `Turn ${cp.turn ?? '?'} · ${String(cp.sha ?? UNKNOWN).slice(0, 8)}`),
                  h(AxButton, {
                    label: 'Rollback',
                    size: 'sm',
                    disabled: busy || !canRollback,
                    title: 'Reset task worktree to this checkpoint',
                    onClick: () => onCommand?.('task.rollback', { taskId, expectedFence: fence, toCheckpoint: cp.turn, sha: cp.sha }),
                    attributes: { 'data-axio-task-cmd': `${taskId}:task.rollback` },
                  })),
                cp.message ? h('div', { className: 'ax-row-meta' }, cp.message) : null,
                (cp.timestamp || cp.at) ? h('div', { className: 'ax-row-meta' }, cp.timestamp ?? cp.at) : null)))
              : h('div', { className: 'ax-row-meta' }, 'No checkpoints recorded.')),
          h('div', { className: 'ax-row-actions ds-flex ds-gap-2 ds-mt-2' },
            h(AxButton, {
              label: 'Merge',
              variant: 'primary',
              size: 'sm',
              disabled: busy || !canMerge,
              title: hasBranch ? 'Merge task worktree branch into base branch (--no-ff)' : 'No worktree branch to merge',
              onClick: () => onCommand?.('task.merge', { taskId, expectedFence: fence }),
              attributes: { 'data-axio-task-cmd': `${taskId}:task.merge` },
            }),
            h(AxButton, {
              label: 'Create PR',
              variant: 'outline',
              size: 'sm',
              disabled: busy || !canPr,
              title: hasBranch ? 'Create a pull request from this task branch' : 'No worktree branch for PR',
              onClick: () => {
                setPrTitle(task.name ?? task.taskId)
                setPrBase(ws?.baseRef && ws.baseRef !== 'HEAD' ? ws.baseRef : '')
                setPrOpen((open) => !open)
              },
              attributes: { 'data-axio-task-cmd': `${taskId}:task.pr` },
            })),
          prOpen
            ? h('div', { className: 'ax-row ds-mt-2', 'data-axio-pr-form': taskId },
              h('input', {
                type: 'text',
                className: 'ds-input ds-input-sm',
                'aria-label': 'Pull request title',
                placeholder: 'Pull request title',
                value: prTitle,
                onChange: (e) => setPrTitle(e.target.value),
              }),
              h('input', {
                type: 'text',
                className: 'ds-input ds-input-sm ds-mt-1',
                'aria-label': 'Base branch (optional)',
                placeholder: 'Base branch (optional)',
                value: prBase,
                onChange: (e) => setPrBase(e.target.value),
              }),
              h('div', { className: 'ds-flex ds-gap-2 ds-mt-2' },
                h(AxButton, {
                  label: 'Submit PR',
                  variant: 'primary',
                  size: 'sm',
                  disabled: busy || !prTitle.trim(),
                  onClick: () => {
                    onCommand?.('task.pr', { taskId, title: prTitle.trim(), ...(prBase.trim() ? { base: prBase.trim() } : {}) })
                    setPrOpen(false)
                  },
                }),
                h(AxButton, { label: 'Cancel', variant: 'ghost', size: 'sm', onClick: () => setPrOpen(false) })))
            : null)
      }

      function TaskDetail({ task, replaySeq, onClose, commands, onCommand, busy }) {
        if (!task) return null
        const d = task.detail ?? {}
        const verify = d.verify ?? {}
        const files = d.artifact?.files ?? []
        const verifyTone = verify.passed === true ? 'ok' : verify.passed === false ? 'bad' : undefined
        return h('div', { 'data-axio-detail': 'true', 'data-axio-detail-task': task.taskId },
          h('div', { className: 'ax-detail-head' },
            h('h3', { 'data-axio-detail-title': 'true' }, task.name ?? task.taskId),
            h(AxButton, { label: 'Close', variant: 'ghost', size: 'sm', onClick: onClose, attributes: { 'data-axio-detail-close': 'true' } })),
          h('p', { className: 'ax-caption' },
            replaySeq != null ? `evidence AT eventSeq ${replaySeq} (replay — recorded events only)` : 'evidence from events (single source)'),
          h('div', { className: 'ax-inspector-section' },
            h('h4', null, 'Run'),
            h(KeyVal, {
              rows: [
                { key: 'status', value: task.status ?? UNKNOWN, tone: STATUS_TONE[task.status] },
                { key: 'executor', value: task.executor?.id == null ? h(Unknown, { what: 'executor' }) : (EXECUTOR_LABEL[task.executor.id] ?? task.executor.id) },
                { key: 'attempts', value: `${task.attempts?.count ?? 0}/${task.attempts?.max ?? '?'} · dispatch ×${task.attempts?.dispatchCount ?? 0} · spawn ×${task.attempts?.spawnCount ?? 0}` },
                { key: 'usage', value: task.usage == null ? h(Unknown, { what: 'usage (executor did not report)' }) : task.usage.tokensUnknown === true ? UNKNOWN : `${task.usage.usedTokens ?? 0} tokens` },
                task.recovery?.recovered
                  ? { key: 'recovery', value: `interrupted ×${task.recovery.interruptedCount ?? 0} · reconcile ×${task.recovery.reconcileCount ?? 0}`, tone: 'warn' }
                  : null,
                task.verdict ? { key: 'verdict', value: h(VerdictChip, { verdict: task.verdict }) } : null,
              ],
            })),
          // G1.4 A2: native worker identity folded from canonical worker.* events.
          task.worker
            ? h('div', { className: 'ax-inspector-section', 'data-axio-detail-worker': 'true' },
              h('h4', null, 'Worker'),
              h(KeyVal, {
                rows: [
                  { key: 'workerId', value: h('span', { 'data-axio-detail-workerid': 'true' }, task.worker.workerId ?? UNKNOWN) },
                  { key: 'attemptId', value: task.worker.attemptId ?? UNKNOWN },
                  { key: 'pid', value: task.worker.pid ?? UNKNOWN },
                  { key: 'state', value: task.worker.state ?? UNKNOWN },
                  { key: 'exitCode', value: h('span', { 'data-axio-detail-exitcode': 'true' }, task.worker.exitCode ?? UNKNOWN) },
                ],
              }))
            : null,
          // G2 D1.3: structured-stdio health folded from worker.io.* fault events.
          // Counts and codes only — the journal never carries raw pipe bytes.
          task.io
            ? h('div', { className: 'ax-inspector-section', 'data-axio-detail-io': 'true' },
              h('h4', null, 'Worker I/O'),
              h(KeyVal, {
                rows: [
                  { key: 'health', value: h('span', { 'data-axio-detail-io-health': 'true', className: task.io.degraded ? 'ax-tone-warn' : undefined }, task.io.degraded
                    ? 'degraded'
                    // No traffic yet (e.g. stopped before the CLI wrote) is NOT
                    // evidence the connection is healthy — say so explicitly.
                    : ((task.io.bytesRead ?? 0) + (task.io.bytesWritten ?? 0) + (task.io.framesReceived ?? 0) === 0
                      ? 'no I/O activity recorded'
                      : 'clean')) },
                  { key: 'bytes in', value: h('span', { 'data-axio-detail-io-bytes': 'true' }, fmtBytes(task.io.bytesRead)) },
                  { key: 'bytes out', value: fmtBytes(task.io.bytesWritten) },
                  { key: 'frames', value: String(task.io.framesReceived ?? 0) },
                  { key: 'invalid frames', value: h('span', { 'data-axio-detail-io-invalid': 'true' }, String(task.io.invalidFrames ?? 0)) },
                  { key: 'dropped frames', value: String(task.io.droppedFrames ?? 0) },
                  { key: 'dropped bytes', value: fmtBytes(task.io.droppedBytes) },
                  { key: 'write timeouts', value: String(task.io.timeouts ?? 0) },
                  { key: 'channel EOFs', value: String(task.io.eofs ?? 0) },
                  // Only a real fault is called out; the terminal stats summary is
                  // normal traffic, not a fault.
                  ...(task.io.degraded && task.io.lastType ? [{ key: 'last fault', value: `${task.io.lastType} @ ${task.io.lastAt ?? UNKNOWN}` }] : []),
                ],
              }))
            : null,
          // REVIEW-11 P2: vòng model/tool của executor dispatcher — hiển thị đúng
          // số liệu executor tự báo trong journal; task executor khác ⇒ không dòng.
          task.dispatcher
            ? h('div', { className: 'ax-inspector-section', 'data-axio-detail-dispatcher': 'true' },
              h('h4', null, 'Model and tools'),
              h(KeyVal, {
                rows: [
                  { key: 'model', value: h('span', { 'data-axio-detail-model': 'true' }, `${task.dispatcher.provider ?? UNKNOWN} · ${task.dispatcher.model ?? UNKNOWN}`) },
                  { key: 'turns', value: `${task.dispatcher.turns ?? UNKNOWN} · ${task.dispatcher.toolCalls ?? UNKNOWN} tool calls` },
                  { key: 'tokens', value: `${task.dispatcher.usedTokens ?? UNKNOWN}` },
                  { key: 'stopped by', value: `${task.dispatcher.stoppedBy ?? UNKNOWN}` },
                ],
              }),
              task.dispatcher.error ? h('p', { role: 'alert', className: 'ax-body-text' }, task.dispatcher.error) : null)
            : null,
          // VERIFY EVIDENCE
          h('div', { className: 'ax-inspector-section' },
            h('h4', null, 'Verification'),
            h(KeyVal, {
              rows: [{
                key: 'result',
                tone: verifyTone,
                value: verify.source == null && verify.passed == null
                  ? h(Unknown, { what: 'verify event' })
                  : h('span', { 'data-axio-detail-verify': verify.passed == null ? UNKNOWN : String(verify.passed) },
                    `${verify.source ?? UNKNOWN} → ${verify.passed == null ? UNKNOWN : verify.passed === true ? 'PASS' : 'FAIL'}`),
              }],
            }),
            Array.isArray(verify.results) && verify.results.length > 0
              ? h('div', { className: 'ax-list ds-mt-2' },
                verify.results.map((r, i) => h('div', { key: i, className: 'ax-row' },
                  h('div', { className: 'ax-row-head' },
                    h('span', { className: 'ax-row-title', style: { color: r.ok ? 'var(--axio-ok-ink)' : 'var(--axio-bad-ink)' } }, `${r.ok ? '✓' : '✗'} ${r.type}`),
                    h('span', { className: 'ax-row-meta' }, r.path ?? '')),
                  r.detail ? h('div', { className: 'ax-row-meta' }, String(r.detail).slice(0, 90)) : null)))
              : (verify.results != null ? h('p', { className: 'ax-caption' }, 'no results (0 checks)') : null)),
          // REVIEW HISTORY
          (d.reviews ?? []).length > 0
            ? h('div', { className: 'ax-inspector-section', 'data-axio-detail-review': 'true' },
              h('h4', null, 'Review'),
              h(KeyVal, {
                rows: d.reviews.map((r, i) => ({
                  key: `seq ${r.seq}`,
                  tone: r.verdict === 'approved' ? 'ok' : 'bad',
                  value: `${r.verdict ?? UNKNOWN} · ${r.reviewer ?? UNKNOWN}${(r.blockers ?? []).length ? ` · ${r.blockers.map((b) => b.code ?? b).join(', ')}` : ''}`,
                })),
              }))
            : null,
          (d.repairs ?? []).length > 0
            ? h('div', { className: 'ax-inspector-section' },
              h('h4', null, 'Repairs'),
              h(KeyVal, {
                rows: d.repairs.map((r, i) => ({
                  key: `seq ${r.seq}`,
                  tone: 'warn',
                  value: `${r.repairs ?? UNKNOWN}/${r.maxRepairs ?? UNKNOWN} → attempt ${r.nextAttempt ?? UNKNOWN}${r.bounded ? ' (bounded)' : ''}`,
                })),
              }))
            : null,
          // ARTIFACT + DIFF (acceptance 5)
          h('div', { className: 'ax-inspector-section' },
            h('h4', null, 'Artifact'),
            files.length > 0
              ? h('div', null, files.map((f) => h('details', { key: f.path, 'data-axio-diff': f.path, className: 'ax-details' },
                h('summary', null, `diff ${f.path}${f.sizeBytes != null ? ` · ${f.sizeBytes}B` : ''} · ${f.diffSource ?? UNKNOWN}`),
                typeof f.diffText === 'string'
                  ? h('pre', { 'data-axio-diff-text': 'true', className: 'ax-diff' }, f.diffText + (f.truncated ? '\n… (truncated at 4000 chars)' : ''))
                  : h('div', { className: 'ax-row-meta' }, 'diff content: ', h(Unknown, { what: 'diffText in the event' })))))
              : h('div', { className: 'ax-row-meta' }, 'artifact: ', h(Unknown, { what: 'artifact.diff event' }))),
          h(TaskWorktreeSection, { task, replaySeq, commands, onCommand, busy }),
          // SIDE EFFECTS
          (d.sideEffects ?? []).length > 0
            ? h('div', { className: 'ax-inspector-section' },
              h('h4', null, 'Side effects'),
              h(KeyVal, {
                rows: d.sideEffects.map((w, i) => ({
                  key: w.writeId,
                  value: `${w.path} · ${w.state ?? UNKNOWN}${w.reconciledFrom ? ' (reconciled)' : w.acknowledgedAt ? ' ✓ ack' : ' ⧗ unacked'}`,
                })),
              }))
            : null,
          // TRANSITIONS
          (d.transitions ?? []).length > 0
            ? h('details', { className: 'ax-details', 'data-axio-detail-transitions': 'true' },
              h('summary', null, `Activity (${d.transitions.length} transitions)`),
              h(KeyVal, {
                rows: d.transitions.map((t, i) => ({
                  key: `seq ${t.seq}`,
                  value: `${t.from ?? '·'} → ${t.to}${t.reason ? ` — ${String(t.reason).slice(0, 90)}` : ''}`,
                })),
              }))
            : null)
      }

      function BoardView({ data, onOpen, detailTask, replaySeq, commands, stoppable, onCommand, busy, onCreateGoal }) {
        const board = data?.views?.board
        const census = board?.census ?? null
        const goals = board?.goals ?? []
        const dispatchState = board?.system?.dispatchState ?? null
        // Exactly-one guard: RUNNING/UNKNOWN → Pause; PAUSED → Resume; UNKNOWN → guidance line only.
        const action = dispatchState === 'paused' ? 'resume' : 'pause'
        // Pause stays available even when the dispatch state is UNKNOWN (fresh
        // journal): pausing is idempotent and journalled, so an operator can
        // always close admission; resume only exists once a pause is known.
        const disabled = busy || !commands.has(`dispatch.${action}`)
        return h('div', { 'data-axio-view': 'board' },
          h('div', { 'data-axio-board-header': 'true' },
            h(SectionHead, {
              title: 'Work board',
              caption: goals.length === 0 ? undefined : `${goals.length} goal`,
            }),
            h('div', { className: 'ds-flex ds-gap-2 ds-items-center' },
              h(AxButton, {
                label: dispatchState === 'paused' ? 'Resume new tasks' : 'Pause new tasks',
                disabled,
                title: dispatchState === 'paused'
                  ? 'Reopen admission: the engine schedules ready tasks again'
                  : 'Close admission: no new task is dispatched (running tasks are untouched)',
                onClick: () => onCommand(`dispatch.${action}`, {}),
                attributes: { 'data-axio-dispatch-cmd': `dispatch.${action}` },
              }),
              dispatchState == null
                ? h('span', { className: 'ax-row-meta' }, 'admission state: ',
                  h(Unknown, { what: 'dispatchState (no pause/resume event yet)' }))
                : null)),
          // The census is diagnostic detail, not primary content: it collapses
          // into a disclosure so the board reads as goals and tasks first.
          h('details', { 'data-axio-census': 'true', className: 'ax-details' },
            h('summary', null,
              `${census?.boardCards ?? UNKNOWN} goal · ${census?.tasks ?? UNKNOWN} task · ${census?.members ?? UNKNOWN} executor`,
              census?.reconcile
                ? (census.reconcile.consistent ? ' ✓ consistent' : ' ⚠ count mismatch')
                : ''),
            h('div', { className: 'ax-body-text ds-mt-2' },
              'A board card is a goal · a member is an executor group · Hub subtasks are internal runs inside the Hub, not bridge tasks.',
              h('div', { className: 'ds-mt-1' }, census?.relationNote ?? h(Unknown, { what: 'census relationNote' })))),
          goals.length === 0
            ? h(EmptyState, {
              what: 'No goals yet',
              hint: 'Create a goal in Work to start orchestrating. Goals, tasks, and their execution status will appear here.',
              action: h(AxButton, { label: 'Go to Work', variant: 'primary', onClick: () => setTab('work') }),
            })
            : null,
          goals.map((goal) => h('div', { key: goal.goalId, 'data-axio-goal': goal.goalId },
            h('div', {
              className: 'ax-goal-head',
              onClick: () => onOpen({ kind: 'goal', id: goal.goalId }),
              role: 'button', tabIndex: 0, 'aria-label': `Open goal ${goal.goalId}`,
              onKeyDown: (event) => {
                if (event.key !== 'Enter' && event.key !== ' ') return
                event.preventDefault()
                onOpen({ kind: 'goal', id: goal.goalId })
              },
            },
              h('div', { className: 'ds-min-w-0' },
                h('h3', { 'data-axio-board-title': 'true' }, goal.text ?? goal.goalId),
                h('div', { className: 'ax-goal-meta' },
                  h('span', { 'data-axio-goal-tasks': String(goal.tasks?.length ?? 0) }, `${goal.tasks?.length ?? 0} task`),
                  h(VerdictChip, { verdict: goal.verdict }))),
              h('span', { className: 'ax-caption ds-truncate ds-break-words' }, goal.goalId)),
            goal.tasks.map((t) => h(TaskCard, { key: t.taskId, task: t, onOpen, selected: t.taskId === detailTask, commands, stoppable, onCommand, busy })))))
      }

      /* ---------------- MEMBERS ---------------- */

      function MembersView({ data }) {
        const members = data?.views?.members?.members ?? []
        return h('div', { 'data-axio-view': 'members' },
          h(SectionHead, { title: 'Executors', caption: `${members.length} member · source: ${data?.views?.members?.source ?? UNKNOWN}` }),
          members.length === 0
            ? h(EmptyState, { what: 'No executors yet', hint: 'An executor appears here once the engine records its ownership of a task.' })
            : h('div', { className: 'ax-list' }, members.map((m) => h('div', {
                key: m.id, 'data-axio-member': m.id, 'data-axio-health': m.health?.state ?? UNKNOWN, className: 'ax-row',
              },
                h('div', { className: 'ax-row-head' },
                  h('span', { className: 'ax-row-title' }, m.id),
                  h('span', { 'data-axio-member-health': m.health?.state ?? UNKNOWN, className: 'ax-chip', 'data-tone': m.health?.state === 'ok' ? 'ok' : m.health?.state === 'degraded' ? 'bad' : 'muted' },
                    `health: ${m.health?.state ?? ''}`)),
                m.title ? h('div', { className: 'ax-row-meta' }, m.title) : null,
                h(KeyVal, {
                  rows: [
                    { key: 'app', value: m.app == null ? h(Unknown, { what: 'app' }) : m.app },
                    { key: 'model', value: m.model === UNKNOWN ? h(Unknown, { what: 'model' }) : m.model },
                    { key: 'capabilities', value: Array.isArray(m.capabilities) && m.capabilities.length ? m.capabilities.join(' · ') : h(Unknown, { what: 'capabilities catalog' }) },
                    { key: 'identity', value: (m.identity?.pids?.length ? `pid ${m.identity.pids.join(', ')}` : null) ?? (m.identity?.hubTaskIds?.length ? `hubTask ${m.identity.hubTaskIds.join(', ')}` : null) ?? h(Unknown, { what: 'executor identity' }) },
                    { key: 'owns', value: `${m.ownershipCount} task · dispatch ×${m.attempts?.dispatchCount ?? 0} · spawn ×${m.attempts?.spawnCount ?? 0}` },
                    { key: 'usage', value: m.usage?.tokensUnknown === true ? h(Unknown, { what: 'usage member' }) : `${m.usage?.usedTokens ?? 0} tokens (known)` },
                    { key: 'health basis', value: m.health?.basis ?? h(Unknown, { what: 'health basis' }) },
                  ],
                }),
                (m.tasks ?? []).length > 0
                  ? h('div', { className: 'ax-row-meta' }, m.tasks.map((t) => h('div', { key: t.taskId },
                      h(StatusChip, { status: t.status }), ' — ', t.name, ' (', t.taskId, ')')))
                  : null))))
      }

      /* ---------------- GRAPH ---------------- */

      /** Graph V2 Overview (P2): Level-1 flow từ model buildGraphV2 — CHỈ node
       * có event thật. Click executor/task mở Level-2 execution detail; click
       * vẫn route vào Inspector (C03). Không animation cho node đã xong. */
      function GraphV2View({ graphV2, onOpenNode, detailTask, onCreateGoal }) {
        const nodes = graphV2?.nodes ?? []
        const edges = graphV2?.edges ?? []
        const tasks = graphV2?.tasks ?? {}
        const [statusFilter, setStatusFilter] = useState('all')
        const [selectedNodeId, setSelectedNodeId] = useState(null)
        const [showMinimap, setShowMinimap] = useState(true)
        const byKind = (kind) => nodes.filter((n) => n.kind === kind)
        const KIND_LABEL = { goal: 'Goal', router: 'Router', executor: 'Executor', verify: 'Verification', review: 'Review', verdict: 'Verdict' }
        const statusTone = (status) => STATUS_TONE[status] ?? 'muted'
        const matchesFilter = (taskId) => statusFilter === 'all' || (tasks[taskId]?.status ?? UNKNOWN) === statusFilter
        const taskNode = (taskId) => matchesFilter(taskId) ? h('button', {
          type: 'button', key: taskId, className: 'ax-chip', 'data-axio-graphv2-task': taskId,
          'data-axio-graphv2-task-status': tasks[taskId]?.status ?? UNKNOWN,
          'data-tone': statusTone(tasks[taskId]?.status),
          onClick: () => onOpenNode(taskId),
          title: `Open task ${taskId} in the inspector`,
        }, `${tasks[taskId]?.name ?? taskId} · ${tasks[taskId]?.status ?? UNKNOWN}`) : null
        const flowNode = (node) => h('div', {
          key: node.id, className: 'ax-chip', 'data-axio-graphv2-node': node.kind,
          'data-tone': statusTone(node.status),
          title: `${KIND_LABEL[node.kind] ?? node.kind}: ${node.label}`,
        }, `${KIND_LABEL[node.kind] ?? node.kind} · ${node.label}`)
        const flow = []
        const goals = byKind('goal')
        const routers = byKind('router')
        const executors = byKind('executor')
        const verifies = byKind('verify')
        const reviews = byKind('review')
        const verdicts = byKind('verdict')
        const stage = (label, items) => items.filter(Boolean).length > 0 ? h('div', { key: label, className: 'ax-graphv2-stage', 'data-axio-graphv2-stage': label },
          h('div', { className: 'ax-caption' }, label),
          h('div', { className: 'ax-list' }, items)) : null
        flow.push(stage('Goal', goals.map(flowNode)))
        if (routers.length) flow.push(stage('Router', routers.map(flowNode)))
        if (executors.length) flow.push(stage('Executor', executors.map((n) => h('div', { key: n.id },
          flowNode(n),
          h('div', { className: 'ax-list' }, (n.taskIds ?? []).map(taskNode))))))
        if (verifies.length) flow.push(stage('Verification', verifies.map(flowNode)))
        if (reviews.length) flow.push(stage('Review', reviews.map(flowNode)))
        if (verdicts.length) flow.push(stage('Verdict', verdicts.map(flowNode)))
        const detail = detailTask != null && tasks[detailTask] ? tasks[detailTask] : null
        const byId = new Map(nodes.map((node) => [node.id, node]))
        const layout = { rowHeight: 92, nodeWidth: 176, nodeHeight: 56, colWidth: 216, padding: 24 }
        const kindOrder = ['goal', 'router', 'executor', 'verify', 'review', 'verdict']
        const rows = new Map(kindOrder.map((kind, index) => [kind, index]))
        const columns = new Map()
        const minimapPositions = new Map()
        for (const node of nodes) {
          const row = rows.get(node.kind) ?? kindOrder.length
          const col = columns.get(row) ?? 0
          columns.set(row, col + 1)
          minimapPositions.set(node.id, { row, col })
        }
        const position = (node) => {
          const point = minimapPositions.get(node.id) ?? { row: 0, col: 0 }
          return { x: layout.padding + point.col * layout.colWidth, y: layout.padding + point.row * layout.rowHeight }
        }
        const minimap = showMinimap && nodes.length > 0 ? h('section', { className: 'ax-graphv2-minimap', 'data-axio-graphv2-minimap': 'true', 'aria-label': 'Graph minimap' },
          h('div', { className: 'ax-caption' }, 'Minimap'),
          h('svg', { viewBox: `0 0 ${layout.padding * 2 + columns.size * layout.colWidth} ${layout.padding * 2 + kindOrder.length * layout.rowHeight}`, role: 'group', 'aria-label': `${nodes.length} graph nodes and ${edges.length} edges` },
            edges.map((edge) => {
              const from = byId.get(edge.from)
              const to = byId.get(edge.to)
              if (!from || !to) return null
              const a = position(from); const b = position(to)
              return h('line', { key: edge.id, x1: a.x + layout.nodeWidth / 2, y1: a.y + layout.nodeHeight / 2, x2: b.x + layout.nodeWidth / 2, y2: b.y + layout.nodeHeight / 2, className: 'ax-minimap-edge', 'data-axio-graphv2-minimap-edge': edge.id, 'data-tone': EDGE_STYLE[edge.kind]?.stroke ?? 'muted' })
            }),
            nodes.map((node) => {
              const point = position(node)
              const taskId = node.taskIds?.[0]
              const selected = node.id === selectedNodeId || (taskId != null && taskId === detailTask)
              return h('g', {
                key: node.id, transform: `translate(${point.x}, ${point.y})`, className: 'ax-minimap-node', 'data-axio-graphv2-minimap-node': node.id, 'data-selected': selected ? 'true' : undefined,
                role: taskId != null ? 'button' : undefined, tabIndex: taskId != null ? 0 : undefined,
                'aria-label': taskId != null ? `Open ${node.label} in the inspector` : undefined,
                onClick: taskId != null ? () => { setSelectedNodeId(node.id); onOpenNode(taskId) } : undefined,
                onKeyDown: taskId != null ? (event) => {
                  if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelectedNodeId(node.id); onOpenNode(taskId); return }
                  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return
                  event.preventDefault()
                  const buttons = [...event.currentTarget.ownerSVGElement.querySelectorAll('[data-axio-graphv2-minimap-node][role="button"]')]
                  const offset = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1
                  const target = buttons[(buttons.indexOf(event.currentTarget) + offset + buttons.length) % buttons.length]
                  target?.focus()
                } : undefined,
              }, h('title', null, node.label), h('rect', { width: layout.nodeWidth, height: layout.nodeHeight, rx: 6, 'data-tone': statusTone(node.status) }))
            }))) : null
        return h('div', { 'data-axio-view': 'graph', 'data-axio-view-variant': 'graph-v2' },
          h(SectionHead, { title: 'Orchestration overview', caption: `${nodes.length} node · ${edges.length} edge · built only from canonical events (no synthetic nodes)` }),
          nodes.length === 0 ? h(EmptyState, { what: 'Nothing to draw yet', hint: 'Create a goal in Work. Goals, executors and review results appear here as journal events are recorded.', action: h(AxButton, { label: 'Go to Work', variant: 'primary', onClick: onCreateGoal }) }) : null,
          nodes.length > 0 ? h('div', { 'data-axio-graphv2-filter': 'true', className: 'ds-flex ds-items-center ds-gap-2 ds-mb-2' },
            h('label', { htmlFor: 'axio-graphv2-status-filter', className: 'ax-caption' }, 'Filter tasks by state'),
            h('select', {
              id: 'axio-graphv2-status-filter',
              value: statusFilter,
              onChange: (e) => setStatusFilter(e.target.value),
            },
              h('option', { value: 'all' }, 'All states'),
              h('option', { value: 'running' }, 'Running'),
              h('option', { value: 'done' }, 'Done'),
              h('option', { value: 'failed' }, 'Failed'),
              h('option', { value: 'blocked' }, 'Blocked'))) : null,
          nodes.length > 0 ? h('div', { 'data-axio-graphv2-filter': 'true', className: 'ds-flex ds-items-center ds-gap-2 ds-mb-2' },
            h('label', { htmlFor: 'axio-graphv2-minimap-toggle', className: 'ax-caption' }, 'Minimap'),
            h('input', {
              type: 'checkbox',
              id: 'axio-graphv2-minimap-toggle',
              checked: showMinimap,
              onChange: (e) => setShowMinimap(e.target.checked),
              'aria-label': 'Show minimap'
            })) : null,
          nodes.length > 0 ? h('div', { 'data-axio-graphv2-flow': 'true', role: 'list', 'aria-label': 'Orchestration graph overview' }, flow) : null,
          minimap,
          detail ? h('div', { 'data-axio-graphv2-detail': 'true', role: 'region', 'aria-label': `Execution detail ${detail.taskId}` },
            h(SectionHead, { title: `Execution detail — ${detail.name}`, caption: `executor ${detail.executorId} · attempt ${detail.attempt ?? UNKNOWN} · runId ${detail.runId ?? UNKNOWN}` }),
            h(KeyVal, {
              rows: [
                { key: 'model', value: detail.model ?? h(Unknown, { what: 'model' }) },
                { key: 'provider', value: detail.provider ?? h(Unknown, { what: 'provider' }) },
                { key: 'usage (tokens)', value: detail.usage ?? h(Unknown, { what: 'token usage' }) },
                { key: 'status', value: detail.status },
                { key: 'runId', value: detail.runId ?? h(Unknown, { what: 'runId' }) },
                { key: 'sessionId (trace)', value: detail.sessionId ?? h(Unknown, { what: 'native session id — observability trace correlation (E03)' }) },
                { key: 'artifact', value: detail.artifact ?? h(Unknown, { what: 'artifact' }) },
                { key: 'verify', value: detail.verify ? `passed: ${detail.verify.passed} (source: ${detail.verify.source ?? UNKNOWN})` : h(Unknown, { what: 'verification' }) },
                { key: 'review', value: detail.review ? `${detail.review.verdict ?? UNKNOWN} (${detail.review.reviewer ?? UNKNOWN})` : h(Unknown, { what: 'review' }) },
              ],
            }),
            h('div', { className: 'ax-list', 'data-axio-graphv2-tools': 'true' },
              h('div', { className: 'ax-caption' }, `Tool calls (${detail.toolCalls.length}/${detail.toolCallsTotal}${detail.toolCallsBounded ? ' — bounded' : ''})`),
              detail.toolCalls.map((call, index) => h('div', { key: index, className: 'ax-row', 'data-axio-graphv2-tool': call.name ?? UNKNOWN },
                h('span', { className: 'ax-row-title' }, call.name ?? UNKNOWN),
                h('span', { className: 'ax-row-meta' },
                  `adapter: ${call.adapter ?? UNKNOWN} · validated: ${call.validated} · permission: ${call.permitted ?? UNKNOWN} · executed: ${call.executed} · ok: ${call.ok}`,
                  call.modelRequestId ? ` · modelRequestId: ${call.modelRequestId}` : ''))))) : null)
      }

      function GraphView({ data, onOpenNode, detailTask, onCreateGoal }) {
        const graph = data?.views?.graph
        const nodes = graph?.nodes ?? []
        const edges = graph?.edges ?? []
        const viewport = useRef(null)
        const drag = useRef(null)
        const [panning, setPanning] = useState(false)
        const [zoom, setZoom] = useState(1)
        const adjustZoom = (factor) => setZoom((value) => Math.max(0.15, Math.min(2.5, value * factor)))
        const fit = () => {
          const pane = viewport.current
          setZoom(Math.min(1, pane.clientWidth / width, pane.clientHeight / height))
          pane.scrollTo(0, 0)
        }
        const startPan = (event) => {
          if (event.pointerType !== 'mouse' || event.button !== 0 || event.target.closest('[data-axio-node]')) return
          const pane = event.currentTarget
          drag.current = { id: event.pointerId, x: event.clientX + pane.scrollLeft, y: event.clientY + pane.scrollTop }
          pane.setPointerCapture(event.pointerId)
          setPanning(true)
        }
        const endPan = () => {
          drag.current = null
          setPanning(false)
        }
        // Wider columns and rows than the sidebar-era defaults: the graph now
        // owns a full-width column, and 132px columns left most of it empty.
        const L = graph?.layout ?? { rowHeight: 92, nodeWidth: 176, nodeHeight: 56, colWidth: 216, padding: 24 }
        const maxRow = nodes.reduce((m, n) => Math.max(m, n.row ?? 0), 0)
        const maxCol = nodes.reduce((m, n) => Math.max(m, n.col ?? 0), 0)
        const width = L.padding * 2 + (maxCol + 1) * L.colWidth
        const height = L.padding * 2 + (maxRow + 1) * L.rowHeight
        const pos = (n) => ({
          x: L.padding + (n.col ?? 0) * L.colWidth,
          y: L.padding + (n.row ?? 0) * L.rowHeight,
        })
        const toneFor = (n) => {
          if (n.type === 'worker') return STATUS_TONE[n.status] ?? 'muted'
          if (n.type === 'goal') return 'accent'
          if (n.type === 'planner' || n.type === 'reviewer') return 'warn'
          if (n.type === 'artifact') return 'muted'
          return 'bad'
        }
        const byId = new Map(nodes.map((n) => [n.id, n]))
        const goals = new Map((data?.views?.board?.goals ?? []).map((goal) => [goal.goalId, goal.text]))
        return h('div', { 'data-axio-view': 'graph' },
          h('div', { 'data-axio-graph-header': 'true' },
            h(SectionHead, { title: 'Dispatch graph', caption: nodes.length === 0 ? undefined : `${nodes.length} node · ${edges.length} edge` }),
            nodes.length > 0 ? h('div', { 'data-axio-graph-controls': 'true', role: 'group', 'aria-label': 'Graph view controls' },
              h(AxButton, { label: '−', size: 'sm', title: 'Zoom out', onClick: () => adjustZoom(1 / 1.25), disabled: zoom <= 0.15, attributes: { 'aria-label': 'Zoom out' } }),
              h(AxButton, { label: '+', size: 'sm', title: 'Zoom in', onClick: () => adjustZoom(1.25), disabled: zoom >= 2.5, attributes: { 'aria-label': 'Zoom in' } }),
              h(AxButton, { label: 'Fit', size: 'sm', title: 'Fit the graph to the canvas', onClick: fit, attributes: { 'aria-label': 'Fit the graph to the canvas' } }),
              h(AxButton, { label: Math.round(zoom * 100) + '%', size: 'sm', title: 'Reset zoom', onClick: () => setZoom(1), attributes: { 'aria-label': 'Reset zoom' } })) : null),
          nodes.length > 0 ? h('div', { 'data-axio-graph-legend': 'true' },
            Object.entries(EDGE_STYLE).map(([kind, style]) => h('span', { key: kind, className: 'ax-legend-item' },
              h('span', {
                className: 'ax-legend-swatch',
                'data-tone': style.stroke,
                style: style.dash ? { borderTopStyle: 'dashed' } : undefined,
              }),
              kind))) : null,
          nodes.length === 0
            ? h(EmptyState, {
              what: 'Nothing to draw yet',
              hint: 'Create a goal in Work. Goals, tasks and their relationships appear here as work runs.',
              action: h(AxButton, { label: 'Go to Work', variant: 'primary', onClick: onCreateGoal }),
            })
            : null,
          nodes.length > 0 ? h('div', {
            ref: viewport, 'data-axio-graph-scroll': 'true', 'data-panning': panning || undefined,
            tabIndex: 0, role: 'region', 'aria-label': 'Scrollable graph canvas',
            onPointerDown: startPan,
            onPointerMove: (event) => {
              const active = drag.current
              if (active?.id === event.pointerId) event.currentTarget.scrollTo(active.x - event.clientX, active.y - event.clientY)
            },
            onPointerUp: endPan, onPointerCancel: endPan, onLostPointerCapture: endPan,
          },
            h('svg', { 'data-axio-graph': 'true', width: width * zoom, height: height * zoom, viewBox: '0 0 ' + width + ' ' + height },
              h('defs', null,
                Object.entries(EDGE_STYLE).map(([kind, style]) => h('marker', { key: kind, id: `axio-arrow-${kind}`, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 6, markerHeight: 6, orient: 'auto-start-reverse' },
                  h('path', { d: 'M 0 0 L 10 5 L 0 10 z', className: 'ax-edge-marker', 'data-tone': style.stroke })))),
              edges.map((e) => {
                const a = byId.get(e.from); const b = byId.get(e.to)
                if (!a || !b) return null
                const pa = pos(a); const pb = pos(b)
                const horizontal = pa.y === pb.y && pa.x !== pb.x
                const rightward = pb.x > pa.x
                const upward = pb.y < pa.y
                const x1 = pa.x + (horizontal ? (rightward ? L.nodeWidth : 0) : L.nodeWidth / 2)
                const x2 = pb.x + (horizontal ? (rightward ? 0 : L.nodeWidth) : L.nodeWidth / 2)
                const y1 = pa.y + (horizontal ? L.nodeHeight / 2 : upward ? 0 : L.nodeHeight)
                const y2 = pb.y + (horizontal ? L.nodeHeight / 2 : upward ? L.nodeHeight : 0)
                const bend = (y1 + y2) / 2
                const bendX = (x1 + x2) / 2
                return h('path', {
                  key: e.id, 'data-axio-edge': e.kind, fill: 'none', className: 'ax-edge',
                  'data-tone': EDGE_STYLE[e.kind]?.stroke ?? 'muted',
                  d: horizontal
                    ? 'M ' + x1 + ' ' + y1 + ' C ' + bendX + ' ' + y1 + ', ' + bendX + ' ' + y2 + ', ' + x2 + ' ' + y2
                    : 'M ' + x1 + ' ' + y1 + ' C ' + x1 + ' ' + bend + ', ' + x2 + ' ' + bend + ', ' + x2 + ' ' + y2,
                  strokeWidth: e.kind === 'recovery' ? 2.5 : 2,
                  strokeDasharray: EDGE_STYLE[e.kind]?.dash ?? undefined,
                  markerEnd: `url(#axio-arrow-${e.kind})`,
                })
              }),
              nodes.map((n) => {
                const p = pos(n)
                const isWorker = n.type === 'worker'
                const clickable = isWorker && n.taskId != null && typeof onOpenNode === 'function'
                const fullLabel = String((n.type === 'goal' ? goals.get(n.goalId) : n.path) ?? n.label ?? n.id)
                const label = h('text', { x: L.nodeWidth / 2, y: isWorker ? 20 : 24, textAnchor: 'middle', fontSize: TYPE.meta, className: 'ax-node-label' },
                  fullLabel.length > 24 ? fullLabel.slice(0, 23) + '…' : fullLabel)
                const sub = isWorker
                  ? h('text', { x: L.nodeWidth / 2, y: 38, textAnchor: 'middle', fontSize: TYPE.meta, className: 'ax-node-sub' },
                    `${STATUS_LABEL[n.status] ?? n.status ?? UNKNOWN}${n.executor ? ` · ${EXECUTOR_LABEL[n.executor] ?? n.executor}` : ''}`)
                  : (n.type === 'planner' && Array.isArray(n.rules) && n.rules.length
                    ? h('text', { x: L.nodeWidth / 2, y: 38, textAnchor: 'middle', fontSize: TYPE.meta, className: 'ax-node-sub' }, n.rules.join(', ').slice(0, 26))
                    : null)
                return h('g', {
                  key: n.id,
                  'data-axio-node': n.id,
                  'data-axio-node-type': n.type,
                  'data-tone': toneFor(n),
                  'data-selected': n.taskId != null && n.taskId === detailTask ? 'true' : undefined,
                  className: 'ax-node',
                  transform: `translate(${p.x}, ${p.y})`,
                  onClick: clickable ? () => onOpenNode(n.taskId) : undefined,
                  tabIndex: clickable ? 0 : undefined,
                  role: clickable ? 'button' : undefined,
                  'aria-label': clickable ? fullLabel + ' · ' + (STATUS_LABEL[n.status] ?? n.status ?? UNKNOWN) : undefined,
                  'aria-expanded': clickable ? n.taskId === detailTask : undefined,
                  onKeyDown: clickable ? (event) => {
                    if (event.key !== 'Enter' && event.key !== ' ') return
                    event.preventDefault()
                    onOpenNode(n.taskId)
                  } : undefined,
                },
                  h('title', null, fullLabel),
                  h('rect', { width: L.nodeWidth, height: L.nodeHeight, rx: 8, strokeDasharray: n.type === 'unknown' ? '4,3' : undefined }),
                  label,
                  sub)
              }))) : null)
      }

      /* ---------------- REPLAY ---------------- */

      function ReplayView({ data, replaySeq, setReplaySeq, replayData, replayLoading, replayError, onRetry, onCreateGoal }) {
        const timeline = data?.timeline ?? []
        const headSeq = data?.headSeq ?? 0
        // marker crash: seq của event interrupted ĐẦU TIÊN (trước đó 1 nhịp = TRƯỚC crash)
        const crashSeq = timeline.find((e) => e.type === 'axio.task.interrupted')?.seq ?? null
        const shown = replaySeq == null ? data : replayData?.seq === replaySeq ? replayData.body : null
        const currentError = replaySeq != null && replayError?.seq === replaySeq
        const board = shown?.views?.board
        // tasks nằm trong goals[].tasks (board view shape) — flatten để snapshot hiển thị.
        const snapTasks = (board?.goals ?? []).flatMap((g) => g.tasks ?? [])
        const currentSeq = replaySeq ?? headSeq
        const step = (label, target, ariaLabel, disabled) => h(AxButton, {
          label,
          size: 'sm',
          disabled,
          onClick: () => setReplaySeq(target),
          attributes: { 'aria-label': ariaLabel },
        })
        return h('div', { 'data-axio-view': 'replay' },
          h(SectionHead, {
            title: 'Replay',
            caption: `state rebuilt at eventSeq through foldEvents (read-only, side effects never re-executed). head = ${headSeq}`,
          }),
          h('div', { className: 'ax-stepper ds-flex ds-items-center ds-gap-2', role: 'group', 'aria-label': 'Replay transport' },
            h(AxButton, { label: '● Live', size: 'sm', onClick: () => setReplaySeq(null), attributes: { 'data-axio-replay-live': 'true', 'aria-pressed': replaySeq == null ? 'true' : 'false', 'aria-label': 'Live mode' } }),
            step('Start', 0, 'Replay to the initial state before events', currentSeq === 0),
            step('Previous', Math.max(0, currentSeq - 1), 'Replay one event back', currentSeq === 0),
            h('span', { 'data-axio-replay-seq': 'current', className: 'ax-stepper-readout' },
              replaySeq == null ? `live @ ${headSeq}` : `seq ${replaySeq}/${headSeq}`),
            step('Next', Math.min(headSeq, currentSeq + 1), 'Replay one event forward', currentSeq >= headSeq),
            step('Latest', headSeq, 'Replay to the newest event', currentSeq >= headSeq),
            crashSeq != null
              ? [
                  h(AxButton, { key: 'bc', label: 'Before crash', size: 'sm', onClick: () => setReplaySeq(Math.max(0, crashSeq - 1)), attributes: { 'data-axio-replay-marker': 'before-crash', 'aria-label': 'Replay to before crash' } }),
                ]
              : h('span', { className: 'ax-caption' }, 'no crash event in history — the marker stays off')),
          replaySeq != null && (!shown || shown?.replay?.known === false)
            ? shown?.replay?.known === false
              ? h('div', { role: 'status', 'data-axio-replay-unavailable': 'true' }, `Snapshot at seq ${replaySeq} is beyond the available history.`)
              : h('div', { role: currentError ? 'alert' : 'status', 'data-axio-replay-unavailable': 'true' },
              currentError ? `Could not load snapshot at seq ${replaySeq}. ` : `Loading snapshot at seq ${replaySeq}…`,
              currentError ? h(AxButton, { label: 'Retry', size: 'sm', onClick: onRetry, attributes: { 'aria-label': 'Retry loading snapshot' } }) : null)
            : h(Card, { attributes: { 'data-axio-replay-snapshot': 'true', 'aria-busy': replayLoading ? 'true' : undefined } },
            h('div', { className: 'ax-caption' },
              replaySeq == null ? 'viewing live' : `snapshot @ seq ${replaySeq}${shown?.replay?.known === false ? ' — seq beyond head: data shows UNKNOWN' : ''}`),
            h('div', { className: 'ds-mt-2' },
              h('span', { className: 'ax-caption' }, 'state: '),
              snapTasks.length === 0
                ? h('span', { className: 'ax-row-meta' }, 'no task yet (no events at this seq)')
                : h('div', { className: 'ax-task-facts' }, snapTasks.map((t) => h('span', {
                  key: t.taskId, 'data-axio-replay-task-status': `${t.name}:${t.status}`, className: 'ax-fact-chip',
                }, h(StatusChip, { status: t.status }), ' ', t.name)))),
            h('div', { className: 'ds-mt-2' },
              h('span', { className: 'ax-caption' }, 'goal verdict: '),
              (board?.goals ?? []).map((g) => g.verdict).filter(Boolean).length
                ? h('div', { className: 'ax-task-facts' }, (board?.goals ?? []).map((g) => h('span', {
                  key: g.goalId, 'data-axio-replay-goal-verdict': g.verdict ?? UNKNOWN, className: 'ax-fact-chip',
                }, h(VerdictChip, { verdict: g.verdict }))))
                : h('span', { className: 'ax-row-meta' }, 'no verdict yet')),
            h('div', { className: 'ds-mt-2' },
              h('span', { className: 'ax-caption' }, 'graph: '),
              h('span', { className: 'ax-row-meta' },
                `${shown?.views?.graph?.counts?.nodes ?? UNKNOWN} node · ${shown?.views?.graph?.counts?.edges ?? UNKNOWN} edge · agents exchange: ${Array.isArray(shown?.views?.agents?.exchanges) ? shown.views.agents.exchanges.length : UNKNOWN}`))),
          h('div', { 'data-axio-replay-timeline': 'true', className: 'ax-timeline' },
            timeline.length === 0
              ? h(EmptyState, { what: 'No journal events yet', hint: 'Create a goal in Work. Its canonical events will appear here for read-only replay.', action: h(AxButton, { label: 'Go to Work', variant: 'primary', onClick: onCreateGoal }) })
              : h('div', { className: 'ax-timeline-track' },
                  [...timeline].reverse().map((e) => h('div', {
                    key: e.seq,
                    'data-axio-timeline-row': e.seq,
                    'aria-current': replaySeq === e.seq ? 'true' : undefined,
                    className: 'ax-timeline-event',
                    onClick: () => setReplaySeq(e.seq),
                    role: 'button',
                    tabIndex: 0,
                    'aria-label': `Replay to event ${e.seq}: ${e.type}`,
                    onKeyDown: (ev) => {
                      if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); setReplaySeq(e.seq); return }
                      if (ev.key !== 'ArrowUp' && ev.key !== 'ArrowDown') return
                      ev.preventDefault()
                      const rows = [...ev.currentTarget.parentElement.querySelectorAll('[data-axio-timeline-row]')]
                      const offset = ev.key === 'ArrowUp' ? -1 : 1
                      const target = rows[(rows.indexOf(ev.currentTarget) + offset + rows.length) % rows.length]
                      target?.focus()
                    },
                  },
                    h('span', { className: 'ax-timeline-seq' }, e.seq),
                    h('span', { className: 'ax-timeline-type' }, e.type),
                    h('span', null, e.taskId ? String(e.taskId).split('-').slice(-1)[0] : (e.goalId ? 'goal' : '')))
                  ))
        )
      )
    }

      /* ---------------- SHARED AGENT BOARD ---------------- */

      function AgentsView({ data, onCreateGoal, onOpenReplay }) {
        const agents = data?.views?.agents
        const rows = agents?.exchanges ?? []
        const kindTone = { review: 'warn', repair: 'bad', recovery: 'warn', reconcile: 'accent', verdict: 'ok' }
        return h('div', { 'data-axio-view': 'agents' },
          h(SectionHead, {
            title: 'Agent Exchanges',
            caption: `${rows.length} exchange${rows.length !== 1 ? 's' : ''} · ${agents?.source ?? UNKNOWN}${agents?.note ? ` · ${agents.note}` : ''}`,
          }),
          rows.length === 0
            ? h(EmptyState, {
              what: 'No agent exchanges yet',
              hint: 'Exchanges are created when a review verdict is issued, a repair runs, or a recovery/reconcile occurs. Each exchange links to the journal seq for verification.',
              action: onCreateGoal ? h(AxButton, { label: 'Go to Work', variant: 'primary', onClick: onCreateGoal }) : null,
            })
            : h('div', { className: 'ax-list' }, rows.map((x) => h('button', {
              type: 'button', key: x.seq, 'data-axio-agent-row': x.kind, 'data-axio-agent-seq': x.seq, className: 'ax-row',
              'aria-label': `Replay ${x.kind} exchange at event ${x.seq}`,
              onClick: () => onOpenReplay?.(x.seq),
            },
              h('div', { className: 'ax-row-head' },
                h('span', { className: 'ax-row-title' }, x.kind),
                h('span', { className: 'ax-row-meta' }, `#${x.seq} · ${new Date(x.at).toLocaleTimeString()}`)),
              h('div', { className: 'ax-row-meta' }, h('b', null, x.from), ' → ', h('b', null, x.to ?? UNKNOWN)),
              h('div', { className: 'ax-row-meta' }, x.summary))))
        )
      }

      /* ---------------- GOAL CENTER (tạo goal từ UI — cùng permissions Peer) ---------------- */

      // Routing contract quyết executor (R1/R2) — composer chỉ khai nghiệp vụ:
      // multi-step + verify độc lập ⇒ Hub orchestrator; trivial/focused ⇒ DSH
      // agent-loop (dispatch DSH bị host này từ chối vì sẽ spawn model-backed CLI —
      // hiển thị đúng lý do, không giả vờ gửi được).
      function GoalView({ busy, onCreateGoal, lastAck, ready = true }) {
        const [text, setText] = useState('')
        const [artifactPath, setArtifactPath] = useState('')
        const [complexity, setComplexity] = useState('multi-step')
        const [independent, setIndependent] = useState(true)
        const [budget, setBudget] = useState('')
        // A task can only verify an artifact it declared: without a write spec
        // the reviewer rejects with diff-missing, so the composer states the
        // artifact up front instead of guaranteeing a failed goal.
        const needsArtifact = complexity === 'focused' || complexity === 'dispatcher'
        const tokenBudget = complexity === 'dispatcher' && budget !== '' ? Number(budget) : undefined
        const validBudget = tokenBudget === undefined || (Number.isSafeInteger(tokenBudget) && tokenBudget >= 0)
        const canCreate = ready && validBudget && text.trim().length > 0 && !busy && (!needsArtifact || artifactPath.trim().length > 0)
        return h('form', {
          'data-axio-view': 'goal',
          onSubmit: (event) => {
            event.preventDefault()
            if (!canCreate) return
            onCreateGoal({ text: text.trim(), artifactPath: artifactPath.trim(), complexity, tokenBudget, needsIndependentVerify: complexity === 'multi-step' ? independent : undefined })
          },
        },
          h(SectionHead, { title: 'Create a goal', caption: 'The outcome you want, and how it should be checked.' }),
          h('label', { htmlFor: 'axio-goal-input', className: 'ax-caption' }, 'The outcome you want'),
          h('textarea', {
            id: 'axio-goal-input',
            'data-axio-goal-text': 'true',
            value: text,
            placeholder: 'Example: Review the session-creation flow and record every reproducible failure.',
            onChange: (e) => setText(e.target.value),
            rows: 5,
          }),
          h('div', { 'data-axio-goal-options': 'true' },
            h('label', null, 'Execution',
              h('select', {
                'data-axio-goal-complexity': 'true',
                value: complexity,
                onChange: (e) => setComplexity(e.target.value),
              },
                h('option', { value: 'multi-step' }, 'Multi-step orchestration'),
                h('option', { value: 'focused' }, 'Focused task'),
                h('option', { value: 'dispatcher' }, 'Model and tools'))),
            complexity === 'multi-step'
              ? h('label', null,
                h('input', { type: 'checkbox', 'data-axio-goal-verify': 'true', id: 'axio-goal-verify', checked: independent, onChange: (e) => setIndependent(e.target.checked) }), 'Independent verify')
              : h('label', { htmlFor: 'axio-goal-artifact' }, 'Output path',
                h('input', {
                  type: 'text',
                  'data-axio-goal-artifact': 'true', id: 'axio-goal-artifact',
                  value: artifactPath,
                  placeholder: 'notes/out.md',
                  onChange: (e) => setArtifactPath(e.target.value),
                })),
            complexity === 'dispatcher' ? h('label', { htmlFor: 'axio-goal-budget' }, 'Token budget',
              h('input', { type: 'number', min: 0, step: 1, 'data-axio-goal-budget': 'true', id: 'axio-goal-budget', value: budget,
                placeholder: 'Not declared', onChange: (event) => setBudget(event.target.value) }),
              h('small', null, 'Stops before the next call once the budget is spent; an in-flight request may exceed it.')) : null,
            h(AxButton, {
              label: busy ? 'Sending…' : 'Send goal',
              variant: 'primary',
              type: 'submit',
              disabled: !canCreate,
              onClick: undefined,
              attributes: { 'data-axio-goal-create': 'true' },
            })),
          lastAck
            ? h('div', {
                'data-axio-goal-ack': lastAck.ok ? 'ok' : 'error',
                role: lastAck.ok ? 'status' : 'alert',
                className: 'ax-ack',
                'data-tone': lastAck.ok ? 'ok' : 'bad',
              }, lastAck.text)
            : null)
      }

      /** Contextual Inspector — switches among task evidence, executor health,
       * and goal summary depending on what the user clicked. Falls back to
       * Overview when nothing is selected or the target cannot be resolved. */
      function GoalSummary({ goal, onClose }) {
        if (!goal) return null
        const tasks = goal.tasks ?? []
        return h('div', { 'data-axio-detail': 'true', 'data-axio-detail-goal': goal.goalId },
          h('div', { className: 'ax-detail-head' },
            h('h3', { 'data-axio-detail-title': 'true' }, goal.text ?? goal.goalId),
            h(AxButton, { label: 'Close', variant: 'ghost', size: 'sm', onClick: onClose, attributes: { 'data-axio-detail-close': 'true' } })),
          h('div', { className: 'ax-inspector-section' },
            h('h4', null, 'Goal'),
            h(KeyVal, { rows: [
              { key: 'verdict', value: goal.verdict ? h(VerdictChip, { verdict: goal.verdict }) : h(Unknown, { what: 'verdict' }) },
              { key: 'id', value: goal.goalId },
              ...(goal.createdAt ? [{ key: 'created', value: goal.createdAt }] : []),
              ...(goal.verdictAt ? [{ key: 'decided', value: goal.verdictAt }] : []),
            ]})),
          h('div', { className: 'ax-inspector-section' },
            h('h4', null, `Tasks (${tasks.length})`),
            tasks.length === 0
              ? h('p', { className: 'ax-row-meta' }, 'No tasks yet.')
              : h('div', { className: 'ax-list' }, tasks.map((t) => h('div', { key: t.taskId, 'data-axio-summary-task': t.taskId, className: 'ax-row' },
                h('div', { className: 'ax-row-head' },
                  h('span', { className: 'ax-row-title' }, t.name ?? t.taskId),
                  h(StatusChip, { status: t.status })))))),
        )
      }

      /** Run-level detail: health derived from owned tasks, runtime catalog +
       * declared budget, capabilities, plus a task list with live status chips. */
      function ExecutorDetail({ ex, data, onClose }) {
        if (!ex) return null
        const membersById = (data?.views?.members?.members ?? []).reduce((acc, m) => { acc[m.id] = m; return acc }, {})
        const member = membersById[ex.id]
        const tasks = ex.ownershipCount > 0
          ? ((member?.tasks ?? [])).map((t) => ({ taskId: t.taskId, name: t.name, status: t.status }))
          : []
        const busyCount = tasks.filter((t) => t.status !== 'done').length
        const doneCount = tasks.filter((t) => t.status === 'done').length
        return h('div', { 'data-axio-detail': 'true', 'data-axio-detail-executor': ex.id },
          h('div', { className: 'ax-detail-head' },
            h('h3', { 'data-axio-detail-title': 'true' }, ex.title ?? ex.id),
            h(AxButton, { label: 'Close', variant: 'ghost', size: 'sm', onClick: onClose, attributes: { 'data-axio-detail-close': 'true' } })),
          h('div', { className: 'ax-inspector-section' },
            h('h4', null, 'Runtime'),
            h(KeyVal, { rows: [
              { key: 'app', value: ex.app ?? h(Unknown, { what: 'runtime app' }) },
              { key: 'model', value: member?.model == null ? h(Unknown, { what: 'model' }) : member.model },
              ...(ex.latency ? [{ key: 'latency', value: String(ex.latency) }] : []),
              ...(ex.contextCapacity ? [{ key: 'contextCapacity', value: String(ex.contextCapacity) }] : []),
              ...(ex.costModel ? [{ key: 'costModel', value: String(ex.costModel) }] : []),
            ]})),
          h('div', { className: 'ax-inspector-section' },
            h('h4', null, 'Capability + ownership'),
            h(KeyVal, { rows: [
              { key: 'capabilities', value: Array.isArray(ex.capabilities) && ex.capabilities.length > 0 ? ex.capabilities.join(' · ') : h(Unknown, { what: 'capabilities' }) },
              { key: 'declared budget', value: ex.declared
                ? `${ex.declared.runtimeEnforcement ?? UNKNOWN} — hardCap ${String(ex.declared.hardCap)} · usageSignal ${String(ex.declared.usageSignal)}`
                : h(Unknown, { what: 'budget declaration (has never run)' }) },
              { key: 'tasks owned', value: `${ex.ownershipCount} total · ${busyCount} active · ${doneCount} done` },
              { key: 'health', tone: ex.health?.state === 'ok' ? 'ok' : ex.health?.state === 'degraded' ? 'bad' : undefined, value: `${ex.health?.state ?? UNKNOWN}${ex.health?.basis ? ` — ${ex.health.basis}` : ''}` },
            ]})),
          tasks.length > 0
            ? h('div', { className: 'ax-inspector-section' },
              h('h4', null, `Owned tasks (${tasks.length})`),
              h('div', { className: 'ax-list' }, tasks.map((t) => h('div', { key: t.taskId, 'data-axio-executor-task': t.taskId, className: 'ax-row' },
                h('div', { className: 'ax-row-head' },
                  h('span', { className: 'ax-row-title' }, t.name ?? t.taskId),
                  h(StatusChip, { status: t.status }))))))
            : h('div', { className: 'ax-inspector-section' },
              h('h4', null, 'Ownership'),
              h('p', { className: 'ax-row-meta' }, 'This executor has no recorded task ownership yet.'))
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
      // SHORT-NAMES rule: card head shows a compact name; adapter/runtime stays in
      // details so busy rows don't duplicate long strings across every card.
      function ExecutorCard({ ex, onOpen, commands, onCommand, busy }) {
        const declared = ex.declared
        const avail = ex.availability ?? null
        const tone = avail ? AVAILABILITY_TONE[avail.state] ?? 'muted' : 'muted'
        const availLabel = avail ? AVAILABILITY_LABEL[avail.state] ?? avail.state : UNKNOWN
        // G2: operator enable/disable lives in the journal (axio.adapter.*), so
        // ENABLED/DISABLED is a distinct fact from runtime health — a disabled
        // adapter can still be HEALTHY, and an enabled one OFFLINE.
        const disabled = ex.enabled === false
        const canTest = commands?.has?.('adapter.test') === true
        const canToggle = commands?.has?.(disabled ? 'adapter.enable' : 'adapter.disable') === true
        const stop = (fn) => (event) => { event.stopPropagation(); fn?.(event) }
        return h('div', {
              'data-axio-app': ex.id, className: 'ax-row', tabIndex: 0, role: 'button',
              'aria-label': `Inspect executor ${ex.id}`,
              onClick: () => onOpen?.({ kind: 'executor', id: ex.id }),
              onKeyDown: (event) => {
                if (event.key !== 'Enter' && event.key !== ' ') return
                event.preventDefault()
                onOpen?.({ kind: 'executor', id: ex.id })
              },
            },
          h('div', { className: 'ax-row-head' },
            h('span', { className: 'ax-row-title' }, EX_SHORT_NAME[ex.id] ?? ex.title ?? ex.id),
            h('span', { className: 'ds-flex ds-items-center ds-gap-2 ds-shrink-0' },
              h('span', { className: 'ax-avail-badge', 'data-tone': disabled ? 'danger' : tone }, disabled ? 'DISABLED' : availLabel),
              h(StatusChip, { status: ex.health?.state }))),
          ex.app ? h('div', { className: 'ax-row-meta' }, ex.app) : null,
          disabled && ex.disabledReason ? h('div', { className: 'ax-row-meta' }, `disabled: ${ex.disabledReason}`) : null,
          h(KeyVal, {
            rows: [
              { key: 'capabilities', value: Array.isArray(ex.capabilities) && ex.capabilities.length > 0 ? ex.capabilities.join(', ') : h(Unknown, { what: 'capabilities' }) },
              {
                key: 'budget',
                value: declared
                  ? `${declared.runtimeEnforcement ?? UNKNOWN} — hardCap ${String(declared.hardCap)} · usageSignal ${String(declared.usageSignal)}`
                  : h(Unknown, { what: 'budget capability (the executor has never run)' }),
              },
              { key: 'tasks', value: `${ex.ownershipCount} · health: ${ex.health?.state ?? UNKNOWN}${ex.health?.basis ? ` — ${ex.health.basis}` : ''}` },
              ...(avail?.basis ? [{ key: 'availability basis', value: avail.basis }] : []),
            ],
          }),
          (canTest || canToggle) ? h('div', { className: 'ax-row-actions ds-flex ds-gap-2 ds-mt-2' },
            canTest ? h(AxButton, {
              label: 'Test connection',
              disabled: busy,
              title: 'Probe the real runtime for this adapter; the answer carries its source',
              onClick: stop(() => onCommand?.('adapter.test', { adapterId: ex.id })),
              attributes: { 'data-axio-adapter-cmd': `adapter.test:${ex.id}` },
            }) : null,
            canToggle ? h(AxButton, {
              label: disabled ? 'Enable' : 'Disable',
              disabled: busy,
              title: disabled
                ? 'Re-enable: the engine schedules ready tasks for this adapter again'
                : 'Disable: no new task is admitted through this adapter (running tasks are untouched)',
              onClick: stop(() => onCommand?.(disabled ? 'adapter.enable' : 'adapter.disable', { adapterId: ex.id })),
              attributes: { 'data-axio-adapter-cmd': `${disabled ? 'adapter.enable' : 'adapter.disable'}:${ex.id}` },
            }) : null) : null)
      }

      // Raw journal counters moved here per P4 — they're diagnostics about the
      // projection pipeline, not user-visible executor state. Collapsed by default
      // so only operators who need them have to expand the box.
      function DiagnosticsBox({ sys, writer }) {
        if (!sys) return null
        const rows = [
          { key: 'journal events', value: String(sys.eventCount ?? UNKNOWN) },
          { key: 'journal headSeq', value: String(sys.headSeq ?? UNKNOWN) },
          { key: 'projection eventSeq', value: String(sys.eventSeq ?? UNKNOWN) },
          { key: 'goals / tasks', value: `${sys.goals ?? UNKNOWN} / ${sys.tasks ?? UNKNOWN}` },
          { key: 'dispatch pauses / resumes', value: `${sys.dispatchPauseCount ?? UNKNOWN} / ${sys.dispatchResumeCount ?? UNKNOWN}` },
          { key: 'budget declarations', value: String(sys.budgetDeclarations ?? UNKNOWN) },
          { key: 'journal writer', value: writer ?? h(Unknown, { what: 'writer (surface)' }) },
          { key: 'generatedAt', value: sys.generatedAt ?? h(Unknown, { what: 'generatedAt' }) },
        ]
        return h('details', { className: 'ax-diagnostics-box', open: false },
          h('summary', null, 'Diagnostics'),
          h(KeyVal, { rows }))
      }

      /** Unified Permission Dock: DSH approvals + Bridge permission/CLI grants + Full Access toggle. */
      function PermissionDockPanel({ data, commands, onCommand, busy }) {
        const [liveDock, setLiveDock] = useState(null)
        const [confirmOpen, setConfirmOpen] = useState(false)
        const [reasonInput, setReasonInput] = useState('')
        const headSeq = data?.headSeq ?? null

        useEffect(() => {
          if (typeof fetch !== 'function') return undefined
          let cancelled = false
          fetch('/axio-bridge/permissions/dock', { cache: 'no-store', credentials: 'same-origin' })
            .then((r) => (r.ok ? r.json() : null))
            .then((body) => { if (!cancelled && body?.ok === true) setLiveDock(body) })
            .catch(() => undefined)
          return () => { cancelled = true }
        }, [headSeq])

        const dock = liveDock ?? data?.views?.permissionDock ?? { fullAccess: { enabled: false }, items: [], summary: { total: 0, pending: 0, blocked: 0, fullAccessEnabled: false } }
        const fullAccess = dock.fullAccess ?? { enabled: false }
        const isFullAccess = fullAccess.enabled === true
        const canToggle = commands?.has?.('sandbox.toggleFullAccess') === true
        const items = Array.isArray(dock.items) ? dock.items : []

        return h('div', { className: 'ax-inspector-section', 'data-axio-permission-dock': 'true' },
          h(SectionHead, {
            title: 'Permission dock',
            caption: `${items.length} item${items.length === 1 ? '' : 's'} · full access ${isFullAccess ? 'ON' : 'OFF'}`,
          }),
          h('div', { className: 'ax-row ds-mb-3', 'data-axio-full-access-card': 'true' },
            h('div', { className: 'ax-row-head' },
              h('span', { className: 'ax-row-title' }, 'Sandbox Full Access'),
              h('span', { className: 'ax-avail-badge', 'data-tone': isFullAccess ? 'warn' : 'ok', 'data-axio-full-access-state': isFullAccess ? 'on' : 'off' },
                isFullAccess ? 'ON — FULL ACCESS' : 'OFF — RESTRICTED')),
            h(KeyVal, {
              rows: [
                { key: 'mode', value: isFullAccess ? 'full-access (unconfined)' : 'restricted (OS containment default)' },
                fullAccess.reason ? { key: 'audit reason', value: fullAccess.reason } : null,
                fullAccess.by ? { key: 'by', value: fullAccess.by } : null,
                (fullAccess.updatedAt || fullAccess.at) ? { key: 'updated', value: fullAccess.updatedAt ?? fullAccess.at } : null,
              ],
            }),
            h('div', { className: 'ax-row-actions ds-flex ds-gap-2 ds-mt-2' },
              h(AxButton, {
                label: isFullAccess ? 'Disable Full Access' : 'Enable Full Access',
                variant: isFullAccess ? 'outline' : 'primary',
                size: 'sm',
                disabled: busy || !canToggle,
                title: canToggle
                  ? 'Toggle sandbox full-access mode with an audited reason'
                  : 'sandbox.toggleFullAccess command unavailable on current plane surface',
                onClick: () => { setReasonInput(''); setConfirmOpen((open) => !open) },
                attributes: { 'data-axio-full-access-toggle': 'true' },
              })),
            confirmOpen
              ? h('div', { className: 'ds-mt-2', 'data-axio-full-access-confirm': 'true' },
                h('div', { className: 'ax-row-meta ds-mb-1' },
                  isFullAccess
                    ? 'Confirm returning sandbox execution to restricted mode.'
                    : 'Confirm enabling Full Access. An audited reason is required.'),
                h('input', {
                  type: 'text',
                  className: 'ds-input ds-input-sm',
                  'aria-label': 'Reason for toggling full access',
                  placeholder: 'Reason for toggling full access…',
                  value: reasonInput,
                  onChange: (e) => setReasonInput(e.target.value),
                  'data-axio-full-access-reason': 'true',
                }),
                h('div', { className: 'ds-flex ds-gap-2 ds-mt-2' },
                  h(AxButton, {
                    label: isFullAccess ? 'Confirm Disable' : 'Confirm Enable',
                    variant: 'primary',
                    size: 'sm',
                    disabled: busy || !reasonInput.trim(),
                    onClick: () => {
                      onCommand?.('sandbox.toggleFullAccess', { enabled: !isFullAccess, reason: reasonInput.trim() })
                      setConfirmOpen(false)
                      setReasonInput('')
                    },
                    attributes: { 'data-axio-full-access-submit': 'true' },
                  }),
                  h(AxButton, {
                    label: 'Cancel',
                    variant: 'ghost',
                    size: 'sm',
                    onClick: () => { setConfirmOpen(false); setReasonInput('') },
                  })))
              : null),
          items.length > 0
            ? h('div', { className: 'ax-list' }, items.map((item) => h('div', { key: item.id, className: 'ax-row', 'data-axio-permission-item': item.id, 'data-axio-permission-source': item.source },
              h('div', { className: 'ax-row-head' },
                h('span', { className: 'ax-row-title' }, item.title ?? item.id),
                h('span', { className: 'ds-flex ds-gap-2 ds-items-center' },
                  h('span', { className: 'ax-fact-chip' }, item.source ?? UNKNOWN),
                  h('span', { className: 'ax-chip', 'data-tone': item.status === 'blocked' ? 'bad' : item.status === 'pending' || item.status === 'active' ? 'warn' : 'ok' }, item.status ?? UNKNOWN))),
              h('div', { className: 'ax-row-meta' }, `${item.kind ?? UNKNOWN}${item.detail?.summary ? ` · ${item.detail.summary}` : ''}`),
              item.createdAt ? h('div', { className: 'ax-row-meta' }, item.createdAt) : null)))
            : h('p', { className: 'ax-row-meta' }, 'No pending permission items.'))
      }

      function AppsView({ data, commands, onCommand, busy, writer, onOpen, onClose }) {
        const [liveAdapters, setLiveAdapters] = useState(null)
        const apps = data?.views?.apps ?? null
        const sys = apps?.system ?? null
        const dispatchState = sys?.dispatchState ?? null
        // Exactly-one guard: same rule as BoardView.
        const action = dispatchState === 'paused' ? 'resume' : 'pause'
        // Pause stays available even when the dispatch state is UNKNOWN (fresh
        // journal): pausing is idempotent and journalled, so an operator can
        // always close admission; resume only exists once a pause is known.
        const disabled = busy || !commands.has(`dispatch.${action}`)
        useEffect(() => {
          if (typeof fetch !== 'function') return undefined
          let cancelled = false
          fetch('/axio-bridge/adapters', { cache: 'no-store', credentials: 'same-origin' })
            .then((r) => (r.ok ? r.json() : null))
            .then((body) => { if (!cancelled && body?.ok === true && Array.isArray(body.adapters)) setLiveAdapters(body.adapters) })
            .catch(() => undefined)
          return () => { cancelled = true }
        }, [data?.headSeq])
        const baseExecutors = apps?.executors ?? []
        const executors = useMemo(() => {
          if (!Array.isArray(liveAdapters) || liveAdapters.length === 0) return baseExecutors
          const byId = new Map(baseExecutors.map((ex) => [ex.id, ex]))
          return liveAdapters.map((adapter) => {
            const viewEx = byId.get(adapter.id) ?? {}
            return {
              ...viewEx,
              ...adapter,
              app: viewEx.app ?? adapter.description ?? adapter.binaryPath ?? null,
              ownershipCount: viewEx.ownershipCount ?? 0,
              health: viewEx.health ?? { state: adapter.probe?.state === 'HEALTHY' ? 'ok' : adapter.probe?.state === 'OFFLINE' ? 'degraded' : UNKNOWN, basis: adapter.probe?.detail ?? null },
              availability: adapter.probe ?? adapter.availability ?? viewEx.availability ?? null,
              declared: viewEx.declared ?? adapter.budget ?? null,
            }
          })
        }, [baseExecutors, liveAdapters])
        return h('div', { 'data-axio-view': 'apps' },
          h(SectionHead, { title: 'Executors', caption: `${executors.length} executor · source: ${liveAdapters ? '/axio-bridge/adapters + views' : (apps?.source ?? UNKNOWN)}` }),
          executors.length > 0
            ? h('div', { className: 'ax-list' }, executors.map((ex) => h(ExecutorCard, { key: ex.id, ex, onOpen, commands, onCommand, busy })))
            : h(EmptyState, { what: 'No executors registered', hint: 'The list comes from the catalog plus the journal; no executor has appeared yet.' }),
          h('div', { 'data-axio-apps-system': 'true', className: 'ax-inspector-section ds-mt-5' },
            h(SectionHead, { title: 'System' }),
            h('div', { className: 'ds-flex ds-gap-2 ds-items-center ds-mb-3' },
              h(AxButton, {
                label: dispatchState === 'paused' ? 'Resume new tasks' : 'Pause new tasks',
                disabled,
                title: dispatchState === 'paused'
                  ? 'Reopen admission: the engine schedules ready tasks again'
                  : 'Close admission: no new task is dispatched (running tasks are untouched)',
                onClick: () => onCommand(`dispatch.${action}`, {}),
                attributes: { 'data-axio-apps-cmd': `dispatch.${action}` },
              }),
              dispatchState == null
              ? h('span', { className: 'ax-row-meta' }, 'admission state: ',
                h(Unknown, { what: 'dispatchState (no pause/resume event yet)' }))
              : null),
            h(DiagnosticsBox, { sys, writer })),
          h(PermissionDockPanel, { data, commands, onCommand, busy })
        )
      }
      /* ────────────────────────────────────────────────────────────────────────
         PREMIUM APP SHELL COMPONENTS (DAY 2)
         ──────────────────────────────────────────────────────────────────────── */

      /**
       * Command Palette — global search + commands (⌘K)
       * Searches views, commands, recent goals, apps; keyboard navigable
       */
      function CommandPalette({ isOpen, onClose, onSelect, recentGoals, availableCommands, currentView }) {
        const [query, setQuery] = useState('')
        const [selectedIndex, setSelectedIndex] = useState(0)
        const inputRef = useRef(null)

        useEffect(() => {
          if (isOpen) {
            setQuery('')
            setSelectedIndex(0)
            setTimeout(() => inputRef.current?.focus(), 0)
          }
        }, [isOpen])

        const items = useMemo(() => {
          const results = []
          const q = query.toLowerCase().trim()

          // Views
          const views = [
            { id: 'work', label: 'Work', desc: 'Create and configure goals', icon: '📝' },
            { id: 'board', label: 'Board', desc: 'Goal → Task hierarchy with inspector', icon: '📋' },
            { id: 'graph', label: 'Graph', desc: 'Visual execution graph (overview + canvas)', icon: '🔗' },
            { id: 'review', label: 'Review', desc: 'Verification and review verdicts', icon: '✅' },
            { id: 'agents', label: 'Agents', desc: 'Executor exchanges and membership', icon: '🤖' },
            { id: 'replay', label: 'Replay', desc: 'Event timeline and sequence navigation', icon: '⏪' },
            { id: 'apps', label: 'Apps Center', desc: 'Adapter registry and system health', icon: '🔌' },
          ]
          for (const v of views) {
            if (!q || v.label.toLowerCase().includes(q) || v.desc.toLowerCase().includes(q)) {
              results.push({ type: 'view', id: v.id, label: v.label, desc: v.desc, icon: v.icon, current: v.id === currentView })
            }
          }

          // Recent goals
          if (recentGoals?.length) {
            for (const g of recentGoals.slice(0, 5)) {
              if (!q || (g.text ?? '').toLowerCase().includes(q) || g.goalId.toLowerCase().includes(q)) {
                results.push({ type: 'goal', id: g.goalId, label: g.text ?? g.goalId, desc: `${g.tasks?.length ?? 0} tasks`, icon: '🎯' })
              }
            }
          }

          // Commands
          if (availableCommands?.length) {
            for (const cmd of availableCommands) {
              if (!q || cmd.toLowerCase().includes(q)) {
                results.push({ type: 'command', id: cmd, label: cmd, desc: 'Run command', icon: '⚡' })
              }
            }
          }

          return results
        }, [query, recentGoals, availableCommands, currentView])

        const handleKeyDown = (e) => {
          if (e.key === 'Escape') { onClose(); return }
          if (e.key === 'ArrowDown') { e.preventDefault(); setSelectedIndex(i => Math.min(i + 1, items.length - 1)) }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setSelectedIndex(i => Math.max(i - 1, 0)) }
          else if (e.key === 'Enter') { e.preventDefault(); if (items[selectedIndex]) onSelect(items[selectedIndex]) }
        }

        if (!isOpen) return null

        return h('div', {
          className: 'ds-modal-overlay',
          onClick: onClose,
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': 'Command Palette',
        },
          h('div', {
            className: 'ds-modal',
            onClick: (e) => e.stopPropagation(),
            style: { maxWidth: '640px', width: '90vw' },
          },
            h('div', { className: 'ds-flex ds-items-center ds-gap-2 ds-mb-4' },
              h('kbd', { className: 'ds-badge ds-badge-sm' }, '⌘K'),
              h('span', { className: 'ds-text-secondary ds-text-sm' }, 'Command Palette')),
            h('input', {
              ref: inputRef,
              type: 'text',
              className: 'ds-input',
              label: 'Search views, commands, goals...',
              placeholder: 'Type to search views, commands, goals...',
              value: query,
              onChange: (e) => setQuery(e.target.value),
              onKeyDown: handleKeyDown,
              autoFocus: true,
            }),
            h('div', { className: 'ds-list ds-mt-4', style: { maxHeight: '400px', overflow: 'auto' } },
              items.length === 0
                ? h('div', { className: 'ds-empty-state' }, h('div', { className: 'ds-empty-state-title' }, 'No matches'), h('div', { className: 'ds-empty-state-hint' }, 'Try a different search term'))
                : items.map((item, i) => h('button', {
                  key: `${item.type}-${item.id}`,
                  type: 'button',
                  className: `ds-list-item ds-focus-visible ${i === selectedIndex ? 'ds-bg-accent ds-text-on-accent' : ''}`,
                  onClick: () => { onSelect(item); onClose() },
                  onMouseEnter: () => setSelectedIndex(items.indexOf(item)),
                },
                  h('span', { className: 'ds-mr-2' }, item.icon),
                  h('div', { className: 'ds-flex ds-flex-col ds-gap-1 ds-min-w-0' },
                    h('span', { className: `${item.current ? 'ds-font-medium' : ''}` }, item.label),
                    h('span', { className: 'ds-text-xs ds-text-secondary ds-truncate' }, item.desc)),
                h('span', { className: 'ds-ml-auto ds-badge ds-badge-sm' }, item.type === 'view' ? 'View' : item.type === 'goal' ? 'Goal' : 'Cmd'))))
          )
        )
      }
      /**
       * Left Sidebar Navigation — collapsible, persistent
       */
      function Sidebar({ isCollapsed, onToggle, currentView, onNavigate, recentGoals }) {
        const navItems = [
          { id: 'direct', label: 'Direct', icon: '💬', desc: 'Chat with the model' },
          { id: 'work', label: 'Work', icon: '📝', desc: 'Create and run goals' },
          { id: 'board', label: 'Board', icon: '📋', desc: 'Task hierarchy' },
          { id: 'graph', label: 'Graph', icon: '🔗', desc: 'Execution graph' },
          { id: 'review', label: 'Review', icon: '✅', desc: 'Verdicts & evidence' },
          { id: 'agents', label: 'Agents', icon: '🤖', desc: 'Exchanges & membership' },
          { id: 'replay', label: 'Replay', icon: '⏪', desc: 'Event timeline' },
          { id: 'apps', label: 'Apps', icon: '🔌', desc: 'Adapters & system' },
        ]

        return h('aside', {
          className: `ds-flex ds-flex-col ${isCollapsed ? 'ds-w-16' : 'ds-w-64'} ds-flex-shrink-0 ds-bg-card ds-border-r ds-border-soft ds-flex-col ds-transition-normal`,
          'data-axio-sidebar': 'true',
          'aria-label': 'Main navigation',
        },
          // Header / Brand
          h('div', { className: 'ds-flex ds-items-center ds-gap-3 ds-p-4 ds-border-b ds-border-soft ds-flex-shrink-0' },
            !isCollapsed && h('div', { className: 'ds-flex ds-items-center ds-gap-2 ds-flex-1 ds-min-w-0' },
              h('div', { className: 'ds-w-8 ds-h-8 ds-rounded-lg ds-bg-accent ds-flex ds-items-center ds-justify-center ds-text-on-accent ds-font-semibold' }, 'AX'),
              h('span', { className: 'ds-font-semibold ds-truncate' }, 'AXIOREN')),
            h('button', {
              type: 'button',
              className: 'ds-btn ds-btn-ghost ds-btn-sm ds-focus-visible',
              'aria-label': isCollapsed ? 'Expand sidebar' : 'Collapse sidebar',
              onClick: onToggle,
            }, isCollapsed ? '→' : '←')),
          // Navigation
          h('nav', { className: 'ds-flex-1 ds-overflow-auto ds-py-2', 'aria-label': 'Main navigation' },
            h('ul', { className: 'ds-list ds-px-2', role: 'list' },
              [
                { id: 'direct', label: 'Direct', icon: '💬' },
                { id: 'work', label: 'Work', icon: '📝' },
                { id: 'board', label: 'Board', icon: '📋' },
                { id: 'graph', label: 'Graph', icon: '🔗' },
                { id: 'review', label: 'Review', icon: '✅' },
                { id: 'agents', label: 'Agents', icon: '🤖' },
                { id: 'replay', label: 'Replay', icon: '⏪' },
                { id: 'apps', label: 'Apps', icon: '🔌' },
              ].map(item => h('li', { key: item.id },
                h('button', {
                  type: 'button',
                  className: `ds-list-item ds-flex ds-items-center ds-gap-3 ${currentView === item.id ? 'ds-bg-accent ds-text-on-accent' : ''} ds-focus-visible`,
                  onClick: () => { onNavigate(item.id); },
                  title: item.desc,
                  'aria-current': currentView === item.id ? 'page' : undefined,
                },
                  h('span', { className: 'ds-flex-shrink-0 ds-text-lg' }, item.icon),
                  !isCollapsed && h('span', { className: 'ds-flex-1 ds-truncate ds-font-medium' }, item.label))),
              ),
              // Recent goals section
              recentGoals?.length && !isCollapsed && h('div', { className: 'ds-p-4 ds-border-t ds-border-soft' },
                h('h3', { className: 'ds-text-xs ds-font-semibold ds-text-secondary ds-uppercase ds-tracking-wide ds-mb-2' }, 'Recent Goals'),
                h('ul', { className: 'ds-list ds-max-h-40 ds-overflow-auto' },
                  recentGoals.slice(0, 5).map(g => h('li', { key: g.goalId },
                    h('button', {
                      type: 'button',
                      className: 'ds-list-item ds-flex ds-items-center ds-gap-2 ds-text-left ds-w-full ds-focus-visible',
                      onClick: () => { /* navigate to goal */ },
                      title: `${g.tasks?.length ?? 0} tasks`,
                    },
                    h('span', { className: 'ds-flex-1 ds-truncate ds-text-sm' }, g.text ?? g.goalId),
                    h('span', { className: 'ds-badge ds-badge-sm ds-text-secondary' }, `${g.tasks?.length ?? 0} tasks`))))),
              ),
            ),
          // Footer: Collapse toggle + version
          h('div', { className: 'ds-p-3 ds-border-t ds-border-soft ds-flex ds-items-center ds-gap-2' },
            h('button', {
              type: 'button',
              className: 'ds-btn ds-btn-ghost ds-btn-sm ds-focus-visible',
              'aria-label': isCollapsed ? 'Expand sidebar' : 'Collapse sidebar',
              onClick: onToggle,
            }, isCollapsed ? '→' : '←'),
            !isCollapsed && h('span', { className: 'ds-text-xs ds-text-secondary ds-flex-1 ds-truncate' }, 'AXIOREN v3'),
          ))
        )
      }
      /**
       * Global Header — brand, workspace selector, command palette trigger, mode switch, connection status
       */
      function GlobalHeader({ currentView, onCommandPalette, onModeSwitch, connectionState, runtimeState, inspectorOpen, onInspectorToggle, openConversation }) {
        return h('header', { className: 'ds-flex ds-items-center ds-justify-between ds-flex-wrap ds-gap-2 ds-gap-x-4 ds-px-4 ds-py-3 ds-border-b ds-border-soft ds-bg-card ds-sticky ds-top-0 ds-z-50', 'data-axio-global-header': 'true' },
          // Left: Brand + workspace
          h('div', { className: 'ds-flex ds-items-center ds-gap-4 ds-flex-shrink-0' },
            h('a', { href: '#', className: 'ds-flex ds-items-center ds-gap-2 ds-text-xl ds-font-semibold ds-text-primary', 'aria-label': 'AXIOREN Home' },
              h('span', { className: 'ds-w-8 ds-h-8 ds-rounded-lg ds-bg-accent ds-flex ds-items-center ds-justify-center ds-text-on-accent ds-font-bold' }, 'AX'),
              h('span', { className: 'ds-hidden-sm ds-font-semibold' }, 'AXIOREN')),
            h('span', { className: 'ds-hidden-sm ds-w-px ds-h-6 ds-bg-line-soft ds-mx-2' }),
            h('select', { className: 'ds-input ds-input-sm ds-w-48 ds-bg-transparent', 'aria-label': 'Workspace', defaultValue: 'default' },
              h('option', { value: 'default' }, 'Default Workspace'),
              h('option', { value: 'personal' }, 'Personal'),
              h('option', { value: 'team' }, 'Team Workspace')),
          ),
          // Center: Command Palette trigger (hidden on mobile, shown on desktop)
          h('div', { className: 'ds-hidden-sm ds-flex-1 ds-flex ds-justify-center' },
            h('button', {
              type: 'button',
              onClick: onCommandPalette,
              className: 'ds-flex ds-items-center ds-gap-2 ds-px-4 ds-py-2 ds-bg-sunken ds-rounded-lg ds-text-secondary ds-text-sm ds-transition-fast ds-hover:bg-hover ds-focus-visible',
              'aria-label': 'Open Command Palette (⌘K)',
            },
              h('kbd', { className: 'ds-badge ds-badge-sm ds-font-mono' }, '⌘K'),
              h('span', { className: 'ds-hidden-sm' }, 'Search commands, views, goals...')),
          ),
          // Right: Mode switch, connection, inspector, direct
          h('div', { className: 'ds-flex ds-items-center ds-gap-2 ds-flex-shrink-0' },
            // Mode switch
            h('div', { className: 'ds-flex ds-items-center ds-gap-1 ds-bg-sunken ds-rounded-lg ds-p-1' },
              h('button', {
                type: 'button',
                className: `ds-px-3 ds-py-1.5 ds-rounded-md ds-text-sm ds-font-medium ds-transition-fast ${true ? 'ds-bg-accent ds-text-on-accent' : 'ds-text-secondary ds-hover:text-primary'}`,
                onClick: () => { /* onModeSwitch('direct') */ },
                'aria-pressed': true,
              }, 'Direct'),
              h('button', {
                type: 'button',
                className: `ds-px-3 ds-py-1.5 ds-rounded-md ds-text-sm ds-font-medium ds-transition-fast ${false ? 'ds-bg-accent ds-text-on-accent' : 'ds-text-secondary ds-hover:text-primary'}`,
                onClick: () => { /* onModeSwitch('orchestrate') */ },
                'aria-pressed': false,
              }, 'Orchestrate')),
            // Connection status
            h('span', { className: 'ds-hidden-sm ds-flex ds-items-center ds-gap-1.5 ds-px-2 ds-py-1 ds-rounded-lg ds-text-xs ds-font-medium ds-transition-fast',
              className: 'connected' ? 'ds-bg-ok ds-text-ok-ink' : 'disconnected' ? 'ds-bg-bad ds-text-bad-ink' : 'reconnecting' ? 'ds-bg-warn ds-text-warn-ink' : 'ds-bg-muted ds-text-muted' },
              '●'),
            // Inspector toggle
            h('button', {
              type: 'button',
              className: 'ds-btn ds-btn-ghost ds-btn-sm ds-focus-visible',
              'aria-label': 'Toggle inspector',
              onClick: () => { /* onInspectorToggle */ },
            }, '📋'),
            // Direct chat
            h('button', {
              type: 'button',
              onClick: openConversation,
              className: 'ds-btn ds-btn-primary ds-btn-sm ds-hidden-sm',
              'aria-label': 'Open Direct chat',
            }, 'Open Direct'),
          ))
      }
      function WorkspacePanel({ useOrchestration, openConversation }) {
        const snapshot = useOrchestration((s) => s)
        const [tab, setTab] = useState('work')
        const [graphViewMode, setGraphViewMode] = useState('overview')
        // Contextual inspector: { kind:'task'|'goal'|'executor', id } — null = overview.
        const [inspectorTarget, setInspectorTarget] = useState(null)
        // detailTask is derived from inspectorTarget so all existing consumers
        // keep their prop contract unchanged. Toggling same id again closes.
        const [detailTask, setDetailTask] = useState(null)
        useEffect(() => {
          setDetailTask(inspectorTarget?.kind === 'task' ? inspectorTarget.id : null)
        }, [inspectorTarget])
        // Premium App Shell state (DAY 2)
        const [commandPaletteOpen, setCommandPaletteOpen] = useState(false)
        const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
        // Keyboard shortcut: ⌘K / Ctrl+K opens command palette
        useEffect(() => {
          const onKeyDown = (e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
              e.preventDefault()
              setCommandPaletteOpen((open) => !open)
            }
            if (e.key === 'Escape') setCommandPaletteOpen(false)
          }
          window.addEventListener('keydown', onKeyDown)
          return () => window.removeEventListener('keydown', onKeyDown)
        }, [])
        const handleNavigate = useCallback((viewId) => {
          if (viewId === 'direct') { openConversation(); return }
          if (WORKSPACE_TABS.some(([id]) => id === viewId)) setTab(viewId)
        }, [openConversation])
        const [commands, setCommands] = useState(() => new Set())
        const [stoppable, setStoppable] = useState([])
        const [busy, setBusy] = useState(false)
        const [feedback, setFeedback] = useState(null)
        const [goalFeedback, setGoalFeedback] = useState(null)
        const [commandWriter, setCommandWriter] = useState(null)
        // The inspector is collapsible: tasks and evidence stay one click away
        // while the main column can take the full width when the reader wants it.
        const [inspectorOpen, setInspectorOpen] = useState(true)
        useEffect(() => { if (inspectorTarget != null) setInspectorOpen(true) }, [inspectorTarget])

        const [replaySeq, setReplaySeq] = useState(null)
        const [replayData, setReplayData] = useState(null)
        const [replayLoading, setReplayLoading] = useState(false)
        const [replayError, setReplayError] = useState(null)
        const [replayAttempt, setReplayAttempt] = useState(0)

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
          if (replaySeq == null) { setReplayData(null); setReplayLoading(false); setReplayError(null); return undefined }
          let cancelled = false
          setReplayLoading(true)
          setReplayError(null)
          fetch(`/axio-bridge/orchestration?seq=${replaySeq}`, { cache: 'no-store', credentials: 'same-origin' })
            .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() })
            .then((body) => {
              if (!body || body.ok !== true || body.live !== false || body.replay?.seq !== replaySeq || typeof body.replay?.known !== 'boolean' || !body.views?.board || !body.views?.graph || !body.views?.agents) throw new Error('invalid replay response')
              if (!cancelled) setReplayData({ seq: replaySeq, body })
            })
            .catch(() => { if (!cancelled) { setReplayData(null); setReplayError({ seq: replaySeq }) } })
            .finally(() => { if (!cancelled) setReplayLoading(false) })
          return () => { cancelled = true }
        }, [replaySeq, replayAttempt])

        const data = snapshot.data
        const goals = data?.views?.board?.goals ?? []
        const detailTaskObj = useMemo(() => {
          for (const goal of goals) for (const task of goal.tasks ?? []) if (task.taskId === detailTask) return task
          return null
        }, [goals, detailTask])

        const runCommand = useCallback(async (command, payload) => {
          setBusy(true)
          setFeedback({ pending: true, text: `sending ${command}…` })
          try {
            const out = await commandApi.send(command, payload)
            const ok = out.body?.ok === true
            const code = out.body?.code ?? (ok ? 'OK' : `HTTP ${out.status}`)
            setFeedback({
              ok,
              pending: false,
              text: ok
                ? `${command} accepted`
                : `${command} refused`,
              code,
              requestId: out.requestId,
              detail: ok && out.body?.duplicate ? 'duplicate request — the recorded outcome was returned' : ok ? '' : (out.body?.reason ?? 'no reason from the server'),
            })
          } finally {
            setBusy(false)
            refreshSurface()
            void orchestration.refresh()
          }
        }, [refreshSurface])

        const handleCommandSelect = useCallback((item) => {
          if (item.type === 'view') handleNavigate(item.id)
          else if (item.type === 'goal') setTab('work')
          else if (item.type === 'command') void runCommand(item.id, {})
        }, [handleNavigate, runCommand])

        const createGoal = useCallback(async ({ text, artifactPath, complexity, tokenBudget, needsIndependentVerify }) => {
          setBusy(true)
          setGoalFeedback(null)
          try {
            const writes = artifactPath ? [{ path: artifactPath, content: text.slice(0, 4000) }] : undefined
            const res = await fetch('/axio-bridge/goal', {
              method: 'POST', cache: 'no-store', credentials: 'same-origin',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({
                text,
                parts: [{
                  name: `step-${Date.now().toString(36)}`, kind: 'analysis-dag',
                  complexity: complexity === 'dispatcher' ? 'focused' : complexity,
                  ...(needsIndependentVerify ? { needsIndependentVerify: true } : {}),
                  ...(tokenBudget === undefined ? {} : { tokenBudget }),
                  spec: {
                    description: text.slice(0, 200),
                    ...(complexity === 'dispatcher' ? { dispatcher: { maxTurns: 6 } } : {}),
                    ...(writes ? { writes } : {}),
                    ...(writes ? { verifyChecks: [{ type: 'file-exists', path: artifactPath }, { type: 'contains', path: artifactPath, text: text.slice(0, 60) }] } : {}),
                  },
                }],
              }),
            })
            const body = await res.json().catch(() => null)
            const ok = res.status === 202 && body?.ok === true
            setGoalFeedback({
              ok,
              text: ok
                ? `goal ${body.goalId} — ${body.tasks.length} task: ${body.tasks.map((t) => `${t.taskId}(${t.executor}, ${t.status})`).join(', ')}`
                : `goal creation failed HTTP ${res.status} — ${body?.error ?? 'no error returned'}`,
            })
          } catch {
            setGoalFeedback({ ok: false, text: 'Connection lost while sending the goal. Check the Board to confirm its state.' })
          } finally {
            setBusy(false)
            void orchestration.refresh()
          }
        }, [])

        const summary = data?.views?.board?.summary
        const runtimeState = snapshot.error ? 'offline' : snapshot.ok ? 'ready' : 'loading'
        const loading = !snapshot.ok && !snapshot.error
        const tabsRow = h('nav', { 'data-axio-ws-tabs': 'true', 'aria-label': 'Orchestration navigation' },
          WORKSPACE_TABS.map(([id, label]) => h('button', {
            type: 'button', key: id, 'data-axio-ws-tab': id,
            'aria-current': tab === id ? 'page' : undefined,
            onClick: () => setTab(id),
          }, label)),
          // P1: trạng thái kết nối live-sync trung thực — tách khỏi data plane
          // (snapshot.ok chỉ nói dữ liệu last-good còn hiển thị, không nói transport).
          h('span', {
            'data-axio-connection': snapshot.connection ?? 'unknown',
            role: 'status',
            'aria-live': 'polite',
            className: 'ds-ml-auto ds-text-xs ds-text-secondary',
          },
            snapshot.connection === 'connected' ? 'Live · connected'
              : snapshot.connection === 'reconnecting' ? 'Reconnecting…'
                : snapshot.connection === 'disconnected' ? 'Live sync disconnected'
                  : 'Connecting…'))

        return h('div', { 'data-axio-workspace': 'true', 'data-axio-head-seq': String(snapshot.data?.headSeq ?? snapshot.data?.eventSeq ?? ''), 'data-axio-connection-state': snapshot.connection ?? 'unknown' },
          h('style', null, WORKSPACE_CSS),
          h('div', { 'data-axio-ws-chrome': 'true' },
            h('header', { 'data-axio-ws-header': 'true' },
              h('div', null,
                h('h1', null, 'AXIOREN'),
                h('p', { 'data-axio-runtime-state': runtimeState, role: 'status' },
                  runtimeState === 'ready' ? 'Runtime connected' : runtimeState === 'loading' ? 'Connecting to runtime…' : 'Runtime disconnected')),
              h('div', { className: 'ds-flex ds-gap-2 ds-items-center' },
                h(AxButton, {
                  label: inspectorOpen ? 'Hide inspector' : 'Show inspector',
                  variant: 'ghost',
                  size: 'sm',
                  onClick: () => { if (inspectorOpen) setInspectorTarget(null); setInspectorOpen((open) => !open) },
                  attributes: { 'data-axio-inspector-toggle': 'true', 'aria-expanded': inspectorOpen ? 'true' : 'false', 'aria-controls': 'axio-ws-inspector' },
                }),
                h(AxButton, {
                  label: 'Open Direct chat',
                  size: 'sm',
                  onClick: openConversation,
                  attributes: { 'data-axio-direct-open': 'true' },
                }))),
            summary ? h('dl', { 'data-axio-ws-summary': 'true' },
              [['Goals', summary.goals], ['Tasks', summary.tasks], ['Active', summary.active, 'active'], ['Done', summary.done, 'done'], ['Blocked', summary.blocked, 'blocked'], ['Failed', summary.failed, 'failed']]
                .map(([label, value, tone]) => h('div', { key: label, 'data-axio-summary-pill': label, 'data-axio-metric-tone': value > 0 ? tone : undefined },
                  h('dt', null, label), h('dd', null, value)))) : null,
            tabsRow),
          snapshot.error ? h('div', { 'data-axio-runtime-error': 'true', role: 'alert' },
            h('span', null, `Could not read the orchestration state. ${snapshot.error}`),
            h(AxButton, { label: 'Retry', size: 'sm', onClick: () => { void orchestration.refresh() } })) : null,
          h('div', { 'data-axio-ws-body': 'true' },
            h('div', { 'data-axio-ws-main': 'true' },
              feedback ? h('div', {
                'data-axio-command-feedback': feedback.pending ? 'pending' : feedback.ok ? 'ok' : 'error',
                role: 'status',
              },
                h('span', null, feedback.text),
                feedback.code ? h('span', { className: 'ax-feedback-code' }, ` · ${feedback.code}`) : null,
                feedback.requestId ? h('span', { className: 'ax-feedback-code' }, ` · ${feedback.requestId}`) : null,
                feedback.detail ? h('span', null, ` — ${feedback.detail}`) : null) : null,
              loading ? h(Skeleton, { rows: 4 }) : null,
              h('div', { hidden: tab !== 'work' },
                h(GoalView, { busy, onCreateGoal: createGoal, lastAck: goalFeedback, ready: snapshot.ok }),
                h(CurrentRun, { data, onOpen: (target) => setInspectorTarget((prev) => prev?.kind === target.kind && prev.id === target.id ? null : target), detailTask })),
              tab === 'board' ? h(BoardView, { data, onOpen: (target) => setInspectorTarget((prev) => prev?.kind === target.kind && prev.id === target.id ? null : target), detailTask, replaySeq: null, commands, stoppable, onCommand: runCommand, busy, onCreateGoal: () => setTab('work') }) : null,
              tab === 'graph' ? h('div', null,
                h('div', { 'data-axio-graphv2-toggle': 'true', role: 'group', 'aria-label': 'Graph view mode', className: 'ds-flex ds-gap-2 ds-mb-2' },
                  h(AxButton, { label: 'Overview (V2)', size: 'sm', variant: graphViewMode === 'overview' ? 'primary' : 'outline', onClick: () => setGraphViewMode('overview'), attributes: { 'aria-pressed': graphViewMode === 'overview' ? 'true' : 'false' } }),
                  h(AxButton, { label: 'Canvas', size: 'sm', variant: graphViewMode === 'canvas' ? 'primary' : 'outline', onClick: () => setGraphViewMode('canvas'), attributes: { 'aria-pressed': graphViewMode === 'canvas' ? 'true' : 'false' } })),
                graphViewMode === 'overview'
                  ? h(GraphV2View, { graphV2: data?.graphV2 ?? null, onCreateGoal: () => setTab('work'), onOpenNode: (id) => setInspectorTarget({ kind: 'task', id }), detailTask })
                  : h(GraphView, { data, onCreateGoal: () => setTab('work'), onOpenNode: (id) => setInspectorTarget({ kind: 'task', id }), detailTask, replaySeq: null })) : null,
              tab === 'review' ? h(ReviewWorkspace, { data, onCreateGoal: () => setTab('work'), onOpen: (target) => setInspectorTarget((prev) => prev?.kind === target.kind && prev.id === target.id ? null : target), detailTask, commands, onCommand: runCommand, busy }) : null,
              tab === 'agents'
                ? h('div', null,
                    h(AgentsView, { data, onCreateGoal: () => setTab('work'), onOpenReplay: (seq) => { setReplaySeq(seq); setTab('replay') } }),
                    h('div', { className: 'ds-mt-6 ds-pt-4 ds-border-t ds-border-soft' },
                      h(MembersView, { data, onOpen: (target) => setInspectorTarget((prev) => prev?.kind === target.kind && prev.id === target.id ? null : target), onClose: () => setInspectorTarget(null) })))
                : null,
              tab === 'replay'
                ? h(ReplayView, { data, replaySeq, setReplaySeq, replayData, replayLoading, replayError, onRetry: () => setReplayAttempt((attempt) => attempt + 1), onCreateGoal: () => setTab('work') })
                : null,
              tab === 'apps'
                ? h(AppsView, { data, commands, onCommand: runCommand, busy, writer: commandWriter, onOpen: (target) => setInspectorTarget((prev) => prev?.kind === target.kind && prev.id === target.id ? null : target), onClose: () => setInspectorTarget(null) })
                : null),
            inspectorOpen ? h('aside', { id: 'axio-ws-inspector', 'data-axio-ws-inspector': 'true', 'aria-label': 'Orchestration details' },
              inspectorTarget == null
                ? h(InspectorOverview, { data, commands, busy, onCommand: runCommand, onOpen: (target) => setInspectorTarget(target) })
                : inspectorTarget.kind === 'task' && detailTaskObj
                  ? h(TaskDetail, { task: detailTaskObj, replaySeq: null, onClose: () => setInspectorTarget(null), commands, onCommand: runCommand, busy })
                  : inspectorTarget.kind === 'goal'
                    ? (() => { const g = goals.find((x) => x.goalId === inspectorTarget.id); return g ? h(GoalSummary, { goal: g, onClose: () => setInspectorTarget(null) }) : h(InspectorOverview, { data, commands, busy, onCommand: runCommand, onOpen: (t) => setInspectorTarget(t) }) })()
                    : inspectorTarget.kind === 'executor'
                      ? (() => { const ex = data?.views?.apps?.executors?.find((e) => e.id === inspectorTarget.id); return ex ? h(ExecutorDetail, { ex, data, onClose: () => setInspectorTarget(null) }) : h(InspectorOverview, { data, commands, busy, onCommand: runCommand, onOpen: (t) => setInspectorTarget(t) }) })()
                      : h(InspectorOverview, { data, commands, busy, onCommand: runCommand, onOpen: (target) => setInspectorTarget(target) })) : null),
        )
      }

      /** Current run on the Work tab: the newest goal and its tasks, with a
       * real-event activity timeline sourced from task.detail.transitions. */
      function CurrentRun({ data, onOpen, detailTask }) {
        const goals = data?.views?.board?.goals ?? []
        const latest = goals[goals.length - 1]
        if (!latest) return null
        const selectedTaskId = detailTask
        return h('section', { 'data-axio-current-run': 'true', 'aria-label': 'Current run' },
          h(SectionHead, { title: 'Current run', caption: `${goals.length} goal${goals.length === 1 ? '' : 's'} on the board` }),
          h('div', { className: 'ax-list' },
            h('div', { className: 'ax-goal-card' },
              h('div', { className: 'ax-row-head' },
                h('span', { className: 'ax-row-title' }, latest.text ?? latest.goalId),
                h(VerdictChip, { verdict: latest.verdict })),
              (latest.tasks ?? []).map((task) => {
                const expanded = selectedTaskId === task.taskId
                const transitions = (task.detail?.transitions ?? [])
                return h('div', { key: task.taskId },
                  h('button', {
                    type: 'button', 'data-axio-run-task-open': 'true',
                    'aria-expanded': expanded || false,
                    onClick: () => onOpen({ kind: 'task', id: task.taskId }),
                    className: 'ds-flex ds-items-center ds-justify-between ds-gap-2 ds-w-full ds-text-left',
                  },
                    h('span', null, task.name ?? task.taskId),
                    h(StatusChip, { status: task.status })),
                  expanded && transitions.length > 0
                    ? h('details', { className: 'ax-details', 'data-axio-run-transitions': 'true', open: true },
                      h('summary', { className: 'ax-row-meta' }, `Activity (${transitions.length} events)`),
                      h('div', { className: 'ax-list ds-mt-2' },
                        transitions.map((t) => h('div', { key: t.seq, className: 'ax-row', 'data-axio-transition-seq': String(t.seq) },
                          h('span', { className: 'ax-row-meta' }, `seq ${t.seq}`, t.at ? ` · ${t.at}` : ''),
                          t.from ? h('span', { className: 'ax-row-meta' }, `${t.from} → ${t.to}`) : h('span', { className: 'ax-row-meta' }, t.to),
                          t.reason ? h('span', { className: 'ax-row-meta ds-ml-auto' }, String(t.reason).slice(0, 90)) : null)))
                      )
                    : expanded
                      ? h('p', { className: 'ax-caption' }, 'No activity recorded')
                      : null)}))))
      }

      /** Idle inspector: admission state + recent goals + goal-executor summary.
       * The state comes from the counted pause/resume events (UNKNOWN keeps both).
       * onOpen receives { kind:'task'|'goal'|'executor', id }.
       * onClose (from inspector panel) resets inspectorTarget to null. */
      function InspectorOverview({ data, commands, busy, onCommand, onOpen }) {
        const goals = data?.views?.board?.goals ?? []
        const recent = goals.slice(-5).reverse()
        const sys = data?.views?.apps?.system ?? null
        const dispatchState = sys?.dispatchState ?? null
        // Exactly-one toggle: same rule as BoardView/AppsView.
        const toggle = dispatchState == null
          ? h('span', { className: 'ax-row-meta' }, 'admission state: ',
              h(Unknown, { what: 'dispatchState (no pause/resume event yet)' }))
          : h(AxButton, {
              label: dispatchState === 'paused' ? 'Resume new tasks' : 'Pause new tasks', size: 'sm',
              disabled: busy || !['open', 'paused'].includes(dispatchState) || !commands.has(`dispatch.${dispatchState === 'paused' ? 'resume' : 'pause'}`),
              title: dispatchState === 'paused'
                ? 'Reopen admission: the engine schedules ready tasks again'
                : 'Close admission: no new task is dispatched (running tasks are untouched)',
              onClick: () => onCommand(`dispatch.${dispatchState === 'paused' ? 'resume' : 'pause'}`, {}),
              attributes: { 'data-axio-inspector-cmd': `dispatch.${dispatchState === 'paused' ? 'resume' : 'pause'}` },
            })
        const renderRecentGoal = (goal) => h('button', {
          type: 'button', key: goal.goalId, 'data-axio-inspector-goal': goal.goalId,
          onClick: () => { onOpen({ kind: 'goal', id: goal.goalId }) },
          disabled: !goal.tasks?.length,
        },
          h('span', { className: 'ax-row-head' },
            h('span', { className: 'ax-row-title' }, goal.text ?? goal.goalId),
            h(VerdictChip, { verdict: goal.verdict })),
          h('span', { className: 'ax-row-meta' }, `${goal.tasks?.length ?? 0} task`))
        return h('div', { 'data-axio-inspector-overview': 'true' },
          h('p', { className: 'ax-row-meta' }, 'Select a goal or task on the board to inspect its execution, evidence and history.'),
          h('div', { className: 'ax-inspector-section' },
            h('h3', null, 'New-task admission'),
            h('div', { 'data-axio-inspector-actions': 'true', className: 'ds-flex ds-items-center ds-gap-2' },
              toggle)),
          h('div', { className: 'ax-inspector-section' },
            h('h3', null, 'Recent goals'),
            recent.length === 0
              ? h('p', { className: 'ax-row-meta' }, 'No goals yet. Open the Work tab to create the first one.')
              : h('div', { className: 'ax-list' }, recent.map(renderRecentGoal))),
          h(PermissionDockPanel, { data, commands, onCommand, busy })
        )
      }

      /** Review workspace: verdicts and evidence across every goal, at a glance. */
      function ReviewWorkspace({ data, onOpen, detailTask, onCreateGoal, commands, onCommand, busy }) {
        const goals = data?.views?.board?.goals ?? []
        const decided = goals.filter((goal) => goal.verdict)
        return h('div', { 'data-axio-view': 'review', 'data-axio-review': 'true' },
          h(SectionHead, {
            title: 'Review',
            caption: `${decided.length}/${goals.length} goals have a verdict · source: ${data?.views?.board?.source ?? UNKNOWN}`,
          }),
          goals.length === 0
            ? h(EmptyState, {
              what: 'Nothing to review yet',
              hint: 'Create a goal in Work. Its verification and review results will appear here when available.',
              action: h(AxButton, { label: 'Go to Work', variant: 'primary', onClick: onCreateGoal }),
            })
            : h('div', { className: 'ax-list' }, goals.map((goal) => h('div', {
              key: goal.goalId, 'data-axio-review-goal': goal.goalId, className: 'ax-row',
            },
              h('div', { className: 'ax-row-head' },
                h('button', { type: 'button', className: 'ax-row-title ax-review-goal-open', 'data-axio-review-goal-open': goal.goalId, 'aria-label': `Inspect goal ${goal.text ?? goal.goalId}`, onClick: () => onOpen({ kind: 'goal', id: goal.goalId }) }, String(goal.text ?? goal.goalId).slice(0, 90)),
                goal.verdict
                  ? h('span', { 'data-axio-review-verdict': goal.verdict, className: 'ax-chip ax-chip--verdict', 'data-tone': VERDICT_TONE[goal.verdict] ?? 'muted' }, VERDICT_LABEL[goal.verdict] ?? goal.verdict)
                  : h('span', { className: 'ax-row-meta' }, 'no verdict yet')),
              h('div', { className: 'ax-row-meta' }, goal.goalId),
              (goal.tasks ?? []).map((task) => h('div', { key: task.taskId },
                h('button', {
                  type: 'button', 'data-axio-review-task': task.taskId,
                  onClick: () => onOpen({ kind: 'task', id: task.taskId }),
                  className: 'ax-review-task',
                },
                  h(StatusChip, { status: task.status }),
                  h('span', { className: 'ds-ml-2' }, task.name ?? task.taskId),
                  task.workspace?.branch ? h('span', { className: 'ax-fact-chip ds-ml-2' }, task.workspace.branch) : null,
                  (task.checkpoints ?? []).length > 0 ? h('span', { className: 'ax-fact-chip' }, `cp:${task.checkpoints.length}`) : null,
                  task.merge?.status ? h('span', { className: 'ax-fact-chip', 'data-tone': task.merge.status === 'merged' ? 'ok' : 'bad' }, task.merge.status) : null,
                  h('span', { className: 'ax-row-meta ds-ml-auto' },
                    `verify: ${task.verify?.source ?? UNKNOWN} → ${task.verify?.passed === true ? 'PASS' : task.verify?.passed === false ? 'FAIL' : UNKNOWN}`
                    + (task.review?.verdict ? ` · review: ${task.review.verdict}` : ''))),
                detailTask === task.taskId
                  ? h(TaskWorktreeSection, { task, replaySeq: null, commands, onCommand, busy })
                  : null))))))
      }

      /** Compact sidebar status: what the workspace is doing, nothing more. */
      function WorkspaceStatusStrip({ useOrchestration }) {
        const snapshot = useOrchestration((s) => s)
        useEffect(() => { orchestration.start(); return () => orchestration.stop() }, [])
        const summary = snapshot.data?.views?.board?.summary
        const active = summary?.active
        const blocked = summary?.blocked
        const countsKnown = Number.isFinite(active) && Number.isFinite(blocked)
        const state = snapshot.error ? 'disconnected' : !snapshot.ok ? 'connecting' : !countsKnown ? 'status unknown' : active > 0 ? `${active} active` : blocked > 0 ? `${blocked} blocked` : 'idle'
        // Inline tone roles: the strip lives in the sidebar, outside the
        // workspace sheet's mount, so it cannot depend on classes that unmount
        // with the workspace panel. The values stay theme aliases, and text
        // uses the same ink mixes the workspace tones define.
        const INK_OK = 'color-mix(in srgb, var(--dsw-alias-state-success-primary) 60%, var(--dsw-alias-label-primary))'
        const INK_BAD = 'color-mix(in srgb, var(--dsw-alias-state-error-primary) 72%, var(--dsw-alias-label-primary))'
        const INK_WARN = 'color-mix(in srgb, var(--dsw-alias-state-warn-label) 60%, var(--dsw-alias-label-primary))'
        const INK_ACCENT = 'color-mix(in srgb, var(--dsw-alias-link) 60%, var(--dsw-alias-label-primary))'
        const INK_MUTED = 'var(--dsw-alias-label-secondary)'
        const MARK_OK = 'var(--dsw-alias-state-success-primary)'
        const MARK_BAD = 'var(--dsw-alias-state-error-primary)'
        const MARK_WARN = 'var(--dsw-alias-state-warn-label)'
        const MARK_ACCENT = 'var(--dsw-alias-link)'
        const MARK_MUTED = 'var(--dsw-alias-label-secondary)'
        const tone = snapshot.error ? 'bad' : !snapshot.ok || !countsKnown ? 'muted' : active > 0 ? 'accent' : blocked > 0 ? 'warn' : 'ok'
        const ink = { ok: INK_OK, bad: INK_BAD, warn: INK_WARN, accent: INK_ACCENT, muted: INK_MUTED }[tone]
        const mark = { ok: MARK_OK, bad: MARK_BAD, warn: MARK_WARN, accent: MARK_ACCENT, muted: MARK_MUTED }[tone]
        return h('div', {
          'data-axio-status-strip': 'true',
          title: 'AXIOREN workspace — open from the navigation above',
          style: { display: 'flex', alignItems: 'center', gap: 6, padding: '6px 10px', fontSize: 12, color: ink },
        },
          h('span', {
            'aria-hidden': 'true',
            style: { width: 7, height: 7, borderRadius: '50%', background: mark },
          }),
          h('span', null, `AXIOREN · ${state}`),
          h('span', { className: 'ds-ml-auto', style: { color: INK_MUTED } }, `${summary?.tasks ?? '—'} task`))
      }

      /** Sidebar panel icon: the AXIOREN mark in the panel list. */
      function WorkspacePanelIcon({ size, active }) {
        return h('span', {
          'data-axio-panel-icon': 'true',
          'aria-hidden': 'true',
          style: {
            display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
            width: size, height: size, fontSize: Math.round(size * 0.72), fontWeight: 500,
            letterSpacing: -0.5, color: active ? 'var(--dsw-alias-link)' : 'inherit',
          },
        }, 'A')
      }

      /** Direct-mode navigation uses the same panel selection as the sidebar. */
      function DirectModeNavigation({ openOrchestrate }) {
        const item = {
          display: 'inline-flex', alignItems: 'center', minHeight: 30, padding: '0 10px',
          borderRadius: 'var(--dsw-radius-sm)', fontSize: 12, lineHeight: 1.2,
        }
        return h('nav', { 'aria-label': 'AXIOREN', 'data-axio-mode-navigation': 'true',
          style: { display: 'inline-flex', alignItems: 'center', gap: 2, marginRight: 12 } },
        h('span', { 'aria-current': 'page', style: { ...item, color: 'var(--dsw-alias-label-primary)', background: 'var(--dsw-alias-interactive-bg-hover)' } }, 'Direct'),
        h('button', { type: 'button', 'data-axio-open-orchestrate': 'true', onClick: openOrchestrate,
          style: { ...item, color: 'var(--dsw-alias-label-primary)', background: 'var(--dsw-alias-interactive-bg-hover)', cursor: 'pointer' } }, 'Orchestrate'))
      }

      function apply(ctx) {
        const layout = ctx.get('layout')
        if (layout === undefined) throw new Error('AXIOREN requires the layout service')
        // Full-width workspace in the main area: `main` is a root-scoped keyed
        // slot, so this key owns the whole central column instead of a sidebar
        // corner. Navigation is a separate registration in `sidebar.panellist`
        // whose list id must equal this main panel key.
        // Direct Mode hands back to the shell's own Conversation panel through
        // the layout service; a null selection is that panel by contract.
        const openConversation = () => {
          try { layout.selectPanel(null) } catch (error) { ctx.logger?.warn?.(`AXIOREN: could not open Conversation: ${String(error)}`) }
        }
        const openOrchestrate = () => {
          try { layout.selectPanel('axio-workspace') } catch (error) { ctx.logger?.warn?.(`AXIOREN: could not open Orchestrate: ${String(error)}`) }
        }
        ctx.slots.inject('main', () => ctx.slots.register(
          { name: 'main', key: 'axio-workspace', inject: () => ({ hooks: { orchestration }, openConversation }) },
          WorkspacePanel,
        ))
        ctx.slots.inject('conversation.header.leading', () => ctx.slots.register({
          name: 'conversation.header.leading',
          inject: () => ({ openOrchestrate }),
        }, DirectModeNavigation))
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register(
          { name: 'sidebar.panellist', id: 'axio-workspace', order: -20, label: 'AXIOREN' },
          WorkspacePanelIcon,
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

      return { apply, inject: ['slots', 'layout'] }
    },
  })
})(typeof window !== 'undefined' ? window : globalThis)
