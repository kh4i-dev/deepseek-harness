declare const __XYFLOW_CSS__: string

export const AXIO_CONSTANTS = {
  UNKNOWN: 'UNKNOWN',
  BORDER: 'var(--dsw-alias-border-l2, rgba(255,255,255,0.12))',
  ACCENT: 'var(--dsw-alias-label-primary, #e5e5e5)',
  OK: '#22c55e',
  BAD: '#ef4444',
  WARN: '#eab308',
  MUTED: 'var(--dsw-alias-label-secondary, #a1a1aa)',
} as const

/** An operator stop leaves the task `blocked`, which keeps its worktree; on screen it is not an error. */
export function displayStatus(task: { status: string; statusReason?: string | null }): string {
  return task.status === 'blocked' && /^(cancelled by operator|stopped by supervisor)/.test(task.statusReason ?? '') ? 'stopped' : task.status
}

export const STATUS_LABEL: Record<string, string> = {
  accepted: 'Queued',
  running: 'Running',
  interrupted: 'Interrupted',
  recovering: 'Recovering',
  verifying: 'Verifying',
  done: 'Done',
  merge_conflict: 'Merge conflict',
  blocked: 'Blocked',
  stopped: 'Stopped',
  failed: 'Rejected',
  cancelled: 'Cancelled',
  ready: 'Ready',
}

export const DOT_KIND: Record<string, string> = {
  accepted: 'idle',
  running: 'ongoing',
  interrupted: 'error',
  recovering: 'warning',
  verifying: 'ongoing',
  done: 'done',
  merge_conflict: 'error',
  blocked: 'error',
  stopped: 'idle',
  failed: 'error',
  cancelled: 'idle',
  ready: 'done',
}

export const STATUS_TONE: Record<string, 'ok' | 'bad' | 'warn' | 'accent' | 'muted'> = {
  done: 'ok',
  ready: 'ok',
  running: 'accent',
  verifying: 'accent',
  interrupted: 'warn',
  recovering: 'warn',
  merge_conflict: 'bad',
  blocked: 'bad',
  stopped: 'muted',
  failed: 'bad',
  accepted: 'muted',
  cancelled: 'muted',
}

export const VERDICT_LABEL: Record<string, string> = {
  verified: 'VERIFIED',
  rejected: 'REJECTED',
  blocked: 'BLOCKED',
}

export const VERDICT_TONE: Record<string, 'ok' | 'bad' | 'warn'> = {
  verified: 'ok',
  rejected: 'bad',
  blocked: 'warn',
}

export const EX_SHORT_NAME: Record<string, string> = {
  'dsh-agent-loop': 'DSH loop',
  'axio-dispatcher': 'Dispatcher',
  'claude-code': 'Claude Code',
  codex: 'Codex',
  opencode: 'OpenCode',
  'gemini-cli': 'Gemini CLI',
  antigravity: 'Antigravity',
  dispatcher: 'Dispatcher',
}

export const AVAILABILITY_TONE: Record<string, 'ok' | 'bad' | 'warn' | 'muted'> = {
  UNSUPPORTED: 'bad',
  UNKNOWN: 'warn',
  OFFLINE: 'bad',
  HEALTHY: 'ok',
}

const AXIO_APP_CSS = `
/* AXIOREN Crystalline Elemental Identity (Ax · 08) — Sharp Geometry + Space Grotesk / IBM Plex Sans */
:root,
html body[data-ds-dark-theme],
html.dark body,
html body:not([data-ds-dark-theme]) {
  --dsh-font-family-text-default: 'IBM Plex Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  --dsw-font-family: 'IBM Plex Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  --dsw-font-family-brand: 'Space Grotesk', 'IBM Plex Sans', sans-serif;
  --dsw-font-family-mono: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  --dsw-radius-xs: 2px;
  --dsw-radius-sm: 4px;
  --dsw-radius-md: 6px;
  --dsw-radius-lg: 8px;
  --dsw-radius-xl: 10px;
  --dsw-radius-panel: 12px;
}

html body[data-ds-dark-theme],
html.dark body {
  --dsw-font-family: 'IBM Plex Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  --dsw-font-family-brand: 'Space Grotesk', 'IBM Plex Sans', sans-serif;
  --dsw-font-family-mono: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  --dsw-alias-bg-base: #090e14;
  --dsw-alias-bg-document-preview: #090e14;
  --dsw-alias-bg-document-selection: rgba(56, 189, 248, 0.22);
  --dsw-alias-bg-presentation-stage: #05080c;
  --dsw-alias-bg-layer-1: #0f1620;
  --dsw-alias-bg-layer-2: #141e2b;
  --dsw-alias-bg-layer-3: #1b2838;
  --dsw-alias-bg-module-platform: #111925;
  --dsw-alias-bg-multi-select: #162231;
  --dsw-alias-bg-overlay: #111925;
  --dsw-alias-bg-skeleton: rgba(125, 211, 252, 0.08);
  --dsw-specific-sidebar-fill: #0c121b;
  --dsw-specific-sidebar-nav-item-active: rgba(56, 189, 248, 0.13);
  --dsw-specific-sidebar-nav-item-active-accent: rgba(56, 189, 248, 0.20);
  --dsw-specific-input-major: #111a26;
  --dsw-specific-selector: #131d29;
  --dsw-specific-menu: #101722;
  --dsw-specific-tip: #141e2b;
  --dsw-alias-card-fill: #101722;
  --dsw-alias-card-fill-hover: #162030;
  --dsw-alias-hovercard-bg: #111925;
  --dsw-alias-markdown-citation: #182534;
  --dsw-alias-markdown-code-block-banner: #131d29;
  --dsw-alias-markdown-code-block: #0c131c;
  --dsw-alias-markdown-code-segment-selected: #1b2938;
  --dsw-alias-markdown-code-segment-unselected: #101722;
  --dsw-alias-markdown-inline-code: #162130;
  --dsw-alias-markdown-placeholder: #131d29;
  --dsw-alias-markdown-tag: #14202e;
  --dsw-alias-border-l1: rgba(148, 163, 184, 0.08);
  --dsw-alias-border-l2-darkmode-thin: rgba(148, 163, 184, 0.11);
  --dsw-alias-border-l2: rgba(148, 163, 184, 0.14);
  --dsw-alias-border-l3: rgba(125, 211, 252, 0.22);
  --dsw-alias-border-l4: rgba(125, 211, 252, 0.30);
  --dsw-alias-border-selected: rgba(56, 189, 248, 0.48);
  --dsw-alias-appearance-selected-border: #38bdf8;
  --dsw-alias-label-primary: #eef6ff;
  --dsw-alias-label-primary-bluish: #eef6ff;
  --dsw-alias-label-primary-dimmed: #cbd8e6;
  --dsw-alias-label-secondary: #94a7be;
  --dsw-alias-label-tertiary: #64778e;
  --dsw-alias-label-deep-diving: #94a7be;
  --dsw-alias-label-deep-diving-shimmer: #7dd3fc;
  --dsw-alias-link: #38bdf8;
  --dsw-alias-brand-primary: #38bdf8;
  --dsw-alias-brand-primary-invert: #05131f;
  --dsw-alias-brand-primary-new-colorprimary-new-color: #38bdf8;
  --dsw-alias-brand-text: #7dd3fc;
  --dsw-alias-button-contrast-fill: #eef6ff;
  --dsw-alias-button-elevated-fill: #1b2838;
  --dsw-alias-button-floating-fill: #131c27;
  --dsw-alias-button-floating-hover: #1b2838;
  --dsw-alias-button-ghost-active-border: rgba(56, 189, 248, 0.28);
  --dsw-alias-button-ghost-active-fill: rgba(56, 189, 248, 0.12);
  --dsw-alias-button-ghost-active-hover: rgba(56, 189, 248, 0.18);
  --dsw-alias-button-info-fill: #38bdf8;
  --dsw-alias-button-info-hover: #7dd3fc;
  --dsw-alias-button-primary-dimmed: rgba(56, 189, 248, 0.22);
  --dsw-alias-button-primary-fill: #38bdf8;
  --dsw-alias-button-primary-hover: #7dd3fc;
  --dsw-alias-state-business-primary: #38bdf8;
  --dsw-alias-state-business-tertiary: rgba(56, 189, 248, 0.14);
  --dsw-alias-interactive-bg-hover: rgba(125, 211, 252, 0.08);
  --dsw-alias-interactive-bg-active: rgba(56, 189, 248, 0.14);
  --dsw-alias-interactive-bg-hover-solid: #16202e;
  --dsw-alias-state-success-primary: #2dd4bf;
  --dsw-alias-state-warn-label: #fbbf24;
  --dsw-alias-state-warn-primary: #f59e0b;
  --dsw-alias-state-error-primary: #f87171;
  --dsw-alias-scrollbar-bg-l1: rgba(148, 163, 184, 0.18);
  --dsw-alias-scrollbar-bg-l2: rgba(148, 163, 184, 0.28);
  --dsw-alias-scrollbar-hover-l1: rgba(125, 211, 252, 0.34);
  --dsw-alias-scrollbar-hover-l2: rgba(125, 211, 252, 0.45);
  background-color: var(--dsw-alias-bg-base);
  color: var(--dsw-alias-label-primary);
}

html body:not([data-ds-dark-theme]) {
  --dsw-font-family: 'IBM Plex Sans', 'Inter', -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', sans-serif;
  --dsw-font-family-mono: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  --dsw-alias-bg-base: #f4f7fb;
  --dsw-alias-bg-layer-1: #ffffff;
  --dsw-alias-bg-layer-2: #e9eff7;
  --dsw-alias-bg-layer-3: #dce6f2;
  --dsw-specific-sidebar-fill: #eaf0f7;
  --dsw-specific-sidebar-nav-item-active: rgba(2, 132, 199, 0.12);
  --dsw-specific-sidebar-nav-item-active-accent: rgba(2, 132, 199, 0.18);
  --dsw-specific-input-major: #ffffff;
  --dsw-alias-card-fill: #ffffff;
  --dsw-alias-card-fill-hover: #f1f6fc;
  --dsw-alias-border-l1: rgba(15, 23, 42, 0.06);
  --dsw-alias-border-l2: rgba(15, 23, 42, 0.10);
  --dsw-alias-border-l3: rgba(2, 132, 199, 0.22);
  --dsw-alias-border-l4: rgba(2, 132, 199, 0.32);
  --dsw-alias-border-selected: rgba(2, 132, 199, 0.50);
  --dsw-alias-label-primary: #0f172a;
  --dsw-alias-label-secondary: #475569;
  --dsw-alias-label-tertiary: #64748b;
  --dsw-alias-link: #0284c7;
  --dsw-alias-brand-primary: #0284c7;
  --dsw-alias-brand-primary-invert: #ffffff;
  --dsw-alias-button-primary-fill: #0284c7;
  --dsw-alias-button-primary-hover: #0369a1;
  --dsw-alias-button-info-fill: #0284c7;
  --dsw-alias-button-info-hover: #0369a1;
  --dsw-alias-state-business-primary: #0284c7;
  --dsw-alias-state-success-primary: #0d9488;
  --dsw-alias-state-warn-label: #d97706;
  --dsw-alias-state-warn-primary: #d97706;
  --dsw-alias-state-error-primary: #dc2626;
}

/* Elemental Lab Stage Backdrop (Obsidian + Ionized Field + Subtle Coordinate Grid) */
body[data-ds-dark-theme] main {
  background-color: var(--dsw-alias-bg-base);
  background-image:
    radial-gradient(640px 340px at 50% 34%, rgba(56, 189, 248, 0.09), transparent 72%),
    radial-gradient(rgba(125, 211, 252, 0.065) 1px, transparent 1px);
  background-size: 100% 100%, 28px 28px;
}
html[data-axio-mode="swarm"] body[data-ds-dark-theme] main {
  background-image:
    radial-gradient(640px 340px at 50% 34%, rgba(45, 212, 191, 0.10), transparent 72%),
    radial-gradient(rgba(45, 212, 191, 0.065) 1px, transparent 1px);
}

/* Elemental Periodic Tile [Ax · 08] for Hero Mark, Sidebar Hex Brand & Crystalline Chrome */
.ax-brand-hex {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  color: #7dd3fc;
  filter: drop-shadow(0 0 8px rgba(56, 189, 248, 0.25));
}
body:not([data-ds-dark-theme]) .ax-brand-hex {
  color: #0284c7;
  filter: none;
}
.ax-brand-word {
  font-family: var(--dsw-font-family-brand, 'Space Grotesk', sans-serif);
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0.11em;
  line-height: 1;
  color: var(--dsw-alias-label-primary, #eef6ff);
}
.ax-brand-idx {
  margin-left: 3px;
  font-family: var(--dsw-font-family-mono, monospace);
  font-size: 9px;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: #38bdf8;
  vertical-align: super;
}
body:not([data-ds-dark-theme]) .ax-brand-idx { color: #0284c7; }

.ax-element-tile {
  position: relative;
  display: inline-flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 46px;
  height: 46px;
  border-radius: 6px;
  border: 1px solid rgba(56, 189, 248, 0.48);
  background: linear-gradient(155deg, rgba(18, 30, 44, 0.98), rgba(9, 15, 23, 0.98));
  box-shadow:
    inset 0 1px 0 rgba(125, 211, 252, 0.28),
    inset 0 0 0 2px rgba(56, 189, 248, 0.06),
    0 8px 24px rgba(2, 132, 199, 0.20);
  color: #eef6ff;
  font-family: var(--dsw-font-family-mono, monospace);
  user-select: none;
  flex: 0 0 auto;
  transition: border-color 180ms ease, box-shadow 180ms ease;
}
.ax-element-tile::before,
.ax-element-tile::after {
  content: '';
  position: absolute;
  width: 6px;
  height: 6px;
  pointer-events: none;
}
.ax-element-tile::before {
  top: -1px; left: -1px;
  border-top: 2px solid #38bdf8; border-left: 2px solid #38bdf8;
  border-top-left-radius: 3px;
}
.ax-element-tile::after {
  bottom: -1px; right: -1px;
  border-bottom: 2px solid #2dd4bf; border-right: 2px solid #2dd4bf;
  border-bottom-right-radius: 3px;
}
html[data-axio-mode="swarm"] .ax-element-tile {
  border-color: rgba(45, 212, 191, 0.54);
  box-shadow:
    inset 0 1px 0 rgba(94, 234, 212, 0.28),
    0 8px 24px rgba(13, 148, 136, 0.24);
}
body:not([data-ds-dark-theme]) .ax-element-tile {
  background: linear-gradient(155deg, #ffffff, #e6f2fc);
  border-color: rgba(2, 132, 199, 0.42);
  color: #0c4a6e;
  box-shadow: 0 6px 18px rgba(2, 132, 199, 0.12);
}
.ax-el-num {
  position: absolute;
  top: 4px;
  left: 5px;
  font-size: 8.5px;
  font-weight: 500;
  line-height: 1;
  color: #7dd3fc;
  opacity: 0.92;
}
body:not([data-ds-dark-theme]) .ax-el-num { color: #0284c7; }
.ax-el-valence {
  position: absolute;
  top: 5px;
  right: 5px;
  width: 5px;
  height: 5px;
  border-radius: 1.5px;
  background: #38bdf8;
  box-shadow: 0 0 6px rgba(56, 189, 248, 0.85);
}
html[data-axio-mode="swarm"] .ax-el-valence {
  background: #2dd4bf;
  box-shadow: 0 0 6px rgba(45, 212, 191, 0.85);
}
.ax-el-sym {
  font-family: var(--dsw-font-family-brand, 'Space Grotesk', sans-serif);
  font-size: 19px;
  font-weight: 600;
  letter-spacing: -0.04em;
  line-height: 1;
  margin-top: 1px;
}
.ax-el-mass {
  position: absolute;
  bottom: 3.5px;
  font-size: 7.5px;
  font-weight: 500;
  line-height: 1;
  letter-spacing: 0.02em;
  color: var(--dsw-alias-label-secondary, #94a7be);
}
.ax-element-wordmark {
  display: inline-flex;
  align-items: baseline;
  gap: 8px;
}
.ax-element-title {
  font-family: var(--dsw-font-family-brand, 'Space Grotesk', sans-serif);
  font-weight: 600;
  letter-spacing: 0.09em;
}

/* Override DSH pill/round Composer & Chrome Geometry into sharp Crystalline Lab Console */
[class*="InputBar"][class*="card"],
[class*="card_"][class*="hero"],
div:has(> textarea[aria-label]) {
  border-radius: 12px !important;
  corner-shape: unset !important;
}
main form [class*="card"],
[class*="InputBar"] {
  --dsw-radius-panel: 12px;
}
div:has(> div > button[aria-label*="Add"]),
[class*="toolbar"] button[aria-label*="Add" i],
button[aria-label*="Attach" i],
button[aria-label*="Add file" i] {
  border-radius: 6px !important;
  corner-shape: unset !important;
}
button[aria-label*="Send" i],
button[aria-label*="Submit" i],
button[class*="primary_"][type="button"]:has(svg) {
  border-radius: 7px !important;
  corner-shape: unset !important;
}
[class*="previewBadge"] {
  border-radius: 4px !important;
  font-family: var(--dsw-font-family-mono, monospace) !important;
  font-size: 10.5px !important;
  letter-spacing: 0.06em !important;
  text-transform: uppercase;
  border: 1px solid rgba(56, 189, 248, 0.30) !important;
  background: rgba(56, 189, 248, 0.10) !important;
  color: #7dd3fc !important;
}
[class*="newSessionBtn"],
button[class*="panelRow"] {
  border-radius: 6px !important;
  corner-shape: unset !important;
}

/* Sleek Orca 6px monochrome scrollbars */
::-webkit-scrollbar { width: 6px; height: 6px; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb { background: var(--dsw-alias-scrollbar-bg-l1, rgba(128,128,128,0.22)); border-radius: 999px; }
::-webkit-scrollbar-thumb:hover { background: var(--dsw-alias-scrollbar-hover-l1, rgba(128,128,128,0.38)); }

.ax-root {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  color: var(--dsw-alias-label-primary, #f0f0f0);
  font-size: 13px;
  font-weight: 400;
}
.ax-root *, .ax-dock-wrap, .ax-dock-wrap *, .ax-sidebar-tab *, .ax-popover *, .ax-toolbar-inline *, .ax-toast * { box-sizing: border-box; }
.ax-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 12px; }
.ax-caption { font-size: 12px; color: var(--dsw-alias-label-secondary, #a1a1aa); font-weight: 400; }

[data-tone="ok"] { color: color-mix(in srgb, var(--dsw-alias-state-success-primary, #22c55e) 82%, var(--dsw-alias-label-primary)); }
[data-tone="bad"] { color: color-mix(in srgb, var(--dsw-alias-state-error-primary, #ef4444) 84%, var(--dsw-alias-label-primary)); }
[data-tone="warn"] { color: color-mix(in srgb, var(--dsw-alias-state-warn-label, #eab308) 84%, var(--dsw-alias-label-primary)); }
[data-tone="accent"] { color: var(--dsw-alias-label-primary, #f0f0f0); }
[data-tone="muted"] { color: var(--dsw-alias-label-secondary, #a1a1aa); }

.ax-dot { width: 7px; height: 7px; border-radius: 50%; flex: 0 0 auto; display: inline-block; background: var(--dsw-alias-label-tertiary, #71717a); }
.ax-dot[data-kind="done"] { background: var(--dsw-alias-state-success-primary, #22c55e); }
.ax-dot[data-kind="ongoing"] { background: #eab308; box-shadow: 0 0 0 3px color-mix(in srgb, #eab308 22%, transparent); animation: ax-pulse 1.6s ease-in-out infinite; }
.ax-dot[data-kind="warning"] { background: var(--dsw-alias-state-warn-label, #eab308); }
.ax-dot[data-kind="error"] { background: var(--dsw-alias-state-error-primary, #ef4444); }
@keyframes ax-pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.45; } }

/* Orca Monochrome Buttons & Pills */
.ax-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 5px;
  min-height: 28px; padding: 0 10px; border-radius: 6px;
  font-size: 12px; font-weight: 500; cursor: pointer;
  border: 1px solid var(--dsw-alias-border-l2, rgba(255,255,255,0.08));
  background: var(--dsw-alias-bg-layer-2, #1c1c1e);
  color: var(--dsw-alias-label-primary, #f0f0f0);
  transition: background 120ms ease, border-color 120ms ease, color 120ms ease;
  white-space: nowrap;
}
.ax-btn:hover:not(:disabled) {
  background: var(--dsw-alias-bg-layer-3, #242427);
  border-color: var(--dsw-alias-border-l3, rgba(255,255,255,0.14));
}
.ax-btn:disabled { opacity: 0.42; cursor: not-allowed; }
.ax-btn-sm { min-height: 26px; padding: 0 9px; font-size: 12px; border-radius: 6px; }
.ax-btn-primary {
  background: var(--dsw-alias-button-primary-fill, #e5e5e5);
  border-color: var(--dsw-alias-button-primary-fill, #e5e5e5);
  color: var(--dsw-alias-brand-primary-invert, #0a0a0a);
}
.ax-btn-primary:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover, #ffffff); border-color: var(--dsw-alias-button-primary-hover, #ffffff); }
.ax-btn-ghost { background: transparent; border-color: transparent; color: var(--dsw-alias-label-secondary, #a1a1aa); }
.ax-btn-ghost:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover, rgba(255,255,255,0.06)); color: var(--dsw-alias-label-primary, #f0f0f0); border-color: transparent; }
.ax-btn[data-active="true"] {
  border-color: var(--dsw-alias-border-selected, rgba(255,255,255,0.24));
  background: color-mix(in srgb, var(--dsw-alias-label-primary, #f0f0f0) 11%, var(--dsw-alias-bg-layer-2, #1c1c1e));
  color: var(--dsw-alias-label-primary, #f0f0f0);
}

.ax-pill, .ax-chip {
  display: inline-flex; align-items: center; gap: 5px;
  padding: 2px 7px; border-radius: 5px; font-size: 11px; font-weight: 500;
  border: 1px solid var(--dsw-alias-border-l2, rgba(255,255,255,0.08));
  background: var(--dsw-alias-bg-layer-2, #1c1c1e);
  color: var(--dsw-alias-label-secondary, #a1a1aa);
  white-space: nowrap;
}
.ax-pill-btn {
  display: inline-flex; align-items: center; gap: 5px;
  min-height: 28px; padding: 0 9px; border-radius: 7px;
  font-size: 12px; font-weight: 500; cursor: pointer;
  border: 1px solid var(--dsw-alias-border-l2, rgba(255,255,255,0.09));
  background: transparent;
  color: var(--dsw-alias-label-secondary, #a1a1aa);
  white-space: nowrap;
  flex: 0 0 auto;
  transition: background 120ms ease, border-color 120ms ease, color 120ms ease;
}
.ax-pill-btn:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover, rgba(255,255,255,0.06));
  border-color: var(--dsw-alias-border-l3, rgba(255,255,255,0.14));
  color: var(--dsw-alias-label-primary, #f0f0f0);
}
.ax-pill-btn[data-active="true"] {
  border-color: var(--dsw-alias-border-selected, rgba(255,255,255,0.24));
  background: color-mix(in srgb, var(--dsw-alias-label-primary, #f0f0f0) 11%, var(--dsw-alias-bg-layer-1, #161617));
  color: var(--dsw-alias-label-primary, #f0f0f0);
}
.ax-toolbar-inline { display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap; max-width: 100%; min-width: 0; }
/* The composer row is the size container; the swarm settings button already names the leader there. */
@container (max-width: 560px) {
  .ax-toolbar-inline [data-axio-model-picker] { display: none; }
}

/* Segmented [Direct | Swarm] pill in composer bottom bar */
.ax-mode-seg {
  display: inline-flex; align-items: center; gap: 2px; padding: 2px;
  border-radius: 5px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(148,163,184,0.14));
  background: var(--dsw-alias-bg-base, #090e14);
  flex: 0 0 auto;
}
.ax-mode-seg-btn {
  display: inline-flex; align-items: center; gap: 5px;
  min-height: 24px; padding: 0 9px; border: 1px solid transparent; border-radius: 4px;
  background: transparent; color: var(--dsw-alias-label-secondary, #94a7be);
  font-size: 12px; font-weight: 500; cursor: pointer; white-space: nowrap;
  transition: background 120ms ease, color 120ms ease, border-color 120ms ease;
}
.ax-mode-seg-btn:hover { color: var(--dsw-alias-label-primary, #eef6ff); }
.ax-mode-seg-btn[data-active="true"] {
  background: rgba(56, 189, 248, 0.14);
  border-color: rgba(56, 189, 248, 0.34);
  color: var(--dsw-alias-label-primary, #eef6ff);
}
.ax-mode-seg-btn[data-axio-orchestrate-toggle="true"][data-active="true"] {
  background: rgba(45, 212, 191, 0.15);
  border-color: rgba(45, 212, 191, 0.38);
}
.ax-swarm-cfg-btn { max-width: 210px; }
.ax-swarm-cfg-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }

/* In Swarm mode, Swarm Config Popover owns Leader + Worker Pool; hide duplicate single Select model to keep composer on 1 row */
html[data-axio-mode="swarm"] button[aria-label*="Select model" i] {
  display: none !important;
}

/* Keep DSH Mode 1 ModelSelect readable & prevent line wrapping on desktop/split views */
@media (min-width: 520px) {
  button[aria-label*="Select model" i] {
    max-width: 185px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

/* Responsive left-rail status strip (renders centered 36x36 mini-badge inside collapsed rail matching Settings) */
.ax-status-strip {
  display: flex; align-items: center; gap: 6px;
  width: 100%; padding: 6px 10px; font-size: 12px;
  border: none; background: transparent; text-align: left; cursor: pointer; border-radius: 6px;
  color: var(--dsw-alias-label-secondary, #a1a1aa);
  overflow: hidden; min-width: 0;
  transition: background 120ms ease;
}
.ax-status-strip:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(255,255,255,0.06)); }
.ax-status-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; color: var(--dsw-alias-label-primary, #f0f0f0); }
.ax-status-count { margin-left: auto; flex: 0 0 auto; white-space: nowrap; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11px; }
.ax-status-strip[data-compact="true"] {
  width: 36px; height: 36px; padding: 0; justify-content: center; border-radius: 8px; flex: 0 0 auto; overflow: visible;
}
.ax-status-mini {
  display: inline-flex; flex: 0 0 auto; position: relative; width: 24px; height: 24px; border-radius: 7px;
  align-items: center; justify-content: center;
  border: 1px solid var(--dsw-alias-border-l3, rgba(255,255,255,0.16));
  background: var(--dsw-alias-bg-layer-2, rgba(255,255,255,0.06));
  color: var(--dsw-alias-label-primary, #e4e4e7); line-height: 1;
}
.ax-btn:focus-visible, .ax-pill-btn:focus-visible, .ax-mode-seg-btn:focus-visible, .ax-status-strip:focus-visible {
  outline: 2px solid var(--dsw-alias-border-selected, rgba(255,255,255,0.45));
  outline-offset: 1px;
}
.ax-status-mini-dot {
  position: absolute; top: -2px; right: -2px;
  width: 7px; height: 7px; border-radius: 999px;
  border: 1.5px solid var(--dsw-specific-sidebar-fill, #121213);
}
.ax-status-mini-dot[data-kind="done"] { background: #22c55e; }
.ax-status-mini-dot[data-kind="ongoing"] { background: #eab308; }
.ax-status-mini-dot[data-kind="warning"] { background: #eab308; }
.ax-status-mini-dot[data-kind="error"] { background: #ef4444; }

/* ActiveMissionStrip (Orca flat hairline card + nested worker update rows) */
.ax-dock-wrap { display: flex; flex-direction: column; gap: 6px; width: 100%; max-width: 792px; padding: 0 16px; margin: 0 auto 6px; }
.ax-dock-card {
  border-radius: 10px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(255,255,255,0.08));
  background: var(--dsw-alias-card-fill, #141415);
  padding: 9px 12px;
  display: flex; flex-direction: column; gap: 7px;
}
.ax-seg-bar {
  display: flex; align-items: stretch; gap: 2px; height: 2px; width: 100%;
  border-radius: 999px; overflow: hidden;
  background: var(--dsw-alias-border-l1, rgba(255,255,255,0.06));
}
.ax-seg-bar > span { height: 100%; min-width: 4px; transition: width 220ms ease; }
.ax-seg-bar > span[data-kind="ok"] { background: var(--dsw-alias-state-success-primary, #22c55e); }
.ax-seg-bar > span[data-kind="ongoing"] { background: #eab308; animation: ax-pulse 1.5s ease-in-out infinite; }
.ax-seg-bar > span[data-kind="bad"] { background: var(--dsw-alias-state-error-primary, #ef4444); }
.ax-dock-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: nowrap; min-width: 0; }
.ax-dock-title { display: inline-flex; align-items: center; gap: 7px; font-size: 12.5px; font-weight: 500; min-width: 0; overflow: hidden; white-space: nowrap; }
.ax-dock-title-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ax-dock-actions { display: inline-flex; align-items: center; gap: 4px; flex: 0 0 auto; }
.ax-dock-workers { display: flex; flex-direction: column; gap: 4px; }
.ax-dock-workers[data-scroll="true"] { max-height: 220px; overflow-y: auto; }
/* The name keeps room for about 12 characters; a longer model label then moves to its own line. */
.ax-mission-name { display: inline-flex; align-items: center; gap: 7px; min-width: 0; flex: 1 1 110px; }
.ax-mission-name > span:last-child, .ax-worker-meta > .ax-mono { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ax-cooldowns { list-style: none; margin: 0; padding: 4px 0 0; display: flex; flex-direction: column; gap: 4px; }
.ax-cooldowns li { display: flex; align-items: baseline; gap: 6px; overflow-wrap: anywhere; }
.ax-mission-reason { flex: 1 0 100%; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; overflow-wrap: anywhere; }
.ax-dock-worker-row {
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 2px 8px;
  padding: 5px 8px; border-radius: 6px;
  border: 1px solid var(--dsw-alias-border-l1, rgba(255,255,255,0.05));
  background: var(--dsw-alias-bg-layer-1, #161617);
  font-size: 12px;
}
.ax-worker-meta { display: inline-flex; align-items: center; gap: 8px; min-width: 0; max-width: 100%; font-variant-numeric: tabular-nums; }
.ax-diff-pill { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11px; color: var(--dsw-alias-state-success-primary, #22c55e); }
.ax-progress-bar {
  height: 2px; border-radius: 999px; overflow: hidden;
  background: var(--dsw-alias-border-l1, rgba(255,255,255,0.06));
}
.ax-progress-bar > span {
  display: block; height: 100%; width: 42%;
  background: var(--dsw-alias-label-secondary, #a1a1aa);
  animation: ax-indet 1.2s ease-in-out infinite;
}
@keyframes ax-indet {
  0% { transform: translateX(-100%); }
  100% { transform: translateX(260%); }
}

/* AXIOREN Orchestrate main panel (main slot, key axio-workspace) */
.ax-orchestrate-panel {
  height: 100%; width: 100%; min-height: 0; box-sizing: border-box;
  display: flex; flex-direction: column; gap: 10px;
  padding: 18px 22px; overflow-y: auto;
  background: var(--dsw-alias-bg-base, #0a0a0a); color: var(--dsw-alias-label-primary, #f0f0f0);
  font-size: 13px;
}
.ax-orchestrate-head { display: flex; align-items: center; gap: 10px; flex: 0 0 auto; width: 100%; max-width: 760px; margin: 0 auto; }
.ax-orchestrate-glyph {
  width: 34px; height: 34px; border-radius: 9px; flex: 0 0 auto;
  display: inline-flex; align-items: center; justify-content: center;
  border: 1px solid var(--dsw-alias-border-l3, rgba(255,255,255,0.12));
  background: var(--dsw-alias-bg-layer-2, rgba(255,255,255,0.06));
  color: var(--dsw-alias-label-primary, #e4e4e7);
}
.ax-orchestrate-headtext { display: flex; flex-direction: column; gap: 1px; min-width: 0; flex: 1 1 auto; }
.ax-orchestrate-title { margin: 0; font-size: 15px; font-weight: 600; line-height: 1.25; }
.ax-orchestrate-body { display: flex; flex-direction: column; gap: 8px; flex: 1 1 auto; min-height: 120px; width: 100%; max-width: 760px; margin: 0 auto; }
.ax-orchestrate-recent { display: flex; flex-direction: column; gap: 6px; }
.ax-orchestrate-recent h3 { margin: 4px 0 2px; font-weight: 500; }
button.ax-dock-worker-row { width: 100%; color: inherit; font-family: inherit; text-align: left; cursor: pointer; }
button.ax-dock-worker-row:disabled { cursor: default; }
button.ax-dock-worker-row:not(:disabled):hover { border-color: var(--dsw-alias-border-l2, rgba(255,255,255,0.16)); }
button.ax-dock-worker-row:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #5b9dd9); outline-offset: 1px; }
.ax-orchestrate-recent-title { display: inline-flex; align-items: center; gap: 8px; min-width: 0; flex: 1 1 0; }
.ax-orchestrate-recent-title > span:last-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* Portal Popovers (Orca floating dark surface) */
.ax-popover {
  position: fixed; z-index: 9999; min-width: 300px; max-width: min(440px, calc(100vw - 24px));
  box-sizing: border-box;
  max-height: min(440px, calc(100vh - 24px));
  display: flex; flex-direction: column;
  border-radius: 10px;
  border: 1px solid var(--dsw-alias-border-l3, rgba(255,255,255,0.12));
  background: var(--dsw-alias-bg-layer-1, #171717);
  color: var(--dsw-alias-label-primary, #f0f0f0);
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.52);
  overflow: hidden;
  font-size: 13px;
}
.ax-pop-head {
  display: flex; align-items: center; justify-content: space-between; gap: 8px; flex: 0 0 auto;
  padding: 10px 12px; border-bottom: 1px solid var(--dsw-alias-border-l2, rgba(255,255,255,0.08));
}
.ax-pop-title { font-weight: 600; font-size: 13px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ax-pop-body { padding: 12px; overflow-y: auto; min-height: 0; }
.ax-popover-search { padding: 8px; border-bottom: 1px solid var(--dsw-alias-border-l2, rgba(255,255,255,0.08)); }
.ax-popover-search input {
  width: 100%; height: 30px; padding: 0 10px; border-radius: 6px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(255,255,255,0.09));
  background: var(--dsw-alias-bg-base, #0a0a0a);
  color: inherit; font-size: 12px; outline: none;
}
.ax-popover-search input:focus { border-color: var(--dsw-alias-border-selected, rgba(255,255,255,0.28)); }
.ax-popover-body { overflow-y: auto; padding: 6px; display: flex; flex-direction: column; gap: 3px; }
.ax-popover-sec { padding: 6px 8px 2px; font-size: 11px; font-weight: 500; text-transform: uppercase; letter-spacing: 0.05em; color: var(--dsw-alias-label-tertiary, #71717a); }
.ax-pop-item {
  width: 100%; text-align: left; display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: 6px 9px; border-radius: 6px; border: 1px solid transparent;
  background: transparent; color: inherit; cursor: pointer; font-size: 12.5px;
}
.ax-pop-item:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(255,255,255,0.06)); }
.ax-pop-item[aria-selected="true"] {
  background: var(--dsw-alias-interactive-bg-active, rgba(255,255,255,0.10));
  border-color: var(--dsw-alias-border-l3, rgba(255,255,255,0.14));
}
.ax-pop-sub { font-size: 11px; color: var(--dsw-alias-label-secondary, #a1a1aa); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 260px; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
.ax-discuss-body { display: flex; flex-direction: column; gap: 8px; max-height: 520px; }
.ax-discuss-input { width: 100%; box-sizing: border-box; resize: vertical; padding: 6px 8px; font: inherit; color: inherit; background: transparent; border: 1px solid var(--dsw-alias-border-l2, rgba(255,255,255,0.14)); border-radius: 6px; }
.ax-discuss-select { padding: 4px 6px; font: inherit; color: inherit; background: transparent; border: 1px solid var(--dsw-alias-border-l2, rgba(255,255,255,0.14)); border-radius: 6px; }
.ax-discuss-row { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
.ax-discuss-card { display: flex; flex-direction: column; gap: 6px; padding: 8px; border: 1px solid var(--dsw-alias-border-l2, rgba(255,255,255,0.12)); border-radius: 8px; }
.ax-discuss-turn { padding-left: 8px; border-left: 2px solid var(--dsw-alias-border-l2, rgba(255,255,255,0.14)); }
.ax-discuss-text { white-space: pre-wrap; overflow-wrap: anywhere; font-size: 12px; max-height: 180px; overflow-y: auto; margin: 0; }
.ax-discuss-minutes { display: flex; flex-direction: column; gap: 4px; padding-top: 6px; border-top: 1px solid var(--dsw-alias-border-l2, rgba(255,255,255,0.12)); }
.ax-discuss-decision { font-weight: 600; white-space: pre-wrap; }
.ax-discuss-error { color: var(--dsw-alias-label-danger, #f87171); font-size: 12px; }

/* Right Sidebar & Orca Pill Tabs */
.ax-sidebar-tab { display: flex; flex-direction: column; height: 100%; min-height: 0; font-size: 13px; color: var(--dsw-alias-label-primary, #f0f0f0); background: var(--dsw-alias-bg-base, #0a0a0a); }
.ax-subtabs {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: 7px 12px;
  border-bottom: 1px solid var(--dsw-alias-border-l2, rgba(255,255,255,0.07));
  background: var(--dsw-alias-bg-layer-1, #141415);
  flex: 0 0 auto;
}
.ax-seg { display: inline-flex; align-items: center; gap: 2px; padding: 2px; border-radius: 7px; background: var(--dsw-alias-bg-base, #0a0a0a); border: 1px solid var(--dsw-alias-border-l1, rgba(255,255,255,0.05)); }
.ax-seg button {
  border: none; background: transparent; color: var(--dsw-alias-label-secondary, #a1a1aa);
  padding: 4px 10px; border-radius: 5px; font-size: 12px; font-weight: 500; cursor: pointer;
  transition: background 110ms ease, color 110ms ease;
}
.ax-seg button:hover { color: var(--dsw-alias-label-primary, #f0f0f0); }
.ax-seg button[aria-selected="true"] {
  background: color-mix(in srgb, var(--dsw-alias-label-primary, #f0f0f0) 11%, var(--dsw-alias-bg-layer-1, #171717));
  color: var(--dsw-alias-label-primary, #f0f0f0);
}

/* React Flow Topology Canvas & Orca Hairline PaneCard Nodes */
.ax-flow-wrap {
  position: relative; flex: 1 1 auto; min-height: 220px; width: 100%;
  background: var(--dsw-alias-bg-base, #0a0a0a);
}
.ax-flow-wrap .react-flow { background: transparent; }
.ax-flow-wrap .react-flow__controls {
  border-radius: 7px; overflow: hidden;
  border: 1px solid var(--dsw-alias-border-l2, rgba(255,255,255,0.09));
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.36);
}
.ax-flow-wrap .react-flow__controls-button {
  background: var(--dsw-alias-card-fill, #141415);
  color: var(--dsw-alias-label-secondary, #a1a1aa);
  border-bottom: 1px solid var(--dsw-alias-border-l2, rgba(255,255,255,0.07));
}
.ax-flow-wrap .react-flow__controls-button:hover { background: var(--dsw-alias-bg-layer-2, #1c1c1e); color: var(--dsw-alias-label-primary, #f0f0f0); }
.ax-flow-wrap .react-flow__minimap {
  border-radius: 7px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(255,255,255,0.09));
  background: var(--dsw-alias-card-fill, #141415);
}
.ax-flow-node {
  position: relative; overflow: hidden;
  width: 232px; padding: 10px 12px; border-radius: 9px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(255,255,255,0.09));
  background: var(--dsw-alias-card-fill, #141415);
  color: var(--dsw-alias-label-primary, #f0f0f0);
  display: flex; flex-direction: column; gap: 6px;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.24);
  transition: border-color 120ms ease, background 120ms ease;
}
.ax-flow-node::before {
  content: ''; position: absolute; left: 0; top: 0; right: 0; height: 2px;
  background: transparent;
}
.ax-flow-node:hover {
  background: var(--dsw-alias-card-fill-hover, #1b1b1d);
  border-color: var(--dsw-alias-border-l3, rgba(255,255,255,0.16));
}
.ax-flow-node[data-selected="true"] {
  border-color: var(--dsw-alias-label-primary, #f0f0f0);
  box-shadow: 0 0 0 1px var(--dsw-alias-label-primary, #f0f0f0), 0 6px 20px rgba(0, 0, 0, 0.36);
}
.ax-flow-node[data-tone="ok"]::before { background: var(--dsw-alias-state-success-primary, #22c55e); }
.ax-flow-node[data-tone="accent"]::before { background: #eab308; }
.ax-flow-node[data-tone="warn"]::before { background: var(--dsw-alias-state-warn-label, #eab308); }
.ax-flow-node[data-tone="bad"]::before { background: var(--dsw-alias-state-error-primary, #ef4444); }
.ax-flow-node[data-tone="ok"] { border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary, #22c55e) 35%, var(--dsw-alias-border-l2, rgba(255,255,255,0.09))); }
.ax-flow-node[data-tone="accent"] { border-color: color-mix(in srgb, #eab308 38%, var(--dsw-alias-border-l2, rgba(255,255,255,0.09))); }
.ax-flow-node[data-tone="warn"] { border-color: color-mix(in srgb, var(--dsw-alias-state-warn-label, #eab308) 40%, var(--dsw-alias-border-l2, rgba(255,255,255,0.09))); }
.ax-flow-node[data-tone="bad"] { border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary, #ef4444) 44%, var(--dsw-alias-border-l2, rgba(255,255,255,0.09))); }
.ax-node-icon {
  display: inline-flex; align-items: center; justify-content: center;
  width: 22px; height: 22px; border-radius: 6px; flex: 0 0 auto;
  background: var(--dsw-alias-bg-layer-2, #1c1c1e);
  color: var(--dsw-alias-label-secondary, #a1a1aa);
  border: 1px solid var(--dsw-alias-border-l2, rgba(255,255,255,0.08));
}
.ax-flow-node[data-tone="ok"] .ax-node-icon {
  color: var(--dsw-alias-state-success-primary, #22c55e);
  border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary, #22c55e) 28%, transparent);
}
.ax-flow-node[data-tone="accent"] .ax-node-icon {
  color: #eab308;
  border-color: color-mix(in srgb, #eab308 30%, transparent);
}
.ax-flow-node[data-tone="bad"] .ax-node-icon {
  color: var(--dsw-alias-state-error-primary, #ef4444);
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary, #ef4444) 30%, transparent);
}
.ax-flow-node[data-tone="warn"] .ax-node-icon {
  color: var(--dsw-alias-state-warn-label, #eab308);
  border-color: color-mix(in srgb, var(--dsw-alias-state-warn-label, #eab308) 30%, transparent);
}
.ax-flow-node .react-flow__handle {
  width: 7px; height: 7px; border-radius: 50%;
  background: var(--dsw-alias-label-tertiary, #71717a);
  border: 1.5px solid var(--dsw-alias-card-fill, #141415);
}

/* Time-Travel Scrubber */
.ax-scrubber {
  display: flex; align-items: center; gap: 8px; padding: 7px 12px;
  border-top: 1px solid var(--dsw-alias-border-l2, rgba(255,255,255,0.07));
  background: var(--dsw-alias-bg-layer-1, #141415);
  flex: 0 0 auto;
}
.ax-scrubber input[type="range"] { flex: 1 1 auto; accent-color: var(--dsw-alias-label-primary, #e5e5e5); cursor: pointer; }

/* Swarm Board & Diff (Orca Activity Inbox + Git Diff style) */
.ax-scroll { overflow-y: auto; min-height: 0; content-visibility: auto; contain: layout style; }
.ax-swarm-item {
  padding: 8px 12px; border-bottom: 1px solid var(--dsw-alias-border-l1, rgba(255,255,255,0.06));
  font-size: 12.5px; display: flex; flex-direction: column; gap: 3px;
  transition: background 100ms ease;
}
.ax-swarm-item:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(255,255,255,0.04)); }
.ax-diff-box {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 11px; line-height: 1.5; overflow: auto; max-height: 320px;
  border-radius: 7px; border: 1px solid var(--dsw-alias-border-l2, rgba(255,255,255,0.08));
  background: var(--dsw-alias-markdown-code-block, #111112); padding: 6px 0;
}
.ax-diff-line { padding: 0 8px; white-space: pre; }
.ax-diff-add { background: color-mix(in srgb, var(--dsw-alias-state-success-primary, #22c55e) 14%, transparent); }
.ax-diff-del { background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #ef4444) 14%, transparent); }
.ax-diff-hunk { color: var(--dsw-alias-label-secondary, #a1a1aa); }

/* Graph-First 3-Column Orca Studio */
.ax-studio { display: flex; flex-direction: row; flex: 1 1 auto; min-height: 0; height: 100%; width: 100%; background: var(--dsw-alias-bg-base, #0a0a0a); }
.ax-studio-rail {
  width: 240px; flex: 0 0 auto; display: flex; flex-direction: column; min-height: 0;
  border-right: 1px solid var(--dsw-alias-border-l2, rgba(255,255,255,0.07));
  background: var(--dsw-specific-sidebar-fill, #121213);
}
.ax-studio-main { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; min-height: 0; background: var(--dsw-alias-bg-base, #0a0a0a); }
.ax-studio-inspector {
  width: 320px; flex: 0 0 auto; display: flex; flex-direction: column; min-height: 0;
  border-left: 1px solid var(--dsw-alias-border-l2, rgba(255,255,255,0.07));
  background: var(--dsw-alias-bg-layer-1, #141415);
}
.ax-rail-item {
  width: 100%; text-align: left; display: flex; flex-direction: column; gap: 2px;
  padding: 7px 10px; border-radius: 6px; border: 1px solid transparent;
  background: transparent; color: inherit; cursor: pointer;
}
.ax-rail-item:hover { background: var(--dsw-alias-interactive-bg-hover, rgba(255,255,255,0.06)); }
.ax-rail-item[data-active="true"] {
  background: var(--dsw-specific-sidebar-nav-item-active, #1e1e20);
  border-color: var(--dsw-alias-border-l3, rgba(255,255,255,0.12));
}
.ax-kv { display: flex; flex-direction: column; gap: 5px; margin: 0; }
.ax-kv-row { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; font-size: 12px; }
.ax-kv-row dt { color: var(--dsw-alias-label-secondary, #a1a1aa); }
.ax-kv-row dd { margin: 0; text-align: right; word-break: break-word; font-variant-numeric: tabular-nums; }
.ax-empty {
  flex: 1 1 auto; display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 6px; padding: 28px 16px; text-align: center;
}
.ax-empty h3 { margin: 0; font-size: 14px; font-weight: 500; }
.ax-empty p { margin: 0; font-size: 12px; color: var(--dsw-alias-label-secondary, #a1a1aa); max-width: 320px; }

.ax-toast {
  position: fixed; right: 16px; bottom: 16px; z-index: 10000;
  display: inline-flex; align-items: center; gap: 8px;
  padding: 8px 12px; border-radius: 8px; font-size: 12px; font-weight: 500;
  border: 1px solid var(--dsw-alias-border-l3, rgba(255,255,255,0.12));
  background: var(--dsw-alias-card-fill, #171717);
  color: var(--dsw-alias-label-primary, #f0f0f0);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
}

/* 5-Wedge Radial Quick-Action Menu (Orca Carbon Monochrome) */
.ax-radial-backdrop {
  position: fixed; inset: 0; z-index: 10010;
  background: rgba(0, 0, 0, 0.22);
}
.ax-radial-ring {
  position: fixed; width: 220px; height: 220px;
  display: flex; flex-direction: column; align-items: center;
  user-select: none;
  filter: drop-shadow(0 18px 42px rgba(0, 0, 0, 0.65));
}
.ax-radial-svg { overflow: visible; }
.ax-radial-outer-bg {
  fill: var(--dsw-alias-card-fill, #141415);
  stroke: var(--dsw-alias-border-l3, rgba(255, 255, 255, 0.11));
  stroke-width: 1;
}
.ax-radial-wedge { cursor: pointer; }
.ax-radial-slice {
  fill: var(--dsw-alias-bg-layer-2, #1c1c1e);
  stroke: var(--dsw-alias-border-l2, rgba(255, 255, 255, 0.08));
  stroke-width: 1;
  transition: fill 110ms ease;
}
.ax-radial-wedge[data-active="true"] .ax-radial-slice {
  fill: var(--dsw-alias-bg-layer-3, #2a2a2e);
}
.ax-radial-rim {
  fill: none;
  stroke: var(--dsw-alias-label-primary, rgba(240, 240, 240, 0.72));
  stroke-width: 3;
  stroke-linecap: round;
  pointer-events: none;
}
.ax-radial-icon {
  width: 24px; height: 24px;
  display: flex; align-items: center; justify-content: center;
  color: var(--dsw-alias-label-secondary, #a1a1aa);
  transition: color 110ms ease, transform 110ms ease;
}
.ax-radial-wedge[data-active="true"] .ax-radial-icon {
  color: var(--dsw-alias-label-primary, #f0f0f0);
}
.ax-radial-hub {
  fill: var(--dsw-alias-bg-layer-1, #18181a);
  stroke: var(--dsw-alias-border-l3, rgba(255, 255, 255, 0.12));
  stroke-width: 1.25;
  cursor: pointer;
}
.ax-radial-hub:hover {
  fill: var(--dsw-alias-bg-layer-3, #262629);
}
.ax-radial-hub-dot {
  fill: none;
  stroke: var(--dsw-alias-label-tertiary, #71717a);
  stroke-width: 1.2;
}
.ax-radial-label {
  margin-top: 8px; padding: 6px 12px; border-radius: 7px;
  background: var(--dsw-alias-card-fill, #161617);
  border: 1px solid var(--dsw-alias-border-l3, rgba(255, 255, 255, 0.12));
  color: var(--dsw-alias-label-primary, #f0f0f0);
  font-size: 12px; font-weight: 500; white-space: nowrap;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
  pointer-events: none;
}

/* macOS Sequoia Single-Sidebar Carbon Glass Parallel Agentic IDE (.ax-orca-*, .ax-mac-*) */
.ax-orca-shell {
  --ax-font-sans: 'Inter', 'Geist', -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', Roboto, sans-serif;
  --ax-font-mono: 'JetBrains Mono', 'SF Mono', ui-monospace, 'Cascadia Code', Menlo, monospace;
  position: fixed; inset: 0; z-index: 40;
  display: flex; flex-direction: column; width: 100vw; max-width: 100vw; height: 100vh; min-height: 0; min-width: 0; overflow: hidden;
  background: #0b0b0d;
  color: var(--dsw-alias-label-primary, #ececef);
  font-family: var(--ax-font-sans);
  font-feature-settings: "cv02", "cv03", "cv04", "cv11";
  -webkit-font-smoothing: antialiased;
  letter-spacing: -0.011em;
  font-size: 13px;
}
.ax-orca-shell .ax-mono {
  font-family: var(--ax-font-mono);
  font-variant-numeric: tabular-nums;
}

/* macOS Unified 38px Window Chrome Topbar */
.ax-mac-topbar {
  height: 38px; padding: 0 12px; flex: 0 0 auto; min-width: 0;
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  background: var(--dsw-alias-bg-layer-1, #141417);
  border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  user-select: none;
}
.ax-mac-topbar-left,
.ax-mac-topbar-center,
.ax-mac-topbar-right {
  display: inline-flex; align-items: center; gap: 8px; min-width: 0;
}
.ax-mac-topbar-center {
  flex: 1 1 auto; justify-content: center; overflow: hidden;
}
.ax-mac-lights {
  display: inline-flex; align-items: center; gap: 6px; padding: 0 4px 0 2px;
}
.ax-mac-light {
  width: 10px; height: 10px; border-radius: 50%; border: 0.5px solid rgba(0, 0, 0, 0.25);
  opacity: 0.55; transition: opacity 150ms cubic-bezier(0.2, 0.8, 0.2, 1), transform 150ms ease;
}
.ax-mac-topbar:hover .ax-mac-light { opacity: 0.95; }
.ax-mac-light[data-tone="close"] { background: #ff5f57; }
.ax-mac-light[data-tone="min"] { background: #febc2e; }
.ax-mac-light[data-tone="max"] { background: #28c840; }
.ax-mac-breadcrumb {
  display: inline-flex; align-items: center; gap: 6px; min-width: 0; max-width: 280px;
  font-size: 12px; color: var(--dsw-alias-label-secondary, #a1a1aa);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.ax-mac-segmented {
  display: inline-flex; align-items: center; gap: 2px; padding: 2px; border-radius: 7px;
  background: rgba(255, 255, 255, 0.05);
  border: 1px solid rgba(255, 255, 255, 0.08);
}
.ax-mac-seg-btn {
  height: 22px; padding: 0 9px; border-radius: 5px; border: none; background: transparent;
  color: var(--dsw-alias-label-secondary, #a1a1aa);
  font-size: 11.5px; font-weight: 500; cursor: pointer; white-space: nowrap;
  transition: background 140ms cubic-bezier(0.2, 0.8, 0.2, 1), color 140ms ease;
}
.ax-mac-seg-btn:hover { color: #f0f0f3; }
.ax-mac-seg-btn[data-active="true"] {
  background: rgba(255, 255, 255, 0.14);
  color: #ffffff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.35);
}

.ax-orca-body {
  display: flex; flex: 1 1 auto; min-height: 0; min-width: 0; max-width: 100%; overflow: hidden; width: 100%;
}
.ax-orca-sidebar {
  width: 256px; flex: 0 0 auto; display: flex; flex-direction: column; min-height: 0; min-width: 0;
  background: var(--dsw-alias-bg-layer-1, #141417);
  border-right: 1px solid rgba(255, 255, 255, 0.08);
  transition: width 150ms cubic-bezier(0.2, 0.8, 0.2, 1);
}
.ax-orca-sb-head {
  height: 36px; padding: 0 10px; flex: 0 0 auto;
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}
.ax-orca-brand {
  display: inline-flex; align-items: center; gap: 8px; font-weight: 600; font-size: 13px; letter-spacing: -0.015em;
}
.ax-orca-brand-badge {
  width: 20px; height: 20px; border-radius: 5px;
  display: inline-flex; align-items: center; justify-content: center;
  background: var(--dsw-alias-brand-primary, #f0f0f0);
  color: var(--dsw-alias-brand-primary-invert, #0a0a0a);
  font-size: 12px; font-weight: 700; line-height: 1;
}
.ax-orca-search {
  padding: 8px 10px 6px; flex: 0 0 auto;
}
.ax-orca-search input {
  width: 100%; height: 28px; padding: 0 10px; border-radius: 7px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.05);
  color: inherit; font-size: 12px; outline: none;
  transition: border-color 140ms ease, background 140ms ease;
}
.ax-orca-search input:focus {
  border-color: rgba(255, 255, 255, 0.24);
  background: rgba(255, 255, 255, 0.08);
}
.ax-orca-nav {
  padding: 2px 6px 6px; display: flex; flex-direction: column; gap: 1px; flex: 0 0 auto;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}
.ax-orca-nav-row {
  width: 100%; height: 27px; padding: 0 8px; border-radius: 6px; border: none;
  background: transparent; color: var(--dsw-alias-label-secondary, #a1a1aa);
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  font-size: 12.5px; cursor: pointer; text-align: left;
  transition: background 140ms cubic-bezier(0.2, 0.8, 0.2, 1), color 140ms ease;
}
.ax-orca-nav-row:hover { background: rgba(255, 255, 255, 0.06); color: #f0f0f3; }
.ax-orca-nav-row[data-active="true"] {
  background: rgba(255, 255, 255, 0.11);
  color: #ffffff;
}

/* External BYOA Agents & Apps Strip inside Single Sidebar */
.ax-byoa-section {
  padding: 6px 8px 8px; flex: 0 0 auto;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  display: flex; flex-direction: column; gap: 5px;
}
.ax-byoa-title {
  display: flex; align-items: center; justify-content: space-between;
  font-size: 10.5px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em;
  color: var(--dsw-alias-label-tertiary, #71717a); padding: 0 2px;
}
.ax-byoa-grid {
  display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px;
}
.ax-byoa-chip {
  display: inline-flex; align-items: center; justify-content: space-between; gap: 5px;
  height: 24px; padding: 0 7px; border-radius: 6px; min-width: 0;
  border: 1px solid rgba(255, 255, 255, 0.07);
  background: rgba(255, 255, 255, 0.03);
  color: var(--dsw-alias-label-secondary, #a1a1aa);
  font-size: 11px; cursor: pointer; text-align: left;
  transition: background 140ms ease, border-color 140ms ease, color 140ms ease;
}
.ax-byoa-chip:hover { background: rgba(255, 255, 255, 0.08); color: #f0f0f3; }
.ax-byoa-chip[data-active="true"] {
  background: rgba(255, 255, 255, 0.13);
  border-color: rgba(255, 255, 255, 0.28);
  color: #ffffff;
}
.ax-byoa-chip-name {
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}

.ax-orca-projects {
  flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 8px; display: flex; flex-direction: column; gap: 8px;
  content-visibility: auto; contain: layout style;
}
.ax-orca-host-bar {
  display: flex; align-items: center; justify-content: space-between; gap: 6px;
  padding: 5px 8px; border-radius: 6px;
  border: 1px solid rgba(255, 255, 255, 0.06);
  background: rgba(255, 255, 255, 0.035);
  font-size: 12px; font-weight: 500;
}
.ax-orca-proj-head {
  display: flex; align-items: center; justify-content: space-between; gap: 6px;
  padding: 4px 4px 2px; font-size: 12px; font-weight: 500; color: var(--dsw-alias-label-primary, #f0f0f0);
}
.ax-orca-wt-card {
  border-radius: 8px; padding: 7px 8px;
  border: 1px solid rgba(255, 255, 255, 0.07);
  background: rgba(255, 255, 255, 0.02);
  display: flex; flex-direction: column; gap: 4px;
  cursor: pointer; transition: background 140ms cubic-bezier(0.2, 0.8, 0.2, 1), border-color 140ms ease;
}
.ax-orca-wt-card:hover { background: rgba(255, 255, 255, 0.055); }
.ax-orca-wt-card[data-active="true"] {
  background: rgba(255, 255, 255, 0.09);
  border-color: rgba(255, 255, 255, 0.22);
}
.ax-orca-wt-title {
  display: flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 500; min-width: 0;
}
.ax-orca-wt-branch {
  font-family: var(--ax-font-mono);
  font-size: 10.5px; color: var(--dsw-alias-label-tertiary, #71717a);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding-left: 13px;
}
.ax-orca-worker-sub {
  display: flex; align-items: center; justify-content: space-between; gap: 6px;
  padding: 3px 6px 3px 13px; border-radius: 5px; border: none; background: transparent;
  color: var(--dsw-alias-label-secondary, #a1a1aa); width: 100%; text-align: left;
  font-size: 12px; cursor: pointer;
}
.ax-orca-worker-sub:hover { background: rgba(255, 255, 255, 0.07); color: #f0f0f3; }
.ax-orca-worker-sub[data-active="true"] { background: rgba(255, 255, 255, 0.11); color: #ffffff; }
.ax-orca-sb-foot {
  padding: 6px 8px; flex: 0 0 auto; display: flex; align-items: center; justify-content: space-between; gap: 6px;
  border-top: 1px solid rgba(255, 255, 255, 0.06);
}

/* Center Coordinator Pane & Right Split Column with Focus / Split / Dual Modes */
.ax-orca-pane-main {
  flex: 1 1 0; min-width: 0; overflow: hidden; display: flex; flex-direction: column; min-height: 0;
  border-right: 1px solid rgba(255, 255, 255, 0.07);
  background: #0b0b0d;
}
.ax-orca-body[data-layout-mode="focus"] .ax-orca-pane-main {
  border-right: none;
}
.ax-orca-body[data-layout-mode="focus"] .ax-orca-pane-right {
  display: none;
}
.ax-orca-center-inner {
  display: flex; flex-direction: column; flex: 1 1 auto; min-height: 0; min-width: 0; width: 100%;
}
.ax-orca-body[data-layout-mode="focus"] .ax-orca-thread-inner,
.ax-orca-body[data-layout-mode="focus"] .ax-orca-composer-inner {
  max-width: 820px; width: 100%; margin: 0 auto;
}
.ax-orca-pane-right {
  flex: 0 0 44%; min-width: 340px; max-width: 640px; overflow: hidden; display: flex; flex-direction: column; min-height: 0;
  background: #0b0b0d;
}
.ax-orca-tabstrip {
  height: 36px; padding: 0 10px; flex: 0 0 auto;
  display: flex; align-items: center; justify-content: space-between; gap: 6px;
  background: rgba(18, 18, 21, 0.72);
  border-bottom: 1px solid rgba(255, 255, 255, 0.07);
}
.ax-orca-tabs { display: inline-flex; align-items: center; gap: 3px; min-width: 0; overflow-x: auto; }
.ax-orca-tab {
  display: inline-flex; align-items: center; gap: 6px; height: 25px; padding: 0 9px; border-radius: 6px;
  border: 1px solid transparent; background: transparent;
  color: var(--dsw-alias-label-secondary, #a1a1aa); font-size: 12px; font-weight: 500; cursor: pointer; white-space: nowrap;
  transition: background 140ms ease, color 140ms ease;
}
.ax-orca-tab:hover { color: #f0f0f3; background: rgba(255, 255, 255, 0.05); }
.ax-orca-tab[data-active="true"] {
  background: rgba(255, 255, 255, 0.09);
  border-color: rgba(255, 255, 255, 0.12);
  color: #ffffff;
}
.ax-orca-thread {
  flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 14px 18px;
  display: flex; flex-direction: column; gap: 10px;
  content-visibility: auto; contain: layout style;
}
.ax-orca-thread-inner {
  display: flex; flex-direction: column; gap: 10px; min-width: 0;
}
.ax-orca-worked-row {
  display: inline-flex; align-items: center; gap: 6px; background: transparent; border: none; padding: 0;
  color: var(--dsw-alias-label-tertiary, #71717a); font-size: 12px; cursor: pointer; align-self: flex-start;
  font-variant-numeric: tabular-nums;
}
.ax-orca-worked-row:hover { color: var(--dsw-alias-label-secondary, #a1a1aa); }
.ax-orca-spawn-row {
  display: flex; align-items: center; justify-content: space-between; gap: 8px; min-width: 0; overflow: hidden;
  padding: 7px 11px; border-radius: 8px; cursor: pointer;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.025); font-size: 12.5px;
  transition: border-color 140ms ease, background 140ms ease;
}
.ax-orca-spawn-row > span:first-child { flex: 1 1 55%; min-width: 0; }
.ax-orca-spawn-row > span:last-child {
  flex: 0 1 auto; max-width: 130px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.ax-orca-spawn-row:hover { border-color: rgba(255, 255, 255, 0.16); background: rgba(255, 255, 255, 0.045); }
.ax-orca-update-card {
  border-radius: 9px; overflow: hidden;
  border: 1px solid rgba(255, 255, 255, 0.09);
  background: #141416;
}
.ax-orca-update-head {
  padding: 7px 11px; display: flex; align-items: center; justify-content: space-between; gap: 8px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  font-size: 12.5px; cursor: pointer;
}
.ax-orca-update-head:hover { background: rgba(255, 255, 255, 0.03); }
.ax-orca-update-body {
  padding: 9px 11px; font-size: 12.5px; line-height: 1.5; color: var(--dsw-alias-label-primary-dimmed, #d4d4d8);
  display: flex; flex-direction: column; gap: 6px;
}
.ax-orca-file-line {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  font-size: 12px; color: var(--dsw-alias-label-secondary, #a1a1aa);
}
.ax-orca-split-half {
  flex: 1 1 0; min-height: 0; min-width: 0; overflow: hidden; display: flex; flex-direction: column;
}
.ax-orca-split-half + .ax-orca-split-half {
  border-top: 1px solid rgba(255, 255, 255, 0.08);
}

/* macOS Docked Composer */
.ax-orca-composer-wrap { padding: 10px 16px 14px; flex: 0 0 auto; }
.ax-orca-composer {
  border-radius: 11px; padding: 10px 12px;
  border: 1px solid rgba(255, 255, 255, 0.11);
  background: rgba(24, 24, 28, 0.85);
  box-shadow: 0 6px 24px rgba(0, 0, 0, 0.35);
  display: flex; flex-direction: column; gap: 8px;
  transition: border-color 150ms ease;
}
.ax-orca-composer:focus-within { border-color: rgba(255, 255, 255, 0.28); }
.ax-orca-composer textarea {
  width: 100%; min-height: 44px; max-height: 140px; resize: none;
  border: none; outline: none; background: transparent;
  color: var(--dsw-alias-label-primary, #f0f0f0);
  font-size: 13px; line-height: 1.45; font-family: inherit;
}
.ax-orca-composer-bar {
  display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-wrap: wrap; min-width: 0;
}
.ax-orca-composer-right {
  display: inline-flex; align-items: center; justify-content: flex-end; gap: 5px;
  flex: 1 0 auto; min-width: 0; margin-left: auto;
}
.ax-target-select {
  height: 24px; padding: 0 8px; border-radius: 999px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(127, 127, 127, 0.28));
  background: var(--dsw-alias-bg-layer-2, rgba(127, 127, 127, 0.10));
  color: var(--dsw-alias-label-primary, #ececef); font-size: 11.5px; font-family: inherit; cursor: pointer; outline: none;
}
.ax-target-select:hover { border-color: var(--dsw-alias-border-l3, rgba(127, 127, 127, 0.42)); background: var(--dsw-alias-interactive-bg-hover, rgba(127, 127, 127, 0.16)); }
.ax-target-select option { background: var(--dsw-alias-bg-layer-1, #161618); color: var(--dsw-alias-label-primary, #ececef); }
.ax-part-assign { display: inline-flex; align-items: center; gap: 5px; flex: 0 1 auto; min-width: 0; flex-wrap: wrap; justify-content: flex-end; }
.ax-part-model { width: 180px; min-width: 0; cursor: text; }
.ax-part-model:focus-visible, .ax-part-assign select:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary, #6ea8fe); outline-offset: 1px; }
.ax-part-model[aria-invalid="true"] { border-color: var(--dsw-alias-state-error-primary, #f87171); }
.ax-part-model:disabled { opacity: 0.5; cursor: not-allowed; }
.ax-orca-send-btn {
  width: 28px; height: 28px; border-radius: 999px; border: none; flex: 0 0 auto;
  display: inline-flex; align-items: center; justify-content: center;
  background: var(--dsw-alias-button-primary-fill, #e5e5e5);
  color: var(--dsw-alias-brand-primary-invert, #0a0a0a);
  cursor: pointer; font-size: 14px; font-weight: 700; transition: background 120ms ease, opacity 120ms ease;
}
.ax-orca-send-btn:hover:not(:disabled) { background: #ffffff; }
.ax-orca-send-btn:disabled { opacity: 0.35; cursor: not-allowed; }

/* Orca Bottom Telemetry Footer */
.ax-orca-footer {
  height: 28px; padding: 0 12px; flex: 0 0 auto; min-width: 0; overflow: hidden; white-space: nowrap;
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  background: rgba(18, 18, 21, 0.92);
  border-top: 1px solid rgba(255, 255, 255, 0.07);
  font-size: 11px; color: var(--dsw-alias-label-secondary, #a1a1aa);
}
.ax-orca-meters { display: inline-flex; align-items: center; gap: 14px; overflow: hidden; min-width: 0; flex: 1 1 auto; }
.ax-orca-meter { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; font-variant-numeric: tabular-nums; }
.ax-orca-meter-track {
  width: 38px; height: 3px; border-radius: 999px; overflow: hidden;
  background: rgba(255, 255, 255, 0.10);
}
.ax-orca-meter-fill { height: 100%; border-radius: 999px; background: var(--dsw-alias-label-secondary, #a1a1aa); }
.ax-orca-meter-fill[data-warn="true"] { background: #eab308; }

/* Pane Error Boundary Recoverable Card */
.ax-pane-error-card {
  margin: 14px; padding: 14px; border-radius: 10px;
  border: 1px solid rgba(239, 68, 68, 0.35);
  background: rgba(239, 68, 68, 0.07);
  display: flex; flex-direction: column; gap: 8px;
}
.ax-pane-error-title { font-size: 13px; font-weight: 600; color: #fca5a5; }
.ax-pane-error-msg { font-size: 12px; color: #d4d4d8; word-break: break-word; }
.ax-pane-error-retry {
  align-self: flex-start; height: 26px; padding: 0 12px; border-radius: 6px;
  border: 1px solid rgba(255, 255, 255, 0.16); background: rgba(255, 255, 255, 0.08);
  color: #ffffff; font-size: 12px; font-weight: 500; cursor: pointer;
}
.ax-pane-error-retry:hover { background: rgba(255, 255, 255, 0.15); }

@media (max-width: 1280px) {
  .ax-orca-sidebar { width: 236px; }
  .ax-orca-pane-right { flex: 0 0 42%; min-width: 320px; }
  .ax-mac-breadcrumb { max-width: 160px; }
}
@media (max-width: 1180px) {
  .ax-mac-topbar { gap: 6px; padding: 0 8px; }
  .ax-mac-topbar-left, .ax-mac-topbar-right { gap: 4px; }
  .ax-mac-breadcrumb { display: none; }
  .ax-mac-topbar .ax-orca-tab,
  .ax-mac-topbar .ax-btn { padding: 0 6px; font-size: 11px; height: 24px; }
}
@media (max-width: 1040px) {
  .ax-orca-sidebar { width: 212px; }
  .ax-orca-pane-right { flex: 0 0 40%; min-width: 260px; }
  .ax-orca-composer-wrap { padding: 8px 10px 10px; }
  .ax-orca-thread { padding: 10px 12px; }
}
`

export function ensureAxioStyles(): void {
  if (typeof document === 'undefined') return
  if (!document.getElementById('axio-elemental-fonts') && document.head) {
    const fontLink = document.createElement('link')
    fontLink.id = 'axio-elemental-fonts'
    fontLink.rel = 'stylesheet'
    fontLink.href = 'https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600&family=JetBrains+Mono:wght@400;500;600&family=Space+Grotesk:wght@500;600&display=swap'
    document.head.appendChild(fontLink)
  }
  const xyCss = typeof __XYFLOW_CSS__ === 'string' ? __XYFLOW_CSS__ : ''
  const combined = `${xyCss}\n${AXIO_APP_CSS}`
  const existing = document.getElementById('axio-studio-styles')
  if (existing) {
    if (existing.textContent !== combined) existing.textContent = combined
    return
  }
  const style = document.createElement('style')
  style.id = 'axio-studio-styles'
  style.textContent = combined
  document.head.appendChild(style)
}
