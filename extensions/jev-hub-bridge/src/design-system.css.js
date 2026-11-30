/**
 * Generate the stylesheet consumed by the framework-agnostic component library.
 * The host theme supplies color tokens; this module owns component geometry,
 * state tones, and focus behavior. No runtime DOM access is required.
 * @returns {string} Complete design-system stylesheet.
 */
export function generateAllCSS() {
  return `
:root {
  --ds-space-1: 4px;
  --ds-space-2: 8px;
  --ds-space-3: 12px;
  --ds-space-4: 16px;
  --ds-radius-control: 6px;
  --ds-color-ok: #1a7f37;
  --ds-color-warn: #9a6700;
  --ds-color-bad: #cf222e;
  --ds-color-accent: #0969da;
  --ds-color-muted: #57606a;
}
.ds-btn, .ds-input, .ds-textarea, .ds-select {
  box-sizing: border-box;
  min-height: 32px;
  border: 1px solid currentColor;
  border-radius: var(--ds-radius-control);
  font: inherit;
}
.ds-btn { display: inline-flex; align-items: center; justify-content: center; gap: var(--ds-space-2); cursor: pointer; }
.ds-btn-primary { color: var(--ds-color-accent); }
.ds-btn-outline { background: transparent; }
.ds-btn-ghost { border-color: transparent; background: transparent; }
.ds-btn-danger { color: var(--ds-color-bad); }
.ds-btn-sm { min-height: 28px; padding: 0 var(--ds-space-2); }
.ds-btn-md { min-height: 32px; padding: 0 var(--ds-space-3); }
.ds-btn-lg { min-height: 40px; padding: 0 var(--ds-space-4); }
.ds-btn:disabled { cursor: default; opacity: 0.5; }
.ds-input, .ds-textarea, .ds-select { padding: var(--ds-space-2); }
.ds-input-sm { min-height: 28px; }
.ds-input-lg { min-height: 40px; }
.ds-textarea { min-height: 96px; resize: vertical; }
.ds-card { padding: var(--ds-space-4); border: 1px solid currentColor; border-radius: var(--ds-radius-control); }
.ds-badge, .ds-status-chip { display: inline-flex; align-items: center; border-radius: 999px; white-space: nowrap; }
.ds-badge-sm { padding: 0 var(--ds-space-1); }
.ds-badge-lg { padding: var(--ds-space-1) var(--ds-space-2); }
.ds-status-chip[data-tone="ok"] { color: var(--ds-color-ok); }
.ds-status-chip[data-tone="warn"] { color: var(--ds-color-warn); }
.ds-status-chip[data-tone="bad"] { color: var(--ds-color-bad); }
.ds-status-chip[data-tone="accent"] { color: var(--ds-color-accent); }
.ds-status-chip[data-tone="muted"] { color: var(--ds-color-muted); }
.ds-avatar { display: inline-flex; align-items: center; justify-content: center; border-radius: 50%; overflow: hidden; }
.ds-avatar-xs { width: 16px; height: 16px; }
.ds-avatar-sm { width: 24px; height: 24px; }
.ds-avatar-md { width: 32px; height: 32px; }
.ds-avatar-lg { width: 40px; height: 40px; }
.ds-avatar-xl { width: 48px; height: 48px; }
.ds-skeleton { display: block; background: currentColor; opacity: 0.12; }
.ds-skeleton-text { height: 1em; }
.ds-skeleton-rect { min-height: 32px; }
.ds-skeleton-circle { border-radius: 50%; aspect-ratio: 1; }
.ds-divider { border: 0; border-top: 1px solid currentColor; }
.ds-divider-soft { opacity: 0.4; }
.ds-divider-strong { border-top-width: 2px; }
.ds-divider-dashed { border-top-style: dashed; }
.ds-empty-state { display: grid; justify-items: center; gap: var(--ds-space-3); padding: var(--ds-space-4); text-align: center; }
.ds-empty-state-title { font-weight: 600; }
.ds-empty-state-hint { color: var(--ds-color-muted); }
.ds-empty-state-action { margin-top: var(--ds-space-2); }
.ds-tabs { display: flex; gap: var(--ds-space-2); }
.ds-tab { cursor: pointer; }
.ds-list { display: grid; gap: var(--ds-space-1); }
.ds-list-item { min-width: 0; }
.ds-tooltip { position: absolute; pointer-events: none; }
.ds-toast { display: flex; align-items: center; gap: var(--ds-space-2); }
.ds-toast[data-tone="ok"] { color: var(--ds-color-ok); }
.ds-toast[data-tone="warn"] { color: var(--ds-color-warn); }
.ds-toast[data-tone="bad"] { color: var(--ds-color-bad); }
.ds-toast[data-tone="accent"] { color: var(--ds-color-accent); }
.ds-toast[data-tone="muted"] { color: var(--ds-color-muted); }
.ds-focus-visible:focus-visible { outline: 2px solid var(--ds-color-accent); outline-offset: 2px; }
`
}
