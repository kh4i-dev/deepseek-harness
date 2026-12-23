/**
 * axioren-orchestrator client bundle — AXIOREN UI v4 (DSH Web).
 * Built deterministically from extensions/axioren-orchestrator/src/client/index.ts via
 * `node scripts/build-client.mjs`. Do not edit this bundle by hand.
 */
;(function (global) {
  'use strict'
  var target = global.__ModuleLoader__
  if (!target || typeof target.load !== 'function') {
    throw new Error('axioren-orchestrator client: window.__ModuleLoader__.load unavailable')
  }
  target.load({
    id: 'axioren-orchestrator',
    factory: function (require) {
      var module = { exports: {} }
      var exports = module.exports
Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
//#region \0rolldown/runtime.js
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __commonJSMin = (cb, mod) => () => (mod || (cb((mod = { exports: {} }).exports, mod), cb = null), mod.exports);
var __copyProps = (to, from, except, desc) => {
	if (from && typeof from === "object" || typeof from === "function") for (var keys = __getOwnPropNames(from), i = 0, n = keys.length, key; i < n; i++) {
		key = keys[i];
		if (!__hasOwnProp.call(to, key) && key !== except) __defProp(to, key, {
			get: ((k) => from[k]).bind(null, key),
			enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable
		});
	}
	return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", {
	value: mod,
	enumerable: true
}) : target, mod));
//#endregion
let react = require("react");
react = __toESM(react, 1);
let _deepseek_ai_dsh_client_store = require("@deepseek-ai/dsh-client-store");
let react_dom = require("react-dom");
react_dom = __toESM(react_dom, 1);
//#region extensions/axioren-orchestrator/src/client/styles.ts
const AXIO_CONSTANTS = {
	UNKNOWN: "UNKNOWN",
	BORDER: "var(--dsw-alias-border-l2, rgba(255,255,255,0.12))",
	ACCENT: "var(--dsw-alias-label-primary, #e5e5e5)",
	OK: "#22c55e",
	BAD: "#ef4444",
	WARN: "#eab308",
	MUTED: "var(--dsw-alias-label-secondary, #a1a1aa)"
};
/** An operator stop leaves the task `blocked`, which keeps its worktree; on screen it is not an error. */
function displayStatus(task) {
	return task.status === "blocked" && /^(cancelled by operator|stopped by supervisor)/.test(task.statusReason ?? "") ? "stopped" : task.status;
}
const STATUS_LABEL = {
	accepted: "Queued",
	running: "Running",
	interrupted: "Interrupted",
	recovering: "Recovering",
	verifying: "Verifying",
	done: "Done",
	merge_conflict: "Merge conflict",
	blocked: "Blocked",
	stopped: "Stopped",
	failed: "Rejected",
	cancelled: "Cancelled",
	ready: "Ready"
};
const DOT_KIND = {
	accepted: "idle",
	running: "ongoing",
	interrupted: "error",
	recovering: "warning",
	verifying: "ongoing",
	done: "done",
	merge_conflict: "error",
	blocked: "error",
	stopped: "idle",
	failed: "error",
	cancelled: "idle",
	ready: "done"
};
const STATUS_TONE = {
	done: "ok",
	ready: "ok",
	running: "accent",
	verifying: "accent",
	interrupted: "warn",
	recovering: "warn",
	merge_conflict: "bad",
	blocked: "bad",
	stopped: "muted",
	failed: "bad",
	accepted: "muted",
	cancelled: "muted"
};
const VERDICT_LABEL = {
	verified: "VERIFIED",
	rejected: "REJECTED",
	blocked: "BLOCKED"
};
const VERDICT_TONE = {
	verified: "ok",
	rejected: "bad",
	blocked: "warn"
};
const EX_SHORT_NAME = {
	"dsh-agent-loop": "DSH loop",
	"axio-dispatcher": "Dispatcher",
	"claude-code": "Claude Code",
	codex: "Codex",
	opencode: "OpenCode",
	"gemini-cli": "Gemini CLI",
	antigravity: "Antigravity",
	dispatcher: "Dispatcher"
};
const AVAILABILITY_TONE = {
	UNSUPPORTED: "bad",
	UNKNOWN: "warn",
	OFFLINE: "bad",
	HEALTHY: "ok"
};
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
`;
function ensureAxioStyles() {
	if (typeof document === "undefined") return;
	if (!document.getElementById("axio-elemental-fonts") && document.head) {
		const fontLink = document.createElement("link");
		fontLink.id = "axio-elemental-fonts";
		fontLink.rel = "stylesheet";
		fontLink.href = "https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600&family=JetBrains+Mono:wght@400;500;600&family=Space+Grotesk:wght@500;600&display=swap";
		document.head.appendChild(fontLink);
	}
	const combined = `@layer xyflow {

/* these are the necessary styles for React/Svelte Flow, they get used by base.css and style.css */

.react-flow {
  direction: ltr;
  color-scheme: light dark;

  --xy-edge-stroke-default: light-dark(#b1b1b7, #3e3e3e);
  --xy-edge-stroke-width-default: 1;
  --xy-edge-stroke-selected-default: light-dark(#555, #727272);

  --xy-connectionline-stroke-default: #b1b1b7;
  --xy-connectionline-stroke-width-default: 1;

  --xy-attribution-background-color-default: light-dark(rgba(255, 255, 255, 0.5), rgba(150, 150, 150, 0.25));

  --xy-minimap-background-color-default: light-dark(#fff, #141414);
  --xy-minimap-mask-background-color-default: light-dark(rgba(240, 240, 240, 0.6), rgba(60, 60, 60, 0.6));
  --xy-minimap-mask-stroke-color-default: transparent;
  --xy-minimap-mask-stroke-width-default: 1;
  --xy-minimap-node-background-color-default: light-dark(#e2e2e2, #2b2b2b);
  --xy-minimap-node-stroke-color-default: transparent;
  --xy-minimap-node-stroke-width-default: 2;

  --xy-background-color-default: light-dark(transparent, #141414);
  --xy-background-pattern-dots-color-default: light-dark(#91919a, #555);
  --xy-background-pattern-lines-color-default: light-dark(#eee, #333);
  --xy-background-pattern-cross-color-default: light-dark(#e2e2e2, #333);
  background-color: var(--xy-background-color, var(--xy-background-color-default));
  --xy-node-color-default: light-dark(CanvasText, #f8f8f8);
  --xy-node-border-default: 1px solid light-dark(#1a192b, #3c3c3c);
  --xy-node-background-color-default: light-dark(#fff, #1e1e1e);
  --xy-node-group-background-color-default: rgba(240, 240, 240, 0.25);
  --xy-node-boxshadow-hover-default: 0 1px 4px 1px light-dark(rgba(0, 0, 0, 0.08), rgba(255, 255, 255, 0.08));
  --xy-node-boxshadow-selected-default: 0 0 0 0.5px light-dark(#1a192b, #999);
  --xy-node-border-radius-default: 3px;

  --xy-handle-background-color-default: light-dark(#1a192b, #bebebe);
  --xy-handle-border-color-default: light-dark(#fff, #1e1e1e);

  --xy-selection-background-color-default: light-dark(rgba(0, 89, 220, 0.08), rgba(200, 200, 220, 0.08));
  --xy-selection-border-default: 1px dotted light-dark(rgba(0, 89, 220, 0.8), rgba(200, 200, 220, 0.8));

  --xy-controls-button-background-color-default: light-dark(#fefefe, #2b2b2b);
  --xy-controls-button-background-color-hover-default: light-dark(#f4f4f4, #3e3e3e);
  --xy-controls-button-color-default: light-dark(CanvasText, #f8f8f8);
  --xy-controls-button-color-hover-default: light-dark(CanvasText, #fff);
  --xy-controls-button-border-color-default: light-dark(#eee, #5b5b5b);
  --xy-controls-box-shadow-default: 0 0 2px 1px rgba(0, 0, 0, 0.08);

  --xy-edge-label-background-color-default: light-dark(#ffffff, #141414);
  --xy-edge-label-color-default: light-dark(CanvasText, #f8f8f8);
  --xy-resize-background-color-default: #3367d9;
}

[data-theme='dark'] .react-flow,
.dark .react-flow {
  color-scheme: dark;
}

[data-theme='light'] .react-flow,
.light .react-flow {
  color-scheme: light;
}

/* forceColorMode: these must come last to override the theme */
.react-flow.dark {
  color-scheme: dark;
}

.react-flow.light {
  color-scheme: light;
}

.react-flow__background {
  background-color: var(--xy-background-color-props, var(--xy-background-color, var(--xy-background-color-default)));
  pointer-events: none;
  z-index: -1;
}

.react-flow__container {
  position: absolute;
  width: 100%;
  height: 100%;
  top: 0;
  left: 0;
}

.react-flow__pane {
  z-index: 1;
  touch-action: none;
}

  /* Keep cursor changes off the pane so they aren't inherited by the entire flow.
   * A pseudo-element still targets the pane for pointer and mouse events. */
  .react-flow__pane::before {
    content: '';
    position: absolute;
    inset: 0;
  }

  .react-flow__pane.draggable::before {
    cursor: grab;
  }

  .react-flow__pane.dragging::before {
    cursor: grabbing;
  }

  /* selection uses pointer capture on the pane, so the cursor has to be on the pane itself */
  .react-flow__pane.selection,
  .react-flow__pane.selection::before {
    cursor: pointer;
  }

.react-flow__viewport {
  transform-origin: 0 0;
  z-index: 2;
  pointer-events: none;
}

.react-flow__renderer {
  z-index: 4;
}

.react-flow__selection {
  z-index: 6;
}

.react-flow__nodesselection-rect:focus,
.react-flow__nodesselection-rect:focus-visible {
  outline: none;
}

.react-flow__edge-path {
  stroke: var(--xy-edge-stroke, var(--xy-edge-stroke-default));
  stroke-width: var(--xy-edge-stroke-width, var(--xy-edge-stroke-width-default));
  fill: none;
}

.react-flow__connection-path {
  stroke: var(--xy-connectionline-stroke, var(--xy-connectionline-stroke-default));
  stroke-width: var(--xy-connectionline-stroke-width, var(--xy-connectionline-stroke-width-default));
  fill: none;
}

.react-flow .react-flow__edges {
  position: absolute;
}

  .react-flow .react-flow__edges svg {
    overflow: visible;
    position: absolute;
    pointer-events: none;
  }

.react-flow__edge {
  pointer-events: visibleStroke;
}

  .react-flow__edge.selectable {
    cursor: pointer;
  }

  .react-flow__edge.animated path {
    stroke-dasharray: 5;
    animation: dashdraw 0.5s linear infinite;
  }

  .react-flow__edge.animated path.react-flow__edge-interaction {
    stroke-dasharray: none;
    animation: none;
  }

  .react-flow__edge.inactive {
    pointer-events: none;
  }

  .react-flow__edge.selected,
  .react-flow__edge:focus,
  .react-flow__edge:focus-visible {
    outline: none;
  }

  .react-flow__edge.selected .react-flow__edge-path,
  .react-flow__edge.selectable:focus .react-flow__edge-path,
  .react-flow__edge.selectable:focus-visible .react-flow__edge-path {
    stroke: var(--xy-edge-stroke-selected, var(--xy-edge-stroke-selected-default));
  }

  .react-flow__edge-textwrapper {
    pointer-events: all;
  }

  .react-flow__edge .react-flow__edge-text {
    pointer-events: none;
    -webkit-user-select: none;
       -moz-user-select: none;
            user-select: none;
  }

/* Arrowhead marker styles - use CSS custom properties as default */
.react-flow__arrowhead polyline {
  stroke: var(--xy-edge-stroke, var(--xy-edge-stroke-default));
}

.react-flow__arrowhead polyline.arrowclosed {
  fill: var(--xy-edge-stroke, var(--xy-edge-stroke-default));
}

.react-flow__connection {
  pointer-events: none;
}

  .react-flow__connection .animated {
    stroke-dasharray: 5;
    animation: dashdraw 0.5s linear infinite;
  }

svg.react-flow__connectionline {
  z-index: 1001;
  overflow: visible;
  position: absolute;
}

.react-flow__nodes {
  pointer-events: none;
  transform-origin: 0 0;
}

.react-flow__node {
  position: absolute;
  -webkit-user-select: none;
     -moz-user-select: none;
          user-select: none;
  pointer-events: all;
  transform-origin: 0 0;
  box-sizing: border-box;
  cursor: default;
}

  .react-flow__node.selectable {
    cursor: pointer;
  }

  .react-flow__node.draggable {
    cursor: grab;
    pointer-events: all;
  }

    .react-flow__node.draggable.dragging {
      cursor: grabbing;
    }

.react-flow__nodesselection {
  z-index: 3;
  transform-origin: left top;
  pointer-events: none;
}

  .react-flow__nodesselection-rect {
    position: absolute;
    pointer-events: all;
    cursor: grab;
  }

.react-flow__handle {
  position: absolute;
  pointer-events: none;
  min-width: 5px;
  min-height: 5px;
  width: 6px;
  height: 6px;
  background-color: var(--xy-handle-background-color, var(--xy-handle-background-color-default));
  border: 1px solid var(--xy-handle-border-color, var(--xy-handle-border-color-default));
  border-radius: 100%;
}

  .react-flow__handle.connectingfrom {
    pointer-events: all;
  }

  .react-flow__handle.connectionindicator {
    pointer-events: all;
    cursor: crosshair;
  }

  .react-flow__handle-bottom {
    top: auto;
    left: 50%;
    bottom: 0;
    transform: translate(-50%, 50%);
  }

  .react-flow__handle-top {
    top: 0;
    left: 50%;
    transform: translate(-50%, -50%);
  }

  .react-flow__handle-left {
    top: 50%;
    left: 0;
    transform: translate(-50%, -50%);
  }

  .react-flow__handle-right {
    top: 50%;
    right: 0;
    transform: translate(50%, -50%);
  }

.react-flow__edgeupdater {
  cursor: move;
  pointer-events: all;
}

.react-flow__pane.selection .react-flow__panel {
  pointer-events: none;
}

.react-flow__panel {
  position: absolute;
  z-index: 5;
  margin: 15px;
}

  .react-flow__panel.top {
    top: 0;
  }

  .react-flow__panel.bottom {
    bottom: 0;
  }
    .react-flow__panel.top.center, .react-flow__panel.bottom.center {
      left: 50%;
      transform: translateX(-15px) translateX(-50%);
    }

  .react-flow__panel.left {
    left: 0;
  }

  .react-flow__panel.right {
    right: 0;
  }
    .react-flow__panel.left.center, .react-flow__panel.right.center {
      top: 50%;
      transform: translateY(-15px) translateY(-50%);
    }

.react-flow__attribution {
  font-size: 10px;
  background: var(--xy-attribution-background-color, var(--xy-attribution-background-color-default));
  padding: 2px 3px;
  margin: 0;
}

  .react-flow__attribution a {
    text-decoration: none;
    color: #999;
  }

@keyframes dashdraw {
  from {
    stroke-dashoffset: 10;
  }
}

.react-flow__edgelabel-renderer {
  position: absolute;
  width: 100%;
  height: 100%;
  pointer-events: none;
  -webkit-user-select: none;
     -moz-user-select: none;
          user-select: none;
  left: 0;
  top: 0;
}

.react-flow__viewport-portal {
  position: absolute;
  width: 100%;
  height: 100%;
  left: 0;
  top: 0;
  -webkit-user-select: none;
     -moz-user-select: none;
          user-select: none;
}

.react-flow__minimap {
  background: var(
    --xy-minimap-background-color-props,
    var(--xy-minimap-background-color, var(--xy-minimap-background-color-default))
  );
}

  .react-flow__minimap-svg {
    display: block;
  }

  .react-flow__minimap-mask {
    fill: var(
      --xy-minimap-mask-background-color-props,
      var(--xy-minimap-mask-background-color, var(--xy-minimap-mask-background-color-default))
    );
    stroke: var(
      --xy-minimap-mask-stroke-color-props,
      var(--xy-minimap-mask-stroke-color, var(--xy-minimap-mask-stroke-color-default))
    );
    stroke-width: var(
      --xy-minimap-mask-stroke-width-props,
      var(--xy-minimap-mask-stroke-width, var(--xy-minimap-mask-stroke-width-default))
    );
  }

  .react-flow__minimap-node {
    fill: var(
      --xy-minimap-node-background-color-props,
      var(--xy-minimap-node-background-color, var(--xy-minimap-node-background-color-default))
    );
    stroke: var(
      --xy-minimap-node-stroke-color-props,
      var(--xy-minimap-node-stroke-color, var(--xy-minimap-node-stroke-color-default))
    );
    stroke-width: var(
      --xy-minimap-node-stroke-width-props,
      var(--xy-minimap-node-stroke-width, var(--xy-minimap-node-stroke-width-default))
    );
  }
  .react-flow__background-pattern.dots {
    fill: var(
      --xy-background-pattern-color-props,
      var(--xy-background-pattern-color, var(--xy-background-pattern-dots-color-default))
    );
  }

  .react-flow__background-pattern.lines {
    stroke: var(
      --xy-background-pattern-color-props,
      var(--xy-background-pattern-color, var(--xy-background-pattern-lines-color-default))
    );
  }

  .react-flow__background-pattern.cross {
    stroke: var(
      --xy-background-pattern-color-props,
      var(--xy-background-pattern-color, var(--xy-background-pattern-cross-color-default))
    );
  }

.react-flow__controls {
  display: flex;
  flex-direction: column;
  box-shadow: var(--xy-controls-box-shadow, var(--xy-controls-box-shadow-default));
}

  .react-flow__controls.horizontal {
    flex-direction: row;
  }

  .react-flow__controls-button {
    display: flex;
    justify-content: center;
    align-items: center;
    height: 26px;
    width: 26px;
    padding: 4px;
    border: none;
    background: var(--xy-controls-button-background-color, var(--xy-controls-button-background-color-default));
    border-bottom: 1px solid
      var(
        --xy-controls-button-border-color-props,
        var(--xy-controls-button-border-color, var(--xy-controls-button-border-color-default))
      );
    color: var(
      --xy-controls-button-color-props,
      var(--xy-controls-button-color, var(--xy-controls-button-color-default))
    );
    cursor: pointer;
    -webkit-user-select: none;
       -moz-user-select: none;
            user-select: none;
  }

    .react-flow__controls-button svg {
      width: 100%;
      max-width: 12px;
      max-height: 12px;
      fill: currentColor;
    }
}

@layer xyflow {
    .react-flow__edge.updating .react-flow__edge-path {
      stroke: #777;
    }

  .react-flow__edge-text {
    font-size: 10px;
  }
  .react-flow__node.selectable:focus,
  .react-flow__node.selectable:focus-visible {
    outline: none;
  }

.react-flow__node-input,
.react-flow__node-default,
.react-flow__node-output,
.react-flow__node-group {
  padding: 10px;
  border-radius: var(--xy-node-border-radius, var(--xy-node-border-radius-default));
  width: 150px;
  font-size: 12px;
  color: var(--xy-node-color, var(--xy-node-color-default));
  text-align: center;
  border: var(--xy-node-border, var(--xy-node-border-default));
  background-color: var(--xy-node-background-color, var(--xy-node-background-color-default));
}
    .react-flow__node-input.selectable:hover, .react-flow__node-default.selectable:hover, .react-flow__node-output.selectable:hover, .react-flow__node-group.selectable:hover {
      box-shadow: var(--xy-node-boxshadow-hover, var(--xy-node-boxshadow-hover-default));
    }

    .react-flow__node-input.selectable.selected,
    .react-flow__node-input.selectable:focus,
    .react-flow__node-input.selectable:focus-visible,
    .react-flow__node-default.selectable.selected,
    .react-flow__node-default.selectable:focus,
    .react-flow__node-default.selectable:focus-visible,
    .react-flow__node-output.selectable.selected,
    .react-flow__node-output.selectable:focus,
    .react-flow__node-output.selectable:focus-visible,
    .react-flow__node-group.selectable.selected,
    .react-flow__node-group.selectable:focus,
    .react-flow__node-group.selectable:focus-visible {
      box-shadow: var(--xy-node-boxshadow-selected, var(--xy-node-boxshadow-selected-default));
    }

.react-flow__node-group {
  background-color: var(--xy-node-group-background-color, var(--xy-node-group-background-color-default));
}

.react-flow__nodesselection-rect,
.react-flow__selection {
  background: var(--xy-selection-background-color, var(--xy-selection-background-color-default));
  border: var(--xy-selection-border, var(--xy-selection-border-default));
}

  .react-flow__nodesselection-rect:focus,
  .react-flow__nodesselection-rect:focus-visible,
  .react-flow__selection:focus,
  .react-flow__selection:focus-visible {
    outline: none;
  }

    .react-flow__controls-button:hover {
      background: var(
        --xy-controls-button-background-color-hover-props,
        var(--xy-controls-button-background-color-hover, var(--xy-controls-button-background-color-hover-default))
      );
      color: var(
        --xy-controls-button-color-hover-props,
        var(--xy-controls-button-color-hover, var(--xy-controls-button-color-hover-default))
      );
    }

    .react-flow__controls-button:disabled {
      pointer-events: none;
    }

      .react-flow__controls-button:disabled svg {
        fill-opacity: 0.4;
      }

  .react-flow__controls-button:last-child {
    border-bottom: none;
  }

  .react-flow__controls.horizontal .react-flow__controls-button {
    border-bottom: none;
    border-right: 1px solid
      var(
        --xy-controls-button-border-color-props,
        var(--xy-controls-button-border-color, var(--xy-controls-button-border-color-default))
      );
  }

  .react-flow__controls.horizontal .react-flow__controls-button:last-child {
    border-right: none;
  }
}

@layer xyflow {

.react-flow__resize-control {
  position: absolute;
}

.react-flow__resize-control.left,
.react-flow__resize-control.right {
  cursor: ew-resize;
}

.react-flow__resize-control.top,
.react-flow__resize-control.bottom {
  cursor: ns-resize;
}

.react-flow__resize-control.top.left,
.react-flow__resize-control.bottom.right {
  cursor: nwse-resize;
}

.react-flow__resize-control.bottom.left,
.react-flow__resize-control.top.right {
  cursor: nesw-resize;
}

/* handle styles */
.react-flow__resize-control.handle {
  width: 5px;
  height: 5px;
  border: 1px solid #fff;
  border-radius: 1px;
  background-color: var(--xy-resize-background-color, var(--xy-resize-background-color-default));
  translate: -50% -50%;
}

.react-flow__resize-control.handle.left {
  left: 0;
  top: 50%;
}
.react-flow__resize-control.handle.right {
  left: 100%;
  top: 50%;
}
.react-flow__resize-control.handle.top {
  left: 50%;
  top: 0;
}
.react-flow__resize-control.handle.bottom {
  left: 50%;
  top: 100%;
}
.react-flow__resize-control.handle.top.left {
  left: 0;
}
.react-flow__resize-control.handle.bottom.left {
  left: 0;
}
.react-flow__resize-control.handle.top.right {
  left: 100%;
}
.react-flow__resize-control.handle.bottom.right {
  left: 100%;
}

/* line styles */
.react-flow__resize-control.line {
  border-color: var(--xy-resize-background-color, var(--xy-resize-background-color-default));
  border-width: 0;
  border-style: solid;
}

.react-flow__resize-control.line.left,
.react-flow__resize-control.line.right {
  width: 1px;
  transform: translate(-50%, 0);
  top: 0;
  height: 100%;
}

.react-flow__resize-control.line.left {
  left: 0;
  border-left-width: 1px;
}

.react-flow__resize-control.line.right {
  left: 100%;
  border-right-width: 1px;
}

.react-flow__resize-control.line.top,
.react-flow__resize-control.line.bottom {
  height: 1px;
  transform: translate(0, -50%);
  left: 0;
  width: 100%;
}

.react-flow__resize-control.line.top {
  top: 0;
  border-top-width: 1px;
}

.react-flow__resize-control.line.bottom {
  border-bottom-width: 1px;
  top: 100%;
}
}

@layer xyflow {
  .react-flow__edge-textbg {
    fill: var(--xy-edge-label-background-color, var(--xy-edge-label-background-color-default));
  }

  .react-flow__edge-text {
    fill: var(--xy-edge-label-color, var(--xy-edge-label-color-default));
  }
}
\n${AXIO_APP_CSS}`;
	const existing = document.getElementById("axio-studio-styles");
	if (existing) {
		if (existing.textContent !== combined) existing.textContent = combined;
		return;
	}
	const style = document.createElement("style");
	style.id = "axio-studio-styles";
	style.textContent = combined;
	document.head.appendChild(style);
}
//#endregion
//#region extensions/axioren-orchestrator/src/client/state/swarm-store.ts
function shortModelName(id) {
	if (!id || typeof id !== "string") return "Auto";
	return (id.includes("/") ? id.split("/").pop() ?? id : id).replace(/-instruct$/i, "").replace(/-30b-a3b$/i, "").replace(/-1t-a52b$/i, "").replace(/-480b-a35b$/i, "");
}
function normalizePathKey(value) {
	if (!value || typeof value !== "string") return "";
	return value.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
}
function filterGoalsForWorkspace(goals, workspacePath) {
	const list = Array.isArray(goals) ? [...goals] : [];
	if (!workspacePath) return list;
	const target = normalizePathKey(workspacePath);
	return list.filter((g) => normalizePathKey(g.projectDir) === target);
}
function resolveTaskModelOrExecutor(task) {
	const requested = task.requestedModel ?? null;
	const m = task.status === "running" && requested ? requested : task.dispatcher?.model ?? requested ?? task.spec?.dispatcher?.model;
	if (m) return shortModelName(m);
	const ex = task.executor?.id ?? "";
	const name = EX_SHORT_NAME[ex] ?? (ex || "worker");
	return task.cli?.model ? `${name} · ${shortModelName(task.cli.model)}` : name;
}
const NO_CLI_MODELS = {
	models: [],
	error: null
};
const cliModelRequests = /* @__PURE__ */ new Map();
async function fetchCliModels(agent) {
	try {
		const res = await fetch(`/axio-bridge/cli-models?agent=${encodeURIComponent(agent)}`, {
			cache: "no-store",
			credentials: "same-origin"
		});
		const body = await res.json().catch(() => null);
		if (res.ok && body?.ok) return {
			models: body.models ?? [],
			error: null
		};
		cliModelRequests.delete(agent);
		return {
			models: [],
			error: `Model suggestions unavailable: ${body?.error ?? `HTTP ${res.status}`}`
		};
	} catch (error) {
		cliModelRequests.delete(agent);
		return {
			models: [],
			error: `Model suggestions unavailable: ${error instanceof Error ? error.message : String(error)}`
		};
	}
}
/** Model suggestions reported by one CLI agent; rows using the same agent share a single request. */
function useCliModels(agent) {
	const [loaded, setLoaded] = (0, react.useState)(null);
	(0, react.useEffect)(() => {
		if (agent === null) return void 0;
		let cancelled = false;
		const request = cliModelRequests.get(agent) ?? fetchCliModels(agent);
		cliModelRequests.set(agent, request);
		request.then((value) => {
			if (!cancelled) setLoaded({
				agent,
				value
			});
		});
		return () => {
			cancelled = true;
		};
	}, [agent]);
	return loaded !== null && loaded.agent === agent ? loaded.value : NO_CLI_MODELS;
}
function fmtBytes(value) {
	const n = Number(value ?? 0);
	if (!Number.isFinite(n) || n <= 0) return "0 B";
	if (n < 1024) return `${n} B`;
	if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KiB`;
	return `${(n / (1024 * 1024)).toFixed(1)} MiB`;
}
function useStoreValue(storeObj, selector) {
	const selRef = (0, react.useRef)(selector);
	selRef.current = selector;
	const [, forceRender] = (0, react.useReducer)((n) => n + 1, 0);
	const currentSlice = selector(storeObj.getSnapshot());
	const renderedRef = (0, react.useRef)(currentSlice);
	renderedRef.current = currentSlice;
	(0, react.useEffect)(() => {
		const sync = () => {
			const next = selRef.current(storeObj.getSnapshot());
			if (!Object.is(renderedRef.current, next)) {
				renderedRef.current = next;
				forceRender();
			}
		};
		sync();
		return storeObj.subscribe(sync);
	}, [storeObj]);
	return currentSlice;
}
function createOrchestrationStore() {
	const store = (0, _deepseek_ai_dsh_client_store.createSnapshotStore)({
		ok: false,
		data: null,
		error: null,
		peerAuthRequired: false,
		connection: "connecting",
		headSeq: 0,
		mode: "live",
		replaySeq: null,
		journalEvents: [],
		replayCache: {}
	});
	let consumers = 0;
	let stopped = true;
	let eventSource = null;
	let fallbackTimer = null;
	let pollingEpoch = 0;
	let debounceTimer = null;
	let pendingFetch = null;
	let headSeq = 0;
	let failures = 0;
	let liveSnapshot = null;
	let mode = "live";
	let replaySeq = null;
	const authError = (status) => {
		store.update((draft) => {
			draft.ok = false;
			draft.error = `same-origin bridge ${status} — an authenticated DSH session is required (Peer)`;
			draft.peerAuthRequired = true;
			draft.connection = "disconnected";
		});
	};
	const applySnapshot = (body, { isReplay = false, requestedSeq = null } = {}) => {
		const bodyHead = Number(body.headSeq ?? 0);
		headSeq = Math.max(headSeq, bodyHead);
		if (!isReplay) liveSnapshot = body;
		store.update((draft) => {
			draft.ok = true;
			draft.data = body;
			draft.error = null;
			draft.peerAuthRequired = false;
			draft.connection = "connected";
			draft.headSeq = headSeq;
			draft.mode = isReplay ? "replay" : "live";
			draft.replaySeq = isReplay ? requestedSeq : null;
			if (isReplay && requestedSeq != null) draft.replayCache = {
				...draft.replayCache,
				[requestedSeq]: body
			};
			if (!isReplay && Array.isArray(body.timeline) && body.timeline.length > 0) draft.journalEvents = body.timeline.slice(-500);
		});
	};
	const fetchProjection = (seq = null) => {
		if (typeof fetch !== "function") return Promise.resolve(null);
		const isReplay = seq != null && Number.isFinite(Number(seq));
		const url = isReplay ? `/axio-bridge/orchestration?seq=${Number(seq)}` : "/axio-bridge/orchestration";
		if (!isReplay && pendingFetch) return pendingFetch;
		const op = fetch(url, {
			cache: "no-store",
			credentials: "same-origin",
			signal: AbortSignal.timeout(8e3)
		}).then(async (res) => {
			if (res.status === 401 || res.status === 403) {
				authError(res.status);
				return null;
			}
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			const body = await res.json();
			if (body.ok !== true) throw new Error(body.error ?? "Orchestration data is not ready yet");
			if (isReplay) {
				const requestedSeq = Number(seq);
				if (mode !== "replay" || replaySeq !== requestedSeq) {
					store.update((draft) => {
						draft.replayCache = {
							...draft.replayCache,
							[requestedSeq]: body
						};
					});
					failures = 0;
					return body;
				}
				applySnapshot(body, {
					isReplay: true,
					requestedSeq
				});
			} else if (mode !== "live") {
				liveSnapshot = body;
				headSeq = Math.max(headSeq, Number(body.headSeq ?? 0));
				store.update((draft) => {
					draft.headSeq = headSeq;
				});
			} else applySnapshot(body, {
				isReplay: false,
				requestedSeq: null
			});
			failures = 0;
			return body;
		}).catch((error) => {
			failures += 1;
			store.update((draft) => {
				draft.connection = failures >= 3 ? "disconnected" : "reconnecting";
				draft.error = error instanceof Error ? error.message : String(error);
			});
			return null;
		}).finally(() => {
			if (!isReplay) pendingFetch = null;
		});
		if (!isReplay) pendingFetch = op;
		return op;
	};
	const scheduleCoalescedRefresh = () => {
		if (mode !== "live" || debounceTimer) return;
		debounceTimer = setTimeout(() => {
			debounceTimer = null;
			if (!stopped && mode === "live") fetchProjection();
		}, 150);
	};
	const recordJournalEvent = (ev) => {
		if (!ev || !Number.isFinite(Number(ev.seq))) return;
		const seq = Number(ev.seq);
		headSeq = Math.max(headSeq, seq);
		store.update((draft) => {
			draft.headSeq = headSeq;
			draft.connection = "connected";
			const list = draft.journalEvents ?? [];
			if (!list.some((item) => item.seq === seq)) draft.journalEvents = [...list.slice(-499), {
				seq,
				at: ev.at,
				type: ev.type,
				goalId: ev.goalId ?? null,
				taskId: ev.taskId ?? null
			}];
		});
	};
	const startPollingFallback = () => {
		if (fallbackTimer) return;
		const epoch = ++pollingEpoch;
		const tick = async () => {
			if (stopped || epoch !== pollingEpoch) return;
			try {
				if (mode === "live") {
					const res = await fetch(`/axio-bridge/events?since=${headSeq}`, {
						cache: "no-store",
						credentials: "same-origin",
						signal: AbortSignal.timeout(8e3)
					});
					if (epoch !== pollingEpoch) return;
					if (res.status === 401 || res.status === 403) authError(res.status);
					else {
						if (!res.ok) throw new Error(`HTTP ${res.status}`);
						const body = await res.json();
						if (epoch !== pollingEpoch) return;
						const fresh = Array.isArray(body.events) ? body.events : [];
						const remoteHead = Number(body.headSeq ?? headSeq);
						if (fresh.length > 0 || remoteHead !== headSeq || !liveSnapshot) {
							await fetchProjection();
							if (epoch !== pollingEpoch) return;
						} else {
							failures = 0;
							store.update((draft) => {
								draft.connection = "connected";
								draft.error = null;
							});
						}
					}
				}
			} catch (error) {
				if (epoch !== pollingEpoch) return;
				failures += 1;
				store.update((draft) => {
					draft.connection = failures >= 3 ? "disconnected" : "reconnecting";
					draft.error = error instanceof Error ? error.message : String(error);
				});
			}
			if (stopped || epoch !== pollingEpoch) return;
			fallbackTimer = null;
			fallbackTimer = setTimeout(() => {
				tick();
			}, Math.min(2e3 * Math.max(1, failures), 1e4));
		};
		tick();
	};
	const connectSse = () => {
		if (stopped) return;
		if (typeof EventSource !== "function") {
			startPollingFallback();
			return;
		}
		try {
			const es = new EventSource(`/axio-bridge/stream?since=${headSeq}`, { withCredentials: true });
			eventSource = es;
			es.addEventListener("init", (event) => {
				try {
					const parsed = JSON.parse(event.data);
					if (Array.isArray(parsed.events)) for (const ev of parsed.events) recordJournalEvent(ev);
					if (Number.isFinite(Number(parsed.headSeq))) headSeq = Math.max(headSeq, Number(parsed.headSeq));
					fetchProjection();
				} catch {
					fetchProjection();
				}
			});
			es.addEventListener("journal", (event) => {
				try {
					recordJournalEvent(JSON.parse(event.data));
				} catch {}
				scheduleCoalescedRefresh();
			});
			es.onerror = () => {
				failures += 1;
				store.update((draft) => {
					draft.connection = failures >= 3 ? "disconnected" : "reconnecting";
				});
				if (failures >= 3 && !fallbackTimer) {
					try {
						es.close();
					} catch {}
					eventSource = null;
					startPollingFallback();
				}
			};
		} catch {
			startPollingFallback();
		}
	};
	return {
		getSnapshot: store.getSnapshot,
		subscribe: store.subscribe,
		refresh: () => fetchProjection(mode === "replay" ? replaySeq : null),
		setReplaySeq: (seq) => {
			const target = Number(seq);
			if (!Number.isFinite(target) || target < 0) return Promise.resolve(null);
			mode = "replay";
			replaySeq = target;
			const cached = store.getSnapshot().replayCache?.[target];
			if (cached) {
				applySnapshot(cached, {
					isReplay: true,
					requestedSeq: target
				});
				return Promise.resolve(cached);
			}
			return fetchProjection(target);
		},
		resumeLive: () => {
			mode = "live";
			replaySeq = null;
			if (liveSnapshot) applySnapshot(liveSnapshot, { isReplay: false });
			return fetchProjection();
		},
		start() {
			if (++consumers !== 1) return;
			stopped = false;
			fetchProjection();
			connectSse();
		},
		stop() {
			if (--consumers !== 0) return;
			stopped = true;
			pollingEpoch += 1;
			if (debounceTimer) {
				clearTimeout(debounceTimer);
				debounceTimer = null;
			}
			if (fallbackTimer) {
				clearTimeout(fallbackTimer);
				fallbackTimer = null;
			}
			if (eventSource) {
				try {
					eventSource.close();
				} catch {}
				eventSource = null;
			}
		}
	};
}
const orchestration = createOrchestrationStore();
const commandApi = {
	async surface() {
		try {
			const res = await fetch("/axio-bridge/command/surface", {
				cache: "no-store",
				credentials: "same-origin"
			});
			if (!res.ok) return {
				available: false,
				reason: `HTTP ${res.status}`,
				commands: [],
				stoppable: []
			};
			const body = await res.json();
			if (body.ok !== true) return {
				available: false,
				reason: "unavailable",
				commands: [],
				stoppable: []
			};
			return {
				available: true,
				commands: body.surface?.commands ?? [],
				stoppable: body.stoppable ?? []
			};
		} catch (error) {
			return {
				available: false,
				reason: String(error),
				commands: [],
				stoppable: []
			};
		}
	},
	async send(command, payload = {}) {
		const requestId = `ui-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
		try {
			const res = await fetch("/axio-bridge/command", {
				method: "POST",
				cache: "no-store",
				credentials: "same-origin",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({
					command,
					payload: {
						requestId,
						...payload
					}
				})
			});
			const body = await res.json().catch(() => null);
			return {
				status: res.status,
				requestId,
				body
			};
		} catch (error) {
			return {
				status: 0,
				requestId,
				body: {
					ok: false,
					code: "NETWORK",
					reason: String(error)
				}
			};
		}
	}
};
const EMPTY_CATALOG = {
	loaded: false,
	nimConfigured: false,
	defaultModel: null,
	groups: [],
	failures: [],
	models: [],
	byoaAgents: [],
	runtime: {
		workspaceMode: "shared",
		maxWorkers: 2,
		reviewerMode: "deterministic",
		sidecar: false
	},
	project: null
};
const catalogStore = (0, _deepseek_ai_dsh_client_store.createSnapshotStore)(EMPTY_CATALOG);
let catalogFetchedOnce = false;
async function refreshModelsCatalog() {
	if (typeof fetch !== "function") return;
	try {
		const res = await fetch("/axio-bridge/models", {
			cache: "no-store",
			credentials: "same-origin"
		});
		if (!res.ok) return;
		const body = await res.json();
		if (body?.ok !== true) return;
		const models = Array.isArray(body.models) ? body.models : Array.isArray(body.nimModels) ? body.nimModels : [];
		catalogStore.set({
			loaded: true,
			nimConfigured: body.nimConfigured === true,
			defaultModel: body.defaultModel ?? models[0]?.id ?? null,
			groups: Array.isArray(body.groups) ? body.groups : [],
			failures: Array.isArray(body.failures) ? body.failures : [],
			models,
			byoaAgents: Array.isArray(body.byoaAgents) ? body.byoaAgents : [],
			runtime: body.runtime ?? EMPTY_CATALOG.runtime,
			project: body.project ?? null
		});
	} catch {}
}
function useModelsCatalog() {
	const snap = useStoreValue(catalogStore, (s) => s);
	(0, react.useEffect)(() => {
		if (!catalogFetchedOnce) {
			catalogFetchedOnce = true;
			refreshModelsCatalog();
		}
	}, []);
	return {
		...snap,
		refresh: refreshModelsCatalog
	};
}
function useProjects() {
	const [state, setState] = (0, react.useState)({
		loaded: false,
		active: null,
		workspaces: [],
		cwd: ""
	});
	const refresh = (0, react.useCallback)(async () => {
		if (typeof fetch !== "function") return null;
		try {
			const res = await fetch("/axio-bridge/projects", {
				cache: "no-store",
				credentials: "same-origin"
			});
			if (!res.ok) return null;
			const body = await res.json();
			if (body?.ok !== true) return null;
			setState({
				loaded: true,
				active: body.active ?? null,
				workspaces: body.workspaces ?? [],
				cwd: body.cwd ?? ""
			});
			return body;
		} catch {
			return null;
		}
	}, []);
	(0, react.useEffect)(() => {
		refresh();
	}, [refresh]);
	return {
		...state,
		refresh,
		catalogSnapshot: catalogStore.getSnapshot
	};
}
function subscribeModelsCatalog(listener) {
	return catalogStore.subscribe(listener);
}
function readModelsCatalogSnapshot() {
	return catalogStore.getSnapshot();
}
//#endregion
//#region extensions/axioren-orchestrator/src/client/state/plan-assignment.ts
/** Worker for tasks the user has not assigned: OpenCode, or the native worker where OpenCode cannot run. */
function defaultTargetApp(agents) {
	const entry = agents.find((a) => a.id === "opencode");
	return entry && (entry.available || entry.state === "UNKNOWN") ? "opencode" : "native";
}
/** Mirrors `isValidCliModel` in src/executors/cli-model.js, which enforces it at goal admission. */
const CLI_MODEL_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:/@#+~[\]-]{0,199}$/;
function isValidModelId(model) {
	return CLI_MODEL_PATTERN.test(model);
}
/**
* Read a part's effective assignment. An undefined `preferredAgent` follows the session-wide
* target CLI; null records an explicit choice of the native worker.
*/
function readAssignment(part, targetApp) {
	const own = part.preferredAgent === void 0 ? part.spec?.preferredAgent : part.preferredAgent;
	const agent = own === void 0 ? targetApp : own;
	if (agent !== null) return {
		agent,
		model: own === void 0 ? null : part.spec?.model ?? null
	};
	return {
		agent: null,
		model: part.spec?.dispatcher?.model ?? null
	};
}
/** Return a copy of `part` assigned to the given worker, with no model left over from the other worker kind. */
function assignPart(part, { agent, model }) {
	const { preferredAgent: _agent, model: _model, dispatcher, ...spec } = part.spec ?? {};
	const { model: _nativeModel, fallbackModels, ...dispatcherRest } = dispatcher ?? {};
	if (agent !== null) return {
		...part,
		preferredAgent: agent,
		spec: {
			...spec,
			preferredAgent: agent,
			...model ? { model } : {},
			dispatcher: dispatcherRest
		}
	};
	const fallbacks = (fallbackModels ?? []).filter((m) => m !== model);
	return {
		...part,
		preferredAgent: null,
		spec: {
			...spec,
			dispatcher: {
				...dispatcherRest,
				...model ? { model } : {},
				...fallbacks.length > 0 ? { fallbackModels: fallbacks } : {}
			}
		}
	};
}
/**
* Worker models for one auto-planned goal: the operator's pool, else the target CLI, else the leader model.
* The leader model still plans the goal; it is not the worker model unless nothing else was chosen.
* @param {readonly string[]} workerPool Operator-selected worker models.
* @param {string | null} leaderModel Leader/planner model id.
* @param {string | null} targetApp Target CLI id, or 'native'/null for the native worker.
* @returns {string[]}
*/
function workerPoolForDispatch(workerPool, leaderModel, targetApp) {
	if (workerPool.length > 0) return [...workerPool];
	if (targetApp && targetApp !== "native") return [`byoa:${targetApp}`];
	return leaderModel ? [leaderModel] : [];
}
/** Resolve every part for `POST /goal`: apply the session-wide target CLI and drop the explicit-native marker. */
function partsForDispatch(parts, targetApp) {
	return parts.map((part) => {
		const { preferredAgent, ...rest } = assignPart(part, readAssignment(part, targetApp));
		return preferredAgent === null ? rest : {
			...rest,
			preferredAgent
		};
	});
}
//#endregion
//#region extensions/axioren-orchestrator/src/client/state/session-mode-store.ts
let initialPrefs = {
	leaderModel: null,
	workerPool: [],
	workspaceMode: "auto",
	targetApp: "opencode"
};
/** Whether the user picked the target CLI; until then it follows `defaultTargetApp`. */
let targetAppChosen = false;
try {
	if (typeof localStorage !== "undefined") {
		const saved = localStorage.getItem("axio.pool.v5");
		const raw = saved ?? localStorage.getItem("axio.pool.v4");
		if (raw) {
			const parsed = JSON.parse(raw);
			targetAppChosen = typeof parsed.targetApp === "string" && parsed.targetApp.trim() !== "" && (saved !== null || parsed.targetApp !== "native");
			initialPrefs = {
				leaderModel: typeof parsed.leaderModel === "string" ? parsed.leaderModel : null,
				workerPool: Array.isArray(parsed.workerPool) ? parsed.workerPool : [],
				workspaceMode: parsed.workspaceMode === "worktree" || parsed.workspaceMode === "shared" ? parsed.workspaceMode : "auto",
				targetApp: targetAppChosen && parsed.targetApp ? parsed.targetApp : "opencode"
			};
		}
	}
} catch {}
const SWARM_SESSIONS_KEY = "axio.swarm-sessions.v1";
/** Sessions left in Swarm mode; without this a reload silently turned the next Enter into a Direct turn. */
function readSwarmSessions() {
	try {
		if (typeof localStorage === "undefined") return {};
		const saved = JSON.parse(localStorage.getItem(SWARM_SESSIONS_KEY) ?? "[]");
		if (!Array.isArray(saved)) return {};
		return Object.fromEntries(saved.filter((id) => typeof id === "string").map((id) => [id, true]));
	} catch {
		return {};
	}
}
function persistSwarmSessions() {
	try {
		if (typeof localStorage === "undefined") return;
		const modes = sessionModeStore.getSnapshot().orchestrateBySession;
		const on = Object.keys(modes).filter((id) => modes[id]).slice(-200);
		localStorage.setItem(SWARM_SESSIONS_KEY, JSON.stringify(on));
	} catch {}
}
let toastTimer = null;
let toastSeq = 0;
const sessionModeStore = (0, _deepseek_ai_dsh_client_store.createSnapshotStore)({
	orchestrateBySession: readSwarmSessions(),
	cwdBySession: {},
	planBySession: {},
	selectedMissionByProject: {},
	submittingBySession: {},
	inlineErrorBySession: {},
	toast: null,
	requestedRightSubTab: null,
	...initialPrefs
});
subscribeModelsCatalog(() => {
	const catalog = readModelsCatalogSnapshot();
	if (targetAppChosen || !catalog.loaded) return;
	const targetApp = defaultTargetApp(catalog.byoaAgents);
	if (sessionModeStore.getSnapshot().targetApp !== targetApp) sessionModeStore.update((d) => {
		d.targetApp = targetApp;
	});
});
function persistPrefs() {
	try {
		if (typeof localStorage === "undefined") return;
		const s = sessionModeStore.getSnapshot();
		localStorage.setItem("axio.pool.v5", JSON.stringify({
			leaderModel: s.leaderModel,
			workerPool: s.workerPool,
			workspaceMode: s.workspaceMode,
			targetApp: targetAppChosen ? s.targetApp : null
		}));
	} catch {}
}
function showToast(tone, text) {
	const id = ++toastSeq;
	sessionModeStore.update((d) => {
		d.toast = {
			id,
			tone,
			text
		};
	});
	if (toastTimer) clearTimeout(toastTimer);
	toastTimer = setTimeout(() => {
		if (sessionModeStore.getSnapshot().toast?.id === id) sessionModeStore.update((d) => {
			d.toast = null;
		});
	}, 4e3);
}
function dismissToast() {
	if (toastTimer) {
		clearTimeout(toastTimer);
		toastTimer = null;
	}
	sessionModeStore.update((d) => {
		d.toast = null;
	});
}
function toggleSessionOrchestrate(sessionId) {
	if (!sessionId) return;
	sessionModeStore.update((d) => {
		d.orchestrateBySession = {
			...d.orchestrateBySession,
			[sessionId]: !d.orchestrateBySession[sessionId]
		};
		d.inlineErrorBySession = {
			...d.inlineErrorBySession,
			[sessionId]: null
		};
	});
	persistSwarmSessions();
}
function setSessionOrchestrate(sessionId, enabled) {
	if (!sessionId) return;
	sessionModeStore.update((d) => {
		const next = { ...d.orchestrateBySession };
		if (enabled) {
			delete next[sessionId];
			next[sessionId] = true;
		} else next[sessionId] = false;
		d.orchestrateBySession = next;
		if (!enabled) d.inlineErrorBySession = {
			...d.inlineErrorBySession,
			[sessionId]: null
		};
	});
	persistSwarmSessions();
}
function recordSessionCwd(sessionId, cwd) {
	if (!sessionId) return;
	if (sessionModeStore.getSnapshot().cwdBySession[sessionId] === cwd) return;
	sessionModeStore.update((d) => {
		d.cwdBySession = {
			...d.cwdBySession,
			[sessionId]: cwd
		};
	});
}
function setOrchestratePrefs(patch) {
	if (patch.targetApp !== void 0) targetAppChosen = true;
	sessionModeStore.update((d) => Object.assign(d, patch));
	persistPrefs();
}
function setSessionPlan(sessionId, plan) {
	if (!sessionId) return;
	sessionModeStore.update((d) => {
		d.planBySession = {
			...d.planBySession,
			[sessionId]: plan
		};
	});
}
function assignSessionPlanPart(sessionId, index, next) {
	const plan = sessionModeStore.getSnapshot().planBySession[sessionId];
	if (!plan) return;
	setSessionPlan(sessionId, {
		...plan,
		parts: plan.parts.map((part, i) => i === index ? assignPart(part, next) : part)
	});
}
function isTimeoutError(error) {
	const name = typeof error === "object" && error !== null && "name" in error ? error.name : void 0;
	return name === "TimeoutError" || name === "AbortError";
}
/** Permanently drop a task's worktree and branch after the operator confirms. */
async function discardTaskWorktree(taskId, branch) {
	if (!window.confirm(`Discard ${branch ?? taskId}? Its worktree and branch are deleted and cannot be restored.`)) return;
	try {
		const res = await fetch(`/axio-bridge/tasks/${encodeURIComponent(taskId)}/discard`, {
			method: "POST",
			cache: "no-store",
			credentials: "same-origin",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ reason: "discarded by operator" }),
			signal: AbortSignal.timeout(3e4)
		});
		const body = await res.json().catch(() => null);
		if (res.ok && body?.discarded) showToast("ok", "Worktree discarded");
		else if (res.ok && body?.ok) showToast("warn", "This task has no worktree left to discard");
		else showToast("bad", body?.error ?? `Discard failed (HTTP ${res.status})`);
	} catch (error) {
		showToast("bad", isTimeoutError(error) ? "Discard timed out; the server may still be changing this worktree." : error instanceof Error ? error.message : String(error));
	}
	orchestration.refresh();
}
function setSessionInlineError(sessionId, error) {
	if (!sessionId) return;
	sessionModeStore.update((d) => {
		d.inlineErrorBySession = {
			...d.inlineErrorBySession,
			[sessionId]: error
		};
	});
}
function selectMissionForProject(projectKey, goalId) {
	sessionModeStore.update((d) => {
		d.selectedMissionByProject = {
			...d.selectedMissionByProject,
			[projectKey]: goalId
		};
	});
}
function requestRightSubTab(tab) {
	sessionModeStore.update((d) => {
		d.requestedRightSubTab = tab;
	});
}
async function dispatchGoalFromSession({ sessionId, text, cwdOverride, openGraphTab }) {
	const s = sessionModeStore.getSnapshot();
	if (s.submittingBySession[sessionId]) return {
		ok: false,
		error: "Already submitting"
	};
	sessionModeStore.update((d) => {
		d.submittingBySession = {
			...d.submittingBySession,
			[sessionId]: true
		};
		d.inlineErrorBySession = {
			...d.inlineErrorBySession,
			[sessionId]: null
		};
	});
	try {
		const catalog = readModelsCatalogSnapshot();
		const effectiveLeader = s.leaderModel ?? catalog.defaultModel ?? catalog.models[0]?.id ?? null;
		const targetApp = s.targetApp && s.targetApp !== "native" ? s.targetApp : null;
		const plannerFallback = targetApp ? `byoa:${targetApp}` : null;
		const pool = workerPoolForDispatch(s.workerPool, effectiveLeader, targetApp);
		const cwd = cwdOverride ?? s.cwdBySession[sessionId] ?? catalog.project?.path ?? null;
		const normPath = (p) => (p ?? "").replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
		let cwdIsGit = cwd && normPath(cwd) === normPath(catalog.project?.path) ? typeof catalog.project?.isGit === "boolean" ? catalog.project.isGit : null : null;
		if (s.workspaceMode === "auto" && cwd && cwdIsGit === null) try {
			const probe = await fetch("/axio-bridge/projects/select", {
				method: "POST",
				cache: "no-store",
				credentials: "same-origin",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({
					path: cwd,
					workspaceMode: "auto"
				}),
				signal: AbortSignal.timeout(3e4)
			});
			const probeBody = await probe.json().catch(() => null);
			const probedIsGit = probeBody?.active?.isGit ?? probeBody?.current?.isGit ?? probeBody?.project?.isGit;
			if (probe.ok && probeBody?.ok && typeof probedIsGit === "boolean") cwdIsGit = probedIsGit;
		} catch {}
		const effectiveWorkspaceMode = s.workspaceMode === "auto" ? cwdIsGit === false ? "shared" : cwdIsGit === true ? "worktree" : "auto" : s.workspaceMode;
		const existingPlan = s.planBySession[sessionId] ?? null;
		const cleanText = text.trim();
		const payload = existingPlan?.parts?.length ? {
			text: cleanText,
			parts: partsForDispatch(existingPlan.parts, targetApp),
			cwd,
			sessionId,
			plannerModel: existingPlan.plannerModel ?? effectiveLeader,
			workspaceMode: effectiveWorkspaceMode
		} : {
			text: cleanText,
			autoPlan: true,
			cwd,
			sessionId,
			plannerModel: effectiveLeader,
			...plannerFallback ? { plannerFallback } : {},
			models: pool,
			workspaceMode: effectiveWorkspaceMode
		};
		const res = await fetch("/axio-bridge/goal", {
			method: "POST",
			cache: "no-store",
			credentials: "same-origin",
			headers: { "content-type": "application/json" },
			body: JSON.stringify(payload),
			signal: AbortSignal.timeout(13e4)
		});
		const body = await res.json().catch(() => null);
		if (!res.ok || body?.ok !== true) {
			const msg = body?.error ?? `Dispatch failed (HTTP ${res.status})`;
			setSessionInlineError(sessionId, msg);
			return {
				ok: false,
				error: msg
			};
		}
		const count = body.tasks?.length ?? 0;
		setSessionPlan(sessionId, null);
		showToast("ok", `Swarm started: ${count} worker${count === 1 ? "" : "s"}`);
		orchestration.refresh();
		openGraphTab?.(sessionId);
		return {
			ok: true,
			count
		};
	} catch (error) {
		const timedOut = isTimeoutError(error);
		const msg = timedOut ? "Mission dispatch timed out; the mission may still be created on the server." : error instanceof Error ? error.message : String(error);
		setSessionInlineError(sessionId, msg);
		if (timedOut) orchestration.refresh();
		return {
			ok: false,
			error: msg
		};
	} finally {
		sessionModeStore.update((d) => {
			d.submittingBySession = {
				...d.submittingBySession,
				[sessionId]: false
			};
		});
	}
}
//#endregion
//#region extensions/axioren-orchestrator/src/client/components/Primitives.tsx
function AxButton({ label, icon, onClick, variant = "outline", size, disabled, title, type = "button", active, attributes }) {
	const cls = [
		"ax-btn",
		variant !== "outline" ? `ax-btn-${variant}` : null,
		size === "sm" ? "ax-btn-sm" : null
	].filter(Boolean).join(" ");
	return /* @__PURE__ */ react.default.createElement("button", {
		type,
		className: cls,
		disabled,
		title,
		onClick,
		"data-active": active ? "true" : void 0,
		...attributes ?? {}
	}, icon ?? null, /* @__PURE__ */ react.default.createElement("span", null, label));
}
function StatusChip({ status }) {
	const known = status != null && status !== AXIO_CONSTANTS.UNKNOWN;
	const tone = (status && STATUS_TONE[status]) ?? "muted";
	const dot = (status && DOT_KIND[status]) ?? "idle";
	return /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-chip",
		"data-tone": tone
	}, /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-dot",
		"data-kind": dot,
		"aria-hidden": "true"
	}), known ? STATUS_LABEL[status] ?? status : "Pending");
}
function KeyVal({ rows }) {
	const visible = rows.filter((r) => Boolean(r));
	return /* @__PURE__ */ react.default.createElement("dl", { className: "ax-kv" }, visible.map((r) => /* @__PURE__ */ react.default.createElement("div", {
		key: r.key,
		className: "ax-kv-row"
	}, /* @__PURE__ */ react.default.createElement("dt", null, r.key), /* @__PURE__ */ react.default.createElement("dd", { "data-tone": r.tone }, r.value))));
}
function EmptyState({ what, hint, action }) {
	return /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-empty",
		"data-axio-empty": "true"
	}, /* @__PURE__ */ react.default.createElement("h3", null, what), /* @__PURE__ */ react.default.createElement("p", null, hint), action ?? null);
}
function UnifiedDiffView({ patch }) {
	if (typeof patch !== "string" || !patch.trim()) return /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-caption",
		style: { padding: "6px 0" }
	}, "No worktree diff changes yet.");
	const lines = patch.slice(0, 14e3).split("\n");
	return /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-diff-box",
		"data-axio-worktree-patch": "true"
	}, lines.map((line, i) => {
		const cls = line.startsWith("+") && !line.startsWith("+++") ? "ax-diff-line ax-diff-add" : line.startsWith("-") && !line.startsWith("---") ? "ax-diff-line ax-diff-del" : line.startsWith("@@") || line.startsWith("diff --git") ? "ax-diff-line ax-diff-hunk" : "ax-diff-line";
		return /* @__PURE__ */ react.default.createElement("div", {
			key: i,
			className: cls
		}, line || " ");
	}));
}
function PortalPopover({ open, anchorRef, onClose, prefer = "bottom-start", width = 340, children }) {
	const popRef = (0, react.useRef)(null);
	const [pos, setPos] = (0, react.useState)({
		left: 12,
		top: 12,
		visible: false
	});
	(0, react.useEffect)(() => {
		if (!open || typeof window === "undefined") return void 0;
		const place = () => {
			const el = anchorRef?.current;
			if (!el) return;
			const rect = el.getBoundingClientRect();
			const vw = window.innerWidth;
			const vh = window.innerHeight;
			const measuredH = popRef.current?.offsetHeight || 340;
			const estH = Math.min(Math.max(measuredH, 120), Math.max(120, vh - 20));
			const estW = Math.min(width, vw - 24);
			const top = (prefer.startsWith("top") ? rect.top - estH - 8 > 8 || rect.bottom + estH > vh - 12 : rect.bottom + estH > vh - 12 && rect.top - estH > 8) ? Math.max(10, rect.top - estH - 6) : Math.min(vh - estH - 10, rect.bottom + 6);
			const rawLeft = prefer.endsWith("end") ? rect.right - estW : rect.left;
			setPos({
				left: Math.max(10, Math.min(vw - estW - 10, rawLeft)),
				top,
				visible: true
			});
		};
		place();
		const onDown = (e) => {
			const target = e.target;
			if (target && anchorRef?.current?.contains(target)) return;
			if (target && popRef.current?.contains(target)) return;
			onClose();
		};
		const onKey = (e) => {
			if (e.key === "Escape") {
				e.stopPropagation();
				onClose();
			}
		};
		window.addEventListener("resize", place);
		window.addEventListener("scroll", place, true);
		document.addEventListener("mousedown", onDown);
		document.addEventListener("keydown", onKey);
		return () => {
			window.removeEventListener("resize", place);
			window.removeEventListener("scroll", place, true);
			document.removeEventListener("mousedown", onDown);
			document.removeEventListener("keydown", onKey);
		};
	}, [
		open,
		anchorRef,
		onClose,
		prefer,
		width
	]);
	if (!open) return null;
	const content = /* @__PURE__ */ react.default.createElement("div", {
		ref: popRef,
		className: "ax-popover",
		role: "dialog",
		style: {
			left: pos.left,
			top: pos.top,
			width,
			visibility: pos.visible ? "visible" : "hidden"
		}
	}, children);
	if (typeof react_dom?.createPortal === "function" && typeof document !== "undefined") return react_dom.createPortal(content, document.body);
	return content;
}
function TimeTravelScrubber({ timeline, headSeq, mode, replaySeq, onSelectSeq, onResumeLive }) {
	const seqs = (0, react.useMemo)(() => (timeline ?? []).map((e) => Number(e.seq)).filter((n) => Number.isFinite(n)), [timeline]);
	const minSeq = seqs.length > 0 ? seqs[0] : 0;
	const maxSeq = Math.max(minSeq, Number(headSeq ?? seqs.at(-1) ?? 0));
	const current = mode === "replay" && replaySeq != null ? Math.min(maxSeq, Math.max(minSeq, Number(replaySeq))) : maxSeq;
	return /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-scrubber",
		"data-axio-scrubber": "true"
	}, /* @__PURE__ */ react.default.createElement("button", {
		type: "button",
		className: "ax-btn ax-btn-sm ax-btn-ghost",
		title: mode === "replay" ? "Resume live stream" : "Pause at latest event",
		onClick: () => {
			if (mode === "replay") onResumeLive?.();
			else if (maxSeq > 0) onSelectSeq?.(maxSeq);
		}
	}, mode === "replay" ? "▶" : "❚❚"), /* @__PURE__ */ react.default.createElement("input", {
		type: "range",
		min: minSeq,
		max: Math.max(minSeq, maxSeq),
		value: current,
		disabled: maxSeq <= minSeq,
		"aria-label": "Event sequence time-travel scrubber",
		onChange: (e) => {
			const val = Number(e.target.value);
			if (val >= maxSeq) onResumeLive?.();
			else onSelectSeq?.(val);
		}
	}), mode === "replay" ? /* @__PURE__ */ react.default.createElement("button", {
		type: "button",
		className: "ax-pill-btn",
		"data-active": "true",
		onClick: () => onResumeLive?.(),
		title: "Click to resume live stream"
	}, `REPLAY #${current} · Live ↻`) : /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-pill",
		"data-tone": "accent"
	}, /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-dot",
		"data-kind": "ongoing"
	}), `LIVE · #${maxSeq}`));
}
function ToastBanner() {
	const toast = useStoreValue(sessionModeStore, (s) => s.toast);
	if (!toast) return null;
	return /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-toast",
		role: "status",
		"data-axio-toast": "true",
		"data-tone": toast.tone
	}, /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-dot",
		"data-kind": toast.tone === "ok" ? "done" : toast.tone === "bad" ? "error" : "ongoing"
	}), /* @__PURE__ */ react.default.createElement("span", null, toast.text), /* @__PURE__ */ react.default.createElement("button", {
		type: "button",
		className: "ax-btn ax-btn-sm ax-btn-ghost",
		onClick: dismissToast,
		"aria-label": "Dismiss notification"
	}, "✕"));
}
//#endregion
//#region extensions/axioren-orchestrator/src/client/components/Icons.tsx
function Svg({ size = 14, children }) {
	return /* @__PURE__ */ react.default.createElement("svg", {
		width: size,
		height: size,
		viewBox: "0 0 16 16",
		fill: "none",
		stroke: "currentColor",
		strokeWidth: 1.6,
		strokeLinecap: "round",
		strokeLinejoin: "round",
		"aria-hidden": "true",
		style: { flex: "0 0 auto" }
	}, children);
}
function OrchestrateIcon({ size }) {
	return /* @__PURE__ */ react.default.createElement(Svg, { size }, /* @__PURE__ */ react.default.createElement("circle", {
		cx: "8",
		cy: "3",
		r: "1.75"
	}), /* @__PURE__ */ react.default.createElement("circle", {
		cx: "3.2",
		cy: "12.2",
		r: "1.75"
	}), /* @__PURE__ */ react.default.createElement("circle", {
		cx: "12.8",
		cy: "12.2",
		r: "1.75"
	}), /* @__PURE__ */ react.default.createElement("path", { d: "M7.1 4.6 4.1 10.6M8.9 4.6l3 6M5 12.2h6" }));
}
function LeaderIcon({ size }) {
	return /* @__PURE__ */ react.default.createElement(Svg, { size }, /* @__PURE__ */ react.default.createElement("path", { d: "M8 1.8 9.8 5.6 14 6.2l-3 2.9.7 4.1L8 11.2l-3.7 2 .7-4.1-3-2.9 4.2-.6z" }));
}
function PoolIcon({ size }) {
	return /* @__PURE__ */ react.default.createElement(Svg, { size }, /* @__PURE__ */ react.default.createElement("path", { d: "M8 2 2.2 5 8 8l5.8-3z" }), /* @__PURE__ */ react.default.createElement("path", { d: "M2.2 8.2 8 11.2l5.8-3" }), /* @__PURE__ */ react.default.createElement("path", { d: "M2.2 11.4 8 14.4l5.8-3" }));
}
function WorktreeIcon({ size }) {
	return /* @__PURE__ */ react.default.createElement(Svg, { size }, /* @__PURE__ */ react.default.createElement("circle", {
		cx: "4.2",
		cy: "3.5",
		r: "1.5"
	}), /* @__PURE__ */ react.default.createElement("circle", {
		cx: "4.2",
		cy: "12.5",
		r: "1.5"
	}), /* @__PURE__ */ react.default.createElement("circle", {
		cx: "11.8",
		cy: "6.2",
		r: "1.5"
	}), /* @__PURE__ */ react.default.createElement("path", { d: "M4.2 5v6M4.2 9.5c0-2 7.6-1 7.6-1.8" }));
}
function PlanIcon({ size }) {
	return /* @__PURE__ */ react.default.createElement(Svg, { size }, /* @__PURE__ */ react.default.createElement("path", { d: "M3 4h10M3 8h6M3 12h4" }), /* @__PURE__ */ react.default.createElement("path", { d: "m11.5 9.5 1 2 2 1-2 1-1 2-1-2-2-1 2-1z" }));
}
function GraphIcon({ size }) {
	return /* @__PURE__ */ react.default.createElement(Svg, { size }, /* @__PURE__ */ react.default.createElement("rect", {
		x: "5.8",
		y: "1.8",
		width: "4.4",
		height: "3.2",
		rx: "1"
	}), /* @__PURE__ */ react.default.createElement("rect", {
		x: "1.5",
		y: "10.8",
		width: "4.4",
		height: "3.2",
		rx: "1"
	}), /* @__PURE__ */ react.default.createElement("rect", {
		x: "10.1",
		y: "10.8",
		width: "4.4",
		height: "3.2",
		rx: "1"
	}), /* @__PURE__ */ react.default.createElement("path", { d: "M8 5v2.8M3.7 10.8V8.4c0-.3.3-.6.6-.6h7.4c.3 0 .6.3.6.6v2.4" }));
}
function RepoIcon({ size }) {
	return /* @__PURE__ */ react.default.createElement(Svg, { size }, /* @__PURE__ */ react.default.createElement("path", { d: "M2 4.2c0-.8.6-1.4 1.4-1.4h3.2l1.2 1.4h4.8c.8 0 1.4.6 1.4 1.4v6.2c0 .8-.6 1.4-1.4 1.4H3.4c-.8 0-1.4-.6-1.4-1.4z" }));
}
function VerifyGateIcon({ size }) {
	return /* @__PURE__ */ react.default.createElement(Svg, { size }, /* @__PURE__ */ react.default.createElement("path", { d: "M8 1.8 13 3.8v4c0 3.2-2.1 5.6-5 6.4-2.9-.8-5-3.2-5-6.4v-4z" }), /* @__PURE__ */ react.default.createElement("path", { d: "m5.8 8.2 1.6 1.6 3-3.2" }));
}
function ProviderIcon({ size }) {
	return /* @__PURE__ */ react.default.createElement(Svg, { size }, /* @__PURE__ */ react.default.createElement("rect", {
		x: "4",
		y: "4",
		width: "8",
		height: "8",
		rx: "1.4"
	}), /* @__PURE__ */ react.default.createElement("path", { d: "M6.2 1.8V4M9.8 1.8V4M6.2 12v2.2M9.8 12v2.2M1.8 6.2H4M1.8 9.8H4M12 6.2h2.2M12 9.8h2.2" }));
}
function SandboxIcon({ size }) {
	return /* @__PURE__ */ react.default.createElement(Svg, { size }, /* @__PURE__ */ react.default.createElement("rect", {
		x: "3",
		y: "7",
		width: "10",
		height: "7",
		rx: "1.5"
	}), /* @__PURE__ */ react.default.createElement("path", { d: "M5.2 7V5a2.8 2.8 0 0 1 5.6 0v2" }));
}
function SwarmIcon({ size }) {
	return /* @__PURE__ */ react.default.createElement(Svg, { size }, /* @__PURE__ */ react.default.createElement("path", { d: "M2.5 4.5h8.2l-1.8-1.8M13.5 11.5H5.3l1.8 1.8" }));
}
function DiffIcon({ size }) {
	return /* @__PURE__ */ react.default.createElement(Svg, { size }, /* @__PURE__ */ react.default.createElement("path", { d: "M8 2.8v4.4M5.8 5h4.4M5.8 11.5h4.4" }));
}
function GlobeIcon({ size }) {
	return /* @__PURE__ */ react.default.createElement(Svg, { size }, /* @__PURE__ */ react.default.createElement("circle", {
		cx: "8",
		cy: "8",
		r: "5.8"
	}), /* @__PURE__ */ react.default.createElement("ellipse", {
		cx: "8",
		cy: "8",
		rx: "2.6",
		ry: "5.8"
	}), /* @__PURE__ */ react.default.createElement("path", { d: "M2.4 8h11.2M3.6 4.8h8.8M3.6 11.2h8.8" }));
}
function DiffBoxIcon({ size }) {
	return /* @__PURE__ */ react.default.createElement(Svg, { size }, /* @__PURE__ */ react.default.createElement("rect", {
		x: "2.2",
		y: "2.2",
		width: "11.6",
		height: "11.6",
		rx: "1.6"
	}), /* @__PURE__ */ react.default.createElement("path", { d: "M8 4.8v3.6M6.2 6.6h3.6M6.2 10.8h3.6" }));
}
function TerminalBoxIcon({ size }) {
	return /* @__PURE__ */ react.default.createElement(Svg, { size }, /* @__PURE__ */ react.default.createElement("rect", {
		x: "2.2",
		y: "2.6",
		width: "11.6",
		height: "10.8",
		rx: "1.6"
	}), /* @__PURE__ */ react.default.createElement("path", { d: "m4.8 6 2 2-2 2M8.4 10h2.8" }));
}
function SwarmBubbleIcon({ size }) {
	return /* @__PURE__ */ react.default.createElement(Svg, { size }, /* @__PURE__ */ react.default.createElement("path", { d: "M2.8 7.5c0-2.8 2.3-4.9 5.2-4.9s5.2 2.1 5.2 4.9-2.3 4.9-5.2 4.9c-.8 0-1.6-.2-2.3-.5l-2.4.8.6-2.2c-.7-.8-1.1-1.9-1.1-3z" }), /* @__PURE__ */ react.default.createElement("path", { d: "M6.4 6.2h3.6M6 8.8h3.6M7.4 5.2l-.6 4.6M9.6 5.2 9 9.8" }));
}
/**
* Hexagonal crystalline elemental emblem [Ax · 08] for sidebar and compact brand slots.
*/
function AxCrystalIcon({ size = 24 }) {
	return /* @__PURE__ */ react.default.createElement("svg", {
		width: size,
		height: size,
		viewBox: "0 0 24 24",
		fill: "none",
		"aria-hidden": "true",
		style: {
			flex: "0 0 auto",
			display: "block"
		}
	}, /* @__PURE__ */ react.default.createElement("polygon", {
		points: "12,1.8 20.8,6.9 20.8,17.1 12,22.2 3.2,17.1 3.2,6.9",
		fill: "rgba(56, 189, 248, 0.14)",
		stroke: "currentColor",
		strokeWidth: "1.5",
		strokeLinejoin: "miter"
	}), /* @__PURE__ */ react.default.createElement("polygon", {
		points: "12,5 17.8,8.4 17.8,15.6 12,19 6.2,15.6 6.2,8.4",
		fill: "none",
		stroke: "rgba(125, 211, 252, 0.36)",
		strokeWidth: "0.9"
	}), /* @__PURE__ */ react.default.createElement("path", {
		d: "M8.8 15.6 12 7.8l3.2 7.8M9.9 13.2h4.2",
		stroke: "currentColor",
		strokeWidth: "1.65",
		strokeLinecap: "square",
		strokeLinejoin: "miter"
	}), /* @__PURE__ */ react.default.createElement("circle", {
		cx: "17.8",
		cy: "6.2",
		r: "1.45",
		fill: "#2dd4bf"
	}));
}
//#endregion
//#region extensions/axioren-orchestrator/src/client/components/ModelCooldowns.tsx
const NONE = [];
function modelsLabel(models) {
	if (models.endsWith("/*")) return `all ${models.slice(0, -2)} models`;
	if (models.endsWith("/*-free")) return `free ${models.slice(0, -7)} models`;
	return models;
}
/** Lists the models that are out of quota and when each is tried again; renders nothing when there are none. */
function ModelCooldowns() {
	const cooldowns = useStoreValue(orchestration, (s) => s.data?.modelCooldowns ?? NONE);
	const [now, setNow] = (0, react.useState)(() => Date.now());
	const open = cooldowns.filter((entry) => Date.parse(entry.until) > now);
	const nextEnd = open.length > 0 ? Math.min(...open.map((entry) => Date.parse(entry.until))) : null;
	(0, react.useEffect)(() => {
		if (nextEnd === null) return void 0;
		const timer = setTimeout(() => setNow(Date.now()), Math.max(0, nextEnd - Date.now()) + 50);
		return () => clearTimeout(timer);
	}, [nextEnd]);
	if (open.length === 0) return null;
	return /* @__PURE__ */ react.default.createElement("ul", {
		className: "ax-cooldowns",
		"aria-label": "Models out of quota",
		"data-axio-cooldowns": "true"
	}, open.map((entry) => /* @__PURE__ */ react.default.createElement("li", {
		key: `${entry.agent}:${entry.models}`,
		className: "ax-caption",
		title: entry.code ?? void 0
	}, /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-dot",
		"data-kind": "warning",
		"aria-hidden": "true"
	}), /* @__PURE__ */ react.default.createElement("span", null, `${EX_SHORT_NAME[entry.agent] ?? entry.agent}: ${modelsLabel(entry.models)} out of quota, next try `, /* @__PURE__ */ react.default.createElement("time", { dateTime: entry.until }, new Date(entry.until).toLocaleTimeString([], {
		hour: "2-digit",
		minute: "2-digit"
	}))))));
}
//#endregion
//#region extensions/axioren-orchestrator/src/client/components/PlanPartAssignment.tsx
const NATIVE = "native";
/** Worker and model pickers for one part of the plan preview. */
function PlanPartAssignment({ part, listId, targetApp, catalog, disabled, onAssign }) {
	const { agent, model } = readAssignment(part, targetApp === NATIVE ? null : targetApp);
	const agents = catalog.byoaAgents ?? [];
	const entry = agents.find((a) => a.id === agent);
	const cli = useCliModels(entry ? agent : null);
	const modelSupported = agent === null || entry?.supportsModel !== false;
	const suggestions = entry ? cli.models : catalog.models.map((m) => m.id);
	const invalid = model !== null && !isValidModelId(model);
	const label = part.title ?? part.name ?? "part";
	const hint = !modelSupported ? "This CLI always uses its own default model" : invalid ? "Model ids use letters, digits and . _ : / @ # + ~ [ ] -" : cli.error ?? "Leave empty to use the default model";
	return /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-part-assign",
		"data-axio-part-assign": part.name
	}, /* @__PURE__ */ react.default.createElement("select", {
		className: "ax-target-select",
		"aria-label": `Worker for ${label}`,
		disabled,
		value: agent ?? NATIVE,
		onChange: (e) => onAssign({
			agent: e.target.value === NATIVE ? null : e.target.value,
			model: null
		})
	}, /* @__PURE__ */ react.default.createElement("option", { value: NATIVE }, "Native"), agent !== null && !entry ? /* @__PURE__ */ react.default.createElement("option", { value: agent }, EX_SHORT_NAME[agent] ?? agent) : null, agents.map((a) => /* @__PURE__ */ react.default.createElement("option", {
		key: a.id,
		value: a.id,
		disabled: !a.available
	}, `${a.displayName ?? a.id}${a.available ? "" : " (off)"}`))), /* @__PURE__ */ react.default.createElement("input", {
		className: "ax-target-select ax-part-model",
		type: "text",
		list: listId,
		"aria-label": `Model for ${label}`,
		"aria-invalid": invalid,
		placeholder: entry?.defaultModel ?? "Default model",
		title: hint,
		disabled: disabled || !modelSupported,
		value: model ?? "",
		onChange: (e) => onAssign({
			agent,
			model: e.target.value.trim() || null
		})
	}), /* @__PURE__ */ react.default.createElement("datalist", { id: listId }, suggestions.map((id) => /* @__PURE__ */ react.default.createElement("option", {
		key: id,
		value: id
	}))));
}
//#endregion
//#region extensions/axioren-orchestrator/src/client/components/DiscussPanel.tsx
async function listDiscussions() {
	try {
		const res = await fetch("/axio-bridge/discussions", {
			cache: "no-store",
			credentials: "same-origin"
		});
		const body = await res.json().catch(() => null);
		return res.ok && body?.ok ? body.discussions ?? [] : [];
	} catch {
		return [];
	}
}
/**
* Discuss mode control: starts a bounded OpenCode + Claude Code discussion and shows its
* transcript and minutes. Approval never dispatches a goal by itself.
*/
function DiscussControls({ draft = "" }) {
	const [open, setOpen] = (0, react.useState)(false);
	const [topic, setTopic] = (0, react.useState)("");
	const [rounds, setRounds] = (0, react.useState)(2);
	const [busy, setBusy] = (0, react.useState)(false);
	const [error, setError] = (0, react.useState)(null);
	const [discussions, setDiscussions] = (0, react.useState)([]);
	const anchorRef = (0, react.useRef)(null);
	const refresh = (0, react.useCallback)(async () => {
		setDiscussions(await listDiscussions());
	}, []);
	(0, react.useEffect)(() => {
		if (!open) return void 0;
		refresh();
		const timer = setInterval(() => {
			refresh();
		}, 1500);
		return () => clearInterval(timer);
	}, [open, refresh]);
	const run = (0, react.useCallback)(async (command, payload, okMessage) => {
		setBusy(true);
		setError(null);
		try {
			const res = await commandApi.send(command, payload);
			const body = res.body;
			if (body?.ok !== true) {
				setError(body?.reason ?? body?.error ?? `Command failed (HTTP ${res.status})`);
				return false;
			}
			showToast("ok", okMessage);
			await refresh();
			return true;
		} catch (err) {
			setError(err instanceof Error ? err.message : String(err));
			return false;
		} finally {
			setBusy(false);
		}
	}, [refresh]);
	const start = async () => {
		const value = topic.trim();
		if (!value) return;
		if (await run("discuss.start", {
			topic: value,
			rounds
		}, "Discussion started")) setTopic("");
	};
	const latest = discussions[0] ?? null;
	return /* @__PURE__ */ react.default.createElement(react.default.Fragment, null, /* @__PURE__ */ react.default.createElement("button", {
		ref: anchorRef,
		type: "button",
		className: "ax-mode-seg-btn",
		"data-axio-discuss-toggle": "true",
		"data-active": open ? "true" : void 0,
		"aria-pressed": open,
		title: "Discuss between OpenCode and Claude Code before planning",
		onClick: () => setOpen((value) => !value)
	}, /* @__PURE__ */ react.default.createElement("span", null, "Discuss")), /* @__PURE__ */ react.default.createElement(PortalPopover, {
		open,
		anchorRef,
		onClose: () => setOpen(false),
		prefer: "top-start",
		width: 420
	}, /* @__PURE__ */ react.default.createElement("div", { className: "ax-pop-head" }, /* @__PURE__ */ react.default.createElement("span", { className: "ax-pop-title" }, "Discuss - OpenCode + Claude Code"), /* @__PURE__ */ react.default.createElement(AxButton, {
		label: busy ? "Working." : "Refresh",
		size: "sm",
		disabled: busy,
		onClick: () => {
			refresh();
		}
	})), /* @__PURE__ */ react.default.createElement("div", { className: "ax-pop-body ax-discuss-body" }, /* @__PURE__ */ react.default.createElement("label", {
		className: "ax-caption",
		htmlFor: "ax-discuss-topic"
	}, "Topic"), /* @__PURE__ */ react.default.createElement("textarea", {
		id: "ax-discuss-topic",
		className: "ax-discuss-input",
		rows: 2,
		placeholder: draft.trim() ? `Use composer text: ${draft.trim().slice(0, 80)}` : "What should OpenCode and Claude Code discuss?",
		value: topic,
		onChange: (event) => setTopic(event.target.value)
	}), /* @__PURE__ */ react.default.createElement("div", { className: "ax-discuss-row" }, /* @__PURE__ */ react.default.createElement("label", {
		className: "ax-caption",
		htmlFor: "ax-discuss-rounds"
	}, "Rounds (1-3)"), /* @__PURE__ */ react.default.createElement("select", {
		id: "ax-discuss-rounds",
		className: "ax-discuss-select",
		value: rounds,
		onChange: (event) => setRounds(Number(event.target.value))
	}, [
		1,
		2,
		3
	].map((value) => /* @__PURE__ */ react.default.createElement("option", {
		key: value,
		value
	}, value))), draft.trim() ? /* @__PURE__ */ react.default.createElement(AxButton, {
		label: "Use draft",
		size: "sm",
		onClick: () => setTopic(draft.trim())
	}) : null, /* @__PURE__ */ react.default.createElement(AxButton, {
		label: busy ? "Starting." : "Start discussion",
		size: "sm",
		variant: "primary",
		disabled: busy || !topic.trim(),
		onClick: () => {
			start();
		}
	})), error ? /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-discuss-error",
		role: "alert"
	}, error) : null, latest ? /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-discuss-card",
		"data-discuss-id": latest.discussId
	}, /* @__PURE__ */ react.default.createElement("div", { className: "ax-discuss-row" }, /* @__PURE__ */ react.default.createElement("strong", null, latest.topic), /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-pill",
		"data-tone": latest.status === "closed" ? "done" : latest.status === "running" ? "accent" : latest.status === "interrupted" || latest.status === "stopped" ? "warning" : "idle"
	}, latest.status), latest.approvedAt ? /* @__PURE__ */ react.default.createElement("span", { className: "ax-caption" }, "approved by ", latest.approvedBy ?? "supervisor") : null, /* @__PURE__ */ react.default.createElement("span", { style: { flex: 1 } }), latest.status === "running" ? /* @__PURE__ */ react.default.createElement(AxButton, {
		label: "Stop",
		size: "sm",
		disabled: busy,
		onClick: () => {
			run("discuss.stop", {
				discussId: latest.discussId,
				reason: "stopped by operator"
			}, "Discussion stopped");
		}
	}) : null, latest.status === "closed" && latest.minutes && !latest.approvedAt ? /* @__PURE__ */ react.default.createElement(AxButton, {
		label: "Approve minutes",
		size: "sm",
		variant: "primary",
		disabled: busy,
		onClick: () => {
			run("discuss.approve", { discussId: latest.discussId }, "Minutes approved - create a goal explicitly when ready");
		}
	}) : null), /* @__PURE__ */ react.default.createElement("div", { className: "ax-caption" }, `${latest.turns?.length ?? 0} turns - ${latest.tokensUsed ?? 0} tokens${latest.activeTurn ? ` - ${latest.activeTurn.participant} is answering` : ""}`), latest.turns?.map((turn) => /* @__PURE__ */ react.default.createElement("div", {
		key: turn.turnId,
		className: "ax-discuss-turn"
	}, /* @__PURE__ */ react.default.createElement("div", { className: "ax-caption" }, `${turn.participant}${turn.truncated ? " (truncated)" : ""}`), /* @__PURE__ */ react.default.createElement("div", { className: "ax-discuss-text" }, turn.text))), latest.rejections?.length ? latest.rejections.map((entry, index) => /* @__PURE__ */ react.default.createElement("div", {
		key: `${latest.discussId}-rej-${index}`,
		className: "ax-discuss-error",
		role: "status"
	}, `${entry.participant ?? "participant"}: ${entry.reason ?? "failed"}`)) : null, latest.error ? /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-discuss-error",
		role: "alert"
	}, latest.error) : null, latest.minutes ? /* @__PURE__ */ react.default.createElement("div", { className: "ax-discuss-minutes" }, /* @__PURE__ */ react.default.createElement("div", { className: "ax-caption" }, "Minutes - needs your approval"), latest.minutes.unparsed ? /* @__PURE__ */ react.default.createElement("pre", { className: "ax-discuss-text" }, latest.minutes.rawText ?? "") : /* @__PURE__ */ react.default.createElement(react.default.Fragment, null, /* @__PURE__ */ react.default.createElement("div", { className: "ax-discuss-decision" }, latest.minutes.decision), latest.minutes.options?.length ? /* @__PURE__ */ react.default.createElement("ul", null, latest.minutes.options.map((entry, index) => /* @__PURE__ */ react.default.createElement("li", { key: `${latest.discussId}-opt-${index}` }, entry.option, entry.reason ? ` - ${entry.reason}` : ""))) : null, latest.minutes.risks?.length ? /* @__PURE__ */ react.default.createElement("div", { className: "ax-caption" }, `Risks: ${latest.minutes.risks.join("; ")}`) : null, latest.minutes.openQuestions?.length ? /* @__PURE__ */ react.default.createElement("div", { className: "ax-caption" }, `Open questions: ${latest.minutes.openQuestions.join("; ")}`) : null)) : null) : /* @__PURE__ */ react.default.createElement("div", { className: "ax-caption" }, "No discussions yet. Both participants get read/write tools denied."), discussions.length > 1 ? /* @__PURE__ */ react.default.createElement("details", null, /* @__PURE__ */ react.default.createElement("summary", { className: "ax-caption" }, `Earlier discussions (${discussions.length - 1})`), discussions.slice(1).map((entry) => /* @__PURE__ */ react.default.createElement("div", {
		key: entry.discussId,
		className: "ax-caption"
	}, `${entry.topic} - ${entry.status}${entry.approvedAt ? " - approved" : ""}`))) : null)));
}
//#endregion
//#region extensions/axioren-orchestrator/src/client/components/ComposerControls.tsx
/**
* Single-Composer Unified Mode Controls (`conversation.input.left`):
* Sits cleanly inside DSH's native `InputBar` bottom row on ONE single line.
* Shows segmented `[Direct | Swarm]` switcher, and when Swarm is active, a single
* consolidated `Swarm Config` popover holding Leader, Worker Pool, Worktree, Target Engine, and Plan Preview.
*/
function OrchestrateToolbarControls({ sessionId, useSessions, useInput }) {
	(0, react.useEffect)(() => {
		ensureAxioStyles();
	}, []);
	const state = useStoreValue(sessionModeStore, (s) => s);
	const snap = useStoreValue(orchestration, (s) => s);
	const catalog = useModelsCatalog();
	const [planning, setPlanning] = (0, react.useState)(false);
	const [cfgOpen, setCfgOpen] = (0, react.useState)(false);
	const [cfgTab, setCfgTab] = (0, react.useState)("env");
	const [query, setQuery] = (0, react.useState)("");
	const cfgAnchorRef = (0, react.useRef)(null);
	const [modelOpen, setModelOpen] = (0, react.useState)(false);
	const [modelQuery, setModelQuery] = (0, react.useState)("");
	const modelAnchorRef = (0, react.useRef)(null);
	const isOn = Boolean(sessionId && state.orchestrateBySession[sessionId]);
	const sessionCwd = typeof useSessions === "function" ? useSessions((s) => sessionId ? s.byId?.[sessionId]?.cwd ?? null : null) : null;
	const draft = typeof useInput === "function" ? useInput((s) => s?.draft ?? "") ?? "" : "";
	(0, react.useEffect)(() => {
		if (sessionId) recordSessionCwd(sessionId, sessionCwd);
	}, [sessionId, sessionCwd]);
	(0, react.useEffect)(() => {
		if (typeof document === "undefined") return void 0;
		document.documentElement.dataset.axioMode = isOn ? "swarm" : "direct";
		return () => {
			if (document.documentElement.dataset.axioMode === "swarm") document.documentElement.dataset.axioMode = "direct";
		};
	}, [isOn]);
	const effectiveLeader = state.leaderModel ?? catalog.defaultModel ?? catalog.models[0]?.id ?? null;
	const activeCount = (0, react.useMemo)(() => filterGoalsForWorkspace(snap.data?.views?.board?.goals, sessionCwd), [snap.data, sessionCwd]).reduce((sum, g) => sum + (g.tasks ?? []).filter((t) => t.status === "running" || t.status === "verifying").length, 0);
	const handlePlan = async () => {
		if (!sessionId || !draft.trim() || planning) return;
		setPlanning(true);
		setSessionInlineError(sessionId, null);
		try {
			const targetApp = state.targetApp === "native" ? null : state.targetApp;
			const pool = workerPoolForDispatch(state.workerPool, effectiveLeader, targetApp);
			const res = await fetch("/axio-bridge/plan", {
				method: "POST",
				cache: "no-store",
				credentials: "same-origin",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({
					text: draft.trim(),
					cwd: sessionCwd,
					plannerModel: effectiveLeader,
					plannerFallback: targetApp ? `byoa:${targetApp}` : null,
					models: pool,
					maxParts: Math.max(4, pool.length + 1)
				})
			});
			const body = await res.json().catch(() => null);
			if (!res.ok || body?.ok !== true || !body.plan) setSessionInlineError(sessionId, body?.error ?? `Plan failed (HTTP ${res.status})`);
			else {
				setSessionPlan(sessionId, body.plan);
				setCfgOpen(false);
			}
		} catch (error) {
			setSessionInlineError(sessionId, error instanceof Error ? error.message : String(error));
		} finally {
			setPlanning(false);
		}
	};
	const leaderLabel = effectiveLeader ? effectiveLeader.startsWith("byoa:") ? `CLI:${effectiveLeader.slice(5)}` : shortModelName(effectiveLeader) : "Auto";
	const poolLabel = state.workerPool.length > 0 ? `${state.workerPool.length} models` : state.workspaceMode;
	const groups = catalog.groups ?? [];
	const byoaAgents = catalog.byoaAgents ?? [];
	const poolSet = new Set(state.workerPool);
	const togglePoolItem = (id) => {
		const next = new Set(poolSet);
		if (next.has(id)) next.delete(id);
		else next.add(id);
		setOrchestratePrefs({ workerPool: [...next] });
	};
	const q = query.trim().toLowerCase();
	const filteredGroups = groups.map((g) => ({
		...g,
		models: (g.models ?? []).filter((m) => !q || (m.name ?? m.id).toLowerCase().includes(q) || m.id.toLowerCase().includes(q))
	})).filter((g) => g.models.length > 0);
	const filteredByoa = byoaAgents.filter((a) => !q || (a.displayName ?? a.id).toLowerCase().includes(q) || a.id.toLowerCase().includes(q));
	const allReadyModelIds = (catalog.models ?? []).filter((m) => m.available !== false).map((m) => m.id);
	const readyByoaIds = byoaAgents.filter((a) => a.available).map((a) => `byoa:${a.id}`);
	return /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-toolbar-inline",
		"data-axio-inline-toolbar": "true"
	}, /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-mode-seg",
		role: "group",
		"aria-label": "Execution mode",
		"data-axio-mode-segment": "true"
	}, /* @__PURE__ */ react.default.createElement("button", {
		type: "button",
		className: "ax-mode-seg-btn",
		"data-axio-mode-direct": "true",
		"data-active": !isOn ? "true" : void 0,
		"aria-pressed": !isOn,
		title: "Direct single-agent chat turn",
		onClick: () => {
			if (sessionId) setSessionOrchestrate(sessionId, false);
			setCfgOpen(false);
		}
	}, /* @__PURE__ */ react.default.createElement("span", null, "Direct")), /* @__PURE__ */ react.default.createElement("button", {
		type: "button",
		className: "ax-mode-seg-btn",
		"data-axio-orchestrate-toggle": "true",
		"data-active": isOn ? "true" : void 0,
		"aria-pressed": isOn,
		title: "Swarm multi-agent orchestration with isolated worktrees",
		onClick: () => {
			if (sessionId) setSessionOrchestrate(sessionId, true);
		}
	}, /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-dot",
		"data-kind": activeCount > 0 ? "ongoing" : isOn ? "done" : "idle"
	}), /* @__PURE__ */ react.default.createElement("span", null, "Swarm"), activeCount > 0 ? /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-pill",
		"data-tone": "accent"
	}, String(activeCount)) : null), /* @__PURE__ */ react.default.createElement(DiscussControls, { draft })), isOn ? /* @__PURE__ */ react.default.createElement(react.default.Fragment, null, /* @__PURE__ */ react.default.createElement("button", {
		ref: modelAnchorRef,
		type: "button",
		className: "ax-pill-btn",
		"data-axio-model-picker": "true",
		"data-active": modelOpen ? "true" : void 0,
		title: "Pick the swarm leader model from the provider catalog",
		onClick: () => {
			setModelQuery("");
			setModelOpen((v) => !v);
		}
	}, /* @__PURE__ */ react.default.createElement("span", { className: "ax-caption" }, "Model"), /* @__PURE__ */ react.default.createElement("span", null, effectiveLeader ? shortModelName(effectiveLeader) : "Auto"), /* @__PURE__ */ react.default.createElement("span", { className: "ax-caption" }, "▾")), /* @__PURE__ */ react.default.createElement(PortalPopover, {
		open: modelOpen,
		anchorRef: modelAnchorRef,
		onClose: () => setModelOpen(false),
		prefer: "bottom-start",
		width: 320
	}, /* @__PURE__ */ react.default.createElement("div", { className: "ax-pop-head" }, /* @__PURE__ */ react.default.createElement("span", { className: "ax-pop-title" }, "Pick model")), /* @__PURE__ */ react.default.createElement("div", { className: "ax-popover-search" }, /* @__PURE__ */ react.default.createElement("input", {
		type: "text",
		placeholder: "Search provider models…",
		value: modelQuery,
		onChange: (e) => setModelQuery(e.target.value)
	})), /* @__PURE__ */ react.default.createElement("div", { className: "ax-popover-body" }, (() => {
		const mq = modelQuery.trim().toLowerCase();
		const sections = (catalog.groups ?? []).map((g) => ({
			...g,
			models: (g.models ?? []).filter((m) => !mq || (m.name ?? m.id).toLowerCase().includes(mq) || m.id.toLowerCase().includes(mq))
		})).filter((g) => g.models.length > 0);
		if (sections.length === 0) return /* @__PURE__ */ react.default.createElement("div", {
			className: "ax-caption",
			style: { padding: "6px 10px" }
		}, "No provider models yet — configure the NIM key (AXIO_NIM_KEY / NENE_KEY_NVIDIA) or a host catalog.");
		return sections.map((g) => /* @__PURE__ */ react.default.createElement(react.default.Fragment, { key: `pick:${g.id}` }, /* @__PURE__ */ react.default.createElement("div", { className: "ax-popover-sec" }, g.name ?? g.id), g.models.map((m) => /* @__PURE__ */ react.default.createElement("button", {
			key: `pick:${g.id}:${m.id}`,
			type: "button",
			className: "ax-pop-item",
			"aria-selected": effectiveLeader === m.id ? "true" : "false",
			onClick: () => {
				setOrchestratePrefs({ leaderModel: m.id });
				setModelOpen(false);
			}
		}, /* @__PURE__ */ react.default.createElement("div", { style: { minWidth: 0 } }, /* @__PURE__ */ react.default.createElement("div", null, `${effectiveLeader === m.id ? "✓ " : ""}${m.name ?? m.id}`), /* @__PURE__ */ react.default.createElement("div", { className: "ax-pop-sub" }, m.role ?? m.providerName ?? m.id))))));
	})())), /* @__PURE__ */ react.default.createElement("button", {
		ref: cfgAnchorRef,
		type: "button",
		className: "ax-pill-btn ax-swarm-cfg-btn",
		"data-axio-swarm-config": "true",
		"data-active": cfgOpen ? "true" : void 0,
		title: "Configure Swarm Leader, Worker Pool, Worktree Mode, CLI Engine, and Plan Preview",
		onClick: () => setCfgOpen((v) => !v)
	}, /* @__PURE__ */ react.default.createElement(PoolIcon, { size: 12 }), /* @__PURE__ */ react.default.createElement("span", { className: "ax-swarm-cfg-label" }, `${state.targetApp === "native" ? leaderLabel : EX_SHORT_NAME[state.targetApp] ?? state.targetApp} · ${poolLabel}`), /* @__PURE__ */ react.default.createElement("span", { className: "ax-caption" }, "▾")), /* @__PURE__ */ react.default.createElement(PortalPopover, {
		open: cfgOpen,
		anchorRef: cfgAnchorRef,
		onClose: () => setCfgOpen(false),
		prefer: "top-start",
		width: 360
	}, /* @__PURE__ */ react.default.createElement("div", { className: "ax-pop-head" }, /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-seg",
		role: "tablist",
		"aria-label": "Swarm configuration tabs"
	}, /* @__PURE__ */ react.default.createElement("button", {
		type: "button",
		role: "tab",
		"aria-selected": cfgTab === "env" ? "true" : "false",
		onClick: () => setCfgTab("env")
	}, "Swarm"), /* @__PURE__ */ react.default.createElement("button", {
		type: "button",
		role: "tab",
		"aria-selected": cfgTab === "leader" ? "true" : "false",
		onClick: () => {
			setQuery("");
			setCfgTab("leader");
		}
	}, "Leader"), /* @__PURE__ */ react.default.createElement("button", {
		type: "button",
		role: "tab",
		"aria-selected": cfgTab === "pool" ? "true" : "false",
		onClick: () => {
			setQuery("");
			setCfgTab("pool");
		}
	}, "Pool")), /* @__PURE__ */ react.default.createElement(AxButton, {
		label: planning ? "Planning…" : "Preview Plan",
		size: "sm",
		variant: "primary",
		disabled: !draft.trim() || planning,
		onClick: () => {
			handlePlan();
		},
		attributes: { "data-axio-plan-preview": "true" }
	})), cfgTab === "env" ? /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-pop-body",
		style: {
			display: "flex",
			flexDirection: "column",
			gap: 10
		}
	}, /* @__PURE__ */ react.default.createElement("div", { style: {
		display: "flex",
		flexDirection: "column",
		gap: 4
	} }, /* @__PURE__ */ react.default.createElement("span", { className: "ax-caption" }, "Models & Delegation"), /* @__PURE__ */ react.default.createElement("div", { style: {
		display: "flex",
		gap: 6
	} }, /* @__PURE__ */ react.default.createElement(AxButton, {
		label: `Leader: ${leaderLabel}`,
		size: "sm",
		onClick: () => {
			setQuery("");
			setCfgTab("leader");
		},
		attributes: {
			"data-axio-leader-trigger": "true",
			style: {
				flex: "1 1 0",
				justifyContent: "space-between"
			}
		}
	}), /* @__PURE__ */ react.default.createElement(AxButton, {
		label: `Pool: ${state.workerPool.length > 0 ? state.workerPool.length : "Auto"}`,
		size: "sm",
		onClick: () => {
			setQuery("");
			setCfgTab("pool");
		},
		attributes: {
			"data-axio-pool-trigger": "true",
			style: {
				flex: "1 1 0",
				justifyContent: "space-between"
			}
		}
	}))), /* @__PURE__ */ react.default.createElement("div", { style: {
		display: "flex",
		flexDirection: "column",
		gap: 4
	} }, /* @__PURE__ */ react.default.createElement("span", { className: "ax-caption" }, "Workspace Isolation (Worktree)"), /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-seg",
		style: { width: "100%" }
	}, [
		"auto",
		"worktree",
		"shared"
	].map((m) => /* @__PURE__ */ react.default.createElement("button", {
		key: m,
		type: "button",
		role: "radio",
		"aria-checked": state.workspaceMode === m ? "true" : "false",
		"aria-selected": state.workspaceMode === m ? "true" : "false",
		style: {
			flex: "1 1 0",
			textTransform: "capitalize"
		},
		onClick: () => setOrchestratePrefs({ workspaceMode: m }),
		"data-axio-worktree-cycle": m === "auto" ? "true" : void 0
	}, m)))), /* @__PURE__ */ react.default.createElement("div", { style: {
		display: "flex",
		flexDirection: "column",
		gap: 4
	} }, /* @__PURE__ */ react.default.createElement("span", { className: "ax-caption" }, "Target CLI Engine"), /* @__PURE__ */ react.default.createElement("div", { style: {
		display: "flex",
		flexWrap: "wrap",
		gap: 5
	} }, /* @__PURE__ */ react.default.createElement(AxButton, {
		label: "AXIOREN Native",
		size: "sm",
		active: state.targetApp === "native",
		onClick: () => setOrchestratePrefs({ targetApp: "native" })
	}), byoaAgents.map((a) => /* @__PURE__ */ react.default.createElement(AxButton, {
		key: a.id,
		label: `${a.displayName ?? a.id}${a.available ? "" : " (off)"}`,
		size: "sm",
		active: state.targetApp === a.id,
		disabled: !a.available,
		onClick: () => setOrchestratePrefs({ targetApp: a.id })
	})))), /* @__PURE__ */ react.default.createElement(ModelCooldowns, null), /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-caption",
		style: {
			display: "flex",
			alignItems: "center",
			gap: 6,
			paddingTop: 2
		}
	}, /* @__PURE__ */ react.default.createElement(PlanIcon, { size: 12 }), /* @__PURE__ */ react.default.createElement("span", null, draft.trim() ? "Press Enter to dispatch Swarm, or Preview Plan first." : "Type a task in composer to unlock Preview Plan."))) : /* @__PURE__ */ react.default.createElement(react.default.Fragment, null, /* @__PURE__ */ react.default.createElement("div", { className: "ax-popover-search" }, /* @__PURE__ */ react.default.createElement("input", {
		type: "text",
		placeholder: cfgTab === "leader" ? "Search Leader model or custom ID…" : "Filter worker models or add custom ID…",
		value: query,
		onChange: (e) => setQuery(e.target.value),
		onKeyDown: (e) => {
			if (e.key === "Enter" && query.trim()) {
				e.preventDefault();
				if (cfgTab === "leader") {
					setOrchestratePrefs({ leaderModel: query.trim() });
					setQuery("");
					setCfgTab("env");
				} else {
					togglePoolItem(query.trim());
					setQuery("");
				}
			}
		}
	})), cfgTab === "pool" ? /* @__PURE__ */ react.default.createElement("div", { style: {
		display: "flex",
		gap: 6,
		padding: "6px 10px",
		borderBottom: `1px solid ${AXIO_CONSTANTS.BORDER}`
	} }, /* @__PURE__ */ react.default.createElement(AxButton, {
		label: "Use All Ready",
		size: "sm",
		variant: "ghost",
		disabled: allReadyModelIds.length + readyByoaIds.length === 0,
		onClick: () => setOrchestratePrefs({ workerPool: [...new Set([...allReadyModelIds.slice(0, 4), ...readyByoaIds])] })
	}), /* @__PURE__ */ react.default.createElement(AxButton, {
		label: "Clear Pool",
		size: "sm",
		variant: "ghost",
		disabled: poolSet.size === 0,
		onClick: () => setOrchestratePrefs({ workerPool: [] })
	})) : null, /* @__PURE__ */ react.default.createElement("div", { className: "ax-popover-body" }, filteredGroups.map((g) => /* @__PURE__ */ react.default.createElement(react.default.Fragment, { key: g.id }, /* @__PURE__ */ react.default.createElement("div", { className: "ax-popover-sec" }, g.name ?? g.id), g.models.map((m) => {
		const selected = cfgTab === "leader" ? effectiveLeader === m.id : poolSet.has(m.id);
		return /* @__PURE__ */ react.default.createElement("button", {
			key: `${g.id}:${m.id}`,
			type: "button",
			className: "ax-pop-item",
			"aria-selected": selected ? "true" : "false",
			onClick: () => {
				if (cfgTab === "leader") {
					setOrchestratePrefs({ leaderModel: m.id });
					setCfgTab("env");
				} else togglePoolItem(m.id);
			}
		}, /* @__PURE__ */ react.default.createElement("div", { style: { minWidth: 0 } }, /* @__PURE__ */ react.default.createElement("div", null, `${selected ? cfgTab === "leader" ? "✓ " : "☑ " : cfgTab === "pool" ? "☐ " : ""}${m.name ?? m.id}`), /* @__PURE__ */ react.default.createElement("div", { className: "ax-pop-sub" }, m.description ?? m.id)));
	}))), filteredByoa.length > 0 ? /* @__PURE__ */ react.default.createElement(react.default.Fragment, { key: "byoa" }, /* @__PURE__ */ react.default.createElement("div", { className: "ax-popover-sec" }, "BYOA CLI Agents"), filteredByoa.map((a) => {
		const bid = `byoa:${a.id}`;
		const selected = cfgTab === "leader" ? effectiveLeader === bid : poolSet.has(bid);
		return /* @__PURE__ */ react.default.createElement("button", {
			key: bid,
			type: "button",
			className: "ax-pop-item",
			disabled: !a.available,
			"aria-selected": selected ? "true" : "false",
			title: !a.available ? `${a.displayName ?? a.id} CLI is not installed on PATH` : void 0,
			style: !a.available ? {
				opacity: .5,
				cursor: "not-allowed"
			} : void 0,
			onClick: () => {
				if (!a.available) return;
				if (cfgTab === "leader") {
					setOrchestratePrefs({ leaderModel: bid });
					setCfgTab("env");
				} else togglePoolItem(bid);
			}
		}, /* @__PURE__ */ react.default.createElement("div", null, /* @__PURE__ */ react.default.createElement("div", null, `${selected ? "✓ " : ""}${a.displayName ?? a.id}`), /* @__PURE__ */ react.default.createElement("div", { className: "ax-pop-sub" }, a.detail ?? a.id)), /* @__PURE__ */ react.default.createElement("span", {
			className: "ax-pill",
			"data-tone": a.available ? "ok" : "warn"
		}, a.available ? "CLI ready" : "Missing"));
	})) : null)))) : null);
}
const NEEDS_ATTENTION = new Set([
	"blocked",
	"failed",
	"merge_conflict",
	"interrupted"
]);
/** One row per worker; a worker that needs the operator also says why. */
function MissionTaskRows({ tasks }) {
	return /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-dock-workers",
		"data-scroll": "true"
	}, tasks.map((t) => /* @__PURE__ */ react.default.createElement("div", {
		key: t.taskId,
		className: "ax-dock-worker-row"
	}, /* @__PURE__ */ react.default.createElement("span", { className: "ax-mission-name" }, /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-dot",
		"data-kind": DOT_KIND[displayStatus(t)] ?? "idle",
		"aria-hidden": "true"
	}), /* @__PURE__ */ react.default.createElement("span", { title: t.name ?? t.taskId }, t.name ?? t.taskId)), /* @__PURE__ */ react.default.createElement("div", { className: "ax-worker-meta" }, /* @__PURE__ */ react.default.createElement("span", { className: "ax-caption ax-mono" }, resolveTaskModelOrExecutor(t)), /* @__PURE__ */ react.default.createElement("span", { "data-tone": STATUS_TONE[displayStatus(t)] ?? "muted" }, STATUS_LABEL[displayStatus(t)] ?? displayStatus(t))), t.statusReason && NEEDS_ATTENTION.has(t.status) ? /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-caption ax-mission-reason",
		title: t.statusReason
	}, t.statusReason) : null)));
}
/**
* Stop every worker of one mission that the command plane still reports as stoppable. The fence names the
* exact attempt. A state version is the head of the whole journal, so the first stop would void the rest.
*/
async function stopRunningTasks(tasks) {
	const surface = await commandApi.surface();
	if (!surface.available) {
		showToast("bad", `Stop failed: ${surface.reason ?? "command plane unavailable"}`);
		return;
	}
	const stoppable = surface.stoppable.filter((item) => tasks.some((t) => t.taskId === item.taskId));
	if (stoppable.length === 0) showToast("warn", "No worker is running; the checks finish on their own");
	for (const item of stoppable) {
		const res = await commandApi.send("worker.stop", {
			taskId: item.taskId,
			expectedFence: item.expectedFence
		});
		if (!res.body?.ok) showToast("bad", res.body?.reason ?? res.body?.error ?? "Stop failed");
	}
	orchestration.refresh();
}
/**
* Compact header mission pill + popover (`conversation.session.header.actions`).
* Keeps the Direct Chat composer clean by placing Leader & worker status in the top session header.
*/
function HeaderMissionPill({ sessionId, openGraphTab, onOpenIde }) {
	const [open, setOpen] = (0, react.useState)(false);
	const anchorRef = (0, react.useRef)(null);
	const snap = useStoreValue(orchestration, (s) => s);
	const leaderModel = useStoreValue(sessionModeStore, (s) => s.leaderModel);
	const catalog = useModelsCatalog();
	const effectiveLeader = leaderModel ?? catalog.defaultModel ?? catalog.models[0]?.id ?? null;
	const goals = snap.data?.views?.board?.goals ?? [];
	const latestGoal = sessionId ? goals.findLast?.((g) => g.sessionId === sessionId) ?? null : goals.at(-1) ?? null;
	const tasks = latestGoal?.tasks ?? [];
	if (!latestGoal || tasks.length === 0) return null;
	const runningTasks = tasks.filter((t) => t.status === "running" || t.status === "verifying");
	const doneTasks = tasks.filter((t) => t.status === "done");
	const blockedTasks = tasks.filter((t) => t.status === "blocked" || t.status === "merge_conflict" || t.status === "failed");
	const dotKind = runningTasks.length > 0 ? "ongoing" : blockedTasks.length > 0 ? "error" : "done";
	return /* @__PURE__ */ react.default.createElement(react.default.Fragment, null, /* @__PURE__ */ react.default.createElement("button", {
		ref: anchorRef,
		type: "button",
		className: "ax-pill-btn",
		"data-axio-header-mission-pill": "true",
		"data-active": open ? "true" : void 0,
		onClick: () => setOpen((v) => !v),
		title: `Leader: ${shortModelName(latestGoal.plannerModel ?? effectiveLeader)} · ${doneTasks.length}/${tasks.length} done`
	}, /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-dot",
		"data-kind": dotKind
	}), /* @__PURE__ */ react.default.createElement("span", null, `Leader · ${doneTasks.length}/${tasks.length}`), /* @__PURE__ */ react.default.createElement("span", { className: "ax-caption" }, "▾")), /* @__PURE__ */ react.default.createElement(PortalPopover, {
		open,
		anchorRef,
		onClose: () => setOpen(false),
		prefer: "bottom-end",
		width: 360
	}, /* @__PURE__ */ react.default.createElement("div", { className: "ax-pop-head" }, /* @__PURE__ */ react.default.createElement("div", { style: {
		display: "inline-flex",
		alignItems: "center",
		gap: 6,
		minWidth: 0
	} }, /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-dot",
		"data-kind": dotKind
	}), /* @__PURE__ */ react.default.createElement("span", { className: "ax-pop-title" }, `Leader: ${shortModelName(latestGoal.plannerModel ?? effectiveLeader)}`)), /* @__PURE__ */ react.default.createElement("div", { style: {
		display: "inline-flex",
		alignItems: "center",
		gap: 4
	} }, /* @__PURE__ */ react.default.createElement(AxButton, {
		label: "Graph",
		size: "sm",
		onClick: () => {
			setOpen(false);
			openGraphTab?.(sessionId);
		}
	}), onOpenIde ? /* @__PURE__ */ react.default.createElement(AxButton, {
		label: "IDE",
		size: "sm",
		onClick: () => {
			setOpen(false);
			onOpenIde();
		}
	}) : null, runningTasks.length > 0 ? /* @__PURE__ */ react.default.createElement(AxButton, {
		label: "Stop",
		size: "sm",
		onClick: () => {
			stopRunningTasks(tasks);
		}
	}) : null)), /* @__PURE__ */ react.default.createElement("div", { className: "ax-pop-body" }, tasks.length > 0 ? /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-seg-bar",
		style: { marginBottom: 8 },
		"aria-hidden": "true"
	}, doneTasks.length > 0 ? /* @__PURE__ */ react.default.createElement("span", {
		"data-kind": "ok",
		style: { width: `${doneTasks.length / tasks.length * 100}%` }
	}) : null, runningTasks.length > 0 ? /* @__PURE__ */ react.default.createElement("span", {
		"data-kind": "ongoing",
		style: { width: `${runningTasks.length / tasks.length * 100}%` }
	}) : null, blockedTasks.length > 0 ? /* @__PURE__ */ react.default.createElement("span", {
		"data-kind": "bad",
		style: { width: `${blockedTasks.length / tasks.length * 100}%` }
	}) : null) : null, /* @__PURE__ */ react.default.createElement(MissionTaskRows, { tasks }), /* @__PURE__ */ react.default.createElement(ModelCooldowns, null))));
}
/**
* Compact Mode & Preset switcher in Session header (`conversation.session.header.actions`).
* Lets users switch to a new session for Standard/PTC/Minimal/Creator presets, toggle Direct/Swarm, or open Right Inspector.
*/
function HeaderModeSwitcher({ sessionId, onNewSession, openGraphTab }) {
	const [open, setOpen] = (0, react.useState)(false);
	const anchorRef = (0, react.useRef)(null);
	const orchestrateOn = useStoreValue(sessionModeStore, (s) => Boolean(sessionId && s.orchestrateBySession[sessionId]));
	return /* @__PURE__ */ react.default.createElement(react.default.Fragment, null, /* @__PURE__ */ react.default.createElement("button", {
		ref: anchorRef,
		type: "button",
		className: "ax-pill-btn",
		"data-axio-mode-switcher": "true",
		"data-active": open ? "true" : void 0,
		onClick: () => setOpen((v) => !v),
		title: "Switch Agent preset (via New Session), toggle Direct/Swarm, or open Inspector"
	}, /* @__PURE__ */ react.default.createElement("span", null, orchestrateOn ? "Swarm" : "Direct"), /* @__PURE__ */ react.default.createElement("span", { className: "ax-caption" }, "▾")), /* @__PURE__ */ react.default.createElement(PortalPopover, {
		open,
		anchorRef,
		onClose: () => setOpen(false),
		prefer: "bottom-end",
		width: 295
	}, /* @__PURE__ */ react.default.createElement("div", { className: "ax-pop-head" }, /* @__PURE__ */ react.default.createElement("span", { className: "ax-pop-title" }, "Mode & Inspector")), /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-pop-body",
		style: {
			display: "flex",
			flexDirection: "column",
			gap: 8
		}
	}, /* @__PURE__ */ react.default.createElement("div", { className: "ax-caption" }, "Agent presets (Standard / PTC / Minimal / Creator) are chosen on New Session."), /* @__PURE__ */ react.default.createElement("div", { style: {
		display: "flex",
		flexDirection: "column",
		gap: 6
	} }, /* @__PURE__ */ react.default.createElement(AxButton, {
		label: "New Session (Switch Preset)",
		variant: "primary",
		onClick: () => {
			setOpen(false);
			onNewSession?.();
		},
		attributes: { "data-axio-mode-new-session": "true" }
	}), sessionId ? /* @__PURE__ */ react.default.createElement(AxButton, {
		label: orchestrateOn ? "Switch to Direct (1-Agent)" : "Switch to Swarm (Multi-Agent)",
		active: orchestrateOn,
		onClick: () => {
			toggleSessionOrchestrate(sessionId);
			setOpen(false);
		},
		attributes: { "data-axio-mode-toggle-orch": "true" }
	}) : null, openGraphTab ? /* @__PURE__ */ react.default.createElement(AxButton, {
		label: "Open Inspector (Graph / Swarm / Diff)",
		onClick: () => {
			setOpen(false);
			openGraphTab(sessionId);
		},
		attributes: { "data-axio-mode-open-inspector": "true" }
	}) : null))));
}
/**
* Plan preview, dispatch error and mission progress above the composer (`conversation.input.dock`).
* Only Swarm mode shows it: a swarm goal adds no chat message, so without the progress card the main
* pane looked empty while workers ran. Direct chat keeps the header pill alone.
*/
function ActiveMissionStrip({ sessionId, useSessions, useInput, inputActions, openGraphTab }) {
	(0, react.useEffect)(() => {
		ensureAxioStyles();
		orchestration.start();
		return () => orchestration.stop();
	}, []);
	const state = useStoreValue(sessionModeStore, (s) => s);
	const catalog = useModelsCatalog();
	const sessionCwd = typeof useSessions === "function" ? useSessions((s) => sessionId ? s.byId?.[sessionId]?.cwd ?? null : null) : null;
	const draft = typeof useInput === "function" ? useInput((s) => s?.draft ?? "") ?? "" : "";
	const planned = sessionId ? state.planBySession[sessionId] ?? null : null;
	const inlineError = sessionId ? state.inlineErrorBySession[sessionId] ?? null : null;
	const submitting = Boolean(sessionId && state.submittingBySession[sessionId]);
	const goals = useStoreValue(orchestration, (s) => s.data?.views?.board?.goals) ?? [];
	const mission = sessionId ? goals.findLast((g) => g.sessionId === sessionId) ?? null : null;
	const missionTasks = mission?.tasks ?? [];
	const effectiveLeader = state.leaderModel ?? catalog.defaultModel ?? catalog.models[0]?.id ?? null;
	if (!sessionId || !state.orchestrateBySession[sessionId]) return null;
	if (!submitting && !planned && !inlineError && missionTasks.length === 0) return null;
	return /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-dock-wrap",
		"data-axio-active-strip": "true"
	}, submitting ? /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-dock-card",
		"data-axio-submitting": "true"
	}, /* @__PURE__ */ react.default.createElement("div", { className: "ax-dock-head" }, /* @__PURE__ */ react.default.createElement("div", { className: "ax-dock-title" }, /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-dot",
		"data-kind": "ongoing"
	}), /* @__PURE__ */ react.default.createElement("span", { className: "ax-dock-title-text" }, state.targetApp && state.targetApp !== "native" ? `Starting ${EX_SHORT_NAME[state.targetApp] ?? state.targetApp} CLI…` : `Decomposing DAG & starting Swarm (${shortModelName(effectiveLeader)})…`)), /* @__PURE__ */ react.default.createElement("span", { className: "ax-caption" }, state.targetApp && state.targetApp !== "native" ? "Dispatching" : "Planning")), /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-progress-bar",
		"aria-hidden": "true"
	}, /* @__PURE__ */ react.default.createElement("span", null))) : null, missionTasks.length > 0 && !submitting && !planned ? /* @__PURE__ */ react.default.createElement("section", {
		className: "ax-dock-card",
		"data-axio-mission-card": "true",
		"aria-label": "Mission progress"
	}, /* @__PURE__ */ react.default.createElement("div", { className: "ax-dock-head" }, /* @__PURE__ */ react.default.createElement("div", { className: "ax-dock-title" }, /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-dock-title-text",
		title: mission?.text
	}, mission?.text ?? mission?.goalId)), /* @__PURE__ */ react.default.createElement("div", { className: "ax-dock-actions" }, /* @__PURE__ */ react.default.createElement("span", { className: "ax-caption" }, `${missionTasks.filter((t) => t.status === "done").length}/${missionTasks.length} done`), missionTasks.some((t) => t.status === "running") ? /* @__PURE__ */ react.default.createElement(AxButton, {
		label: "Stop",
		size: "sm",
		onClick: () => {
			stopRunningTasks(missionTasks);
		}
	}) : null, /* @__PURE__ */ react.default.createElement(AxButton, {
		label: "Inspector",
		size: "sm",
		onClick: () => openGraphTab?.(sessionId)
	}))), /* @__PURE__ */ react.default.createElement(MissionTaskRows, { tasks: missionTasks }), /* @__PURE__ */ react.default.createElement(ModelCooldowns, null)) : null, planned?.parts?.length ? /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-dock-card",
		"data-axio-plan-card": "true"
	}, /* @__PURE__ */ react.default.createElement("div", { className: "ax-dock-head" }, /* @__PURE__ */ react.default.createElement("span", { className: "ax-caption" }, `DAG Preview (${planned.parts.length} steps · ${shortModelName(planned.plannerModel)}) — press Enter or ↑ in chat to run`), /* @__PURE__ */ react.default.createElement("div", { className: "ax-dock-actions" }, /* @__PURE__ */ react.default.createElement(AxButton, {
		label: submitting ? "Starting…" : "Dispatch Now",
		size: "sm",
		variant: "primary",
		disabled: submitting || !sessionId,
		onClick: () => {
			if (!sessionId) return;
			dispatchGoalFromSession({
				sessionId,
				text: draft.trim() || planned.text,
				cwdOverride: sessionCwd,
				openGraphTab
			}).then((r) => {
				if (r.ok) inputActions?.setDraft?.("");
			});
		}
	}), /* @__PURE__ */ react.default.createElement(AxButton, {
		label: "✕",
		size: "sm",
		variant: "ghost",
		onClick: () => sessionId && setSessionPlan(sessionId, null)
	}))), /* @__PURE__ */ react.default.createElement("div", { className: "ax-dock-workers" }, planned.parts.map((p, idx) => {
		const targetHint = p.spec?.writes?.length ? p.spec.writes.slice(0, 2).map((w) => w.path).join(", ") : null;
		const depHint = p.dependsOn?.length ? `after ${p.dependsOn.join(", ")}` : null;
		return /* @__PURE__ */ react.default.createElement("div", {
			key: p.name ?? idx,
			className: "ax-dock-worker-row"
		}, /* @__PURE__ */ react.default.createElement("div", { style: {
			display: "flex",
			flexDirection: "column",
			gap: 1,
			minWidth: 0
		} }, /* @__PURE__ */ react.default.createElement("span", { style: {
			overflow: "hidden",
			textOverflow: "ellipsis",
			whiteSpace: "nowrap"
		} }, `${idx + 1}. ${p.title ?? p.name}`), targetHint || depHint ? /* @__PURE__ */ react.default.createElement("span", {
			className: "ax-caption ax-mono",
			style: {
				fontSize: 11,
				overflow: "hidden",
				textOverflow: "ellipsis",
				whiteSpace: "nowrap"
			}
		}, [targetHint, depHint].filter(Boolean).join(" · ")) : null), /* @__PURE__ */ react.default.createElement(PlanPartAssignment, {
			part: p,
			listId: `axio-dock-models-${idx}`,
			targetApp: state.targetApp,
			catalog,
			disabled: submitting,
			onAssign: (next) => assignSessionPlanPart(sessionId, idx, next)
		}));
	}))) : null, inlineError ? /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-dock-card",
		"data-axio-inline-error": "true"
	}, /* @__PURE__ */ react.default.createElement("div", { className: "ax-dock-head" }, /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-caption",
		"data-tone": "bad"
	}, inlineError), /* @__PURE__ */ react.default.createElement("div", { className: "ax-dock-actions" }, sessionId && draft.trim() ? /* @__PURE__ */ react.default.createElement(AxButton, {
		label: "Retry",
		size: "sm",
		onClick: () => {
			dispatchGoalFromSession({
				sessionId,
				text: draft,
				cwdOverride: sessionCwd,
				openGraphTab
			}).then((r) => {
				if (r.ok) inputActions?.setDraft?.("");
			});
		}
	}) : null, /* @__PURE__ */ react.default.createElement(AxButton, {
		label: "✕",
		size: "sm",
		variant: "ghost",
		onClick: () => sessionId && setSessionInlineError(sessionId, null)
	})))) : null);
}
/** Chain placeholder (`conversation.input.placeholder`) inside DSH's single native editor when Orchestrate is ON. */
function OrchestratePlaceholder({ sessionId, matched, next }) {
	const sid = sessionId ?? matched;
	if (!useStoreValue(sessionModeStore, (s) => Boolean(sid && s.orchestrateBySession[sid]))) return next ? /* @__PURE__ */ react.default.createElement(react.default.Fragment, null, next()) : /* @__PURE__ */ react.default.createElement("span", null, "Describe what you want to build, / commands, @ files or sessions");
	return /* @__PURE__ */ react.default.createElement("span", null, "Describe what to orchestrate across multiple models & isolated worktrees…");
}
/**
* Copyright (c) Meta Platforms, Inc. and affiliates.
*
* This source code is licensed under the MIT license found in the
* LICENSE file in the root directory of this source tree.
*
* @lightSyntaxTransform
* @noflow
* @nolint
* @preventMunge
* @preserve-invariant-messages
*/
//#endregion
//#region extensions/axioren-orchestrator/node_modules/classcat/index.js
var import_dist = (/* @__PURE__ */ __commonJSMin(((exports, module) => {
	var __create = Object.create;
	var __defProp = Object.defineProperty;
	var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
	var __getOwnPropNames = Object.getOwnPropertyNames;
	var __getProtoOf = Object.getPrototypeOf;
	var __hasOwnProp = Object.prototype.hasOwnProperty;
	var __export = (target, all) => {
		for (var name in all) __defProp(target, name, {
			get: all[name],
			enumerable: true
		});
	};
	var __copyProps = (to, from, except, desc) => {
		if (from && typeof from === "object" || typeof from === "function") {
			for (let key of __getOwnPropNames(from)) if (!__hasOwnProp.call(to, key) && key !== except) __defProp(to, key, {
				get: () => from[key],
				enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable
			});
		}
		return to;
	};
	var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", {
		value: mod,
		enumerable: true
	}) : target, mod));
	var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
	var index_exports = {};
	__export(index_exports, {
		$dispatcherGuard: () => $dispatcherGuard,
		$makeReadOnly: () => $makeReadOnly,
		$reset: () => $reset,
		$structuralCheck: () => $structuralCheck,
		c: () => c,
		clearRenderCounterRegistry: () => clearRenderCounterRegistry,
		renderCounterRegistry: () => renderCounterRegistry,
		useRenderCounter: () => useRenderCounter
	});
	module.exports = __toCommonJS(index_exports);
	var React$14 = __toESM(require("react"));
	var { useRef, useEffect, isValidElement } = React$14;
	var _a;
	var ReactSecretInternals = (_a = React$14.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE) != null ? _a : React$14.__SECRET_INTERNALS_DO_NOT_USE_OR_YOU_WILL_BE_FIRED;
	var $empty = Symbol.for("react.memo_cache_sentinel");
	var _a2;
	var c = typeof ((_a2 = React$14.__COMPILER_RUNTIME) == null ? void 0 : _a2.c) === "function" ? React$14.__COMPILER_RUNTIME.c : function c2(size) {
		return React$14.useMemo(() => {
			const $ = new Array(size);
			for (let ii = 0; ii < size; ii++) $[ii] = $empty;
			$[$empty] = true;
			return $;
		}, []);
	};
	var LazyGuardDispatcher = {};
	[
		"readContext",
		"useCallback",
		"useContext",
		"useEffect",
		"useImperativeHandle",
		"useInsertionEffect",
		"useLayoutEffect",
		"useMemo",
		"useReducer",
		"useRef",
		"useState",
		"useDebugValue",
		"useDeferredValue",
		"useTransition",
		"useMutableSource",
		"useSyncExternalStore",
		"useId",
		"unstable_isNewReconciler",
		"getCacheSignal",
		"getCacheForType",
		"useCacheRefresh"
	].forEach((name) => {
		LazyGuardDispatcher[name] = () => {
			throw new Error(`[React] Unexpected React hook call (${name}) from a React compiled function. Check that all hooks are called directly and named according to convention ('use[A-Z]') `);
		};
	});
	var originalDispatcher = null;
	LazyGuardDispatcher["useMemoCache"] = (count) => {
		if (originalDispatcher == null) throw new Error("React Compiler internal invariant violation: unexpected null dispatcher");
		else return originalDispatcher.useMemoCache(count);
	};
	function setCurrent(newDispatcher) {
		ReactSecretInternals.ReactCurrentDispatcher.current = newDispatcher;
		return ReactSecretInternals.ReactCurrentDispatcher.current;
	}
	var guardFrames = [];
	function $dispatcherGuard(kind) {
		const curr = ReactSecretInternals.ReactCurrentDispatcher.current;
		if (kind === 0) {
			guardFrames.push(curr);
			if (guardFrames.length === 1) originalDispatcher = curr;
			if (curr === LazyGuardDispatcher) throw new Error(`[React] Unexpected call to custom hook or component from a React compiled function. Check that (1) all hooks are called directly and named according to convention ('use[A-Z]') and (2) components are returned as JSX instead of being directly invoked.`);
			setCurrent(LazyGuardDispatcher);
		} else if (kind === 1) {
			const lastFrame = guardFrames.pop();
			if (lastFrame == null) throw new Error("React Compiler internal error: unexpected null in guard stack");
			if (guardFrames.length === 0) originalDispatcher = null;
			setCurrent(lastFrame);
		} else if (kind === 2) {
			guardFrames.push(curr);
			setCurrent(originalDispatcher);
		} else if (kind === 3) {
			const lastFrame = guardFrames.pop();
			if (lastFrame == null) throw new Error("React Compiler internal error: unexpected null in guard stack");
			setCurrent(lastFrame);
		} else throw new Error("React Compiler internal error: unreachable block" + kind);
	}
	function $reset($) {
		for (let ii = 0; ii < $.length; ii++) $[ii] = $empty;
	}
	function $makeReadOnly() {
		throw new Error("TODO: implement $makeReadOnly in react-compiler-runtime");
	}
	var renderCounterRegistry = /* @__PURE__ */ new Map();
	function clearRenderCounterRegistry() {
		for (const counters of renderCounterRegistry.values()) counters.forEach((counter) => {
			counter.count = 0;
		});
	}
	function registerRenderCounter(name, val) {
		let counters = renderCounterRegistry.get(name);
		if (counters == null) {
			counters = /* @__PURE__ */ new Set();
			renderCounterRegistry.set(name, counters);
		}
		counters.add(val);
	}
	function removeRenderCounter(name, val) {
		const counters = renderCounterRegistry.get(name);
		if (counters == null) return;
		counters.delete(val);
	}
	function useRenderCounter(name) {
		const val = useRef(null);
		if (val.current != null) val.current.count += 1;
		useEffect(() => {
			if (val.current == null) {
				const counter = { count: 0 };
				registerRenderCounter(name, counter);
				val.current = counter;
			}
			return () => {
				if (val.current !== null) removeRenderCounter(name, val.current);
			};
		});
	}
	var seenErrors = /* @__PURE__ */ new Set();
	function $structuralCheck(oldValue, newValue, variableName, fnName, kind, loc) {
		function error(l, r, path, depth) {
			const str = `${fnName}:${loc} [${kind}] ${variableName}${path} changed from ${l} to ${r} at depth ${depth}`;
			if (seenErrors.has(str)) return;
			seenErrors.add(str);
			console.error(str);
		}
		const depthLimit = 2;
		function recur(oldValue2, newValue2, path, depth) {
			if (depth > depthLimit) return;
			else if (oldValue2 === newValue2) return;
			else if (typeof oldValue2 !== typeof newValue2) error(`type ${typeof oldValue2}`, `type ${typeof newValue2}`, path, depth);
			else if (typeof oldValue2 === "object") {
				const oldArray = Array.isArray(oldValue2);
				const newArray = Array.isArray(newValue2);
				if (oldValue2 === null && newValue2 !== null) error("null", `type ${typeof newValue2}`, path, depth);
				else if (newValue2 === null) error(`type ${typeof oldValue2}`, "null", path, depth);
				else if (oldValue2 instanceof Map) if (!(newValue2 instanceof Map)) error(`Map instance`, `other value`, path, depth);
				else if (oldValue2.size !== newValue2.size) error(`Map instance with size ${oldValue2.size}`, `Map instance with size ${newValue2.size}`, path, depth);
				else for (const [k, v] of oldValue2) if (!newValue2.has(k)) error(`Map instance with key ${k}`, `Map instance without key ${k}`, path, depth);
				else recur(v, newValue2.get(k), `${path}.get(${k})`, depth + 1);
				else if (newValue2 instanceof Map) error("other value", `Map instance`, path, depth);
				else if (oldValue2 instanceof Set) {
					if (!(newValue2 instanceof Set)) error(`Set instance`, `other value`, path, depth);
					else if (oldValue2.size !== newValue2.size) error(`Set instance with size ${oldValue2.size}`, `Set instance with size ${newValue2.size}`, path, depth);
					else for (const v of newValue2) if (!oldValue2.has(v)) error(`Set instance without element ${v}`, `Set instance with element ${v}`, path, depth);
				} else if (newValue2 instanceof Set) error("other value", `Set instance`, path, depth);
				else if (oldArray || newArray) if (oldArray !== newArray) error(`type ${oldArray ? "array" : "object"}`, `type ${newArray ? "array" : "object"}`, path, depth);
				else if (oldValue2.length !== newValue2.length) error(`array with length ${oldValue2.length}`, `array with length ${newValue2.length}`, path, depth);
				else for (let ii = 0; ii < oldValue2.length; ii++) recur(oldValue2[ii], newValue2[ii], `${path}[${ii}]`, depth + 1);
				else if (isValidElement(oldValue2) || isValidElement(newValue2)) if (isValidElement(oldValue2) !== isValidElement(newValue2)) error(`type ${isValidElement(oldValue2) ? "React element" : "object"}`, `type ${isValidElement(newValue2) ? "React element" : "object"}`, path, depth);
				else if (oldValue2.type !== newValue2.type) error(`React element of type ${oldValue2.type}`, `React element of type ${newValue2.type}`, path, depth);
				else recur(oldValue2.props, newValue2.props, `[props of ${path}]`, depth + 1);
				else {
					for (const key in newValue2) if (!(key in oldValue2)) error(`object without key ${key}`, `object with key ${key}`, path, depth);
					for (const key in oldValue2) if (!(key in newValue2)) error(`object with key ${key}`, `object without key ${key}`, path, depth);
					else recur(oldValue2[key], newValue2[key], `${path}.${key}`, depth + 1);
				}
			} else if (typeof oldValue2 === "function") return;
			else if (isNaN(oldValue2) || isNaN(newValue2)) {
				if (isNaN(oldValue2) !== isNaN(newValue2)) error(`${isNaN(oldValue2) ? "NaN" : "non-NaN value"}`, `${isNaN(newValue2) ? "NaN" : "non-NaN value"}`, path, depth);
			} else if (oldValue2 !== newValue2) error(oldValue2, newValue2, path, depth);
		}
		recur(oldValue, newValue, "", 0);
	}
	0 && (module.exports = {
		$dispatcherGuard,
		$makeReadOnly,
		$reset,
		$structuralCheck,
		c,
		clearRenderCounterRegistry,
		renderCounterRegistry,
		useRenderCounter
	});
})))();
function cc(names) {
	if (typeof names === "string" || typeof names === "number") return "" + names;
	let out = "";
	if (Array.isArray(names)) {
		for (let i = 0, tmp; i < names.length; i++) if ((tmp = cc(names[i])) !== "") out += (out && " ") + tmp;
	} else for (let k in names) if (names[k]) out += (out && " ") + k;
	return out;
}
//#endregion
//#region extensions/axioren-orchestrator/node_modules/d3-dispatch/dist/d3-dispatch.mjs
var noop = { value: () => {} };
function dispatch() {
	for (var i = 0, n = arguments.length, _ = {}, t; i < n; ++i) {
		if (!(t = arguments[i] + "") || t in _ || /[\s.]/.test(t)) throw new Error("illegal type: " + t);
		_[t] = [];
	}
	return new Dispatch(_);
}
function Dispatch(_) {
	this._ = _;
}
function parseTypenames$1(typenames, types) {
	return typenames.trim().split(/^|\s+/).map(function(t) {
		var name = "", i = t.indexOf(".");
		if (i >= 0) name = t.slice(i + 1), t = t.slice(0, i);
		if (t && !types.hasOwnProperty(t)) throw new Error("unknown type: " + t);
		return {
			type: t,
			name
		};
	});
}
Dispatch.prototype = dispatch.prototype = {
	constructor: Dispatch,
	on: function(typename, callback) {
		var _ = this._, T = parseTypenames$1(typename + "", _), t, i = -1, n = T.length;
		if (arguments.length < 2) {
			while (++i < n) if ((t = (typename = T[i]).type) && (t = get$1(_[t], typename.name))) return t;
			return;
		}
		if (callback != null && typeof callback !== "function") throw new Error("invalid callback: " + callback);
		while (++i < n) if (t = (typename = T[i]).type) _[t] = set$1(_[t], typename.name, callback);
		else if (callback == null) for (t in _) _[t] = set$1(_[t], typename.name, null);
		return this;
	},
	copy: function() {
		var copy = {}, _ = this._;
		for (var t in _) copy[t] = _[t].slice();
		return new Dispatch(copy);
	},
	call: function(type, that) {
		if ((n = arguments.length - 2) > 0) for (var args = new Array(n), i = 0, n, t; i < n; ++i) args[i] = arguments[i + 2];
		if (!this._.hasOwnProperty(type)) throw new Error("unknown type: " + type);
		for (t = this._[type], i = 0, n = t.length; i < n; ++i) t[i].value.apply(that, args);
	},
	apply: function(type, that, args) {
		if (!this._.hasOwnProperty(type)) throw new Error("unknown type: " + type);
		for (var t = this._[type], i = 0, n = t.length; i < n; ++i) t[i].value.apply(that, args);
	}
};
function get$1(type, name) {
	for (var i = 0, n = type.length, c; i < n; ++i) if ((c = type[i]).name === name) return c.value;
}
function set$1(type, name, callback) {
	for (var i = 0, n = type.length; i < n; ++i) if (type[i].name === name) {
		type[i] = noop, type = type.slice(0, i).concat(type.slice(i + 1));
		break;
	}
	if (callback != null) type.push({
		name,
		value: callback
	});
	return type;
}
//#endregion
//#region extensions/axioren-orchestrator/node_modules/d3-selection/dist/d3-selection.mjs
var xhtml = "http://www.w3.org/1999/xhtml";
var namespaces = {
	svg: "http://www.w3.org/2000/svg",
	xhtml,
	xlink: "http://www.w3.org/1999/xlink",
	xml: "http://www.w3.org/XML/1998/namespace",
	xmlns: "http://www.w3.org/2000/xmlns/"
};
function namespace(name) {
	var prefix = name += "", i = prefix.indexOf(":");
	if (i >= 0 && (prefix = name.slice(0, i)) !== "xmlns") name = name.slice(i + 1);
	return namespaces.hasOwnProperty(prefix) ? {
		space: namespaces[prefix],
		local: name
	} : name;
}
function creatorInherit(name) {
	return function() {
		var document = this.ownerDocument, uri = this.namespaceURI;
		return uri === xhtml && document.documentElement.namespaceURI === xhtml ? document.createElement(name) : document.createElementNS(uri, name);
	};
}
function creatorFixed(fullname) {
	return function() {
		return this.ownerDocument.createElementNS(fullname.space, fullname.local);
	};
}
function creator(name) {
	var fullname = namespace(name);
	return (fullname.local ? creatorFixed : creatorInherit)(fullname);
}
function none() {}
function selector(selector) {
	return selector == null ? none : function() {
		return this.querySelector(selector);
	};
}
function selection_select(select) {
	if (typeof select !== "function") select = selector(select);
	for (var groups = this._groups, m = groups.length, subgroups = new Array(m), j = 0; j < m; ++j) for (var group = groups[j], n = group.length, subgroup = subgroups[j] = new Array(n), node, subnode, i = 0; i < n; ++i) if ((node = group[i]) && (subnode = select.call(node, node.__data__, i, group))) {
		if ("__data__" in node) subnode.__data__ = node.__data__;
		subgroup[i] = subnode;
	}
	return new Selection$1(subgroups, this._parents);
}
function array(x) {
	return x == null ? [] : Array.isArray(x) ? x : Array.from(x);
}
function empty() {
	return [];
}
function selectorAll(selector) {
	return selector == null ? empty : function() {
		return this.querySelectorAll(selector);
	};
}
function arrayAll(select) {
	return function() {
		return array(select.apply(this, arguments));
	};
}
function selection_selectAll(select) {
	if (typeof select === "function") select = arrayAll(select);
	else select = selectorAll(select);
	for (var groups = this._groups, m = groups.length, subgroups = [], parents = [], j = 0; j < m; ++j) for (var group = groups[j], n = group.length, node, i = 0; i < n; ++i) if (node = group[i]) {
		subgroups.push(select.call(node, node.__data__, i, group));
		parents.push(node);
	}
	return new Selection$1(subgroups, parents);
}
function matcher(selector) {
	return function() {
		return this.matches(selector);
	};
}
function childMatcher(selector) {
	return function(node) {
		return node.matches(selector);
	};
}
var find = Array.prototype.find;
function childFind(match) {
	return function() {
		return find.call(this.children, match);
	};
}
function childFirst() {
	return this.firstElementChild;
}
function selection_selectChild(match) {
	return this.select(match == null ? childFirst : childFind(typeof match === "function" ? match : childMatcher(match)));
}
var filter = Array.prototype.filter;
function children() {
	return Array.from(this.children);
}
function childrenFilter(match) {
	return function() {
		return filter.call(this.children, match);
	};
}
function selection_selectChildren(match) {
	return this.selectAll(match == null ? children : childrenFilter(typeof match === "function" ? match : childMatcher(match)));
}
function selection_filter(match) {
	if (typeof match !== "function") match = matcher(match);
	for (var groups = this._groups, m = groups.length, subgroups = new Array(m), j = 0; j < m; ++j) for (var group = groups[j], n = group.length, subgroup = subgroups[j] = [], node, i = 0; i < n; ++i) if ((node = group[i]) && match.call(node, node.__data__, i, group)) subgroup.push(node);
	return new Selection$1(subgroups, this._parents);
}
function sparse(update) {
	return new Array(update.length);
}
function selection_enter() {
	return new Selection$1(this._enter || this._groups.map(sparse), this._parents);
}
function EnterNode(parent, datum) {
	this.ownerDocument = parent.ownerDocument;
	this.namespaceURI = parent.namespaceURI;
	this._next = null;
	this._parent = parent;
	this.__data__ = datum;
}
EnterNode.prototype = {
	constructor: EnterNode,
	appendChild: function(child) {
		return this._parent.insertBefore(child, this._next);
	},
	insertBefore: function(child, next) {
		return this._parent.insertBefore(child, next);
	},
	querySelector: function(selector) {
		return this._parent.querySelector(selector);
	},
	querySelectorAll: function(selector) {
		return this._parent.querySelectorAll(selector);
	}
};
function constant$3(x) {
	return function() {
		return x;
	};
}
function bindIndex(parent, group, enter, update, exit, data) {
	var i = 0, node, groupLength = group.length, dataLength = data.length;
	for (; i < dataLength; ++i) if (node = group[i]) {
		node.__data__ = data[i];
		update[i] = node;
	} else enter[i] = new EnterNode(parent, data[i]);
	for (; i < groupLength; ++i) if (node = group[i]) exit[i] = node;
}
function bindKey(parent, group, enter, update, exit, data, key) {
	var i, node, nodeByKeyValue = /* @__PURE__ */ new Map(), groupLength = group.length, dataLength = data.length, keyValues = new Array(groupLength), keyValue;
	for (i = 0; i < groupLength; ++i) if (node = group[i]) {
		keyValues[i] = keyValue = key.call(node, node.__data__, i, group) + "";
		if (nodeByKeyValue.has(keyValue)) exit[i] = node;
		else nodeByKeyValue.set(keyValue, node);
	}
	for (i = 0; i < dataLength; ++i) {
		keyValue = key.call(parent, data[i], i, data) + "";
		if (node = nodeByKeyValue.get(keyValue)) {
			update[i] = node;
			node.__data__ = data[i];
			nodeByKeyValue.delete(keyValue);
		} else enter[i] = new EnterNode(parent, data[i]);
	}
	for (i = 0; i < groupLength; ++i) if ((node = group[i]) && nodeByKeyValue.get(keyValues[i]) === node) exit[i] = node;
}
function datum(node) {
	return node.__data__;
}
function selection_data(value, key) {
	if (!arguments.length) return Array.from(this, datum);
	var bind = key ? bindKey : bindIndex, parents = this._parents, groups = this._groups;
	if (typeof value !== "function") value = constant$3(value);
	for (var m = groups.length, update = new Array(m), enter = new Array(m), exit = new Array(m), j = 0; j < m; ++j) {
		var parent = parents[j], group = groups[j], groupLength = group.length, data = arraylike(value.call(parent, parent && parent.__data__, j, parents)), dataLength = data.length, enterGroup = enter[j] = new Array(dataLength), updateGroup = update[j] = new Array(dataLength);
		bind(parent, group, enterGroup, updateGroup, exit[j] = new Array(groupLength), data, key);
		for (var i0 = 0, i1 = 0, previous, next; i0 < dataLength; ++i0) if (previous = enterGroup[i0]) {
			if (i0 >= i1) i1 = i0 + 1;
			while (!(next = updateGroup[i1]) && ++i1 < dataLength);
			previous._next = next || null;
		}
	}
	update = new Selection$1(update, parents);
	update._enter = enter;
	update._exit = exit;
	return update;
}
function arraylike(data) {
	return typeof data === "object" && "length" in data ? data : Array.from(data);
}
function selection_exit() {
	return new Selection$1(this._exit || this._groups.map(sparse), this._parents);
}
function selection_join(onenter, onupdate, onexit) {
	var enter = this.enter(), update = this, exit = this.exit();
	if (typeof onenter === "function") {
		enter = onenter(enter);
		if (enter) enter = enter.selection();
	} else enter = enter.append(onenter + "");
	if (onupdate != null) {
		update = onupdate(update);
		if (update) update = update.selection();
	}
	if (onexit == null) exit.remove();
	else onexit(exit);
	return enter && update ? enter.merge(update).order() : update;
}
function selection_merge(context) {
	var selection = context.selection ? context.selection() : context;
	for (var groups0 = this._groups, groups1 = selection._groups, m0 = groups0.length, m1 = groups1.length, m = Math.min(m0, m1), merges = new Array(m0), j = 0; j < m; ++j) for (var group0 = groups0[j], group1 = groups1[j], n = group0.length, merge = merges[j] = new Array(n), node, i = 0; i < n; ++i) if (node = group0[i] || group1[i]) merge[i] = node;
	for (; j < m0; ++j) merges[j] = groups0[j];
	return new Selection$1(merges, this._parents);
}
function selection_order() {
	for (var groups = this._groups, j = -1, m = groups.length; ++j < m;) for (var group = groups[j], i = group.length - 1, next = group[i], node; --i >= 0;) if (node = group[i]) {
		if (next && node.compareDocumentPosition(next) ^ 4) next.parentNode.insertBefore(node, next);
		next = node;
	}
	return this;
}
function selection_sort(compare) {
	if (!compare) compare = ascending;
	function compareNode(a, b) {
		return a && b ? compare(a.__data__, b.__data__) : !a - !b;
	}
	for (var groups = this._groups, m = groups.length, sortgroups = new Array(m), j = 0; j < m; ++j) {
		for (var group = groups[j], n = group.length, sortgroup = sortgroups[j] = new Array(n), node, i = 0; i < n; ++i) if (node = group[i]) sortgroup[i] = node;
		sortgroup.sort(compareNode);
	}
	return new Selection$1(sortgroups, this._parents).order();
}
function ascending(a, b) {
	return a < b ? -1 : a > b ? 1 : a >= b ? 0 : NaN;
}
function selection_call() {
	var callback = arguments[0];
	arguments[0] = this;
	callback.apply(null, arguments);
	return this;
}
function selection_nodes() {
	return Array.from(this);
}
function selection_node() {
	for (var groups = this._groups, j = 0, m = groups.length; j < m; ++j) for (var group = groups[j], i = 0, n = group.length; i < n; ++i) {
		var node = group[i];
		if (node) return node;
	}
	return null;
}
function selection_size() {
	let size = 0;
	for (const node of this) ++size;
	return size;
}
function selection_empty() {
	return !this.node();
}
function selection_each(callback) {
	for (var groups = this._groups, j = 0, m = groups.length; j < m; ++j) for (var group = groups[j], i = 0, n = group.length, node; i < n; ++i) if (node = group[i]) callback.call(node, node.__data__, i, group);
	return this;
}
function attrRemove$1(name) {
	return function() {
		this.removeAttribute(name);
	};
}
function attrRemoveNS$1(fullname) {
	return function() {
		this.removeAttributeNS(fullname.space, fullname.local);
	};
}
function attrConstant$1(name, value) {
	return function() {
		this.setAttribute(name, value);
	};
}
function attrConstantNS$1(fullname, value) {
	return function() {
		this.setAttributeNS(fullname.space, fullname.local, value);
	};
}
function attrFunction$1(name, value) {
	return function() {
		var v = value.apply(this, arguments);
		if (v == null) this.removeAttribute(name);
		else this.setAttribute(name, v);
	};
}
function attrFunctionNS$1(fullname, value) {
	return function() {
		var v = value.apply(this, arguments);
		if (v == null) this.removeAttributeNS(fullname.space, fullname.local);
		else this.setAttributeNS(fullname.space, fullname.local, v);
	};
}
function selection_attr(name, value) {
	var fullname = namespace(name);
	if (arguments.length < 2) {
		var node = this.node();
		return fullname.local ? node.getAttributeNS(fullname.space, fullname.local) : node.getAttribute(fullname);
	}
	return this.each((value == null ? fullname.local ? attrRemoveNS$1 : attrRemove$1 : typeof value === "function" ? fullname.local ? attrFunctionNS$1 : attrFunction$1 : fullname.local ? attrConstantNS$1 : attrConstant$1)(fullname, value));
}
function defaultView(node) {
	return node.ownerDocument && node.ownerDocument.defaultView || node.document && node || node.defaultView;
}
function styleRemove$1(name) {
	return function() {
		this.style.removeProperty(name);
	};
}
function styleConstant$1(name, value, priority) {
	return function() {
		this.style.setProperty(name, value, priority);
	};
}
function styleFunction$1(name, value, priority) {
	return function() {
		var v = value.apply(this, arguments);
		if (v == null) this.style.removeProperty(name);
		else this.style.setProperty(name, v, priority);
	};
}
function selection_style(name, value, priority) {
	return arguments.length > 1 ? this.each((value == null ? styleRemove$1 : typeof value === "function" ? styleFunction$1 : styleConstant$1)(name, value, priority == null ? "" : priority)) : styleValue(this.node(), name);
}
function styleValue(node, name) {
	return node.style.getPropertyValue(name) || defaultView(node).getComputedStyle(node, null).getPropertyValue(name);
}
function propertyRemove(name) {
	return function() {
		delete this[name];
	};
}
function propertyConstant(name, value) {
	return function() {
		this[name] = value;
	};
}
function propertyFunction(name, value) {
	return function() {
		var v = value.apply(this, arguments);
		if (v == null) delete this[name];
		else this[name] = v;
	};
}
function selection_property(name, value) {
	return arguments.length > 1 ? this.each((value == null ? propertyRemove : typeof value === "function" ? propertyFunction : propertyConstant)(name, value)) : this.node()[name];
}
function classArray(string) {
	return string.trim().split(/^|\s+/);
}
function classList(node) {
	return node.classList || new ClassList(node);
}
function ClassList(node) {
	this._node = node;
	this._names = classArray(node.getAttribute("class") || "");
}
ClassList.prototype = {
	add: function(name) {
		if (this._names.indexOf(name) < 0) {
			this._names.push(name);
			this._node.setAttribute("class", this._names.join(" "));
		}
	},
	remove: function(name) {
		var i = this._names.indexOf(name);
		if (i >= 0) {
			this._names.splice(i, 1);
			this._node.setAttribute("class", this._names.join(" "));
		}
	},
	contains: function(name) {
		return this._names.indexOf(name) >= 0;
	}
};
function classedAdd(node, names) {
	var list = classList(node), i = -1, n = names.length;
	while (++i < n) list.add(names[i]);
}
function classedRemove(node, names) {
	var list = classList(node), i = -1, n = names.length;
	while (++i < n) list.remove(names[i]);
}
function classedTrue(names) {
	return function() {
		classedAdd(this, names);
	};
}
function classedFalse(names) {
	return function() {
		classedRemove(this, names);
	};
}
function classedFunction(names, value) {
	return function() {
		(value.apply(this, arguments) ? classedAdd : classedRemove)(this, names);
	};
}
function selection_classed(name, value) {
	var names = classArray(name + "");
	if (arguments.length < 2) {
		var list = classList(this.node()), i = -1, n = names.length;
		while (++i < n) if (!list.contains(names[i])) return false;
		return true;
	}
	return this.each((typeof value === "function" ? classedFunction : value ? classedTrue : classedFalse)(names, value));
}
function textRemove() {
	this.textContent = "";
}
function textConstant$1(value) {
	return function() {
		this.textContent = value;
	};
}
function textFunction$1(value) {
	return function() {
		var v = value.apply(this, arguments);
		this.textContent = v == null ? "" : v;
	};
}
function selection_text(value) {
	return arguments.length ? this.each(value == null ? textRemove : (typeof value === "function" ? textFunction$1 : textConstant$1)(value)) : this.node().textContent;
}
function htmlRemove() {
	this.innerHTML = "";
}
function htmlConstant(value) {
	return function() {
		this.innerHTML = value;
	};
}
function htmlFunction(value) {
	return function() {
		var v = value.apply(this, arguments);
		this.innerHTML = v == null ? "" : v;
	};
}
function selection_html(value) {
	return arguments.length ? this.each(value == null ? htmlRemove : (typeof value === "function" ? htmlFunction : htmlConstant)(value)) : this.node().innerHTML;
}
function raise() {
	if (this.nextSibling) this.parentNode.appendChild(this);
}
function selection_raise() {
	return this.each(raise);
}
function lower() {
	if (this.previousSibling) this.parentNode.insertBefore(this, this.parentNode.firstChild);
}
function selection_lower() {
	return this.each(lower);
}
function selection_append(name) {
	var create = typeof name === "function" ? name : creator(name);
	return this.select(function() {
		return this.appendChild(create.apply(this, arguments));
	});
}
function constantNull() {
	return null;
}
function selection_insert(name, before) {
	var create = typeof name === "function" ? name : creator(name), select = before == null ? constantNull : typeof before === "function" ? before : selector(before);
	return this.select(function() {
		return this.insertBefore(create.apply(this, arguments), select.apply(this, arguments) || null);
	});
}
function remove() {
	var parent = this.parentNode;
	if (parent) parent.removeChild(this);
}
function selection_remove() {
	return this.each(remove);
}
function selection_cloneShallow() {
	var clone = this.cloneNode(false), parent = this.parentNode;
	return parent ? parent.insertBefore(clone, this.nextSibling) : clone;
}
function selection_cloneDeep() {
	var clone = this.cloneNode(true), parent = this.parentNode;
	return parent ? parent.insertBefore(clone, this.nextSibling) : clone;
}
function selection_clone(deep) {
	return this.select(deep ? selection_cloneDeep : selection_cloneShallow);
}
function selection_datum(value) {
	return arguments.length ? this.property("__data__", value) : this.node().__data__;
}
function contextListener(listener) {
	return function(event) {
		listener.call(this, event, this.__data__);
	};
}
function parseTypenames(typenames) {
	return typenames.trim().split(/^|\s+/).map(function(t) {
		var name = "", i = t.indexOf(".");
		if (i >= 0) name = t.slice(i + 1), t = t.slice(0, i);
		return {
			type: t,
			name
		};
	});
}
function onRemove(typename) {
	return function() {
		var on = this.__on;
		if (!on) return;
		for (var j = 0, i = -1, m = on.length, o; j < m; ++j) if (o = on[j], (!typename.type || o.type === typename.type) && o.name === typename.name) this.removeEventListener(o.type, o.listener, o.options);
		else on[++i] = o;
		if (++i) on.length = i;
		else delete this.__on;
	};
}
function onAdd(typename, value, options) {
	return function() {
		var on = this.__on, o, listener = contextListener(value);
		if (on) {
			for (var j = 0, m = on.length; j < m; ++j) if ((o = on[j]).type === typename.type && o.name === typename.name) {
				this.removeEventListener(o.type, o.listener, o.options);
				this.addEventListener(o.type, o.listener = listener, o.options = options);
				o.value = value;
				return;
			}
		}
		this.addEventListener(typename.type, listener, options);
		o = {
			type: typename.type,
			name: typename.name,
			value,
			listener,
			options
		};
		if (!on) this.__on = [o];
		else on.push(o);
	};
}
function selection_on(typename, value, options) {
	var typenames = parseTypenames(typename + ""), i, n = typenames.length, t;
	if (arguments.length < 2) {
		var on = this.node().__on;
		if (on) {
			for (var j = 0, m = on.length, o; j < m; ++j) for (i = 0, o = on[j]; i < n; ++i) if ((t = typenames[i]).type === o.type && t.name === o.name) return o.value;
		}
		return;
	}
	on = value ? onAdd : onRemove;
	for (i = 0; i < n; ++i) this.each(on(typenames[i], value, options));
	return this;
}
function dispatchEvent(node, type, params) {
	var window = defaultView(node), event = window.CustomEvent;
	if (typeof event === "function") event = new event(type, params);
	else {
		event = window.document.createEvent("Event");
		if (params) event.initEvent(type, params.bubbles, params.cancelable), event.detail = params.detail;
		else event.initEvent(type, false, false);
	}
	node.dispatchEvent(event);
}
function dispatchConstant(type, params) {
	return function() {
		return dispatchEvent(this, type, params);
	};
}
function dispatchFunction(type, params) {
	return function() {
		return dispatchEvent(this, type, params.apply(this, arguments));
	};
}
function selection_dispatch(type, params) {
	return this.each((typeof params === "function" ? dispatchFunction : dispatchConstant)(type, params));
}
function* selection_iterator() {
	for (var groups = this._groups, j = 0, m = groups.length; j < m; ++j) for (var group = groups[j], i = 0, n = group.length, node; i < n; ++i) if (node = group[i]) yield node;
}
var root = [null];
function Selection$1(groups, parents) {
	this._groups = groups;
	this._parents = parents;
}
function selection() {
	return new Selection$1([[document.documentElement]], root);
}
function selection_selection() {
	return this;
}
Selection$1.prototype = selection.prototype = {
	constructor: Selection$1,
	select: selection_select,
	selectAll: selection_selectAll,
	selectChild: selection_selectChild,
	selectChildren: selection_selectChildren,
	filter: selection_filter,
	data: selection_data,
	enter: selection_enter,
	exit: selection_exit,
	join: selection_join,
	merge: selection_merge,
	selection: selection_selection,
	order: selection_order,
	sort: selection_sort,
	call: selection_call,
	nodes: selection_nodes,
	node: selection_node,
	size: selection_size,
	empty: selection_empty,
	each: selection_each,
	attr: selection_attr,
	style: selection_style,
	property: selection_property,
	classed: selection_classed,
	text: selection_text,
	html: selection_html,
	raise: selection_raise,
	lower: selection_lower,
	append: selection_append,
	insert: selection_insert,
	remove: selection_remove,
	clone: selection_clone,
	datum: selection_datum,
	on: selection_on,
	dispatch: selection_dispatch,
	[Symbol.iterator]: selection_iterator
};
function select(selector) {
	return typeof selector === "string" ? new Selection$1([[document.querySelector(selector)]], [document.documentElement]) : new Selection$1([[selector]], root);
}
var nextId = 0;
function local() {
	return new Local();
}
function Local() {
	this._ = "@" + (++nextId).toString(36);
}
Local.prototype = local.prototype = {
	constructor: Local,
	get: function(node) {
		var id = this._;
		while (!(id in node)) if (!(node = node.parentNode)) return;
		return node[id];
	},
	set: function(node, value) {
		return node[this._] = value;
	},
	remove: function(node) {
		return this._ in node && delete node[this._];
	},
	toString: function() {
		return this._;
	}
};
function sourceEvent(event) {
	let sourceEvent;
	while (sourceEvent = event.sourceEvent) event = sourceEvent;
	return event;
}
function pointer(event, node) {
	event = sourceEvent(event);
	if (node === void 0) node = event.currentTarget;
	if (node) {
		var svg = node.ownerSVGElement || node;
		if (svg.createSVGPoint) {
			var point = svg.createSVGPoint();
			point.x = event.clientX, point.y = event.clientY;
			point = point.matrixTransform(node.getScreenCTM().inverse());
			return [point.x, point.y];
		}
		if (node.getBoundingClientRect) {
			var rect = node.getBoundingClientRect();
			return [event.clientX - rect.left - node.clientLeft, event.clientY - rect.top - node.clientTop];
		}
	}
	return [event.pageX, event.pageY];
}
//#endregion
//#region extensions/axioren-orchestrator/node_modules/d3-drag/dist/d3-drag.mjs
const nonpassive = { passive: false };
const nonpassivecapture = {
	capture: true,
	passive: false
};
function nopropagation$1(event) {
	event.stopImmediatePropagation();
}
function noevent$1(event) {
	event.preventDefault();
	event.stopImmediatePropagation();
}
function nodrag(view) {
	var root = view.document.documentElement, selection = select(view).on("dragstart.drag", noevent$1, nonpassivecapture);
	if ("onselectstart" in root) selection.on("selectstart.drag", noevent$1, nonpassivecapture);
	else {
		root.__noselect = root.style.MozUserSelect;
		root.style.MozUserSelect = "none";
	}
}
function yesdrag(view, noclick) {
	var root = view.document.documentElement, selection = select(view).on("dragstart.drag", null);
	if (noclick) {
		selection.on("click.drag", noevent$1, nonpassivecapture);
		setTimeout(function() {
			selection.on("click.drag", null);
		}, 0);
	}
	if ("onselectstart" in root) selection.on("selectstart.drag", null);
	else {
		root.style.MozUserSelect = root.__noselect;
		delete root.__noselect;
	}
}
var constant$2 = (x) => () => x;
function DragEvent(type, { sourceEvent, subject, target, identifier, active, x, y, dx, dy, dispatch }) {
	Object.defineProperties(this, {
		type: {
			value: type,
			enumerable: true,
			configurable: true
		},
		sourceEvent: {
			value: sourceEvent,
			enumerable: true,
			configurable: true
		},
		subject: {
			value: subject,
			enumerable: true,
			configurable: true
		},
		target: {
			value: target,
			enumerable: true,
			configurable: true
		},
		identifier: {
			value: identifier,
			enumerable: true,
			configurable: true
		},
		active: {
			value: active,
			enumerable: true,
			configurable: true
		},
		x: {
			value: x,
			enumerable: true,
			configurable: true
		},
		y: {
			value: y,
			enumerable: true,
			configurable: true
		},
		dx: {
			value: dx,
			enumerable: true,
			configurable: true
		},
		dy: {
			value: dy,
			enumerable: true,
			configurable: true
		},
		_: { value: dispatch }
	});
}
DragEvent.prototype.on = function() {
	var value = this._.on.apply(this._, arguments);
	return value === this._ ? this : value;
};
function defaultFilter$1(event) {
	return !event.ctrlKey && !event.button;
}
function defaultContainer() {
	return this.parentNode;
}
function defaultSubject(event, d) {
	return d == null ? {
		x: event.x,
		y: event.y
	} : d;
}
function defaultTouchable$1() {
	return navigator.maxTouchPoints || "ontouchstart" in this;
}
function drag() {
	var filter = defaultFilter$1, container = defaultContainer, subject = defaultSubject, touchable = defaultTouchable$1, gestures = {}, listeners = dispatch("start", "drag", "end"), active = 0, mousedownx, mousedowny, mousemoving, touchending, clickDistance2 = 0;
	function drag(selection) {
		selection.on("mousedown.drag", mousedowned).filter(touchable).on("touchstart.drag", touchstarted).on("touchmove.drag", touchmoved, nonpassive).on("touchend.drag touchcancel.drag", touchended).style("touch-action", "none").style("-webkit-tap-highlight-color", "rgba(0,0,0,0)");
	}
	function mousedowned(event, d) {
		if (touchending || !filter.call(this, event, d)) return;
		var gesture = beforestart(this, container.call(this, event, d), event, d, "mouse");
		if (!gesture) return;
		select(event.view).on("mousemove.drag", mousemoved, nonpassivecapture).on("mouseup.drag", mouseupped, nonpassivecapture);
		nodrag(event.view);
		nopropagation$1(event);
		mousemoving = false;
		mousedownx = event.clientX;
		mousedowny = event.clientY;
		gesture("start", event);
	}
	function mousemoved(event) {
		noevent$1(event);
		if (!mousemoving) {
			var dx = event.clientX - mousedownx, dy = event.clientY - mousedowny;
			mousemoving = dx * dx + dy * dy > clickDistance2;
		}
		gestures.mouse("drag", event);
	}
	function mouseupped(event) {
		select(event.view).on("mousemove.drag mouseup.drag", null);
		yesdrag(event.view, mousemoving);
		noevent$1(event);
		gestures.mouse("end", event);
	}
	function touchstarted(event, d) {
		if (!filter.call(this, event, d)) return;
		var touches = event.changedTouches, c = container.call(this, event, d), n = touches.length, i, gesture;
		for (i = 0; i < n; ++i) if (gesture = beforestart(this, c, event, d, touches[i].identifier, touches[i])) {
			nopropagation$1(event);
			gesture("start", event, touches[i]);
		}
	}
	function touchmoved(event) {
		var touches = event.changedTouches, n = touches.length, i, gesture;
		for (i = 0; i < n; ++i) if (gesture = gestures[touches[i].identifier]) {
			noevent$1(event);
			gesture("drag", event, touches[i]);
		}
	}
	function touchended(event) {
		var touches = event.changedTouches, n = touches.length, i, gesture;
		if (touchending) clearTimeout(touchending);
		touchending = setTimeout(function() {
			touchending = null;
		}, 500);
		for (i = 0; i < n; ++i) if (gesture = gestures[touches[i].identifier]) {
			nopropagation$1(event);
			gesture("end", event, touches[i]);
		}
	}
	function beforestart(that, container, event, d, identifier, touch) {
		var dispatch = listeners.copy(), p = pointer(touch || event, container), dx, dy, s;
		if ((s = subject.call(that, new DragEvent("beforestart", {
			sourceEvent: event,
			target: drag,
			identifier,
			active,
			x: p[0],
			y: p[1],
			dx: 0,
			dy: 0,
			dispatch
		}), d)) == null) return;
		dx = s.x - p[0] || 0;
		dy = s.y - p[1] || 0;
		return function gesture(type, event, touch) {
			var p0 = p, n;
			switch (type) {
				case "start":
					gestures[identifier] = gesture, n = active++;
					break;
				case "end": delete gestures[identifier], --active;
				case "drag":
					p = pointer(touch || event, container), n = active;
					break;
			}
			dispatch.call(type, that, new DragEvent(type, {
				sourceEvent: event,
				subject: s,
				target: drag,
				identifier,
				active: n,
				x: p[0] + dx,
				y: p[1] + dy,
				dx: p[0] - p0[0],
				dy: p[1] - p0[1],
				dispatch
			}), d);
		};
	}
	drag.filter = function(_) {
		return arguments.length ? (filter = typeof _ === "function" ? _ : constant$2(!!_), drag) : filter;
	};
	drag.container = function(_) {
		return arguments.length ? (container = typeof _ === "function" ? _ : constant$2(_), drag) : container;
	};
	drag.subject = function(_) {
		return arguments.length ? (subject = typeof _ === "function" ? _ : constant$2(_), drag) : subject;
	};
	drag.touchable = function(_) {
		return arguments.length ? (touchable = typeof _ === "function" ? _ : constant$2(!!_), drag) : touchable;
	};
	drag.on = function() {
		var value = listeners.on.apply(listeners, arguments);
		return value === listeners ? drag : value;
	};
	drag.clickDistance = function(_) {
		return arguments.length ? (clickDistance2 = (_ = +_) * _, drag) : Math.sqrt(clickDistance2);
	};
	return drag;
}
//#endregion
//#region extensions/axioren-orchestrator/node_modules/d3-color/dist/d3-color.mjs
function define(constructor, factory, prototype) {
	constructor.prototype = factory.prototype = prototype;
	prototype.constructor = constructor;
}
function extend(parent, definition) {
	var prototype = Object.create(parent.prototype);
	for (var key in definition) prototype[key] = definition[key];
	return prototype;
}
function Color() {}
var darker = .7;
var brighter = 1 / darker;
var reI = "\\s*([+-]?\\d+)\\s*", reN = "\\s*([+-]?(?:\\d*\\.)?\\d+(?:[eE][+-]?\\d+)?)\\s*", reP = "\\s*([+-]?(?:\\d*\\.)?\\d+(?:[eE][+-]?\\d+)?)%\\s*", reHex = /^#([0-9a-f]{3,8})$/, reRgbInteger = new RegExp(`^rgb\\(${reI},${reI},${reI}\\)$`), reRgbPercent = new RegExp(`^rgb\\(${reP},${reP},${reP}\\)$`), reRgbaInteger = new RegExp(`^rgba\\(${reI},${reI},${reI},${reN}\\)$`), reRgbaPercent = new RegExp(`^rgba\\(${reP},${reP},${reP},${reN}\\)$`), reHslPercent = new RegExp(`^hsl\\(${reN},${reP},${reP}\\)$`), reHslaPercent = new RegExp(`^hsla\\(${reN},${reP},${reP},${reN}\\)$`);
var named = {
	aliceblue: 15792383,
	antiquewhite: 16444375,
	aqua: 65535,
	aquamarine: 8388564,
	azure: 15794175,
	beige: 16119260,
	bisque: 16770244,
	black: 0,
	blanchedalmond: 16772045,
	blue: 255,
	blueviolet: 9055202,
	brown: 10824234,
	burlywood: 14596231,
	cadetblue: 6266528,
	chartreuse: 8388352,
	chocolate: 13789470,
	coral: 16744272,
	cornflowerblue: 6591981,
	cornsilk: 16775388,
	crimson: 14423100,
	cyan: 65535,
	darkblue: 139,
	darkcyan: 35723,
	darkgoldenrod: 12092939,
	darkgray: 11119017,
	darkgreen: 25600,
	darkgrey: 11119017,
	darkkhaki: 12433259,
	darkmagenta: 9109643,
	darkolivegreen: 5597999,
	darkorange: 16747520,
	darkorchid: 10040012,
	darkred: 9109504,
	darksalmon: 15308410,
	darkseagreen: 9419919,
	darkslateblue: 4734347,
	darkslategray: 3100495,
	darkslategrey: 3100495,
	darkturquoise: 52945,
	darkviolet: 9699539,
	deeppink: 16716947,
	deepskyblue: 49151,
	dimgray: 6908265,
	dimgrey: 6908265,
	dodgerblue: 2003199,
	firebrick: 11674146,
	floralwhite: 16775920,
	forestgreen: 2263842,
	fuchsia: 16711935,
	gainsboro: 14474460,
	ghostwhite: 16316671,
	gold: 16766720,
	goldenrod: 14329120,
	gray: 8421504,
	green: 32768,
	greenyellow: 11403055,
	grey: 8421504,
	honeydew: 15794160,
	hotpink: 16738740,
	indianred: 13458524,
	indigo: 4915330,
	ivory: 16777200,
	khaki: 15787660,
	lavender: 15132410,
	lavenderblush: 16773365,
	lawngreen: 8190976,
	lemonchiffon: 16775885,
	lightblue: 11393254,
	lightcoral: 15761536,
	lightcyan: 14745599,
	lightgoldenrodyellow: 16448210,
	lightgray: 13882323,
	lightgreen: 9498256,
	lightgrey: 13882323,
	lightpink: 16758465,
	lightsalmon: 16752762,
	lightseagreen: 2142890,
	lightskyblue: 8900346,
	lightslategray: 7833753,
	lightslategrey: 7833753,
	lightsteelblue: 11584734,
	lightyellow: 16777184,
	lime: 65280,
	limegreen: 3329330,
	linen: 16445670,
	magenta: 16711935,
	maroon: 8388608,
	mediumaquamarine: 6737322,
	mediumblue: 205,
	mediumorchid: 12211667,
	mediumpurple: 9662683,
	mediumseagreen: 3978097,
	mediumslateblue: 8087790,
	mediumspringgreen: 64154,
	mediumturquoise: 4772300,
	mediumvioletred: 13047173,
	midnightblue: 1644912,
	mintcream: 16121850,
	mistyrose: 16770273,
	moccasin: 16770229,
	navajowhite: 16768685,
	navy: 128,
	oldlace: 16643558,
	olive: 8421376,
	olivedrab: 7048739,
	orange: 16753920,
	orangered: 16729344,
	orchid: 14315734,
	palegoldenrod: 15657130,
	palegreen: 10025880,
	paleturquoise: 11529966,
	palevioletred: 14381203,
	papayawhip: 16773077,
	peachpuff: 16767673,
	peru: 13468991,
	pink: 16761035,
	plum: 14524637,
	powderblue: 11591910,
	purple: 8388736,
	rebeccapurple: 6697881,
	red: 16711680,
	rosybrown: 12357519,
	royalblue: 4286945,
	saddlebrown: 9127187,
	salmon: 16416882,
	sandybrown: 16032864,
	seagreen: 3050327,
	seashell: 16774638,
	sienna: 10506797,
	silver: 12632256,
	skyblue: 8900331,
	slateblue: 6970061,
	slategray: 7372944,
	slategrey: 7372944,
	snow: 16775930,
	springgreen: 65407,
	steelblue: 4620980,
	tan: 13808780,
	teal: 32896,
	thistle: 14204888,
	tomato: 16737095,
	turquoise: 4251856,
	violet: 15631086,
	wheat: 16113331,
	white: 16777215,
	whitesmoke: 16119285,
	yellow: 16776960,
	yellowgreen: 10145074
};
define(Color, color, {
	copy(channels) {
		return Object.assign(new this.constructor(), this, channels);
	},
	displayable() {
		return this.rgb().displayable();
	},
	hex: color_formatHex,
	formatHex: color_formatHex,
	formatHex8: color_formatHex8,
	formatHsl: color_formatHsl,
	formatRgb: color_formatRgb,
	toString: color_formatRgb
});
function color_formatHex() {
	return this.rgb().formatHex();
}
function color_formatHex8() {
	return this.rgb().formatHex8();
}
function color_formatHsl() {
	return hslConvert(this).formatHsl();
}
function color_formatRgb() {
	return this.rgb().formatRgb();
}
function color(format) {
	var m, l;
	format = (format + "").trim().toLowerCase();
	return (m = reHex.exec(format)) ? (l = m[1].length, m = parseInt(m[1], 16), l === 6 ? rgbn(m) : l === 3 ? new Rgb(m >> 8 & 15 | m >> 4 & 240, m >> 4 & 15 | m & 240, (m & 15) << 4 | m & 15, 1) : l === 8 ? rgba(m >> 24 & 255, m >> 16 & 255, m >> 8 & 255, (m & 255) / 255) : l === 4 ? rgba(m >> 12 & 15 | m >> 8 & 240, m >> 8 & 15 | m >> 4 & 240, m >> 4 & 15 | m & 240, ((m & 15) << 4 | m & 15) / 255) : null) : (m = reRgbInteger.exec(format)) ? new Rgb(m[1], m[2], m[3], 1) : (m = reRgbPercent.exec(format)) ? new Rgb(m[1] * 255 / 100, m[2] * 255 / 100, m[3] * 255 / 100, 1) : (m = reRgbaInteger.exec(format)) ? rgba(m[1], m[2], m[3], m[4]) : (m = reRgbaPercent.exec(format)) ? rgba(m[1] * 255 / 100, m[2] * 255 / 100, m[3] * 255 / 100, m[4]) : (m = reHslPercent.exec(format)) ? hsla(m[1], m[2] / 100, m[3] / 100, 1) : (m = reHslaPercent.exec(format)) ? hsla(m[1], m[2] / 100, m[3] / 100, m[4]) : named.hasOwnProperty(format) ? rgbn(named[format]) : format === "transparent" ? new Rgb(NaN, NaN, NaN, 0) : null;
}
function rgbn(n) {
	return new Rgb(n >> 16 & 255, n >> 8 & 255, n & 255, 1);
}
function rgba(r, g, b, a) {
	if (a <= 0) r = g = b = NaN;
	return new Rgb(r, g, b, a);
}
function rgbConvert(o) {
	if (!(o instanceof Color)) o = color(o);
	if (!o) return new Rgb();
	o = o.rgb();
	return new Rgb(o.r, o.g, o.b, o.opacity);
}
function rgb$1(r, g, b, opacity) {
	return arguments.length === 1 ? rgbConvert(r) : new Rgb(r, g, b, opacity == null ? 1 : opacity);
}
function Rgb(r, g, b, opacity) {
	this.r = +r;
	this.g = +g;
	this.b = +b;
	this.opacity = +opacity;
}
define(Rgb, rgb$1, extend(Color, {
	brighter(k) {
		k = k == null ? brighter : Math.pow(brighter, k);
		return new Rgb(this.r * k, this.g * k, this.b * k, this.opacity);
	},
	darker(k) {
		k = k == null ? darker : Math.pow(darker, k);
		return new Rgb(this.r * k, this.g * k, this.b * k, this.opacity);
	},
	rgb() {
		return this;
	},
	clamp() {
		return new Rgb(clampi(this.r), clampi(this.g), clampi(this.b), clampa(this.opacity));
	},
	displayable() {
		return -.5 <= this.r && this.r < 255.5 && -.5 <= this.g && this.g < 255.5 && -.5 <= this.b && this.b < 255.5 && 0 <= this.opacity && this.opacity <= 1;
	},
	hex: rgb_formatHex,
	formatHex: rgb_formatHex,
	formatHex8: rgb_formatHex8,
	formatRgb: rgb_formatRgb,
	toString: rgb_formatRgb
}));
function rgb_formatHex() {
	return `#${hex(this.r)}${hex(this.g)}${hex(this.b)}`;
}
function rgb_formatHex8() {
	return `#${hex(this.r)}${hex(this.g)}${hex(this.b)}${hex((isNaN(this.opacity) ? 1 : this.opacity) * 255)}`;
}
function rgb_formatRgb() {
	const a = clampa(this.opacity);
	return `${a === 1 ? "rgb(" : "rgba("}${clampi(this.r)}, ${clampi(this.g)}, ${clampi(this.b)}${a === 1 ? ")" : `, ${a})`}`;
}
function clampa(opacity) {
	return isNaN(opacity) ? 1 : Math.max(0, Math.min(1, opacity));
}
function clampi(value) {
	return Math.max(0, Math.min(255, Math.round(value) || 0));
}
function hex(value) {
	value = clampi(value);
	return (value < 16 ? "0" : "") + value.toString(16);
}
function hsla(h, s, l, a) {
	if (a <= 0) h = s = l = NaN;
	else if (l <= 0 || l >= 1) h = s = NaN;
	else if (s <= 0) h = NaN;
	return new Hsl(h, s, l, a);
}
function hslConvert(o) {
	if (o instanceof Hsl) return new Hsl(o.h, o.s, o.l, o.opacity);
	if (!(o instanceof Color)) o = color(o);
	if (!o) return new Hsl();
	if (o instanceof Hsl) return o;
	o = o.rgb();
	var r = o.r / 255, g = o.g / 255, b = o.b / 255, min = Math.min(r, g, b), max = Math.max(r, g, b), h = NaN, s = max - min, l = (max + min) / 2;
	if (s) {
		if (r === max) h = (g - b) / s + (g < b) * 6;
		else if (g === max) h = (b - r) / s + 2;
		else h = (r - g) / s + 4;
		s /= l < .5 ? max + min : 2 - max - min;
		h *= 60;
	} else s = l > 0 && l < 1 ? 0 : h;
	return new Hsl(h, s, l, o.opacity);
}
function hsl$1(h, s, l, opacity) {
	return arguments.length === 1 ? hslConvert(h) : new Hsl(h, s, l, opacity == null ? 1 : opacity);
}
function Hsl(h, s, l, opacity) {
	this.h = +h;
	this.s = +s;
	this.l = +l;
	this.opacity = +opacity;
}
define(Hsl, hsl$1, extend(Color, {
	brighter(k) {
		k = k == null ? brighter : Math.pow(brighter, k);
		return new Hsl(this.h, this.s, this.l * k, this.opacity);
	},
	darker(k) {
		k = k == null ? darker : Math.pow(darker, k);
		return new Hsl(this.h, this.s, this.l * k, this.opacity);
	},
	rgb() {
		var h = this.h % 360 + (this.h < 0) * 360, s = isNaN(h) || isNaN(this.s) ? 0 : this.s, l = this.l, m2 = l + (l < .5 ? l : 1 - l) * s, m1 = 2 * l - m2;
		return new Rgb(hsl2rgb(h >= 240 ? h - 240 : h + 120, m1, m2), hsl2rgb(h, m1, m2), hsl2rgb(h < 120 ? h + 240 : h - 120, m1, m2), this.opacity);
	},
	clamp() {
		return new Hsl(clamph(this.h), clampt(this.s), clampt(this.l), clampa(this.opacity));
	},
	displayable() {
		return (0 <= this.s && this.s <= 1 || isNaN(this.s)) && 0 <= this.l && this.l <= 1 && 0 <= this.opacity && this.opacity <= 1;
	},
	formatHsl() {
		const a = clampa(this.opacity);
		return `${a === 1 ? "hsl(" : "hsla("}${clamph(this.h)}, ${clampt(this.s) * 100}%, ${clampt(this.l) * 100}%${a === 1 ? ")" : `, ${a})`}`;
	}
}));
function clamph(value) {
	value = (value || 0) % 360;
	return value < 0 ? value + 360 : value;
}
function clampt(value) {
	return Math.max(0, Math.min(1, value || 0));
}
function hsl2rgb(h, m1, m2) {
	return (h < 60 ? m1 + (m2 - m1) * h / 60 : h < 180 ? m2 : h < 240 ? m1 + (m2 - m1) * (240 - h) / 60 : m1) * 255;
}
const radians = Math.PI / 180;
const degrees$1 = 180 / Math.PI;
const K$1 = 18, Xn$2 = .96422, Yn$2 = 1, Zn$2 = .82521, t0 = 4 / 29, t1 = 6 / 29, t2 = 3 * t1 * t1, t3 = t1 * t1 * t1;
function labConvert(o) {
	if (o instanceof Lab) return new Lab(o.l, o.a, o.b, o.opacity);
	if (o instanceof Hcl) return hcl2lab(o);
	if (!(o instanceof Rgb)) o = rgbConvert(o);
	var r = rgb2lrgb(o.r), g = rgb2lrgb(o.g), b = rgb2lrgb(o.b), y = xyz2lab((.2225045 * r + .7168786 * g + .0606169 * b) / Yn$2), x, z;
	if (r === g && g === b) x = z = y;
	else {
		x = xyz2lab((.4360747 * r + .3850649 * g + .1430804 * b) / Xn$2);
		z = xyz2lab((.0139322 * r + .0971045 * g + .7141733 * b) / Zn$2);
	}
	return new Lab(116 * y - 16, 500 * (x - y), 200 * (y - z), o.opacity);
}
function lab(l, a, b, opacity) {
	return arguments.length === 1 ? labConvert(l) : new Lab(l, a, b, opacity == null ? 1 : opacity);
}
function Lab(l, a, b, opacity) {
	this.l = +l;
	this.a = +a;
	this.b = +b;
	this.opacity = +opacity;
}
define(Lab, lab, extend(Color, {
	brighter(k) {
		return new Lab(this.l + K$1 * (k == null ? 1 : k), this.a, this.b, this.opacity);
	},
	darker(k) {
		return new Lab(this.l - K$1 * (k == null ? 1 : k), this.a, this.b, this.opacity);
	},
	rgb() {
		var y = (this.l + 16) / 116, x = isNaN(this.a) ? y : y + this.a / 500, z = isNaN(this.b) ? y : y - this.b / 200;
		x = Xn$2 * lab2xyz(x);
		y = Yn$2 * lab2xyz(y);
		z = Zn$2 * lab2xyz(z);
		return new Rgb(lrgb2rgb(3.1338561 * x - 1.6168667 * y - .4906146 * z), lrgb2rgb(-.9787684 * x + 1.9161415 * y + .033454 * z), lrgb2rgb(.0719453 * x - .2289914 * y + 1.4052427 * z), this.opacity);
	}
}));
function xyz2lab(t) {
	return t > t3 ? Math.pow(t, 1 / 3) : t / t2 + t0;
}
function lab2xyz(t) {
	return t > t1 ? t * t * t : t2 * (t - t0);
}
function lrgb2rgb(x) {
	return 255 * (x <= .0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - .055);
}
function rgb2lrgb(x) {
	return (x /= 255) <= .04045 ? x / 12.92 : Math.pow((x + .055) / 1.055, 2.4);
}
function hclConvert(o) {
	if (o instanceof Hcl) return new Hcl(o.h, o.c, o.l, o.opacity);
	if (!(o instanceof Lab)) o = labConvert(o);
	if (o.a === 0 && o.b === 0) return new Hcl(NaN, 0 < o.l && o.l < 100 ? 0 : NaN, o.l, o.opacity);
	var h = Math.atan2(o.b, o.a) * degrees$1;
	return new Hcl(h < 0 ? h + 360 : h, Math.sqrt(o.a * o.a + o.b * o.b), o.l, o.opacity);
}
function hcl$1(h, c, l, opacity) {
	return arguments.length === 1 ? hclConvert(h) : new Hcl(h, c, l, opacity == null ? 1 : opacity);
}
function Hcl(h, c, l, opacity) {
	this.h = +h;
	this.c = +c;
	this.l = +l;
	this.opacity = +opacity;
}
function hcl2lab(o) {
	if (isNaN(o.h)) return new Lab(o.l, 0, 0, o.opacity);
	var h = o.h * radians;
	return new Lab(o.l, Math.cos(h) * o.c, Math.sin(h) * o.c, o.opacity);
}
define(Hcl, hcl$1, extend(Color, {
	brighter(k) {
		return new Hcl(this.h, this.c, this.l + K$1 * (k == null ? 1 : k), this.opacity);
	},
	darker(k) {
		return new Hcl(this.h, this.c, this.l - K$1 * (k == null ? 1 : k), this.opacity);
	},
	rgb() {
		return hcl2lab(this).rgb();
	}
}));
var A$1 = -.14861, B = 1.78277, C = -.29227, D$1 = -.90649, E = 1.97294, ED = E * D$1, EB = E * B, BC_DA = B * C - D$1 * A$1;
function cubehelixConvert(o) {
	if (o instanceof Cubehelix) return new Cubehelix(o.h, o.s, o.l, o.opacity);
	if (!(o instanceof Rgb)) o = rgbConvert(o);
	var r = o.r / 255, g = o.g / 255, b = o.b / 255, l = (BC_DA * b + ED * r - EB * g) / (BC_DA + ED - EB), bl = b - l, k = (E * (g - l) - C * bl) / D$1, s = Math.sqrt(k * k + bl * bl) / (E * l * (1 - l)), h = s ? Math.atan2(k, bl) * degrees$1 - 120 : NaN;
	return new Cubehelix(h < 0 ? h + 360 : h, s, l, o.opacity);
}
function cubehelix$1(h, s, l, opacity) {
	return arguments.length === 1 ? cubehelixConvert(h) : new Cubehelix(h, s, l, opacity == null ? 1 : opacity);
}
function Cubehelix(h, s, l, opacity) {
	this.h = +h;
	this.s = +s;
	this.l = +l;
	this.opacity = +opacity;
}
define(Cubehelix, cubehelix$1, extend(Color, {
	brighter(k) {
		k = k == null ? brighter : Math.pow(brighter, k);
		return new Cubehelix(this.h, this.s, this.l * k, this.opacity);
	},
	darker(k) {
		k = k == null ? darker : Math.pow(darker, k);
		return new Cubehelix(this.h, this.s, this.l * k, this.opacity);
	},
	rgb() {
		var h = isNaN(this.h) ? 0 : (this.h + 120) * radians, l = +this.l, a = isNaN(this.s) ? 0 : this.s * l * (1 - l), cosh = Math.cos(h), sinh = Math.sin(h);
		return new Rgb(255 * (l + a * (A$1 * cosh + B * sinh)), 255 * (l + a * (C * cosh + D$1 * sinh)), 255 * (l + a * (E * cosh)), this.opacity);
	}
}));
var constant$1 = (x) => () => x;
function linear(a, d) {
	return function(t) {
		return a + t * d;
	};
}
function exponential(a, b, y) {
	return a = Math.pow(a, y), b = Math.pow(b, y) - a, y = 1 / y, function(t) {
		return Math.pow(a + t * b, y);
	};
}
function hue$1(a, b) {
	var d = b - a;
	return d ? linear(a, d > 180 || d < -180 ? d - 360 * Math.round(d / 360) : d) : constant$1(isNaN(a) ? b : a);
}
function gamma(y) {
	return (y = +y) === 1 ? nogamma : function(a, b) {
		return b - a ? exponential(a, b, y) : constant$1(isNaN(a) ? b : a);
	};
}
function nogamma(a, b) {
	var d = b - a;
	return d ? linear(a, d) : constant$1(isNaN(a) ? b : a);
}
var rgb = (function rgbGamma(y) {
	var color = gamma(y);
	function rgb(start, end) {
		var r = color((start = rgb$1(start)).r, (end = rgb$1(end)).r), g = color(start.g, end.g), b = color(start.b, end.b), opacity = nogamma(start.opacity, end.opacity);
		return function(t) {
			start.r = r(t);
			start.g = g(t);
			start.b = b(t);
			start.opacity = opacity(t);
			return start + "";
		};
	}
	rgb.gamma = rgbGamma;
	return rgb;
})(1);
function numberArray(a, b) {
	if (!b) b = [];
	var n = a ? Math.min(b.length, a.length) : 0, c = b.slice(), i;
	return function(t) {
		for (i = 0; i < n; ++i) c[i] = a[i] * (1 - t) + b[i] * t;
		return c;
	};
}
function isNumberArray(x) {
	return ArrayBuffer.isView(x) && !(x instanceof DataView);
}
function genericArray(a, b) {
	var nb = b ? b.length : 0, na = a ? Math.min(nb, a.length) : 0, x = new Array(na), c = new Array(nb), i;
	for (i = 0; i < na; ++i) x[i] = value(a[i], b[i]);
	for (; i < nb; ++i) c[i] = b[i];
	return function(t) {
		for (i = 0; i < na; ++i) c[i] = x[i](t);
		return c;
	};
}
function date(a, b) {
	var d = /* @__PURE__ */ new Date();
	return a = +a, b = +b, function(t) {
		return d.setTime(a * (1 - t) + b * t), d;
	};
}
function number(a, b) {
	return a = +a, b = +b, function(t) {
		return a * (1 - t) + b * t;
	};
}
function object(a, b) {
	var i = {}, c = {}, k;
	if (a === null || typeof a !== "object") a = {};
	if (b === null || typeof b !== "object") b = {};
	for (k in b) if (k in a) i[k] = value(a[k], b[k]);
	else c[k] = b[k];
	return function(t) {
		for (k in i) c[k] = i[k](t);
		return c;
	};
}
var reA = /[-+]?(?:\d+\.?\d*|\.?\d+)(?:[eE][-+]?\d+)?/g, reB = new RegExp(reA.source, "g");
function zero(b) {
	return function() {
		return b;
	};
}
function one(b) {
	return function(t) {
		return b(t) + "";
	};
}
function string(a, b) {
	var bi = reA.lastIndex = reB.lastIndex = 0, am, bm, bs, i = -1, s = [], q = [];
	a = a + "", b = b + "";
	while ((am = reA.exec(a)) && (bm = reB.exec(b))) {
		if ((bs = bm.index) > bi) {
			bs = b.slice(bi, bs);
			if (s[i]) s[i] += bs;
			else s[++i] = bs;
		}
		if ((am = am[0]) === (bm = bm[0])) if (s[i]) s[i] += bm;
		else s[++i] = bm;
		else {
			s[++i] = null;
			q.push({
				i,
				x: number(am, bm)
			});
		}
		bi = reB.lastIndex;
	}
	if (bi < b.length) {
		bs = b.slice(bi);
		if (s[i]) s[i] += bs;
		else s[++i] = bs;
	}
	return s.length < 2 ? q[0] ? one(q[0].x) : zero(b) : (b = q.length, function(t) {
		for (var i = 0, o; i < b; ++i) s[(o = q[i]).i] = o.x(t);
		return s.join("");
	});
}
function value(a, b) {
	var t = typeof b, c;
	return b == null || t === "boolean" ? constant$1(b) : (t === "number" ? number : t === "string" ? (c = color(b)) ? (b = c, rgb) : string : b instanceof color ? rgb : b instanceof Date ? date : isNumberArray(b) ? numberArray : Array.isArray(b) ? genericArray : typeof b.valueOf !== "function" && typeof b.toString !== "function" || isNaN(b) ? object : number)(a, b);
}
var degrees = 180 / Math.PI;
var identity$2 = {
	translateX: 0,
	translateY: 0,
	rotate: 0,
	skewX: 0,
	scaleX: 1,
	scaleY: 1
};
function decompose(a, b, c, d, e, f) {
	var scaleX, scaleY, skewX;
	if (scaleX = Math.sqrt(a * a + b * b)) a /= scaleX, b /= scaleX;
	if (skewX = a * c + b * d) c -= a * skewX, d -= b * skewX;
	if (scaleY = Math.sqrt(c * c + d * d)) c /= scaleY, d /= scaleY, skewX /= scaleY;
	if (a * d < b * c) a = -a, b = -b, skewX = -skewX, scaleX = -scaleX;
	return {
		translateX: e,
		translateY: f,
		rotate: Math.atan2(b, a) * degrees,
		skewX: Math.atan(skewX) * degrees,
		scaleX,
		scaleY
	};
}
var svgNode;
function parseCss(value) {
	const m = new (typeof DOMMatrix === "function" ? DOMMatrix : WebKitCSSMatrix)(value + "");
	return m.isIdentity ? identity$2 : decompose(m.a, m.b, m.c, m.d, m.e, m.f);
}
function parseSvg(value) {
	if (value == null) return identity$2;
	if (!svgNode) svgNode = document.createElementNS("http://www.w3.org/2000/svg", "g");
	svgNode.setAttribute("transform", value);
	if (!(value = svgNode.transform.baseVal.consolidate())) return identity$2;
	value = value.matrix;
	return decompose(value.a, value.b, value.c, value.d, value.e, value.f);
}
function interpolateTransform(parse, pxComma, pxParen, degParen) {
	function pop(s) {
		return s.length ? s.pop() + " " : "";
	}
	function translate(xa, ya, xb, yb, s, q) {
		if (xa !== xb || ya !== yb) {
			var i = s.push("translate(", null, pxComma, null, pxParen);
			q.push({
				i: i - 4,
				x: number(xa, xb)
			}, {
				i: i - 2,
				x: number(ya, yb)
			});
		} else if (xb || yb) s.push("translate(" + xb + pxComma + yb + pxParen);
	}
	function rotate(a, b, s, q) {
		if (a !== b) {
			if (a - b > 180) b += 360;
			else if (b - a > 180) a += 360;
			q.push({
				i: s.push(pop(s) + "rotate(", null, degParen) - 2,
				x: number(a, b)
			});
		} else if (b) s.push(pop(s) + "rotate(" + b + degParen);
	}
	function skewX(a, b, s, q) {
		if (a !== b) q.push({
			i: s.push(pop(s) + "skewX(", null, degParen) - 2,
			x: number(a, b)
		});
		else if (b) s.push(pop(s) + "skewX(" + b + degParen);
	}
	function scale(xa, ya, xb, yb, s, q) {
		if (xa !== xb || ya !== yb) {
			var i = s.push(pop(s) + "scale(", null, ",", null, ")");
			q.push({
				i: i - 4,
				x: number(xa, xb)
			}, {
				i: i - 2,
				x: number(ya, yb)
			});
		} else if (xb !== 1 || yb !== 1) s.push(pop(s) + "scale(" + xb + "," + yb + ")");
	}
	return function(a, b) {
		var s = [], q = [];
		a = parse(a), b = parse(b);
		translate(a.translateX, a.translateY, b.translateX, b.translateY, s, q);
		rotate(a.rotate, b.rotate, s, q);
		skewX(a.skewX, b.skewX, s, q);
		scale(a.scaleX, a.scaleY, b.scaleX, b.scaleY, s, q);
		a = b = null;
		return function(t) {
			var i = -1, n = q.length, o;
			while (++i < n) s[(o = q[i]).i] = o.x(t);
			return s.join("");
		};
	};
}
var interpolateTransformCss = interpolateTransform(parseCss, "px, ", "px)", "deg)");
var interpolateTransformSvg = interpolateTransform(parseSvg, ", ", ")", ")");
var epsilon2 = 1e-12;
function cosh(x) {
	return ((x = Math.exp(x)) + 1 / x) / 2;
}
function sinh(x) {
	return ((x = Math.exp(x)) - 1 / x) / 2;
}
function tanh(x) {
	return ((x = Math.exp(2 * x)) - 1) / (x + 1);
}
var zoom$1 = (function zoomRho(rho, rho2, rho4) {
	function zoom(p0, p1) {
		var ux0 = p0[0], uy0 = p0[1], w0 = p0[2], ux1 = p1[0], uy1 = p1[1], w1 = p1[2], dx = ux1 - ux0, dy = uy1 - uy0, d2 = dx * dx + dy * dy, i, S;
		if (d2 < epsilon2) {
			S = Math.log(w1 / w0) / rho;
			i = function(t) {
				return [
					ux0 + t * dx,
					uy0 + t * dy,
					w0 * Math.exp(rho * t * S)
				];
			};
		} else {
			var d1 = Math.sqrt(d2), b0 = (w1 * w1 - w0 * w0 + rho4 * d2) / (2 * w0 * rho2 * d1), b1 = (w1 * w1 - w0 * w0 - rho4 * d2) / (2 * w1 * rho2 * d1), r0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0);
			S = (Math.log(Math.sqrt(b1 * b1 + 1) - b1) - r0) / rho;
			i = function(t) {
				var s = t * S, coshr0 = cosh(r0), u = w0 / (rho2 * d1) * (coshr0 * tanh(rho * s + r0) - sinh(r0));
				return [
					ux0 + u * dx,
					uy0 + u * dy,
					w0 * coshr0 / cosh(rho * s + r0)
				];
			};
		}
		i.duration = Math.abs(S) * 1e3 * rho / Math.SQRT2;
		return i;
	}
	zoom.rho = function(_) {
		var _1 = Math.max(.001, +_), _2 = _1 * _1;
		return zoomRho(_1, _2, _2 * _2);
	};
	return zoom;
})(Math.SQRT2, 2, 4);
function cubehelix(hue) {
	return (function cubehelixGamma(y) {
		y = +y;
		function cubehelix(start, end) {
			var h = hue((start = cubehelix$1(start)).h, (end = cubehelix$1(end)).h), s = nogamma(start.s, end.s), l = nogamma(start.l, end.l), opacity = nogamma(start.opacity, end.opacity);
			return function(t) {
				start.h = h(t);
				start.s = s(t);
				start.l = l(Math.pow(t, y));
				start.opacity = opacity(t);
				return start + "";
			};
		}
		cubehelix.gamma = cubehelixGamma;
		return cubehelix;
	})(1);
}
cubehelix(hue$1);
cubehelix(nogamma);
//#endregion
//#region extensions/axioren-orchestrator/node_modules/d3-timer/dist/d3-timer.mjs
var frame = 0, timeout$1 = 0, interval$1 = 0, pokeDelay = 1e3, taskHead, taskTail, clockLast = 0, clockNow = 0, clockSkew = 0, clock = typeof performance === "object" && performance.now ? performance : Date, setFrame = typeof window === "object" && window.requestAnimationFrame ? window.requestAnimationFrame.bind(window) : function(f) {
	setTimeout(f, 17);
};
function now() {
	return clockNow || (setFrame(clearNow), clockNow = clock.now() + clockSkew);
}
function clearNow() {
	clockNow = 0;
}
function Timer() {
	this._call = this._time = this._next = null;
}
Timer.prototype = timer.prototype = {
	constructor: Timer,
	restart: function(callback, delay, time) {
		if (typeof callback !== "function") throw new TypeError("callback is not a function");
		time = (time == null ? now() : +time) + (delay == null ? 0 : +delay);
		if (!this._next && taskTail !== this) {
			if (taskTail) taskTail._next = this;
			else taskHead = this;
			taskTail = this;
		}
		this._call = callback;
		this._time = time;
		sleep();
	},
	stop: function() {
		if (this._call) {
			this._call = null;
			this._time = Infinity;
			sleep();
		}
	}
};
function timer(callback, delay, time) {
	var t = new Timer();
	t.restart(callback, delay, time);
	return t;
}
function timerFlush() {
	now();
	++frame;
	var t = taskHead, e;
	while (t) {
		if ((e = clockNow - t._time) >= 0) t._call.call(void 0, e);
		t = t._next;
	}
	--frame;
}
function wake() {
	clockNow = (clockLast = clock.now()) + clockSkew;
	frame = timeout$1 = 0;
	try {
		timerFlush();
	} finally {
		frame = 0;
		nap();
		clockNow = 0;
	}
}
function poke() {
	var now = clock.now(), delay = now - clockLast;
	if (delay > pokeDelay) clockSkew -= delay, clockLast = now;
}
function nap() {
	var t0, t1 = taskHead, t2, time = Infinity;
	while (t1) if (t1._call) {
		if (time > t1._time) time = t1._time;
		t0 = t1, t1 = t1._next;
	} else {
		t2 = t1._next, t1._next = null;
		t1 = t0 ? t0._next = t2 : taskHead = t2;
	}
	taskTail = t0;
	sleep(time);
}
function sleep(time) {
	if (frame) return;
	if (timeout$1) timeout$1 = clearTimeout(timeout$1);
	if (time - clockNow > 24) {
		if (time < Infinity) timeout$1 = setTimeout(wake, Math.ceil(time - clock.now() - clockSkew) + 1);
		if (interval$1) interval$1 = clearInterval(interval$1);
	} else {
		if (!interval$1) clockLast = clock.now(), interval$1 = setInterval(poke, pokeDelay);
		frame = 1, setFrame(wake);
	}
}
function timeout(callback, delay, time) {
	var t = new Timer();
	delay = delay == null ? 0 : +delay;
	t.restart((elapsed) => {
		t.stop();
		callback(elapsed + delay);
	}, delay, time);
	return t;
}
//#endregion
//#region extensions/axioren-orchestrator/node_modules/d3-ease/dist/d3-ease.mjs
function cubicInOut(t) {
	return ((t *= 2) <= 1 ? t * t * t : (t -= 2) * t * t + 2) / 2;
}
var exponent = 3;
(function custom(e) {
	e = +e;
	function polyIn(t) {
		return Math.pow(t, e);
	}
	polyIn.exponent = custom;
	return polyIn;
})(exponent);
(function custom(e) {
	e = +e;
	function polyOut(t) {
		return 1 - Math.pow(1 - t, e);
	}
	polyOut.exponent = custom;
	return polyOut;
})(exponent);
(function custom(e) {
	e = +e;
	function polyInOut(t) {
		return ((t *= 2) <= 1 ? Math.pow(t, e) : 2 - Math.pow(2 - t, e)) / 2;
	}
	polyInOut.exponent = custom;
	return polyInOut;
})(exponent);
Math.PI / 2;
function tpmt(x) {
	return (Math.pow(2, -10 * x) - .0009765625) * 1.0009775171065494;
}
var b1 = 4 / 11;
1 / b1 / b1;
var overshoot = 1.70158;
(function custom(s) {
	s = +s;
	function backIn(t) {
		return (t = +t) * t * (s * (t - 1) + t);
	}
	backIn.overshoot = custom;
	return backIn;
})(overshoot);
(function custom(s) {
	s = +s;
	function backOut(t) {
		return --t * t * ((t + 1) * s + t) + 1;
	}
	backOut.overshoot = custom;
	return backOut;
})(overshoot);
(function custom(s) {
	s = +s;
	function backInOut(t) {
		return ((t *= 2) < 1 ? t * t * ((s + 1) * t - s) : (t -= 2) * t * ((s + 1) * t + s) + 2) / 2;
	}
	backInOut.overshoot = custom;
	return backInOut;
})(overshoot);
var tau = 2 * Math.PI, amplitude = 1, period = .3;
(function custom(a, p) {
	var s = Math.asin(1 / (a = Math.max(1, a))) * (p /= tau);
	function elasticIn(t) {
		return a * tpmt(- --t) * Math.sin((s - t) / p);
	}
	elasticIn.amplitude = function(a) {
		return custom(a, p * tau);
	};
	elasticIn.period = function(p) {
		return custom(a, p);
	};
	return elasticIn;
})(amplitude, period);
(function custom(a, p) {
	var s = Math.asin(1 / (a = Math.max(1, a))) * (p /= tau);
	function elasticOut(t) {
		return 1 - a * tpmt(t = +t) * Math.sin((t + s) / p);
	}
	elasticOut.amplitude = function(a) {
		return custom(a, p * tau);
	};
	elasticOut.period = function(p) {
		return custom(a, p);
	};
	return elasticOut;
})(amplitude, period);
(function custom(a, p) {
	var s = Math.asin(1 / (a = Math.max(1, a))) * (p /= tau);
	function elasticInOut(t) {
		return ((t = t * 2 - 1) < 0 ? a * tpmt(-t) * Math.sin((s - t) / p) : 2 - a * tpmt(t) * Math.sin((s + t) / p)) / 2;
	}
	elasticInOut.amplitude = function(a) {
		return custom(a, p * tau);
	};
	elasticInOut.period = function(p) {
		return custom(a, p);
	};
	return elasticInOut;
})(amplitude, period);
//#endregion
//#region extensions/axioren-orchestrator/node_modules/d3-transition/dist/d3-transition.mjs
var emptyOn = dispatch("start", "end", "cancel", "interrupt");
var emptyTween = [];
var CREATED = 0;
var SCHEDULED = 1;
var STARTING = 2;
var STARTED = 3;
var RUNNING = 4;
var ENDING = 5;
var ENDED = 6;
function schedule(node, name, id, index, group, timing) {
	var schedules = node.__transition;
	if (!schedules) node.__transition = {};
	else if (id in schedules) return;
	create(node, id, {
		name,
		index,
		group,
		on: emptyOn,
		tween: emptyTween,
		time: timing.time,
		delay: timing.delay,
		duration: timing.duration,
		ease: timing.ease,
		timer: null,
		state: CREATED
	});
}
function init(node, id) {
	var schedule = get(node, id);
	if (schedule.state > CREATED) throw new Error("too late; already scheduled");
	return schedule;
}
function set(node, id) {
	var schedule = get(node, id);
	if (schedule.state > STARTED) throw new Error("too late; already running");
	return schedule;
}
function get(node, id) {
	var schedule = node.__transition;
	if (!schedule || !(schedule = schedule[id])) throw new Error("transition not found");
	return schedule;
}
function create(node, id, self) {
	var schedules = node.__transition, tween;
	schedules[id] = self;
	self.timer = timer(schedule, 0, self.time);
	function schedule(elapsed) {
		self.state = SCHEDULED;
		self.timer.restart(start, self.delay, self.time);
		if (self.delay <= elapsed) start(elapsed - self.delay);
	}
	function start(elapsed) {
		var i, j, n, o;
		if (self.state !== SCHEDULED) return stop();
		for (i in schedules) {
			o = schedules[i];
			if (o.name !== self.name) continue;
			if (o.state === STARTED) return timeout(start);
			if (o.state === RUNNING) {
				o.state = ENDED;
				o.timer.stop();
				o.on.call("interrupt", node, node.__data__, o.index, o.group);
				delete schedules[i];
			} else if (+i < id) {
				o.state = ENDED;
				o.timer.stop();
				o.on.call("cancel", node, node.__data__, o.index, o.group);
				delete schedules[i];
			}
		}
		timeout(function() {
			if (self.state === STARTED) {
				self.state = RUNNING;
				self.timer.restart(tick, self.delay, self.time);
				tick(elapsed);
			}
		});
		self.state = STARTING;
		self.on.call("start", node, node.__data__, self.index, self.group);
		if (self.state !== STARTING) return;
		self.state = STARTED;
		tween = new Array(n = self.tween.length);
		for (i = 0, j = -1; i < n; ++i) if (o = self.tween[i].value.call(node, node.__data__, self.index, self.group)) tween[++j] = o;
		tween.length = j + 1;
	}
	function tick(elapsed) {
		var t = elapsed < self.duration ? self.ease.call(null, elapsed / self.duration) : (self.timer.restart(stop), self.state = ENDING, 1), i = -1, n = tween.length;
		while (++i < n) tween[i].call(node, t);
		if (self.state === ENDING) {
			self.on.call("end", node, node.__data__, self.index, self.group);
			stop();
		}
	}
	function stop() {
		self.state = ENDED;
		self.timer.stop();
		delete schedules[id];
		for (var i in schedules) return;
		delete node.__transition;
	}
}
function interrupt(node, name) {
	var schedules = node.__transition, schedule, active, empty = true, i;
	if (!schedules) return;
	name = name == null ? null : name + "";
	for (i in schedules) {
		if ((schedule = schedules[i]).name !== name) {
			empty = false;
			continue;
		}
		active = schedule.state > STARTING && schedule.state < ENDING;
		schedule.state = ENDED;
		schedule.timer.stop();
		schedule.on.call(active ? "interrupt" : "cancel", node, node.__data__, schedule.index, schedule.group);
		delete schedules[i];
	}
	if (empty) delete node.__transition;
}
function selection_interrupt(name) {
	return this.each(function() {
		interrupt(this, name);
	});
}
function tweenRemove(id, name) {
	var tween0, tween1;
	return function() {
		var schedule = set(this, id), tween = schedule.tween;
		if (tween !== tween0) {
			tween1 = tween0 = tween;
			for (var i = 0, n = tween1.length; i < n; ++i) if (tween1[i].name === name) {
				tween1 = tween1.slice();
				tween1.splice(i, 1);
				break;
			}
		}
		schedule.tween = tween1;
	};
}
function tweenFunction(id, name, value) {
	var tween0, tween1;
	if (typeof value !== "function") throw new Error();
	return function() {
		var schedule = set(this, id), tween = schedule.tween;
		if (tween !== tween0) {
			tween1 = (tween0 = tween).slice();
			for (var t = {
				name,
				value
			}, i = 0, n = tween1.length; i < n; ++i) if (tween1[i].name === name) {
				tween1[i] = t;
				break;
			}
			if (i === n) tween1.push(t);
		}
		schedule.tween = tween1;
	};
}
function transition_tween(name, value) {
	var id = this._id;
	name += "";
	if (arguments.length < 2) {
		var tween = get(this.node(), id).tween;
		for (var i = 0, n = tween.length, t; i < n; ++i) if ((t = tween[i]).name === name) return t.value;
		return null;
	}
	return this.each((value == null ? tweenRemove : tweenFunction)(id, name, value));
}
function tweenValue(transition, name, value) {
	var id = transition._id;
	transition.each(function() {
		var schedule = set(this, id);
		(schedule.value || (schedule.value = {}))[name] = value.apply(this, arguments);
	});
	return function(node) {
		return get(node, id).value[name];
	};
}
function interpolate(a, b) {
	var c;
	return (typeof b === "number" ? number : b instanceof color ? rgb : (c = color(b)) ? (b = c, rgb) : string)(a, b);
}
function attrRemove(name) {
	return function() {
		this.removeAttribute(name);
	};
}
function attrRemoveNS(fullname) {
	return function() {
		this.removeAttributeNS(fullname.space, fullname.local);
	};
}
function attrConstant(name, interpolate, value1) {
	var string00, string1 = value1 + "", interpolate0;
	return function() {
		var string0 = this.getAttribute(name);
		return string0 === string1 ? null : string0 === string00 ? interpolate0 : interpolate0 = interpolate(string00 = string0, value1);
	};
}
function attrConstantNS(fullname, interpolate, value1) {
	var string00, string1 = value1 + "", interpolate0;
	return function() {
		var string0 = this.getAttributeNS(fullname.space, fullname.local);
		return string0 === string1 ? null : string0 === string00 ? interpolate0 : interpolate0 = interpolate(string00 = string0, value1);
	};
}
function attrFunction(name, interpolate, value) {
	var string00, string10, interpolate0;
	return function() {
		var string0, value1 = value(this), string1;
		if (value1 == null) return void this.removeAttribute(name);
		string0 = this.getAttribute(name);
		string1 = value1 + "";
		return string0 === string1 ? null : string0 === string00 && string1 === string10 ? interpolate0 : (string10 = string1, interpolate0 = interpolate(string00 = string0, value1));
	};
}
function attrFunctionNS(fullname, interpolate, value) {
	var string00, string10, interpolate0;
	return function() {
		var string0, value1 = value(this), string1;
		if (value1 == null) return void this.removeAttributeNS(fullname.space, fullname.local);
		string0 = this.getAttributeNS(fullname.space, fullname.local);
		string1 = value1 + "";
		return string0 === string1 ? null : string0 === string00 && string1 === string10 ? interpolate0 : (string10 = string1, interpolate0 = interpolate(string00 = string0, value1));
	};
}
function transition_attr(name, value) {
	var fullname = namespace(name), i = fullname === "transform" ? interpolateTransformSvg : interpolate;
	return this.attrTween(name, typeof value === "function" ? (fullname.local ? attrFunctionNS : attrFunction)(fullname, i, tweenValue(this, "attr." + name, value)) : value == null ? (fullname.local ? attrRemoveNS : attrRemove)(fullname) : (fullname.local ? attrConstantNS : attrConstant)(fullname, i, value));
}
function attrInterpolate(name, i) {
	return function(t) {
		this.setAttribute(name, i.call(this, t));
	};
}
function attrInterpolateNS(fullname, i) {
	return function(t) {
		this.setAttributeNS(fullname.space, fullname.local, i.call(this, t));
	};
}
function attrTweenNS(fullname, value) {
	var t0, i0;
	function tween() {
		var i = value.apply(this, arguments);
		if (i !== i0) t0 = (i0 = i) && attrInterpolateNS(fullname, i);
		return t0;
	}
	tween._value = value;
	return tween;
}
function attrTween(name, value) {
	var t0, i0;
	function tween() {
		var i = value.apply(this, arguments);
		if (i !== i0) t0 = (i0 = i) && attrInterpolate(name, i);
		return t0;
	}
	tween._value = value;
	return tween;
}
function transition_attrTween(name, value) {
	var key = "attr." + name;
	if (arguments.length < 2) return (key = this.tween(key)) && key._value;
	if (value == null) return this.tween(key, null);
	if (typeof value !== "function") throw new Error();
	var fullname = namespace(name);
	return this.tween(key, (fullname.local ? attrTweenNS : attrTween)(fullname, value));
}
function delayFunction(id, value) {
	return function() {
		init(this, id).delay = +value.apply(this, arguments);
	};
}
function delayConstant(id, value) {
	return value = +value, function() {
		init(this, id).delay = value;
	};
}
function transition_delay(value) {
	var id = this._id;
	return arguments.length ? this.each((typeof value === "function" ? delayFunction : delayConstant)(id, value)) : get(this.node(), id).delay;
}
function durationFunction(id, value) {
	return function() {
		set(this, id).duration = +value.apply(this, arguments);
	};
}
function durationConstant(id, value) {
	return value = +value, function() {
		set(this, id).duration = value;
	};
}
function transition_duration(value) {
	var id = this._id;
	return arguments.length ? this.each((typeof value === "function" ? durationFunction : durationConstant)(id, value)) : get(this.node(), id).duration;
}
function easeConstant(id, value) {
	if (typeof value !== "function") throw new Error();
	return function() {
		set(this, id).ease = value;
	};
}
function transition_ease(value) {
	var id = this._id;
	return arguments.length ? this.each(easeConstant(id, value)) : get(this.node(), id).ease;
}
function easeVarying(id, value) {
	return function() {
		var v = value.apply(this, arguments);
		if (typeof v !== "function") throw new Error();
		set(this, id).ease = v;
	};
}
function transition_easeVarying(value) {
	if (typeof value !== "function") throw new Error();
	return this.each(easeVarying(this._id, value));
}
function transition_filter(match) {
	if (typeof match !== "function") match = matcher(match);
	for (var groups = this._groups, m = groups.length, subgroups = new Array(m), j = 0; j < m; ++j) for (var group = groups[j], n = group.length, subgroup = subgroups[j] = [], node, i = 0; i < n; ++i) if ((node = group[i]) && match.call(node, node.__data__, i, group)) subgroup.push(node);
	return new Transition(subgroups, this._parents, this._name, this._id);
}
function transition_merge(transition) {
	if (transition._id !== this._id) throw new Error();
	for (var groups0 = this._groups, groups1 = transition._groups, m0 = groups0.length, m1 = groups1.length, m = Math.min(m0, m1), merges = new Array(m0), j = 0; j < m; ++j) for (var group0 = groups0[j], group1 = groups1[j], n = group0.length, merge = merges[j] = new Array(n), node, i = 0; i < n; ++i) if (node = group0[i] || group1[i]) merge[i] = node;
	for (; j < m0; ++j) merges[j] = groups0[j];
	return new Transition(merges, this._parents, this._name, this._id);
}
function start(name) {
	return (name + "").trim().split(/^|\s+/).every(function(t) {
		var i = t.indexOf(".");
		if (i >= 0) t = t.slice(0, i);
		return !t || t === "start";
	});
}
function onFunction(id, name, listener) {
	var on0, on1, sit = start(name) ? init : set;
	return function() {
		var schedule = sit(this, id), on = schedule.on;
		if (on !== on0) (on1 = (on0 = on).copy()).on(name, listener);
		schedule.on = on1;
	};
}
function transition_on(name, listener) {
	var id = this._id;
	return arguments.length < 2 ? get(this.node(), id).on.on(name) : this.each(onFunction(id, name, listener));
}
function removeFunction(id) {
	return function() {
		var parent = this.parentNode;
		for (var i in this.__transition) if (+i !== id) return;
		if (parent) parent.removeChild(this);
	};
}
function transition_remove() {
	return this.on("end.remove", removeFunction(this._id));
}
function transition_select(select) {
	var name = this._name, id = this._id;
	if (typeof select !== "function") select = selector(select);
	for (var groups = this._groups, m = groups.length, subgroups = new Array(m), j = 0; j < m; ++j) for (var group = groups[j], n = group.length, subgroup = subgroups[j] = new Array(n), node, subnode, i = 0; i < n; ++i) if ((node = group[i]) && (subnode = select.call(node, node.__data__, i, group))) {
		if ("__data__" in node) subnode.__data__ = node.__data__;
		subgroup[i] = subnode;
		schedule(subgroup[i], name, id, i, subgroup, get(node, id));
	}
	return new Transition(subgroups, this._parents, name, id);
}
function transition_selectAll(select) {
	var name = this._name, id = this._id;
	if (typeof select !== "function") select = selectorAll(select);
	for (var groups = this._groups, m = groups.length, subgroups = [], parents = [], j = 0; j < m; ++j) for (var group = groups[j], n = group.length, node, i = 0; i < n; ++i) if (node = group[i]) {
		for (var children = select.call(node, node.__data__, i, group), child, inherit = get(node, id), k = 0, l = children.length; k < l; ++k) if (child = children[k]) schedule(child, name, id, k, children, inherit);
		subgroups.push(children);
		parents.push(node);
	}
	return new Transition(subgroups, parents, name, id);
}
var Selection = selection.prototype.constructor;
function transition_selection() {
	return new Selection(this._groups, this._parents);
}
function styleNull(name, interpolate) {
	var string00, string10, interpolate0;
	return function() {
		var string0 = styleValue(this, name), string1 = (this.style.removeProperty(name), styleValue(this, name));
		return string0 === string1 ? null : string0 === string00 && string1 === string10 ? interpolate0 : interpolate0 = interpolate(string00 = string0, string10 = string1);
	};
}
function styleRemove(name) {
	return function() {
		this.style.removeProperty(name);
	};
}
function styleConstant(name, interpolate, value1) {
	var string00, string1 = value1 + "", interpolate0;
	return function() {
		var string0 = styleValue(this, name);
		return string0 === string1 ? null : string0 === string00 ? interpolate0 : interpolate0 = interpolate(string00 = string0, value1);
	};
}
function styleFunction(name, interpolate, value) {
	var string00, string10, interpolate0;
	return function() {
		var string0 = styleValue(this, name), value1 = value(this), string1 = value1 + "";
		if (value1 == null) string1 = value1 = (this.style.removeProperty(name), styleValue(this, name));
		return string0 === string1 ? null : string0 === string00 && string1 === string10 ? interpolate0 : (string10 = string1, interpolate0 = interpolate(string00 = string0, value1));
	};
}
function styleMaybeRemove(id, name) {
	var on0, on1, listener0, key = "style." + name, event = "end." + key, remove;
	return function() {
		var schedule = set(this, id), on = schedule.on, listener = schedule.value[key] == null ? remove || (remove = styleRemove(name)) : void 0;
		if (on !== on0 || listener0 !== listener) (on1 = (on0 = on).copy()).on(event, listener0 = listener);
		schedule.on = on1;
	};
}
function transition_style(name, value, priority) {
	var i = (name += "") === "transform" ? interpolateTransformCss : interpolate;
	return value == null ? this.styleTween(name, styleNull(name, i)).on("end.style." + name, styleRemove(name)) : typeof value === "function" ? this.styleTween(name, styleFunction(name, i, tweenValue(this, "style." + name, value))).each(styleMaybeRemove(this._id, name)) : this.styleTween(name, styleConstant(name, i, value), priority).on("end.style." + name, null);
}
function styleInterpolate(name, i, priority) {
	return function(t) {
		this.style.setProperty(name, i.call(this, t), priority);
	};
}
function styleTween(name, value, priority) {
	var t, i0;
	function tween() {
		var i = value.apply(this, arguments);
		if (i !== i0) t = (i0 = i) && styleInterpolate(name, i, priority);
		return t;
	}
	tween._value = value;
	return tween;
}
function transition_styleTween(name, value, priority) {
	var key = "style." + (name += "");
	if (arguments.length < 2) return (key = this.tween(key)) && key._value;
	if (value == null) return this.tween(key, null);
	if (typeof value !== "function") throw new Error();
	return this.tween(key, styleTween(name, value, priority == null ? "" : priority));
}
function textConstant(value) {
	return function() {
		this.textContent = value;
	};
}
function textFunction(value) {
	return function() {
		var value1 = value(this);
		this.textContent = value1 == null ? "" : value1;
	};
}
function transition_text(value) {
	return this.tween("text", typeof value === "function" ? textFunction(tweenValue(this, "text", value)) : textConstant(value == null ? "" : value + ""));
}
function textInterpolate(i) {
	return function(t) {
		this.textContent = i.call(this, t);
	};
}
function textTween(value) {
	var t0, i0;
	function tween() {
		var i = value.apply(this, arguments);
		if (i !== i0) t0 = (i0 = i) && textInterpolate(i);
		return t0;
	}
	tween._value = value;
	return tween;
}
function transition_textTween(value) {
	var key = "text";
	if (arguments.length < 1) return (key = this.tween(key)) && key._value;
	if (value == null) return this.tween(key, null);
	if (typeof value !== "function") throw new Error();
	return this.tween(key, textTween(value));
}
function transition_transition() {
	var name = this._name, id0 = this._id, id1 = newId();
	for (var groups = this._groups, m = groups.length, j = 0; j < m; ++j) for (var group = groups[j], n = group.length, node, i = 0; i < n; ++i) if (node = group[i]) {
		var inherit = get(node, id0);
		schedule(node, name, id1, i, group, {
			time: inherit.time + inherit.delay + inherit.duration,
			delay: 0,
			duration: inherit.duration,
			ease: inherit.ease
		});
	}
	return new Transition(groups, this._parents, name, id1);
}
function transition_end() {
	var on0, on1, that = this, id = that._id, size = that.size();
	return new Promise(function(resolve, reject) {
		var cancel = { value: reject }, end = { value: function() {
			if (--size === 0) resolve();
		} };
		that.each(function() {
			var schedule = set(this, id), on = schedule.on;
			if (on !== on0) {
				on1 = (on0 = on).copy();
				on1._.cancel.push(cancel);
				on1._.interrupt.push(cancel);
				on1._.end.push(end);
			}
			schedule.on = on1;
		});
		if (size === 0) resolve();
	});
}
var id = 0;
function Transition(groups, parents, name, id) {
	this._groups = groups;
	this._parents = parents;
	this._name = name;
	this._id = id;
}
function transition(name) {
	return selection().transition(name);
}
function newId() {
	return ++id;
}
var selection_prototype = selection.prototype;
Transition.prototype = transition.prototype = {
	constructor: Transition,
	select: transition_select,
	selectAll: transition_selectAll,
	selectChild: selection_prototype.selectChild,
	selectChildren: selection_prototype.selectChildren,
	filter: transition_filter,
	merge: transition_merge,
	selection: transition_selection,
	transition: transition_transition,
	call: selection_prototype.call,
	nodes: selection_prototype.nodes,
	node: selection_prototype.node,
	size: selection_prototype.size,
	empty: selection_prototype.empty,
	each: selection_prototype.each,
	on: transition_on,
	attr: transition_attr,
	attrTween: transition_attrTween,
	style: transition_style,
	styleTween: transition_styleTween,
	text: transition_text,
	textTween: transition_textTween,
	remove: transition_remove,
	tween: transition_tween,
	delay: transition_delay,
	duration: transition_duration,
	ease: transition_ease,
	easeVarying: transition_easeVarying,
	end: transition_end,
	[Symbol.iterator]: selection_prototype[Symbol.iterator]
};
var defaultTiming = {
	time: null,
	delay: 0,
	duration: 250,
	ease: cubicInOut
};
function inherit(node, id) {
	var timing;
	while (!(timing = node.__transition) || !(timing = timing[id])) if (!(node = node.parentNode)) throw new Error(`transition ${id} not found`);
	return timing;
}
function selection_transition(name) {
	var id, timing;
	if (name instanceof Transition) id = name._id, name = name._name;
	else id = newId(), (timing = defaultTiming).time = now(), name = name == null ? null : name + "";
	for (var groups = this._groups, m = groups.length, j = 0; j < m; ++j) for (var group = groups[j], n = group.length, node, i = 0; i < n; ++i) if (node = group[i]) schedule(node, name, id, i, group, timing || inherit(node, id));
	return new Transition(groups, this._parents, name, id);
}
selection.prototype.interrupt = selection_interrupt;
selection.prototype.transition = selection_transition;
//#endregion
//#region extensions/axioren-orchestrator/node_modules/d3-zoom/dist/d3-zoom.mjs
var constant = (x) => () => x;
function ZoomEvent(type, { sourceEvent, target, transform, dispatch }) {
	Object.defineProperties(this, {
		type: {
			value: type,
			enumerable: true,
			configurable: true
		},
		sourceEvent: {
			value: sourceEvent,
			enumerable: true,
			configurable: true
		},
		target: {
			value: target,
			enumerable: true,
			configurable: true
		},
		transform: {
			value: transform,
			enumerable: true,
			configurable: true
		},
		_: { value: dispatch }
	});
}
function Transform(k, x, y) {
	this.k = k;
	this.x = x;
	this.y = y;
}
Transform.prototype = {
	constructor: Transform,
	scale: function(k) {
		return k === 1 ? this : new Transform(this.k * k, this.x, this.y);
	},
	translate: function(x, y) {
		return x === 0 & y === 0 ? this : new Transform(this.k, this.x + this.k * x, this.y + this.k * y);
	},
	apply: function(point) {
		return [point[0] * this.k + this.x, point[1] * this.k + this.y];
	},
	applyX: function(x) {
		return x * this.k + this.x;
	},
	applyY: function(y) {
		return y * this.k + this.y;
	},
	invert: function(location) {
		return [(location[0] - this.x) / this.k, (location[1] - this.y) / this.k];
	},
	invertX: function(x) {
		return (x - this.x) / this.k;
	},
	invertY: function(y) {
		return (y - this.y) / this.k;
	},
	rescaleX: function(x) {
		return x.copy().domain(x.range().map(this.invertX, this).map(x.invert, x));
	},
	rescaleY: function(y) {
		return y.copy().domain(y.range().map(this.invertY, this).map(y.invert, y));
	},
	toString: function() {
		return "translate(" + this.x + "," + this.y + ") scale(" + this.k + ")";
	}
};
var identity$1 = new Transform(1, 0, 0);
transform.prototype = Transform.prototype;
function transform(node) {
	while (!node.__zoom) if (!(node = node.parentNode)) return identity$1;
	return node.__zoom;
}
function nopropagation(event) {
	event.stopImmediatePropagation();
}
function noevent(event) {
	event.preventDefault();
	event.stopImmediatePropagation();
}
function defaultFilter(event) {
	return (!event.ctrlKey || event.type === "wheel") && !event.button;
}
function defaultExtent() {
	var e = this;
	if (e instanceof SVGElement) {
		e = e.ownerSVGElement || e;
		if (e.hasAttribute("viewBox")) {
			e = e.viewBox.baseVal;
			return [[e.x, e.y], [e.x + e.width, e.y + e.height]];
		}
		return [[0, 0], [e.width.baseVal.value, e.height.baseVal.value]];
	}
	return [[0, 0], [e.clientWidth, e.clientHeight]];
}
function defaultTransform() {
	return this.__zoom || identity$1;
}
function defaultWheelDelta(event) {
	return -event.deltaY * (event.deltaMode === 1 ? .05 : event.deltaMode ? 1 : .002) * (event.ctrlKey ? 10 : 1);
}
function defaultTouchable() {
	return navigator.maxTouchPoints || "ontouchstart" in this;
}
function defaultConstrain(transform, extent, translateExtent) {
	var dx0 = transform.invertX(extent[0][0]) - translateExtent[0][0], dx1 = transform.invertX(extent[1][0]) - translateExtent[1][0], dy0 = transform.invertY(extent[0][1]) - translateExtent[0][1], dy1 = transform.invertY(extent[1][1]) - translateExtent[1][1];
	return transform.translate(dx1 > dx0 ? (dx0 + dx1) / 2 : Math.min(0, dx0) || Math.max(0, dx1), dy1 > dy0 ? (dy0 + dy1) / 2 : Math.min(0, dy0) || Math.max(0, dy1));
}
function zoom() {
	var filter = defaultFilter, extent = defaultExtent, constrain = defaultConstrain, wheelDelta = defaultWheelDelta, touchable = defaultTouchable, scaleExtent = [0, Infinity], translateExtent = [[-Infinity, -Infinity], [Infinity, Infinity]], duration = 250, interpolate = zoom$1, listeners = dispatch("start", "zoom", "end"), touchstarting, touchfirst, touchending, touchDelay = 500, wheelDelay = 150, clickDistance2 = 0, tapDistance = 10;
	function zoom(selection) {
		selection.property("__zoom", defaultTransform).on("wheel.zoom", wheeled, { passive: false }).on("mousedown.zoom", mousedowned).on("dblclick.zoom", dblclicked).filter(touchable).on("touchstart.zoom", touchstarted).on("touchmove.zoom", touchmoved).on("touchend.zoom touchcancel.zoom", touchended).style("-webkit-tap-highlight-color", "rgba(0,0,0,0)");
	}
	zoom.transform = function(collection, transform, point, event) {
		var selection = collection.selection ? collection.selection() : collection;
		selection.property("__zoom", defaultTransform);
		if (collection !== selection) schedule(collection, transform, point, event);
		else selection.interrupt().each(function() {
			gesture(this, arguments).event(event).start().zoom(null, typeof transform === "function" ? transform.apply(this, arguments) : transform).end();
		});
	};
	zoom.scaleBy = function(selection, k, p, event) {
		zoom.scaleTo(selection, function() {
			return this.__zoom.k * (typeof k === "function" ? k.apply(this, arguments) : k);
		}, p, event);
	};
	zoom.scaleTo = function(selection, k, p, event) {
		zoom.transform(selection, function() {
			var e = extent.apply(this, arguments), t0 = this.__zoom, p0 = p == null ? centroid(e) : typeof p === "function" ? p.apply(this, arguments) : p, p1 = t0.invert(p0), k1 = typeof k === "function" ? k.apply(this, arguments) : k;
			return constrain(translate(scale(t0, k1), p0, p1), e, translateExtent);
		}, p, event);
	};
	zoom.translateBy = function(selection, x, y, event) {
		zoom.transform(selection, function() {
			return constrain(this.__zoom.translate(typeof x === "function" ? x.apply(this, arguments) : x, typeof y === "function" ? y.apply(this, arguments) : y), extent.apply(this, arguments), translateExtent);
		}, null, event);
	};
	zoom.translateTo = function(selection, x, y, p, event) {
		zoom.transform(selection, function() {
			var e = extent.apply(this, arguments), t = this.__zoom, p0 = p == null ? centroid(e) : typeof p === "function" ? p.apply(this, arguments) : p;
			return constrain(identity$1.translate(p0[0], p0[1]).scale(t.k).translate(typeof x === "function" ? -x.apply(this, arguments) : -x, typeof y === "function" ? -y.apply(this, arguments) : -y), e, translateExtent);
		}, p, event);
	};
	function scale(transform, k) {
		k = Math.max(scaleExtent[0], Math.min(scaleExtent[1], k));
		return k === transform.k ? transform : new Transform(k, transform.x, transform.y);
	}
	function translate(transform, p0, p1) {
		var x = p0[0] - p1[0] * transform.k, y = p0[1] - p1[1] * transform.k;
		return x === transform.x && y === transform.y ? transform : new Transform(transform.k, x, y);
	}
	function centroid(extent) {
		return [(+extent[0][0] + +extent[1][0]) / 2, (+extent[0][1] + +extent[1][1]) / 2];
	}
	function schedule(transition, transform, point, event) {
		transition.on("start.zoom", function() {
			gesture(this, arguments).event(event).start();
		}).on("interrupt.zoom end.zoom", function() {
			gesture(this, arguments).event(event).end();
		}).tween("zoom", function() {
			var that = this, args = arguments, g = gesture(that, args).event(event), e = extent.apply(that, args), p = point == null ? centroid(e) : typeof point === "function" ? point.apply(that, args) : point, w = Math.max(e[1][0] - e[0][0], e[1][1] - e[0][1]), a = that.__zoom, b = typeof transform === "function" ? transform.apply(that, args) : transform, i = interpolate(a.invert(p).concat(w / a.k), b.invert(p).concat(w / b.k));
			return function(t) {
				if (t === 1) t = b;
				else {
					var l = i(t), k = w / l[2];
					t = new Transform(k, p[0] - l[0] * k, p[1] - l[1] * k);
				}
				g.zoom(null, t);
			};
		});
	}
	function gesture(that, args, clean) {
		return !clean && that.__zooming || new Gesture(that, args);
	}
	function Gesture(that, args) {
		this.that = that;
		this.args = args;
		this.active = 0;
		this.sourceEvent = null;
		this.extent = extent.apply(that, args);
		this.taps = 0;
	}
	Gesture.prototype = {
		event: function(event) {
			if (event) this.sourceEvent = event;
			return this;
		},
		start: function() {
			if (++this.active === 1) {
				this.that.__zooming = this;
				this.emit("start");
			}
			return this;
		},
		zoom: function(key, transform) {
			if (this.mouse && key !== "mouse") this.mouse[1] = transform.invert(this.mouse[0]);
			if (this.touch0 && key !== "touch") this.touch0[1] = transform.invert(this.touch0[0]);
			if (this.touch1 && key !== "touch") this.touch1[1] = transform.invert(this.touch1[0]);
			this.that.__zoom = transform;
			this.emit("zoom");
			return this;
		},
		end: function() {
			if (--this.active === 0) {
				delete this.that.__zooming;
				this.emit("end");
			}
			return this;
		},
		emit: function(type) {
			var d = select(this.that).datum();
			listeners.call(type, this.that, new ZoomEvent(type, {
				sourceEvent: this.sourceEvent,
				target: zoom,
				transform: this.that.__zoom,
				dispatch: listeners
			}), d);
		}
	};
	function wheeled(event, ...args) {
		if (!filter.apply(this, arguments)) return;
		var g = gesture(this, args).event(event), t = this.__zoom, k = Math.max(scaleExtent[0], Math.min(scaleExtent[1], t.k * Math.pow(2, wheelDelta.apply(this, arguments)))), p = pointer(event);
		if (g.wheel) {
			if (g.mouse[0][0] !== p[0] || g.mouse[0][1] !== p[1]) g.mouse[1] = t.invert(g.mouse[0] = p);
			clearTimeout(g.wheel);
		} else if (t.k === k) return;
		else {
			g.mouse = [p, t.invert(p)];
			interrupt(this);
			g.start();
		}
		noevent(event);
		g.wheel = setTimeout(wheelidled, wheelDelay);
		g.zoom("mouse", constrain(translate(scale(t, k), g.mouse[0], g.mouse[1]), g.extent, translateExtent));
		function wheelidled() {
			g.wheel = null;
			g.end();
		}
	}
	function mousedowned(event, ...args) {
		if (touchending || !filter.apply(this, arguments)) return;
		var currentTarget = event.currentTarget, g = gesture(this, args, true).event(event), v = select(event.view).on("mousemove.zoom", mousemoved, true).on("mouseup.zoom", mouseupped, true), p = pointer(event, currentTarget), x0 = event.clientX, y0 = event.clientY;
		nodrag(event.view);
		nopropagation(event);
		g.mouse = [p, this.__zoom.invert(p)];
		interrupt(this);
		g.start();
		function mousemoved(event) {
			noevent(event);
			if (!g.moved) {
				var dx = event.clientX - x0, dy = event.clientY - y0;
				g.moved = dx * dx + dy * dy > clickDistance2;
			}
			g.event(event).zoom("mouse", constrain(translate(g.that.__zoom, g.mouse[0] = pointer(event, currentTarget), g.mouse[1]), g.extent, translateExtent));
		}
		function mouseupped(event) {
			v.on("mousemove.zoom mouseup.zoom", null);
			yesdrag(event.view, g.moved);
			noevent(event);
			g.event(event).end();
		}
	}
	function dblclicked(event, ...args) {
		if (!filter.apply(this, arguments)) return;
		var t0 = this.__zoom, p0 = pointer(event.changedTouches ? event.changedTouches[0] : event, this), p1 = t0.invert(p0), k1 = t0.k * (event.shiftKey ? .5 : 2), t1 = constrain(translate(scale(t0, k1), p0, p1), extent.apply(this, args), translateExtent);
		noevent(event);
		if (duration > 0) select(this).transition().duration(duration).call(schedule, t1, p0, event);
		else select(this).call(zoom.transform, t1, p0, event);
	}
	function touchstarted(event, ...args) {
		if (!filter.apply(this, arguments)) return;
		var touches = event.touches, n = touches.length, g = gesture(this, args, event.changedTouches.length === n).event(event), started, i, t, p;
		nopropagation(event);
		for (i = 0; i < n; ++i) {
			t = touches[i], p = pointer(t, this);
			p = [
				p,
				this.__zoom.invert(p),
				t.identifier
			];
			if (!g.touch0) g.touch0 = p, started = true, g.taps = 1 + !!touchstarting;
			else if (!g.touch1 && g.touch0[2] !== p[2]) g.touch1 = p, g.taps = 0;
		}
		if (touchstarting) touchstarting = clearTimeout(touchstarting);
		if (started) {
			if (g.taps < 2) touchfirst = p[0], touchstarting = setTimeout(function() {
				touchstarting = null;
			}, touchDelay);
			interrupt(this);
			g.start();
		}
	}
	function touchmoved(event, ...args) {
		if (!this.__zooming) return;
		var g = gesture(this, args).event(event), touches = event.changedTouches, n = touches.length, i, t, p, l;
		noevent(event);
		for (i = 0; i < n; ++i) {
			t = touches[i], p = pointer(t, this);
			if (g.touch0 && g.touch0[2] === t.identifier) g.touch0[0] = p;
			else if (g.touch1 && g.touch1[2] === t.identifier) g.touch1[0] = p;
		}
		t = g.that.__zoom;
		if (g.touch1) {
			var p0 = g.touch0[0], l0 = g.touch0[1], p1 = g.touch1[0], l1 = g.touch1[1], dp = (dp = p1[0] - p0[0]) * dp + (dp = p1[1] - p0[1]) * dp, dl = (dl = l1[0] - l0[0]) * dl + (dl = l1[1] - l0[1]) * dl;
			t = scale(t, Math.sqrt(dp / dl));
			p = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2];
			l = [(l0[0] + l1[0]) / 2, (l0[1] + l1[1]) / 2];
		} else if (g.touch0) p = g.touch0[0], l = g.touch0[1];
		else return;
		g.zoom("touch", constrain(translate(t, p, l), g.extent, translateExtent));
	}
	function touchended(event, ...args) {
		if (!this.__zooming) return;
		var g = gesture(this, args).event(event), touches = event.changedTouches, n = touches.length, i, t;
		nopropagation(event);
		if (touchending) clearTimeout(touchending);
		touchending = setTimeout(function() {
			touchending = null;
		}, touchDelay);
		for (i = 0; i < n; ++i) {
			t = touches[i];
			if (g.touch0 && g.touch0[2] === t.identifier) delete g.touch0;
			else if (g.touch1 && g.touch1[2] === t.identifier) delete g.touch1;
		}
		if (g.touch1 && !g.touch0) g.touch0 = g.touch1, delete g.touch1;
		if (g.touch0) g.touch0[1] = this.__zoom.invert(g.touch0[0]);
		else {
			g.end();
			if (g.taps === 2) {
				t = pointer(t, this);
				if (Math.hypot(touchfirst[0] - t[0], touchfirst[1] - t[1]) < tapDistance) {
					var p = select(this).on("dblclick.zoom");
					if (p) p.apply(this, arguments);
				}
			}
		}
	}
	zoom.wheelDelta = function(_) {
		return arguments.length ? (wheelDelta = typeof _ === "function" ? _ : constant(+_), zoom) : wheelDelta;
	};
	zoom.filter = function(_) {
		return arguments.length ? (filter = typeof _ === "function" ? _ : constant(!!_), zoom) : filter;
	};
	zoom.touchable = function(_) {
		return arguments.length ? (touchable = typeof _ === "function" ? _ : constant(!!_), zoom) : touchable;
	};
	zoom.extent = function(_) {
		return arguments.length ? (extent = typeof _ === "function" ? _ : constant([[+_[0][0], +_[0][1]], [+_[1][0], +_[1][1]]]), zoom) : extent;
	};
	zoom.scaleExtent = function(_) {
		return arguments.length ? (scaleExtent[0] = +_[0], scaleExtent[1] = +_[1], zoom) : [scaleExtent[0], scaleExtent[1]];
	};
	zoom.translateExtent = function(_) {
		return arguments.length ? (translateExtent[0][0] = +_[0][0], translateExtent[1][0] = +_[1][0], translateExtent[0][1] = +_[0][1], translateExtent[1][1] = +_[1][1], zoom) : [[translateExtent[0][0], translateExtent[0][1]], [translateExtent[1][0], translateExtent[1][1]]];
	};
	zoom.constrain = function(_) {
		return arguments.length ? (constrain = _, zoom) : constrain;
	};
	zoom.duration = function(_) {
		return arguments.length ? (duration = +_, zoom) : duration;
	};
	zoom.interpolate = function(_) {
		return arguments.length ? (interpolate = _, zoom) : interpolate;
	};
	zoom.on = function() {
		var value = listeners.on.apply(listeners, arguments);
		return value === listeners ? zoom : value;
	};
	zoom.clickDistance = function(_) {
		return arguments.length ? (clickDistance2 = (_ = +_) * _, zoom) : Math.sqrt(clickDistance2);
	};
	zoom.tapDistance = function(_) {
		return arguments.length ? (tapDistance = +_, zoom) : tapDistance;
	};
	return zoom;
}
//#endregion
//#region extensions/axioren-orchestrator/node_modules/@xyflow/system/dist/index.js
const errorMessages = {
	error001: (lib = "react") => `Seems like you have not used ${lib === "svelte" ? "SvelteFlowProvider" : "ReactFlowProvider"} as an ancestor. Help: https://${lib}flow.dev/error#001`,
	error002: () => "It looks like you've created a new nodeTypes or edgeTypes object. If this wasn't on purpose please define the nodeTypes/edgeTypes outside of the component or memoize them.",
	error003: (nodeType) => `Node type "${nodeType}" not found. Using fallback type "default".`,
	error004: () => "The parent container needs a width and a height to render the graph.",
	error005: () => "Only child nodes can use a parent extent.",
	error006: () => "Can't create edge. An edge needs a source and a target.",
	error007: (id) => `The old edge with id=${id} does not exist.`,
	error009: (type) => `Marker type "${type}" doesn't exist.`,
	error008: (handleType, { id, sourceHandle, targetHandle }) => `Couldn't create edge for ${handleType} handle id: "${handleType === "source" ? sourceHandle : targetHandle}", edge id: ${id}.`,
	error010: () => "Handle: No node id found. Make sure to only use a Handle inside a custom Node.",
	error011: (edgeType) => `Edge type "${edgeType}" not found. Using fallback type "default".`,
	error012: (id) => `Node with id "${id}" does not exist, it may have been removed. This can happen when a node is deleted before the "onNodeClick" handler is called.`,
	error013: (lib = "react") => `It seems that you haven't loaded the styles. Please import '@xyflow/${lib}/dist/style.css' or base.css to make sure everything is working properly.`,
	error014: () => "useNodeConnections: No node ID found. Call useNodeConnections inside a custom Node or provide a node ID.",
	error015: () => "It seems that you are trying to drag a node that is not initialized. Please use onNodesChange as explained in the docs.",
	error016: (id) => `Edge with id "${id}" does not exist, it may have been removed. This can happen when an edge is deleted before the "onEdgeClick" handler is called.`
};
const infiniteExtent = [[Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY], [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY]];
const elementSelectionKeys = [
	"Enter",
	" ",
	"Escape"
];
const defaultAriaLabelConfig = {
	"node.a11yDescription.default": "Press enter or space to select a node. Press delete to remove it and escape to cancel.",
	"node.a11yDescription.keyboardDisabled": "Press enter or space to select a node. You can then use the arrow keys to move the node around. Press delete to remove it and escape to cancel.",
	"node.a11yDescription.ariaLiveMessage": ({ direction, x, y }) => `Moved selected node ${direction}. New position, x: ${x}, y: ${y}`,
	"edge.a11yDescription.default": "Press enter or space to select an edge. You can then press delete to remove it or escape to cancel.",
	"controls.ariaLabel": "Control Panel",
	"controls.zoomIn.ariaLabel": "Zoom In",
	"controls.zoomOut.ariaLabel": "Zoom Out",
	"controls.fitView.ariaLabel": "Fit View",
	"controls.interactive.ariaLabel": "Toggle Interactivity",
	"minimap.ariaLabel": "Mini Map",
	"handle.ariaLabel": "Handle"
};
/**
* The `ConnectionMode` is used to set the mode of connection between nodes.
* The `Strict` mode is the default one and only allows source to target edges.
* `Loose` mode allows source to source and target to target edges as well.
*
* @public
*/
let ConnectionMode = /* @__PURE__ */ function(ConnectionMode) {
	ConnectionMode["Strict"] = "strict";
	ConnectionMode["Loose"] = "loose";
	return ConnectionMode;
}({});
/**
* This enum is used to set the different modes of panning the viewport when the
* user scrolls. The `Free` mode allows the user to pan in any direction by scrolling
* with a device like a trackpad. The `Vertical` and `Horizontal` modes restrict
* scroll panning to only the vertical or horizontal axis, respectively.
*
* @public
*/
let PanOnScrollMode = /* @__PURE__ */ function(PanOnScrollMode) {
	PanOnScrollMode["Free"] = "free";
	PanOnScrollMode["Vertical"] = "vertical";
	PanOnScrollMode["Horizontal"] = "horizontal";
	return PanOnScrollMode;
}({});
let SelectionMode = /* @__PURE__ */ function(SelectionMode) {
	SelectionMode["Partial"] = "partial";
	SelectionMode["Full"] = "full";
	return SelectionMode;
}({});
const initialConnection = {
	inProgress: false,
	isValid: null,
	from: null,
	fromHandle: null,
	fromPosition: null,
	fromNode: null,
	to: null,
	toHandle: null,
	toPosition: null,
	toNode: null,
	pointer: null
};
/**
* If you set the `connectionLineType` prop on your [`<ReactFlow />`](/api-reference/react-flow#connection-connectionLineType)
*component, it will dictate the style of connection line rendered when creating
*new edges.
*
* @public
*
* @remarks If you choose to render a custom connection line component, this value will be
*passed to your component as part of its [`ConnectionLineComponentProps`](/api-reference/types/connection-line-component-props).
*/
let ConnectionLineType = /* @__PURE__ */ function(ConnectionLineType) {
	ConnectionLineType["Bezier"] = "default";
	ConnectionLineType["Straight"] = "straight";
	ConnectionLineType["Step"] = "step";
	ConnectionLineType["SmoothStep"] = "smoothstep";
	ConnectionLineType["SimpleBezier"] = "simplebezier";
	return ConnectionLineType;
}({});
/**
* Edges may optionally have a marker on either end. The MarkerType type enumerates
* the options available to you when configuring a given marker.
*
* @public
*/
let MarkerType = /* @__PURE__ */ function(MarkerType) {
	MarkerType["Arrow"] = "arrow";
	MarkerType["ArrowClosed"] = "arrowclosed";
	return MarkerType;
}({});
/**
* While [`PanelPosition`](/api-reference/types/panel-position) can be used to place a
* component in the corners of a container, the `Position` enum is less precise and used
* primarily in relation to edges and handles.
*
* @public
*/
let Position = /* @__PURE__ */ function(Position) {
	Position["Left"] = "left";
	Position["Top"] = "top";
	Position["Right"] = "right";
	Position["Bottom"] = "bottom";
	return Position;
}({});
const oppositePosition = {
	["left"]: "right",
	["right"]: "left",
	["top"]: "bottom",
	["bottom"]: "top"
};
/**
* Test whether an object is usable as an Edge
* @public
* @remarks In TypeScript this is a type guard that will narrow the type of whatever you pass in to Edge if it returns true
* @param element - The element to test
* @returns A boolean indicating whether the element is an Edge
*/
const isEdgeBase = (element) => !!element && typeof element === "object" && "id" in element && "source" in element && "target" in element;
/**
* Test whether an object is usable as a Node
* @public
* @remarks In TypeScript this is a type guard that will narrow the type of whatever you pass in to Node if it returns true
* @param element - The element to test
* @returns A boolean indicating whether the element is an Node
*/
const isNodeBase = (element) => !!element && typeof element === "object" && "id" in element && "position" in element && !("source" in element) && !("target" in element);
const isInternalNodeBase = (element) => !!element && typeof element === "object" && "id" in element && "internals" in element && !("source" in element) && !("target" in element);
const getNodePositionWithOrigin = (node, nodeOrigin = [0, 0]) => {
	const { width, height } = getNodeDimensions(node);
	const origin = node.origin ?? nodeOrigin;
	const offsetX = width * origin[0];
	const offsetY = height * origin[1];
	return {
		x: node.position.x - offsetX,
		y: node.position.y - offsetY
	};
};
/**
* Returns the bounding box that contains all the given nodes in an array. This can
* be useful when combined with [`getViewportForBounds`](/api-reference/utils/get-viewport-for-bounds)
* to calculate the correct transform to fit the given nodes in a viewport.
* @public
* @remarks Useful when combined with {@link getViewportForBounds} to calculate the correct transform to fit the given nodes in a viewport.
* @param nodes - Nodes to calculate the bounds for.
* @returns Bounding box enclosing all nodes.
*
* @remarks This function was previously called `getRectOfNodes`
*
* @example
* ```js
*import { getNodesBounds } from '@xyflow/react';
*
*const nodes = [
*  {
*    id: 'a',
*    position: { x: 0, y: 0 },
*    data: { label: 'a' },
*    width: 50,
*    height: 25,
*  },
*  {
*    id: 'b',
*    position: { x: 100, y: 100 },
*    data: { label: 'b' },
*    width: 50,
*    height: 25,
*  },
*];
*
*const bounds = getNodesBounds(nodes);
*```
*/
const getNodesBounds = (nodes, params = { nodeOrigin: [0, 0] }) => {
	if (nodes.length === 0) return {
		x: 0,
		y: 0,
		width: 0,
		height: 0
	};
	let hasNode = false;
	const box = nodes.reduce((currBox, nodeOrId) => {
		const isId = typeof nodeOrId === "string";
		let currentNode = !params.nodeLookup && !isId ? nodeOrId : void 0;
		if (params.nodeLookup) currentNode = isId ? params.nodeLookup.get(nodeOrId) : !isInternalNodeBase(nodeOrId) ? params.nodeLookup.get(nodeOrId.id) : nodeOrId;
		if (!currentNode) return currBox;
		hasNode = true;
		return getBoundsOfBoxes(currBox, nodeToBox(currentNode, params.nodeOrigin));
	}, {
		x: Infinity,
		y: Infinity,
		x2: -Infinity,
		y2: -Infinity
	});
	return hasNode ? boxToRect(box) : {
		x: 0,
		y: 0,
		width: 0,
		height: 0
	};
};
/**
* Determines a bounding box that contains all given nodes in an array
* @internal
*/
const getInternalNodesBounds = (nodeLookup, params = {}) => {
	let box = {
		x: Infinity,
		y: Infinity,
		x2: -Infinity,
		y2: -Infinity
	};
	let hasVisibleNodes = false;
	nodeLookup.forEach((node) => {
		if (params.filter === void 0 || params.filter(node)) {
			box = getBoundsOfBoxes(box, nodeToBox(node));
			hasVisibleNodes = true;
		}
	});
	return hasVisibleNodes ? boxToRect(box) : {
		x: 0,
		y: 0,
		width: 0,
		height: 0
	};
};
const getNodesInside = (nodes, rect, [tx, ty, tScale] = [
	0,
	0,
	1
], partially = false, excludeNonSelectableNodes = false) => {
	const paneX = (rect.x - tx) / tScale;
	const paneY = (rect.y - ty) / tScale;
	const paneWidth = rect.width / tScale;
	const paneHeight = rect.height / tScale;
	const visibleNodes = [];
	for (const node of nodes.values()) {
		const { measured, selectable = true, hidden = false } = node;
		if (excludeNonSelectableNodes && !selectable || hidden) continue;
		const width = measured.width ?? node.width ?? node.initialWidth ?? 0;
		const height = measured.height ?? node.height ?? node.initialHeight ?? 0;
		const { x, y } = node.internals.positionAbsolute;
		const overlappingArea = getRectsOverlappingArea(paneX, paneY, paneWidth, paneHeight, x, y, width, height);
		const area = width * height;
		const partiallyVisible = partially && overlappingArea > 0;
		if (!node.internals.handleBounds || partiallyVisible || overlappingArea >= area || node.dragging) visibleNodes.push(node);
	}
	return visibleNodes;
};
function getFitViewNodes(nodeLookup, options) {
	const fitViewNodes = /* @__PURE__ */ new Map();
	const optionNodeIds = options?.nodes ? new Set(options.nodes.map((node) => node.id)) : null;
	nodeLookup.forEach((n) => {
		let isVisible;
		if (options?.includeHiddenNodes) {
			const { width, height } = getNodeDimensions(n);
			isVisible = width > 0 && height > 0;
		} else isVisible = Boolean(n.measured.width && n.measured.height && !n.hidden);
		if (isVisible && (!optionNodeIds || optionNodeIds.has(n.id))) fitViewNodes.set(n.id, n);
	});
	return fitViewNodes;
}
async function fitViewport({ nodes, width, height, panZoom, minZoom, maxZoom }, options) {
	if (nodes.size === 0) return true;
	const nodesToFit = getFitViewNodes(nodes, options);
	if (nodesToFit.size === 0) return true;
	const viewport = getViewportForBounds(getInternalNodesBounds(nodesToFit), width, height, options?.minZoom ?? minZoom, options?.maxZoom ?? maxZoom, options?.padding ?? "5%");
	return panZoom.setViewport(viewport, {
		duration: options?.duration,
		ease: options?.ease,
		interpolate: options?.interpolate
	});
}
/**
* This function calculates the next position of a node, taking into account the node's extent, parent node, and origin.
*
* @internal
* @returns position, positionAbsolute
*/
function calculateNodePosition({ nodeId, nextPosition, nodeLookup, nodeOrigin = [0, 0], nodeExtent, onError }) {
	const node = nodeLookup.get(nodeId);
	const parentNode = node.parentId ? nodeLookup.get(node.parentId) : void 0;
	const { x: parentX, y: parentY } = parentNode ? parentNode.internals.positionAbsolute : {
		x: 0,
		y: 0
	};
	const origin = node.origin ?? nodeOrigin;
	let extent = node.extent || nodeExtent;
	if (node.extent === "parent" && !node.expandParent) if (!parentNode) onError?.("005", errorMessages["error005"]());
	else {
		const { width: parentWidth, height: parentHeight } = getNodeDimensions(parentNode);
		if (parentWidth && parentHeight) extent = [[parentX, parentY], [parentX + parentWidth, parentY + parentHeight]];
	}
	else if (parentNode && isCoordinateExtent(node.extent)) extent = [[node.extent[0][0] + parentX, node.extent[0][1] + parentY], [node.extent[1][0] + parentX, node.extent[1][1] + parentY]];
	const positionAbsolute = isCoordinateExtent(extent) ? clampPosition(nextPosition, extent, node.measured) : nextPosition;
	if (node.measured.width === void 0 || node.measured.height === void 0) onError?.("015", errorMessages["error015"]());
	return {
		position: {
			x: positionAbsolute.x - parentX + (node.measured.width ?? 0) * origin[0],
			y: positionAbsolute.y - parentY + (node.measured.height ?? 0) * origin[1]
		},
		positionAbsolute
	};
}
/**
* Pass in nodes & edges to delete, get arrays of nodes and edges that actually can be deleted
* @internal
* @param param.nodesToRemove - The nodes to remove
* @param param.edgesToRemove - The edges to remove
* @param param.nodes - All nodes
* @param param.edges - All edges
* @param param.onBeforeDelete - Callback to check which nodes and edges can be deleted
* @returns nodes: nodes that can be deleted, edges: edges that can be deleted
*/
async function getElementsToRemove({ nodesToRemove = [], edgesToRemove = [], nodes, edges, onBeforeDelete }) {
	const nodeIds = new Set(nodesToRemove.map((node) => node.id));
	const matchingNodeMap = /* @__PURE__ */ new Map();
	const children = /* @__PURE__ */ new Map();
	for (const node of nodes) {
		if (node.deletable === false) continue;
		if (nodeIds.has(node.id)) matchingNodeMap.set(node.id, node);
		if (node.parentId) {
			const siblings = children.get(node.parentId) ?? [];
			siblings.push(node);
			children.set(node.parentId, siblings);
		}
	}
	const queue = [...matchingNodeMap.keys()];
	for (let index = 0; index < queue.length; index++) for (const child of children.get(queue[index]) ?? []) if (!matchingNodeMap.has(child.id)) {
		matchingNodeMap.set(child.id, child);
		queue.push(child.id);
	}
	const edgeIds = new Set(edgesToRemove.map((edge) => edge.id));
	const matchingEdgeMap = /* @__PURE__ */ new Map();
	for (const edge of edges) if (edge.deletable !== false && (matchingNodeMap.has(edge.source) || matchingNodeMap.has(edge.target))) matchingEdgeMap.set(edge.id, edge);
	for (const edge of edges) if (edge.deletable !== false && edgeIds.has(edge.id) && !matchingEdgeMap.has(edge.id)) matchingEdgeMap.set(edge.id, edge);
	const matchingNodes = nodes.filter((node) => matchingNodeMap.has(node.id));
	const matchingEdges = Array.from(matchingEdgeMap.values());
	if (!onBeforeDelete) return {
		edges: matchingEdges,
		nodes: matchingNodes
	};
	const onBeforeDeleteResult = await onBeforeDelete({
		nodes: matchingNodes,
		edges: matchingEdges
	});
	if (typeof onBeforeDeleteResult === "boolean") return onBeforeDeleteResult ? {
		edges: matchingEdges,
		nodes: matchingNodes
	} : {
		edges: [],
		nodes: []
	};
	return onBeforeDeleteResult;
}
const clamp = (val, min = 0, max = 1) => Math.min(Math.max(val, min), max);
const clampPosition = (position = {
	x: 0,
	y: 0
}, extent, dimensions) => ({
	x: clamp(position.x, extent[0][0], extent[1][0] - (dimensions?.width ?? 0)),
	y: clamp(position.y, extent[0][1], extent[1][1] - (dimensions?.height ?? 0))
});
function clampPositionToParent(childPosition, childDimensions, parent) {
	const { width: parentWidth, height: parentHeight } = getNodeDimensions(parent);
	const { x: parentX, y: parentY } = parent.internals.positionAbsolute;
	return clampPosition(childPosition, [[parentX, parentY], [parentX + parentWidth, parentY + parentHeight]], childDimensions);
}
/**
* Calculates the velocity of panning when the mouse is close to the edge of the canvas
* @internal
* @param value - One dimensional poition of the mouse (x or y)
* @param min - Minimal position on canvas before panning starts
* @param max - Maximal position on canvas before panning starts
* @returns - A number between 0 and 1 that represents the velocity of panning
*/
const calcAutoPanVelocity = (value, min, max) => {
	if (value < min) return clamp(Math.abs(value - min), 1, min) / min;
	else if (value > max) return -clamp(Math.abs(value - max), 1, min) / min;
	return 0;
};
const calcAutoPan = (pos, bounds, speed = 15, distance = 40) => {
	return [calcAutoPanVelocity(pos.x, distance, bounds.width - distance) * speed, calcAutoPanVelocity(pos.y, distance, bounds.height - distance) * speed];
};
const getBoundsOfBoxes = (box1, box2) => ({
	x: Math.min(box1.x, box2.x),
	y: Math.min(box1.y, box2.y),
	x2: Math.max(box1.x2, box2.x2),
	y2: Math.max(box1.y2, box2.y2)
});
const rectToBox = ({ x, y, width, height }) => ({
	x,
	y,
	x2: x + width,
	y2: y + height
});
const boxToRect = ({ x, y, x2, y2 }) => ({
	x,
	y,
	width: x2 - x,
	height: y2 - y
});
const nodeToRect = (node, nodeOrigin = [0, 0]) => {
	const { x, y } = isInternalNodeBase(node) ? node.internals.positionAbsolute : getNodePositionWithOrigin(node, nodeOrigin);
	return {
		x,
		y,
		width: node.measured?.width ?? node.width ?? node.initialWidth ?? 0,
		height: node.measured?.height ?? node.height ?? node.initialHeight ?? 0
	};
};
const nodeToBox = (node, nodeOrigin = [0, 0]) => {
	const { x, y } = isInternalNodeBase(node) ? node.internals.positionAbsolute : getNodePositionWithOrigin(node, nodeOrigin);
	return {
		x,
		y,
		x2: x + (node.measured?.width ?? node.width ?? node.initialWidth ?? 0),
		y2: y + (node.measured?.height ?? node.height ?? node.initialHeight ?? 0)
	};
};
const getBoundsOfRects = (rect1, rect2) => boxToRect(getBoundsOfBoxes(rectToBox(rect1), rectToBox(rect2)));
const getRectsOverlappingArea = (aX, aY, aWidth, aHeight, bX, bY, bWidth, bHeight) => {
	const xOverlap = Math.max(0, Math.min(aX + aWidth, bX + bWidth) - Math.max(aX, bX));
	const yOverlap = Math.max(0, Math.min(aY + aHeight, bY + bHeight) - Math.max(aY, bY));
	return Math.ceil(xOverlap * yOverlap);
};
const getOverlappingArea = (rectA, rectB) => getRectsOverlappingArea(rectA.x, rectA.y, rectA.width, rectA.height, rectB.x, rectB.y, rectB.width, rectB.height);
const isRectObject = (obj) => {
	if (typeof obj !== "object" || obj === null) return false;
	const rect = obj;
	return isNumeric(rect.width) && isNumeric(rect.height) && isNumeric(rect.x) && isNumeric(rect.y);
};
const isNumeric = (n) => typeof n === "number" && !isNaN(n) && isFinite(n);
const createDevWarn = (lib, helpUrl) => (id, message) => {};
const snapPosition = (position, snapGrid = [1, 1]) => {
	return {
		x: snapGrid[0] * Math.round(position.x / snapGrid[0]),
		y: snapGrid[1] * Math.round(position.y / snapGrid[1])
	};
};
const pointToRendererPoint = ({ x, y }, [tx, ty, tScale], snapToGrid = false, snapGrid = [1, 1]) => {
	const position = {
		x: (x - tx) / tScale,
		y: (y - ty) / tScale
	};
	return snapToGrid ? snapPosition(position, snapGrid) : position;
};
const rendererPointToPoint = ({ x, y }, [tx, ty, tScale]) => {
	return {
		x: x * tScale + tx,
		y: y * tScale + ty
	};
};
/**
* Parses a single padding value to a number
* @internal
* @param padding - Padding to parse
* @param viewport - Width or height of the viewport
* @returns The padding in pixels
*/
function parsePadding(padding, viewport) {
	if (typeof padding === "number") return Math.floor(padding);
	if (typeof padding === "string" && padding.endsWith("px")) {
		const paddingValue = parseFloat(padding);
		if (!Number.isNaN(paddingValue)) return Math.floor(paddingValue);
	}
	if (typeof padding === "string" && padding.endsWith("%")) {
		const paddingValue = parseFloat(padding);
		if (!Number.isNaN(paddingValue)) return Math.floor(viewport * paddingValue * .01);
	}
	console.error(`The padding value "${padding}" is invalid. Please provide a number or a string with a valid unit (px or %).`);
	return 0;
}
/**
* Parses the paddings to an object with top, right, bottom, left, x and y paddings
* @internal
* @param padding - Padding to parse
* @param width - Width of the viewport
* @param height - Height of the viewport
* @returns An object with the paddings in pixels
*/
function parsePaddings(padding, width, height) {
	if (typeof padding === "string" || typeof padding === "number") {
		const paddingY = parsePadding(padding, height);
		const paddingX = parsePadding(padding, width);
		return {
			top: paddingY,
			right: paddingX,
			bottom: paddingY,
			left: paddingX,
			x: paddingX * 2,
			y: paddingY * 2
		};
	}
	if (typeof padding === "object") {
		const top = parsePadding(padding.top ?? padding.y ?? 0, height);
		const bottom = parsePadding(padding.bottom ?? padding.y ?? 0, height);
		const left = parsePadding(padding.left ?? padding.x ?? 0, width);
		const right = parsePadding(padding.right ?? padding.x ?? 0, width);
		return {
			top,
			right,
			bottom,
			left,
			x: left + right,
			y: top + bottom
		};
	}
	return {
		top: 0,
		right: 0,
		bottom: 0,
		left: 0,
		x: 0,
		y: 0
	};
}
/**
* Calculates the resulting paddings if the new viewport is applied
* @internal
* @param bounds - Bounds to fit inside viewport
* @param x - X position of the viewport
* @param y - Y position of the viewport
* @param zoom - Zoom level of the viewport
* @param width - Width of the viewport
* @param height - Height of the viewport
* @returns An object with the minimum padding required to fit the bounds inside the viewport
*/
function calculateAppliedPaddings(bounds, x, y, zoom, width, height) {
	const { x: left, y: top } = rendererPointToPoint(bounds, [
		x,
		y,
		zoom
	]);
	const { x: boundRight, y: boundBottom } = rendererPointToPoint({
		x: bounds.x + bounds.width,
		y: bounds.y + bounds.height
	}, [
		x,
		y,
		zoom
	]);
	const right = width - boundRight;
	const bottom = height - boundBottom;
	return {
		left: Math.floor(left),
		top: Math.floor(top),
		right: Math.floor(right),
		bottom: Math.floor(bottom)
	};
}
/**
* Returns a viewport that encloses the given bounds with padding.
* @public
* @remarks You can determine bounds of nodes with {@link getNodesBounds} and {@link getBoundsOfRects}
* @param bounds - Bounds to fit inside viewport.
* @param width - Width of the viewport.
* @param height  - Height of the viewport.
* @param minZoom - Minimum zoom level of the resulting viewport.
* @param maxZoom - Maximum zoom level of the resulting viewport.
* @param padding - Padding around the bounds.
* @returns A transformed {@link Viewport} that encloses the given bounds which you can pass to e.g. {@link setViewport}.
* @example
* const { x, y, zoom } = getViewportForBounds(
* { x: 0, y: 0, width: 100, height: 100},
* 1200, 800, 0.5, 2);
*/
const getViewportForBounds = (bounds, width, height, minZoom = 0, maxZoom = Infinity, padding = 0) => {
	const p = parsePaddings(padding, width, height);
	const xZoom = (width - p.x) / bounds.width;
	const yZoom = (height - p.y) / bounds.height;
	const clampedZoom = clamp(Math.min(xZoom, yZoom), minZoom, maxZoom);
	const boundsCenterX = bounds.x + bounds.width / 2;
	const boundsCenterY = bounds.y + bounds.height / 2;
	const x = width / 2 - boundsCenterX * clampedZoom;
	const y = height / 2 - boundsCenterY * clampedZoom;
	const newPadding = calculateAppliedPaddings(bounds, x, y, clampedZoom, width, height);
	const offset = {
		left: Math.min(newPadding.left - p.left, 0),
		top: Math.min(newPadding.top - p.top, 0),
		right: Math.min(newPadding.right - p.right, 0),
		bottom: Math.min(newPadding.bottom - p.bottom, 0)
	};
	return {
		x: x - offset.left + offset.right,
		y: y - offset.top + offset.bottom,
		zoom: clampedZoom
	};
};
const isMacOs = () => typeof navigator !== "undefined" && navigator?.userAgent?.indexOf("Mac") >= 0;
function isCoordinateExtent(extent) {
	return extent !== void 0 && extent !== null && extent !== "parent";
}
function getNodeDimensions(node) {
	return {
		width: node.measured?.width ?? node.width ?? node.initialWidth ?? 0,
		height: node.measured?.height ?? node.height ?? node.initialHeight ?? 0
	};
}
function nodeHasDimensions(node) {
	return (node.measured?.width ?? node.width ?? node.initialWidth) !== void 0 && (node.measured?.height ?? node.height ?? node.initialHeight) !== void 0;
}
/**
* Convert child position to absolute position
*
* @internal
* @param position
* @param parentId
* @param nodeLookup
* @param nodeOrigin
* @returns an internal node with an absolute position
*/
function evaluateAbsolutePosition(position, dimensions = {
	width: 0,
	height: 0
}, parentId, nodeLookup, nodeOrigin) {
	const positionAbsolute = { ...position };
	const parent = nodeLookup.get(parentId);
	if (parent) {
		const origin = parent.origin || nodeOrigin;
		positionAbsolute.x += parent.internals.positionAbsolute.x - (dimensions.width ?? 0) * origin[0];
		positionAbsolute.y += parent.internals.positionAbsolute.y - (dimensions.height ?? 0) * origin[1];
	}
	return positionAbsolute;
}
function areSetsEqual(a, b) {
	if (a.size !== b.size) return false;
	for (const item of a) if (!b.has(item)) return false;
	return true;
}
/**
* Polyfill for Promise.withResolvers until we can use it in all browsers
* @internal
*/
function withResolvers() {
	let resolve;
	let reject;
	return {
		promise: new Promise((res, rej) => {
			resolve = res;
			reject = rej;
		}),
		resolve,
		reject
	};
}
function mergeAriaLabelConfig(partial) {
	return {
		...defaultAriaLabelConfig,
		...partial || {}
	};
}
/**
* Returns the key under which the connections of a node are stored in the connection lookup.
* Without a handle type, the key covers all connections of the node. A handle id is only used
* together with a handle type, because handle ids are only unique per handle type.
*
* @internal
*/
function getConnectionLookupKey(nodeId, handleType, handleId) {
	if (!handleType) return nodeId;
	return handleId ? `${nodeId}-${handleType}-${handleId}` : `${nodeId}-${handleType}`;
}
/**
* Returns the connections of a node, optionally filtered by handle type and handle id.
*
* @internal
*/
function getConnectionsFromLookup(connectionLookup, { nodeId, type, handleId }) {
	return Array.from(connectionLookup.get(getConnectionLookupKey(nodeId, type, handleId))?.values() ?? []);
}
function getConnectionStatus(isValid) {
	return isValid === null ? null : isValid ? "valid" : "invalid";
}
function isPointerEvent(event) {
	return event instanceof MouseEvent || isTouchEvent(event);
}
function isWheelEvent(event) {
	return event instanceof WheelEvent;
}
function isTouchEvent(event) {
	return typeof TouchEvent !== "undefined" && event instanceof TouchEvent;
}
function isMouseEvent(event) {
	return event instanceof MouseEvent;
}
function getTouchPoint(event) {
	if (isTouchEvent(event)) {
		const touch = event.touches[0] ?? event.changedTouches[0];
		return [touch?.clientX ?? 0, touch?.clientY ?? 0];
	}
	return [event.clientX, event.clientY];
}
function getPointerPosition(event, { snapGrid = [0, 0], snapToGrid = false, transform, containerBounds }) {
	const { x, y } = getEventPosition(event);
	const pointerPos = pointToRendererPoint({
		x: x - (containerBounds?.left ?? 0),
		y: y - (containerBounds?.top ?? 0)
	}, transform);
	const { x: xSnapped, y: ySnapped } = snapToGrid ? snapPosition(pointerPos, snapGrid) : pointerPos;
	return {
		xSnapped,
		ySnapped,
		...pointerPos
	};
}
const getDimensions = (node) => ({
	width: node.offsetWidth,
	height: node.offsetHeight
});
const getHostForElement = (element) => element?.getRootNode?.() || window?.document;
const inputTags = [
	"INPUT",
	"SELECT",
	"TEXTAREA"
];
function isInputDOMNode(event) {
	const target = event.composedPath?.()?.[0] || event.target;
	if (target?.nodeType !== 1) return false;
	return inputTags.includes(target.nodeName) || target.hasAttribute("contenteditable") || !!target.closest(".nokey");
}
const getEventPosition = (event, bounds) => {
	const isMouse = isMouseEvent(event);
	const evtX = isMouse ? event.clientX : event.touches?.[0].clientX;
	const evtY = isMouse ? event.clientY : event.touches?.[0].clientY;
	return {
		x: evtX - (bounds?.left ?? 0),
		y: evtY - (bounds?.top ?? 0)
	};
};
const getHandleBounds = (type, nodeElement, nodeBounds, zoom, nodeId) => {
	const handles = nodeElement.querySelectorAll(`.${type}`);
	if (!handles || !handles.length) return null;
	return Array.from(handles).map((handle) => {
		const handleBounds = handle.getBoundingClientRect();
		return {
			id: handle.getAttribute("data-handleid"),
			type,
			nodeId,
			position: handle.getAttribute("data-handlepos"),
			x: (handleBounds.left - nodeBounds.left) / zoom,
			y: (handleBounds.top - nodeBounds.top) / zoom,
			...getDimensions(handle)
		};
	});
};
function getBezierEdgeCenter({ sourceX, sourceY, targetX, targetY, sourceControlX, sourceControlY, targetControlX, targetControlY }) {
	const centerX = sourceX * .125 + sourceControlX * .375 + targetControlX * .375 + targetX * .125;
	const centerY = sourceY * .125 + sourceControlY * .375 + targetControlY * .375 + targetY * .125;
	return [
		centerX,
		centerY,
		Math.abs(centerX - sourceX),
		Math.abs(centerY - sourceY)
	];
}
function calculateControlOffset(distance, curvature) {
	if (distance >= 0) return .5 * distance;
	return curvature * 25 * Math.sqrt(-distance);
}
function getControlWithCurvature({ pos, x1, y1, x2, y2, c }) {
	switch (pos) {
		case "left": return [x1 - calculateControlOffset(x1 - x2, c), y1];
		case "right": return [x1 + calculateControlOffset(x2 - x1, c), y1];
		case "top": return [x1, y1 - calculateControlOffset(y1 - y2, c)];
		case "bottom": return [x1, y1 + calculateControlOffset(y2 - y1, c)];
	}
}
/**
* The `getBezierPath` util returns everything you need to render a bezier edge
*between two nodes.
* @public
* @returns A path string you can use in an SVG, the `labelX` and `labelY` position (center of path)
* and `offsetX`, `offsetY` between source handle and label.
* - `path`: the path to use in an SVG `<path>` element.
* - `labelX`: the `x` position you can use to render a label for this edge.
* - `labelY`: the `y` position you can use to render a label for this edge.
* - `offsetX`: the absolute difference between the source `x` position and the `x` position of the
* middle of this path.
* - `offsetY`: the absolute difference between the source `y` position and the `y` position of the
* middle of this path.
* @example
* ```js
*  const source = { x: 0, y: 20 };
*  const target = { x: 150, y: 100 };
*
*  const [path, labelX, labelY, offsetX, offsetY] = getBezierPath({
*    sourceX: source.x,
*    sourceY: source.y,
*    sourcePosition: Position.Right,
*    targetX: target.x,
*    targetY: target.y,
*    targetPosition: Position.Left,
*});
*```
*
* @remarks This function returns a tuple (aka a fixed-size array) to make it easier to
*work with multiple edge paths at once.
*/
function getBezierPath({ sourceX, sourceY, sourcePosition = "bottom", targetX, targetY, targetPosition = "top", curvature = .25 }) {
	const [sourceControlX, sourceControlY] = getControlWithCurvature({
		pos: sourcePosition,
		x1: sourceX,
		y1: sourceY,
		x2: targetX,
		y2: targetY,
		c: curvature
	});
	const [targetControlX, targetControlY] = getControlWithCurvature({
		pos: targetPosition,
		x1: targetX,
		y1: targetY,
		x2: sourceX,
		y2: sourceY,
		c: curvature
	});
	const [labelX, labelY, offsetX, offsetY] = getBezierEdgeCenter({
		sourceX,
		sourceY,
		targetX,
		targetY,
		sourceControlX,
		sourceControlY,
		targetControlX,
		targetControlY
	});
	return [
		`M${sourceX},${sourceY} C${sourceControlX},${sourceControlY} ${targetControlX},${targetControlY} ${targetX},${targetY}`,
		labelX,
		labelY,
		offsetX,
		offsetY
	];
}
function getEdgeCenter({ sourceX, sourceY, targetX, targetY }) {
	const xOffset = Math.abs(targetX - sourceX) / 2;
	const centerX = targetX < sourceX ? targetX + xOffset : targetX - xOffset;
	const yOffset = Math.abs(targetY - sourceY) / 2;
	return [
		centerX,
		targetY < sourceY ? targetY + yOffset : targetY - yOffset,
		xOffset,
		yOffset
	];
}
/**
* Returns the z-index for an edge based on the node it connects and whether it is selected.
* By default, edges are rendered below nodes. This behaviour is different for edges that are
* connected to nodes with a parent, as they are rendered above the parent node.
*/
function getElevatedEdgeZIndex({ sourceNode, targetNode, selected = false, zIndex = 0, elevateOnSelect = false, zIndexMode = "basic" }) {
	if (zIndexMode === "manual") return zIndex;
	return (elevateOnSelect && selected ? zIndex + 1e3 : zIndex) + Math.max(sourceNode.parentId || elevateOnSelect && sourceNode.selected ? sourceNode.internals.z : 0, targetNode.parentId || elevateOnSelect && targetNode.selected ? targetNode.internals.z : 0);
}
function isEdgeVisible({ sourceNode, targetNode, width, height, transform }) {
	const edgeBox = getBoundsOfBoxes(nodeToBox(sourceNode), nodeToBox(targetNode));
	if (edgeBox.x === edgeBox.x2) edgeBox.x2 += 1;
	if (edgeBox.y === edgeBox.y2) edgeBox.y2 += 1;
	return getOverlappingArea({
		x: -transform[0] / transform[2],
		y: -transform[1] / transform[2],
		width: width / transform[2],
		height: height / transform[2]
	}, boxToRect(edgeBox)) > 0;
}
/**
* The default edge ID generator function. Generates an ID based on the source, target, and handles.
* @public
* @param params - The connection or edge to generate an ID for.
* @returns The generated edge ID.
*/
const getEdgeId = ({ source, sourceHandle, target, targetHandle }) => `xy-edge__${source}${sourceHandle || ""}-${target}${targetHandle || ""}`;
const connectionExists = (edge, edges) => {
	return edges.some((el) => el.source === edge.source && el.target === edge.target && (el.sourceHandle === edge.sourceHandle || !el.sourceHandle && !edge.sourceHandle) && (el.targetHandle === edge.targetHandle || !el.targetHandle && !edge.targetHandle));
};
/**
* This util is a convenience function to add a new Edge to an array of edges. It also performs some validation to make sure you don't add an invalid edge or duplicate an existing one.
* @public
* @param edgeParams - Either an `Edge` or a `Connection` you want to add.
* @param edges - The array of all current edges.
* @param options - Optional configuration object.
* @returns A new array of edges with the new edge added.
*
* @remarks If an edge with the same `target` and `source` already exists (and the same
*`targetHandle` and `sourceHandle` if those are set), then this util won't add
*a new edge even if the `id` property is different.
*
*/
const addEdge = (edgeParams, edges, options = {}) => {
	if (!edgeParams.source || !edgeParams.target) {
		options.onError?.("006", errorMessages["error006"]());
		return edges;
	}
	const edgeIdGenerator = options.getEdgeId || getEdgeId;
	let edge;
	if (isEdgeBase(edgeParams)) edge = { ...edgeParams };
	else edge = {
		...edgeParams,
		id: edgeIdGenerator(edgeParams)
	};
	if (connectionExists(edge, edges)) return edges;
	if (edge.sourceHandle === null) delete edge.sourceHandle;
	if (edge.targetHandle === null) delete edge.targetHandle;
	return edges.concat(edge);
};
/**
* Calculates the straight line path between two points.
* @public
* @returns A path string you can use in an SVG, the `labelX` and `labelY` position (center of path)
* and `offsetX`, `offsetY` between source handle and label.
*
* - `path`: the path to use in an SVG `<path>` element.
* - `labelX`: the `x` position you can use to render a label for this edge.
* - `labelY`: the `y` position you can use to render a label for this edge.
* - `offsetX`: the absolute difference between the source `x` position and the `x` position of the
* middle of this path.
* - `offsetY`: the absolute difference between the source `y` position and the `y` position of the
* middle of this path.
* @example
* ```js
*  const source = { x: 0, y: 20 };
*  const target = { x: 150, y: 100 };
*
*  const [path, labelX, labelY, offsetX, offsetY] = getStraightPath({
*    sourceX: source.x,
*    sourceY: source.y,
*    sourcePosition: Position.Right,
*    targetX: target.x,
*    targetY: target.y,
*    targetPosition: Position.Left,
*  });
* ```
* @remarks This function returns a tuple (aka a fixed-size array) to make it easier to work with multiple edge paths at once.
*/
function getStraightPath({ sourceX, sourceY, targetX, targetY }) {
	const [labelX, labelY, offsetX, offsetY] = getEdgeCenter({
		sourceX,
		sourceY,
		targetX,
		targetY
	});
	return [
		`M ${sourceX},${sourceY}L ${targetX},${targetY}`,
		labelX,
		labelY,
		offsetX,
		offsetY
	];
}
const handleDirections = {
	["left"]: {
		x: -1,
		y: 0
	},
	["right"]: {
		x: 1,
		y: 0
	},
	["top"]: {
		x: 0,
		y: -1
	},
	["bottom"]: {
		x: 0,
		y: 1
	}
};
const getDirection = ({ source, sourcePosition = "bottom", target }) => {
	if (sourcePosition === "left" || sourcePosition === "right") return source.x < target.x ? {
		x: 1,
		y: 0
	} : {
		x: -1,
		y: 0
	};
	return source.y < target.y ? {
		x: 0,
		y: 1
	} : {
		x: 0,
		y: -1
	};
};
const distance = (a, b) => Math.sqrt(Math.pow(b.x - a.x, 2) + Math.pow(b.y - a.y, 2));
const isBetween = (a, b, c) => a.x === b.x && b.x === c.x && (b.y - a.y) * (c.y - b.y) >= 0 || a.y === b.y && b.y === c.y && (b.x - a.x) * (c.x - b.x) >= 0;
function getPoints({ source, sourcePosition = "bottom", target, targetPosition = "top", center, offset, stepPosition }) {
	const sourceDir = handleDirections[sourcePosition];
	const targetDir = handleDirections[targetPosition];
	const sourceGapped = {
		x: source.x + sourceDir.x * offset,
		y: source.y + sourceDir.y * offset
	};
	const targetGapped = {
		x: target.x + targetDir.x * offset,
		y: target.y + targetDir.y * offset
	};
	const dir = getDirection({
		source: sourceGapped,
		sourcePosition,
		target: targetGapped
	});
	const dirAccessor = dir.x !== 0 ? "x" : "y";
	const currDir = dir[dirAccessor];
	let points;
	let centerX, centerY;
	const sourceGapOffset = {
		x: 0,
		y: 0
	};
	const targetGapOffset = {
		x: 0,
		y: 0
	};
	const [, , defaultOffsetX, defaultOffsetY] = getEdgeCenter({
		sourceX: source.x,
		sourceY: source.y,
		targetX: target.x,
		targetY: target.y
	});
	if (sourceDir[dirAccessor] * targetDir[dirAccessor] === -1) {
		if (dirAccessor === "x") {
			centerX = center.x ?? sourceGapped.x + (targetGapped.x - sourceGapped.x) * stepPosition;
			centerY = center.y ?? (sourceGapped.y + targetGapped.y) / 2;
		} else {
			centerX = center.x ?? (sourceGapped.x + targetGapped.x) / 2;
			centerY = center.y ?? sourceGapped.y + (targetGapped.y - sourceGapped.y) * stepPosition;
		}
		const verticalSplit = [{
			x: centerX,
			y: sourceGapped.y
		}, {
			x: centerX,
			y: targetGapped.y
		}];
		const horizontalSplit = [{
			x: sourceGapped.x,
			y: centerY
		}, {
			x: targetGapped.x,
			y: centerY
		}];
		if (sourceDir[dirAccessor] === currDir) points = dirAccessor === "x" ? verticalSplit : horizontalSplit;
		else points = dirAccessor === "x" ? horizontalSplit : verticalSplit;
	} else {
		const sourceTarget = [{
			x: sourceGapped.x,
			y: targetGapped.y
		}];
		const targetSource = [{
			x: targetGapped.x,
			y: sourceGapped.y
		}];
		if (dirAccessor === "x") points = sourceDir.x === currDir ? targetSource : sourceTarget;
		else points = sourceDir.y === currDir ? sourceTarget : targetSource;
		if (sourcePosition === targetPosition) {
			const diff = Math.abs(source[dirAccessor] - target[dirAccessor]);
			if (diff <= offset) {
				const gapOffset = Math.min(offset - 1, offset - diff);
				if (sourceDir[dirAccessor] === currDir) sourceGapOffset[dirAccessor] = (sourceGapped[dirAccessor] > source[dirAccessor] ? -1 : 1) * gapOffset;
				else targetGapOffset[dirAccessor] = (targetGapped[dirAccessor] > target[dirAccessor] ? -1 : 1) * gapOffset;
			}
		}
		if (sourcePosition !== targetPosition) {
			const dirAccessorOpposite = dirAccessor === "x" ? "y" : "x";
			const isSameDir = sourceDir[dirAccessor] === targetDir[dirAccessorOpposite];
			const sourceGtTargetOppo = sourceGapped[dirAccessorOpposite] > targetGapped[dirAccessorOpposite];
			const sourceLtTargetOppo = sourceGapped[dirAccessorOpposite] < targetGapped[dirAccessorOpposite];
			if (sourceDir[dirAccessor] === 1 && (!isSameDir && sourceGtTargetOppo || isSameDir && sourceLtTargetOppo) || sourceDir[dirAccessor] !== 1 && (!isSameDir && sourceLtTargetOppo || isSameDir && sourceGtTargetOppo)) points = dirAccessor === "x" ? sourceTarget : targetSource;
		}
		const sourceGapPoint = {
			x: sourceGapped.x + sourceGapOffset.x,
			y: sourceGapped.y + sourceGapOffset.y
		};
		const targetGapPoint = {
			x: targetGapped.x + targetGapOffset.x,
			y: targetGapped.y + targetGapOffset.y
		};
		if (Math.max(Math.abs(sourceGapPoint.x - points[0].x), Math.abs(targetGapPoint.x - points[0].x)) >= Math.max(Math.abs(sourceGapPoint.y - points[0].y), Math.abs(targetGapPoint.y - points[0].y))) {
			centerX = (sourceGapPoint.x + targetGapPoint.x) / 2;
			centerY = points[0].y;
		} else {
			centerX = points[0].x;
			centerY = (sourceGapPoint.y + targetGapPoint.y) / 2;
		}
	}
	const gappedSource = {
		x: sourceGapped.x + sourceGapOffset.x,
		y: sourceGapped.y + sourceGapOffset.y
	};
	const gappedTarget = {
		x: targetGapped.x + targetGapOffset.x,
		y: targetGapped.y + targetGapOffset.y
	};
	const pathPoints = [];
	for (const point of [
		source,
		gappedSource,
		...points,
		gappedTarget,
		target
	]) {
		const [a, b] = pathPoints.slice(-2);
		if (b && isBetween(a, b, point)) pathPoints.pop();
		pathPoints.push(point);
	}
	return [
		pathPoints,
		centerX,
		centerY,
		defaultOffsetX,
		defaultOffsetY
	];
}
function getBend(a, b, c, size) {
	const bendSize = Math.min(distance(a, b) / 2, distance(b, c) / 2, size);
	const { x, y } = b;
	if (a.x === x && x === c.x || a.y === y && y === c.y) return `L${x} ${y}`;
	if (a.y === y) {
		const xDir = a.x < c.x ? -1 : 1;
		const yDir = a.y < c.y ? 1 : -1;
		return `L ${x + bendSize * xDir},${y}Q ${x},${y} ${x},${y + bendSize * yDir}`;
	}
	const xDir = a.x < c.x ? 1 : -1;
	return `L ${x},${y + bendSize * (a.y < c.y ? -1 : 1)}Q ${x},${y} ${x + bendSize * xDir},${y}`;
}
/**
* The `getSmoothStepPath` util returns everything you need to render a stepped path
* between two nodes. The `borderRadius` property can be used to choose how rounded
* the corners of those steps are.
* @public
* @returns A path string you can use in an SVG, the `labelX` and `labelY` position (center of path)
* and `offsetX`, `offsetY` between source handle and label.
*
* - `path`: the path to use in an SVG `<path>` element.
* - `labelX`: the `x` position you can use to render a label for this edge.
* - `labelY`: the `y` position you can use to render a label for this edge.
* - `offsetX`: the absolute difference between the source `x` position and the `x` position of the
* middle of this path.
* - `offsetY`: the absolute difference between the source `y` position and the `y` position of the
* middle of this path.
* @example
* ```js
*  const source = { x: 0, y: 20 };
*  const target = { x: 150, y: 100 };
*
*  const [path, labelX, labelY, offsetX, offsetY] = getSmoothStepPath({
*    sourceX: source.x,
*    sourceY: source.y,
*    sourcePosition: Position.Right,
*    targetX: target.x,
*    targetY: target.y,
*    targetPosition: Position.Left,
*  });
* ```
* @remarks This function returns a tuple (aka a fixed-size array) to make it easier to work with multiple edge paths at once.
*/
function getSmoothStepPath({ sourceX, sourceY, sourcePosition = "bottom", targetX, targetY, targetPosition = "top", borderRadius = 5, centerX, centerY, offset = 20, stepPosition = .5 }) {
	const [points, labelX, labelY, offsetX, offsetY] = getPoints({
		source: {
			x: sourceX,
			y: sourceY
		},
		sourcePosition,
		target: {
			x: targetX,
			y: targetY
		},
		targetPosition,
		center: {
			x: centerX,
			y: centerY
		},
		offset,
		stepPosition
	});
	let path = `M${points[0].x} ${points[0].y}`;
	for (let i = 1; i < points.length - 1; i++) path += getBend(points[i - 1], points[i], points[i + 1], borderRadius);
	path += `L${points[points.length - 1].x} ${points[points.length - 1].y}`;
	return [
		path,
		labelX,
		labelY,
		offsetX,
		offsetY
	];
}
function isNodeInitialized(node) {
	return node && !!(node.internals.handleBounds || node.handles?.length) && !!(node.measured.width || node.width || node.initialWidth);
}
function getEdgePosition(params) {
	const { sourceNode, targetNode } = params;
	if (!isNodeInitialized(sourceNode) || !isNodeInitialized(targetNode)) return null;
	const sourceHandleBounds = sourceNode.internals.handleBounds;
	const targetHandleBounds = targetNode.internals.handleBounds;
	const sourceHandle = getHandle$1(sourceHandleBounds?.source ?? [], params.sourceHandle);
	const targetHandle = getHandle$1(params.connectionMode === "strict" ? targetHandleBounds?.target ?? [] : (targetHandleBounds?.target ?? []).concat(targetHandleBounds?.source ?? []), params.targetHandle);
	if (!sourceHandle || !targetHandle) {
		params.onError?.("008", errorMessages["error008"](!sourceHandle ? "source" : "target", {
			id: params.id,
			sourceHandle: params.sourceHandle,
			targetHandle: params.targetHandle
		}));
		return null;
	}
	const sourcePosition = sourceHandle?.position || "bottom";
	const targetPosition = targetHandle?.position || "top";
	const source = getHandlePosition(sourceNode, sourceHandle, sourcePosition);
	const target = getHandlePosition(targetNode, targetHandle, targetPosition);
	return {
		sourceX: source.x,
		sourceY: source.y,
		targetX: target.x,
		targetY: target.y,
		sourcePosition,
		targetPosition
	};
}
function getHandlePosition(node, handle, fallbackPosition = "left", center = false) {
	const x = (handle?.x ?? 0) + node.internals.positionAbsolute.x;
	const y = (handle?.y ?? 0) + node.internals.positionAbsolute.y;
	const { width, height } = handle ?? getNodeDimensions(node);
	if (center) return {
		x: x + width / 2,
		y: y + height / 2
	};
	switch (handle?.position ?? fallbackPosition) {
		case "top": return {
			x: x + width / 2,
			y
		};
		case "right": return {
			x: x + width,
			y: y + height / 2
		};
		case "bottom": return {
			x: x + width / 2,
			y: y + height
		};
		case "left": return {
			x,
			y: y + height / 2
		};
	}
}
function getHandle$1(bounds, handleId) {
	if (!bounds) return null;
	return (!handleId ? bounds[0] : bounds.find((d) => d.id === handleId)) || null;
}
function getMarkerId(marker, id) {
	if (!marker) return "";
	if (typeof marker === "string") return marker;
	return `${id ? `${id}__` : ""}${Object.keys(marker).sort().map((key) => `${key}=${marker[key]}`).join("&")}`;
}
function createMarkerIds(edges, { id, defaultColor, defaultMarkerStart, defaultMarkerEnd }) {
	const ids = /* @__PURE__ */ new Set();
	return edges.reduce((markers, edge) => {
		[edge.markerStart || defaultMarkerStart, edge.markerEnd || defaultMarkerEnd].forEach((marker) => {
			if (marker && typeof marker === "object") {
				const markerId = getMarkerId(marker, id);
				if (!ids.has(markerId)) {
					markers.push({
						id: markerId,
						color: marker.color || defaultColor,
						...marker
					});
					ids.add(markerId);
				}
			}
		});
		return markers;
	}, []).sort((a, b) => a.id.localeCompare(b.id));
}
const SELECTED_NODE_Z = 1e3;
const ROOT_PARENT_Z_INCREMENT = 10;
const adoptUserNodesDefaultOptions = {
	nodeOrigin: [0, 0],
	nodeExtent: infiniteExtent,
	elevateNodesOnSelect: true,
	zIndexMode: "basic",
	defaults: {},
	checkEquality: true
};
function mergeObjects(base, incoming) {
	const result = { ...base };
	for (const key in incoming) if (incoming[key] !== void 0) result[key] = incoming[key];
	return result;
}
function getPositionAbsolute(node, nodeOrigin, nodeExtent = infiniteExtent) {
	return clampPosition(getNodePositionWithOrigin(node, nodeOrigin), isCoordinateExtent(node.extent) ? node.extent : nodeExtent, getNodeDimensions(node));
}
function parseHandles(userNode, internalNode) {
	if (!userNode.handles) return !userNode.measured ? void 0 : internalNode?.internals.handleBounds;
	const source = [];
	const target = [];
	for (const handle of userNode.handles) {
		const handleBounds = {
			id: handle.id,
			width: handle.width ?? 1,
			height: handle.height ?? 1,
			nodeId: userNode.id,
			x: handle.x,
			y: handle.y,
			position: handle.position,
			type: handle.type
		};
		if (handle.type === "source") source.push(handleBounds);
		else if (handle.type === "target") target.push(handleBounds);
	}
	return {
		source,
		target
	};
}
function isManualZIndexMode(zIndexMode) {
	return zIndexMode === "manual";
}
function adoptUserNodes(nodes, nodeLookup, parentLookup, options = {}) {
	const _options = mergeObjects(adoptUserNodesDefaultOptions, options);
	const rootParentIndex = { i: 0 };
	const tmpLookup = new Map(nodeLookup);
	const hasSubflows = !!options.defaults?.parentId || nodes.some((node) => !!node.parentId);
	const selectedNodeZ = _options?.elevateNodesOnSelect && !isManualZIndexMode(_options.zIndexMode) ? SELECTED_NODE_Z : 0;
	const processedNodes = /* @__PURE__ */ new Set();
	const deferredChildNodes = /* @__PURE__ */ new Map();
	let nodesInitialized = nodes.length > 0;
	let hasSelectedNodes = false;
	const updatedNodes = /* @__PURE__ */ new Set();
	function updateNode(node) {
		if (updatedNodes.has(node.id)) {
			const internalNode = nodeLookup.get(node.id);
			if (internalNode) Object.assign(internalNode, node);
		} else {
			updatedNodes.add(node.id);
			nodeLookup.set(node.id, node);
		}
	}
	nodeLookup.clear();
	parentLookup.clear();
	const subflowContext = {
		nodeLookup,
		parentLookup,
		options,
		rootParentIndex,
		processedNodes,
		deferredChildNodes,
		updateNode
	};
	for (const userNode of nodes) {
		let internalNode = tmpLookup.get(userNode.id);
		if (_options.checkEquality && userNode === internalNode?.internals.userNode) nodeLookup.set(userNode.id, internalNode);
		else {
			internalNode = {
				..._options.defaults,
				...userNode,
				measured: {
					width: userNode.measured?.width,
					height: userNode.measured?.height
				},
				internals: {
					positionAbsolute: getPositionAbsolute(userNode, _options.nodeOrigin, _options.nodeExtent),
					handleBounds: parseHandles(userNode, internalNode),
					z: calculateZ(userNode, selectedNodeZ, _options.zIndexMode),
					userNode,
					isParent: false
				}
			};
			updateNode(internalNode);
		}
		if ((internalNode.measured === void 0 || internalNode.measured.width === void 0 || internalNode.measured.height === void 0) && !internalNode.hidden) nodesInitialized = false;
		if (hasSubflows) resolveSubflowsForNode(internalNode, subflowContext);
		hasSelectedNodes || (hasSelectedNodes = userNode.selected ?? false);
	}
	for (const id of tmpLookup.keys()) {
		const node = nodeLookup.get(id);
		if (!node) updatedNodes.add(id);
		else if (node.internals.isParent && !parentLookup.has(id)) updateNode({
			...node,
			internals: {
				...node.internals,
				isParent: false
			}
		});
	}
	return {
		nodesInitialized,
		hasSelectedNodes,
		updatedNodes
	};
}
function resolveSubflowsForNode(node, context) {
	const { nodeLookup, parentLookup, options, rootParentIndex, processedNodes, deferredChildNodes, updateNode } = context;
	if (node.parentId && !processedNodes.has(node.parentId)) {
		const children = deferredChildNodes.get(node.parentId) ?? [];
		children.push(node);
		deferredChildNodes.set(node.parentId, children);
		return;
	}
	if (node.parentId) updateChildNode(node, nodeLookup, parentLookup, options, rootParentIndex, updateNode);
	processedNodes.add(node.id);
	const children = deferredChildNodes.get(node.id);
	if (children) {
		deferredChildNodes.delete(node.id);
		children.forEach((child) => resolveSubflowsForNode(child, context));
	}
}
function updateParentLookup(node, parentLookup, parentNode, updateNode) {
	if (!node.parentId) return;
	const childNodes = parentLookup.get(node.parentId);
	if (childNodes) childNodes.set(node.id, node);
	else parentLookup.set(node.parentId, /* @__PURE__ */ new Map([[node.id, node]]));
	if (!parentNode.internals.isParent) updateNode({
		...parentNode,
		internals: {
			...parentNode.internals,
			isParent: true
		}
	});
}
/**
* Updates positionAbsolute and zIndex of a child node and the parentLookup.
*/
function updateChildNode(node, nodeLookup, parentLookup, options, rootParentIndex, updateNode = (node) => {
	nodeLookup.set(node.id, node);
}) {
	const mergedOptions = mergeObjects(adoptUserNodesDefaultOptions, options);
	const { zIndexMode } = mergedOptions;
	const parentId = node.parentId;
	const parentNode = nodeLookup.get(parentId);
	if (!parentNode) {
		console.warn(`Parent node ${parentId} not found.`);
		return;
	}
	if (rootParentIndex && !parentNode.parentId && parentNode.internals.rootParentIndex === void 0 && zIndexMode === "auto") {
		parentNode.internals.rootParentIndex = ++rootParentIndex.i;
		parentNode.internals.z = parentNode.internals.z + rootParentIndex.i * ROOT_PARENT_Z_INCREMENT;
	}
	if (rootParentIndex && parentNode.internals.rootParentIndex !== void 0) rootParentIndex.i = parentNode.internals.rootParentIndex;
	updateParentLookup(updateChildXYZ(node, parentNode, {
		nodeLookup,
		options: mergedOptions,
		updateNode
	}), parentLookup, parentNode, updateNode);
}
/**
* Updates positionAbsolute and zIndex of a child node and the parentLookup.
*/
function updateChildXYZ(node, parentNode, context) {
	const { elevateNodesOnSelect, nodeOrigin, nodeExtent, zIndexMode } = context.options;
	const { x, y, z } = calculateChildXYZ(node, parentNode, nodeOrigin, nodeExtent, elevateNodesOnSelect && !isManualZIndexMode(zIndexMode) ? SELECTED_NODE_Z : 0, zIndexMode);
	const { positionAbsolute } = node.internals;
	const positionChanged = x !== positionAbsolute.x || y !== positionAbsolute.y;
	if (positionChanged || z !== node.internals.z) {
		const newNode = {
			...node,
			internals: {
				...node.internals,
				positionAbsolute: positionChanged ? {
					x,
					y
				} : positionAbsolute,
				z
			}
		};
		context.updateNode(newNode);
		return newNode;
	}
	return node;
}
function calculateZ(node, selectedNodeZ, zIndexMode) {
	const zIndex = isNumeric(node.zIndex) ? node.zIndex : 0;
	if (isManualZIndexMode(zIndexMode)) return zIndex;
	return zIndex + (node.selected ? selectedNodeZ : 0);
}
function calculateChildXYZ(childNode, parentNode, nodeOrigin, nodeExtent, selectedNodeZ, zIndexMode) {
	const { x: parentX, y: parentY } = parentNode.internals.positionAbsolute;
	const childDimensions = getNodeDimensions(childNode);
	const positionWithOrigin = getNodePositionWithOrigin(childNode, nodeOrigin);
	const clampedPosition = isCoordinateExtent(childNode.extent) ? clampPosition(positionWithOrigin, childNode.extent, childDimensions) : positionWithOrigin;
	let absolutePosition = clampPosition({
		x: parentX + clampedPosition.x,
		y: parentY + clampedPosition.y
	}, nodeExtent, childDimensions);
	if (childNode.extent === "parent") absolutePosition = clampPositionToParent(absolutePosition, childDimensions, parentNode);
	const childZ = calculateZ(childNode, selectedNodeZ, zIndexMode);
	const parentZ = parentNode.internals.z ?? 0;
	return {
		x: absolutePosition.x,
		y: absolutePosition.y,
		z: parentZ >= childZ ? parentZ + 1 : childZ
	};
}
function handleExpandParent(children, nodeLookup, parentLookup, nodeOrigin = [0, 0]) {
	const changes = [];
	const parentExpansions = /* @__PURE__ */ new Map();
	for (const child of children) {
		const parent = nodeLookup.get(child.parentId);
		if (!parent) continue;
		const expandedRect = getBoundsOfRects(parentExpansions.get(child.parentId)?.expandedRect ?? nodeToRect(parent), child.rect);
		parentExpansions.set(child.parentId, {
			expandedRect,
			parent
		});
	}
	if (parentExpansions.size > 0) parentExpansions.forEach(({ expandedRect, parent }, parentId) => {
		const positionAbsolute = parent.internals.positionAbsolute;
		const dimensions = getNodeDimensions(parent);
		const origin = parent.origin ?? nodeOrigin;
		const xChange = expandedRect.x < positionAbsolute.x ? Math.round(Math.abs(positionAbsolute.x - expandedRect.x)) : 0;
		const yChange = expandedRect.y < positionAbsolute.y ? Math.round(Math.abs(positionAbsolute.y - expandedRect.y)) : 0;
		const newWidth = Math.max(dimensions.width, Math.round(expandedRect.width));
		const newHeight = Math.max(dimensions.height, Math.round(expandedRect.height));
		const widthChange = (newWidth - dimensions.width) * origin[0];
		const heightChange = (newHeight - dimensions.height) * origin[1];
		if (xChange > 0 || yChange > 0 || widthChange || heightChange) {
			changes.push(positionChange(parentId, {
				x: parent.position.x - xChange + widthChange,
				y: parent.position.y - yChange + heightChange
			}));
			parentLookup.get(parentId)?.forEach((childNode) => {
				if (!children.some((child) => child.id === childNode.id)) changes.push(positionChange(childNode.id, {
					x: childNode.position.x + xChange,
					y: childNode.position.y + yChange
				}));
			});
		}
		if (dimensions.width < expandedRect.width || dimensions.height < expandedRect.height || xChange || yChange) changes.push({
			id: parentId,
			type: "dimensions",
			setAttributes: true,
			dimensions: {
				width: newWidth + (xChange ? origin[0] * xChange - widthChange : 0),
				height: newHeight + (yChange ? origin[1] * yChange - heightChange : 0)
			}
		});
	});
	return changes;
}
function updateNodeInternals(updates, nodeLookup, parentLookup, domNode, nodeOrigin, nodeExtent, zIndexMode) {
	const updatedNodes = /* @__PURE__ */ new Set();
	const updateNode = (node) => {
		nodeLookup.set(node.id, node);
		updatedNodes.add(node.id);
	};
	const viewportNode = domNode?.querySelector(".xyflow__viewport");
	let updatedInternals = false;
	if (!viewportNode) return {
		changes: [],
		updatedInternals,
		updatedNodes
	};
	const changes = [];
	const style = window.getComputedStyle(viewportNode);
	const { m22: zoom } = new window.DOMMatrixReadOnly(style.transform);
	const parentExpandChildren = [];
	const expandParentIds = [];
	for (const update of updates.values()) {
		const node = nodeLookup.get(update.id);
		if (!node) continue;
		if (node.hidden) {
			updateNode({
				...node,
				internals: {
					...node.internals,
					handleBounds: void 0
				}
			});
			updatedInternals = true;
			continue;
		}
		const dimensions = getDimensions(update.nodeElement);
		const dimensionChanged = node.measured.width !== dimensions.width || node.measured.height !== dimensions.height;
		if (!!(dimensions.width && dimensions.height && (dimensionChanged || !node.internals.handleBounds || update.force))) {
			const nodeBounds = update.nodeElement.getBoundingClientRect();
			const measuredNode = {
				...node,
				measured: dimensions
			};
			updateNode({
				...measuredNode,
				internals: {
					...node.internals,
					positionAbsolute: node.parentId ? node.internals.positionAbsolute : getPositionAbsolute(measuredNode, nodeOrigin, nodeExtent),
					handleBounds: {
						source: getHandleBounds("source", update.nodeElement, nodeBounds, zoom, node.id),
						target: getHandleBounds("target", update.nodeElement, nodeBounds, zoom, node.id)
					}
				}
			});
			updatedInternals = true;
			if (dimensionChanged) {
				changes.push(dimensionChange(node.id, dimensions));
				if (node.expandParent && node.parentId) expandParentIds.push(node.id);
			}
		}
	}
	if (updatedInternals) {
		const childOptions = {
			nodeOrigin,
			nodeExtent,
			zIndexMode
		};
		for (const childNodes of parentLookup.values()) for (const childId of childNodes.keys()) {
			const childNode = nodeLookup.get(childId);
			if (childNode) updateChildNode(childNode, nodeLookup, parentLookup, childOptions, void 0, (node) => updateNode(node));
		}
	}
	for (const id of expandParentIds) {
		const node = nodeLookup.get(id);
		parentExpandChildren.push({
			id,
			parentId: node.parentId,
			rect: nodeToRect(node, nodeOrigin)
		});
	}
	if (parentExpandChildren.length > 0) {
		const parentExpandChanges = handleExpandParent(parentExpandChildren, nodeLookup, parentLookup, nodeOrigin);
		changes.push(...parentExpandChanges);
	}
	return {
		changes,
		updatedInternals,
		updatedNodes
	};
}
async function panBy({ delta, panZoom, transform, translateExtent, width, height }) {
	if (!panZoom || !delta.x && !delta.y) return false;
	const nextViewport = await panZoom.setViewportConstrained({
		x: transform[0] + delta.x,
		y: transform[1] + delta.y,
		zoom: transform[2]
	}, [[0, 0], [width, height]], translateExtent);
	return !!nextViewport && (nextViewport.x !== transform[0] || nextViewport.y !== transform[1] || nextViewport.k !== transform[2]);
}
/**
* this function adds the connection to the connectionLookup
* at the following keys: nodeId-type-handleId, nodeId-type and nodeId
* @param type type of the connection
* @param connection connection that should be added to the lookup
* @param connectionKey at which key the connection should be added
* @param connectionLookup reference to the connection lookup
* @param nodeId nodeId of the connection
* @param handleId handleId of the connection
*/
function addConnectionToLookup(type, connection, connectionKey, connectionLookup, nodeId, handleId, updatedConnectionKeys) {
	let key = nodeId;
	let nodeMap = connectionLookup.get(key);
	if (!nodeMap || !updatedConnectionKeys.has(key)) {
		nodeMap = new Map(nodeMap);
		updatedConnectionKeys.add(key);
		connectionLookup.set(key, nodeMap);
	}
	nodeMap.set(connectionKey, connection);
	key = `${nodeId}-${type}`;
	let typeMap = connectionLookup.get(key);
	if (!typeMap || !updatedConnectionKeys.has(key)) {
		typeMap = new Map(typeMap);
		updatedConnectionKeys.add(key);
		connectionLookup.set(key, typeMap);
	}
	typeMap.set(connectionKey, connection);
	if (handleId) {
		key = `${nodeId}-${type}-${handleId}`;
		let handleMap = connectionLookup.get(key);
		if (!handleMap || !updatedConnectionKeys.has(key)) {
			handleMap = new Map(handleMap);
			updatedConnectionKeys.add(key);
			connectionLookup.set(key, handleMap);
		}
		handleMap.set(connectionKey, connection);
	}
}
function removeConnectionFromLookup(type, connectionKey, connectionLookup, nodeId, handleId, updatedConnectionKeys) {
	const keys = [nodeId, `${nodeId}-${type}`];
	if (handleId) keys.push(`${nodeId}-${type}-${handleId}`);
	for (const key of keys) {
		let map = connectionLookup.get(key);
		if (!map) continue;
		if (!updatedConnectionKeys.has(key)) {
			map = new Map(map);
			connectionLookup.set(key, map);
			updatedConnectionKeys.add(key);
		}
		map.delete(connectionKey);
		if (map.size === 0) connectionLookup.delete(key);
	}
}
function syncEdgeConnections(connectionLookup, edge, action, updatedConnectionKeys) {
	const { source: sourceNode, target: targetNode, sourceHandle = null, targetHandle = null } = edge;
	const connection = {
		edgeId: edge.id,
		source: sourceNode,
		target: targetNode,
		sourceHandle,
		targetHandle
	};
	const sourceKey = `${sourceNode}-${sourceHandle}--${targetNode}-${targetHandle}`;
	const targetKey = `${targetNode}-${targetHandle}--${sourceNode}-${sourceHandle}`;
	if (action === "add") {
		addConnectionToLookup("source", connection, targetKey, connectionLookup, sourceNode, sourceHandle, updatedConnectionKeys);
		addConnectionToLookup("target", connection, sourceKey, connectionLookup, targetNode, targetHandle, updatedConnectionKeys);
	} else {
		removeConnectionFromLookup("source", targetKey, connectionLookup, sourceNode, sourceHandle, updatedConnectionKeys);
		removeConnectionFromLookup("target", sourceKey, connectionLookup, targetNode, targetHandle, updatedConnectionKeys);
	}
}
function updateConnectionLookup(connectionLookup, edgeLookup, edges) {
	const tmpLookup = new Map(edgeLookup);
	const updatedEdges = /* @__PURE__ */ new Set();
	const updatedConnectionKeys = /* @__PURE__ */ new Set();
	const connectionsToAdd = [];
	edgeLookup.clear();
	for (const edge of edges) {
		const existing = tmpLookup.get(edge.id);
		if (existing === edge) {
			edgeLookup.set(edge.id, edge);
			continue;
		}
		if (!existing || existing.source !== edge.source || existing.target !== edge.target || existing.sourceHandle != edge.sourceHandle || existing.targetHandle != edge.targetHandle) {
			if (existing) syncEdgeConnections(connectionLookup, existing, "remove", updatedConnectionKeys);
			connectionsToAdd.push(edge);
		}
		edgeLookup.set(edge.id, edge);
		updatedEdges.add(edge.id);
	}
	for (const edge of tmpLookup.values()) if (!edgeLookup.has(edge.id)) {
		syncEdgeConnections(connectionLookup, edge, "remove", updatedConnectionKeys);
		updatedEdges.add(edge.id);
	}
	for (const edge of connectionsToAdd) syncEdgeConnections(connectionLookup, edge, "add", updatedConnectionKeys);
	return { updatedEdges };
}
function changeParentNode(nodeId, nodeLookup, parentId, nodeOrigin, updateNodeCallback) {
	const node = nodeLookup.get(nodeId);
	if (!node) {
		console.warn(`changeParent: Node "${nodeId}" does not exists`);
		return;
	}
	if (parentId === nodeId) return;
	const childPosition = node.internals.positionAbsolute;
	const childOrigin = node.origin ?? nodeOrigin;
	const childDimensions = getNodeDimensions(node);
	const originCorrection = {
		x: childOrigin[0] * childDimensions.width,
		y: childOrigin[1] * childDimensions.height
	};
	if (parentId === null) {
		updateNodeCallback({
			nodeId,
			parentId,
			x: childPosition.x + originCorrection.x,
			y: childPosition.y + originCorrection.y
		});
		return;
	}
	const parentNode = nodeLookup.get(parentId);
	if (!parentNode) {
		console.warn(`changeParent: Parent node "${parentId}" does not exists`);
		return;
	}
	const parentPosition = parentNode.internals.positionAbsolute;
	updateNodeCallback({
		nodeId,
		parentId,
		x: childPosition.x + originCorrection.x - parentPosition.x,
		y: childPosition.y + originCorrection.y - parentPosition.y
	});
}
function isParentSelected(node, nodeLookup) {
	if (!node.parentId) return false;
	const parentNode = nodeLookup.get(node.parentId);
	if (!parentNode) return false;
	if (parentNode.selected) return true;
	return isParentSelected(parentNode, nodeLookup);
}
function hasSelector(target, selector, domNode) {
	let current = target;
	do {
		if (current?.matches?.(selector)) return true;
		if (current === domNode) return false;
		current = current?.parentElement;
	} while (current);
	return false;
}
function getDragItems(nodeLookup, nodesDraggable, mousePos, nodeId, onlyDragNode) {
	const dragItems = /* @__PURE__ */ new Map();
	for (const [id, node] of nodeLookup) if ((onlyDragNode ? node.id === nodeId : node.selected || node.id === nodeId) && (onlyDragNode || !node.parentId || !isParentSelected(node, nodeLookup)) && (node.draggable || nodesDraggable && typeof node.draggable === "undefined")) {
		const internalNode = nodeLookup.get(id);
		if (internalNode) dragItems.set(id, {
			id,
			position: internalNode.position || {
				x: 0,
				y: 0
			},
			distance: {
				x: mousePos.x - internalNode.internals.positionAbsolute.x,
				y: mousePos.y - internalNode.internals.positionAbsolute.y
			},
			extent: internalNode.extent,
			parentId: internalNode.parentId,
			origin: internalNode.origin,
			expandParent: internalNode.expandParent,
			internals: { positionAbsolute: internalNode.internals.positionAbsolute || {
				x: 0,
				y: 0
			} },
			measured: {
				width: internalNode.measured.width ?? 0,
				height: internalNode.measured.height ?? 0
			}
		});
	}
	return dragItems;
}
function getEventHandlerParams({ nodeId, dragItems, nodeLookup, dragging = true }) {
	const nodesFromDragItems = [];
	for (const [id, dragItem] of dragItems) {
		const node = nodeLookup.get(id)?.internals.userNode;
		if (node) nodesFromDragItems.push({
			...node,
			position: dragItem.position,
			dragging
		});
	}
	if (!nodeId) return [nodesFromDragItems[0], nodesFromDragItems];
	const node = nodeLookup.get(nodeId)?.internals.userNode;
	return [!node ? nodesFromDragItems[0] : {
		...node,
		position: dragItems.get(nodeId)?.position || node.position,
		dragging
	}, nodesFromDragItems];
}
/**
* If a selection is being dragged we want to apply the same snap offset to all nodes in the selection.
* This function calculates the snap offset based on the first node in the selection.
*/
function calculateSnapOffset({ dragItems, snapGrid, x, y }) {
	const refDragItem = dragItems.values().next().value;
	if (!refDragItem) return null;
	const refPos = {
		x: x - refDragItem.distance.x,
		y: y - refDragItem.distance.y
	};
	const refPosSnapped = snapPosition(refPos, snapGrid);
	return {
		x: refPosSnapped.x - refPos.x,
		y: refPosSnapped.y - refPos.y
	};
}
function XYDrag({ onNodeMouseDown, getStoreItems, onDragStart, onDrag, onDragStop }) {
	let lastPos = {
		x: null,
		y: null
	};
	let autoPanId = 0;
	let dragItems = /* @__PURE__ */ new Map();
	let autoPanStarted = false;
	let mousePosition = {
		x: 0,
		y: 0
	};
	let initialMousePosition = {
		x: 0,
		y: 0
	};
	let containerBounds = null;
	let dragStarted = false;
	let d3Selection = null;
	let abortDrag = false;
	let nodePositionsChanged = false;
	let dragEvent = null;
	let noDragClassName;
	let handleSelector;
	let isSelectable;
	let nodeId;
	let domNode;
	function preventNextClick(sourceEvent) {
		const view = sourceEvent.view ?? window;
		const suppressClick = (event) => {
			event.preventDefault();
			event.stopImmediatePropagation();
		};
		view.addEventListener("click", suppressClick, { capture: true });
		setTimeout(() => view.removeEventListener("click", suppressClick, { capture: true }), 0);
	}
	function updateNodes({ x, y }) {
		const { nodeLookup, nodeExtent, snapGrid, snapToGrid, nodeOrigin, onNodeDrag, onSelectionDrag, onError, updateNodePositions } = getStoreItems();
		lastPos = {
			x,
			y
		};
		let hasChange = false;
		const isMultiDrag = dragItems.size > 1;
		const nodesBox = isMultiDrag && nodeExtent ? rectToBox(getInternalNodesBounds(dragItems)) : null;
		const multiDragSnapOffset = isMultiDrag && snapToGrid ? calculateSnapOffset({
			dragItems,
			snapGrid,
			x,
			y
		}) : null;
		for (const [id, dragItem] of dragItems) {
			if (!nodeLookup.has(id)) continue;
			let nextPosition = {
				x: x - dragItem.distance.x,
				y: y - dragItem.distance.y
			};
			if (snapToGrid) nextPosition = multiDragSnapOffset ? {
				x: Math.round(nextPosition.x + multiDragSnapOffset.x),
				y: Math.round(nextPosition.y + multiDragSnapOffset.y)
			} : snapPosition(nextPosition, snapGrid);
			let adjustedNodeExtent = null;
			if (isMultiDrag && nodeExtent && !dragItem.extent && nodesBox) {
				const { positionAbsolute } = dragItem.internals;
				const x1 = positionAbsolute.x - nodesBox.x + nodeExtent[0][0];
				const x2 = positionAbsolute.x + dragItem.measured.width - nodesBox.x2 + nodeExtent[1][0];
				const y1 = positionAbsolute.y - nodesBox.y + nodeExtent[0][1];
				const y2 = positionAbsolute.y + dragItem.measured.height - nodesBox.y2 + nodeExtent[1][1];
				adjustedNodeExtent = [[x1, y1], [x2, y2]];
			}
			const { position, positionAbsolute } = calculateNodePosition({
				nodeId: id,
				nextPosition,
				nodeLookup,
				nodeExtent: adjustedNodeExtent ? adjustedNodeExtent : nodeExtent,
				nodeOrigin,
				onError
			});
			hasChange = hasChange || dragItem.position.x !== position.x || dragItem.position.y !== position.y;
			dragItem.position = position;
			dragItem.internals.positionAbsolute = positionAbsolute;
		}
		nodePositionsChanged = nodePositionsChanged || hasChange;
		if (!hasChange) return;
		updateNodePositions(dragItems, true);
		if (dragEvent && (onDrag || onNodeDrag || !nodeId && onSelectionDrag)) {
			const [currentNode, currentNodes] = getEventHandlerParams({
				nodeId,
				dragItems,
				nodeLookup
			});
			onDrag?.(dragEvent, dragItems, currentNode, currentNodes);
			onNodeDrag?.(dragEvent, currentNode, currentNodes);
			if (!nodeId) onSelectionDrag?.(dragEvent, currentNodes);
		}
	}
	async function autoPan() {
		if (!containerBounds) return;
		const { transform, panBy, autoPanSpeed, autoPanOnNodeDrag } = getStoreItems();
		if (!autoPanOnNodeDrag) {
			autoPanStarted = false;
			cancelAnimationFrame(autoPanId);
			return;
		}
		const [xMovement, yMovement] = calcAutoPan(mousePosition, containerBounds, autoPanSpeed);
		if (xMovement !== 0 || yMovement !== 0) {
			lastPos.x = (lastPos.x ?? 0) - xMovement / transform[2];
			lastPos.y = (lastPos.y ?? 0) - yMovement / transform[2];
			if (await panBy({
				x: xMovement,
				y: yMovement
			})) updateNodes(lastPos);
		}
		autoPanId = requestAnimationFrame(() => {
			autoPan();
		});
	}
	function startDrag(event) {
		const { nodeLookup, multiSelectionActive, nodesDraggable, transform, snapGrid, snapToGrid, selectNodesOnDrag, onNodeDragStart, onSelectionDragStart, unselectNodesAndEdges } = getStoreItems();
		dragStarted = true;
		const isUnselectedNodeDrag = !!nodeId && !multiSelectionActive && !nodeLookup.get(nodeId)?.selected;
		if ((!selectNodesOnDrag || !isSelectable) && !multiSelectionActive && nodeId) {
			if (!nodeLookup.get(nodeId)?.selected) unselectNodesAndEdges();
		}
		if (isSelectable && selectNodesOnDrag && nodeId) onNodeMouseDown?.(nodeId);
		const pointerPos = getPointerPosition(event.sourceEvent, {
			transform,
			snapGrid,
			snapToGrid,
			containerBounds
		});
		lastPos = pointerPos;
		dragItems = getDragItems(nodeLookup, nodesDraggable, pointerPos, nodeId, isUnselectedNodeDrag);
		if (dragItems.size > 0 && (onDragStart || onNodeDragStart || !nodeId && onSelectionDragStart)) {
			const [currentNode, currentNodes] = getEventHandlerParams({
				nodeId,
				dragItems,
				nodeLookup
			});
			onDragStart?.(event.sourceEvent, dragItems, currentNode, currentNodes);
			onNodeDragStart?.(event.sourceEvent, currentNode, currentNodes);
			if (!nodeId) onSelectionDragStart?.(event.sourceEvent, currentNodes);
		}
	}
	const d3DragInstance = drag().clickDistance(Infinity).on("start", (event) => {
		const { domNode, nodeDragThreshold, transform, snapGrid, snapToGrid } = getStoreItems();
		containerBounds = domNode?.getBoundingClientRect() || null;
		dragStarted = false;
		autoPanStarted = false;
		abortDrag = false;
		nodePositionsChanged = false;
		dragEvent = event.sourceEvent;
		if (nodeDragThreshold === 0) startDrag(event);
		lastPos = getPointerPosition(event.sourceEvent, {
			transform,
			snapGrid,
			snapToGrid,
			containerBounds
		});
		mousePosition = getEventPosition(event.sourceEvent, containerBounds);
		initialMousePosition = mousePosition;
	}).on("drag", (event) => {
		const { autoPanOnNodeDrag, transform, snapGrid, snapToGrid, nodeDragThreshold, nodeLookup } = getStoreItems();
		dragEvent = event.sourceEvent;
		const pointerPos = getPointerPosition(dragEvent, {
			transform,
			snapGrid,
			snapToGrid,
			containerBounds
		});
		if (isTouchEvent(dragEvent) && dragEvent.type === "touchmove" && dragEvent.touches.length > 1 || nodeId && !nodeLookup.has(nodeId)) abortDrag = true;
		if (abortDrag) return;
		if (!autoPanStarted && autoPanOnNodeDrag && dragStarted) {
			autoPanStarted = true;
			autoPan();
		}
		if (!dragStarted) {
			const currentMousePosition = getEventPosition(event.sourceEvent, containerBounds);
			const dx = currentMousePosition.x - initialMousePosition.x;
			const dy = currentMousePosition.y - initialMousePosition.y;
			if (Math.hypot(dx, dy) > nodeDragThreshold) startDrag(event);
		}
		if ((lastPos.x !== pointerPos.xSnapped || lastPos.y !== pointerPos.ySnapped) && dragItems && dragStarted) {
			mousePosition = getEventPosition(dragEvent, containerBounds);
			updateNodes(pointerPos);
		}
	}).on("end", (event) => {
		if (!domNode?.contains(event.sourceEvent.target) || nodePositionsChanged) preventNextClick(event.sourceEvent);
		if (!dragStarted || abortDrag) {
			if (abortDrag && dragItems.size > 0) getStoreItems().updateNodePositions(dragItems, false);
			return;
		}
		cancelAnimationFrame(autoPanId);
		if (dragItems.size > 0) {
			const { nodeLookup, updateNodePositions, onNodeDragStop, onSelectionDragStop } = getStoreItems();
			if (nodePositionsChanged) {
				updateNodePositions(dragItems, false);
				nodePositionsChanged = false;
			}
			if (onDragStop || onNodeDragStop || !nodeId && onSelectionDragStop) {
				const [currentNode, currentNodes] = getEventHandlerParams({
					nodeId,
					dragItems,
					nodeLookup,
					dragging: false
				});
				onDragStop?.(event.sourceEvent, dragItems, currentNode, currentNodes);
				onNodeDragStop?.(event.sourceEvent, currentNode, currentNodes);
				if (!nodeId) onSelectionDragStop?.(event.sourceEvent, currentNodes);
			}
		}
	}).filter((event) => {
		const target = event.target;
		const boundNode = domNode;
		if (!boundNode) return false;
		return !event.button && (!noDragClassName || !hasSelector(target, `.${noDragClassName}`, boundNode)) && (!handleSelector || hasSelector(target, handleSelector, boundNode));
	});
	function update(params) {
		noDragClassName = params.noDragClassName;
		handleSelector = params.handleSelector;
		isSelectable = params.isSelectable;
		nodeId = params.nodeId;
		if (params.domNode === domNode) return;
		domNode = params.domNode;
		d3Selection?.on(".drag", null);
		d3Selection = select(domNode);
		d3Selection.call(d3DragInstance);
	}
	function destroy() {
		d3Selection?.on(".drag", null);
		d3Selection = null;
		domNode = void 0;
	}
	return {
		update,
		destroy
	};
}
function getNodesWithinDistance(position, nodeLookup, distance) {
	const nodes = [];
	const rect = {
		x: position.x - distance,
		y: position.y - distance,
		width: distance * 2,
		height: distance * 2
	};
	for (const node of nodeLookup.values()) if (getOverlappingArea(rect, nodeToRect(node)) > 0) nodes.push(node);
	return nodes;
}
const ADDITIONAL_DISTANCE = 250;
function getClosestHandle(position, connectionRadius, nodeLookup, fromHandle) {
	let closestHandles = [];
	let minDistance = Infinity;
	const closeNodes = getNodesWithinDistance(position, nodeLookup, connectionRadius + ADDITIONAL_DISTANCE);
	for (const node of closeNodes) {
		const allHandles = [...node.internals.handleBounds?.source ?? [], ...node.internals.handleBounds?.target ?? []];
		for (const handle of allHandles) {
			if (fromHandle.nodeId === handle.nodeId && fromHandle.type === handle.type && fromHandle.id === handle.id) continue;
			const { x, y } = getHandlePosition(node, handle, handle.position, true);
			const distance = Math.sqrt(Math.pow(x - position.x, 2) + Math.pow(y - position.y, 2));
			if (distance > connectionRadius) continue;
			if (distance < minDistance) {
				closestHandles = [{
					...handle,
					x,
					y
				}];
				minDistance = distance;
			} else if (distance === minDistance) closestHandles.push({
				...handle,
				x,
				y
			});
		}
	}
	if (!closestHandles.length) return null;
	if (closestHandles.length > 1) {
		const oppositeHandleType = fromHandle.type === "source" ? "target" : "source";
		return closestHandles.find((handle) => handle.type === oppositeHandleType) ?? closestHandles[0];
	}
	return closestHandles[0];
}
function getHandle(nodeId, handleType, handleId, nodeLookup, connectionMode, withAbsolutePosition = false) {
	const node = nodeLookup.get(nodeId);
	if (!node) return null;
	const handles = connectionMode === "strict" ? node.internals.handleBounds?.[handleType] : [...node.internals.handleBounds?.source ?? [], ...node.internals.handleBounds?.target ?? []];
	const handle = (handleId ? handles?.find((h) => h.id === handleId) : handles?.[0]) ?? null;
	return handle && withAbsolutePosition ? {
		...handle,
		...getHandlePosition(node, handle, handle.position, true)
	} : handle;
}
function getHandleType(edgeUpdaterType, handleDomNode) {
	if (edgeUpdaterType) return edgeUpdaterType;
	else if (handleDomNode?.classList.contains("target")) return "target";
	else if (handleDomNode?.classList.contains("source")) return "source";
	return null;
}
function isConnectionValid(isInsideConnectionRadius, isHandleValid) {
	let isValid = null;
	if (isHandleValid) isValid = true;
	else if (isInsideConnectionRadius && !isHandleValid) isValid = false;
	return isValid;
}
const alwaysValid = () => true;
function onPointerDown(event, { connectionMode, connectionRadius, handleId, nodeId, edgeUpdaterType, isTarget, domNode, nodeLookup, lib, autoPanOnConnect, flowId, panBy, cancelConnection, onConnectStart, onConnect, onConnectEnd, isValidConnection = alwaysValid, onReconnectEnd, updateConnection, getTransform, getFromHandle, autoPanSpeed, dragThreshold = 1, handleDomNode }) {
	const doc = getHostForElement(event.target);
	let autoPanId = 0;
	let closestHandle;
	const { x, y } = getEventPosition(event);
	const handleType = getHandleType(edgeUpdaterType, handleDomNode);
	const containerBounds = domNode?.getBoundingClientRect();
	let connectionStarted = false;
	if (!containerBounds || !handleType) return;
	const fromHandleInternal = getHandle(nodeId, handleType, handleId, nodeLookup, connectionMode);
	if (!fromHandleInternal) return;
	let position = getEventPosition(event, containerBounds);
	let autoPanStarted = false;
	let connection = null;
	let isValid = false;
	let resultHandleDomNode = null;
	function autoPan() {
		if (!autoPanOnConnect || !containerBounds) return;
		const [x, y] = calcAutoPan(position, containerBounds, autoPanSpeed);
		panBy({
			x,
			y
		});
		autoPanId = requestAnimationFrame(autoPan);
	}
	const fromHandle = {
		...fromHandleInternal,
		nodeId,
		type: handleType,
		position: fromHandleInternal.position
	};
	const fromInternalNode = nodeLookup.get(nodeId);
	let previousConnection = {
		inProgress: true,
		isValid: null,
		from: getHandlePosition(fromInternalNode, fromHandle, "left", true),
		fromHandle,
		fromPosition: fromHandle.position,
		fromNode: fromInternalNode,
		to: position,
		toHandle: null,
		toPosition: oppositePosition[fromHandle.position],
		toNode: null,
		pointer: position
	};
	function startConnection() {
		connectionStarted = true;
		updateConnection(previousConnection);
		onConnectStart?.(event, {
			nodeId,
			handleId,
			handleType
		});
	}
	if (dragThreshold === 0) startConnection();
	function onPointerMove(event) {
		if (!connectionStarted) {
			const { x: evtX, y: evtY } = getEventPosition(event);
			const dx = evtX - x;
			const dy = evtY - y;
			if (!(dx * dx + dy * dy > dragThreshold * dragThreshold)) return;
			startConnection();
		}
		if (!getFromHandle() || !fromHandle) {
			onPointerUp(event);
			return;
		}
		const transform = getTransform();
		position = getEventPosition(event, containerBounds);
		closestHandle = getClosestHandle(pointToRendererPoint(position, transform, false, [1, 1]), connectionRadius, nodeLookup, fromHandle);
		if (!autoPanStarted) {
			autoPan();
			autoPanStarted = true;
		}
		const result = isValidHandle(event, {
			handle: closestHandle,
			connectionMode,
			fromNodeId: nodeId,
			fromHandleId: handleId,
			fromType: isTarget ? "target" : "source",
			isValidConnection,
			doc,
			lib,
			flowId,
			nodeLookup
		});
		resultHandleDomNode = result.handleDomNode;
		connection = result.connection;
		isValid = isConnectionValid(!!closestHandle, result.isValid);
		const fromInternalNode = nodeLookup.get(nodeId);
		const from = fromInternalNode ? getHandlePosition(fromInternalNode, fromHandle, "left", true) : previousConnection.from;
		const newConnection = {
			...previousConnection,
			from,
			isValid,
			to: result.toHandle && isValid ? rendererPointToPoint({
				x: result.toHandle.x,
				y: result.toHandle.y
			}, transform) : position,
			toHandle: result.toHandle,
			toPosition: isValid && result.toHandle ? result.toHandle.position : oppositePosition[fromHandle.position],
			toNode: result.toHandle ? nodeLookup.get(result.toHandle.nodeId) : null,
			pointer: position
		};
		updateConnection(newConnection);
		previousConnection = newConnection;
	}
	function onPointerUp(event) {
		if ("touches" in event && event.touches.length > 0) return;
		if (connectionStarted) {
			if ((closestHandle || resultHandleDomNode) && connection && isValid) onConnect?.(connection);
			const { inProgress, ...connectionState } = previousConnection;
			const finalConnectionState = {
				...connectionState,
				to: pointToRendererPoint(previousConnection.to, getTransform()),
				toPosition: previousConnection.toHandle ? previousConnection.toPosition : null
			};
			onConnectEnd?.(event, finalConnectionState);
			if (edgeUpdaterType) onReconnectEnd?.(event, finalConnectionState);
		}
		cancelConnection();
		cancelAnimationFrame(autoPanId);
		autoPanStarted = false;
		isValid = false;
		connection = null;
		resultHandleDomNode = null;
		doc.removeEventListener("mousemove", onPointerMove);
		doc.removeEventListener("mouseup", onPointerUp);
		doc.removeEventListener("touchmove", onPointerMove);
		doc.removeEventListener("touchend", onPointerUp);
	}
	doc.addEventListener("mousemove", onPointerMove);
	doc.addEventListener("mouseup", onPointerUp);
	doc.addEventListener("touchmove", onPointerMove);
	doc.addEventListener("touchend", onPointerUp);
}
function isValidHandle(event, { handle, connectionMode, fromNodeId, fromHandleId, fromType, doc, lib, flowId, isValidConnection = alwaysValid, nodeLookup }) {
	const isTarget = fromType === "target";
	const handleDomNode = handle ? doc.querySelector(`.${lib}-flow__handle[data-id="${flowId}-${handle?.nodeId}-${handle?.id}-${handle?.type}"]`) : null;
	const { x, y } = getEventPosition(event);
	const handleBelow = doc.elementFromPoint(x, y);
	const handleToCheck = handleBelow?.classList.contains(`${lib}-flow__handle`) ? handleBelow : handleDomNode;
	const result = {
		handleDomNode: handleToCheck,
		isValid: false,
		connection: null,
		toHandle: null
	};
	if (handleToCheck) {
		const handleType = getHandleType(void 0, handleToCheck);
		const handleNodeId = handleToCheck.getAttribute("data-nodeid");
		const handleId = handleToCheck.getAttribute("data-handleid");
		const connectable = handleToCheck.classList.contains("connectable");
		const connectableEnd = handleToCheck.classList.contains("connectableend");
		if (!handleNodeId || !handleType) return result;
		const connection = {
			source: isTarget ? handleNodeId : fromNodeId,
			sourceHandle: isTarget ? handleId : fromHandleId,
			target: isTarget ? fromNodeId : handleNodeId,
			targetHandle: isTarget ? fromHandleId : handleId
		};
		result.connection = connection;
		result.isValid = connectable && connectableEnd && (connectionMode === "strict" ? isTarget && handleType === "source" || !isTarget && handleType === "target" : handleNodeId !== fromNodeId || handleId !== fromHandleId) && isValidConnection(connection);
		result.toHandle = getHandle(handleNodeId, handleType, handleId, nodeLookup, connectionMode, true);
	}
	return result;
}
const XYHandle = {
	onPointerDown,
	isValid: isValidHandle
};
function XYMinimap({ domNode, panZoom, getTransform, getViewScale }) {
	const selection = select(domNode);
	function update({ translateExtent, width, height, zoomStep = 1, pannable = true, zoomable = true, inversePan = false }) {
		const zoomHandler = (event) => {
			const sourceEvent = event.sourceEvent;
			if (!isWheelEvent(sourceEvent) || !panZoom) return;
			const transform = getTransform();
			const factor = sourceEvent.ctrlKey && isMacOs() ? 10 : 1;
			const pinchDelta = -sourceEvent.deltaY * (sourceEvent.deltaMode === 1 ? .05 : sourceEvent.deltaMode ? 1 : .002) * zoomStep;
			const nextZoom = transform[2] * Math.pow(2, pinchDelta * factor);
			panZoom.scaleTo(nextZoom);
		};
		let panStart = [0, 0];
		const panStartHandler = (event) => {
			const sourceEvent = event.sourceEvent;
			if (!isPointerEvent(sourceEvent)) return;
			if (sourceEvent.type === "mousedown" || sourceEvent.type === "touchstart") panStart = getTouchPoint(sourceEvent);
		};
		const panHandler = (event) => {
			const transform = getTransform();
			const sourceEvent = event.sourceEvent;
			if (!isPointerEvent(sourceEvent) || isWheelEvent(sourceEvent) || !panZoom) return;
			const panCurrent = getTouchPoint(sourceEvent);
			const panDelta = [panCurrent[0] - panStart[0], panCurrent[1] - panStart[1]];
			panStart = panCurrent;
			const moveScale = getViewScale() * Math.max(transform[2], Math.log(transform[2])) * (inversePan ? -1 : 1);
			const position = {
				x: transform[0] - panDelta[0] * moveScale,
				y: transform[1] - panDelta[1] * moveScale
			};
			const extent = [[0, 0], [width, height]];
			panZoom.setViewportConstrained({
				x: position.x,
				y: position.y,
				zoom: transform[2]
			}, extent, translateExtent);
		};
		const zoomAndPanHandler = zoom().on("start", panStartHandler).on("zoom", pannable ? panHandler : null).on("zoom.wheel", zoomable ? zoomHandler : null);
		selection.call(zoomAndPanHandler, {});
	}
	function destroy() {
		selection.on("zoom", null);
	}
	return {
		update,
		destroy,
		pointer
	};
}
const transformToViewport = (transform) => ({
	x: transform.x,
	y: transform.y,
	zoom: transform.k
});
const viewportToTransform = ({ x, y, zoom }) => identity$1.translate(x, y).scale(zoom);
const isWrappedWithClass = (event, className) => {
	if (!className) return false;
	const target = event.target;
	return target instanceof Element && !!target.closest(`.${className}`);
};
const isLeftClickPan = (panOnDrag) => panOnDrag === true || Array.isArray(panOnDrag) && panOnDrag.includes(0);
const isRightClickPan = (panOnDrag, usedButton) => usedButton === 2 && Array.isArray(panOnDrag) && panOnDrag.includes(2);
const defaultEase = (t) => ((t *= 2) <= 1 ? t * t * t : (t -= 2) * t * t + 2) / 2;
const getD3Transition = (selection, duration = 0, ease = defaultEase, onEnd = () => {}) => {
	const hasDuration = typeof duration === "number" && duration > 0;
	if (!hasDuration) onEnd(true);
	return hasDuration ? selection.transition().duration(duration).ease(ease).on("end", () => onEnd(true)).on("interrupt cancel", () => onEnd(false)) : selection;
};
const wheelDelta = (event) => {
	const factor = event.ctrlKey && isMacOs() ? 10 : 1;
	return -event.deltaY * (event.deltaMode === 1 ? .05 : event.deltaMode ? 1 : .002) * factor;
};
function createPanOnScrollHandler({ zoomPanValues, noWheelClassName, d3Selection, d3Zoom, panOnScrollMode, panOnScrollSpeed, zoomOnPinch, onPanZoomStart, onPanZoom, onPanZoomEnd }) {
	return (event) => {
		if (isWrappedWithClass(event, noWheelClassName)) {
			if (event.ctrlKey) event.preventDefault();
			return false;
		}
		event.preventDefault();
		event.stopImmediatePropagation();
		const currentZoom = d3Selection.property("__zoom").k || 1;
		if (event.ctrlKey && zoomOnPinch) {
			const point = pointer(event);
			const pinchDelta = wheelDelta(event);
			const zoom = currentZoom * Math.pow(2, pinchDelta);
			d3Zoom.scaleTo(d3Selection, zoom, point, event);
			return;
		}
		const deltaNormalize = event.deltaMode === 1 ? 20 : 1;
		let deltaX = panOnScrollMode === "vertical" ? 0 : event.deltaX * deltaNormalize;
		let deltaY = panOnScrollMode === "horizontal" ? 0 : event.deltaY * deltaNormalize;
		if (!isMacOs() && event.shiftKey && panOnScrollMode !== "vertical") {
			deltaX = event.deltaY * deltaNormalize;
			deltaY = 0;
		}
		d3Zoom.translateBy(d3Selection, -(deltaX / currentZoom) * panOnScrollSpeed, -(deltaY / currentZoom) * panOnScrollSpeed, { internal: true });
		const nextViewport = transformToViewport(d3Selection.property("__zoom"));
		clearTimeout(zoomPanValues.panScrollTimeout);
		if (!zoomPanValues.isPanScrolling) {
			zoomPanValues.isPanScrolling = true;
			onPanZoomStart?.(event, nextViewport);
		} else onPanZoom?.(event, nextViewport);
		zoomPanValues.panScrollTimeout = setTimeout(() => {
			onPanZoomEnd?.(event, nextViewport);
			zoomPanValues.isPanScrolling = false;
		}, 150);
	};
}
function createZoomOnScrollHandler({ noWheelClassName, preventScrolling, d3ZoomHandler }) {
	return function(event, d) {
		const isWheel = event.type === "wheel";
		const preventZoom = !preventScrolling && isWheel && !event.ctrlKey;
		const hasNoWheelClass = isWrappedWithClass(event, noWheelClassName);
		if (event.ctrlKey && isWheel && hasNoWheelClass) event.preventDefault();
		if (preventZoom || hasNoWheelClass) return null;
		event.preventDefault();
		d3ZoomHandler.call(this, event, d);
	};
}
function startMove(zoomPanValues, sourceEvent, onPanZoomStart) {
	const pointerDrag = zoomPanValues.pointerDrag;
	if (!pointerDrag || pointerDrag.moveStarted) return;
	pointerDrag.moveStarted = true;
	onPanZoomStart?.(sourceEvent, zoomPanValues.prevViewport);
}
function startPointerDrag(zoomPanValues, sourceEvent, onDraggingChange, onPanZoomStart) {
	const pointerDrag = zoomPanValues.pointerDrag;
	if (!pointerDrag) return;
	startMove(zoomPanValues, sourceEvent, onPanZoomStart);
	pointerDrag.dragging = true;
	if (!pointerDrag.isTouch) onDraggingChange(true);
}
function isPointerMove(sourceEvent) {
	return sourceEvent?.type === "mousemove" || sourceEvent?.type === "touchmove";
}
function getPointerPosition$1(sourceEvent, touchId) {
	if (!("touches" in sourceEvent)) return sourceEvent;
	return Array.from(sourceEvent.touches).find((touch) => touch.identifier === touchId) ?? null;
}
function createPanZoomStartHandler({ zoomPanValues, paneDragThreshold, onDraggingChange, onPanZoomStart }) {
	return (event) => {
		const sourceEvent = event.sourceEvent;
		if (!sourceEvent || sourceEvent.internal) return;
		const viewport = transformToViewport(event.transform);
		zoomPanValues.mouseButton = "button" in sourceEvent ? sourceEvent.button : 0;
		zoomPanValues.isZoomingOrPanning = true;
		zoomPanValues.prevViewport = viewport;
		zoomPanValues.pointerDrag = null;
		const isTouch = sourceEvent.type === "touchstart";
		if (sourceEvent.type === "mousedown" || isTouch) {
			const touch = isTouch ? sourceEvent.touches[0] : null;
			const { clientX, clientY } = touch ?? sourceEvent;
			zoomPanValues.pointerDrag = {
				isTouch,
				touchId: touch?.identifier ?? null,
				startX: clientX,
				startY: clientY,
				startTransform: event.transform,
				thresholdCrossed: false,
				lastMove: null,
				moveStarted: false,
				dragging: false
			};
			if (paneDragThreshold === 0) startPointerDrag(zoomPanValues, sourceEvent, onDraggingChange, onPanZoomStart);
			return;
		}
		onPanZoomStart?.(sourceEvent, viewport);
	};
}
function createPanZoomHandler({ zoomPanValues, d3Selection, paneDragThreshold, onDraggingChange, onTransformChange, onPanZoomStart, onPanZoom }) {
	return (event) => {
		const sourceEvent = event.sourceEvent;
		const pointerDrag = zoomPanValues.pointerDrag;
		if (pointerDrag) {
			const isMove = isPointerMove(sourceEvent) && sourceEvent !== pointerDrag.lastMove;
			if (isMove) pointerDrag.lastMove = sourceEvent;
			if (isMove && !pointerDrag.thresholdCrossed) {
				const position = getPointerPosition$1(sourceEvent, pointerDrag.touchId);
				const isMultiTouch = "touches" in sourceEvent && sourceEvent.touches.length > 1;
				if (!position || isMultiTouch) pointerDrag.thresholdCrossed = true;
				else {
					const dx = position.clientX - pointerDrag.startX;
					const dy = position.clientY - pointerDrag.startY;
					pointerDrag.thresholdCrossed = dx * dx + dy * dy > paneDragThreshold * paneDragThreshold;
				}
			}
			if (!pointerDrag.dragging) if (!isMove) {
				pointerDrag.startTransform = event.transform;
				if (!sourceEvent?.internal) startMove(zoomPanValues, sourceEvent, onPanZoomStart);
			} else if (pointerDrag.thresholdCrossed) startPointerDrag(zoomPanValues, sourceEvent, onDraggingChange, onPanZoomStart);
			else {
				d3Selection.property("__zoom", pointerDrag.startTransform);
				return;
			}
		}
		if (!sourceEvent?.sync) onTransformChange([
			event.transform.x,
			event.transform.y,
			event.transform.k
		]);
		if (onPanZoom && !sourceEvent?.internal && (!pointerDrag || pointerDrag.moveStarted)) onPanZoom?.(event.sourceEvent, transformToViewport(event.transform));
	};
}
function createPanZoomEndHandler({ zoomPanValues, panOnDrag, panOnScroll, onDraggingChange, onPanZoomEnd, onPaneContextMenu }) {
	return (event) => {
		if (event.sourceEvent?.internal) return;
		zoomPanValues.isZoomingOrPanning = false;
		const pointerDrag = zoomPanValues.pointerDrag;
		zoomPanValues.pointerDrag = null;
		if (onPaneContextMenu && isRightClickPan(panOnDrag, zoomPanValues.mouseButton ?? 0) && !pointerDrag?.thresholdCrossed && event.sourceEvent) onPaneContextMenu(event.sourceEvent);
		if (pointerDrag && !pointerDrag.moveStarted) return;
		onDraggingChange(false);
		if (onPanZoomEnd) {
			const viewport = transformToViewport(event.transform);
			zoomPanValues.prevViewport = viewport;
			clearTimeout(zoomPanValues.timerId);
			zoomPanValues.timerId = setTimeout(() => {
				onPanZoomEnd?.(event.sourceEvent, viewport);
			}, panOnScroll ? 150 : 0);
		}
	};
}
function createFilter({ panActivationKeyPressed, zoomActivationKeyPressed, zoomOnScroll, zoomOnPinch, panOnDrag, panOnScroll, zoomOnDoubleClick, userSelectionActive, noWheelClassName, noPanClassName, lib, connectionInProgress }) {
	return (event) => {
		const zoomScroll = zoomActivationKeyPressed || zoomOnScroll;
		const pinchZoom = zoomOnPinch && event.ctrlKey;
		const isWheelEvent = event.type === "wheel";
		if ((panOnDrag === true || Array.isArray(panOnDrag) && panOnDrag.includes(1)) && isMouseEvent(event) && event.button === 1 && event.type === "mousedown" && (isWrappedWithClass(event, `${lib}-flow__node`) || isWrappedWithClass(event, `${lib}-flow__edge`) || isWrappedWithClass(event, `${lib}-flow__selection`) || isWrappedWithClass(event, `${lib}-flow__nodesselection`))) return true;
		if (!panOnDrag && !zoomScroll && !panOnScroll && !zoomOnDoubleClick && !zoomOnPinch) return false;
		if (userSelectionActive) return false;
		if (connectionInProgress && !isWheelEvent) return false;
		if (isWrappedWithClass(event, noWheelClassName) && isWheelEvent) return false;
		if (isWrappedWithClass(event, noPanClassName) && (!isWheelEvent || panOnScroll && isWheelEvent && !zoomActivationKeyPressed)) return false;
		if (!zoomOnPinch && event.ctrlKey && isWheelEvent) return false;
		if (!zoomOnPinch && isTouchEvent(event) && event.type === "touchstart" && event.touches.length > 1) {
			event.preventDefault();
			return false;
		}
		if (!zoomScroll && !panOnScroll && !pinchZoom && isWheelEvent) return false;
		if (!panOnDrag && (event.type === "mousedown" || event.type === "touchstart")) return false;
		if (Array.isArray(panOnDrag) && isMouseEvent(event) && event.type === "mousedown" && !panOnDrag.includes(event.button)) return false;
		const button = isMouseEvent(event) ? event.button : 0;
		const buttonAllowed = Array.isArray(panOnDrag) && panOnDrag.includes(button) || button <= 1;
		return (!event.ctrlKey || isWheelEvent || panActivationKeyPressed) && buttonAllowed;
	};
}
function XYPanZoom({ domNode, minZoom, maxZoom, translateExtent, viewport, onPanZoom, onPanZoomStart, onPanZoomEnd, onDraggingChange }) {
	const zoomPanValues = {
		isZoomingOrPanning: false,
		prevViewport: {
			x: 0,
			y: 0,
			zoom: 0
		},
		mouseButton: 0,
		timerId: void 0,
		panScrollTimeout: void 0,
		isPanScrolling: false,
		pointerDrag: null
	};
	const bbox = domNode.getBoundingClientRect();
	let cachedExtent = [[0, 0], [bbox.width, bbox.height]];
	const extentResizeObserver = typeof ResizeObserver !== "undefined" ? new ResizeObserver((entries) => {
		const entry = entries[0];
		if (entry?.contentRect) cachedExtent = [[0, 0], [entry.contentRect.width, entry.contentRect.height]];
	}) : null;
	extentResizeObserver?.observe(domNode);
	const d3ZoomInstance = zoom().extent(() => cachedExtent).scaleExtent([minZoom, maxZoom]).translateExtent(translateExtent);
	const d3Selection = select(domNode).call(d3ZoomInstance);
	setViewportConstrained({
		x: viewport.x,
		y: viewport.y,
		zoom: clamp(viewport.zoom, minZoom, maxZoom)
	}, [[0, 0], [bbox.width, bbox.height]], translateExtent);
	const d3ZoomHandler = d3Selection.on("wheel.zoom");
	const d3DblClickZoomHandler = d3Selection.on("dblclick.zoom");
	d3ZoomInstance.wheelDelta(wheelDelta);
	async function setTransform(transform, options) {
		if (d3Selection) return new Promise((resolve) => {
			d3ZoomInstance?.interpolate(options?.interpolate === "linear" ? value : zoom$1).transform(getD3Transition(d3Selection, options?.duration, options?.ease, resolve), transform);
		});
		return false;
	}
	function update({ noWheelClassName, noPanClassName, onPaneContextMenu, userSelectionActive, panOnScroll, panOnDrag, panOnScrollMode, panOnScrollSpeed, preventScrolling, zoomOnPinch, zoomOnScroll, zoomOnDoubleClick, panActivationKeyPressed = false, zoomActivationKeyPressed, lib, onTransformChange, connectionInProgress, paneDragThreshold }) {
		if (userSelectionActive && !zoomPanValues.isZoomingOrPanning) d3ZoomInstance.on("zoom", null);
		const isPanOnScroll = panOnScroll && !zoomActivationKeyPressed && !userSelectionActive;
		const dragThreshold = isNumeric(paneDragThreshold) && paneDragThreshold > 0 ? paneDragThreshold : 0;
		d3ZoomInstance.clickDistance(dragThreshold);
		const wheelHandler = isPanOnScroll ? createPanOnScrollHandler({
			zoomPanValues,
			noWheelClassName,
			d3Selection,
			d3Zoom: d3ZoomInstance,
			panOnScrollMode,
			panOnScrollSpeed,
			zoomOnPinch,
			onPanZoomStart,
			onPanZoom,
			onPanZoomEnd
		}) : createZoomOnScrollHandler({
			noWheelClassName,
			preventScrolling,
			d3ZoomHandler
		});
		d3Selection.on("wheel.zoom", wheelHandler, { passive: false });
		const startHandler = createPanZoomStartHandler({
			zoomPanValues,
			paneDragThreshold: dragThreshold,
			onDraggingChange,
			onPanZoomStart
		});
		d3ZoomInstance.on("start", startHandler);
		const panZoomHandler = createPanZoomHandler({
			zoomPanValues,
			d3Selection,
			paneDragThreshold: dragThreshold,
			onPanZoomStart,
			onPanZoom,
			onDraggingChange,
			onTransformChange
		});
		d3ZoomInstance.on("zoom", panZoomHandler);
		const panZoomEndHandler = createPanZoomEndHandler({
			zoomPanValues,
			panOnDrag,
			panOnScroll,
			onPaneContextMenu,
			onPanZoomEnd,
			onDraggingChange
		});
		d3ZoomInstance.on("end", panZoomEndHandler);
		const filter = createFilter({
			panActivationKeyPressed,
			zoomActivationKeyPressed,
			panOnDrag,
			zoomOnScroll,
			panOnScroll,
			zoomOnDoubleClick,
			zoomOnPinch,
			userSelectionActive,
			noPanClassName,
			noWheelClassName,
			lib,
			connectionInProgress
		});
		d3ZoomInstance.filter(filter);
		if (zoomOnDoubleClick) d3Selection.on("dblclick.zoom", d3DblClickZoomHandler);
		else d3Selection.on("dblclick.zoom", null);
	}
	function destroy() {
		d3ZoomInstance.on("zoom", null);
		extentResizeObserver?.disconnect();
	}
	async function setViewportConstrained(viewport, extent, translateExtent) {
		const nextTransform = viewportToTransform(viewport);
		const contrainedTransform = d3ZoomInstance?.constrain()(nextTransform, extent, translateExtent);
		if (contrainedTransform) await setTransform(contrainedTransform);
		return contrainedTransform;
	}
	async function setViewport(viewport, options) {
		return setTransform(viewportToTransform(viewport), options);
	}
	function syncViewport(viewport) {
		if (d3Selection) {
			const nextTransform = viewportToTransform(viewport);
			const currentTransform = d3Selection.property("__zoom");
			if (currentTransform.k !== viewport.zoom || currentTransform.x !== viewport.x || currentTransform.y !== viewport.y) d3ZoomInstance?.transform(d3Selection, nextTransform, null, { sync: true });
		}
	}
	function getViewport() {
		const transform$1 = d3Selection ? transform(d3Selection.node()) : {
			x: 0,
			y: 0,
			k: 1
		};
		return {
			x: transform$1.x,
			y: transform$1.y,
			zoom: transform$1.k
		};
	}
	async function scaleTo(zoom, options) {
		if (d3Selection) return new Promise((resolve) => {
			d3ZoomInstance?.interpolate(options?.interpolate === "linear" ? value : zoom$1).scaleTo(getD3Transition(d3Selection, options?.duration, options?.ease, resolve), zoom);
		});
		return false;
	}
	async function scaleBy(factor, options) {
		if (d3Selection) return new Promise((resolve) => {
			d3ZoomInstance?.interpolate(options?.interpolate === "linear" ? value : zoom$1).scaleBy(getD3Transition(d3Selection, options?.duration, options?.ease, resolve), factor);
		});
		return false;
	}
	function setScaleExtent(scaleExtent) {
		d3ZoomInstance?.scaleExtent(scaleExtent);
	}
	function setTranslateExtent(translateExtent) {
		d3ZoomInstance?.translateExtent(translateExtent);
	}
	return {
		update,
		destroy,
		setViewport,
		setViewportConstrained,
		getViewport,
		scaleTo,
		scaleBy,
		setScaleExtent,
		setTranslateExtent,
		syncViewport
	};
}
/**
* Used to determine the variant of the resize control
*
* @public
*/
let ResizeControlVariant = /* @__PURE__ */ function(ResizeControlVariant) {
	ResizeControlVariant["Line"] = "line";
	ResizeControlVariant["Handle"] = "handle";
	return ResizeControlVariant;
}({});
/**
* Get all connecting edges for a given set of nodes
* @param width - new width of the node
* @param prevWidth - previous width of the node
* @param height - new height of the node
* @param prevHeight - previous height of the node
* @param affectsX - whether to invert the resize direction for the x axis
* @param affectsY - whether to invert the resize direction for the y axis
* @returns array of two numbers representing the direction of the resize for each axis, 0 = no change, 1 = increase, -1 = decrease
*/
function getResizeDirection({ width, prevWidth, height, prevHeight, affectsX, affectsY }) {
	const deltaWidth = width - prevWidth;
	const deltaHeight = height - prevHeight;
	const direction = [deltaWidth > 0 ? 1 : deltaWidth < 0 ? -1 : 0, deltaHeight > 0 ? 1 : deltaHeight < 0 ? -1 : 0];
	if (deltaWidth && affectsX) direction[0] = direction[0] * -1;
	if (deltaHeight && affectsY) direction[1] = direction[1] * -1;
	return direction;
}
/**
* Parses the control position that is being dragged to dimensions that are being resized
* @param controlPosition - position of the control that is being dragged
* @returns isHorizontal, isVertical, affectsX, affectsY,
*/
function getControlDirection(controlPosition) {
	return {
		isHorizontal: controlPosition.includes("right") || controlPosition.includes("left"),
		isVertical: controlPosition.includes("bottom") || controlPosition.includes("top"),
		affectsX: controlPosition.includes("left"),
		affectsY: controlPosition.includes("top")
	};
}
function getLowerExtentClamp(lowerExtent, lowerBound) {
	return Math.max(0, lowerBound - lowerExtent);
}
function getUpperExtentClamp(upperExtent, upperBound) {
	return Math.max(0, upperExtent - upperBound);
}
function getSizeClamp(size, minSize, maxSize) {
	return Math.max(0, minSize - size, size - maxSize);
}
function xor(a, b) {
	return a ? !b : b;
}
/**
* Calculates new width & height and x & y of node after resize based on pointer position
* @description - Buckle up, this is a chunky one... If you want to determine the new dimensions of a node after a resize,
* you have to account for all possible restrictions: min/max width/height of the node, the maximum extent the node is allowed
* to move in (in this case: resize into) determined by the parent node, the minimal extent determined by child nodes
* with expandParent or extent: 'parent' set and oh yeah, these things also have to work with keepAspectRatio!
* The way this is done is by determining how much each of these restricting actually restricts the resize and then applying the
* strongest restriction. Because the resize affects x, y and width, height and width, height of a opposing side with keepAspectRatio,
* the resize amount is always kept in distX & distY amount (the distance in mouse movement)
* Instead of clamping each value, we first calculate the biggest 'clamp' (for the lack of a better name) and then apply it to all values.
* To complicate things nodeOrigin has to be taken into account as well. This is done by offsetting the nodes as if their origin is [0, 0],
* then calculating the restrictions as usual
* @param startValues - starting values of resize
* @param controlDirection - dimensions affected by the resize
* @param pointerPosition - the current pointer position corrected for snapping
* @param boundaries - minimum and maximum dimensions of the node
* @param keepAspectRatio - prevent changes of asprect ratio
* @returns x, y, width and height of the node after resize
*/
function getDimensionsAfterResize(startValues, controlDirection, pointerPosition, boundaries, keepAspectRatio, nodeOrigin, extent, childExtent) {
	let { affectsX, affectsY } = controlDirection;
	const { isHorizontal, isVertical } = controlDirection;
	const isDiagonal = isHorizontal && isVertical;
	const { xSnapped, ySnapped } = pointerPosition;
	const { minWidth, maxWidth, minHeight, maxHeight } = boundaries;
	const { x: startX, y: startY, width: startWidth, height: startHeight, aspectRatio } = startValues;
	let distX = Math.floor(isHorizontal ? xSnapped - startValues.pointerX : 0);
	let distY = Math.floor(isVertical ? ySnapped - startValues.pointerY : 0);
	const newWidth = startWidth + (affectsX ? -distX : distX);
	const newHeight = startHeight + (affectsY ? -distY : distY);
	const originOffsetX = -nodeOrigin[0] * startWidth;
	const originOffsetY = -nodeOrigin[1] * startHeight;
	let clampX = getSizeClamp(newWidth, minWidth, maxWidth);
	let clampY = getSizeClamp(newHeight, minHeight, maxHeight);
	if (extent) {
		let xExtentClamp = 0;
		let yExtentClamp = 0;
		if (affectsX && distX < 0) xExtentClamp = getLowerExtentClamp(startX + distX + originOffsetX, extent[0][0]);
		else if (!affectsX && distX > 0) xExtentClamp = getUpperExtentClamp(startX + newWidth + originOffsetX, extent[1][0]);
		if (affectsY && distY < 0) yExtentClamp = getLowerExtentClamp(startY + distY + originOffsetY, extent[0][1]);
		else if (!affectsY && distY > 0) yExtentClamp = getUpperExtentClamp(startY + newHeight + originOffsetY, extent[1][1]);
		clampX = Math.max(clampX, xExtentClamp);
		clampY = Math.max(clampY, yExtentClamp);
	}
	if (childExtent) {
		let xExtentClamp = 0;
		let yExtentClamp = 0;
		if (affectsX && distX > 0) xExtentClamp = getUpperExtentClamp(startX + distX, childExtent[0][0]);
		else if (!affectsX && distX < 0) xExtentClamp = getLowerExtentClamp(startX + newWidth, childExtent[1][0]);
		if (affectsY && distY > 0) yExtentClamp = getUpperExtentClamp(startY + distY, childExtent[0][1]);
		else if (!affectsY && distY < 0) yExtentClamp = getLowerExtentClamp(startY + newHeight, childExtent[1][1]);
		clampX = Math.max(clampX, xExtentClamp);
		clampY = Math.max(clampY, yExtentClamp);
	}
	if (keepAspectRatio) {
		if (isHorizontal) {
			const aspectHeightClamp = getSizeClamp(newWidth / aspectRatio, minHeight, maxHeight) * aspectRatio;
			clampX = Math.max(clampX, aspectHeightClamp);
			if (extent) {
				const aspectExtentClamp = !affectsX && !affectsY || affectsX && !affectsY && isDiagonal ? getUpperExtentClamp(startY + originOffsetY + newWidth / aspectRatio, extent[1][1]) * aspectRatio : getLowerExtentClamp(startY + originOffsetY + (affectsX ? distX : -distX) / aspectRatio, extent[0][1]) * aspectRatio;
				clampX = Math.max(clampX, aspectExtentClamp);
			}
			if (childExtent) {
				const aspectExtentClamp = !affectsX && !affectsY || affectsX && !affectsY && isDiagonal ? getLowerExtentClamp(startY + newWidth / aspectRatio, childExtent[1][1]) * aspectRatio : getUpperExtentClamp(startY + (affectsX ? distX : -distX) / aspectRatio, childExtent[0][1]) * aspectRatio;
				clampX = Math.max(clampX, aspectExtentClamp);
			}
		}
		if (isVertical) {
			const aspectWidthClamp = getSizeClamp(newHeight * aspectRatio, minWidth, maxWidth) / aspectRatio;
			clampY = Math.max(clampY, aspectWidthClamp);
			if (extent) {
				const aspectExtentClamp = !affectsX && !affectsY || affectsY && !affectsX && isDiagonal ? getUpperExtentClamp(startX + newHeight * aspectRatio + originOffsetX, extent[1][0]) / aspectRatio : getLowerExtentClamp(startX + (affectsY ? distY : -distY) * aspectRatio + originOffsetX, extent[0][0]) / aspectRatio;
				clampY = Math.max(clampY, aspectExtentClamp);
			}
			if (childExtent) {
				const aspectExtentClamp = !affectsX && !affectsY || affectsY && !affectsX && isDiagonal ? getLowerExtentClamp(startX + newHeight * aspectRatio, childExtent[1][0]) / aspectRatio : getUpperExtentClamp(startX + (affectsY ? distY : -distY) * aspectRatio, childExtent[0][0]) / aspectRatio;
				clampY = Math.max(clampY, aspectExtentClamp);
			}
		}
	}
	distY = distY + (distY < 0 ? clampY : -clampY);
	distX = distX + (distX < 0 ? clampX : -clampX);
	if (keepAspectRatio) if (isDiagonal) if (newWidth > newHeight * aspectRatio) distY = (xor(affectsX, affectsY) ? -distX : distX) / aspectRatio;
	else distX = (xor(affectsX, affectsY) ? -distY : distY) * aspectRatio;
	else if (isHorizontal) {
		distY = distX / aspectRatio;
		affectsY = affectsX;
	} else {
		distX = distY * aspectRatio;
		affectsX = affectsY;
	}
	const x = affectsX ? startX + distX : startX;
	const y = affectsY ? startY + distY : startY;
	return {
		width: startWidth + (affectsX ? -distX : distX),
		height: startHeight + (affectsY ? -distY : distY),
		x: nodeOrigin[0] * distX * (!affectsX ? 1 : -1) + x,
		y: nodeOrigin[1] * distY * (!affectsY ? 1 : -1) + y
	};
}
const initPrevValues = {
	width: 0,
	height: 0,
	x: 0,
	y: 0
};
const initStartValues = {
	...initPrevValues,
	pointerX: 0,
	pointerY: 0,
	aspectRatio: 1
};
function nodeToChildExtent(child, parent, parentPosition) {
	const x = parentPosition.x + child.internals.positionAbsolute.x - parent.internals.positionAbsolute.x;
	const y = parentPosition.y + child.internals.positionAbsolute.y - parent.internals.positionAbsolute.y;
	const width = child.measured.width ?? 0;
	const height = child.measured.height ?? 0;
	return [[x, y], [x + width, y + height]];
}
function XYResizer({ domNode, nodeId, getStoreItems, onChange, onEnd }) {
	const selection = select(domNode);
	let params = {
		controlDirection: getControlDirection("bottom-right"),
		boundaries: {
			minWidth: 0,
			minHeight: 0,
			maxWidth: Number.MAX_VALUE,
			maxHeight: Number.MAX_VALUE
		},
		resizeDirection: void 0,
		keepAspectRatio: false
	};
	function update({ controlPosition, boundaries, keepAspectRatio, resizeDirection, onResizeStart, onResize, onResizeEnd, shouldResize }) {
		let prevValues = { ...initPrevValues };
		let startValues = { ...initStartValues };
		params = {
			boundaries,
			resizeDirection,
			keepAspectRatio,
			controlDirection: getControlDirection(controlPosition)
		};
		let node = void 0;
		let containerBounds = null;
		let childNodes = [];
		let parentNode = void 0;
		let nodeExtent = void 0;
		let childExtent = void 0;
		const dragHandler = drag().on("start", (event) => {
			const { nodeLookup, transform, snapGrid, snapToGrid, nodeOrigin, paneDomNode } = getStoreItems();
			node = nodeLookup.get(nodeId);
			if (!node) return;
			containerBounds = paneDomNode?.getBoundingClientRect() ?? null;
			const { xSnapped, ySnapped } = getPointerPosition(event.sourceEvent, {
				transform,
				snapGrid,
				snapToGrid,
				containerBounds
			});
			const width = node.measured.width ?? 0;
			const height = node.measured.height ?? 0;
			const origin = node.origin ?? nodeOrigin;
			const parentPosition = node.parentId ? nodeLookup.get(node.parentId)?.internals.positionAbsolute : void 0;
			prevValues = {
				width,
				height,
				x: node.internals.positionAbsolute.x - (parentPosition?.x ?? 0) + origin[0] * width,
				y: node.internals.positionAbsolute.y - (parentPosition?.y ?? 0) + origin[1] * height
			};
			startValues = {
				...prevValues,
				pointerX: xSnapped,
				pointerY: ySnapped,
				aspectRatio: prevValues.width / prevValues.height
			};
			parentNode = void 0;
			nodeExtent = isCoordinateExtent(node.extent) ? node.extent : void 0;
			if (node.parentId && (node.extent === "parent" || node.expandParent)) parentNode = nodeLookup.get(node.parentId);
			if (parentNode && node.extent === "parent") nodeExtent = [[0, 0], [parentNode.measured.width, parentNode.measured.height]];
			childNodes = [];
			childExtent = void 0;
			for (const [childId, child] of nodeLookup) if (child.parentId === nodeId) {
				childNodes.push({
					id: childId,
					position: { ...child.position },
					extent: child.extent
				});
				if (child.extent === "parent" || child.expandParent) {
					const extent = nodeToChildExtent(child, node, prevValues);
					if (childExtent) childExtent = [[Math.min(extent[0][0], childExtent[0][0]), Math.min(extent[0][1], childExtent[0][1])], [Math.max(extent[1][0], childExtent[1][0]), Math.max(extent[1][1], childExtent[1][1])]];
					else childExtent = extent;
				}
			}
			onResizeStart?.(event, { ...prevValues });
		}).on("drag", (event) => {
			const { transform, snapGrid, snapToGrid, nodeOrigin: storeNodeOrigin } = getStoreItems();
			const pointerPosition = getPointerPosition(event.sourceEvent, {
				transform,
				snapGrid,
				snapToGrid,
				containerBounds
			});
			const childChanges = [];
			if (!node) return;
			const { x: prevX, y: prevY, width: prevWidth, height: prevHeight } = prevValues;
			const change = {};
			const nodeOrigin = node.origin ?? storeNodeOrigin;
			const { width, height, x, y } = getDimensionsAfterResize(startValues, params.controlDirection, pointerPosition, params.boundaries, params.keepAspectRatio, nodeOrigin, nodeExtent, childExtent);
			const isWidthChange = width !== prevWidth;
			const isHeightChange = height !== prevHeight;
			const isXPosChange = x !== prevX && isWidthChange;
			const isYPosChange = y !== prevY && isHeightChange;
			if (!isXPosChange && !isYPosChange && !isWidthChange && !isHeightChange) return;
			const lastValid = {
				prevValues: { ...prevValues },
				startX: startValues.x,
				startY: startValues.y,
				childNodes: childNodes.map((child) => ({
					...child,
					position: { ...child.position }
				}))
			};
			if (isXPosChange || isYPosChange || nodeOrigin[0] === 1 || nodeOrigin[1] === 1) {
				change.x = isXPosChange ? x : prevValues.x;
				change.y = isYPosChange ? y : prevValues.y;
				prevValues.x = change.x;
				prevValues.y = change.y;
				if (childNodes.length > 0) {
					const xChange = x - prevX;
					const yChange = y - prevY;
					for (const childNode of childNodes) {
						childNode.position = {
							x: childNode.position.x - xChange + nodeOrigin[0] * (width - prevWidth),
							y: childNode.position.y - yChange + nodeOrigin[1] * (height - prevHeight)
						};
						childChanges.push(childNode);
					}
				}
			}
			if (isWidthChange || isHeightChange) {
				change.width = isWidthChange && (!params.resizeDirection || params.resizeDirection === "horizontal") ? width : prevValues.width;
				change.height = isHeightChange && (!params.resizeDirection || params.resizeDirection === "vertical") ? height : prevValues.height;
				prevValues.width = change.width;
				prevValues.height = change.height;
			}
			if (parentNode && node.expandParent) {
				const xLimit = nodeOrigin[0] * (change.width ?? 0);
				if (change.x && change.x < xLimit) {
					prevValues.x = xLimit;
					startValues.x = startValues.x - (change.x - xLimit);
				}
				const yLimit = nodeOrigin[1] * (change.height ?? 0);
				if (change.y && change.y < yLimit) {
					prevValues.y = yLimit;
					startValues.y = startValues.y - (change.y - yLimit);
				}
			}
			const direction = getResizeDirection({
				width: prevValues.width,
				prevWidth,
				height: prevValues.height,
				prevHeight,
				affectsX: params.controlDirection.affectsX,
				affectsY: params.controlDirection.affectsY
			});
			const nextValues = {
				...prevValues,
				direction
			};
			if (shouldResize?.(event, nextValues) === false) {
				prevValues = lastValid.prevValues;
				startValues.x = lastValid.startX;
				startValues.y = lastValid.startY;
				childNodes.forEach((child, i) => {
					child.position = lastValid.childNodes[i].position;
				});
				return;
			}
			onResize?.(event, nextValues);
			onChange(change, childChanges);
		}).on("end", (event) => {
			onResizeEnd?.(event, { ...prevValues });
			onEnd?.({ ...prevValues });
		});
		selection.call(dragHandler);
	}
	function destroy() {
		selection.on(".drag", null);
	}
	return {
		update,
		destroy
	};
}
function applyNodeChanges(nodes, nodeChanges) {
	return applyChanges(nodes, nodeChanges, applyNodeChange);
}
function applyEdgeChanges(edges, edgeChanges) {
	return applyChanges(edges, edgeChanges, applyEdgeChange);
}
function applyChanges(previousElements, changes, applyChange) {
	const newElements = [];
	const addedElements = changes.getNewElements();
	const addedIds = new Set(addedElements.map((element) => element.id));
	let isPreviousElement;
	for (const elements of [previousElements, addedElements]) {
		isPreviousElement = !isPreviousElement;
		elementsLoop: for (const element of elements) {
			if (!isPreviousElement && !addedIds.has(element.id)) continue;
			const elementChanges = changes.getForElement(element.id);
			if (!elementChanges.length) {
				newElements.push(element);
				addedIds.delete(element.id);
				continue;
			}
			let updatedElement = { ...element };
			for (const change of elementChanges) switch (change.type) {
				case "remove":
					addedIds.delete(element.id);
					continue elementsLoop;
				case "replace":
					updatedElement = { ...change.item };
					continue;
				default: applyChange(updatedElement, change);
			}
			newElements.push(updatedElement);
			addedIds.delete(element.id);
		}
	}
	return newElements;
}
function applyNodeChange(node, change) {
	switch (change.type) {
		case "select":
			node.selected = change.selected;
			break;
		case "position":
			if (typeof change.position !== "undefined") node.position = change.position;
			if (typeof change.dragging !== "undefined") node.dragging = change.dragging;
			break;
		case "dimensions":
			if (typeof change.dimensions !== "undefined") {
				node.measured = { ...change.dimensions };
				if (change.setAttributes === true || change.setAttributes === "width") node.width = change.dimensions.width;
				if (change.setAttributes === true || change.setAttributes === "height") node.height = change.dimensions.height;
			}
			if (typeof change.resizing === "boolean") node.resizing = change.resizing;
			break;
		case "update":
			Object.assign(node, change.item);
			break;
		case "data":
			node.data = change.replace ? change.data : {
				...node.data,
				...change.data
			};
			break;
		default: return;
	}
}
function applyEdgeChange(edge, change) {
	switch (change.type) {
		case "select":
			edge.selected = change.selected;
			break;
		case "update":
			Object.assign(edge, change.item);
			break;
		case "data":
			edge.data = change.replace ? change.data : {
				...edge.data,
				...change.data
			};
			break;
		default: return;
	}
}
function selectionChange(id, selected) {
	return {
		id,
		type: "select",
		selected
	};
}
function positionChange(id, position) {
	return {
		id,
		type: "position",
		position
	};
}
function dimensionChange(id, dimensions) {
	return {
		id,
		type: "dimensions",
		dimensions
	};
}
function removeChange(id) {
	return {
		id,
		type: "remove"
	};
}
function addChange(item) {
	return {
		id: item.id,
		item,
		type: "add"
	};
}
function replaceChange(item) {
	return {
		id: item.id,
		item,
		type: "replace"
	};
}
function _typeof(o) {
	"@babel/helpers - typeof";
	return _typeof = "function" == typeof Symbol && "symbol" == typeof Symbol.iterator ? function(o) {
		return typeof o;
	} : function(o) {
		return o && "function" == typeof Symbol && o.constructor === Symbol && o !== Symbol.prototype ? "symbol" : typeof o;
	}, _typeof(o);
}
function toPrimitive(t, e) {
	if ("object" != _typeof(t) || !t) return t;
	var r;
	if ("undefined" != typeof Symbol && void 0 !== (r = t[Symbol.toPrimitive])) {
		var i = r.call(t, e || "default");
		if ("object" != _typeof(i)) return i;
		throw new TypeError("@@toPrimitive must return a primitive value.");
	}
	return ("string" === e ? String : Number)(t);
}
function toPropertyKey(t) {
	var i = toPrimitive(t, "string");
	return "symbol" == _typeof(i) ? i : i + "";
}
function _defineProperty(e, r, t) {
	return (r = toPropertyKey(r)) in e ? Object.defineProperty(e, r, {
		value: t,
		enumerable: !0,
		configurable: !0,
		writable: !0
	}) : e[r] = t, e;
}
let _Symbol$iterator;
_Symbol$iterator = Symbol.iterator;
/**
* Tracks a batch of changes to be applied to either edges or nodes
* TODO: include a way to split ephemeral dimension changes to split
*
* @example
* ```ts
* const changes = new NodeChanges();
* changes.add({ id: '1', type: 'position', position: { x: 10, y: 20 } });
* const nextNodes = changes.applyTo(nodes);
* ```
*/
var Changeset = class {
	constructor(applyChanges) {
		this.applyChanges = applyChanges;
		_defineProperty(this, "changeTypes", {});
		_defineProperty(this, "changeMap", /* @__PURE__ */ new Map());
		_defineProperty(this, "addChanges", /* @__PURE__ */ new Map());
	}
	/**
	* Queues a change for an element.
	*
	* @example
	* ```ts
	* changes.add(selectionChange('1', true));
	* changes.add(positionChnage('1', { x: 0, y: 0 }));
	* ```
	*/
	add(change) {
		const newChanges = Array.isArray(change) ? change : [change];
		for (const change of newChanges) {
			this.changeTypes[change.type] = true;
			if (change.type === "add") {
				this.addChanges.set(change.id, change);
				continue;
			}
			const changes = this.changeMap.get(change.id);
			if (changes) changes.push(change);
			else this.changeMap.set(change.id, [change]);
		}
	}
	/**
	* Removes a specific change by object reference
	*
	* @example
	* ```ts
	* const change = { id: '1', type: 'select', selected: true };
	* changes.add(change);
	* changes.remove(change);
	* ```
	*/
	remove(change) {
		if (change.type === "add") {
			if (this.addChanges.get(change.id) === change) this.addChanges.delete(change.id);
			return;
		}
		const changes = this.changeMap.get(change.id);
		if (!changes) return;
		const index = changes.indexOf(change);
		if (index < 0) return;
		if (changes.length === 1) {
			this.changeMap.delete(change.id);
			return;
		}
		changes.splice(index, 1);
	}
	/**
	* Returns all queued changes for an element.
	*
	* @example
	* ```ts
	* const elementChanges = changes.getForElement('1');
	* ```
	*/
	getForElement(elementId) {
		return this.changeMap.get(elementId) || [];
	}
	/**
	* Clears every change for an element.
	*
	* @example
	* ```ts
	* changes.removeForElement('1');
	* ```
	*/
	removeForElement(elementId) {
		this.changeMap.delete(elementId);
		this.addChanges.delete(elementId);
	}
	/**
	* Clears all queued changes.
	*
	* @example
	* ```ts
	* changes.clear();
	* ```
	*/
	clear() {
		this.changeTypes = {};
		this.changeMap.clear();
		this.addChanges.clear();
	}
	/**
	* Returns true if there are no queued changes.
	*
	* @example
	* ```ts
	* if (changes.isEmpty()) return;
	* ```
	*/
	isEmpty() {
		return this.changeMap.size === 0 && this.addChanges.size === 0;
	}
	/**
	* Iterates over all queued changes.
	*
	* @example
	* ```ts
	* for (const change of changes) {
	*   console.log(change.type, change.id);
	* }
	* ```
	*/
	*[_Symbol$iterator]() {
		yield* this.addChanges.values();
		for (const changes of this.changeMap.values()) yield* changes;
	}
	/**
	* Returns all elements that are added by this changeset.
	*
	* @example
	* ```ts
	* const newElements = changes.getNewElements();
	* ```
	*/
	getNewElements() {
		const newElements = [];
		for (const change of this.addChanges.values()) newElements.push(change.item);
		return newElements;
	}
	/**
	* Returns all queued changes as a flat array.
	*
	* @example
	* ```ts
	* const list = changes.toArray();
	* ```
	*/
	toArray() {
		const array = [];
		for (const change of this.addChanges.values()) array.push(change);
		for (const changes of this.changeMap.values()) for (const change of changes) array.push(change);
		return array;
	}
	/**
	* Returns all changes of a given type (e.g. `'position'`, `'select'`).
	*
	* @example
	* ```ts
	* const positionChanges = changes.getByType('position');
	* ```
	*/
	getByType(changeType) {
		if (this.changeTypes[changeType]) {
			if (changeType === "add") return Array.from(this.addChanges.values());
			const changesOfType = [];
			for (const changes of this.changeMap.values()) for (const change of changes) if (change.type === changeType) changesOfType.push(change);
			return changesOfType;
		}
		return [];
	}
	/**
	* Applies the queued changes to an elements array and returns the result.
	*
	* @example
	* ```ts
	* const nextElements = changes.applyTo(elements);
	* ```
	*/
	applyTo(elements) {
		return this.applyChanges(elements, this);
	}
};
/**
* Defines a batch of changes to be applied to nodes
*
* @example
* ```ts
* const changes = new NodeChanges();
* changes.add({ id: '1', type: 'position', position: { x: 10, y: 20 } });
* const nextNodes = changes.applyTo(nodes);
* ```
*/
var NodeChangeset = class extends Changeset {
	constructor(changes) {
		super(applyNodeChanges);
		if (changes) this.add(changes);
	}
	/**
	* Returns all queued changes for a node.
	*
	* @example
	* ```ts
	* const nodeChanges = changes.getForNode('1');
	* ```
	*/
	getForNode(nodeId) {
		return this.getForElement(nodeId);
	}
	/**
	* Clears every change for a node.
	*
	* @example
	* ```ts
	* changes.removeForNode('1');
	* ```
	*/
	removeForNode(nodeId) {
		this.removeForElement(nodeId);
	}
	/**
	* Returns all nodes that are added by this changeset.
	*
	* @example
	* ```ts
	* const newNodes = changes.getNewNodes();
	* ```
	*/
	getNewNodes() {
		return this.getNewElements();
	}
};
/**
* Defines a batch of changes to be applied to the edges
*
* @example
* ```ts
* const changes = new EdgeChanges();
* changes.add({ id: 'e1', type: 'select', selected: true });
* const nextEdges = changes.applyTo(edges);
* ```
*/
var EdgeChangeset = class extends Changeset {
	constructor(changes) {
		super(applyEdgeChanges);
		if (changes) this.add(changes);
	}
	/**
	* Returns all queued changes for an edge.
	*
	* @example
	* ```ts
	* const edgeChanges = changes.getForEdge('e1');
	* ```
	*/
	getForEdge(edgeId) {
		return this.getForElement(edgeId);
	}
	/**
	* Clears every change for an edge.
	*
	* @example
	* ```ts
	* changes.removeForEdge('e1');
	* ```
	*/
	removeForEdge(edgeId) {
		this.removeForElement(edgeId);
	}
	/**
	* Returns all edges that are added by this changeset.
	*
	* @example
	* ```ts
	* const newEdges = changes.getNewEdges();
	* ```
	*/
	getNewEdges() {
		return this.getNewElements();
	}
};
function getSelectionChanges(items, selectedIds = /* @__PURE__ */ new Set()) {
	const changes = [];
	for (const [, item] of items) {
		const willBeSelected = selectedIds.has(item.id);
		if (!(item.selected === void 0 && !willBeSelected) && item.selected !== willBeSelected) changes.push(selectionChange(item.id, willBeSelected));
	}
	return changes;
}
//#endregion
//#region extensions/axioren-orchestrator/node_modules/zustand/esm/vanilla.mjs
const createStoreImpl = (createState) => {
	let state;
	const listeners = /* @__PURE__ */ new Set();
	const setState = (partial, replace) => {
		const nextState = typeof partial === "function" ? partial(state) : partial;
		if (!Object.is(nextState, state)) {
			const previousState = state;
			state = (replace != null ? replace : typeof nextState !== "object" || nextState === null) ? nextState : Object.assign({}, state, nextState);
			listeners.forEach((listener) => listener(state, previousState));
		}
	};
	const getState = () => state;
	const getInitialState = () => initialState;
	const subscribe = (listener) => {
		listeners.add(listener);
		return () => listeners.delete(listener);
	};
	const api = {
		setState,
		getState,
		getInitialState,
		subscribe
	};
	const initialState = state = createState(setState, getState, api);
	return api;
};
const createStore = ((createState) => createState ? createStoreImpl(createState) : createStoreImpl);
//#endregion
//#region extensions/axioren-orchestrator/node_modules/zustand/esm/react.mjs
const identity = (arg) => arg;
function useStore(api, selector = identity) {
	const slice = react.default.useSyncExternalStore(api.subscribe, react.default.useCallback(() => selector(api.getState()), [api, selector]), () => selector(api.getInitialState()));
	react.default.useDebugValue(slice);
	return slice;
}
//#endregion
//#region extensions/axioren-orchestrator/node_modules/react/cjs/react-jsx-runtime.production.js
/**
* @license React
* react-jsx-runtime.production.js
*
* Copyright (c) Meta Platforms, Inc. and affiliates.
*
* This source code is licensed under the MIT license found in the
* LICENSE file in the root directory of this source tree.
*/
var require_react_jsx_runtime_production = /* @__PURE__ */ __commonJSMin(((exports) => {
	var REACT_ELEMENT_TYPE = Symbol.for("react.transitional.element"), REACT_FRAGMENT_TYPE = Symbol.for("react.fragment");
	function jsxProd(type, config, maybeKey) {
		var key = null;
		void 0 !== maybeKey && (key = "" + maybeKey);
		void 0 !== config.key && (key = "" + config.key);
		if ("key" in config) {
			maybeKey = {};
			for (var propName in config) "key" !== propName && (maybeKey[propName] = config[propName]);
		} else maybeKey = config;
		config = maybeKey.ref;
		return {
			$$typeof: REACT_ELEMENT_TYPE,
			type,
			key,
			ref: void 0 !== config ? config : null,
			props: maybeKey
		};
	}
	exports.Fragment = REACT_FRAGMENT_TYPE;
	exports.jsx = jsxProd;
	exports.jsxs = jsxProd;
}));
//#endregion
//#region extensions/axioren-orchestrator/node_modules/react/jsx-runtime.js
var require_jsx_runtime = /* @__PURE__ */ __commonJSMin(((exports, module) => {
	module.exports = require_react_jsx_runtime_production();
}));
//#endregion
//#region extensions/axioren-orchestrator/node_modules/zustand/esm/vanilla/shallow.mjs
const isIterable = (obj) => Symbol.iterator in obj;
const hasIterableEntries = (value) => "entries" in value;
const compareEntries = (valueA, valueB) => {
	const mapA = valueA instanceof Map ? valueA : new Map(valueA.entries());
	const mapB = valueB instanceof Map ? valueB : new Map(valueB.entries());
	if (mapA.size !== mapB.size) return false;
	for (const [key, value] of mapA) if (!mapB.has(key) || !Object.is(value, mapB.get(key))) return false;
	return true;
};
const compareIterables = (valueA, valueB) => {
	const iteratorA = valueA[Symbol.iterator]();
	const iteratorB = valueB[Symbol.iterator]();
	let nextA = iteratorA.next();
	let nextB = iteratorB.next();
	while (!nextA.done && !nextB.done) {
		if (!Object.is(nextA.value, nextB.value)) return false;
		nextA = iteratorA.next();
		nextB = iteratorB.next();
	}
	return !!nextA.done && !!nextB.done;
};
function shallow(valueA, valueB) {
	if (Object.is(valueA, valueB)) return true;
	if (typeof valueA !== "object" || valueA === null || typeof valueB !== "object" || valueB === null) return false;
	if (Object.getPrototypeOf(valueA) !== Object.getPrototypeOf(valueB)) return false;
	if (isIterable(valueA) && isIterable(valueB)) {
		if (hasIterableEntries(valueA) && hasIterableEntries(valueB)) return compareEntries(valueA, valueB);
		return compareIterables(valueA, valueB);
	}
	return compareEntries({ entries: () => Object.entries(valueA) }, { entries: () => Object.entries(valueB) });
}
//#endregion
//#region extensions/axioren-orchestrator/node_modules/@xyflow/react/dist/index.js
var import_jsx_runtime = require_jsx_runtime();
const vt$1 = (0, react.createContext)(null), yt$1 = vt$1.Provider;
function bt$1(e, t) {
	if (Object.is(e, t)) return !0;
	if (typeof e != `object` || !e || typeof t != `object` || !t) return !1;
	if (e instanceof Map && t instanceof Map) {
		if (e.size !== t.size) return !1;
		for (let [n, r] of e) if (!t.has(n) || !Object.is(r, t.get(n))) return !1;
		return !0;
	}
	if (e instanceof Set && t instanceof Set) {
		if (e.size !== t.size) return !1;
		for (let n of e) if (!t.has(n)) return !1;
		return !0;
	}
	let n = Object.keys(e);
	if (n.length !== Object.keys(t).length) return !1;
	for (let r of n) if (!Object.prototype.hasOwnProperty.call(t, r) || !Object.is(e[r], t[r])) return !1;
	return !0;
}
function xt$1(t) {
	let n = (0, import_dist.c)(2), r = (0, react.useRef)(void 0), i;
	return n[0] === t ? i = n[1] : (i = (e) => {
		let n = t(e);
		return bt$1(r.current, n) ? r.current : r.current = n;
	}, n[0] = t, n[1] = i), i;
}
const St = (e) => e, Ct$1 = errorMessages.error001(`react`);
function Q$1(e) {
	let t = e === void 0 ? St : e, { optionsStore: n } = $$1();
	return useStore(n, t);
}
function $$1() {
	let e = (0, react.useContext)(vt$1);
	if (e === null) throw Error(Ct$1);
	return e;
}
function wt$1(e) {
	let t = e === void 0 ? St : e;
	return useStore($$1().viewportStore, t);
}
function Tt$1(e) {
	let t = e === void 0 ? St : e;
	return useStore($$1().connectionStore, t);
}
function Et$1(e) {
	let t = e === void 0 ? St : e;
	return useStore($$1().nodesStore, t);
}
function Dt(e) {
	let t = e === void 0 ? St : e;
	return useStore($$1().edgesStore, t);
}
function Ot$1(e) {
	let t = e === void 0 ? St : e;
	return useStore($$1().selectionStore, t);
}
function kt$1(t, n) {
	let r = (0, import_dist.c)(3), i = (0, react.useRef)(), a;
	return r[0] !== n || r[1] !== t ? (a = (e) => {
		let r = t(e);
		return i.current !== void 0 && n(i.current, r) ? i.current : (i.current = r, r);
	}, r[0] = n, r[1] = t, r[2] = a) : a = r[2], a;
}
const At$1 = { display: `none` }, jt$1 = {
	position: `absolute`,
	width: 1,
	height: 1,
	margin: -1,
	border: 0,
	padding: 0,
	overflow: `hidden`,
	clip: `rect(0px, 0px, 0px, 0px)`,
	clipPath: `inset(100%)`
}, Mt$1 = `react-flow__node-desc`, Nt$1 = `react-flow__edge-desc`;
function Pt$1(t) {
	let n = (0, import_dist.c)(3), { rfId: r } = t, i = Q$1(Ft$1), a = `react-flow__aria-live-${r}`, o;
	return n[0] !== i || n[1] !== a ? (o = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`div`, {
		id: a,
		"aria-live": `assertive`,
		"aria-atomic": `true`,
		style: jt$1,
		children: i
	}), n[0] = i, n[1] = a, n[2] = o) : o = n[2], o;
}
function Ft$1(e) {
	return e.ariaLiveMessage;
}
function It$1(t) {
	let n = (0, import_dist.c)(13), { rfId: r, disableKeyboardA11y: i } = t, a = Q$1(Lt$1), o = `${Mt$1}-${r}`, s = i ? a[`node.a11yDescription.default`] : a[`node.a11yDescription.keyboardDisabled`], c;
	n[0] !== o || n[1] !== s ? (c = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`div`, {
		id: o,
		style: At$1,
		children: s
	}), n[0] = o, n[1] = s, n[2] = c) : c = n[2];
	let l = `${Nt$1}-${r}`, u = a[`edge.a11yDescription.default`], d;
	n[3] !== l || n[4] !== u ? (d = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`div`, {
		id: l,
		style: At$1,
		children: u
	}), n[3] = l, n[4] = u, n[5] = d) : d = n[5];
	let f;
	n[6] !== i || n[7] !== r ? (f = !i && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Pt$1, { rfId: r }), n[6] = i, n[7] = r, n[8] = f) : f = n[8];
	let p;
	return n[9] !== c || n[10] !== d || n[11] !== f ? (p = /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
		c,
		d,
		f
	] }), n[9] = c, n[10] = d, n[11] = f, n[12] = p) : p = n[12], p;
}
function Lt$1(e) {
	return e.ariaLabelConfig;
}
const Rt$1 = (0, react.forwardRef)((n, r) => {
	let i = (0, import_dist.c)(15), a, o, s, c, l;
	i[0] === n ? (a = i[1], o = i[2], s = i[3], c = i[4], l = i[5]) : ({position: l, children: a, className: o, style: c, ...s} = n, i[0] = n, i[1] = a, i[2] = o, i[3] = s, i[4] = c, i[5] = l);
	let u = l === void 0 ? `top-left` : l, d;
	if (i[6] !== o || i[7] !== u) {
		let e = `${u}`.split(`-`);
		d = cc([
			`react-flow__panel`,
			o,
			...e
		]), i[6] = o, i[7] = u, i[8] = d;
	} else d = i[8];
	let f;
	return i[9] !== a || i[10] !== r || i[11] !== s || i[12] !== c || i[13] !== d ? (f = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`div`, {
		className: d,
		style: c,
		ref: r,
		...s,
		children: a
	}), i[9] = a, i[10] = r, i[11] = s, i[12] = c, i[13] = d, i[14] = f) : f = i[14], f;
});
Rt$1.displayName = `Panel`;
const zt$1 = `https://reactflow.dev?utm_source=attribution`;
function Bt$1(t) {
	let n = (0, import_dist.c)(4), { proOptions: r, position: i } = t, a = i === void 0 ? `bottom-right` : i, o;
	if (n[0] === Symbol.for(`react.memo_cache_sentinel`) ? (o = [], n[0] = o) : o = n[0], (0, react.useEffect)(Vt$1, o), r?.hideAttribution) return null;
	let s;
	n[1] === Symbol.for(`react.memo_cache_sentinel`) ? (s = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`a`, {
		href: zt$1,
		target: `_blank`,
		rel: `noopener noreferrer`,
		"aria-label": `React Flow attribution`,
		children: `React Flow`
	}), n[1] = s) : s = n[1];
	let c;
	return n[2] === a ? c = n[3] : (c = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Rt$1, {
		position: a,
		className: `react-flow__attribution`,
		"data-message": `Please only hide this attribution when you are subscribed to React Flow Pro: ${zt$1}`,
		children: s
	}), n[2] = a, n[3] = c), c;
}
function Vt$1() {}
const Ht$1 = (e) => {
	let t = [];
	for (let [, n] of e.nodeLookup) n.selected && t.push(n.internals.userNode);
	return t;
}, Ut$1 = (e) => {
	let t = [];
	for (let [, n] of e.edgeLookup) n.selected && t.push(n);
	return t;
}, Wt$1 = (e) => e.id;
function Gt$1(e, t) {
	return shallow(e.map(Wt$1), t.map(Wt$1));
}
function Kt$1(t) {
	let n = (0, import_dist.c)(12), { onSelectionChange: r } = t, { optionsStore: i, nodesStore: a, edgesStore: o } = $$1(), s = Et$1(kt$1(Ht$1, Gt$1)), c = Dt(kt$1(Ut$1, Gt$1)), l;
	n[0] !== o || n[1] !== a || n[2] !== r || n[3] !== i ? (l = () => {
		let e = {
			nodes: Ht$1(a.getState()),
			edges: Ut$1(o.getState())
		};
		r?.(e), i.getState().onSelectionChangeHandlers.forEach((t) => t(e));
	}, n[0] = o, n[1] = a, n[2] = r, n[3] = i, n[4] = l) : l = n[4];
	let u;
	return n[5] !== o || n[6] !== a || n[7] !== r || n[8] !== i || n[9] !== c || n[10] !== s ? (u = [
		s,
		c,
		r,
		i,
		a,
		o
	], n[5] = o, n[6] = a, n[7] = r, n[8] = i, n[9] = c, n[10] = s, n[11] = u) : u = n[11], (0, react.useEffect)(l, u), null;
}
const qt$1 = (e) => e.onSelectionChangeHandlers.length > 0;
function Jt$1(t) {
	let n = (0, import_dist.c)(2), { onSelectionChange: r } = t, i = Q$1(qt$1);
	if (r || i) {
		let e;
		return n[0] === r ? e = n[1] : (e = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Kt$1, { onSelectionChange: r }), n[0] = r, n[1] = e), e;
	}
	return null;
}
const Yt$1 = [0, 0], Xt$1 = {
	x: 0,
	y: 0,
	zoom: 1
}, Zt$1 = [.../* @__PURE__ */ `nodes.edges.defaultNodes.defaultEdges.onConnect.onConnectStart.onConnectEnd.onClickConnectStart.onClickConnectEnd.nodesDraggable.autoPanOnNodeFocus.nodesConnectable.nodesFocusable.edgesFocusable.edgesReconnectable.elevateNodesOnSelect.elevateEdgesOnSelect.minZoom.maxZoom.nodeExtent.onNodesChange.onEdgesChange.elementsSelectable.connectionMode.snapGrid.snapToGrid.translateExtent.connectOnClick.defaultEdgeOptions.fitView.fitViewOptions.onNodesDelete.onEdgesDelete.onDelete.onNodeDrag.onNodeDragStart.onNodeDragStop.onSelectionDrag.onSelectionDragStart.onSelectionDragStop.onMoveStart.onMove.onMoveEnd.noPanClassName.nodeOrigin.autoPanOnConnect.autoPanOnNodeDrag.onError.connectionRadius.isValidConnection.selectNodesOnDrag.nodeDragThreshold.connectionDragThreshold.onBeforeDelete.debug.autoPanSpeed.ariaLabelConfig.zIndexMode`.split(`.`), `rfId`], Qt$1 = {
	translateExtent: infiniteExtent,
	nodeOrigin: Yt$1,
	minZoom: .5,
	maxZoom: 2,
	elementsSelectable: !0,
	noPanClassName: `nopan`,
	rfId: `1`
};
function $t$1(e) {
	let { optionsStore: t } = $$1(), n = (0, react.useRef)(Qt$1);
	return (0, react.useEffect)(() => {
		let { setDefaultNodesAndEdges: r, reset: i } = t.getState();
		return r(e.defaultNodes, e.defaultEdges), () => {
			n.current = Qt$1, i();
		};
	}, []), (0, react.useEffect)(() => {
		let { setNodes: r, setEdges: i, setMinZoom: a, setMaxZoom: o, setTranslateExtent: s, setNodeExtent: c } = t.getState();
		for (let l of Zt$1) {
			let u = e[l];
			u !== n.current[l] && e[l] !== void 0 && (l === `nodes` ? r(u) : l === `edges` ? i(u) : l === `minZoom` ? a(u) : l === `maxZoom` ? o(u) : l === `translateExtent` ? s(u) : l === `nodeExtent` ? c(u) : l === `ariaLabelConfig` ? t.setState({ ariaLabelConfig: mergeAriaLabelConfig(u) }) : l === `fitView` ? t.setState({ fitViewQueued: u }) : l === `fitViewOptions` ? t.setState({ fitViewOptions: u }) : t.setState({ [l]: u }));
		}
		n.current = e;
	}, Zt$1.map((t) => e[t])), null;
}
const en$1 = typeof document < `u` ? document : null;
function tn$1(t, n) {
	let r = (0, import_dist.c)(12), i = t === void 0 ? null : t, a;
	r[0] === n ? a = r[1] : (a = n === void 0 ? {
		target: en$1,
		actInsideInputWithModifier: !0
	} : n, r[0] = n, r[1] = a);
	let o = a, [s, c] = (0, react.useState)(!1), l = (0, react.useRef)(!1), u;
	r[2] === Symbol.for(`react.memo_cache_sentinel`) ? (u = /* @__PURE__ */ new Set([]), r[2] = u) : u = r[2];
	let d = (0, react.useRef)(u), f;
	r[3] === i ? f = r[4] : (f = nn$1(i), r[3] = i, r[4] = f);
	let [p, m] = f, h;
	r[5] !== i || r[6] !== p || r[7] !== m || r[8] !== o ? (h = () => {
		let e = o?.target ?? en$1, t = o?.actInsideInputWithModifier ?? !0;
		if (i !== null) {
			let n = (e) => {
				if (l.current = e.ctrlKey || e.metaKey || e.shiftKey || e.altKey, (!l.current || l.current && !t) && isInputDOMNode(e)) return !1;
				let n = an$1(e.code, m);
				if (d.current.add(e[n]), rn$1(p, d.current, !1)) {
					let t = e.composedPath?.()?.[0] || e.target, n = t?.nodeName === `BUTTON` || t?.nodeName === `A`;
					o.preventDefault !== !1 && (l.current || !n) && e.preventDefault(), c(!0);
				}
			}, r = (e) => {
				let t = an$1(e.code, m);
				rn$1(p, d.current, !0) ? (c(!1), d.current.clear()) : d.current.delete(e[t]), e.key === `Meta` && d.current.clear(), l.current = !1;
			}, i = () => {
				d.current.clear(), c(!1);
			};
			return e?.addEventListener(`keydown`, n), e?.addEventListener(`keyup`, r), window.addEventListener(`blur`, i), window.addEventListener(`contextmenu`, i), () => {
				e?.removeEventListener(`keydown`, n), e?.removeEventListener(`keyup`, r), window.removeEventListener(`blur`, i), window.removeEventListener(`contextmenu`, i);
			};
		}
	}, r[5] = i, r[6] = p, r[7] = m, r[8] = o, r[9] = h) : h = r[9];
	let g;
	return r[10] === i ? g = r[11] : (g = [i, c], r[10] = i, r[11] = g), (0, react.useEffect)(h, g), s;
}
function nn$1(e) {
	if (e !== null) {
		let t = (Array.isArray(e) ? e : [e]).filter((e) => typeof e == `string`).map((e) => e.replace(/\+/g, `
`).replace(`

`, `
+`).split(`
`));
		return [t, t.reduce((e, t) => e.concat(...t), [])];
	}
	return [[], []];
}
function rn$1(e, t, n) {
	return e.filter((e) => n || e.length === t.size).some((e) => e.every((e) => t.has(e)));
}
function an$1(e, t) {
	return t.includes(e) ? `code` : `key`;
}
const on$1 = () => {
	let t = (0, import_dist.c)(29), { optionsStore: n, viewportStore: r } = $$1(), i, a, o;
	t[0] === n ? (i = t[1], a = t[2], o = t[3]) : (i = async (e) => {
		let { panZoom: t } = n.getState();
		return t ? t.scaleBy(1.2, e) : !1;
	}, a = async (e) => {
		let { panZoom: t } = n.getState();
		return t ? t.scaleBy(.8333333333333334, e) : !1;
	}, o = async (e, t) => {
		let { panZoom: r } = n.getState();
		return r ? r.scaleTo(e, t) : !1;
	}, t[0] = n, t[1] = i, t[2] = a, t[3] = o);
	let s;
	t[4] === r ? s = t[5] : (s = () => r.getState().transform[2], t[4] = r, t[5] = s);
	let c;
	t[6] !== n || t[7] !== r ? (c = async (e, t) => {
		let { transform: i } = r.getState(), [a, o, s] = i, { panZoom: c } = n.getState();
		return c ? c.setViewport({
			x: e.x ?? a,
			y: e.y ?? o,
			zoom: e.zoom ?? s
		}, t) : !1;
	}, t[6] = n, t[7] = r, t[8] = c) : c = t[8];
	let l;
	t[9] === r ? l = t[10] : (l = () => {
		let [e, t, n] = r.getState().transform;
		return {
			x: e,
			y: t,
			zoom: n
		};
	}, t[9] = r, t[10] = l);
	let u;
	t[11] === n ? u = t[12] : (u = async (e, t, r) => n.getState().setCenter(e, t, r), t[11] = n, t[12] = u);
	let d, f, p;
	t[13] !== n || t[14] !== r ? (d = async (e, t) => {
		let { width: i, height: a } = r.getState(), { minZoom: o, maxZoom: s, panZoom: c } = n.getState(), l = getViewportForBounds(e, i, a, o, s, t?.padding ?? "5%");
		return c ? c.setViewport(l, t) : !1;
	}, f = (e, t) => {
		let i = t === void 0 ? {} : t, { transform: a } = r.getState(), { snapGrid: o, snapToGrid: s, domNode: c } = n.getState();
		if (!c) return e;
		let { x: l, y: u } = c.getBoundingClientRect(), d = {
			x: e.x - l,
			y: e.y - u
		}, f = i.snapGrid ?? o;
		return pointToRendererPoint(d, a, i.snapToGrid ?? s, f);
	}, p = (e) => {
		let { transform: t } = r.getState(), { domNode: i } = n.getState();
		if (!i) return e;
		let { x: a, y: o } = i.getBoundingClientRect(), s = rendererPointToPoint(e, t);
		return {
			x: s.x + a,
			y: s.y + o
		};
	}, t[13] = n, t[14] = r, t[15] = d, t[16] = f, t[17] = p) : (d = t[15], f = t[16], p = t[17]);
	let m;
	return t[18] !== i || t[19] !== a || t[20] !== o || t[21] !== s || t[22] !== c || t[23] !== l || t[24] !== u || t[25] !== d || t[26] !== f || t[27] !== p ? (m = {
		zoomIn: i,
		zoomOut: a,
		zoomTo: o,
		getZoom: s,
		setViewport: c,
		getViewport: l,
		setCenter: u,
		fitBounds: d,
		screenToFlowPosition: f,
		flowToScreenPosition: p
	}, t[18] = i, t[19] = a, t[20] = o, t[21] = s, t[22] = c, t[23] = l, t[24] = u, t[25] = d, t[26] = f, t[27] = p, t[28] = m) : m = t[28], m;
};
function sn$1({ items: e = [], lookup: t }) {
	let n = [], r = new Map(e.map((e) => [e.id, e]));
	for (let [, r] of e.entries()) {
		let e = t.get(r.id), i = e?.internals?.userNode ?? e;
		i !== void 0 && i !== r && n.push(replaceChange({ ...r })), i === void 0 && n.push(addChange({ ...r }));
	}
	for (let [e] of t) r.get(e) === void 0 && n.push(removeChange(e));
	return n;
}
const cn$1 = createDevWarn(`React Flow`, `https://reactflow.dev/`);
function ln$1(e, t, n = {}) {
	return addEdge(e, t, {
		...n,
		onError: n.onError ?? cn$1
	});
}
const dn$1 = (e) => isNodeBase(e), fn$1 = (e) => isEdgeBase(e);
function pn$1(e) {
	return (0, react.forwardRef)(e);
}
const mn$1 = typeof window < `u` ? react.useLayoutEffect : react.useEffect;
function hn$1(t) {
	let n = (0, import_dist.c)(7), r;
	n[0] === Symbol.for(`react.memo_cache_sentinel`) ? (r = BigInt(0), n[0] = r) : r = n[0];
	let [i, a] = (0, react.useState)(r), o;
	n[1] === Symbol.for(`react.memo_cache_sentinel`) ? (o = () => _n$1(() => a(gn$1)), n[1] = o) : o = n[1];
	let [s] = (0, react.useState)(o), c;
	n[2] !== s || n[3] !== t ? (c = () => {
		let e = s.get();
		e.length && (t(e), s.reset());
	}, n[2] = s, n[3] = t, n[4] = c) : c = n[4];
	let l;
	return n[5] === i ? l = n[6] : (l = [i], n[5] = i, n[6] = l), mn$1(c, l), s;
}
function gn$1(e) {
	return e + BigInt(1);
}
function _n$1(e) {
	let t = [];
	return {
		get: () => t,
		reset: () => {
			t = [];
		},
		push: (n) => {
			t.push(n), e();
		}
	};
}
const vn$1 = (0, react.createContext)(null);
function yn$1(t) {
	let n = (0, import_dist.c)(12), { children: r } = t, { optionsStore: i, nodesStore: a, edgesStore: o } = $$1(), c;
	n[0] !== a || n[1] !== i ? (c = (e) => {
		let { nodes: t, nodeLookup: n } = a.getState(), r = t === void 0 ? [] : t, { onNodesChange: o, fitViewQueued: s, onNodesChangeMiddlewareMap: c, setNodes: l, hasDefaultNodes: u } = i.getState(), f = r;
		for (let t of e) f = typeof t == `function` ? t(f) : t;
		let p = sn$1({
			items: f,
			lookup: n
		});
		for (let e of c.values()) p = e(p);
		u && l(f), p.length > 0 ? o?.(new NodeChangeset(p)) : s && window.requestAnimationFrame(() => {
			let { fitViewQueued: e, setNodes: t } = i.getState(), { nodes: n } = a.getState();
			e && t(n);
		});
	}, n[0] = a, n[1] = i, n[2] = c) : c = n[2];
	let l = hn$1(c), u;
	n[3] !== o || n[4] !== i ? (u = (e) => {
		let { edges: t, edgeLookup: n } = o.getState(), r = t === void 0 ? [] : t, { setEdges: a, hasDefaultEdges: c, onEdgesChange: l } = i.getState(), u = r;
		for (let t of e) u = typeof t == `function` ? t(u) : t;
		if (c) a(u);
		else if (l) {
			let e = sn$1({
				items: u,
				lookup: n
			});
			l?.(new EdgeChangeset(e));
		}
	}, n[3] = o, n[4] = i, n[5] = u) : u = n[5];
	let f = hn$1(u), p;
	n[6] !== f || n[7] !== l ? (p = {
		nodeQueue: l,
		edgeQueue: f
	}, n[6] = f, n[7] = l, n[8] = p) : p = n[8];
	let m = p, h;
	return n[9] !== r || n[10] !== m ? (h = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(vn$1.Provider, {
		value: m,
		children: r
	}), n[9] = r, n[10] = m, n[11] = h) : h = n[11], h;
}
function bn$1() {
	let e = (0, react.useContext)(vn$1);
	if (!e) throw Error(`useBatchContext must be used within a BatchProvider`);
	return e;
}
const xn$1 = (e) => !!e.panZoom;
function Sn$1() {
	let t = (0, import_dist.c)(79), n = on$1(), { optionsStore: r, viewportStore: i, nodesStore: a, edgesStore: o } = $$1(), s = bn$1(), c = Q$1(xn$1), l;
	t[0] === a ? l = t[1] : (l = (e) => a.getState().nodeLookup.get(e), t[0] = a, t[1] = l);
	let u = l, d;
	t[2] === s ? d = t[3] : (d = (e) => {
		s.nodeQueue.push(e);
	}, t[2] = s, t[3] = d);
	let f = d, p;
	t[4] === s ? p = t[5] : (p = (e) => {
		s.edgeQueue.push(e);
	}, t[4] = s, t[5] = p);
	let m = p, h;
	t[6] !== a || t[7] !== r ? (h = (e) => {
		let { nodeLookup: t } = a.getState(), { nodeOrigin: n } = r.getState(), i = dn$1(e) ? e : t.get(e.id), o = i.parentId ? evaluateAbsolutePosition(i.position, i.measured, i.parentId, t, n) : i.position;
		return nodeToRect({
			...i,
			position: o,
			width: i.measured?.width ?? i.width,
			height: i.measured?.height ?? i.height
		}, i.parentId ? void 0 : n);
	}, t[6] = a, t[7] = r, t[8] = h) : h = t[8];
	let g = h, _;
	t[9] === f ? _ = t[10] : (_ = (e, t, n) => {
		let r = n === void 0 ? { replace: !1 } : n;
		f((n) => n.map((n) => {
			if (n.id === e) {
				let e = typeof t == `function` ? t(n) : t;
				return r.replace && dn$1(e) ? e : {
					...n,
					...e
				};
			}
			return n;
		}));
	}, t[9] = f, t[10] = _);
	let v = _, y;
	t[11] === m ? y = t[12] : (y = (e, t, n) => {
		let r = n === void 0 ? { replace: !1 } : n;
		m((n) => n.map((n) => {
			if (n.id === e) {
				let e = typeof t == `function` ? t(n) : t;
				return r.replace && fn$1(e) ? e : {
					...n,
					...e
				};
			}
			return n;
		}));
	}, t[11] = m, t[12] = y);
	let b = y, x;
	t[13] === a ? x = t[14] : (x = () => a.getState().nodes.map(kn$1), t[13] = a, t[14] = x);
	let S;
	t[15] === u ? S = t[16] : (S = (e) => u(e)?.internals.userNode, t[15] = u, t[16] = S);
	let C, w;
	t[17] === o ? (C = t[18], w = t[19]) : (C = () => {
		let { edges: e } = o.getState();
		return (e === void 0 ? [] : e).map(On$1);
	}, w = (e) => o.getState().edgeLookup.get(e), t[17] = o, t[18] = C, t[19] = w);
	let T, E;
	t[20] === s ? (T = t[21], E = t[22]) : (T = (e) => {
		let t = Array.isArray(e) ? e : [e];
		s.nodeQueue.push((e) => [...e, ...t]);
	}, E = (e) => {
		let t = Array.isArray(e) ? e : [e];
		s.edgeQueue.push((e) => [...e, ...t]);
	}, t[20] = s, t[21] = T, t[22] = E);
	let D;
	t[23] !== o || t[24] !== a || t[25] !== i ? (D = () => {
		let { nodes: e } = a.getState(), t = e === void 0 ? [] : e, { edges: n } = o.getState(), r = n === void 0 ? [] : n, { transform: s } = i.getState(), [c, l, u] = s;
		return {
			nodes: t.map(Dn),
			edges: r.map(En$1),
			viewport: {
				x: c,
				y: l,
				zoom: u
			}
		};
	}, t[23] = o, t[24] = a, t[25] = i, t[26] = D) : D = t[26];
	let O;
	t[27] !== o || t[28] !== a || t[29] !== r ? (O = async (e) => {
		let { nodes: t, edges: n } = e, i = t === void 0 ? [] : t, s = n === void 0 ? [] : n, { nodes: c } = a.getState(), { edges: l } = o.getState(), { onNodesDelete: u, onEdgesDelete: d, emitNodeChanges: f, emitEdgeChanges: p, onDelete: m, onBeforeDelete: h } = r.getState(), { nodes: g, edges: _ } = await getElementsToRemove({
			nodesToRemove: i,
			edgesToRemove: s,
			nodes: c,
			edges: l,
			onBeforeDelete: h
		}), v = _.length > 0, y = g.length > 0;
		if (v) {
			let e = _.map(Tn$1);
			d?.(_), p(e);
		}
		if (y) {
			let e = g.map(wn$1);
			u?.(g), f(e);
		}
		return (y || v) && m?.({
			nodes: g,
			edges: _
		}), {
			deletedNodes: g,
			deletedEdges: _
		};
	}, t[27] = o, t[28] = a, t[29] = r, t[30] = O) : O = t[30];
	let k;
	t[31] !== g || t[32] !== a || t[33] !== r ? (k = (e, t, n) => {
		let i = t === void 0 || t, o = isRectObject(e), s = o ? e : g(e), c = n !== void 0;
		if (!s) return [];
		let { nodeOrigin: l } = r.getState();
		return (n || a.getState().nodes).filter((t) => {
			let n = a.getState().nodeLookup.get(t.id);
			if (n && !o && (t.id === e.id || !n.internals.positionAbsolute)) return !1;
			let r = nodeToRect(c ? t : n, l), u = getOverlappingArea(r, s);
			return i && u > 0 || u >= r.width * r.height || u >= s.width * s.height;
		});
	}, t[31] = g, t[32] = a, t[33] = r, t[34] = k) : k = t[34];
	let A;
	t[35] === g ? A = t[36] : (A = (e, t, n) => {
		let r = n === void 0 || n, i = isRectObject(e) ? e : g(e);
		if (!i) return !1;
		let a = getOverlappingArea(i, t);
		return r && a > 0 || a >= t.width * t.height || a >= i.width * i.height;
	}, t[35] = g, t[36] = A);
	let j;
	t[37] === v ? j = t[38] : (j = (e, t, n) => {
		let r = n === void 0 ? { replace: !1 } : n;
		v(e, (e) => {
			let n = typeof t == `function` ? t(e) : t;
			return r.replace ? {
				...e,
				data: n
			} : {
				...e,
				data: {
					...e.data,
					...n
				}
			};
		}, r);
	}, t[37] = v, t[38] = j);
	let M;
	t[39] !== a || t[40] !== r || t[41] !== v ? (M = (e, t) => {
		changeParentNode(e, a.getState().nodeLookup, t, r.getState().nodeOrigin, (e) => {
			let { nodeId: t, parentId: n, x: r, y: i } = e;
			v(t, {
				parentId: n ?? void 0,
				position: {
					x: r,
					y: i
				}
			});
		});
	}, t[39] = a, t[40] = r, t[41] = v, t[42] = M) : M = t[42];
	let N;
	t[43] === b ? N = t[44] : (N = (e, t, n) => {
		let r = n === void 0 ? { replace: !1 } : n;
		b(e, (e) => {
			let n = typeof t == `function` ? t(e) : t;
			return r.replace ? {
				...e,
				data: n
			} : {
				...e,
				data: {
					...e.data,
					...n
				}
			};
		}, r);
	}, t[43] = b, t[44] = N);
	let F;
	t[45] !== a || t[46] !== r ? (F = (e) => {
		let { nodeLookup: t } = a.getState(), { nodeOrigin: n } = r.getState();
		return getNodesBounds(e, {
			nodeLookup: t,
			nodeOrigin: n
		});
	}, t[45] = a, t[46] = r, t[47] = F) : F = t[47];
	let I;
	t[48] === o ? I = t[49] : (I = (e) => {
		let { type: t, handleId: n, nodeId: r } = e;
		return getConnectionsFromLookup(o.getState().connectionLookup, {
			nodeId: r,
			type: t,
			handleId: n
		});
	}, t[48] = o, t[49] = I);
	let L;
	t[50] !== s || t[51] !== r ? (L = async (e) => {
		let t = r.getState().fitViewResolver ?? withResolvers();
		return r.setState({
			fitViewQueued: !0,
			fitViewOptions: e,
			fitViewResolver: t
		}), s.nodeQueue.push(Cn$1), t.promise;
	}, t[50] = s, t[51] = r, t[52] = L) : L = t[52];
	let R;
	t[53] !== u || t[54] !== m || t[55] !== f || t[56] !== T || t[57] !== E || t[58] !== D || t[59] !== O || t[60] !== k || t[61] !== A || t[62] !== j || t[63] !== M || t[64] !== N || t[65] !== F || t[66] !== I || t[67] !== L || t[68] !== x || t[69] !== S || t[70] !== C || t[71] !== w || t[72] !== b || t[73] !== v ? (R = {
		getNodes: x,
		getNode: S,
		getInternalNode: u,
		getEdges: C,
		getEdge: w,
		setNodes: f,
		setEdges: m,
		addNodes: T,
		addEdges: E,
		toObject: D,
		deleteElements: O,
		getIntersectingNodes: k,
		isNodeIntersecting: A,
		updateNode: v,
		updateNodeData: j,
		changeParent: M,
		updateEdge: b,
		updateEdgeData: N,
		getNodesBounds: F,
		getNodeConnections: I,
		fitView: L
	}, t[53] = u, t[54] = m, t[55] = f, t[56] = T, t[57] = E, t[58] = D, t[59] = O, t[60] = k, t[61] = A, t[62] = j, t[63] = M, t[64] = N, t[65] = F, t[66] = I, t[67] = L, t[68] = x, t[69] = S, t[70] = C, t[71] = w, t[72] = b, t[73] = v, t[74] = R) : R = t[74];
	let ee = R, z;
	return t[75] !== ee || t[76] !== n || t[77] !== c ? (z = {
		...ee,
		...n,
		viewportInitialized: c
	}, t[75] = ee, t[76] = n, t[77] = c, t[78] = z) : z = t[78], z;
}
function Cn$1(e) {
	return [...e];
}
function wn$1(e) {
	return removeChange(e.id);
}
function Tn$1(e) {
	return removeChange(e.id);
}
function En$1(e) {
	return { ...e };
}
function Dn(e) {
	return { ...e };
}
function On$1(e) {
	return { ...e };
}
function kn$1(e) {
	return { ...e };
}
const An$1 = (e) => e.selected, jn$1 = typeof window < `u` ? window : void 0;
function Mn$1(t) {
	let n = (0, import_dist.c)(15), { deleteKeyCode: r, multiSelectionKeyCode: i } = t, { optionsStore: a, nodesStore: o, edgesStore: s } = $$1(), { deleteElements: c } = Sn$1(), l;
	n[0] === Symbol.for(`react.memo_cache_sentinel`) ? (l = { actInsideInputWithModifier: !1 }, n[0] = l) : l = n[0];
	let u = tn$1(r, l), d;
	n[1] === Symbol.for(`react.memo_cache_sentinel`) ? (d = { target: jn$1 }, n[1] = d) : d = n[1];
	let f = tn$1(i, d), p;
	n[2] !== c || n[3] !== u || n[4] !== s || n[5] !== o || n[6] !== a ? (p = () => {
		if (u) {
			let { edges: e } = s.getState(), { nodes: t } = o.getState();
			c({
				nodes: t.filter(An$1),
				edges: e.filter(An$1)
			}), a.getState().nodesSelectionActive && a.setState({ nodesSelectionActive: !1 });
		}
	}, n[2] = c, n[3] = u, n[4] = s, n[5] = o, n[6] = a, n[7] = p) : p = n[7];
	let m;
	n[8] === u ? m = n[9] : (m = [u], n[8] = u, n[9] = m), (0, react.useEffect)(p, m);
	let h;
	n[10] !== f || n[11] !== a ? (h = () => {
		a.setState({ multiSelectionActive: f });
	}, n[10] = f, n[11] = a, n[12] = h) : h = n[12];
	let g;
	n[13] === f ? g = n[14] : (g = [f], n[13] = f, n[14] = g), (0, react.useEffect)(h, g);
}
function Nn$1(t) {
	let n = (0, import_dist.c)(5), { optionsStore: r, viewportStore: i } = $$1(), a;
	n[0] !== t.current || n[1] !== r || n[2] !== i ? (a = () => {
		let e = () => {
			if (!t.current || !(t.current.checkVisibility?.() ?? !0)) return !1;
			let e = getDimensions(t.current);
			(e.height === 0 || e.width === 0) && r.getState().onError?.(`004`, errorMessages.error004()), i.setState({
				width: e.width || 500,
				height: e.height || 500
			});
		};
		if (t.current) {
			e(), window.addEventListener(`resize`, e);
			let n = new ResizeObserver(() => e());
			return n.observe(t.current), () => {
				window.removeEventListener(`resize`, e), n.disconnect();
			};
		}
	}, n[0] = t.current, n[1] = r, n[2] = i, n[3] = a) : a = n[3];
	let o;
	n[4] === Symbol.for(`react.memo_cache_sentinel`) ? (o = [], n[4] = o) : o = n[4], (0, react.useEffect)(a, o);
}
const Pn$1 = {
	position: `absolute`,
	width: `100%`,
	height: `100%`,
	top: 0,
	left: 0
};
function Fn$1(t) {
	let n = (0, import_dist.c)(35), { onPaneContextMenu: r, zoomOnScroll: i, zoomOnPinch: a, panOnScroll: o, panActivationKeyPressed: s, panOnScrollSpeed: c, panOnScrollMode: l, zoomOnDoubleClick: u, panOnDrag: d, defaultViewport: f, translateExtent: m, minZoom: h, maxZoom: g, zoomActivationKeyCode: _, preventScrolling: v, children: y, noWheelClassName: b, noPanClassName: x, onViewportChange: S, isControlledViewport: w, paneDragThreshold: T } = t, E = i === void 0 || i, D = a === void 0 || a, O = o !== void 0 && o, k = c === void 0 ? .5 : c, A = l === void 0 ? PanOnScrollMode.Free : l, j = u === void 0 || u, M = d === void 0 || d, N = v === void 0 || v, { optionsStore: P, viewportStore: F } = $$1(), I = Q$1(Ln$1), L = Tt$1(In$1), R = tn$1(_), ee = (0, react.useRef)(null), z = (0, react.useRef)(), B;
	n[0] !== f || n[1] !== g || n[2] !== h || n[3] !== m ? (B = () => ({
		minZoom: h,
		maxZoom: g,
		translateExtent: m,
		defaultViewport: f
	}), n[0] = f, n[1] = g, n[2] = h, n[3] = m, n[4] = B) : B = n[4];
	let [V] = (0, react.useState)(B);
	Nn$1(ee);
	let H;
	n[5] !== w || n[6] !== S || n[7] !== F ? (H = (e) => {
		S?.({
			x: e[0],
			y: e[1],
			zoom: e[2]
		}), w || F.setState({ transform: e });
	}, n[5] = w, n[6] = S, n[7] = F, n[8] = H) : H = n[8];
	let U = H, W, G;
	n[9] !== P || n[10] !== V || n[11] !== F ? (W = () => {
		if (ee.current) {
			z.current = XYPanZoom({
				domNode: ee.current,
				minZoom: V.minZoom,
				maxZoom: V.maxZoom,
				translateExtent: V.translateExtent,
				viewport: V.defaultViewport,
				onDraggingChange: (e) => F.setState((t) => t.paneDragging === e ? t : { paneDragging: e }),
				onPanZoomStart: (e, t) => {
					let { onViewportChangeStart: n, onMoveStart: r } = P.getState();
					r?.(e, t), n?.(t);
				},
				onPanZoom: (e, t) => {
					let { onViewportChange: n, onMove: r } = P.getState();
					r?.(e, t), n?.(t);
				},
				onPanZoomEnd: (e, t) => {
					let { onViewportChangeEnd: n, onMoveEnd: r } = P.getState();
					r?.(e, t), n?.(t);
				}
			});
			let { x: e, y: t, zoom: n } = z.current.getViewport();
			return P.setState({
				panZoom: z.current,
				domNode: ee.current.closest(`.react-flow`)
			}), F.setState({ transform: [
				e,
				t,
				n
			] }), () => {
				z.current?.destroy();
			};
		}
	}, G = [
		V,
		P,
		F
	], n[9] = P, n[10] = V, n[11] = F, n[12] = W, n[13] = G) : (W = n[12], G = n[13]), (0, react.useEffect)(W, G);
	let K, q;
	n[14] !== L || n[15] !== x || n[16] !== b || n[17] !== r || n[18] !== U || n[19] !== s || n[20] !== M || n[21] !== O || n[22] !== A || n[23] !== k || n[24] !== T || n[25] !== N || n[26] !== I || n[27] !== R || n[28] !== j || n[29] !== D || n[30] !== E ? (K = () => {
		z.current?.update({
			onPaneContextMenu: r,
			zoomOnScroll: E,
			zoomOnPinch: D,
			panOnScroll: O,
			panActivationKeyPressed: s,
			panOnScrollSpeed: k,
			panOnScrollMode: A,
			zoomOnDoubleClick: j,
			panOnDrag: M,
			zoomActivationKeyPressed: R,
			preventScrolling: N,
			noPanClassName: x,
			userSelectionActive: I,
			noWheelClassName: b,
			lib: `react`,
			onTransformChange: U,
			connectionInProgress: L,
			paneDragThreshold: T
		});
	}, q = [
		r,
		E,
		D,
		O,
		s,
		k,
		A,
		j,
		M,
		R,
		N,
		x,
		I,
		b,
		U,
		L,
		T
	], n[14] = L, n[15] = x, n[16] = b, n[17] = r, n[18] = U, n[19] = s, n[20] = M, n[21] = O, n[22] = A, n[23] = k, n[24] = T, n[25] = N, n[26] = I, n[27] = R, n[28] = j, n[29] = D, n[30] = E, n[31] = K, n[32] = q) : (K = n[31], q = n[32]), (0, react.useEffect)(K, q);
	let J;
	return n[33] === y ? J = n[34] : (J = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`div`, {
		className: `react-flow__renderer`,
		ref: ee,
		style: Pn$1,
		children: y
	}), n[33] = y, n[34] = J), J;
}
function In$1(e) {
	return e.connection.inProgress;
}
function Ln$1(e) {
	return e.userSelectionActive;
}
function Rn$1() {
	let t = (0, import_dist.c)(4), n = Q$1(Bn$1), r = Ot$1(xt$1(zn$1));
	if (!(n && r)) return null;
	let i = `translate(${r.x}px, ${r.y}px)`, a;
	return t[0] !== i || t[1] !== r.height || t[2] !== r.width ? (a = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`div`, {
		className: `react-flow__selection react-flow__container`,
		style: {
			width: r.width,
			height: r.height,
			transform: i
		}
	}), t[0] = i, t[1] = r.height, t[2] = r.width, t[3] = a) : a = t[3], a;
}
function zn$1(e) {
	return e.userSelectionRect;
}
function Bn$1(e) {
	return e.userSelectionActive;
}
const Vn$1 = (e, t, n) => {
	e.target === n.current && t?.(e);
};
function Hn$1(n) {
	let r = (0, import_dist.c)(79), { isSelecting: i, selectionKeyPressed: a, selectionMode: o, panOnDrag: s, autoPanOnSelection: c, paneDragThreshold: l, selectionOnDrag: u, onSelectionStart: d, onSelectionEnd: f, onPaneClick: p, onPaneContextMenu: m, onPaneScroll: h, onPaneMouseEnter: g, onPaneMouseMove: _, onPaneMouseLeave: v, children: b } = n, x = o === void 0 ? SelectionMode.Full : o, S = (0, react.useRef)(0), { optionsStore: C, viewportStore: w, connectionStore: T, nodesStore: E, edgesStore: D, selectionStore: O } = $$1(), k = Q$1(Yn$1), A = Q$1(Jn$1), N = Q$1(qn$1), P = Q$1(Kn$1), F = wt$1(Gn$1), I = A && (i || k), L = (0, react.useRef)(null), R = (0, react.useRef)(), ee;
	r[0] === Symbol.for(`react.memo_cache_sentinel`) ? (ee = /* @__PURE__ */ new Set(), r[0] = ee) : ee = r[0];
	let z = (0, react.useRef)(ee), B;
	r[1] === Symbol.for(`react.memo_cache_sentinel`) ? (B = /* @__PURE__ */ new Set(), r[1] = B) : B = r[1];
	let V = (0, react.useRef)(B), H = (0, react.useRef)(!1), U = (0, react.useRef)(!1), W;
	r[2] === Symbol.for(`react.memo_cache_sentinel`) ? (W = {
		x: 0,
		y: 0
	}, r[2] = W) : W = r[2];
	let G = (0, react.useRef)(W), K = (0, react.useRef)(!1), q;
	r[3] !== T || r[4] !== p || r[5] !== C ? (q = (e) => {
		if (U.current || H.current || T.getState().connection.inProgress) {
			U.current = !1, H.current = !1;
			return;
		}
		let { nodesSelectionActive: t, onClickConnectEnd: n, resetSelectedElements: r } = C.getState(), { connectionClickStartHandle: i, connection: a } = T.getState();
		if (i) {
			let t = structuredClone(a);
			delete t.inProgress, t.toPosition = t.toHandle ? t.toHandle.position : null, n?.(e.nativeEvent, t), C.getState().updateConnectionClickStart(null);
		}
		p?.(e), r(), t && C.setState({ nodesSelectionActive: !1 });
	}, r[3] = T, r[4] = p, r[5] = C, r[6] = q) : q = r[6];
	let J = q, Y;
	r[7] !== m || r[8] !== s ? (Y = (e) => {
		Array.isArray(s) && s?.includes(2) ? e.preventDefault() : m?.(e);
	}, r[7] = m, r[8] = s, r[9] = Y) : Y = r[9];
	let X = Y, te;
	r[10] === h ? te = r[11] : (te = h ? (e) => h(e) : void 0, r[10] = h, r[11] = te);
	let ne = te, re;
	r[12] === Symbol.for(`react.memo_cache_sentinel`) ? (re = (e) => {
		U.current && (e.stopPropagation(), U.current = !1);
	}, r[12] = re) : re = r[12];
	let ie = re, ae;
	r[13] !== i || r[14] !== C || r[15] !== s || r[16] !== a || r[17] !== u || r[18] !== O || r[19] !== w ? (ae = (e) => {
		if (e.pointerType === `touch` && s !== !1 && !a) return;
		let { domNode: t } = C.getState(), { transform: n } = w.getState();
		if (R.current = t?.getBoundingClientRect(), !R.current) return;
		let r = e.target === L.current;
		if (!r && e.target.closest(`.nokey`) || !i || !(u && r || a) || e.button !== 0 || !e.isPrimary) return;
		e.target?.setPointerCapture?.(e.pointerId), U.current = !1;
		let { x: o, y: c } = getEventPosition(e.nativeEvent, R.current), l = pointToRendererPoint({
			x: o,
			y: c
		}, n);
		O.setState({ userSelectionRect: {
			width: 0,
			height: 0,
			startX: l.x,
			startY: l.y,
			x: o,
			y: c
		} }), r || (e.stopPropagation(), e.preventDefault());
	}, r[13] = i, r[14] = C, r[15] = s, r[16] = a, r[17] = u, r[18] = O, r[19] = w, r[20] = ae) : ae = r[20];
	let oe = ae, ce;
	r[21] !== D || r[22] !== E || r[23] !== C || r[24] !== x || r[25] !== O || r[26] !== w ? (ce = function(e, t) {
		let { userSelectionRect: n } = O.getState();
		if (!n) return;
		let { transform: r } = w.getState(), { nodeLookup: i } = E.getState(), { edgeLookup: a, connectionLookup: o } = D.getState(), { emitNodeChanges: s, emitEdgeChanges: c, defaultEdgeOptions: l } = C.getState(), u = {
			x: n.startX,
			y: n.startY
		}, { x: d, y: f } = rendererPointToPoint(u, r), p = {
			startX: u.x,
			startY: u.y,
			x: e < d ? e : d,
			y: t < f ? t : f,
			width: Math.abs(e - d),
			height: Math.abs(t - f)
		}, m = z.current, h = V.current;
		z.current = new Set(getNodesInside(i, p, r, x === SelectionMode.Partial, !0).map(Wn$1)), V.current = /* @__PURE__ */ new Set();
		let g = l?.selectable ?? !0;
		for (let e of z.current) {
			let t = o.get(e);
			if (t) for (let { edgeId: e } of t.values()) {
				let t = a.get(e);
				t && (t.selectable ?? g) && V.current.add(e);
			}
		}
		areSetsEqual(m, z.current) || s(getSelectionChanges(i, z.current)), areSetsEqual(h, V.current) || c(getSelectionChanges(a, V.current)), O.setState({ userSelectionRect: p }), C.setState(Un$1);
	}, r[21] = D, r[22] = E, r[23] = C, r[24] = x, r[25] = O, r[26] = w, r[27] = ce) : ce = r[27];
	let le = ce, ue;
	r[28] !== c || r[29] !== P || r[30] !== le || r[31] !== N ? (ue = () => {
		if (!c || !R.current) return;
		let [e, t] = calcAutoPan(G.current, R.current, P);
		N({
			x: e,
			y: t
		}).then((e) => {
			if (!U.current || !e) {
				S.current = requestAnimationFrame(ue);
				return;
			}
			let { x: t, y: n } = G.current;
			le(t, n), S.current = requestAnimationFrame(ue);
		});
	}, r[28] = c, r[29] = P, r[30] = le, r[31] = N, r[32] = ue) : ue = r[32];
	let de;
	r[33] === Symbol.for(`react.memo_cache_sentinel`) ? (de = () => {
		cancelAnimationFrame(S.current), S.current = 0, K.current = !1;
	}, r[33] = de) : de = r[33];
	let fe = de, pe, me;
	r[34] === Symbol.for(`react.memo_cache_sentinel`) ? (pe = () => () => fe(), me = [], r[34] = pe, r[35] = me) : (pe = r[34], me = r[35]), (0, react.useEffect)(pe, me);
	let he;
	r[36] !== ue || r[37] !== le || r[38] !== d || r[39] !== C || r[40] !== l || r[41] !== a || r[42] !== O || r[43] !== w ? (he = (e) => {
		let { userSelectionRect: t } = O.getState(), { transform: n } = w.getState(), { resetSelectedElements: r } = C.getState();
		if (!R.current || !t) return;
		let { x: i, y: o } = getEventPosition(e.nativeEvent, R.current);
		G.current = {
			x: i,
			y: o
		};
		let s = rendererPointToPoint({
			x: t.startX,
			y: t.startY
		}, n);
		if (!U.current) {
			let t = a ? 0 : l;
			if (Math.hypot(i - s.x, o - s.y) <= t) return;
			r(), d?.(e);
		}
		U.current = !0, K.current || (ue(), K.current = !0), le(i, o);
	}, r[36] = ue, r[37] = le, r[38] = d, r[39] = C, r[40] = l, r[41] = a, r[42] = O, r[43] = w, r[44] = he) : he = r[44];
	let ge = he, ve;
	r[45] !== T || r[46] !== I || r[47] !== J || r[48] !== f || r[49] !== C || r[50] !== O || r[51] !== k ? (ve = (e) => {
		if (!I) e.target === L.current && T.getState().connection.inProgress && (H.current = !0);
		else if (e.button === 0) {
			if (e.target?.releasePointerCapture?.(e.pointerId), !k && e.target === L.current && O.getState().userSelectionRect && J?.(e), C.setState({ userSelectionActive: !1 }), O.setState({ userSelectionRect: null }), U.current) {
				f?.(e);
				let t = z.current.size > 0;
				C.getState().nodesSelectionActive !== t && C.setState({ nodesSelectionActive: t });
			}
			fe();
		}
	}, r[45] = T, r[46] = I, r[47] = J, r[48] = f, r[49] = C, r[50] = O, r[51] = k, r[52] = ve) : ve = r[52];
	let ye = ve, xe;
	r[53] === Symbol.for(`react.memo_cache_sentinel`) ? (xe = (e) => {
		e.target?.releasePointerCapture?.(e.pointerId), fe();
	}, r[53] = xe) : xe = r[53];
	let Se = xe, Ce;
	if (r[54] !== F || r[55] !== i || r[56] !== s) Ce = cc([`react-flow__pane`, {
		draggable: s === !0 || Array.isArray(s) && s.includes(0),
		dragging: F,
		selection: i
	}]), r[54] = F, r[55] = i, r[56] = s, r[57] = Ce;
	else Ce = r[57];
	let we;
	r[58] !== I || r[59] !== J ? (we = I ? void 0 : (e) => Vn$1(e, J, L), r[58] = I, r[59] = J, r[60] = we) : we = r[60];
	let Te;
	r[61] === X ? Te = r[62] : (Te = (e) => Vn$1(e, X, L), r[61] = X, r[62] = Te);
	let Ee;
	r[63] === ne ? Ee = r[64] : (Ee = (e) => Vn$1(e, ne, L), r[63] = ne, r[64] = Ee);
	let De = I ? void 0 : g, Oe = I ? ge : _, ke = I ? Se : void 0, Ae = I ? oe : void 0, je = I ? ie : void 0, Me;
	r[65] === Symbol.for(`react.memo_cache_sentinel`) ? (Me = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Rn$1, {}), r[65] = Me) : Me = r[65];
	let Ne;
	return r[66] !== b || r[67] !== v || r[68] !== ye || r[69] !== Ce || r[70] !== we || r[71] !== Te || r[72] !== Ee || r[73] !== De || r[74] !== Oe || r[75] !== ke || r[76] !== Ae || r[77] !== je ? (Ne = /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(`div`, {
		className: Ce,
		onClick: we,
		onContextMenu: Te,
		onWheel: Ee,
		onPointerEnter: De,
		onPointerMove: Oe,
		onPointerUp: ye,
		onPointerCancel: ke,
		onPointerDownCapture: Ae,
		onClickCapture: je,
		onPointerLeave: v,
		ref: L,
		style: Pn$1,
		children: [b, Me]
	}), r[66] = b, r[67] = v, r[68] = ye, r[69] = Ce, r[70] = we, r[71] = Te, r[72] = Ee, r[73] = De, r[74] = Oe, r[75] = ke, r[76] = Ae, r[77] = je, r[78] = Ne) : Ne = r[78], Ne;
}
function Un$1(e) {
	return e.userSelectionActive && !e.nodesSelectionActive ? e : {
		userSelectionActive: !0,
		nodesSelectionActive: !1
	};
}
function Wn$1(e) {
	return e.id;
}
function Gn$1(e) {
	return e.paneDragging;
}
function Kn$1(e) {
	return e.autoPanSpeed;
}
function qn$1(e) {
	return e.panBy;
}
function Jn$1(e) {
	return e.elementsSelectable;
}
function Yn$1(e) {
	return e.userSelectionActive;
}
function Xn$1({ id: e, optionsStore: t, nodesStore: n, unselect: r = !1, nodeRef: i }) {
	let { addSelectedNodes: a, unselectNodesAndEdges: o, multiSelectionActive: s, onError: c, nodesSelectionActive: l } = t.getState(), { nodeLookup: u } = n.getState(), d = u.get(e);
	d ? (l && t.setState({ nodesSelectionActive: !1 }), d.selected ? (r || d.selected && s) && (o({
		nodes: [d],
		edges: []
	}), requestAnimationFrame(() => i?.current?.blur())) : a([e])) : c?.(`012`, errorMessages.error012(e));
}
function Zn$1(t) {
	let n = (0, import_dist.c)(16), { nodeRef: r, disabled: i, noDragClassName: a, handleSelector: o, nodeId: s, isSelectable: c } = t, l = i !== void 0 && i, { optionsStore: u, viewportStore: d, nodesStore: f, edgesStore: p } = $$1(), [m, h] = (0, react.useState)(!1), g = (0, react.useRef)(), _, v;
	n[0] !== l || n[1] !== p || n[2] !== r || n[3] !== f || n[4] !== u || n[5] !== d ? (_ = () => {
		if (!l) return g.current = XYDrag({
			getStoreItems: () => {
				let { nodes: e, nodeLookup: t } = f.getState(), { edges: n } = p.getState(), { transform: r } = d.getState();
				return {
					...u.getState(),
					nodes: e,
					nodeLookup: t,
					edges: n,
					transform: r
				};
			},
			onNodeMouseDown: (e) => {
				Xn$1({
					id: e,
					optionsStore: u,
					nodesStore: f,
					nodeRef: r
				});
			},
			onDragStart: () => {
				h(!0);
			},
			onDragStop: () => {
				h(!1);
			}
		}), () => {
			g.current?.destroy(), g.current = void 0;
		};
	}, v = [
		l,
		u,
		d,
		f,
		p,
		r
	], n[0] = l, n[1] = p, n[2] = r, n[3] = f, n[4] = u, n[5] = d, n[6] = _, n[7] = v) : (_ = n[6], v = n[7]), (0, react.useEffect)(_, v);
	let y, x;
	return n[8] !== l || n[9] !== o || n[10] !== c || n[11] !== a || n[12] !== s || n[13] !== r ? (y = () => {
		!l && r.current && g.current && g.current.update({
			noDragClassName: a,
			handleSelector: o,
			domNode: r.current,
			isSelectable: c,
			nodeId: s
		});
	}, x = [
		a,
		o,
		l,
		c,
		r,
		s
	], n[8] = l, n[9] = o, n[10] = c, n[11] = a, n[12] = s, n[13] = r, n[14] = y, n[15] = x) : (y = n[14], x = n[15]), (0, react.useEffect)(y, x), m;
}
const Qn$1 = (e) => (t) => t.selected && (t.draggable || e && t.draggable === void 0);
function $n$1() {
	let t = (0, import_dist.c)(3), { optionsStore: n, nodesStore: r } = $$1(), i;
	return t[0] !== r || t[1] !== n ? (i = (e) => {
		let { nodeExtent: t, snapToGrid: i, snapGrid: a, nodesDraggable: o, onError: s, updateNodePositions: c, nodeOrigin: l } = n.getState(), { nodeLookup: u } = r.getState(), d = /* @__PURE__ */ new Map(), f = Qn$1(o), p = i ? a[0] : 5, m = i ? a[1] : 5, h = e.direction.x * p * e.factor, g = e.direction.y * m * e.factor;
		for (let [, e] of u) {
			if (!f(e)) continue;
			let n = {
				x: e.internals.positionAbsolute.x + h,
				y: e.internals.positionAbsolute.y + g
			};
			i && (n = snapPosition(n, a));
			let { position: r, positionAbsolute: o } = calculateNodePosition({
				nodeId: e.id,
				nextPosition: n,
				nodeLookup: u,
				nodeExtent: t,
				nodeOrigin: l,
				onError: s
			});
			e.position = r, e.internals.positionAbsolute = o, d.set(e.id, e);
		}
		c(d);
	}, t[0] = r, t[1] = n, t[2] = i) : i = t[2], i;
}
const er$1 = (0, react.createContext)(null), tr$1 = er$1.Provider;
er$1.Consumer;
const nr$1 = () => (0, react.useContext)(er$1), rr$1 = (0, react.createContext)(null);
function ir$1(t) {
	let n = (0, import_dist.c)(3), { children: r } = t, i = Q$1(xt$1(ar$1)), a;
	return n[0] !== r || n[1] !== i ? (a = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(rr$1.Provider, {
		value: i,
		children: r
	}), n[0] = r, n[1] = i, n[2] = a) : a = n[2], a;
}
function ar$1(e) {
	return {
		connectOnClick: e.connectOnClick,
		noPanClassName: e.noPanClassName,
		rfId: e.rfId,
		connectionMode: e.connectionMode
	};
}
function or$1() {
	let e = (0, react.useContext)(rr$1);
	if (!e) throw Error(`useHandleConfig must be used within a HandleConfigProvider`);
	return e;
}
function sr$1(t) {
	let n = (0, import_dist.c)(2), r;
	return n[0] === t ? r = n[1] : (r = (e) => {
		let { connection: n } = e;
		return t ? t(n) : n;
	}, n[0] = t, n[1] = r), Tt$1(xt$1(r));
}
function cr$1(t) {
	let n = (0, import_dist.c)(5), { optionsStore: r, connectionStore: i } = $$1(), a;
	n[0] !== t || n[1] !== r ? (a = (e) => r.getState().pubSub.subscribeToConnectionForHandle(t, e), n[0] = t, n[1] = r, n[2] = a) : a = n[2];
	let o = a, s;
	n[3] === i ? s = n[4] : (s = () => i.getState(), n[3] = i, n[4] = s);
	let c = s;
	return (0, react.useSyncExternalStore)(o, c, c);
}
const lr$1 = {
	connectingFrom: !1,
	connectingTo: !1,
	clickConnecting: !1,
	isPossibleEndHandle: !0,
	connectionInProgress: !1,
	clickConnectionInProgress: !1,
	valid: !1
}, ur$1 = (e, t, n, r, i) => {
	let { connectionClickStartHandle: o, connection: s } = e, { fromHandle: c, toHandle: l, isValid: u } = s;
	if (!c && !o) return lr$1;
	let d = l?.nodeId === t && l?.id === n && l?.type === r;
	return {
		connectingFrom: c?.nodeId === t && c?.id === n && c?.type === r,
		connectingTo: d,
		clickConnecting: o?.nodeId === t && o?.id === n && o?.type === r,
		isPossibleEndHandle: i === ConnectionMode.Strict ? c?.type !== r : t !== c?.nodeId || n !== c?.id,
		connectionInProgress: s.inProgress,
		clickConnectionInProgress: !!o,
		valid: d && u
	};
};
function dr$1(n, r) {
	let i = (0, import_dist.c)(85), a, o, s, c, l, u, d, f, p, m, g, _, v;
	i[0] === n ? (a = i[1], o = i[2], s = i[3], c = i[4], l = i[5], u = i[6], d = i[7], f = i[8], p = i[9], m = i[10], g = i[11], _ = i[12], v = i[13]) : ({type: p, position: m, isValidConnection: c, isConnectable: g, isConnectableStart: _, isConnectableEnd: v, id: s, onConnect: l, children: a, className: o, onMouseDown: u, onTouchStart: d, ...f} = n, i[0] = n, i[1] = a, i[2] = o, i[3] = s, i[4] = c, i[5] = l, i[6] = u, i[7] = d, i[8] = f, i[9] = p, i[10] = m, i[11] = g, i[12] = _, i[13] = v);
	let y = p === void 0 ? `source` : p, b = m === void 0 ? Position.Top : m, S = g === void 0 || g, C = _ === void 0 || _, w = v === void 0 || v, T = s || null, E = y === `target`, { optionsStore: D, viewportStore: O, connectionStore: k, nodesStore: A, edgesStore: j } = $$1(), { connectOnClick: M, noPanClassName: N, rfId: P, connectionMode: F } = or$1(), I = nr$1();
	I || D.getState().onError?.(`010`, errorMessages.error010());
	let L = I || ``, R;
	i[14] !== T || i[15] !== L || i[16] !== y ? (R = {
		nodeId: L,
		type: y,
		id: T
	}, i[14] = T, i[15] = L, i[16] = y, i[17] = R) : R = i[17];
	let ee = cr$1(R), B, V, H, U, W, G, K;
	if (i[18] !== o || i[19] !== ee || i[20] !== F || i[21] !== k || i[22] !== j || i[23] !== T || i[24] !== S || i[25] !== w || i[26] !== C || i[27] !== E || i[28] !== c || i[29] !== N || i[30] !== I || i[31] !== A || i[32] !== l || i[33] !== u || i[34] !== d || i[35] !== D || i[36] !== b || i[37] !== P || i[38] !== y || i[39] !== O) {
		let e = ur$1(ee, I, T, y, F), n;
		i[47] !== j || i[48] !== l || i[49] !== D ? (n = (e) => {
			let { defaultEdgeOptions: t, onConnect: n, hasDefaultEdges: r } = D.getState(), i = {
				...t,
				...e
			};
			if (r) {
				let { edges: e } = j.getState(), { setEdges: t, onError: n } = D.getState();
				t(ln$1(i, e, { onError: n }));
			}
			n?.(i), l?.(i);
		}, i[47] = j, i[48] = l, i[49] = D, i[50] = n) : n = i[50];
		let r = n, a;
		i[51] !== k || i[52] !== T || i[53] !== C || i[54] !== E || i[55] !== c || i[56] !== I || i[57] !== A || i[58] !== r || i[59] !== u || i[60] !== d || i[61] !== D || i[62] !== O ? (a = (e) => {
			if (!I) return;
			let t = isMouseEvent(e.nativeEvent);
			if (C && (t && e.button === 0 || !t)) {
				let t = D.getState();
				XYHandle.onPointerDown(e.nativeEvent, {
					handleDomNode: e.currentTarget,
					autoPanOnConnect: t.autoPanOnConnect,
					connectionMode: t.connectionMode,
					connectionRadius: t.connectionRadius,
					domNode: t.domNode,
					nodeLookup: A.getState().nodeLookup,
					lib: `react`,
					isTarget: E,
					handleId: T,
					nodeId: I,
					flowId: t.rfId,
					panBy: t.panBy,
					cancelConnection: t.cancelConnection,
					onConnectStart: t.onConnectStart,
					onConnectEnd: (...e) => {
						let t = e;
						return D.getState().onConnectEnd?.(...t);
					},
					updateConnection: t.updateConnection,
					onConnect: r,
					isValidConnection: c || ((...e) => {
						let t = e;
						return D.getState().isValidConnection?.(...t) ?? !0;
					}),
					getTransform: () => O.getState().transform,
					getFromHandle: () => k.getState().connection.fromHandle,
					autoPanSpeed: t.autoPanSpeed,
					dragThreshold: t.connectionDragThreshold
				});
			}
			t ? u?.(e) : d?.(e);
		}, i[51] = k, i[52] = T, i[53] = C, i[54] = E, i[55] = c, i[56] = I, i[57] = A, i[58] = r, i[59] = u, i[60] = d, i[61] = D, i[62] = O, i[63] = a) : a = i[63], V = a;
		let s;
		i[64] !== k || i[65] !== T || i[66] !== C || i[67] !== c || i[68] !== I || i[69] !== A || i[70] !== r || i[71] !== D || i[72] !== y ? (s = (e) => {
			let { onClickConnectStart: t, onClickConnectEnd: n, updateConnectionClickStart: i, connectionMode: a, isValidConnection: o, rfId: s } = D.getState(), { connectionClickStartHandle: l, connection: u } = k.getState(), { nodeLookup: d } = A.getState();
			if (!I || !l && !C) return;
			if (!l) {
				t?.(e.nativeEvent, {
					nodeId: I,
					handleId: T,
					handleType: y
				}), i({
					nodeId: I,
					type: y,
					id: T
				});
				return;
			}
			let f = getHostForElement(e.target), p = c || o, { connection: m, isValid: h } = XYHandle.isValid(e.nativeEvent, {
				handle: {
					nodeId: I,
					id: T,
					type: y
				},
				connectionMode: a,
				fromNodeId: l.nodeId,
				fromHandleId: l.id || null,
				fromType: l.type,
				isValidConnection: p,
				flowId: s,
				doc: f,
				lib: `react`,
				nodeLookup: d
			});
			h && m && r(m);
			let g = structuredClone(u);
			delete g.inProgress, g.toPosition = g.toHandle ? g.toHandle.position : null, n?.(e, g), i(null);
		}, i[64] = k, i[65] = T, i[66] = C, i[67] = c, i[68] = I, i[69] = A, i[70] = r, i[71] = D, i[72] = y, i[73] = s) : s = i[73], B = s, G = T, K = I, H = b, U = `${P}-${I}-${T}-${y}`, W = cc([
			`react-flow__handle`,
			`react-flow__handle-${b}`,
			`nodrag`,
			N,
			o,
			{
				source: !E,
				target: E,
				connectable: S,
				connectablestart: C,
				connectableend: w,
				clickconnecting: e.clickConnecting,
				connectingfrom: e.connectingFrom,
				connectingto: e.connectingTo,
				valid: e.valid,
				connectionindicator: S && (!e.connectionInProgress || e.isPossibleEndHandle) && (e.connectionInProgress || e.clickConnecting ? w : C)
			}
		]), i[18] = o, i[19] = ee, i[20] = F, i[21] = k, i[22] = j, i[23] = T, i[24] = S, i[25] = w, i[26] = C, i[27] = E, i[28] = c, i[29] = N, i[30] = I, i[31] = A, i[32] = l, i[33] = u, i[34] = d, i[35] = D, i[36] = b, i[37] = P, i[38] = y, i[39] = O, i[40] = B, i[41] = V, i[42] = H, i[43] = U, i[44] = W, i[45] = G, i[46] = K;
	} else B = i[40], V = i[41], H = i[42], U = i[43], W = i[44], G = i[45], K = i[46];
	let q = M ? B : void 0, J;
	return i[74] !== a || i[75] !== V || i[76] !== r || i[77] !== f || i[78] !== H || i[79] !== U || i[80] !== W || i[81] !== q || i[82] !== G || i[83] !== K ? (J = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`div`, {
		"data-handleid": G,
		"data-nodeid": K,
		"data-handlepos": H,
		"data-id": U,
		className: W,
		onMouseDown: V,
		onTouchStart: V,
		onClick: q,
		ref: r,
		...f,
		children: a
	}), i[74] = a, i[75] = V, i[76] = r, i[77] = f, i[78] = H, i[79] = U, i[80] = W, i[81] = q, i[82] = G, i[83] = K, i[84] = J) : J = i[84], J;
}
const fr$1 = (0, react.memo)(pn$1(dr$1));
function pr$1(t) {
	let n = (0, import_dist.c)(6), { data: r, isConnectable: i, sourcePosition: a } = t, o = a === void 0 ? Position.Bottom : a, s = r?.label, c;
	n[0] !== i || n[1] !== o ? (c = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(fr$1, {
		type: `source`,
		position: o,
		isConnectable: i
	}), n[0] = i, n[1] = o, n[2] = c) : c = n[2];
	let l;
	return n[3] !== s || n[4] !== c ? (l = /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [s, c] }), n[3] = s, n[4] = c, n[5] = l) : l = n[5], l;
}
function mr$1(t) {
	let n = (0, import_dist.c)(10), { data: r, isConnectable: i, targetPosition: a, sourcePosition: o } = t, s = a === void 0 ? Position.Top : a, c = o === void 0 ? Position.Bottom : o, l;
	n[0] !== i || n[1] !== s ? (l = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(fr$1, {
		type: `target`,
		position: s,
		isConnectable: i
	}), n[0] = i, n[1] = s, n[2] = l) : l = n[2];
	let u = r?.label, d;
	n[3] !== i || n[4] !== c ? (d = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(fr$1, {
		type: `source`,
		position: c,
		isConnectable: i
	}), n[3] = i, n[4] = c, n[5] = d) : d = n[5];
	let f;
	return n[6] !== l || n[7] !== u || n[8] !== d ? (f = /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
		l,
		u,
		d
	] }), n[6] = l, n[7] = u, n[8] = d, n[9] = f) : f = n[9], f;
}
function hr$1() {
	return null;
}
function gr$1(t) {
	let n = (0, import_dist.c)(6), { data: r, isConnectable: i, targetPosition: a } = t, o = a === void 0 ? Position.Top : a, s;
	n[0] !== i || n[1] !== o ? (s = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(fr$1, {
		type: `target`,
		position: o,
		isConnectable: i
	}), n[0] = i, n[1] = o, n[2] = s) : s = n[2];
	let c = r?.label, l;
	return n[3] !== s || n[4] !== c ? (l = /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [s, c] }), n[3] = s, n[4] = c, n[5] = l) : l = n[5], l;
}
const _r = {
	ArrowUp: {
		x: 0,
		y: -1
	},
	ArrowDown: {
		x: 0,
		y: 1
	},
	ArrowLeft: {
		x: -1,
		y: 0
	},
	ArrowRight: {
		x: 1,
		y: 0
	}
}, vr$1 = {
	input: pr$1,
	default: mr$1,
	output: gr$1,
	group: hr$1
};
function yr$1(e) {
	return e.internals.handleBounds === void 0 ? {
		width: e.width ?? e.initialWidth ?? e.style?.width,
		height: e.height ?? e.initialHeight ?? e.style?.height
	} : {
		width: e.width ?? e.style?.width,
		height: e.height ?? e.style?.height
	};
}
const br$1 = (e) => {
	let { width: t, height: n, x: r, y: i } = getInternalNodesBounds(e.nodeLookup, { filter: (e) => !!e.selected });
	return {
		width: isNumeric(t) ? t : null,
		height: isNumeric(n) ? n : null,
		x: r,
		y: i
	};
};
function xr(n) {
	let r = (0, import_dist.c)(26), { onSelectionContextMenu: i, noPanClassName: a, disableKeyboardA11y: o } = n, { nodesStore: s } = $$1(), { width: c, height: l, x: u, y: d } = Et$1(xt$1(br$1)), f = Q$1(Cr), { transform: p } = wt$1(), m = `translate(${p[0]}px,${p[1]}px) scale(${p[2]}) translate(${u}px,${d}px)`, h = $n$1(), g = (0, react.useRef)(null), _, v;
	r[0] === o ? (_ = r[1], v = r[2]) : (_ = () => {
		o || g.current?.focus({ preventScroll: !0 });
	}, v = [o], r[0] = o, r[1] = _, r[2] = v), (0, react.useEffect)(_, v);
	let y = !f && c !== null && l !== null, b = !y, x;
	if (r[3] === b ? x = r[4] : (x = {
		nodeRef: g,
		disabled: b
	}, r[3] = b, r[4] = x), Zn$1(x), !y) return null;
	let S;
	r[5] !== s || r[6] !== i ? (S = i ? (e) => {
		i(e, s.getState().nodes.filter(Sr));
	} : void 0, r[5] = s, r[6] = i, r[7] = S) : S = r[7];
	let C = S, w;
	r[8] === h ? w = r[9] : (w = (e) => {
		Object.prototype.hasOwnProperty.call(_r, e.key) && (e.preventDefault(), h({
			direction: _r[e.key],
			factor: e.shiftKey ? 4 : 1
		}));
	}, r[8] = h, r[9] = w);
	let T = w, E;
	r[10] === a ? E = r[11] : (E = cc([
		`react-flow__nodesselection`,
		`react-flow__container`,
		a
	]), r[10] = a, r[11] = E);
	let D;
	r[12] === m ? D = r[13] : (D = { transform: m }, r[12] = m, r[13] = D);
	let O = o ? void 0 : -1, k = o ? void 0 : T, A;
	r[14] !== l || r[15] !== c ? (A = {
		width: c,
		height: l
	}, r[14] = l, r[15] = c, r[16] = A) : A = r[16];
	let j;
	r[17] !== C || r[18] !== k || r[19] !== A || r[20] !== O ? (j = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`div`, {
		ref: g,
		className: `react-flow__nodesselection-rect`,
		onContextMenu: C,
		tabIndex: O,
		onKeyDown: k,
		style: A
	}), r[17] = C, r[18] = k, r[19] = A, r[20] = O, r[21] = j) : j = r[21];
	let M;
	return r[22] !== j || r[23] !== E || r[24] !== D ? (M = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`div`, {
		className: E,
		style: D,
		children: j
	}), r[22] = j, r[23] = E, r[24] = D, r[25] = M) : M = r[25], M;
}
function Sr(e) {
	return e.selected;
}
function Cr(e) {
	return e.userSelectionActive;
}
const wr$1 = typeof window < `u` ? window : void 0;
function Tr(t) {
	let n = (0, import_dist.c)(54), { children: r, onPaneClick: i, onPaneMouseEnter: a, onPaneMouseMove: o, onPaneMouseLeave: s, onPaneContextMenu: c, onPaneScroll: l, paneDragThreshold: u, deleteKeyCode: d, selectionKeyCode: f, selectionOnDrag: p, selectionMode: m, onSelectionStart: h, onSelectionEnd: g, multiSelectionKeyCode: _, panActivationKeyCode: v, zoomActivationKeyCode: y, elementsSelectable: b, zoomOnScroll: x, zoomOnPinch: S, panOnScroll: C, panOnScrollSpeed: w, panOnScrollMode: T, zoomOnDoubleClick: E, panOnDrag: D, autoPanOnSelection: O, defaultViewport: k, translateExtent: A, minZoom: j, maxZoom: M, preventScrolling: N, onSelectionContextMenu: P, noWheelClassName: F, noPanClassName: I, disableKeyboardA11y: L, onViewportChange: R, isControlledViewport: ee } = t, z = Q$1(Dr), B = Q$1(Er$1), V;
	n[0] === Symbol.for(`react.memo_cache_sentinel`) ? (V = { target: wr$1 }, n[0] = V) : V = n[0];
	let H = tn$1(f, V), U;
	n[1] === Symbol.for(`react.memo_cache_sentinel`) ? (U = { target: wr$1 }, n[1] = U) : U = n[1];
	let W = tn$1(v, U), G = W || D, K = W || C, q;
	n[2] !== G || n[3] !== p ? (q = p && !isLeftClickPan(G ?? !0), n[2] = G, n[3] = p, n[4] = q) : q = n[4];
	let J = q, Y = H || B || J, X;
	n[5] !== d || n[6] !== _ ? (X = {
		deleteKeyCode: d,
		multiSelectionKeyCode: _
	}, n[5] = d, n[6] = _, n[7] = X) : X = n[7], Mn$1(X);
	let te = !H && G, ne = !!Y, re;
	n[8] !== L || n[9] !== I || n[10] !== z || n[11] !== P ? (re = z && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(xr, {
		onSelectionContextMenu: P,
		noPanClassName: I,
		disableKeyboardA11y: L
	}), n[8] = L, n[9] = I, n[10] = z, n[11] = P, n[12] = re) : re = n[12];
	let ie;
	n[13] !== J || n[14] !== O || n[15] !== r || n[16] !== i || n[17] !== c || n[18] !== a || n[19] !== s || n[20] !== o || n[21] !== l || n[22] !== g || n[23] !== h || n[24] !== G || n[25] !== u || n[26] !== H || n[27] !== m || n[28] !== ne || n[29] !== re ? (ie = /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Hn$1, {
		onSelectionStart: h,
		onSelectionEnd: g,
		onPaneClick: i,
		onPaneMouseEnter: a,
		onPaneMouseMove: o,
		onPaneMouseLeave: s,
		onPaneContextMenu: c,
		onPaneScroll: l,
		panOnDrag: G,
		autoPanOnSelection: O,
		isSelecting: ne,
		selectionMode: m,
		selectionKeyPressed: H,
		paneDragThreshold: u,
		selectionOnDrag: J,
		children: [r, re]
	}), n[13] = J, n[14] = O, n[15] = r, n[16] = i, n[17] = c, n[18] = a, n[19] = s, n[20] = o, n[21] = l, n[22] = g, n[23] = h, n[24] = G, n[25] = u, n[26] = H, n[27] = m, n[28] = ne, n[29] = re, n[30] = ie) : ie = n[30];
	let ae;
	return n[31] !== k || n[32] !== b || n[33] !== ee || n[34] !== M || n[35] !== j || n[36] !== I || n[37] !== F || n[38] !== c || n[39] !== R || n[40] !== W || n[41] !== K || n[42] !== T || n[43] !== w || n[44] !== u || n[45] !== N || n[46] !== te || n[47] !== ie || n[48] !== A || n[49] !== y || n[50] !== E || n[51] !== S || n[52] !== x ? (ae = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Fn$1, {
		onPaneContextMenu: c,
		elementsSelectable: b,
		zoomOnScroll: x,
		zoomOnPinch: S,
		panOnScroll: K,
		panActivationKeyPressed: W,
		panOnScrollSpeed: w,
		panOnScrollMode: T,
		zoomOnDoubleClick: E,
		panOnDrag: te,
		defaultViewport: k,
		translateExtent: A,
		minZoom: j,
		maxZoom: M,
		zoomActivationKeyCode: y,
		preventScrolling: N,
		noWheelClassName: F,
		noPanClassName: I,
		onViewportChange: R,
		isControlledViewport: ee,
		paneDragThreshold: u,
		children: ie
	}), n[31] = k, n[32] = b, n[33] = ee, n[34] = M, n[35] = j, n[36] = I, n[37] = F, n[38] = c, n[39] = R, n[40] = W, n[41] = K, n[42] = T, n[43] = w, n[44] = u, n[45] = N, n[46] = te, n[47] = ie, n[48] = A, n[49] = y, n[50] = E, n[51] = S, n[52] = x, n[53] = ae) : ae = n[53], ae;
}
function Er$1(e) {
	return e.userSelectionActive;
}
function Dr(e) {
	return e.nodesSelectionActive;
}
Tr.displayName = `FlowRenderer`;
const Or = Tr, kr = (e, t) => (n) => e ? getNodesInside(n.nodeLookup, {
	x: 0,
	y: 0,
	width: t.width,
	height: t.height
}, t.transform, !0).map((e) => e.id) : Array.from(n.nodeLookup.keys());
function Ar(t) {
	let n = (0, import_dist.c)(5), r;
	n[0] === t ? r = n[1] : (r = (e) => t ? e : void 0, n[0] = t, n[1] = r);
	let i = wt$1(r), a;
	return n[2] !== t || n[3] !== i ? (a = kr(t, i), n[2] = t, n[3] = i, n[4] = a) : a = n[4], Et$1(xt$1(a));
}
function jr() {
	let t = (0, import_dist.c)(5), { optionsStore: n } = $$1(), r;
	t[0] === n ? r = t[1] : (r = () => typeof ResizeObserver > `u` ? null : new ResizeObserver((e) => {
		let t = /* @__PURE__ */ new Map();
		e.forEach((e) => {
			let n = e.target.getAttribute(`data-id`);
			t.set(n, {
				id: n,
				nodeElement: e.target,
				force: !0
			});
		}), n.getState().updateNodeInternals(t);
	}), t[0] = n, t[1] = r);
	let [i] = (0, react.useState)(r), a, o;
	return t[2] === i ? (a = t[3], o = t[4]) : (a = () => () => {
		i?.disconnect();
	}, o = [i], t[2] = i, t[3] = a, t[4] = o), (0, react.useEffect)(a, o), i;
}
function Pr(t) {
	let n = (0, import_dist.c)(6), { optionsStore: r, nodesStore: i } = $$1(), a;
	n[0] !== t || n[1] !== r ? (a = (e) => r.getState().pubSub.subscribeToNode(t, e), n[0] = t, n[1] = r, n[2] = a) : a = n[2];
	let o = a, s;
	n[3] !== t || n[4] !== i ? (s = () => i.getState().nodeLookup.get(t), n[3] = t, n[4] = i, n[5] = s) : s = n[5];
	let c = s;
	return (0, react.useSyncExternalStore)(o, c, c);
}
function Lr$1(t) {
	let n = (0, import_dist.c)(23), { node: r, nodeType: i, hasDimensions: a, resizeObserver: o } = t, { optionsStore: s } = $$1(), c = (0, react.useRef)(null), l = (0, react.useRef)(null), u = (0, react.useRef)(r.sourcePosition), d = (0, react.useRef)(r.targetPosition), f = (0, react.useRef)(i), p = a && !!r.internals.handleBounds, m;
	n[0] !== p || n[1] !== r.hidden || n[2] !== o ? (m = () => {
		!c.current || r.hidden || p && l.current === c.current || (l.current && o?.unobserve(l.current), o?.observe(c.current), l.current = c.current);
	}, n[0] = p, n[1] = r.hidden, n[2] = o, n[3] = m) : m = n[3];
	let h;
	n[4] !== p || n[5] !== r.hidden || n[6] !== r.measured.height || n[7] !== r.measured.width ? (h = [
		p,
		r.hidden,
		r.measured.width,
		r.measured.height
	], n[4] = p, n[5] = r.hidden, n[6] = r.measured.height, n[7] = r.measured.width, n[8] = h) : h = n[8], (0, react.useEffect)(m, h);
	let g;
	n[9] === o ? g = n[10] : (g = () => () => {
		l.current && (o?.unobserve(l.current), l.current = null);
	}, n[9] = o, n[10] = g);
	let _;
	n[11] === Symbol.for(`react.memo_cache_sentinel`) ? (_ = [], n[11] = _) : _ = n[11], (0, react.useEffect)(g, _);
	let v;
	n[12] !== r.id || n[13] !== r.sourcePosition || n[14] !== r.targetPosition || n[15] !== i || n[16] !== s ? (v = () => {
		if (c.current) {
			let e = f.current !== i, t = u.current !== r.sourcePosition, n = d.current !== r.targetPosition;
			(e || t || n) && (f.current = i, u.current = r.sourcePosition, d.current = r.targetPosition, s.getState().updateNodeInternals(/* @__PURE__ */ new Map([[r.id, {
				id: r.id,
				nodeElement: c.current,
				force: !0
			}]])));
		}
	}, n[12] = r.id, n[13] = r.sourcePosition, n[14] = r.targetPosition, n[15] = i, n[16] = s, n[17] = v) : v = n[17];
	let y;
	return n[18] !== r.id || n[19] !== r.sourcePosition || n[20] !== r.targetPosition || n[21] !== i ? (y = [
		r.id,
		i,
		r.sourcePosition,
		r.targetPosition
	], n[18] = r.id, n[19] = r.sourcePosition, n[20] = r.targetPosition, n[21] = i, n[22] = y) : y = n[22], (0, react.useEffect)(v, y), c;
}
function Rr(n) {
	let r = (0, import_dist.c)(119), { id: i, onClick: a, onMouseEnter: o, onMouseMove: s, onMouseLeave: c, onContextMenu: l, onDoubleClick: u, nodesDraggable: d, elementsSelectable: f, nodesConnectable: p, nodesFocusable: m, resizeObserver: h, noDragClassName: g, noPanClassName: _, disableKeyboardA11y: v, rfId: y, nodeTypes: b, onError: x } = n, S = Pr(i), { internals: C } = S, w = S.type || `default`, T = b?.[w] || vr$1[w];
	T === void 0 && (x?.(`003`, errorMessages.error003(w)), w = `default`, T = b?.default || vr$1.default);
	let E = !!(S.draggable || d && S.draggable === void 0), D = !!(S.selectable || f && S.selectable === void 0), O = !!(S.connectable || p && S.connectable === void 0), k = !!(S.focusable || m && S.focusable === void 0), { optionsStore: A, viewportStore: j, nodesStore: M } = $$1(), N;
	r[0] === S ? N = r[1] : (N = nodeHasDimensions(S), r[0] = S, r[1] = N);
	let P = N, F;
	r[2] !== P || r[3] !== S || r[4] !== w || r[5] !== h ? (F = {
		node: S,
		nodeType: w,
		hasDimensions: P,
		resizeObserver: h
	}, r[2] = P, r[3] = S, r[4] = w, r[5] = h, r[6] = F) : F = r[6];
	let I = Lr$1(F), L = S.hidden || !E, R;
	r[7] !== i || r[8] !== D || r[9] !== g || r[10] !== S.dragHandle || r[11] !== I || r[12] !== L ? (R = {
		nodeRef: I,
		disabled: L,
		noDragClassName: g,
		handleSelector: S.dragHandle,
		nodeId: i,
		isSelectable: D
	}, r[7] = i, r[8] = D, r[9] = g, r[10] = S.dragHandle, r[11] = I, r[12] = L, r[13] = R) : R = r[13];
	let B = Zn$1(R), V = $n$1();
	if (S.hidden) return null;
	let H;
	r[14] === S ? H = r[15] : (H = getNodeDimensions(S), r[14] = S, r[15] = H);
	let U = H, W;
	r[16] === S ? W = r[17] : (W = yr$1(S), r[16] = S, r[17] = W);
	let G = W, K = D || E || a || o || s || c, q;
	r[18] !== C.userNode || r[19] !== o ? (q = o ? (e) => o(e, { ...C.userNode }) : void 0, r[18] = C.userNode, r[19] = o, r[20] = q) : q = r[20];
	let J = q, Y;
	r[21] !== C.userNode || r[22] !== s ? (Y = s ? (e) => s(e, { ...C.userNode }) : void 0, r[21] = C.userNode, r[22] = s, r[23] = Y) : Y = r[23];
	let X = Y, te;
	r[24] !== C.userNode || r[25] !== c ? (te = c ? (e) => c(e, { ...C.userNode }) : void 0, r[24] = C.userNode, r[25] = c, r[26] = te) : te = r[26];
	let ne = te, re;
	r[27] !== C.userNode || r[28] !== l ? (re = l ? (e) => l(e, { ...C.userNode }) : void 0, r[27] = C.userNode, r[28] = l, r[29] = re) : re = r[29];
	let ie = re, ae;
	r[30] !== C.userNode || r[31] !== u ? (ae = u ? (e) => u(e, { ...C.userNode }) : void 0, r[30] = C.userNode, r[31] = u, r[32] = ae) : ae = r[32];
	let oe = ae, se;
	r[33] !== i || r[34] !== C.userNode || r[35] !== E || r[36] !== D || r[37] !== I || r[38] !== M || r[39] !== a || r[40] !== A ? (se = (e) => {
		let { selectNodesOnDrag: t, nodeDragThreshold: n } = A.getState();
		D && (!t || !E || n > 0) && Xn$1({
			id: i,
			optionsStore: A,
			nodesStore: M,
			nodeRef: I
		}), a && a(e, { ...C.userNode });
	}, r[33] = i, r[34] = C.userNode, r[35] = E, r[36] = D, r[37] = I, r[38] = M, r[39] = a, r[40] = A, r[41] = se) : se = r[41];
	let ce = se, le;
	r[42] !== v || r[43] !== i || r[44] !== C.positionAbsolute || r[45] !== E || r[46] !== D || r[47] !== V || r[48] !== S.selected || r[49] !== I || r[50] !== M || r[51] !== A ? (le = (e) => {
		if (!(isInputDOMNode(e.nativeEvent) || v)) {
			if (elementSelectionKeys.includes(e.key) && D) Xn$1({
				id: i,
				optionsStore: A,
				nodesStore: M,
				unselect: e.key === `Escape`,
				nodeRef: I
			});
			else if (E && S.selected && Object.prototype.hasOwnProperty.call(_r, e.key)) {
				e.preventDefault(), V({
					direction: _r[e.key],
					factor: e.shiftKey ? 4 : 1
				});
				let { ariaLabelConfig: t } = A.getState(), { nodeLookup: n } = M.getState(), r = n.get(i)?.internals.positionAbsolute ?? C.positionAbsolute;
				A.setState({ ariaLiveMessage: t[`node.a11yDescription.ariaLiveMessage`]({
					direction: e.key.replace(`Arrow`, ``).toLowerCase(),
					x: ~~r.x,
					y: ~~r.y
				}) });
			}
		}
	}, r[42] = v, r[43] = i, r[44] = C.positionAbsolute, r[45] = E, r[46] = D, r[47] = V, r[48] = S.selected, r[49] = I, r[50] = M, r[51] = A, r[52] = le) : le = r[52];
	let ue = le, de;
	r[53] !== v || r[54] !== i || r[55] !== S || r[56] !== U || r[57] !== I || r[58] !== A || r[59] !== j ? (de = () => {
		if (v || !I.current?.matches(`:focus-visible`)) return;
		let { transform: e, width: t, height: n } = j.getState(), { autoPanOnNodeFocus: r, setCenter: a } = A.getState();
		r && (getNodesInside(/* @__PURE__ */ new Map([[i, S]]), {
			x: 0,
			y: 0,
			width: t,
			height: n
		}, e, !0).length > 0 || a(S.position.x + U.width / 2, S.position.y + U.height / 2, { zoom: e[2] }));
	}, r[53] = v, r[54] = i, r[55] = S, r[56] = U, r[57] = I, r[58] = A, r[59] = j, r[60] = de) : de = r[60];
	let fe = de, me = `react-flow__node-${w}`, he;
	r[61] !== B || r[62] !== C.isParent || r[63] !== E || r[64] !== D || r[65] !== _ || r[66] !== S.className || r[67] !== S.selected || r[68] !== me ? (he = cc([
		`react-flow__node`,
		me,
		{ [_]: E },
		S.className,
		{
			selected: S.selected,
			selectable: D,
			parent: C.isParent,
			draggable: E,
			dragging: B
		}
	]), r[61] = B, r[62] = C.isParent, r[63] = E, r[64] = D, r[65] = _, r[66] = S.className, r[67] = S.selected, r[68] = me, r[69] = he) : he = r[69];
	let ge = `translate(${C.positionAbsolute.x}px,${C.positionAbsolute.y}px)`, ve = K ? `all` : `none`, ye = P ? `visible` : `hidden`, be;
	r[70] !== G || r[71] !== C.z || r[72] !== S.style || r[73] !== ge || r[74] !== ve || r[75] !== ye ? (be = {
		zIndex: C.z,
		transform: ge,
		pointerEvents: ve,
		visibility: ye,
		...S.style,
		...G
	}, r[70] = G, r[71] = C.z, r[72] = S.style, r[73] = ge, r[74] = ve, r[75] = ye, r[76] = be) : be = r[76];
	let xe = `rf__node-${i}`, Se = k ? ue : void 0, Ce = k ? 0 : void 0, we = k ? fe : void 0, Te = S.ariaRole ?? (k ? `group` : void 0), Ee = v ? void 0 : `${Mt$1}-${y}`, De = S.selected ?? !1, Oe = S.deletable ?? !0, ke;
	r[77] !== T || r[78] !== B || r[79] !== i || r[80] !== C.positionAbsolute.x || r[81] !== C.positionAbsolute.y || r[82] !== C.z || r[83] !== O || r[84] !== E || r[85] !== D || r[86] !== S.data || r[87] !== S.dragHandle || r[88] !== S.parentId || r[89] !== S.sourcePosition || r[90] !== S.targetPosition || r[91] !== U || r[92] !== w || r[93] !== De || r[94] !== Oe ? (ke = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(T, {
		id: i,
		data: S.data,
		type: w,
		positionAbsoluteX: C.positionAbsolute.x,
		positionAbsoluteY: C.positionAbsolute.y,
		selected: De,
		selectable: D,
		draggable: E,
		deletable: Oe,
		isConnectable: O,
		sourcePosition: S.sourcePosition,
		targetPosition: S.targetPosition,
		dragging: B,
		dragHandle: S.dragHandle,
		zIndex: C.z,
		parentId: S.parentId,
		...U
	}), r[77] = T, r[78] = B, r[79] = i, r[80] = C.positionAbsolute.x, r[81] = C.positionAbsolute.y, r[82] = C.z, r[83] = O, r[84] = E, r[85] = D, r[86] = S.data, r[87] = S.dragHandle, r[88] = S.parentId, r[89] = S.sourcePosition, r[90] = S.targetPosition, r[91] = U, r[92] = w, r[93] = De, r[94] = Oe, r[95] = ke) : ke = r[95];
	let Ae;
	r[96] !== i || r[97] !== ke ? (Ae = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(tr$1, {
		value: i,
		children: ke
	}), r[96] = i, r[97] = ke, r[98] = Ae) : Ae = r[98];
	let je;
	return r[99] !== i || r[100] !== S.ariaLabel || r[101] !== S.domAttributes || r[102] !== I || r[103] !== ie || r[104] !== oe || r[105] !== J || r[106] !== ne || r[107] !== X || r[108] !== ce || r[109] !== he || r[110] !== be || r[111] !== xe || r[112] !== Se || r[113] !== Ce || r[114] !== we || r[115] !== Te || r[116] !== Ee || r[117] !== Ae ? (je = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`div`, {
		className: he,
		ref: I,
		style: be,
		"data-id": i,
		"data-testid": xe,
		onMouseEnter: J,
		onMouseMove: X,
		onMouseLeave: ne,
		onContextMenu: ie,
		onClick: ce,
		onDoubleClick: oe,
		onKeyDown: Se,
		tabIndex: Ce,
		onFocus: we,
		role: Te,
		"aria-roledescription": `node`,
		"aria-describedby": Ee,
		"aria-label": S.ariaLabel,
		...S.domAttributes,
		children: Ae
	}), r[99] = i, r[100] = S.ariaLabel, r[101] = S.domAttributes, r[102] = I, r[103] = ie, r[104] = oe, r[105] = J, r[106] = ne, r[107] = X, r[108] = ce, r[109] = he, r[110] = be, r[111] = xe, r[112] = Se, r[113] = Ce, r[114] = we, r[115] = Te, r[116] = Ee, r[117] = Ae, r[118] = je) : je = r[118], je;
}
var zr = (0, react.memo)(Rr);
function Br(t) {
	let n = (0, import_dist.c)(41), r = Q$1(Wr), i = Q$1(Ur), a = Q$1(Hr), o = Q$1(Vr), s = Ar(t.onlyRenderVisibleElements), c = jr(), l;
	if (n[0] !== a || n[1] !== s || n[2] !== r || n[3] !== i || n[4] !== o || n[5] !== t.disableKeyboardA11y || n[6] !== t.noDragClassName || n[7] !== t.noPanClassName || n[8] !== t.nodeExtent || n[9] !== t.nodeTypes || n[10] !== t.nodesDraggable || n[11] !== t.onNodeClick || n[12] !== t.onNodeContextMenu || n[13] !== t.onNodeDoubleClick || n[14] !== t.onNodeMouseEnter || n[15] !== t.onNodeMouseLeave || n[16] !== t.onNodeMouseMove || n[17] !== t.rfId || n[18] !== c) {
		let e;
		n[20] !== a || n[21] !== r || n[22] !== i || n[23] !== o || n[24] !== t.disableKeyboardA11y || n[25] !== t.noDragClassName || n[26] !== t.noPanClassName || n[27] !== t.nodeExtent || n[28] !== t.nodeTypes || n[29] !== t.nodesDraggable || n[30] !== t.onNodeClick || n[31] !== t.onNodeContextMenu || n[32] !== t.onNodeDoubleClick || n[33] !== t.onNodeMouseEnter || n[34] !== t.onNodeMouseLeave || n[35] !== t.onNodeMouseMove || n[36] !== t.rfId || n[37] !== c ? (e = (e) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(zr, {
			id: e,
			nodeTypes: t.nodeTypes,
			nodeExtent: t.nodeExtent,
			onClick: t.onNodeClick,
			onMouseEnter: t.onNodeMouseEnter,
			onMouseMove: t.onNodeMouseMove,
			onMouseLeave: t.onNodeMouseLeave,
			onContextMenu: t.onNodeContextMenu,
			onDoubleClick: t.onNodeDoubleClick,
			noDragClassName: t.noDragClassName,
			noPanClassName: t.noPanClassName,
			rfId: t.rfId,
			disableKeyboardA11y: t.disableKeyboardA11y,
			resizeObserver: c,
			nodesDraggable: t.nodesDraggable ?? !0,
			nodesConnectable: r,
			nodesFocusable: i,
			elementsSelectable: a,
			onError: o
		}, e), n[20] = a, n[21] = r, n[22] = i, n[23] = o, n[24] = t.disableKeyboardA11y, n[25] = t.noDragClassName, n[26] = t.noPanClassName, n[27] = t.nodeExtent, n[28] = t.nodeTypes, n[29] = t.nodesDraggable, n[30] = t.onNodeClick, n[31] = t.onNodeContextMenu, n[32] = t.onNodeDoubleClick, n[33] = t.onNodeMouseEnter, n[34] = t.onNodeMouseLeave, n[35] = t.onNodeMouseMove, n[36] = t.rfId, n[37] = c, n[38] = e) : e = n[38], l = s.map(e), n[0] = a, n[1] = s, n[2] = r, n[3] = i, n[4] = o, n[5] = t.disableKeyboardA11y, n[6] = t.noDragClassName, n[7] = t.noPanClassName, n[8] = t.nodeExtent, n[9] = t.nodeTypes, n[10] = t.nodesDraggable, n[11] = t.onNodeClick, n[12] = t.onNodeContextMenu, n[13] = t.onNodeDoubleClick, n[14] = t.onNodeMouseEnter, n[15] = t.onNodeMouseLeave, n[16] = t.onNodeMouseMove, n[17] = t.rfId, n[18] = c, n[19] = l;
	} else l = n[19];
	let u;
	return n[39] === l ? u = n[40] : (u = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`div`, {
		className: `react-flow__nodes`,
		style: Pn$1,
		children: l
	}), n[39] = l, n[40] = u), u;
}
function Vr(e) {
	return e.onError;
}
function Hr(e) {
	return e.elementsSelectable;
}
function Ur(e) {
	return e.nodesFocusable;
}
function Wr(e) {
	return e.nodesConnectable;
}
Br.displayName = `NodeRenderer`;
const Gr$1 = (0, react.memo)(Br);
function Kr(t) {
	let n = (0, import_dist.c)(8), r;
	n[0] === t ? r = n[1] : (r = (e) => t ? e : void 0, n[0] = t, n[1] = r);
	let i = wt$1(r), a;
	n[2] === t ? a = n[3] : (a = (e) => t ? e : void 0, n[2] = t, n[3] = a);
	let o = Et$1(a), s;
	return n[4] !== o || n[5] !== t || n[6] !== i ? (s = (e) => {
		if (!t) return e.edges.map(qr);
		let n = [];
		if (i.width && i.height) for (let t of e.edges) {
			let e = o.nodeLookup.get(t.source), r = o.nodeLookup.get(t.target);
			e && r && isEdgeVisible({
				sourceNode: e,
				targetNode: r,
				width: i.width,
				height: i.height,
				transform: i.transform
			}) && n.push(t.id);
		}
		return n;
	}, n[4] = o, n[5] = t, n[6] = i, n[7] = s) : s = n[7], Dt(xt$1(s));
}
function qr(e) {
	return e.id;
}
const Jr = (t) => {
	let n = (0, import_dist.c)(5), { color: r, strokeWidth: i } = t, a = r === void 0 ? `none` : r, o = i === void 0 ? 1 : i, s;
	n[0] === a ? s = n[1] : (s = a && { stroke: a }, n[0] = a, n[1] = s);
	let c;
	if (n[2] !== o || n[3] !== s) c = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`polyline`, {
		className: `arrow`,
		style: {
			strokeWidth: o,
			...s
		},
		strokeLinecap: `round`,
		fill: `none`,
		strokeLinejoin: `round`,
		points: `-5,-4 0,0 -5,4`
	}), n[2] = o, n[3] = s, n[4] = c;
	else c = n[4];
	return c;
}, Yr = (t) => {
	let n = (0, import_dist.c)(5), { color: r, strokeWidth: i } = t, a = r === void 0 ? `none` : r, o = i === void 0 ? 1 : i, s;
	n[0] === a ? s = n[1] : (s = a && {
		stroke: a,
		fill: a
	}, n[0] = a, n[1] = s);
	let c;
	if (n[2] !== o || n[3] !== s) c = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`polyline`, {
		className: `arrowclosed`,
		style: {
			strokeWidth: o,
			...s
		},
		strokeLinecap: `round`,
		strokeLinejoin: `round`,
		points: `-5,-4 0,0 -5,4 -5,-4`
	}), n[2] = o, n[3] = s, n[4] = c;
	else c = n[4];
	return c;
}, Xr = {
	[MarkerType.Arrow]: Jr,
	[MarkerType.ArrowClosed]: Yr
}, Zr = (t) => {
	let n = (0, import_dist.c)(11), { id: r, type: i, color: a, width: o, height: s, markerUnits: c, strokeWidth: l, orient: u, onError: d } = t, f = o === void 0 ? 12.5 : o, p = s === void 0 ? 12.5 : s, m = c === void 0 ? `strokeWidth` : c, h = u === void 0 ? `auto-start-reverse` : u;
	if (!Object.hasOwn(Xr, i)) return d?.(`009`, errorMessages.error009(i)), null;
	let g = Xr[i], _ = `${f}`, v = `${p}`, y;
	n[0] !== g || n[1] !== a || n[2] !== l ? (y = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(g, {
		color: a,
		strokeWidth: l
	}), n[0] = g, n[1] = a, n[2] = l, n[3] = y) : y = n[3];
	let b;
	return n[4] !== r || n[5] !== m || n[6] !== h || n[7] !== _ || n[8] !== v || n[9] !== y ? (b = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`marker`, {
		className: `react-flow__arrowhead`,
		id: r,
		markerWidth: _,
		markerHeight: v,
		viewBox: `-10 -10 20 20`,
		markerUnits: m,
		orient: h,
		refX: `0`,
		refY: `0`,
		children: y
	}), n[4] = r, n[5] = m, n[6] = h, n[7] = _, n[8] = v, n[9] = y, n[10] = b) : b = n[10], b;
}, Qr = (t) => {
	let n = (0, import_dist.c)(18), { defaultColor: r, rfId: i, onError: a } = t, o = Q$1(ei), { edges: s } = Dt(), c, l, u, d;
	if (n[0] !== r || n[1] !== o?.markerEnd || n[2] !== o?.markerStart || n[3] !== s || n[4] !== a || n[5] !== i) {
		d = Symbol.for(`react.early_return_sentinel`);
		bb0: {
			let e = createMarkerIds(s, {
				id: i,
				defaultColor: r,
				defaultMarkerStart: o?.markerStart,
				defaultMarkerEnd: o?.markerEnd
			});
			if (!e.length) {
				d = null;
				break bb0;
			}
			l = `react-flow__marker`, u = `true`;
			let t;
			n[10] === a ? t = n[11] : (t = (e) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Zr, {
				id: e.id,
				type: e.type,
				color: e.color,
				width: e.width,
				height: e.height,
				markerUnits: e.markerUnits,
				strokeWidth: e.strokeWidth,
				orient: e.orient,
				onError: a
			}, e.id), n[10] = a, n[11] = t), c = e.map(t);
		}
		n[0] = r, n[1] = o?.markerEnd, n[2] = o?.markerStart, n[3] = s, n[4] = a, n[5] = i, n[6] = c, n[7] = l, n[8] = u, n[9] = d;
	} else c = n[6], l = n[7], u = n[8], d = n[9];
	if (d !== Symbol.for(`react.early_return_sentinel`)) return d;
	let f;
	n[12] === c ? f = n[13] : (f = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`defs`, { children: c }), n[12] = c, n[13] = f);
	let p;
	return n[14] !== l || n[15] !== u || n[16] !== f ? (p = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`svg`, {
		className: l,
		"aria-hidden": u,
		children: f
	}), n[14] = l, n[15] = u, n[16] = f, n[17] = p) : p = n[17], p;
};
Qr.displayName = `MarkerDefinitions`;
var $r = (0, react.memo)(Qr);
function ei(e) {
	return e.defaultEdgeOptions;
}
function ni(t) {
	let n = (0, import_dist.c)(6), { optionsStore: r, edgesStore: i } = $$1(), a;
	n[0] !== t || n[1] !== r ? (a = (e) => r.getState().pubSub.subscribeToEdge(t, e), n[0] = t, n[1] = r, n[2] = a) : a = n[2];
	let o = a, s;
	n[3] !== i || n[4] !== t ? (s = () => i.getState().edgeLookup.get(t), n[3] = i, n[4] = t, n[5] = s) : s = n[5];
	let c = s;
	return (0, react.useSyncExternalStore)(o, c, c);
}
const ri = [2, 4];
function ii(n) {
	let r = (0, import_dist.c)(37), i, a, o, s, c, l, u, d, f, p, m;
	r[0] === n ? (i = r[1], a = r[2], o = r[3], s = r[4], c = r[5], l = r[6], u = r[7], d = r[8], f = r[9], p = r[10], m = r[11]) : ({x: p, y: m, label: o, labelStyle: c, labelShowBg: u, labelBgStyle: s, labelBgPadding: d, labelBgBorderRadius: f, children: i, className: a, ...l} = n, r[0] = n, r[1] = i, r[2] = a, r[3] = o, r[4] = s, r[5] = c, r[6] = l, r[7] = u, r[8] = d, r[9] = f, r[10] = p, r[11] = m);
	let h = u === void 0 || u, g = d === void 0 ? ri : d, _ = f === void 0 ? 2 : f, v;
	r[12] === Symbol.for(`react.memo_cache_sentinel`) ? (v = {
		x: 1,
		y: 0,
		width: 0,
		height: 0
	}, r[12] = v) : v = r[12];
	let [y, b] = (0, react.useState)(v), x;
	r[13] === a ? x = r[14] : (x = cc([`react-flow__edge-textwrapper`, a]), r[13] = a, r[14] = x);
	let S = x, C = (0, react.useRef)(null), w;
	r[15] === Symbol.for(`react.memo_cache_sentinel`) ? (w = () => {
		if (C.current) {
			let e = C.current.getBBox();
			b({
				x: e.x,
				y: e.y,
				width: e.width,
				height: e.height
			});
		}
	}, r[15] = w) : w = r[15];
	let T;
	if (r[16] === o ? T = r[17] : (T = [o], r[16] = o, r[17] = T), (0, react.useEffect)(w, T), !o) return null;
	let E = `translate(${p - y.width / 2} ${m - y.height / 2})`, D = y.width ? `visible` : `hidden`, O;
	r[18] !== y.height || r[19] !== y.width || r[20] !== _ || r[21] !== g || r[22] !== s || r[23] !== h ? (O = h && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`rect`, {
		width: y.width + 2 * g[0],
		x: -g[0],
		y: -g[1],
		height: y.height + 2 * g[1],
		className: `react-flow__edge-textbg`,
		style: s,
		rx: _,
		ry: _
	}), r[18] = y.height, r[19] = y.width, r[20] = _, r[21] = g, r[22] = s, r[23] = h, r[24] = O) : O = r[24];
	let k = y.height / 2, A;
	r[25] !== o || r[26] !== c || r[27] !== k ? (A = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`text`, {
		className: `react-flow__edge-text`,
		y: k,
		dy: `0.3em`,
		ref: C,
		style: c,
		children: o
	}), r[25] = o, r[26] = c, r[27] = k, r[28] = A) : A = r[28];
	let j;
	return r[29] !== i || r[30] !== S || r[31] !== l || r[32] !== O || r[33] !== A || r[34] !== E || r[35] !== D ? (j = /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(`g`, {
		transform: E,
		className: S,
		visibility: D,
		...l,
		children: [
			O,
			A,
			i
		]
	}), r[29] = i, r[30] = S, r[31] = l, r[32] = O, r[33] = A, r[34] = E, r[35] = D, r[36] = j) : j = r[36], j;
}
ii.displayName = `EdgeText`;
const ai = (0, react.memo)(ii);
function oi(n) {
	let r = (0, import_dist.c)(36), i, a, o, s, c, l, u, d, f, p, m, h, g, _;
	if (r[0] !== n) {
		let { path: e, labelX: v, labelY: y, label: b, labelStyle: x, labelShowBg: S, labelBgStyle: C, labelBgPadding: w, labelBgBorderRadius: T, interactionWidth: E, ...D } = n;
		p = e, d = v, f = y, a = b, u = x, l = S, c = C, s = w, o = T, i = E === void 0 ? 20 : E, m = D, h = p, g = `none`, _ = cc([`react-flow__edge-path`, D.className]), r[0] = n, r[1] = i, r[2] = a, r[3] = o, r[4] = s, r[5] = c, r[6] = l, r[7] = u, r[8] = d, r[9] = f, r[10] = p, r[11] = m, r[12] = h, r[13] = g, r[14] = _;
	} else i = r[1], a = r[2], o = r[3], s = r[4], c = r[5], l = r[6], u = r[7], d = r[8], f = r[9], p = r[10], m = r[11], h = r[12], g = r[13], _ = r[14];
	let v;
	r[15] !== m || r[16] !== h || r[17] !== g || r[18] !== _ ? (v = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`path`, {
		...m,
		d: h,
		fill: g,
		className: _
	}), r[15] = m, r[16] = h, r[17] = g, r[18] = _, r[19] = v) : v = r[19];
	let y;
	r[20] !== i || r[21] !== p ? (y = i ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`path`, {
		d: p,
		fill: `none`,
		strokeOpacity: 0,
		strokeWidth: i,
		className: `react-flow__edge-interaction`
	}) : null, r[20] = i, r[21] = p, r[22] = y) : y = r[22];
	let b;
	r[23] !== a || r[24] !== o || r[25] !== s || r[26] !== c || r[27] !== l || r[28] !== u || r[29] !== d || r[30] !== f ? (b = a && isNumeric(d) && isNumeric(f) ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ai, {
		x: d,
		y: f,
		label: a,
		labelStyle: u,
		labelShowBg: l,
		labelBgStyle: c,
		labelBgPadding: s,
		labelBgBorderRadius: o
	}) : null, r[23] = a, r[24] = o, r[25] = s, r[26] = c, r[27] = l, r[28] = u, r[29] = d, r[30] = f, r[31] = b) : b = r[31];
	let x;
	return r[32] !== v || r[33] !== y || r[34] !== b ? (x = /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
		v,
		y,
		b
	] }), r[32] = v, r[33] = y, r[34] = b, r[35] = x) : x = r[35], x;
}
function si({ pos: e, x1: t, y1: n, x2: r, y2: i }) {
	return e === Position.Left || e === Position.Right ? [.5 * (t + r), n] : [t, .5 * (n + i)];
}
function ci({ sourceX: e, sourceY: t, sourcePosition: n = Position.Bottom, targetX: r, targetY: i, targetPosition: a = Position.Top }) {
	let [o, s] = si({
		pos: n,
		x1: e,
		y1: t,
		x2: r,
		y2: i
	}), [c, l] = si({
		pos: a,
		x1: r,
		y1: i,
		x2: e,
		y2: t
	}), [u, d, f, p] = getBezierEdgeCenter({
		sourceX: e,
		sourceY: t,
		targetX: r,
		targetY: i,
		sourceControlX: o,
		sourceControlY: s,
		targetControlX: c,
		targetControlY: l
	});
	return [
		`M${e},${t} C${o},${s} ${c},${l} ${r},${i}`,
		u,
		d,
		f,
		p
	];
}
function li(t) {
	function n(n) {
		let r = (0, import_dist.c)(22), { id: i, sourceX: a, sourceY: o, targetX: s, targetY: c, sourcePosition: l, targetPosition: u, label: d, labelStyle: f, labelShowBg: p, labelBgStyle: m, labelBgPadding: h, labelBgBorderRadius: g, style: _, markerEnd: v, markerStart: y, interactionWidth: b } = n, x;
		r[0] !== l || r[1] !== a || r[2] !== o || r[3] !== u || r[4] !== s || r[5] !== c ? (x = ci({
			sourceX: a,
			sourceY: o,
			sourcePosition: l,
			targetX: s,
			targetY: c,
			targetPosition: u
		}), r[0] = l, r[1] = a, r[2] = o, r[3] = u, r[4] = s, r[5] = c, r[6] = x) : x = r[6];
		let [S, C, w] = x, T = t.isInternal ? void 0 : i, E;
		return r[7] !== T || r[8] !== b || r[9] !== d || r[10] !== g || r[11] !== h || r[12] !== m || r[13] !== p || r[14] !== f || r[15] !== C || r[16] !== w || r[17] !== v || r[18] !== y || r[19] !== S || r[20] !== _ ? (E = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(oi, {
			id: T,
			path: S,
			labelX: C,
			labelY: w,
			label: d,
			labelStyle: f,
			labelShowBg: p,
			labelBgStyle: m,
			labelBgPadding: h,
			labelBgBorderRadius: g,
			style: _,
			markerEnd: v,
			markerStart: y,
			interactionWidth: b
		}), r[7] = T, r[8] = b, r[9] = d, r[10] = g, r[11] = h, r[12] = m, r[13] = p, r[14] = f, r[15] = C, r[16] = w, r[17] = v, r[18] = y, r[19] = S, r[20] = _, r[21] = E) : E = r[21], E;
	}
	return n.displayName = t.isInternal ? `SimpleBezierEdgeInternal` : `SimpleBezierEdge`, (0, react.memo)(n);
}
li({ isInternal: !1 });
const di = li({ isInternal: !0 });
function fi(t) {
	function n(n) {
		let r = (0, import_dist.c)(25), { id: i, sourceX: a, sourceY: o, targetX: s, targetY: c, label: l, labelStyle: u, labelShowBg: d, labelBgStyle: f, labelBgPadding: p, labelBgBorderRadius: m, style: g, sourcePosition: _, targetPosition: v, markerEnd: y, markerStart: b, pathOptions: x, interactionWidth: S } = n, C = _ === void 0 ? Position.Bottom : _, w = v === void 0 ? Position.Top : v, T = x?.borderRadius, E = x?.offset, D = x?.stepPosition, O;
		r[0] !== C || r[1] !== a || r[2] !== o || r[3] !== T || r[4] !== E || r[5] !== D || r[6] !== w || r[7] !== s || r[8] !== c ? (O = getSmoothStepPath({
			sourceX: a,
			sourceY: o,
			sourcePosition: C,
			targetX: s,
			targetY: c,
			targetPosition: w,
			borderRadius: T,
			offset: E,
			stepPosition: D
		}), r[0] = C, r[1] = a, r[2] = o, r[3] = T, r[4] = E, r[5] = D, r[6] = w, r[7] = s, r[8] = c, r[9] = O) : O = r[9];
		let [k, A, j] = O, M = t.isInternal ? void 0 : i, N;
		return r[10] !== M || r[11] !== S || r[12] !== l || r[13] !== m || r[14] !== p || r[15] !== f || r[16] !== d || r[17] !== u || r[18] !== A || r[19] !== j || r[20] !== y || r[21] !== b || r[22] !== k || r[23] !== g ? (N = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(oi, {
			id: M,
			path: k,
			labelX: A,
			labelY: j,
			label: l,
			labelStyle: u,
			labelShowBg: d,
			labelBgStyle: f,
			labelBgPadding: p,
			labelBgBorderRadius: m,
			style: g,
			markerEnd: y,
			markerStart: b,
			interactionWidth: S
		}), r[10] = M, r[11] = S, r[12] = l, r[13] = m, r[14] = p, r[15] = f, r[16] = d, r[17] = u, r[18] = A, r[19] = j, r[20] = y, r[21] = b, r[22] = k, r[23] = g, r[24] = N) : N = r[24], N;
	}
	return n.displayName = t.isInternal ? `SmoothStepEdgeInternal` : `SmoothStepEdge`, (0, react.memo)(n);
}
const pi = fi({ isInternal: !1 }), mi = fi({ isInternal: !0 });
function hi(t) {
	function n(n) {
		let r = (0, import_dist.c)(9), i, a;
		r[0] === n ? (i = r[1], a = r[2]) : ({id: i, ...a} = n, r[0] = n, r[1] = i, r[2] = a);
		let o = t.isInternal ? void 0 : i, s = a.pathOptions?.offset, c;
		r[3] === s ? c = r[4] : (c = {
			borderRadius: 0,
			offset: s
		}, r[3] = s, r[4] = c);
		let l;
		return r[5] !== o || r[6] !== a || r[7] !== c ? (l = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(pi, {
			...a,
			id: o,
			pathOptions: c
		}), r[5] = o, r[6] = a, r[7] = c, r[8] = l) : l = r[8], l;
	}
	return n.displayName = t.isInternal ? `StepEdgeInternal` : `StepEdge`, (0, react.memo)(n);
}
hi({ isInternal: !1 });
const _i = hi({ isInternal: !0 });
function vi(t) {
	function n(n) {
		let r = (0, import_dist.c)(20), { id: i, sourceX: a, sourceY: o, targetX: s, targetY: c, label: l, labelStyle: u, labelShowBg: d, labelBgStyle: f, labelBgPadding: p, labelBgBorderRadius: m, style: h, markerEnd: g, markerStart: _, interactionWidth: v } = n, y;
		r[0] !== a || r[1] !== o || r[2] !== s || r[3] !== c ? (y = getStraightPath({
			sourceX: a,
			sourceY: o,
			targetX: s,
			targetY: c
		}), r[0] = a, r[1] = o, r[2] = s, r[3] = c, r[4] = y) : y = r[4];
		let [b, x, S] = y, C = t.isInternal ? void 0 : i, w;
		return r[5] !== C || r[6] !== v || r[7] !== l || r[8] !== m || r[9] !== p || r[10] !== f || r[11] !== d || r[12] !== u || r[13] !== x || r[14] !== S || r[15] !== g || r[16] !== _ || r[17] !== b || r[18] !== h ? (w = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(oi, {
			id: C,
			path: b,
			labelX: x,
			labelY: S,
			label: l,
			labelStyle: u,
			labelShowBg: d,
			labelBgStyle: f,
			labelBgPadding: p,
			labelBgBorderRadius: m,
			style: h,
			markerEnd: g,
			markerStart: _,
			interactionWidth: v
		}), r[5] = C, r[6] = v, r[7] = l, r[8] = m, r[9] = p, r[10] = f, r[11] = d, r[12] = u, r[13] = x, r[14] = S, r[15] = g, r[16] = _, r[17] = b, r[18] = h, r[19] = w) : w = r[19], w;
	}
	return n.displayName = t.isInternal ? `StraightEdgeInternal` : `StraightEdge`, (0, react.memo)(n);
}
vi({ isInternal: !1 });
const bi = vi({ isInternal: !0 });
function xi(t) {
	function n(n) {
		let r = (0, import_dist.c)(23), { id: i, sourceX: a, sourceY: o, targetX: s, targetY: c, sourcePosition: l, targetPosition: u, label: d, labelStyle: f, labelShowBg: p, labelBgStyle: m, labelBgPadding: g, labelBgBorderRadius: _, style: v, markerEnd: y, markerStart: b, pathOptions: x, interactionWidth: S } = n, C = l === void 0 ? Position.Bottom : l, w = u === void 0 ? Position.Top : u, T = x?.curvature, E;
		r[0] !== C || r[1] !== a || r[2] !== o || r[3] !== T || r[4] !== w || r[5] !== s || r[6] !== c ? (E = getBezierPath({
			sourceX: a,
			sourceY: o,
			sourcePosition: C,
			targetX: s,
			targetY: c,
			targetPosition: w,
			curvature: T
		}), r[0] = C, r[1] = a, r[2] = o, r[3] = T, r[4] = w, r[5] = s, r[6] = c, r[7] = E) : E = r[7];
		let [D, O, k] = E, A = t.isInternal ? void 0 : i, j;
		return r[8] !== A || r[9] !== S || r[10] !== d || r[11] !== _ || r[12] !== g || r[13] !== m || r[14] !== p || r[15] !== f || r[16] !== O || r[17] !== k || r[18] !== y || r[19] !== b || r[20] !== D || r[21] !== v ? (j = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(oi, {
			id: A,
			path: D,
			labelX: O,
			labelY: k,
			label: d,
			labelStyle: f,
			labelShowBg: p,
			labelBgStyle: m,
			labelBgPadding: g,
			labelBgBorderRadius: _,
			style: v,
			markerEnd: y,
			markerStart: b,
			interactionWidth: S
		}), r[8] = A, r[9] = S, r[10] = d, r[11] = _, r[12] = g, r[13] = m, r[14] = p, r[15] = f, r[16] = O, r[17] = k, r[18] = y, r[19] = b, r[20] = D, r[21] = v, r[22] = j) : j = r[22], j;
	}
	return n.displayName = t.isInternal ? `BezierEdgeInternal` : `BezierEdge`, (0, react.memo)(n);
}
xi({ isInternal: !1 });
const Ci = {
	default: xi({ isInternal: !0 }),
	straight: bi,
	step: _i,
	smoothstep: mi,
	simplebezier: di
}, wi = {
	sourceX: null,
	sourceY: null,
	targetX: null,
	targetY: null,
	sourcePosition: null,
	targetPosition: null,
	zIndex: void 0
}, Ti = (e, t, n) => n === Position.Left ? e - t : n === Position.Right ? e + t : e, Ei = (e, t, n) => n === Position.Top ? e - t : n === Position.Bottom ? e + t : e, Di = `react-flow__edgeupdater`;
function Oi(n) {
	let r = (0, import_dist.c)(18), { position: i, centerX: a, centerY: o, radius: s, onMouseDown: c, onMouseEnter: l, onMouseOut: u, type: d } = n, f = s === void 0 ? 10 : s, p = `${Di}-${d}`, m;
	r[0] === p ? m = r[1] : (m = cc([Di, p]), r[0] = p, r[1] = m);
	let h;
	r[2] !== a || r[3] !== i || r[4] !== f ? (h = Ti(a, f, i), r[2] = a, r[3] = i, r[4] = f, r[5] = h) : h = r[5];
	let g;
	r[6] !== o || r[7] !== i || r[8] !== f ? (g = Ei(o, f, i), r[6] = o, r[7] = i, r[8] = f, r[9] = g) : g = r[9];
	let _;
	return r[10] !== c || r[11] !== l || r[12] !== u || r[13] !== f || r[14] !== m || r[15] !== h || r[16] !== g ? (_ = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`circle`, {
		onMouseDown: c,
		onMouseEnter: l,
		onMouseOut: u,
		className: m,
		cx: h,
		cy: g,
		r: f,
		stroke: `transparent`,
		fill: `transparent`
	}), r[10] = c, r[11] = l, r[12] = u, r[13] = f, r[14] = m, r[15] = h, r[16] = g, r[17] = _) : _ = r[17], _;
}
function ki(t) {
	let n = (0, import_dist.c)(43), { isReconnectable: r, reconnectRadius: i, edge: a, sourceX: o, sourceY: s, targetX: c, targetY: l, sourcePosition: u, targetPosition: d, onReconnect: f, onReconnectStart: p, onReconnectEnd: m, setReconnecting: h, setUpdateHover: g } = t, { optionsStore: _, viewportStore: v, connectionStore: y, nodesStore: b } = $$1(), S;
	n[0] !== y || n[1] !== a || n[2] !== b || n[3] !== f || n[4] !== m || n[5] !== p || n[6] !== _ || n[7] !== h || n[8] !== v ? (S = (e, t) => {
		if (e.button !== 0) return;
		let { autoPanOnConnect: n, domNode: r, connectionMode: i, connectionRadius: o, onConnectStart: s, cancelConnection: c, rfId: l, panBy: u, updateConnection: d } = _.getState(), { nodeLookup: g } = b.getState(), S = t.type === `target`;
		XYHandle.onPointerDown(e.nativeEvent, {
			autoPanOnConnect: n,
			connectionMode: i,
			connectionRadius: o,
			domNode: r,
			handleId: t.id,
			nodeId: t.nodeId,
			nodeLookup: g,
			isTarget: S,
			edgeUpdaterType: t.type,
			lib: `react`,
			flowId: l,
			cancelConnection: c,
			panBy: u,
			isValidConnection: (...e) => {
				let t = e;
				return _.getState().isValidConnection?.(...t) ?? !0;
			},
			onConnect: (e) => f?.(a, e),
			onConnectStart: (n, r) => {
				h(!0), p?.(e, a, t.type), s?.(n, r);
			},
			onConnectEnd: (...e) => {
				let t = e;
				return _.getState().onConnectEnd?.(...t);
			},
			onReconnectEnd: (e, n) => {
				h(!1), m?.(e, a, t.type, n);
			},
			updateConnection: d,
			getTransform: () => v.getState().transform,
			getFromHandle: () => y.getState().connection.fromHandle,
			dragThreshold: _.getState().connectionDragThreshold,
			handleDomNode: e.currentTarget
		});
	}, n[0] = y, n[1] = a, n[2] = b, n[3] = f, n[4] = m, n[5] = p, n[6] = _, n[7] = h, n[8] = v, n[9] = S) : S = n[9];
	let C = S, w;
	n[10] !== a.target || n[11] !== a.targetHandle || n[12] !== C ? (w = (e) => C(e, {
		nodeId: a.target,
		id: a.targetHandle ?? null,
		type: `target`
	}), n[10] = a.target, n[11] = a.targetHandle, n[12] = C, n[13] = w) : w = n[13];
	let T = w, E;
	n[14] !== a.source || n[15] !== a.sourceHandle || n[16] !== C ? (E = (e) => C(e, {
		nodeId: a.source,
		id: a.sourceHandle ?? null,
		type: `source`
	}), n[14] = a.source, n[15] = a.sourceHandle, n[16] = C, n[17] = E) : E = n[17];
	let D = E, O;
	n[18] === g ? O = n[19] : (O = () => g(!0), n[18] = g, n[19] = O);
	let k = O, A;
	n[20] === g ? A = n[21] : (A = () => g(!1), n[20] = g, n[21] = A);
	let j = A, M;
	n[22] !== r || n[23] !== k || n[24] !== j || n[25] !== T || n[26] !== i || n[27] !== u || n[28] !== o || n[29] !== s ? (M = (r === !0 || r === `source`) && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Oi, {
		position: u,
		centerX: o,
		centerY: s,
		radius: i,
		onMouseDown: T,
		onMouseEnter: k,
		onMouseOut: j,
		type: `source`
	}), n[22] = r, n[23] = k, n[24] = j, n[25] = T, n[26] = i, n[27] = u, n[28] = o, n[29] = s, n[30] = M) : M = n[30];
	let N;
	n[31] !== r || n[32] !== k || n[33] !== j || n[34] !== D || n[35] !== i || n[36] !== d || n[37] !== c || n[38] !== l ? (N = (r === !0 || r === `target`) && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Oi, {
		position: d,
		centerX: c,
		centerY: l,
		radius: i,
		onMouseDown: D,
		onMouseEnter: k,
		onMouseOut: j,
		type: `target`
	}), n[31] = r, n[32] = k, n[33] = j, n[34] = D, n[35] = i, n[36] = d, n[37] = c, n[38] = l, n[39] = N) : N = n[39];
	let P;
	return n[40] !== M || n[41] !== N ? (P = /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [M, N] }), n[40] = M, n[41] = N, n[42] = P) : P = n[42], P;
}
function Ai(n) {
	let r = (0, import_dist.c)(110), { id: i, edgesFocusable: a, edgesReconnectable: o, elementsSelectable: s, onClick: c, onDoubleClick: l, onContextMenu: u, onMouseEnter: d, onMouseMove: f, onMouseLeave: p, reconnectRadius: m, onReconnect: h, onReconnectStart: g, onReconnectEnd: _, rfId: v, edgeTypes: y, noPanClassName: b, onError: x, disableKeyboardA11y: S, connectionMode: C, elevateEdgesOnSelect: w, zIndexMode: T, defaultEdgeOptions: E } = n, D = ni(i);
	D = E ? {
		...E,
		...D
	} : D;
	let O = D.type || `default`, k = y?.[O] || Ci[O];
	k === void 0 && (x?.(`011`, errorMessages.error011(O)), O = `default`, k = y?.default || Ci.default);
	let A = !!(D.focusable || a && D.focusable === void 0), j = h !== void 0 && (D.reconnectable || o && D.reconnectable === void 0), M = !!(D.selectable || s && D.selectable === void 0), N = (0, react.useRef)(null), [P, F] = (0, react.useState)(!1), [I, L] = (0, react.useState)(!1), { optionsStore: R } = $$1(), B = Pr(D.source), V = Pr(D.target), H = D.zIndex, U;
	bb0: {
		if (!B || !V) {
			U = wi;
			break bb0;
		}
		let e = D.sourceHandle || null, t = D.targetHandle || null, n;
		r[0] !== C || r[1] !== i || r[2] !== x || r[3] !== B || r[4] !== e || r[5] !== t || r[6] !== V ? (n = getEdgePosition({
			id: i,
			sourceNode: B,
			targetNode: V,
			sourceHandle: e,
			targetHandle: t,
			connectionMode: C,
			onError: x
		}), r[0] = C, r[1] = i, r[2] = x, r[3] = B, r[4] = e, r[5] = t, r[6] = V, r[7] = n) : n = r[7];
		let a = n, o;
		r[8] !== D.selected || r[9] !== D.zIndex || r[10] !== w || r[11] !== B || r[12] !== V || r[13] !== T ? (o = getElevatedEdgeZIndex({
			selected: D.selected,
			zIndex: D.zIndex,
			sourceNode: B,
			targetNode: V,
			elevateOnSelect: w,
			zIndexMode: T
		}), r[8] = D.selected, r[9] = D.zIndex, r[10] = w, r[11] = B, r[12] = V, r[13] = T, r[14] = o) : o = r[14];
		let s = o, c = a || wi, l;
		r[15] !== c || r[16] !== s ? (l = {
			...c,
			zIndex: s
		}, r[15] = c, r[16] = s, r[17] = l) : l = r[17], U = l;
	}
	let { zIndex: W, sourceX: G, sourceY: K, targetX: q, targetY: J, sourcePosition: Y, targetPosition: X } = U, te = W === void 0 ? H : W, ne;
	r[18] !== D.markerStart || r[19] !== v ? (ne = D.markerStart ? `url('#${getMarkerId(D.markerStart, v)}')` : void 0, r[18] = D.markerStart, r[19] = v, r[20] = ne) : ne = r[20];
	let ie = ne, ae;
	r[21] !== D.markerEnd || r[22] !== v ? (ae = D.markerEnd ? `url('#${getMarkerId(D.markerEnd, v)}')` : void 0, r[21] = D.markerEnd, r[22] = v, r[23] = ae) : ae = r[23];
	let se = ae;
	if (D.hidden || G === null || K === null || q === null || J === null) return null;
	let ce;
	r[24] !== D || r[25] !== i || r[26] !== M || r[27] !== c || r[28] !== R ? (ce = (e) => {
		let { addSelectedEdges: t, unselectNodesAndEdges: n, multiSelectionActive: r, nodesSelectionActive: a } = R.getState();
		M && (a && R.setState({ nodesSelectionActive: !1 }), D.selected && r ? (n({
			nodes: [],
			edges: [D]
		}), N.current?.blur()) : t([i])), c && c(e, D);
	}, r[24] = D, r[25] = i, r[26] = M, r[27] = c, r[28] = R, r[29] = ce) : ce = r[29];
	let le = ce, ue;
	r[30] !== D || r[31] !== l ? (ue = l ? (e) => {
		l(e, { ...D });
	} : void 0, r[30] = D, r[31] = l, r[32] = ue) : ue = r[32];
	let de = ue, pe;
	r[33] !== D || r[34] !== u ? (pe = u ? (e) => {
		u(e, { ...D });
	} : void 0, r[33] = D, r[34] = u, r[35] = pe) : pe = r[35];
	let me = pe, he;
	r[36] !== D || r[37] !== d ? (he = d ? (e) => {
		d(e, { ...D });
	} : void 0, r[36] = D, r[37] = d, r[38] = he) : he = r[38];
	let ge = he, _e;
	r[39] !== D || r[40] !== f ? (_e = f ? (e) => {
		f(e, { ...D });
	} : void 0, r[39] = D, r[40] = f, r[41] = _e) : _e = r[41];
	let ve = _e, ye;
	r[42] !== D || r[43] !== p ? (ye = p ? (e) => {
		p(e, { ...D });
	} : void 0, r[42] = D, r[43] = p, r[44] = ye) : ye = r[44];
	let be = ye, xe;
	r[45] !== S || r[46] !== D || r[47] !== i || r[48] !== M || r[49] !== R ? (xe = (e) => {
		if (!S && elementSelectionKeys.includes(e.key) && M) {
			let { unselectNodesAndEdges: t, addSelectedEdges: n } = R.getState();
			e.key === `Escape` ? (N.current?.blur(), t({ edges: [D] })) : n([i]);
		}
	}, r[45] = S, r[46] = D, r[47] = i, r[48] = M, r[49] = R, r[50] = xe) : xe = r[50];
	let Se = xe, Ce;
	r[51] === te ? Ce = r[52] : (Ce = { zIndex: te }, r[51] = te, r[52] = Ce);
	let we = `react-flow__edge-${O}`, Te = !M && !c, Ee;
	r[53] !== D.animated || r[54] !== D.className || r[55] !== D.selected || r[56] !== M || r[57] !== b || r[58] !== we || r[59] !== Te || r[60] !== P ? (Ee = cc([
		`react-flow__edge`,
		we,
		D.className,
		b,
		{
			selected: D.selected,
			animated: D.animated,
			inactive: Te,
			updating: P,
			selectable: M
		}
	]), r[53] = D.animated, r[54] = D.className, r[55] = D.selected, r[56] = M, r[57] = b, r[58] = we, r[59] = Te, r[60] = P, r[61] = Ee) : Ee = r[61];
	let De = A ? Se : void 0, Oe = A ? 0 : void 0, ke = D.ariaRole ?? (A ? `group` : `img`), Ae = `rf__edge-${i}`, je = D.ariaLabel === null ? void 0 : D.ariaLabel || `Edge from ${D.source} to ${D.target}`, Me = A ? `${Nt$1}-${v}` : void 0, Ne;
	r[62] !== k || r[63] !== D || r[64] !== i || r[65] !== M || r[66] !== se || r[67] !== ie || r[68] !== I || r[69] !== Y || r[70] !== G || r[71] !== K || r[72] !== X || r[73] !== q || r[74] !== J ? (Ne = !I && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(k, {
		id: i,
		source: D.source,
		target: D.target,
		type: D.type,
		selected: D.selected,
		animated: D.animated,
		selectable: M,
		deletable: D.deletable ?? !0,
		label: D.label,
		labelStyle: D.labelStyle,
		labelShowBg: D.labelShowBg,
		labelBgStyle: D.labelBgStyle,
		labelBgPadding: D.labelBgPadding,
		labelBgBorderRadius: D.labelBgBorderRadius,
		sourceX: G,
		sourceY: K,
		targetX: q,
		targetY: J,
		sourcePosition: Y,
		targetPosition: X,
		data: D.data,
		style: D.style,
		sourceHandleId: D.sourceHandle,
		targetHandleId: D.targetHandle,
		markerStart: ie,
		markerEnd: se,
		pathOptions: `pathOptions` in D ? D.pathOptions : void 0,
		interactionWidth: D.interactionWidth
	}), r[62] = k, r[63] = D, r[64] = i, r[65] = M, r[66] = se, r[67] = ie, r[68] = I, r[69] = Y, r[70] = G, r[71] = K, r[72] = X, r[73] = q, r[74] = J, r[75] = Ne) : Ne = r[75];
	let Pe;
	r[76] !== D || r[77] !== j || r[78] !== h || r[79] !== _ || r[80] !== g || r[81] !== m || r[82] !== Y || r[83] !== G || r[84] !== K || r[85] !== X || r[86] !== q || r[87] !== J ? (Pe = j && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ki, {
		edge: D,
		isReconnectable: j,
		reconnectRadius: m,
		onReconnect: h,
		onReconnectStart: g,
		onReconnectEnd: _,
		sourceX: G,
		sourceY: K,
		targetX: q,
		targetY: J,
		sourcePosition: Y,
		targetPosition: X,
		setUpdateHover: F,
		setReconnecting: L
	}), r[76] = D, r[77] = j, r[78] = h, r[79] = _, r[80] = g, r[81] = m, r[82] = Y, r[83] = G, r[84] = K, r[85] = X, r[86] = q, r[87] = J, r[88] = Pe) : Pe = r[88];
	let Fe;
	r[89] !== D.domAttributes || r[90] !== i || r[91] !== le || r[92] !== me || r[93] !== de || r[94] !== ge || r[95] !== be || r[96] !== ve || r[97] !== Ee || r[98] !== De || r[99] !== Oe || r[100] !== ke || r[101] !== Ae || r[102] !== je || r[103] !== Me || r[104] !== Ne || r[105] !== Pe ? (Fe = /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(`g`, {
		className: Ee,
		onClick: le,
		onDoubleClick: de,
		onContextMenu: me,
		onMouseEnter: ge,
		onMouseMove: ve,
		onMouseLeave: be,
		onKeyDown: De,
		tabIndex: Oe,
		role: ke,
		"aria-roledescription": `edge`,
		"data-id": i,
		"data-testid": Ae,
		"aria-label": je,
		"aria-describedby": Me,
		ref: N,
		...D.domAttributes,
		children: [Ne, Pe]
	}), r[89] = D.domAttributes, r[90] = i, r[91] = le, r[92] = me, r[93] = de, r[94] = ge, r[95] = be, r[96] = ve, r[97] = Ee, r[98] = De, r[99] = Oe, r[100] = ke, r[101] = Ae, r[102] = je, r[103] = Me, r[104] = Ne, r[105] = Pe, r[106] = Fe) : Fe = r[106];
	let Ie;
	return r[107] !== Ce || r[108] !== Fe ? (Ie = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`svg`, {
		style: Ce,
		children: Fe
	}), r[107] = Ce, r[108] = Fe, r[109] = Ie) : Ie = r[109], Ie;
}
var ji = (0, react.memo)(Ai);
function Mi(t) {
	let n = (0, import_dist.c)(54), { defaultMarkerColor: r, onlyRenderVisibleElements: i, rfId: a, edgeTypes: o, noPanClassName: s, onReconnect: c, onEdgeContextMenu: l, onEdgeMouseEnter: u, onEdgeMouseMove: d, onEdgeMouseLeave: f, onEdgeClick: p, reconnectRadius: m, onEdgeDoubleClick: h, onReconnectStart: g, onReconnectEnd: _, disableKeyboardA11y: v } = t, y = Q$1(Bi), b = Q$1(zi), x = Q$1(Ri), S = Q$1(Li), C = Q$1(Ii), w = Q$1(Fi), T = Q$1(Pi), E = Q$1(Ni), D = Kr(i), O;
	n[0] !== r || n[1] !== S || n[2] !== a ? (O = /* @__PURE__ */ (0, import_jsx_runtime.jsx)($r, {
		defaultColor: r,
		rfId: a,
		onError: S
	}), n[0] = r, n[1] = S, n[2] = a, n[3] = O) : O = n[3];
	let k;
	if (n[4] !== C || n[5] !== E || n[6] !== v || n[7] !== D || n[8] !== o || n[9] !== y || n[10] !== b || n[11] !== x || n[12] !== w || n[13] !== s || n[14] !== p || n[15] !== l || n[16] !== h || n[17] !== u || n[18] !== f || n[19] !== d || n[20] !== S || n[21] !== c || n[22] !== _ || n[23] !== g || n[24] !== m || n[25] !== a || n[26] !== T) {
		let e;
		n[28] !== C || n[29] !== E || n[30] !== v || n[31] !== o || n[32] !== y || n[33] !== b || n[34] !== x || n[35] !== w || n[36] !== s || n[37] !== p || n[38] !== l || n[39] !== h || n[40] !== u || n[41] !== f || n[42] !== d || n[43] !== S || n[44] !== c || n[45] !== _ || n[46] !== g || n[47] !== m || n[48] !== a || n[49] !== T ? (e = (e) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ji, {
			id: e,
			edgesFocusable: y,
			edgesReconnectable: b,
			elementsSelectable: x,
			noPanClassName: s,
			onReconnect: c,
			onContextMenu: l,
			onMouseEnter: u,
			onMouseMove: d,
			onMouseLeave: f,
			onClick: p,
			reconnectRadius: m,
			onDoubleClick: h,
			onReconnectStart: g,
			onReconnectEnd: _,
			rfId: a,
			onError: S,
			edgeTypes: o,
			disableKeyboardA11y: v,
			connectionMode: C,
			elevateEdgesOnSelect: w,
			zIndexMode: T,
			defaultEdgeOptions: E
		}, e), n[28] = C, n[29] = E, n[30] = v, n[31] = o, n[32] = y, n[33] = b, n[34] = x, n[35] = w, n[36] = s, n[37] = p, n[38] = l, n[39] = h, n[40] = u, n[41] = f, n[42] = d, n[43] = S, n[44] = c, n[45] = _, n[46] = g, n[47] = m, n[48] = a, n[49] = T, n[50] = e) : e = n[50], k = D.map(e), n[4] = C, n[5] = E, n[6] = v, n[7] = D, n[8] = o, n[9] = y, n[10] = b, n[11] = x, n[12] = w, n[13] = s, n[14] = p, n[15] = l, n[16] = h, n[17] = u, n[18] = f, n[19] = d, n[20] = S, n[21] = c, n[22] = _, n[23] = g, n[24] = m, n[25] = a, n[26] = T, n[27] = k;
	} else k = n[27];
	let A;
	return n[51] !== O || n[52] !== k ? (A = /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(`div`, {
		className: `react-flow__edges`,
		children: [O, k]
	}), n[51] = O, n[52] = k, n[53] = A) : A = n[53], A;
}
function Ni(e) {
	return e.defaultEdgeOptions;
}
function Pi(e) {
	return e.zIndexMode;
}
function Fi(e) {
	return e.elevateEdgesOnSelect;
}
function Ii(e) {
	return e.connectionMode;
}
function Li(e) {
	return e.onError;
}
function Ri(e) {
	return e.elementsSelectable;
}
function zi(e) {
	return e.edgesReconnectable;
}
function Bi(e) {
	return e.edgesFocusable;
}
Mi.displayName = `EdgeRenderer`;
const Vi = (0, react.memo)(Mi), Hi = (e) => `translate(${e[0]}px,${e[1]}px) scale(${e[2]})`;
function Ui(t) {
	let n = (0, import_dist.c)(12), { children: r } = t, { viewportStore: i } = $$1(), a = (0, react.useRef)(null), o;
	n[0] === i ? o = n[1] : (o = () => i.getState().transform, n[0] = i, n[1] = o);
	let [s] = (0, react.useState)(o), c, l;
	n[2] === i ? (c = n[3], l = n[4]) : (c = () => {
		let e = null, t = () => {
			let t = i.getState().transform;
			e && t[0] === e[0] && t[1] === e[1] && t[2] === e[2] || (e = t, a.current && (a.current.style.transform = Hi(t)));
		};
		return t(), i.subscribe(t);
	}, l = [i], n[2] = i, n[3] = c, n[4] = l), mn$1(c, l);
	let u;
	n[5] === s ? u = n[6] : (u = Hi(s), n[5] = s, n[6] = u);
	let d;
	n[7] === u ? d = n[8] : (d = { transform: u }, n[7] = u, n[8] = d);
	let f;
	return n[9] !== r || n[10] !== d ? (f = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`div`, {
		ref: a,
		className: `react-flow__viewport xyflow__viewport react-flow__container`,
		style: d,
		children: r
	}), n[9] = r, n[10] = d, n[11] = f) : f = n[11], f;
}
function Wi(t) {
	let n = (0, import_dist.c)(6), r = Sn$1(), i = (0, react.useRef)(!1), a;
	n[0] !== t || n[1] !== r ? (a = () => {
		!i.current && r.viewportInitialized && t && (setTimeout(() => t(r), 1), i.current = !0);
	}, n[0] = t, n[1] = r, n[2] = a) : a = n[2];
	let o;
	n[3] !== t || n[4] !== r.viewportInitialized ? (o = [t, r.viewportInitialized], n[3] = t, n[4] = r.viewportInitialized, n[5] = o) : o = n[5], (0, react.useEffect)(a, o);
}
function Gi(t) {
	let n = (0, import_dist.c)(5), r = Q$1(Ki)?.syncViewport, { viewportStore: i } = $$1(), a, o;
	return n[0] !== r || n[1] !== t || n[2] !== i ? (a = () => {
		t && (r?.(t), i.setState({ transform: [
			t.x,
			t.y,
			t.zoom
		] }));
	}, o = [
		t,
		r,
		i
	], n[0] = r, n[1] = t, n[2] = i, n[3] = a, n[4] = o) : (a = n[3], o = n[4]), (0, react.useEffect)(a, o), null;
}
function Ki(e) {
	return e.panZoom;
}
function qi(n) {
	let r = (0, import_dist.c)(15), { containerStyle: i, style: a, type: o, component: s } = n, c = Q$1(Xi), l = wt$1(Yi), u = wt$1(Ji), { connection: d } = Tt$1(), { isValid: f, inProgress: p } = d;
	if (!(l && c && p)) return null;
	let m;
	r[0] === f ? m = r[1] : (m = cc([`react-flow__connection`, getConnectionStatus(f)]), r[0] = f, r[1] = m);
	let h;
	r[2] !== s || r[3] !== f || r[4] !== a || r[5] !== o ? (h = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Zi, {
		style: a,
		type: o,
		CustomComponent: s,
		isValid: f
	}), r[2] = s, r[3] = f, r[4] = a, r[5] = o, r[6] = h) : h = r[6];
	let g;
	r[7] !== m || r[8] !== h ? (g = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`g`, {
		className: m,
		children: h
	}), r[7] = m, r[8] = h, r[9] = g) : g = r[9];
	let _;
	return r[10] !== i || r[11] !== u || r[12] !== g || r[13] !== l ? (_ = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`svg`, {
		style: i,
		width: l,
		height: u,
		className: `react-flow__connectionline react-flow__container`,
		children: g
	}), r[10] = i, r[11] = u, r[12] = g, r[13] = l, r[14] = _) : _ = r[14], _;
}
function Ji(e) {
	return e.height;
}
function Yi(e) {
	return e.width;
}
function Xi(e) {
	return e.nodesConnectable;
}
const Zi = (t) => {
	let n = (0, import_dist.c)(29), { style: i, type: a, CustomComponent: o, isValid: s } = t, c = a === void 0 ? ConnectionLineType.Bezier : a, { inProgress: l, from: u, fromNode: d, fromHandle: f, fromPosition: p, to: m, toNode: h, toHandle: g, toPosition: _, pointer: v } = sr$1();
	if (!l) return;
	if (o) {
		let e = u.x, t = u.y, r = m.x, a = m.y, l;
		n[0] === s ? l = n[1] : (l = getConnectionStatus(s), n[0] = s, n[1] = l);
		let y;
		return n[2] !== o || n[3] !== u.x || n[4] !== u.y || n[5] !== f || n[6] !== d || n[7] !== p || n[8] !== v || n[9] !== i || n[10] !== l || n[11] !== m.x || n[12] !== m.y || n[13] !== g || n[14] !== h || n[15] !== _ || n[16] !== c ? (y = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(o, {
			connectionLineType: c,
			connectionLineStyle: i,
			fromNode: d,
			fromHandle: f,
			fromX: e,
			fromY: t,
			toX: r,
			toY: a,
			fromPosition: p,
			toPosition: _,
			connectionStatus: l,
			toNode: h,
			toHandle: g,
			pointer: v
		}), n[2] = o, n[3] = u.x, n[4] = u.y, n[5] = f, n[6] = d, n[7] = p, n[8] = v, n[9] = i, n[10] = l, n[11] = m.x, n[12] = m.y, n[13] = g, n[14] = h, n[15] = _, n[16] = c, n[17] = y) : y = n[17], y;
	}
	let y;
	if (n[18] !== u.x || n[19] !== u.y || n[20] !== p || n[21] !== m.x || n[22] !== m.y || n[23] !== _ || n[24] !== c) {
		let e = {
			sourceX: u.x,
			sourceY: u.y,
			sourcePosition: p,
			targetX: m.x,
			targetY: m.y,
			targetPosition: _
		};
		bb0: switch (c) {
			case ConnectionLineType.Bezier:
				[y] = getBezierPath(e);
				break bb0;
			case ConnectionLineType.SimpleBezier:
				[y] = ci(e);
				break bb0;
			case ConnectionLineType.Step:
				[y] = getSmoothStepPath({
					...e,
					borderRadius: 0
				});
				break bb0;
			case ConnectionLineType.SmoothStep:
				[y] = getSmoothStepPath(e);
				break bb0;
			default: [y] = getStraightPath(e);
		}
		n[18] = u.x, n[19] = u.y, n[20] = p, n[21] = m.x, n[22] = m.y, n[23] = _, n[24] = c, n[25] = y;
	} else y = n[25];
	let b;
	return n[26] !== y || n[27] !== i ? (b = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`path`, {
		d: y,
		fill: `none`,
		className: `react-flow__connection-path`,
		style: i
	}), n[26] = y, n[27] = i, n[28] = b) : b = n[28], b;
};
Zi.displayName = `ConnectionLine`;
const Qi = {};
function $i(t) {
	let n = (0, import_dist.c)(5), r = t === void 0 ? Qi : t;
	(0, react.useRef)(r);
	let { optionsStore: a } = $$1(), o;
	n[0] !== r || n[1] !== a ? (o = () => {}, n[0] = r, n[1] = a, n[2] = o) : o = n[2];
	let s;
	n[3] === r ? s = n[4] : (s = [r], n[3] = r, n[4] = s), (0, react.useEffect)(o, s);
}
function ea() {
	let t = (0, import_dist.c)(3), { optionsStore: n } = $$1();
	(0, react.useRef)(!1);
	let i;
	t[0] === n ? i = t[1] : (i = () => {}, t[0] = n, t[1] = i);
	let a;
	t[2] === Symbol.for(`react.memo_cache_sentinel`) ? (a = [], t[2] = a) : a = t[2], (0, react.useEffect)(i, a);
}
function ta(t) {
	let n = (0, import_dist.c)(82), { nodeTypes: r, edgeTypes: i, onInit: a, onNodeClick: o, onEdgeClick: s, onNodeDoubleClick: c, onEdgeDoubleClick: l, onNodeMouseEnter: u, onNodeMouseMove: d, onNodeMouseLeave: f, onNodeContextMenu: p, onSelectionContextMenu: m, onSelectionStart: h, onSelectionEnd: g, connectionLineType: _, connectionLineStyle: v, connectionLineComponent: y, connectionLineContainerStyle: b, selectionKeyCode: x, selectionOnDrag: S, selectionMode: C, multiSelectionKeyCode: w, panActivationKeyCode: T, zoomActivationKeyCode: E, deleteKeyCode: D, onlyRenderVisibleElements: O, elementsSelectable: k, defaultViewport: A, translateExtent: j, minZoom: M, maxZoom: N, preventScrolling: P, defaultMarkerColor: F, zoomOnScroll: I, zoomOnPinch: L, panOnScroll: R, panOnScrollSpeed: ee, panOnScrollMode: z, zoomOnDoubleClick: B, panOnDrag: V, autoPanOnSelection: H, onPaneClick: U, onPaneMouseEnter: W, onPaneMouseMove: G, onPaneMouseLeave: K, onPaneScroll: q, onPaneContextMenu: J, paneDragThreshold: Y, onEdgeContextMenu: X, onEdgeMouseEnter: te, onEdgeMouseMove: ne, onEdgeMouseLeave: re, reconnectRadius: ie, onReconnect: ae, onReconnectStart: oe, onReconnectEnd: se, noDragClassName: ce, noWheelClassName: le, noPanClassName: ue, disableKeyboardA11y: de, nodeExtent: fe, rfId: pe, viewport: me, onViewportChange: he, nodesDraggable: ge } = t;
	$i(r), $i(i), ea(), Wi(a), Gi(me);
	let _e = !!me, ve;
	n[0] !== F || n[1] !== de || n[2] !== i || n[3] !== ue || n[4] !== s || n[5] !== X || n[6] !== l || n[7] !== te || n[8] !== re || n[9] !== ne || n[10] !== ae || n[11] !== se || n[12] !== oe || n[13] !== O || n[14] !== ie || n[15] !== pe ? (ve = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Vi, {
		edgeTypes: i,
		onEdgeClick: s,
		onEdgeDoubleClick: l,
		onReconnect: ae,
		onReconnectStart: oe,
		onReconnectEnd: se,
		onlyRenderVisibleElements: O,
		onEdgeContextMenu: X,
		onEdgeMouseEnter: te,
		onEdgeMouseMove: ne,
		onEdgeMouseLeave: re,
		reconnectRadius: ie,
		defaultMarkerColor: F,
		noPanClassName: ue,
		disableKeyboardA11y: de,
		rfId: pe
	}), n[0] = F, n[1] = de, n[2] = i, n[3] = ue, n[4] = s, n[5] = X, n[6] = l, n[7] = te, n[8] = re, n[9] = ne, n[10] = ae, n[11] = se, n[12] = oe, n[13] = O, n[14] = ie, n[15] = pe, n[16] = ve) : ve = n[16];
	let ye;
	n[17] !== y || n[18] !== b || n[19] !== v || n[20] !== _ ? (ye = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(qi, {
		style: v,
		type: _,
		component: y,
		containerStyle: b
	}), n[17] = y, n[18] = b, n[19] = v, n[20] = _, n[21] = ye) : ye = n[21];
	let be;
	n[22] === Symbol.for(`react.memo_cache_sentinel`) ? (be = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`div`, { className: `react-flow__edgelabel-renderer` }), n[22] = be) : be = n[22];
	let xe;
	n[23] !== de || n[24] !== ce || n[25] !== ue || n[26] !== fe || n[27] !== r || n[28] !== ge || n[29] !== o || n[30] !== p || n[31] !== c || n[32] !== u || n[33] !== f || n[34] !== d || n[35] !== O || n[36] !== pe ? (xe = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Gr$1, {
		nodeTypes: r,
		onNodeClick: o,
		onNodeDoubleClick: c,
		onNodeMouseEnter: u,
		onNodeMouseMove: d,
		onNodeMouseLeave: f,
		onNodeContextMenu: p,
		onlyRenderVisibleElements: O,
		noPanClassName: ue,
		noDragClassName: ce,
		disableKeyboardA11y: de,
		nodeExtent: fe,
		rfId: pe,
		nodesDraggable: ge
	}), n[23] = de, n[24] = ce, n[25] = ue, n[26] = fe, n[27] = r, n[28] = ge, n[29] = o, n[30] = p, n[31] = c, n[32] = u, n[33] = f, n[34] = d, n[35] = O, n[36] = pe, n[37] = xe) : xe = n[37];
	let Se;
	n[38] === Symbol.for(`react.memo_cache_sentinel`) ? (Se = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`div`, { className: `react-flow__viewport-portal` }), n[38] = Se) : Se = n[38];
	let Ce;
	n[39] !== ve || n[40] !== ye || n[41] !== xe ? (Ce = /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Ui, { children: [
		ve,
		ye,
		be,
		xe,
		Se
	] }), n[39] = ve, n[40] = ye, n[41] = xe, n[42] = Ce) : Ce = n[42];
	let we;
	return n[43] !== H || n[44] !== A || n[45] !== D || n[46] !== de || n[47] !== k || n[48] !== N || n[49] !== M || n[50] !== w || n[51] !== ce || n[52] !== ue || n[53] !== le || n[54] !== U || n[55] !== J || n[56] !== W || n[57] !== K || n[58] !== G || n[59] !== q || n[60] !== m || n[61] !== g || n[62] !== h || n[63] !== he || n[64] !== T || n[65] !== V || n[66] !== R || n[67] !== z || n[68] !== ee || n[69] !== Y || n[70] !== P || n[71] !== x || n[72] !== C || n[73] !== S || n[74] !== _e || n[75] !== Ce || n[76] !== j || n[77] !== E || n[78] !== B || n[79] !== L || n[80] !== I ? (we = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Or, {
		onPaneClick: U,
		onPaneMouseEnter: W,
		onPaneMouseMove: G,
		onPaneMouseLeave: K,
		onPaneContextMenu: J,
		onPaneScroll: q,
		paneDragThreshold: Y,
		deleteKeyCode: D,
		selectionKeyCode: x,
		selectionOnDrag: S,
		selectionMode: C,
		onSelectionStart: h,
		onSelectionEnd: g,
		multiSelectionKeyCode: w,
		panActivationKeyCode: T,
		zoomActivationKeyCode: E,
		elementsSelectable: k,
		zoomOnScroll: I,
		zoomOnPinch: L,
		zoomOnDoubleClick: B,
		panOnScroll: R,
		panOnScrollSpeed: ee,
		panOnScrollMode: z,
		panOnDrag: V,
		autoPanOnSelection: H,
		defaultViewport: A,
		translateExtent: j,
		minZoom: M,
		maxZoom: N,
		onSelectionContextMenu: m,
		preventScrolling: P,
		noDragClassName: ce,
		noWheelClassName: le,
		noPanClassName: ue,
		disableKeyboardA11y: de,
		onViewportChange: he,
		isControlledViewport: _e,
		children: Ce
	}), n[43] = H, n[44] = A, n[45] = D, n[46] = de, n[47] = k, n[48] = N, n[49] = M, n[50] = w, n[51] = ce, n[52] = ue, n[53] = le, n[54] = U, n[55] = J, n[56] = W, n[57] = K, n[58] = G, n[59] = q, n[60] = m, n[61] = g, n[62] = h, n[63] = he, n[64] = T, n[65] = V, n[66] = R, n[67] = z, n[68] = ee, n[69] = Y, n[70] = P, n[71] = x, n[72] = C, n[73] = S, n[74] = _e, n[75] = Ce, n[76] = j, n[77] = E, n[78] = B, n[79] = L, n[80] = I, n[81] = we) : we = n[81], we;
}
ta.displayName = `GraphView`;
const na = (0, react.memo)(ta);
function ra(e) {
	"@babel/helpers - typeof";
	return ra = typeof Symbol == `function` && typeof Symbol.iterator == `symbol` ? function(e) {
		return typeof e;
	} : function(e) {
		return e && typeof Symbol == `function` && e.constructor === Symbol && e !== Symbol.prototype ? `symbol` : typeof e;
	}, ra(e);
}
function ia(e, t) {
	if (ra(e) != `object` || !e) return e;
	var n;
	if (typeof Symbol < `u` && (n = e[Symbol.toPrimitive]) !== void 0) {
		var r = n.call(e, t || `default`);
		if (ra(r) != `object`) return r;
		throw TypeError(`@@toPrimitive must return a primitive value.`);
	}
	return (t === `string` ? String : Number)(e);
}
function aa(e) {
	var t = ia(e, `string`);
	return ra(t) == `symbol` ? t : t + ``;
}
function oa(e, t, n) {
	return (t = aa(t)) in e ? Object.defineProperty(e, t, {
		value: n,
		enumerable: !0,
		configurable: !0,
		writable: !0
	}) : e[t] = n, e;
}
function sa(e) {
	return e ? `${e.nodeId}-${e.id}-${e.type}` : ``;
}
function ca(e, t) {
	return e === t || e && t && e.nodeId === t.nodeId && e.id === t.id && e.type === t.type;
}
var la = class {
	constructor() {
		oa(this, `nodeListeners`, /* @__PURE__ */ new Map()), oa(this, `edgeListeners`, /* @__PURE__ */ new Map()), oa(this, `handleListeners`, /* @__PURE__ */ new Map());
	}
	subscribeToNode(e, t) {
		return this.subscribe(this.nodeListeners, e, t);
	}
	subscribeToNodes(e, t) {
		let n = Array.from(new Set(e), (e) => this.subscribeToNode(e, t));
		return () => n.forEach((e) => e());
	}
	publishNodes(e) {
		this.notify(this.nodeListeners, e);
	}
	subscribeToEdge(e, t) {
		return this.subscribe(this.edgeListeners, e, t);
	}
	subscribeToEdges(e, t) {
		let n = Array.from(new Set(e), (e) => this.subscribeToEdge(e, t));
		return () => n.forEach((e) => e());
	}
	publishEdges(e) {
		this.notify(this.edgeListeners, e);
	}
	subscribeToConnectionForHandle(e, t) {
		return this.subscribe(this.handleListeners, sa(e), t);
	}
	publishConnectionClickStart() {
		this.notifyAll(this.handleListeners);
	}
	publishConnection(e, t) {
		let n = /* @__PURE__ */ new Set();
		ca(e.fromHandle, t.fromHandle) ? (n.add(sa(e.fromHandle)), n.add(sa(e.toHandle)), n.add(sa(t.fromHandle)), n.add(sa(t.toHandle)), n.delete(sa(null)), this.notify(this.handleListeners, n)) : this.notifyAll(this.handleListeners);
	}
	reset() {
		this.notifyAll(this.nodeListeners), this.notifyAll(this.edgeListeners), this.notifyAll(this.handleListeners);
	}
	subscribe(e, t, n) {
		let r = e.get(t);
		return r || (r = /* @__PURE__ */ new Set(), e.set(t, r)), r.add(n), () => {
			r.delete(n), r.size === 0 && e.delete(t);
		};
	}
	notify(e, t) {
		for (let n of t) {
			let t = e.get(n);
			if (t) for (let e of t) e();
		}
	}
	notifyAll(e) {
		for (let t of e.values()) for (let e of t) e();
	}
};
const ua = createDevWarn(`React Flow`, `https://reactflow.dev/`), da = ({ nodes: e, edges: t, defaultNodes: n, defaultEdges: r, width: i, height: o, fitView: s, fitViewOptions: c, minZoom: l = .5, maxZoom: u = 2, nodeOrigin: d, nodeExtent: f, zIndexMode: p = `basic` } = {}) => {
	let m = /* @__PURE__ */ new Map(), h = /* @__PURE__ */ new Map(), g = /* @__PURE__ */ new Map(), _ = /* @__PURE__ */ new Map(), v = r ?? t ?? [], y = n ?? e ?? [], b = d ?? [0, 0], x = f ?? infiniteExtent;
	updateConnectionLookup(g, _, v);
	let { nodesInitialized: S } = adoptUserNodes(y, m, h, {
		nodeOrigin: b,
		nodeExtent: x,
		zIndexMode: p
	}), C = [
		0,
		0,
		1
	];
	if (s && i && o) {
		let { x: t, y: n, zoom: r } = getViewportForBounds(getInternalNodesBounds(m, { filter: (e) => !(!e.width && !e.initialWidth || !e.height && !e.initialHeight) }), i, o, l, u, c?.padding ?? "5%");
		C = [
			t,
			n,
			r
		];
	}
	return {
		optionsStore: {
			rfId: `1`,
			onNodesChange: null,
			onEdgesChange: null,
			hasDefaultNodes: n !== void 0,
			hasDefaultEdges: r !== void 0,
			panZoom: null,
			minZoom: l,
			maxZoom: u,
			translateExtent: infiniteExtent,
			nodeExtent: x,
			nodesSelectionActive: !1,
			userSelectionActive: !1,
			connectionMode: ConnectionMode.Strict,
			domNode: null,
			noPanClassName: `nopan`,
			nodeOrigin: b,
			nodeDragThreshold: 1,
			connectionDragThreshold: 1,
			snapGrid: [15, 15],
			snapToGrid: !1,
			nodesDraggable: !0,
			nodesConnectable: !0,
			nodesFocusable: !0,
			edgesFocusable: !0,
			edgesReconnectable: !0,
			elementsSelectable: !0,
			elevateNodesOnSelect: !0,
			elevateEdgesOnSelect: !0,
			selectNodesOnDrag: !0,
			multiSelectionActive: !1,
			fitViewQueued: s ?? !1,
			fitViewOptions: c,
			fitViewResolver: null,
			connectOnClick: !0,
			ariaLiveMessage: ``,
			autoPanOnConnect: !0,
			autoPanOnNodeDrag: !0,
			autoPanOnNodeFocus: !0,
			autoPanSpeed: 15,
			connectionRadius: 20,
			onError: ua,
			isValidConnection: void 0,
			onSelectionChangeHandlers: [],
			debug: !1,
			ariaLabelConfig: defaultAriaLabelConfig,
			zIndexMode: p,
			onNodesChangeMiddlewareMap: /* @__PURE__ */ new Map(),
			onEdgesChangeMiddlewareMap: /* @__PURE__ */ new Map(),
			pubSub: new la(),
			defaultEdgeOptions: void 0,
			onNodesDelete: void 0,
			onEdgesDelete: void 0,
			onDelete: void 0,
			onBeforeDelete: void 0,
			onViewportChangeStart: void 0,
			onViewportChange: void 0,
			onViewportChangeEnd: void 0,
			onNodeDragStart: void 0,
			onNodeDrag: void 0,
			onNodeDragStop: void 0,
			onSelectionDragStart: void 0,
			onSelectionDrag: void 0,
			onSelectionDragStop: void 0,
			onMoveStart: void 0,
			onMove: void 0,
			onMoveEnd: void 0,
			onConnect: void 0,
			onConnectStart: void 0,
			onConnectEnd: void 0,
			onClickConnectStart: void 0,
			onClickConnectEnd: void 0
		},
		viewportStore: {
			paneDragging: !1,
			width: i ?? 0,
			height: o ?? 0,
			transform: C
		},
		connectionStore: {
			connection: { ...initialConnection },
			connectionClickStartHandle: null
		},
		nodesStore: {
			nodes: y,
			nodesInitialized: S,
			nodeLookup: m,
			parentLookup: h
		},
		edgesStore: {
			edges: v,
			edgeLookup: _,
			connectionLookup: g
		},
		selectionStore: { userSelectionRect: null }
	};
}, fa = (e) => {
	let t = da(e), n = createStore(() => t.viewportStore), r = createStore(() => t.connectionStore), i = createStore(() => t.nodesStore), a = createStore(() => t.edgesStore), o = createStore(() => t.selectionStore), c = initialConnection;
	function l(e) {
		return c.inProgress ? {
			...c,
			to: pointToRendererPoint(c.to, e)
		} : c;
	}
	function u(e) {
		let { connection: t } = r.getState();
		c = e;
		let i = l(n.getState().transform);
		r.setState({ connection: i }), f.getState().pubSub.publishConnection(t, i);
	}
	n.subscribe(({ transform: e }, t) => {
		e !== t.transform && c.inProgress && r.setState({ connection: l(e) });
	});
	let f = createStore((e, l) => {
		let f = 0;
		async function p() {
			let { nodeLookup: t } = i.getState(), { panZoom: r, fitViewOptions: a, fitViewResolver: o, minZoom: s, maxZoom: c } = l(), { width: u, height: d } = n.getState();
			if (!r) return;
			let p = ++f, m = await fitViewport({
				nodes: t,
				width: u,
				height: d,
				panZoom: r,
				minZoom: s,
				maxZoom: c
			}, a);
			p === f && (o?.resolve(m), l().fitViewResolver === o && e({ fitViewResolver: null }));
		}
		return {
			...t.optionsStore,
			setNodes: (t) => {
				let { nodeLookup: n, parentLookup: r } = i.getState(), { nodeOrigin: a, nodeExtent: o, elevateNodesOnSelect: s, fitViewQueued: c, zIndexMode: u, nodesSelectionActive: d, pubSub: f } = l(), { nodesInitialized: m, hasSelectedNodes: h, updatedNodes: g } = adoptUserNodes(t, n, r, {
					nodeOrigin: a,
					nodeExtent: o,
					elevateNodesOnSelect: s,
					checkEquality: !0,
					zIndexMode: u
				}), _ = d && h;
				c && m ? (p(), e({
					fitViewQueued: !1,
					fitViewOptions: void 0,
					nodesSelectionActive: _
				})) : d !== _ && e({ nodesSelectionActive: _ }), i.setState({
					nodes: t,
					nodesInitialized: m
				}), f.publishNodes(g);
			},
			setEdges: (e) => {
				let { connectionLookup: t, edgeLookup: n } = a.getState(), { updatedEdges: r } = updateConnectionLookup(t, n, e);
				a.setState({ edges: e }), l().pubSub.publishEdges(r);
			},
			setDefaultNodesAndEdges: (t, n) => {
				if (t) {
					let { setNodes: n } = l();
					n(t), e({ hasDefaultNodes: !0 });
				}
				if (n) {
					let { setEdges: t } = l();
					t(n), e({ hasDefaultEdges: !0 });
				}
			},
			updateNodeInternals: (t) => {
				let { emitNodeChanges: n, domNode: r, nodeOrigin: a, nodeExtent: o, fitViewQueued: s, zIndexMode: c, pubSub: u } = l(), { nodeLookup: d, parentLookup: f } = i.getState(), { changes: m, updatedInternals: h, updatedNodes: g } = updateNodeInternals(t, d, f, r, a, o, c);
				h && (s && (p(), e({
					fitViewQueued: !1,
					fitViewOptions: void 0
				})), i.setState({}), u.publishNodes(g), n(m));
			},
			updateNodePositions: (e, t = !1) => {
				let n = [], r = [], { nodeLookup: a } = i.getState(), { emitNodeChanges: o, onNodesChangeMiddlewareMap: s } = l();
				for (let [i, o] of e) {
					let e = a.get(i), s = !!(e?.expandParent && e?.parentId && o?.position), l = {
						id: i,
						type: `position`,
						position: s ? {
							x: Math.max(0, o.position.x),
							y: Math.max(0, o.position.y)
						} : o.position,
						dragging: t
					};
					if (e && c.inProgress && c.fromNode.id === e.id) {
						let t = getHandlePosition(e, c.fromHandle, Position.Left, !0);
						u({
							...c,
							from: t
						});
					}
					s && e.parentId && n.push({
						id: i,
						parentId: e.parentId,
						rect: {
							...o.internals.positionAbsolute,
							width: o.measured.width ?? 0,
							height: o.measured.height ?? 0
						}
					}), r.push(l);
				}
				if (n.length > 0) {
					let { parentLookup: e } = i.getState(), { nodeOrigin: t } = l(), o = handleExpandParent(n, a, e, t);
					r.push(...o);
				}
				for (let e of s.values()) r = e(r);
				o(r);
			},
			emitNodeChanges: (e) => {
				if (e.length === 0) return;
				let { debug: t, onNodesChange: n, hasDefaultNodes: r } = l(), a = new NodeChangeset(e);
				if (t && console.log(`React Flow: queue node changes`, e), r) {
					let { nodes: e } = i.getState(), { setNodes: t } = l();
					t(a.applyTo(e));
				}
				n?.(a);
			},
			emitEdgeChanges: (e) => {
				if (e.length === 0) return;
				let { debug: t, hasDefaultEdges: n, onEdgesChange: r } = l(), i = new EdgeChangeset(e);
				if (t && console.log(`React Flow: queue edge changes`, e), n) {
					let { setEdges: e } = l(), { edges: t } = a.getState();
					e(i.applyTo(t));
				}
				r?.(i);
			},
			addSelectedNodes: (e) => {
				let { multiSelectionActive: t, emitNodeChanges: n, emitEdgeChanges: r } = l(), { edgeLookup: o } = a.getState(), { nodeLookup: s } = i.getState();
				t ? n(e.map((e) => selectionChange(e, !0))) : (n(getSelectionChanges(s, /* @__PURE__ */ new Set([...e]))), r(getSelectionChanges(o)));
			},
			addSelectedEdges: (e) => {
				let { multiSelectionActive: t, emitNodeChanges: n, emitEdgeChanges: r } = l(), { edgeLookup: o } = a.getState(), { nodeLookup: s } = i.getState();
				t ? r(e.map((e) => selectionChange(e, !0))) : (r(getSelectionChanges(o, /* @__PURE__ */ new Set([...e]))), n(getSelectionChanges(s, /* @__PURE__ */ new Set())));
			},
			unselectNodesAndEdges: ({ nodes: e, edges: t } = {}) => {
				let { edges: n } = a.getState(), { nodes: r } = i.getState(), { emitNodeChanges: o, emitEdgeChanges: s } = l(), c = e || r, u = t || n, d = [];
				for (let e of c) e.selected && d.push(selectionChange(e.id, !1));
				let f = [];
				for (let e of u) e.selected && f.push(selectionChange(e.id, !1));
				o(d), s(f);
			},
			setMinZoom: (t) => {
				let { panZoom: n, maxZoom: r } = l();
				n?.setScaleExtent([t, r]), e({ minZoom: t });
			},
			setMaxZoom: (t) => {
				let { panZoom: n, minZoom: r } = l();
				n?.setScaleExtent([r, t]), e({ maxZoom: t });
			},
			setTranslateExtent: (t) => {
				l().panZoom?.setTranslateExtent(t), e({ translateExtent: t });
			},
			resetSelectedElements: () => {
				let { edges: e } = a.getState(), { nodes: t } = i.getState(), { emitNodeChanges: n, emitEdgeChanges: r, elementsSelectable: o } = l();
				if (!o) return;
				let s = t.reduce((e, t) => t.selected ? [...e, selectionChange(t.id, !1)] : e, []), c = e.reduce((e, t) => t.selected ? [...e, selectionChange(t.id, !1)] : e, []);
				n(s), r(c);
			},
			setNodeExtent: (t) => {
				let { nodes: n, nodeLookup: r, parentLookup: a } = i.getState(), { nodeOrigin: o, elevateNodesOnSelect: s, nodeExtent: c, zIndexMode: u, pubSub: d } = l();
				if (t[0][0] === c[0][0] && t[0][1] === c[0][1] && t[1][0] === c[1][0] && t[1][1] === c[1][1]) return;
				let { updatedNodes: f } = adoptUserNodes(n, r, a, {
					nodeOrigin: o,
					nodeExtent: t,
					elevateNodesOnSelect: s,
					checkEquality: !1,
					zIndexMode: u
				});
				e({ nodeExtent: t }), i.setState({}), d.publishNodes(f);
			},
			panBy: (e) => {
				let { transform: t, width: r, height: i } = n.getState(), { panZoom: a, translateExtent: o } = l();
				return panBy({
					delta: e,
					panZoom: a,
					transform: t,
					translateExtent: o,
					width: r,
					height: i
				});
			},
			setCenter: async (e, t, r) => {
				let { width: i, height: a } = n.getState(), { maxZoom: o, panZoom: s } = l();
				if (!s) return !1;
				let c = r?.zoom === void 0 ? o : r.zoom;
				return s.setViewport({
					x: i / 2 - e * c,
					y: a / 2 - t * c,
					zoom: c
				}, {
					duration: r?.duration,
					ease: r?.ease,
					interpolate: r?.interpolate
				});
			},
			cancelConnection: () => u(initialConnection),
			updateConnection: (e) => u(e),
			updateConnectionClickStart: (e) => {
				r.setState({ connectionClickStartHandle: e }), l().pubSub.publishConnectionClickStart();
			},
			reset: () => {
				let t = da();
				n.setState(t.viewportStore), c = initialConnection, r.setState(t.connectionStore), i.setState(t.nodesStore), a.setState(t.edgesStore), o.setState(t.selectionStore);
				let { pubSub: s } = l();
				e({
					...t.optionsStore,
					pubSub: s
				}), s.reset();
			}
		};
	});
	return {
		optionsStore: f,
		viewportStore: n,
		connectionStore: r,
		nodesStore: i,
		edgesStore: a,
		selectionStore: o
	};
};
function pa(t) {
	let n = (0, import_dist.c)(19), { initialNodes: r, initialEdges: i, defaultNodes: a, defaultEdges: o, initialWidth: s, initialHeight: c, initialMinZoom: l, initialMaxZoom: u, initialFitViewOptions: d, fitView: f, nodeOrigin: p, nodeExtent: m, zIndexMode: h, children: g } = t, _;
	n[0] !== o || n[1] !== a || n[2] !== i || n[3] !== f || n[4] !== d || n[5] !== c || n[6] !== u || n[7] !== l || n[8] !== m || n[9] !== p || n[10] !== r || n[11] !== s || n[12] !== h ? (_ = () => fa({
		nodes: r,
		edges: i,
		defaultNodes: a,
		defaultEdges: o,
		width: s,
		height: c,
		fitView: f,
		minZoom: l,
		maxZoom: u,
		fitViewOptions: d,
		nodeOrigin: p,
		nodeExtent: m,
		zIndexMode: h
	}), n[0] = o, n[1] = a, n[2] = i, n[3] = f, n[4] = d, n[5] = c, n[6] = u, n[7] = l, n[8] = m, n[9] = p, n[10] = r, n[11] = s, n[12] = h, n[13] = _) : _ = n[13];
	let [v] = (0, react.useState)(_), y;
	n[14] === g ? y = n[15] : (y = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(yn$1, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ir$1, { children: g }) }), n[14] = g, n[15] = y);
	let b;
	return n[16] !== v || n[17] !== y ? (b = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(yt$1, {
		value: v,
		children: y
	}), n[16] = v, n[17] = y, n[18] = b) : b = n[18], b;
}
function ma(t) {
	let n = (0, import_dist.c)(17), { children: r, nodes: i, edges: a, defaultNodes: o, defaultEdges: s, width: c, height: l, fitView: u, fitViewOptions: d, minZoom: f, maxZoom: p, nodeOrigin: m, nodeExtent: h, zIndexMode: g } = t;
	if ((0, react.useContext)(vt$1)) {
		let e;
		return n[0] === r ? e = n[1] : (e = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_jsx_runtime.Fragment, { children: r }), n[0] = r, n[1] = e), e;
	}
	let _;
	return n[2] !== r || n[3] !== s || n[4] !== o || n[5] !== a || n[6] !== u || n[7] !== d || n[8] !== l || n[9] !== p || n[10] !== f || n[11] !== h || n[12] !== m || n[13] !== i || n[14] !== c || n[15] !== g ? (_ = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(pa, {
		initialNodes: i,
		initialEdges: a,
		defaultNodes: o,
		defaultEdges: s,
		initialWidth: c,
		initialHeight: l,
		fitView: u,
		initialFitViewOptions: d,
		initialMinZoom: f,
		initialMaxZoom: p,
		nodeOrigin: m,
		nodeExtent: h,
		zIndexMode: g,
		children: r
	}), n[2] = r, n[3] = s, n[4] = o, n[5] = a, n[6] = u, n[7] = d, n[8] = l, n[9] = p, n[10] = f, n[11] = h, n[12] = m, n[13] = i, n[14] = c, n[15] = g, n[16] = _) : _ = n[16], _;
}
const ha = {
	width: `100%`,
	height: `100%`,
	overflow: `hidden`,
	position: `relative`,
	zIndex: 0
};
function ga(n, i) {
	let a = (0, import_dist.c)(294), o, s, c, l, u, d, f, m, h, g, _, v, b, x, S, C, w, T, E, D, O, k, A, j, M, N, P, F, I, L, R, ee, z, B, V, H, U, W, G, K, q, J, Y, X, te, ne, re, ie, ae, oe, se, ce, le, ue, de, fe, pe, me, he, ge, _e, ve, ye, be, xe, Se, Ce, we, Te, Ee, De, Oe, ke, je, Me, Ne, Pe, Fe, Le, Re, ze, Be, Ve, He, Ue, We, Ge, Ke, qe, Je, Ye, Xe, Ze, Qe, $e, et, tt, nt, rt, it, at, ot, st, ct, lt, ut, dt, ft, pt, ht, gt, _t, vt, yt, bt, xt, St, Ct, Q, $, wt, Tt, Et, Dt, Ot, kt, At;
	a[0] === n ? (o = a[1], s = a[2], c = a[3], l = a[4], u = a[5], d = a[6], f = a[7], m = a[8], h = a[9], g = a[10], _ = a[11], v = a[12], b = a[13], x = a[14], S = a[15], C = a[16], w = a[17], T = a[18], E = a[19], D = a[20], O = a[21], k = a[22], A = a[23], j = a[24], M = a[25], N = a[26], P = a[27], F = a[28], I = a[29], L = a[30], R = a[31], ee = a[32], z = a[33], B = a[34], V = a[35], H = a[36], U = a[37], W = a[38], G = a[39], K = a[40], q = a[41], J = a[42], Y = a[43], X = a[44], te = a[45], ne = a[46], re = a[47], ie = a[48], ae = a[49], oe = a[50], se = a[51], ce = a[52], le = a[53], ue = a[54], de = a[55], fe = a[56], pe = a[57], me = a[58], he = a[59], ge = a[60], _e = a[61], ve = a[62], ye = a[63], be = a[64], xe = a[65], Se = a[66], Ce = a[67], we = a[68], Te = a[69], Ee = a[70], De = a[71], Oe = a[72], ke = a[73], je = a[74], Me = a[75], Ne = a[76], Pe = a[77], Fe = a[78], Le = a[79], Re = a[80], ze = a[81], Be = a[82], Ve = a[83], He = a[84], Ue = a[85], We = a[86], Ge = a[87], Ke = a[88], qe = a[89], Je = a[90], Ye = a[91], Xe = a[92], Ze = a[93], Qe = a[94], $e = a[95], et = a[96], tt = a[97], nt = a[98], rt = a[99], it = a[100], at = a[101], ot = a[102], st = a[103], ct = a[104], lt = a[105], ut = a[106], dt = a[107], ft = a[108], pt = a[109], ht = a[110], gt = a[111], _t = a[112], vt = a[113], yt = a[114], bt = a[115], xt = a[116], St = a[117], Ct = a[118], Q = a[119], $ = a[120], wt = a[121], Tt = a[122], Et = a[123], Dt = a[124], Ot = a[125], kt = a[126], At = a[127]) : ({nodes: z, edges: O, defaultNodes: E, defaultEdges: T, className: m, nodeTypes: ee, edgeTypes: D, onNodeClick: pe, onEdgeClick: X, onInit: le, onMove: ue, onMoveStart: fe, onMoveEnd: de, onConnect: K, onConnectStart: J, onConnectEnd: q, onClickConnectStart: G, onClickConnectEnd: W, onNodeMouseEnter: ye, onNodeMouseMove: xe, onNodeMouseLeave: be, onNodeContextMenu: me, onNodeDoubleClick: he, onNodeDragStart: _e, onNodeDrag: ge, onNodeDragStop: ve, onNodesDelete: Ce, onEdgesDelete: se, onDelete: Y, onSelectionChange: Fe, onSelectionDragStart: ze, onSelectionDrag: Re, onSelectionDragStop: Be, onSelectionContextMenu: Le, onSelectionStart: He, onSelectionEnd: Ve, onBeforeDelete: U, connectionMode: x, connectionLineType: Xe, connectionLineStyle: b, connectionLineComponent: _, connectionLineContainerStyle: v, deleteKeyCode: st, selectionKeyCode: yt, selectionOnDrag: $, selectionMode: wt, panActivationKeyCode: Tt, multiSelectionKeyCode: Et, zoomActivationKeyCode: Dt, snapToGrid: Je, snapGrid: qe, onlyRenderVisibleElements: Ot, selectNodesOnDrag: Ke, nodesDraggable: V, autoPanOnNodeFocus: u, nodesConnectable: B, nodesFocusable: H, nodeOrigin: Ze, edgesFocusable: k, edgesReconnectable: A, elementsSelectable: Qe, defaultViewport: $e, minZoom: et, maxZoom: tt, translateExtent: nt, preventScrolling: rt, nodeExtent: R, defaultMarkerColor: it, zoomOnScroll: at, zoomOnPinch: ot, panOnScroll: ct, panOnScrollSpeed: lt, panOnScrollMode: ut, zoomOnDoubleClick: dt, panOnDrag: ft, onPaneClick: we, onPaneMouseEnter: Ee, onPaneMouseMove: Oe, onPaneMouseLeave: De, onPaneScroll: ke, onPaneContextMenu: Te, paneDragThreshold: pt, children: f, onReconnect: je, onReconnectStart: Ne, onReconnectEnd: Me, onEdgeContextMenu: te, onEdgeDoubleClick: ne, onEdgeMouseEnter: re, onEdgeMouseMove: ae, onEdgeMouseLeave: ie, reconnectRadius: ht, onNodesChange: Se, onEdgesChange: oe, noDragClassName: gt, noWheelClassName: _t, noPanClassName: vt, fitView: j, fitViewOptions: M, connectOnClick: h, attributionPosition: s, proOptions: We, defaultEdgeOptions: w, elevateNodesOnSelect: bt, elevateEdgesOnSelect: xt, disableKeyboardA11y: St, autoPanOnConnect: c, autoPanOnNodeDrag: l, autoPanOnSelection: Ct, autoPanSpeed: d, connectionRadius: S, isValidConnection: I, onError: ce, style: Ye, id: F, nodeDragThreshold: L, connectionDragThreshold: g, viewport: kt, onViewportChange: Ue, width: At, height: P, forceColorMode: N, debug: C, onScroll: Pe, ariaLabelConfig: o, zIndexMode: Q, ...Ge} = n, a[0] = n, a[1] = o, a[2] = s, a[3] = c, a[4] = l, a[5] = u, a[6] = d, a[7] = f, a[8] = m, a[9] = h, a[10] = g, a[11] = _, a[12] = v, a[13] = b, a[14] = x, a[15] = S, a[16] = C, a[17] = w, a[18] = T, a[19] = E, a[20] = D, a[21] = O, a[22] = k, a[23] = A, a[24] = j, a[25] = M, a[26] = N, a[27] = P, a[28] = F, a[29] = I, a[30] = L, a[31] = R, a[32] = ee, a[33] = z, a[34] = B, a[35] = V, a[36] = H, a[37] = U, a[38] = W, a[39] = G, a[40] = K, a[41] = q, a[42] = J, a[43] = Y, a[44] = X, a[45] = te, a[46] = ne, a[47] = re, a[48] = ie, a[49] = ae, a[50] = oe, a[51] = se, a[52] = ce, a[53] = le, a[54] = ue, a[55] = de, a[56] = fe, a[57] = pe, a[58] = me, a[59] = he, a[60] = ge, a[61] = _e, a[62] = ve, a[63] = ye, a[64] = be, a[65] = xe, a[66] = Se, a[67] = Ce, a[68] = we, a[69] = Te, a[70] = Ee, a[71] = De, a[72] = Oe, a[73] = ke, a[74] = je, a[75] = Me, a[76] = Ne, a[77] = Pe, a[78] = Fe, a[79] = Le, a[80] = Re, a[81] = ze, a[82] = Be, a[83] = Ve, a[84] = He, a[85] = Ue, a[86] = We, a[87] = Ge, a[88] = Ke, a[89] = qe, a[90] = Je, a[91] = Ye, a[92] = Xe, a[93] = Ze, a[94] = Qe, a[95] = $e, a[96] = et, a[97] = tt, a[98] = nt, a[99] = rt, a[100] = it, a[101] = at, a[102] = ot, a[103] = st, a[104] = ct, a[105] = lt, a[106] = ut, a[107] = dt, a[108] = ft, a[109] = pt, a[110] = ht, a[111] = gt, a[112] = _t, a[113] = vt, a[114] = yt, a[115] = bt, a[116] = xt, a[117] = St, a[118] = Ct, a[119] = Q, a[120] = $, a[121] = wt, a[122] = Tt, a[123] = Et, a[124] = Dt, a[125] = Ot, a[126] = kt, a[127] = At);
	let jt = Xe === void 0 ? ConnectionLineType.Bezier : Xe, Mt = st === void 0 ? `Backspace` : st, Nt = yt === void 0 ? `Shift` : yt, Pt = $ !== void 0 && $, Ft = wt === void 0 ? SelectionMode.Full : wt, Lt = Tt === void 0 ? `Space` : Tt, Rt = Et === void 0 ? isMacOs() ? `Meta` : `Control` : Et, zt = Dt === void 0 ? isMacOs() ? `Meta` : `Control` : Dt, Vt = Ot !== void 0 && Ot, Ht = Ze === void 0 ? Yt$1 : Ze, Ut = Qe === void 0 || Qe, Wt = $e === void 0 ? Xt$1 : $e, Gt = et === void 0 ? .5 : et, Kt = tt === void 0 ? 2 : tt, qt = nt === void 0 ? infiniteExtent : nt, Zt = rt === void 0 || rt, Qt = it === void 0 ? `#b1b1b7` : it, en = at === void 0 || at, tn = ot === void 0 || ot, nn = ct !== void 0 && ct, rn = lt === void 0 ? .5 : lt, an = ut === void 0 ? PanOnScrollMode.Free : ut, on = dt === void 0 || dt, sn = ft === void 0 || ft, cn = pt === void 0 ? 1 : pt, ln = ht === void 0 ? 10 : ht, un = gt === void 0 ? `nodrag` : gt, dn = _t === void 0 ? `nowheel` : _t, fn = vt === void 0 ? `nopan` : vt, pn = bt === void 0 || bt, mn = xt === void 0 || xt, hn = St !== void 0 && St, gn = Ct === void 0 || Ct, _n = Q === void 0 ? `basic` : Q, vn = F || `1`, yn;
	a[128] === Pe ? yn = a[129] : (yn = (e) => {
		e.currentTarget.scrollTo({
			top: 0,
			left: 0,
			behavior: `instant`
		}), Pe?.(e);
	}, a[128] = Pe, a[129] = yn);
	let bn = yn, xn;
	a[130] === Ye ? xn = a[131] : (xn = {
		...Ye,
		...ha
	}, a[130] = Ye, a[131] = xn);
	let Sn;
	a[132] !== m || a[133] !== N ? (Sn = cc([
		`react-flow`,
		N,
		m
	]), a[132] = m, a[133] = N, a[134] = Sn) : Sn = a[134];
	let Cn;
	a[135] !== o || a[136] !== c || a[137] !== l || a[138] !== u || a[139] !== d || a[140] !== h || a[141] !== g || a[142] !== x || a[143] !== S || a[144] !== C || a[145] !== w || a[146] !== T || a[147] !== E || a[148] !== O || a[149] !== k || a[150] !== A || a[151] !== Ut || a[152] !== mn || a[153] !== pn || a[154] !== j || a[155] !== M || a[156] !== I || a[157] !== Kt || a[158] !== Gt || a[159] !== fn || a[160] !== L || a[161] !== R || a[162] !== Ht || a[163] !== z || a[164] !== B || a[165] !== V || a[166] !== H || a[167] !== U || a[168] !== W || a[169] !== G || a[170] !== K || a[171] !== q || a[172] !== J || a[173] !== Y || a[174] !== oe || a[175] !== se || a[176] !== ce || a[177] !== ue || a[178] !== de || a[179] !== fe || a[180] !== ge || a[181] !== _e || a[182] !== ve || a[183] !== Se || a[184] !== Ce || a[185] !== Re || a[186] !== ze || a[187] !== Be || a[188] !== vn || a[189] !== Ke || a[190] !== qe || a[191] !== Je || a[192] !== qt || a[193] !== _n ? (Cn = /* @__PURE__ */ (0, import_jsx_runtime.jsx)($t$1, {
		nodes: z,
		edges: O,
		defaultNodes: E,
		defaultEdges: T,
		onConnect: K,
		onConnectStart: J,
		onConnectEnd: q,
		onClickConnectStart: G,
		onClickConnectEnd: W,
		nodesDraggable: V,
		autoPanOnNodeFocus: u,
		nodesConnectable: B,
		nodesFocusable: H,
		edgesFocusable: k,
		edgesReconnectable: A,
		elementsSelectable: Ut,
		elevateNodesOnSelect: pn,
		elevateEdgesOnSelect: mn,
		minZoom: Gt,
		maxZoom: Kt,
		nodeExtent: R,
		onNodesChange: Se,
		onEdgesChange: oe,
		snapToGrid: Je,
		snapGrid: qe,
		connectionMode: x,
		translateExtent: qt,
		connectOnClick: h,
		defaultEdgeOptions: w,
		fitView: j,
		fitViewOptions: M,
		onNodesDelete: Ce,
		onEdgesDelete: se,
		onDelete: Y,
		onNodeDragStart: _e,
		onNodeDrag: ge,
		onNodeDragStop: ve,
		onSelectionDrag: Re,
		onSelectionDragStart: ze,
		onSelectionDragStop: Be,
		onMove: ue,
		onMoveStart: fe,
		onMoveEnd: de,
		noPanClassName: fn,
		nodeOrigin: Ht,
		rfId: vn,
		autoPanOnConnect: c,
		autoPanOnNodeDrag: l,
		autoPanSpeed: d,
		onError: ce,
		connectionRadius: S,
		isValidConnection: I,
		selectNodesOnDrag: Ke,
		nodeDragThreshold: L,
		connectionDragThreshold: g,
		onBeforeDelete: U,
		debug: C,
		ariaLabelConfig: o,
		zIndexMode: _n
	}), a[135] = o, a[136] = c, a[137] = l, a[138] = u, a[139] = d, a[140] = h, a[141] = g, a[142] = x, a[143] = S, a[144] = C, a[145] = w, a[146] = T, a[147] = E, a[148] = O, a[149] = k, a[150] = A, a[151] = Ut, a[152] = mn, a[153] = pn, a[154] = j, a[155] = M, a[156] = I, a[157] = Kt, a[158] = Gt, a[159] = fn, a[160] = L, a[161] = R, a[162] = Ht, a[163] = z, a[164] = B, a[165] = V, a[166] = H, a[167] = U, a[168] = W, a[169] = G, a[170] = K, a[171] = q, a[172] = J, a[173] = Y, a[174] = oe, a[175] = se, a[176] = ce, a[177] = ue, a[178] = de, a[179] = fe, a[180] = ge, a[181] = _e, a[182] = ve, a[183] = Se, a[184] = Ce, a[185] = Re, a[186] = ze, a[187] = Be, a[188] = vn, a[189] = Ke, a[190] = qe, a[191] = Je, a[192] = qt, a[193] = _n, a[194] = Cn) : Cn = a[194];
	let wn;
	a[195] !== gn || a[196] !== _ || a[197] !== v || a[198] !== b || a[199] !== jt || a[200] !== Qt || a[201] !== Wt || a[202] !== Mt || a[203] !== hn || a[204] !== D || a[205] !== Kt || a[206] !== Gt || a[207] !== Rt || a[208] !== un || a[209] !== fn || a[210] !== dn || a[211] !== R || a[212] !== ee || a[213] !== V || a[214] !== X || a[215] !== te || a[216] !== ne || a[217] !== re || a[218] !== ie || a[219] !== ae || a[220] !== le || a[221] !== pe || a[222] !== me || a[223] !== he || a[224] !== ye || a[225] !== be || a[226] !== xe || a[227] !== we || a[228] !== Te || a[229] !== Ee || a[230] !== De || a[231] !== Oe || a[232] !== ke || a[233] !== je || a[234] !== Me || a[235] !== Ne || a[236] !== Le || a[237] !== Ve || a[238] !== He || a[239] !== Ue || a[240] !== Vt || a[241] !== Lt || a[242] !== sn || a[243] !== nn || a[244] !== an || a[245] !== rn || a[246] !== cn || a[247] !== Zt || a[248] !== ln || a[249] !== vn || a[250] !== Nt || a[251] !== Ft || a[252] !== Pt || a[253] !== qt || a[254] !== kt || a[255] !== zt || a[256] !== on || a[257] !== tn || a[258] !== en ? (wn = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(na, {
		onInit: le,
		onNodeClick: pe,
		onEdgeClick: X,
		onNodeMouseEnter: ye,
		onNodeMouseMove: xe,
		onNodeMouseLeave: be,
		onNodeContextMenu: me,
		onNodeDoubleClick: he,
		nodeTypes: ee,
		edgeTypes: D,
		connectionLineType: jt,
		connectionLineStyle: b,
		connectionLineComponent: _,
		connectionLineContainerStyle: v,
		selectionKeyCode: Nt,
		selectionOnDrag: Pt,
		selectionMode: Ft,
		deleteKeyCode: Mt,
		multiSelectionKeyCode: Rt,
		panActivationKeyCode: Lt,
		zoomActivationKeyCode: zt,
		onlyRenderVisibleElements: Vt,
		defaultViewport: Wt,
		translateExtent: qt,
		minZoom: Gt,
		maxZoom: Kt,
		preventScrolling: Zt,
		zoomOnScroll: en,
		zoomOnPinch: tn,
		zoomOnDoubleClick: on,
		panOnScroll: nn,
		panOnScrollSpeed: rn,
		panOnScrollMode: an,
		panOnDrag: sn,
		autoPanOnSelection: gn,
		onPaneClick: we,
		onPaneMouseEnter: Ee,
		onPaneMouseMove: Oe,
		onPaneMouseLeave: De,
		onPaneScroll: ke,
		onPaneContextMenu: Te,
		paneDragThreshold: cn,
		onSelectionContextMenu: Le,
		onSelectionStart: He,
		onSelectionEnd: Ve,
		onReconnect: je,
		onReconnectStart: Ne,
		onReconnectEnd: Me,
		onEdgeContextMenu: te,
		onEdgeDoubleClick: ne,
		onEdgeMouseEnter: re,
		onEdgeMouseMove: ae,
		onEdgeMouseLeave: ie,
		reconnectRadius: ln,
		defaultMarkerColor: Qt,
		noDragClassName: un,
		noWheelClassName: dn,
		noPanClassName: fn,
		rfId: vn,
		disableKeyboardA11y: hn,
		nodeExtent: R,
		viewport: kt,
		onViewportChange: Ue,
		nodesDraggable: V
	}), a[195] = gn, a[196] = _, a[197] = v, a[198] = b, a[199] = jt, a[200] = Qt, a[201] = Wt, a[202] = Mt, a[203] = hn, a[204] = D, a[205] = Kt, a[206] = Gt, a[207] = Rt, a[208] = un, a[209] = fn, a[210] = dn, a[211] = R, a[212] = ee, a[213] = V, a[214] = X, a[215] = te, a[216] = ne, a[217] = re, a[218] = ie, a[219] = ae, a[220] = le, a[221] = pe, a[222] = me, a[223] = he, a[224] = ye, a[225] = be, a[226] = xe, a[227] = we, a[228] = Te, a[229] = Ee, a[230] = De, a[231] = Oe, a[232] = ke, a[233] = je, a[234] = Me, a[235] = Ne, a[236] = Le, a[237] = Ve, a[238] = He, a[239] = Ue, a[240] = Vt, a[241] = Lt, a[242] = sn, a[243] = nn, a[244] = an, a[245] = rn, a[246] = cn, a[247] = Zt, a[248] = ln, a[249] = vn, a[250] = Nt, a[251] = Ft, a[252] = Pt, a[253] = qt, a[254] = kt, a[255] = zt, a[256] = on, a[257] = tn, a[258] = en, a[259] = wn) : wn = a[259];
	let Tn;
	a[260] === Fe ? Tn = a[261] : (Tn = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Jt$1, { onSelectionChange: Fe }), a[260] = Fe, a[261] = Tn);
	let En;
	a[262] !== s || a[263] !== We ? (En = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Bt$1, {
		proOptions: We,
		position: s
	}), a[262] = s, a[263] = We, a[264] = En) : En = a[264];
	let Dn;
	a[265] !== hn || a[266] !== vn ? (Dn = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(It$1, {
		rfId: vn,
		disableKeyboardA11y: hn
	}), a[265] = hn, a[266] = vn, a[267] = Dn) : Dn = a[267];
	let On;
	a[268] !== f || a[269] !== O || a[270] !== j || a[271] !== M || a[272] !== P || a[273] !== Kt || a[274] !== Gt || a[275] !== R || a[276] !== Ht || a[277] !== z || a[278] !== Cn || a[279] !== wn || a[280] !== Tn || a[281] !== En || a[282] !== Dn || a[283] !== At || a[284] !== _n ? (On = /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(ma, {
		nodes: z,
		edges: O,
		width: At,
		height: P,
		fitView: j,
		fitViewOptions: M,
		minZoom: Gt,
		maxZoom: Kt,
		nodeOrigin: Ht,
		nodeExtent: R,
		zIndexMode: _n,
		children: [
			Cn,
			wn,
			Tn,
			f,
			En,
			Dn
		]
	}), a[268] = f, a[269] = O, a[270] = j, a[271] = M, a[272] = P, a[273] = Kt, a[274] = Gt, a[275] = R, a[276] = Ht, a[277] = z, a[278] = Cn, a[279] = wn, a[280] = Tn, a[281] = En, a[282] = Dn, a[283] = At, a[284] = _n, a[285] = On) : On = a[285];
	let kn;
	return a[286] !== F || a[287] !== i || a[288] !== Ge || a[289] !== xn || a[290] !== Sn || a[291] !== On || a[292] !== bn ? (kn = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`div`, {
		"data-testid": `rf__wrapper`,
		...Ge,
		onScroll: bn,
		style: xn,
		ref: i,
		className: Sn,
		id: F,
		role: `application`,
		children: On
	}), a[286] = F, a[287] = i, a[288] = Ge, a[289] = xn, a[290] = Sn, a[291] = On, a[292] = bn, a[293] = kn) : kn = a[293], kn;
}
var _a = pn$1(ga);
const Oa = (e) => (t) => {
	if (!e.includeHiddenNodes) return t.nodesInitialized;
	if (t.nodeLookup.size === 0) return !1;
	for (let [, { internals: e }] of t.nodeLookup) if (e.handleBounds === void 0 || !nodeHasDimensions(e.userNode)) return !1;
	return !0;
};
function ka(t) {
	let n = (0, import_dist.c)(4), r;
	n[0] === t ? r = n[1] : (r = t === void 0 ? { includeHiddenNodes: !1 } : t, n[0] = t, n[1] = r);
	let i = r, a;
	return n[2] === i ? a = n[3] : (a = Oa(i), n[2] = i, n[3] = a), Et$1(a);
}
errorMessages.error014();
function Ia(n) {
	let r = (0, import_dist.c)(7), { dimensions: i, lineWidth: a, variant: o, className: s } = n, c = `M${i[0] / 2} 0 V${i[1]} M0 ${i[1] / 2} H${i[0]}`, l;
	r[0] !== s || r[1] !== o ? (l = cc([
		`react-flow__background-pattern`,
		o,
		s
	]), r[0] = s, r[1] = o, r[2] = l) : l = r[2];
	let u;
	return r[3] !== a || r[4] !== c || r[5] !== l ? (u = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`path`, {
		strokeWidth: a,
		d: c,
		className: l
	}), r[3] = a, r[4] = c, r[5] = l, r[6] = u) : u = r[6], u;
}
function La(n) {
	let r = (0, import_dist.c)(5), { radius: i, className: a } = n, o;
	r[0] === a ? o = r[1] : (o = cc([
		`react-flow__background-pattern`,
		`dots`,
		a
	]), r[0] = a, r[1] = o);
	let s;
	return r[2] !== i || r[3] !== o ? (s = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`circle`, {
		cx: i,
		cy: i,
		r: i,
		className: o
	}), r[2] = i, r[3] = o, r[4] = s) : s = r[4], s;
}
const za = {
	dots: 1,
	lines: 1,
	cross: 6
};
function Ba(n) {
	let r = (0, import_dist.c)(42), { id: i, variant: a, gap: o, size: s, lineWidth: c, offset: l, color: u, bgColor: d, style: f, className: p, patternClassName: m } = n, h = a === void 0 ? `dots` : a, g = o === void 0 ? 20 : o, _ = c === void 0 ? 1 : c, v = l === void 0 ? 0 : l, y = (0, react.useRef)(null), b = `pattern-${Q$1(Ha)}`, x = wt$1(Va), S = s || za[h], C = h === `dots`, w = h === `cross`, T;
	r[0] === g ? T = r[1] : (T = Array.isArray(g) ? g : [g, g], r[0] = g, r[1] = T);
	let E = T, D = E[0] * x[2] || 1, O = E[1] * x[2] || 1, k;
	r[2] !== D || r[3] !== O ? (k = [D, O], r[2] = D, r[3] = O, r[4] = k) : k = r[4];
	let A = k, j = S * x[2], M;
	r[5] === v ? M = r[6] : (M = Array.isArray(v) ? v : [v, v], r[5] = v, r[6] = M);
	let N = M, P;
	r[7] !== w || r[8] !== A || r[9] !== j ? (P = w ? [j, j] : A, r[7] = w, r[8] = A, r[9] = j, r[10] = P) : P = r[10];
	let F = P, I = N[0] * x[2] + F[0] / 2, L = N[1] * x[2] + F[1] / 2, R;
	r[11] !== I || r[12] !== L ? (R = [I, L], r[11] = I, r[12] = L, r[13] = R) : R = r[13];
	let ee = R, z = `${b}${i || ``}`, B;
	r[14] === p ? B = r[15] : (B = cc([`react-flow__background`, p]), r[14] = p, r[15] = B);
	let V;
	r[16] !== d || r[17] !== u || r[18] !== f ? (V = {
		...f,
		...Pn$1,
		"--xy-background-color-props": d,
		"--xy-background-pattern-color-props": u
	}, r[16] = d, r[17] = u, r[18] = f, r[19] = V) : V = r[19];
	let H = V, U = x[0] % A[0], W = x[1] % A[1], G = `translate(-${ee[0]},-${ee[1]})`, K;
	r[20] !== C || r[21] !== _ || r[22] !== m || r[23] !== F || r[24] !== j || r[25] !== h ? (K = C ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(La, {
		radius: j / 2,
		className: m
	}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Ia, {
		dimensions: F,
		lineWidth: _,
		variant: h,
		className: m
	}), r[20] = C, r[21] = _, r[22] = m, r[23] = F, r[24] = j, r[25] = h, r[26] = K) : K = r[26];
	let q;
	r[27] !== z || r[28] !== A[0] || r[29] !== A[1] || r[30] !== U || r[31] !== W || r[32] !== G || r[33] !== K ? (q = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`pattern`, {
		id: z,
		x: U,
		y: W,
		width: A[0],
		height: A[1],
		patternUnits: `userSpaceOnUse`,
		patternTransform: G,
		children: K
	}), r[27] = z, r[28] = A[0], r[29] = A[1], r[30] = U, r[31] = W, r[32] = G, r[33] = K, r[34] = q) : q = r[34];
	let J = `url(#${z})`, Y;
	r[35] === J ? Y = r[36] : (Y = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`rect`, {
		x: `0`,
		y: `0`,
		width: `100%`,
		height: `100%`,
		fill: J
	}), r[35] = J, r[36] = Y);
	let X;
	return r[37] !== B || r[38] !== H || r[39] !== q || r[40] !== Y ? (X = /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(`svg`, {
		className: B,
		style: H,
		ref: y,
		"data-testid": `rf__background`,
		children: [q, Y]
	}), r[37] = B, r[38] = H, r[39] = q, r[40] = Y, r[41] = X) : X = r[41], X;
}
function Va(e) {
	return e.transform;
}
function Ha(e) {
	return e.rfId;
}
Ba.displayName = `Background`;
const Ua = (0, react.memo)(Ba);
function Wa() {
	let t = (0, import_dist.c)(1), n;
	return t[0] === Symbol.for(`react.memo_cache_sentinel`) ? (n = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`svg`, {
		xmlns: `http://www.w3.org/2000/svg`,
		viewBox: `0 0 32 32`,
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`path`, { d: `M32 18.133H18.133V32h-4.266V18.133H0v-4.266h13.867V0h4.266v13.867H32z` })
	}), t[0] = n) : n = t[0], n;
}
function Ga() {
	let t = (0, import_dist.c)(1), n;
	return t[0] === Symbol.for(`react.memo_cache_sentinel`) ? (n = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`svg`, {
		xmlns: `http://www.w3.org/2000/svg`,
		viewBox: `0 0 32 5`,
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`path`, { d: `M0 0h32v4.2H0z` })
	}), t[0] = n) : n = t[0], n;
}
function Ka() {
	let t = (0, import_dist.c)(1), n;
	return t[0] === Symbol.for(`react.memo_cache_sentinel`) ? (n = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`svg`, {
		xmlns: `http://www.w3.org/2000/svg`,
		viewBox: `0 0 32 30`,
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`path`, { d: `M3.692 4.63c0-.53.4-.938.939-.938h5.215V0H4.708C2.13 0 0 2.054 0 4.63v5.216h3.692V4.631zM27.354 0h-5.2v3.692h5.17c.53 0 .984.4.984.939v5.215H32V4.631A4.624 4.624 0 0027.354 0zm.954 24.83c0 .532-.4.94-.939.94h-5.215v3.768h5.215c2.577 0 4.631-2.13 4.631-4.707v-5.139h-3.692v5.139zm-23.677.94c-.531 0-.939-.4-.939-.94v-5.138H0v5.139c0 2.577 2.13 4.707 4.708 4.707h5.138V25.77H4.631z` })
	}), t[0] = n) : n = t[0], n;
}
function qa() {
	let t = (0, import_dist.c)(1), n;
	return t[0] === Symbol.for(`react.memo_cache_sentinel`) ? (n = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`svg`, {
		xmlns: `http://www.w3.org/2000/svg`,
		viewBox: `0 0 25 32`,
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`path`, { d: `M21.333 10.667H19.81V7.619C19.81 3.429 16.38 0 12.19 0 8 0 4.571 3.429 4.571 7.619v3.048H3.048A3.056 3.056 0 000 13.714v15.238A3.056 3.056 0 003.048 32h18.285a3.056 3.056 0 003.048-3.048V13.714a3.056 3.056 0 00-3.048-3.047zM12.19 24.533a3.056 3.056 0 01-3.047-3.047 3.056 3.056 0 013.047-3.048 3.056 3.056 0 013.048 3.048 3.056 3.056 0 01-3.048 3.047zm4.724-13.866H7.467V7.619c0-2.59 2.133-4.724 4.723-4.724 2.591 0 4.724 2.133 4.724 4.724v3.048z` })
	}), t[0] = n) : n = t[0], n;
}
function Ja() {
	let t = (0, import_dist.c)(1), n;
	return t[0] === Symbol.for(`react.memo_cache_sentinel`) ? (n = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`svg`, {
		xmlns: `http://www.w3.org/2000/svg`,
		viewBox: `0 0 25 32`,
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`path`, { d: `M21.333 10.667H19.81V7.619C19.81 3.429 16.38 0 12.19 0c-4.114 1.828-1.37 2.133.305 2.438 1.676.305 4.42 2.59 4.42 5.181v3.048H3.047A3.056 3.056 0 000 13.714v15.238A3.056 3.056 0 003.048 32h18.285a3.056 3.056 0 003.048-3.048V13.714a3.056 3.056 0 00-3.048-3.047zM12.19 24.533a3.056 3.056 0 01-3.047-3.047 3.056 3.056 0 013.047-3.048 3.056 3.056 0 013.048 3.048 3.056 3.056 0 01-3.048 3.047z` })
	}), t[0] = n) : n = t[0], n;
}
function Ya(n) {
	let r = (0, import_dist.c)(10), i, a, o;
	r[0] === n ? (i = r[1], a = r[2], o = r[3]) : ({children: i, className: a, ...o} = n, r[0] = n, r[1] = i, r[2] = a, r[3] = o);
	let s;
	r[4] === a ? s = r[5] : (s = cc([`react-flow__controls-button`, a]), r[4] = a, r[5] = s);
	let c;
	return r[6] !== i || r[7] !== o || r[8] !== s ? (c = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`button`, {
		type: `button`,
		className: s,
		...o,
		children: i
	}), r[6] = i, r[7] = o, r[8] = s, r[9] = c) : c = r[9], c;
}
function Xa(n) {
	let r = (0, import_dist.c)(46), { style: i, showZoom: a, showFitView: o, showInteractive: s, fitViewOptions: c, onZoomIn: l, onZoomOut: u, onFitView: d, onInteractiveChange: f, className: p, children: m, position: h, orientation: g, "aria-label": _ } = n, v = a === void 0 || a, y = o === void 0 || o, b = s === void 0 || s, x = h === void 0 ? `bottom-left` : h, S = g === void 0 ? `vertical` : g, { optionsStore: C } = $$1(), w = Q$1(no), T = Q$1(to), E = Q$1(eo), D = Q$1($a), O = Q$1(Qa), k = Q$1(Za), A = w || T || E, j;
	r[0] === D ? j = r[1] : (j = (e) => e.transform[2] <= D, r[0] = D, r[1] = j);
	let M = wt$1(j), N;
	r[2] === O ? N = r[3] : (N = (e) => e.transform[2] >= O, r[2] = O, r[3] = N);
	let P = wt$1(N), { zoomIn: F, zoomOut: I, fitView: L } = Sn$1(), R;
	r[4] !== l || r[5] !== F ? (R = () => {
		F(), l?.();
	}, r[4] = l, r[5] = F, r[6] = R) : R = r[6];
	let ee = R, z;
	r[7] !== u || r[8] !== I ? (z = () => {
		I(), u?.();
	}, r[7] = u, r[8] = I, r[9] = z) : z = r[9];
	let B = z, V;
	r[10] !== L || r[11] !== c || r[12] !== d ? (V = () => {
		L(c), d?.();
	}, r[10] = L, r[11] = c, r[12] = d, r[13] = V) : V = r[13];
	let H = V, U;
	r[14] !== A || r[15] !== f || r[16] !== C ? (U = () => {
		C.setState({
			nodesDraggable: !A,
			nodesConnectable: !A,
			elementsSelectable: !A
		}), f?.(!A);
	}, r[14] = A, r[15] = f, r[16] = C, r[17] = U) : U = r[17];
	let W = U, G = S === `horizontal` ? `horizontal` : `vertical`, K;
	r[18] !== p || r[19] !== G ? (K = cc([
		`react-flow__controls`,
		G,
		p
	]), r[18] = p, r[19] = G, r[20] = K) : K = r[20];
	let q = _ ?? k[`controls.ariaLabel`], J;
	r[21] !== k || r[22] !== P || r[23] !== M || r[24] !== ee || r[25] !== B || r[26] !== v ? (J = v && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Ya, {
		onClick: ee,
		className: `react-flow__controls-zoomin`,
		title: k[`controls.zoomIn.ariaLabel`],
		"aria-label": k[`controls.zoomIn.ariaLabel`],
		disabled: P,
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Wa, {})
	}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Ya, {
		onClick: B,
		className: `react-flow__controls-zoomout`,
		title: k[`controls.zoomOut.ariaLabel`],
		"aria-label": k[`controls.zoomOut.ariaLabel`],
		disabled: M,
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Ga, {})
	})] }), r[21] = k, r[22] = P, r[23] = M, r[24] = ee, r[25] = B, r[26] = v, r[27] = J) : J = r[27];
	let Y;
	r[28] !== k || r[29] !== H || r[30] !== y ? (Y = y && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Ya, {
		className: `react-flow__controls-fitview`,
		onClick: H,
		title: k[`controls.fitView.ariaLabel`],
		"aria-label": k[`controls.fitView.ariaLabel`],
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Ka, {})
	}), r[28] = k, r[29] = H, r[30] = y, r[31] = Y) : Y = r[31];
	let X;
	r[32] !== k || r[33] !== A || r[34] !== W || r[35] !== b ? (X = b && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Ya, {
		className: `react-flow__controls-interactive`,
		onClick: W,
		title: k[`controls.interactive.ariaLabel`],
		"aria-label": k[`controls.interactive.ariaLabel`],
		children: (0, import_jsx_runtime.jsx)(A ? Ja : qa, {})
	}), r[32] = k, r[33] = A, r[34] = W, r[35] = b, r[36] = X) : X = r[36];
	let te;
	return r[37] !== m || r[38] !== x || r[39] !== i || r[40] !== K || r[41] !== q || r[42] !== J || r[43] !== Y || r[44] !== X ? (te = /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Rt$1, {
		className: K,
		position: x,
		style: i,
		"data-testid": `rf__controls`,
		"aria-label": q,
		children: [
			J,
			Y,
			X,
			m
		]
	}), r[37] = m, r[38] = x, r[39] = i, r[40] = K, r[41] = q, r[42] = J, r[43] = Y, r[44] = X, r[45] = te) : te = r[45], te;
}
function Za(e) {
	return e.ariaLabelConfig;
}
function Qa(e) {
	return e.maxZoom;
}
function $a(e) {
	return e.minZoom;
}
function eo(e) {
	return e.elementsSelectable;
}
function to(e) {
	return e.nodesConnectable;
}
function no(e) {
	return e.nodesDraggable;
}
Xa.displayName = `Controls`;
const ro = (0, react.memo)(Xa);
function io(n) {
	let r = (0, import_dist.c)(22), { id: i, x: a, y: o, width: s, height: c, style: l, color: u, strokeColor: d, strokeWidth: f, className: p, borderRadius: m, shapeRendering: h, selected: g, onClick: _ } = n, v;
	r[0] === l ? v = r[1] : (v = l || {}, r[0] = l, r[1] = v);
	let { background: y, backgroundColor: b } = v, x = u || y || b, S;
	r[2] !== p || r[3] !== g ? (S = cc([
		`react-flow__minimap-node`,
		{ selected: g },
		p
	]), r[2] = p, r[3] = g, r[4] = S) : S = r[4];
	let C;
	r[5] !== x || r[6] !== d || r[7] !== f ? (C = {
		fill: x,
		stroke: d,
		strokeWidth: f
	}, r[5] = x, r[6] = d, r[7] = f, r[8] = C) : C = r[8];
	let w;
	r[9] !== i || r[10] !== _ ? (w = _ ? (e) => _(e, i) : void 0, r[9] = i, r[10] = _, r[11] = w) : w = r[11];
	let T;
	return r[12] !== m || r[13] !== c || r[14] !== h || r[15] !== S || r[16] !== C || r[17] !== w || r[18] !== s || r[19] !== a || r[20] !== o ? (T = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`rect`, {
		className: S,
		x: a,
		y: o,
		rx: m,
		ry: m,
		width: s,
		height: c,
		style: C,
		shapeRendering: h,
		onClick: w
	}), r[12] = m, r[13] = c, r[14] = h, r[15] = S, r[16] = C, r[17] = w, r[18] = s, r[19] = a, r[20] = o, r[21] = T) : T = r[21], T;
}
const ao = (0, react.memo)(io), oo = (e) => e.nodes.map((e) => e.id), so = (e) => e instanceof Function ? e : () => e;
function co(t) {
	let n = (0, import_dist.c)(25), { nodeStrokeColor: r, nodeColor: i, nodeClassName: a, nodeBorderRadius: o, nodeStrokeWidth: s, nodeComponent: c, onClick: l } = t, u = a === void 0 ? `` : a, d = o === void 0 ? 5 : o, f = c === void 0 ? ao : c, p = Et$1(xt$1(oo)), m;
	n[0] === i ? m = n[1] : (m = so(i), n[0] = i, n[1] = m);
	let h = m, g;
	n[2] === r ? g = n[3] : (g = so(r), n[2] = r, n[3] = g);
	let _ = g, v;
	n[4] === u ? v = n[5] : (v = so(u), n[4] = u, n[5] = v);
	let y = v, b = typeof window > `u` || `chrome` in window && window.chrome ? `crispEdges` : `geometricPrecision`, x;
	if (n[6] !== f || n[7] !== d || n[8] !== y || n[9] !== h || n[10] !== p || n[11] !== _ || n[12] !== s || n[13] !== l) {
		let e;
		n[15] !== f || n[16] !== d || n[17] !== y || n[18] !== h || n[19] !== _ || n[20] !== s || n[21] !== l ? (e = (e) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(uo, {
			id: e,
			nodeColorFunc: h,
			nodeStrokeColorFunc: _,
			nodeClassNameFunc: y,
			nodeBorderRadius: d,
			nodeStrokeWidth: s,
			NodeComponent: f,
			onClick: l,
			shapeRendering: b
		}, e), n[15] = f, n[16] = d, n[17] = y, n[18] = h, n[19] = _, n[20] = s, n[21] = l, n[22] = e) : e = n[22], x = p.map(e), n[6] = f, n[7] = d, n[8] = y, n[9] = h, n[10] = p, n[11] = _, n[12] = s, n[13] = l, n[14] = x;
	} else x = n[14];
	let S;
	return n[23] === x ? S = n[24] : (S = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_jsx_runtime.Fragment, { children: x }), n[23] = x, n[24] = S), S;
}
function lo(t) {
	let n = (0, import_dist.c)(27), { id: r, nodeColorFunc: i, nodeStrokeColorFunc: a, nodeClassNameFunc: o, nodeBorderRadius: s, nodeStrokeWidth: c, shapeRendering: l, NodeComponent: u, onClick: d } = t, f = Pr(r);
	if (!f || f.hidden) return null;
	let p;
	n[0] === f ? p = n[1] : (p = getNodeDimensions(f), n[0] = f, n[1] = p);
	let { width: m, height: h } = p;
	if (m === 0 || h === 0) return null;
	let g = f.internals.userNode, { x: _, y: v } = f.internals.positionAbsolute, y = g.style, b = !!g.selected, x;
	n[2] !== g || n[3] !== o ? (x = o(g), n[2] = g, n[3] = o, n[4] = x) : x = n[4];
	let S;
	n[5] !== g || n[6] !== i ? (S = i(g), n[5] = g, n[6] = i, n[7] = S) : S = n[7];
	let C;
	n[8] !== g || n[9] !== a ? (C = a(g), n[8] = g, n[9] = a, n[10] = C) : C = n[10];
	let w;
	return n[11] !== u || n[12] !== h || n[13] !== g.id || n[14] !== g.style || n[15] !== s || n[16] !== c || n[17] !== d || n[18] !== l || n[19] !== b || n[20] !== x || n[21] !== S || n[22] !== C || n[23] !== m || n[24] !== _ || n[25] !== v ? (w = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(u, {
		x: _,
		y: v,
		width: m,
		height: h,
		style: y,
		selected: b,
		className: x,
		color: S,
		borderRadius: s,
		strokeColor: C,
		strokeWidth: c,
		shapeRendering: l,
		onClick: d,
		id: g.id
	}), n[11] = u, n[12] = h, n[13] = g.id, n[14] = g.style, n[15] = s, n[16] = c, n[17] = d, n[18] = l, n[19] = b, n[20] = x, n[21] = S, n[22] = C, n[23] = m, n[24] = _, n[25] = v, n[26] = w) : w = n[26], w;
}
const uo = (0, react.memo)(lo);
var fo = (0, react.memo)(co);
const po = (e) => !e.hidden, mo = ({ transform: e, width: t, height: n }) => ({
	transform: e,
	width: t,
	height: n
}), ho = (e, t) => {
	let n = {
		x: -t.transform[0] / t.transform[2],
		y: -t.transform[1] / t.transform[2],
		width: t.width / t.transform[2],
		height: t.height / t.transform[2]
	}, r = !1;
	for (let t of e.nodeLookup.values()) if (!t.hidden) {
		r = !0;
		break;
	}
	return {
		viewBB: n,
		boundingRect: r ? getBoundsOfRects(getInternalNodesBounds(e.nodeLookup, { filter: po }), n) : n,
		flowWidth: t.width,
		flowHeight: t.height
	};
}, go = (e, t) => e.x === t.x && e.y === t.y && e.width === t.width && e.height === t.height, _o = (e, t) => go(e.viewBB, t.viewBB) && go(e.boundingRect, t.boundingRect) && e.flowWidth === t.flowWidth && e.flowHeight === t.flowHeight;
function vo(n) {
	let r = (0, import_dist.c)(64), { style: i, className: a, nodeStrokeColor: o, nodeColor: s, nodeClassName: c, nodeBorderRadius: l, nodeStrokeWidth: u, nodeComponent: d, bgColor: f, maskColor: p, maskStrokeColor: m, maskStrokeWidth: h, position: g, onClick: _, onNodeClick: v, pannable: y, zoomable: b, ariaLabel: x, inversePan: C, zoomStep: w, offsetScale: T } = n, E = c === void 0 ? `` : c, D = l === void 0 ? 5 : l, O = g === void 0 ? `bottom-right` : g, k = y !== void 0 && y, A = b !== void 0 && b, j = w === void 0 ? 1 : w, M = T === void 0 ? 5 : T, { optionsStore: N, viewportStore: P, nodesStore: F } = $$1(), I = (0, react.useRef)(null), L = Q$1(So), R = Q$1(xo), ee = Q$1(bo), z = Q$1(yo), B = wt$1(xt$1(mo)), V;
	r[0] === B ? V = r[1] : (V = (e) => ho(e, B), r[0] = B, r[1] = V);
	let { viewBB: H, boundingRect: U, flowWidth: W, flowHeight: G } = Et$1(kt$1(V, _o)), K = i?.width ?? 200, q = i?.height ?? 150, J = U.width / K, Y = U.height / q, X = Math.max(J, Y), te = X * K, ne = X * q, re = M * X, ie = U.x - (te - U.width) / 2 - re, ae = U.y - (ne - U.height) / 2 - re, oe = te + re * 2, se = ne + re * 2, ce = `react-flow__minimap-desc-${L}`, le = (0, react.useRef)(), ue = (0, react.useRef)(X), de, fe;
	r[2] === X ? (de = r[3], fe = r[4]) : (fe = () => {
		ue.current = X;
	}, de = [X], r[2] = X, r[3] = de, r[4] = fe), mn$1(fe, de);
	let pe;
	r[5] !== N || r[6] !== P ? (pe = () => {
		let e = N.getState().panZoom;
		if (I.current && e) return le.current = XYMinimap({
			domNode: I.current,
			panZoom: e,
			getTransform: () => P.getState().transform,
			getViewScale: () => ue.current
		}), () => {
			le.current?.destroy();
		};
	}, r[5] = N, r[6] = P, r[7] = pe) : pe = r[7];
	let me;
	r[8] !== N || r[9] !== R || r[10] !== P ? (me = [
		R,
		N,
		P
	], r[8] = N, r[9] = R, r[10] = P, r[11] = me) : me = r[11], (0, react.useEffect)(pe, me);
	let he, ge;
	r[12] !== G || r[13] !== W || r[14] !== C || r[15] !== k || r[16] !== ee || r[17] !== j || r[18] !== A ? (he = () => {
		le.current?.update({
			translateExtent: ee,
			width: W,
			height: G,
			inversePan: C,
			pannable: k,
			zoomStep: j,
			zoomable: A
		});
	}, ge = [
		k,
		A,
		C,
		j,
		ee,
		W,
		G
	], r[12] = G, r[13] = W, r[14] = C, r[15] = k, r[16] = ee, r[17] = j, r[18] = A, r[19] = he, r[20] = ge) : (he = r[19], ge = r[20]), (0, react.useEffect)(he, ge);
	let _e;
	r[21] === _ ? _e = r[22] : (_e = _ ? (e) => {
		let [t, n] = le.current?.pointer(e) || [0, 0];
		_(e, {
			x: t,
			y: n
		});
	} : void 0, r[21] = _, r[22] = _e);
	let ve = _e, ye;
	r[23] !== F || r[24] !== v ? (ye = (e, t) => {
		let n = F.getState().nodeLookup.get(t);
		n && v && v(e, n.internals.userNode);
	}, r[23] = F, r[24] = v, r[25] = ye) : ye = r[25];
	let be = v ? ye : void 0, xe = x ?? z[`minimap.ariaLabel`], Se = typeof f == `string` ? f : void 0, Ce = typeof p == `string` ? p : void 0, we = typeof m == `string` ? m : void 0, Te = typeof h == `number` ? h * X : void 0, Ee = typeof s == `string` ? s : void 0, De = typeof o == `string` ? o : void 0, Oe = typeof u == `number` ? u : void 0, ke;
	r[26] !== i || r[27] !== Se || r[28] !== Ce || r[29] !== we || r[30] !== Te || r[31] !== Ee || r[32] !== De || r[33] !== Oe ? (ke = {
		...i,
		"--xy-minimap-background-color-props": Se,
		"--xy-minimap-mask-background-color-props": Ce,
		"--xy-minimap-mask-stroke-color-props": we,
		"--xy-minimap-mask-stroke-width-props": Te,
		"--xy-minimap-node-background-color-props": Ee,
		"--xy-minimap-node-stroke-color-props": De,
		"--xy-minimap-node-stroke-width-props": Oe
	}, r[26] = i, r[27] = Se, r[28] = Ce, r[29] = we, r[30] = Te, r[31] = Ee, r[32] = De, r[33] = Oe, r[34] = ke) : ke = r[34];
	let Ae = ke, je;
	r[35] === a ? je = r[36] : (je = cc([`react-flow__minimap`, a]), r[35] = a, r[36] = je);
	let Me = `${ie} ${ae} ${oe} ${se}`, Ne;
	r[37] !== xe || r[38] !== ce ? (Ne = xe && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`title`, {
		id: ce,
		children: xe
	}), r[37] = xe, r[38] = ce, r[39] = Ne) : Ne = r[39];
	let Pe = v ? be : void 0, Fe;
	r[40] !== D || r[41] !== E || r[42] !== s || r[43] !== d || r[44] !== o || r[45] !== u || r[46] !== Pe ? (Fe = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(fo, {
		onClick: Pe,
		nodeColor: s,
		nodeStrokeColor: o,
		nodeBorderRadius: D,
		nodeClassName: E,
		nodeStrokeWidth: u,
		nodeComponent: d
	}), r[40] = D, r[41] = E, r[42] = s, r[43] = d, r[44] = o, r[45] = u, r[46] = Pe, r[47] = Fe) : Fe = r[47];
	let Ie = `M${ie - re},${ae - re}h${oe + re * 2}v${se + re * 2}h${-oe - re * 2}z
        M${H.x},${H.y}h${H.width}v${H.height}h${-H.width}z`, Le;
	r[48] === Ie ? Le = r[49] : (Le = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`path`, {
		className: `react-flow__minimap-mask`,
		d: Ie,
		fillRule: `evenodd`,
		pointerEvents: `none`
	}), r[48] = Ie, r[49] = Le);
	let Re;
	r[50] !== q || r[51] !== K || r[52] !== ce || r[53] !== ve || r[54] !== Me || r[55] !== Ne || r[56] !== Fe || r[57] !== Le ? (Re = /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(`svg`, {
		width: K,
		height: q,
		viewBox: Me,
		className: `react-flow__minimap-svg`,
		role: `img`,
		"aria-labelledby": ce,
		ref: I,
		onClick: ve,
		children: [
			Ne,
			Fe,
			Le
		]
	}), r[50] = q, r[51] = K, r[52] = ce, r[53] = ve, r[54] = Me, r[55] = Ne, r[56] = Fe, r[57] = Le, r[58] = Re) : Re = r[58];
	let ze;
	return r[59] !== O || r[60] !== Ae || r[61] !== je || r[62] !== Re ? (ze = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Rt$1, {
		position: O,
		style: Ae,
		className: je,
		"data-testid": `rf__minimap`,
		children: Re
	}), r[59] = O, r[60] = Ae, r[61] = je, r[62] = Re, r[63] = ze) : ze = r[63], ze;
}
function yo(e) {
	return e.ariaLabelConfig;
}
function bo(e) {
	return e.translateExtent;
}
function xo(e) {
	return e.panZoom;
}
function So(e) {
	return e.rfId;
}
vo.displayName = `MiniMap`;
const Co = (0, react.memo)(vo), wo = {
	[ResizeControlVariant.Line]: `right`,
	[ResizeControlVariant.Handle]: `bottom-right`
};
function To(n) {
	let r = (0, import_dist.c)(37), { nodeId: i, position: a, variant: o, className: s, style: c, children: l, color: u, minWidth: d, minHeight: f, maxWidth: p, maxHeight: m, keepAspectRatio: h, resizeDirection: g, autoScale: v, shouldResize: y, onResizeStart: b, onResize: x, onResizeEnd: S } = n, C = o === void 0 ? ResizeControlVariant.Handle : o, T = c === void 0 ? void 0 : c, E = d === void 0 ? 10 : d, D = f === void 0 ? 10 : f, O = p === void 0 ? Number.MAX_VALUE : p, k = m === void 0 ? Number.MAX_VALUE : m, A = h !== void 0 && h, j = v === void 0 || v, M = nr$1(), N = typeof i == `string` ? i : M, { optionsStore: P, viewportStore: F, nodesStore: I } = $$1(), L = (0, react.useRef)(null), R = C === ResizeControlVariant.Handle, ee;
	r[0] !== j || r[1] !== R ? (ee = (e) => R && j ? `${Math.max(1 / e.transform[2], 1)}` : void 0, r[0] = j, r[1] = R, r[2] = ee) : ee = r[2];
	let z = wt$1(ee), V = (0, react.useRef)(null), H = a ?? wo[C], U, W;
	r[3] !== H || r[4] !== N || r[5] !== A || r[6] !== k || r[7] !== O || r[8] !== D || r[9] !== E || r[10] !== I || r[11] !== x || r[12] !== S || r[13] !== b || r[14] !== P || r[15] !== g || r[16] !== y || r[17] !== F ? (U = () => {
		if (L.current && N) return V.current || (V.current = XYResizer({
			domNode: L.current,
			nodeId: N,
			getStoreItems: () => {
				let { nodeLookup: e } = I.getState(), { transform: t } = F.getState(), { snapGrid: n, snapToGrid: r, nodeOrigin: i, domNode: a } = P.getState();
				return {
					nodeLookup: e,
					transform: t,
					snapGrid: n,
					snapToGrid: r,
					nodeOrigin: i,
					paneDomNode: a
				};
			},
			onChange: (e, t) => {
				let { emitNodeChanges: n, nodeOrigin: r } = P.getState(), { nodeLookup: i, parentLookup: a } = I.getState(), o = [], s = {
					x: e.x,
					y: e.y
				}, c = i.get(N);
				if (c && c.expandParent && c.parentId) {
					let t = c.origin ?? r, n = e.width ?? c.measured.width ?? 0, l = e.height ?? c.measured.height ?? 0, d = handleExpandParent([{
						id: c.id,
						parentId: c.parentId,
						rect: {
							width: n,
							height: l,
							...evaluateAbsolutePosition({
								x: e.x ?? c.position.x,
								y: e.y ?? c.position.y
							}, {
								width: n,
								height: l
							}, c.parentId, i, t)
						}
					}], i, a, r);
					o.push(...d), s.x = e.x ? Math.max(t[0] * n, e.x) : void 0, s.y = e.y ? Math.max(t[1] * l, e.y) : void 0;
				}
				if (s.x !== void 0 && s.y !== void 0 && o.push(positionChange(N, s)), e.width !== void 0 && e.height !== void 0) {
					let t = {
						id: N,
						type: `dimensions`,
						resizing: !0,
						setAttributes: g ? g === `horizontal` ? `width` : `height` : !0,
						dimensions: {
							width: e.width,
							height: e.height
						}
					};
					o.push(t);
				}
				for (let e of t) {
					let t = {
						...e,
						type: `position`
					};
					o.push(t);
				}
				n(o);
			},
			onEnd: (e) => {
				let { width: t, height: n } = e, r = {
					id: N,
					type: `dimensions`,
					resizing: !1,
					dimensions: {
						width: t,
						height: n
					}
				};
				P.getState().emitNodeChanges([r]);
			}
		})), V.current.update({
			controlPosition: H,
			boundaries: {
				minWidth: E,
				minHeight: D,
				maxWidth: O,
				maxHeight: k
			},
			keepAspectRatio: A,
			resizeDirection: g,
			onResizeStart: b,
			onResize: x,
			onResizeEnd: S,
			shouldResize: y
		}), () => {
			V.current?.destroy();
		};
	}, W = [
		H,
		E,
		D,
		O,
		k,
		A,
		b,
		x,
		S,
		y,
		N,
		g,
		P,
		I,
		F
	], r[3] = H, r[4] = N, r[5] = A, r[6] = k, r[7] = O, r[8] = D, r[9] = E, r[10] = I, r[11] = x, r[12] = S, r[13] = b, r[14] = P, r[15] = g, r[16] = y, r[17] = F, r[18] = U, r[19] = W) : (U = r[18], W = r[19]), (0, react.useEffect)(U, W);
	let G, K;
	if (r[20] !== s || r[21] !== H || r[22] !== R || r[23] !== C) {
		let e = H.split(`-`);
		G = R ? `backgroundColor` : `borderColor`, K = cc([
			`react-flow__resize-control`,
			`nodrag`,
			...e,
			C,
			s
		]), r[20] = s, r[21] = H, r[22] = R, r[23] = C, r[24] = G, r[25] = K;
	} else G = r[24], K = r[25];
	let q;
	r[26] !== u || r[27] !== G ? (q = u && { [G]: u }, r[26] = u, r[27] = G, r[28] = q) : q = r[28];
	let J;
	r[29] !== z || r[30] !== T || r[31] !== q ? (J = {
		...T,
		scale: z,
		...q
	}, r[29] = z, r[30] = T, r[31] = q, r[32] = J) : J = r[32];
	let Y;
	return r[33] !== l || r[34] !== K || r[35] !== J ? (Y = /* @__PURE__ */ (0, import_jsx_runtime.jsx)(`div`, {
		className: K,
		ref: L,
		style: J,
		children: l
	}), r[33] = l, r[34] = K, r[35] = J, r[36] = Y) : Y = r[36], Y;
}
(0, react.memo)(To);
//#endregion
//#region extensions/axioren-orchestrator/node_modules/@dagrejs/dagre/dist/dagre.esm.js
var Te = Object.defineProperty;
var Sn = (e, n, t) => n in e ? Te(e, n, {
	enumerable: !0,
	configurable: !0,
	writable: !0,
	value: t
}) : e[n] = t;
var Mn = (e, n) => {
	for (var t in n) Te(e, t, {
		get: n[t],
		enumerable: !0
	});
};
var je = (e, n, t) => Sn(e, typeof n != "symbol" ? n + "" : n, t);
var ie = {};
Mn(ie, {
	Graph: () => T,
	alg: () => H
});
var Pn = Object.defineProperty, Se = (e, n) => {
	for (var t in n) Pn(e, t, {
		get: n[t],
		enumerable: !0
	});
}, Q = class {
	constructor(e) {
		this._isDirected = !0, this._isMultigraph = !1, this._isCompound = !1, this._nodes = {}, this._in = {}, this._preds = {}, this._out = {}, this._sucs = {}, this._edgeObjs = {}, this._edgeLabels = {}, this._nodeCount = 0, this._edgeCount = 0, this._defaultNodeLabelFn = () => {}, this._defaultEdgeLabelFn = () => {}, e && (this._isDirected = "directed" in e ? e.directed : !0, this._isMultigraph = "multigraph" in e ? e.multigraph : !1, this._isCompound = "compound" in e ? e.compound : !1), this._isCompound && (this._parent = {}, this._children = {}, this._children["\0"] = {});
	}
	isDirected() {
		return this._isDirected;
	}
	isMultigraph() {
		return this._isMultigraph;
	}
	isCompound() {
		return this._isCompound;
	}
	setGraph(e) {
		return this._label = e, this;
	}
	graph() {
		return this._label;
	}
	setDefaultNodeLabel(e) {
		return typeof e != "function" ? this._defaultNodeLabelFn = () => e : this._defaultNodeLabelFn = e, this;
	}
	nodeCount() {
		return this._nodeCount;
	}
	nodes() {
		return Object.keys(this._nodes);
	}
	sources() {
		return this.nodes().filter((e) => Object.keys(this._in[e]).length === 0);
	}
	sinks() {
		return this.nodes().filter((e) => Object.keys(this._out[e]).length === 0);
	}
	setNodes(e, n) {
		return e.forEach((t) => {
			n !== void 0 ? this.setNode(t, n) : this.setNode(t);
		}), this;
	}
	setNode(e, n) {
		return e in this._nodes ? (arguments.length > 1 && (this._nodes[e] = n), this) : (this._nodes[e] = arguments.length > 1 ? n : this._defaultNodeLabelFn(e), this._isCompound && (this._parent[e] = "\0", this._children[e] = {}, this._children["\0"][e] = !0), this._in[e] = {}, this._preds[e] = {}, this._out[e] = {}, this._sucs[e] = {}, ++this._nodeCount, this);
	}
	node(e) {
		return this._nodes[e];
	}
	hasNode(e) {
		return e in this._nodes;
	}
	removeNode(e) {
		if (e in this._nodes) {
			let n = (t) => this.removeEdge(this._edgeObjs[t]);
			delete this._nodes[e], this._isCompound && (this._removeFromParentsChildList(e), delete this._parent[e], this.children(e).forEach((t) => {
				this.setParent(t);
			}), delete this._children[e]), Object.keys(this._in[e]).forEach(n), delete this._in[e], delete this._preds[e], Object.keys(this._out[e]).forEach(n), delete this._out[e], delete this._sucs[e], --this._nodeCount;
		}
		return this;
	}
	setParent(e, n) {
		if (!this._isCompound) throw new Error("Cannot set parent in a non-compound graph");
		if (n === void 0) n = "\0";
		else {
			n += "";
			for (let t = n; t !== void 0; t = this.parent(t)) if (t === e) throw new Error("Setting " + n + " as parent of " + e + " would create a cycle");
			this.setNode(n);
		}
		return this.setNode(e), this._removeFromParentsChildList(e), this._parent[e] = n, this._children[n][e] = !0, this;
	}
	parent(e) {
		if (this._isCompound) {
			let n = this._parent[e];
			if (n !== "\0") return n;
		}
	}
	children(e = "\0") {
		if (this._isCompound) {
			let n = this._children[e];
			if (n) return Object.keys(n);
		} else {
			if (e === "\0") return this.nodes();
			if (this.hasNode(e)) return [];
		}
		return [];
	}
	predecessors(e) {
		let n = this._preds[e];
		if (n) return Object.keys(n);
	}
	successors(e) {
		let n = this._sucs[e];
		if (n) return Object.keys(n);
	}
	neighbors(e) {
		let n = this.predecessors(e);
		if (n) {
			let t = new Set(n), r = this.successors(e);
			if (r) for (let o of r) t.add(o);
			return Array.from(t.values());
		}
	}
	isLeaf(e) {
		var n;
		let t;
		return this.isDirected() ? t = this.successors(e) : t = this.neighbors(e), ((n = t == null ? void 0 : t.length) != null ? n : 0) === 0;
	}
	filterNodes(e) {
		let n = new this.constructor({
			directed: this._isDirected,
			multigraph: this._isMultigraph,
			compound: this._isCompound
		});
		n.setGraph(this.graph()), Object.entries(this._nodes).forEach(([o, i]) => {
			e(o) && n.setNode(o, i);
		}), Object.values(this._edgeObjs).forEach((o) => {
			n.hasNode(o.v) && n.hasNode(o.w) && n.setEdge(o, this.edge(o));
		});
		let t = {}, r = (o) => {
			let i = this.parent(o);
			return !i || n.hasNode(i) ? (t[o] = i, i) : i in t ? t[i] : r(i);
		};
		return this._isCompound && n.nodes().forEach((o) => n.setParent(o, r(o))), n;
	}
	setDefaultEdgeLabel(e) {
		return typeof e != "function" ? this._defaultEdgeLabelFn = () => e : this._defaultEdgeLabelFn = e, this;
	}
	edgeCount() {
		return this._edgeCount;
	}
	edges() {
		return Object.values(this._edgeObjs);
	}
	setPath(e, n) {
		return e.reduce((t, r) => (n !== void 0 ? this.setEdge(t, r, n) : this.setEdge(t, r), r)), this;
	}
	setEdge(e, n, t, r) {
		let o, i, s, a, l = !1;
		typeof e == "object" && e !== null && "v" in e ? (o = e.v, i = e.w, s = e.name, arguments.length === 2 && (a = n, l = !0)) : (o = e, i = n, s = r, arguments.length > 2 && (a = t, l = !0)), o = "" + o, i = "" + i, s !== void 0 && (s = "" + s);
		let u = z(this._isDirected, o, i, s);
		if (u in this._edgeLabels) return l && (this._edgeLabels[u] = a), this;
		if (s !== void 0 && !this._isMultigraph) throw new Error("Cannot set a named edge when isMultigraph = false");
		this.setNode(o), this.setNode(i), this._edgeLabels[u] = l ? a : this._defaultEdgeLabelFn(o, i, s);
		let d = Fn(this._isDirected, o, i, s);
		return o = d.v, i = d.w, Object.freeze(d), this._edgeObjs[u] = d, Re(this._preds[i], o), Re(this._sucs[o], i), this._in[i][u] = d, this._out[o][u] = d, this._edgeCount++, this;
	}
	edge(e, n, t) {
		let r = arguments.length === 1 ? oe(this._isDirected, e) : z(this._isDirected, e, n, t);
		return this._edgeLabels[r];
	}
	edgeAsObj(e, n, t) {
		let r = arguments.length === 1 ? this.edge(e) : this.edge(e, n, t);
		return typeof r != "object" || r === null ? { label: r } : r;
	}
	hasEdge(e, n, t) {
		return (arguments.length === 1 ? oe(this._isDirected, e) : z(this._isDirected, e, n, t)) in this._edgeLabels;
	}
	removeEdge(e, n, t) {
		let r = arguments.length === 1 ? oe(this._isDirected, e) : z(this._isDirected, e, n, t), o = this._edgeObjs[r];
		if (o) {
			let i = o.v, s = o.w;
			delete this._edgeLabels[r], delete this._edgeObjs[r], Ie(this._preds[s], i), Ie(this._sucs[i], s), delete this._in[s][r], delete this._out[i][r], this._edgeCount--;
		}
		return this;
	}
	inEdges(e, n) {
		return this.isDirected() ? this.filterEdges(this._in[e], e, n) : this.nodeEdges(e, n);
	}
	outEdges(e, n) {
		return this.isDirected() ? this.filterEdges(this._out[e], e, n) : this.nodeEdges(e, n);
	}
	nodeEdges(e, n) {
		if (e in this._nodes) return this.filterEdges({
			...this._in[e],
			...this._out[e]
		}, e, n);
	}
	_removeFromParentsChildList(e) {
		delete this._children[this._parent[e]][e];
	}
	filterEdges(e, n, t) {
		if (!e) return;
		let r = Object.values(e);
		return t ? r.filter((o) => o.v === n && o.w === t || o.v === t && o.w === n) : r;
	}
};
function Re(e, n) {
	e[n] ? e[n]++ : e[n] = 1;
}
function Ie(e, n) {
	e[n] !== void 0 && !--e[n] && delete e[n];
}
function z(e, n, t, r) {
	let o = "" + n, i = "" + t;
	if (!e && o > i) {
		let s = o;
		o = i, i = s;
	}
	return o + "" + i + "" + (r === void 0 ? "\0" : r);
}
function Fn(e, n, t, r) {
	let o = "" + n, i = "" + t;
	if (!e && o > i) {
		let a = o;
		o = i, i = a;
	}
	let s = {
		v: o,
		w: i
	};
	return r && (s.name = r), s;
}
function oe(e, n) {
	return z(e, n.v, n.w, n.name);
}
Se({}, {
	read: () => Bn,
	write: () => An
});
function An(e) {
	let n = {
		options: {
			directed: e.isDirected(),
			multigraph: e.isMultigraph(),
			compound: e.isCompound()
		},
		nodes: Vn(e),
		edges: Yn(e)
	}, t = e.graph();
	return t !== void 0 && (n.value = structuredClone(t)), n;
}
function Vn(e) {
	return e.nodes().map((n) => {
		let t = e.node(n), r = e.parent(n), o = { v: n };
		return t !== void 0 && (o.value = t), r !== void 0 && (o.parent = r), o;
	});
}
function Yn(e) {
	return e.edges().map((n) => {
		let t = e.edge(n), r = {
			v: n.v,
			w: n.w
		};
		return n.name !== void 0 && (r.name = n.name), t !== void 0 && (r.value = t), r;
	});
}
function Bn(e) {
	let n = new Q(e.options);
	return e.value !== void 0 && n.setGraph(e.value), e.nodes.forEach((t) => {
		n.setNode(t.v, t.value), t.parent && n.setParent(t.v, t.parent);
	}), e.edges.forEach((t) => {
		n.setEdge({
			v: t.v,
			w: t.w,
			name: t.name
		}, t.value);
	}), n;
}
var H = {};
Se(H, {
	CycleException: () => K,
	bellmanFord: () => Me,
	components: () => zn,
	dijkstra: () => J,
	dijkstraAll: () => $n,
	findCycles: () => Un,
	floydWarshall: () => Kn,
	isAcyclic: () => Zn,
	postorder: () => nt,
	preorder: () => tt,
	prim: () => rt,
	shortestPaths: () => ot,
	tarjan: () => Fe,
	topsort: () => De
});
var Wn = () => 1;
function Me(e, n, t, r) {
	return Xn(e, String(n), t || Wn, r || function(o) {
		var i;
		return (i = e.outEdges(o)) != null ? i : [];
	});
}
function Xn(e, n, t, r) {
	let o = {}, i, s = 0, a = e.nodes(), l = function(c) {
		let f = o[c.v], h = o[c.w];
		if (!f || !h) return;
		let g = t(c);
		f.distance + g < h.distance && (o[c.w] = {
			distance: f.distance + g,
			predecessor: c.v
		}, i = !0);
	}, u = function() {
		a.forEach(function(c) {
			r(c).forEach(function(f) {
				let h = f.v === c ? f.v : f.w;
				l({
					v: h,
					w: h === f.v ? f.w : f.v
				});
			});
		});
	};
	a.forEach(function(c) {
		o[c] = {
			distance: c === n ? 0 : Number.POSITIVE_INFINITY,
			predecessor: ""
		};
	});
	let d = a.length;
	for (let c = 1; c < d && (i = !1, s++, u(), !!i); c++);
	if (s === d - 1 && (i = !1, u(), i)) throw new Error("The graph contains a negative weight cycle");
	return o;
}
function zn(e) {
	let n = {}, t = [], r;
	function o(i) {
		var s, a;
		i in n || (n[i] = !0, r.push(i), (s = e.successors(i)) == null || s.forEach(o), (a = e.predecessors(i)) == null || a.forEach(o));
	}
	return e.nodes().forEach(function(i) {
		r = [], o(i), r.length && t.push(r);
	}), t;
}
var Pe = class {
	constructor() {
		this._arr = [], this._keyIndices = {};
	}
	size() {
		return this._arr.length;
	}
	keys() {
		return this._arr.map((e) => e.key);
	}
	has(e) {
		return e in this._keyIndices;
	}
	priority(e) {
		let n = this._keyIndices[e];
		if (n !== void 0) return this._arr[n].priority;
	}
	min() {
		if (this.size() === 0) throw new Error("Queue underflow");
		return this._arr[0].key;
	}
	add(e, n) {
		let t = this._keyIndices, r = String(e);
		if (!(r in t)) {
			let o = this._arr, i = o.length;
			return t[r] = i, o.push({
				key: r,
				priority: n
			}), this._decrease(i), !0;
		}
		return !1;
	}
	removeMin() {
		if (this.size() === 0) throw new Error("Queue underflow");
		this._swap(0, this._arr.length - 1);
		let e = this._arr.pop();
		return delete this._keyIndices[e.key], this._heapify(0), e.key;
	}
	decrease(e, n) {
		let t = this._keyIndices[e];
		if (t === void 0) throw new Error(`Key not found: ${e}`);
		let r = this._arr[t].priority;
		if (n > r) throw new Error(`New priority is greater than current priority. Key: ${e} Old: ${r} New: ${n}`);
		this._arr[t].priority = n, this._decrease(t);
	}
	_heapify(e) {
		let n = this._arr, t = 2 * e, r = t + 1, o = e;
		t < n.length && (o = n[t].priority < n[o].priority ? t : o, r < n.length && (o = n[r].priority < n[o].priority ? r : o), o !== e && (this._swap(e, o), this._heapify(o)));
	}
	_decrease(e) {
		let n = this._arr, t = n[e].priority, r;
		for (; e !== 0 && (r = e >> 1, !(n[r].priority < t));) this._swap(e, r), e = r;
	}
	_swap(e, n) {
		let t = this._arr, r = this._keyIndices, o = t[e], i = t[n];
		t[e] = i, t[n] = o, r[i.key] = e, r[o.key] = n;
	}
}, Hn = () => 1;
function J(e, n, t, r) {
	let o = function(i) {
		var s;
		return (s = e.outEdges(i)) != null ? s : [];
	};
	return qn(e, String(n), t || Hn, r || o);
}
function qn(e, n, t, r) {
	let o = {}, i = new Pe(), s, a, l = function(u) {
		let d = u.v !== s ? u.v : u.w, c = o[d];
		if (!c) return;
		let f = t(u), h = a.distance + f;
		if (f < 0) throw new Error("dijkstra does not allow negative edge weights. Bad edge: " + u + " Weight: " + f);
		h < c.distance && (c.distance = h, c.predecessor = s, i.decrease(d, h));
	};
	for (e.nodes().forEach(function(u) {
		let d = u === n ? 0 : Number.POSITIVE_INFINITY;
		o[u] = {
			distance: d,
			predecessor: ""
		}, i.add(u, d);
	}); i.size() > 0;) {
		s = i.removeMin();
		let u = o[s];
		if (!u || u.distance === Number.POSITIVE_INFINITY) break;
		a = u, r(s).forEach(l);
	}
	return o;
}
function $n(e, n, t) {
	return e.nodes().reduce(function(r, o) {
		return r[o] = J(e, o, n, t), r;
	}, {});
}
function Fe(e) {
	let n = 0, t = [], r = {}, o = [];
	function i(s) {
		var a;
		let l = r[s] = {
			onStack: !0,
			lowlink: n,
			index: n++
		};
		if (t.push(s), (a = e.successors(s)) == null || a.forEach(function(u) {
			if (u in r) {
				let d = r[u];
				d != null && d.onStack && (l.lowlink = Math.min(l.lowlink, d.index));
			} else {
				i(u);
				let d = r[u];
				d && (l.lowlink = Math.min(l.lowlink, d.lowlink));
			}
		}), l.lowlink === l.index) {
			let u = [], d;
			do {
				d = t.pop();
				let c = r[d];
				c && (c.onStack = !1), u.push(d);
			} while (s !== d);
			o.push(u);
		}
	}
	return e.nodes().forEach(function(s) {
		s in r || i(s);
	}), o;
}
function Un(e) {
	return Fe(e).filter(function(n) {
		var t;
		let r = n[0];
		return r ? n.length > 1 || n.length === 1 && ((t = e.outEdges(r, r)) != null ? t : []).length > 0 : !1;
	});
}
var Jn = () => 1;
function Kn(e, n, t) {
	return Qn(e, n || Jn, t || function(r) {
		var o;
		return (o = e.outEdges(r)) != null ? o : [];
	});
}
function Qn(e, n, t) {
	let r = {}, o = e.nodes();
	return o.forEach(function(i) {
		let s = {};
		r[i] = s, s[i] = {
			distance: 0,
			predecessor: ""
		}, o.forEach(function(a) {
			i !== a && (s[a] = {
				distance: Number.POSITIVE_INFINITY,
				predecessor: ""
			});
		}), t(i).forEach(function(a) {
			let l = a.v === i ? a.w : a.v;
			s[l] = {
				distance: n(a),
				predecessor: i
			};
		});
	}), o.forEach(function(i) {
		let s = r[i];
		s && o.forEach(function(a) {
			let l = r[a];
			l && o.forEach(function(u) {
				let d = l[i], c = s[u], f = l[u];
				if (d && c && f) {
					let h = d.distance + c.distance;
					h < f.distance && (f.distance = h, f.predecessor = c.predecessor);
				}
			});
		});
	}), r;
}
var K = class extends Error {
	constructor(e) {
		super(e), this.name = "CycleException";
	}
};
function De(e) {
	let n = {}, t = {}, r = [];
	function o(i) {
		var s;
		if (i in t) throw new K();
		i in n || (t[i] = !0, n[i] = !0, (s = e.predecessors(i)) == null || s.forEach(o), delete t[i], r.push(i));
	}
	if (e.sinks().forEach(o), Object.keys(n).length !== e.nodeCount()) throw new K();
	return r;
}
function Zn(e) {
	try {
		De(e);
	} catch (n) {
		if (n instanceof K) return !1;
		throw n;
	}
	return !0;
}
function et(e, n, t, r, o) {
	Array.isArray(n) || (n = [n]);
	let i = ((a) => {
		var l;
		return (l = e.isDirected() ? e.successors(a) : e.neighbors(a)) != null ? l : [];
	}), s = {};
	return n.forEach(function(a) {
		if (!e.hasNode(a)) throw new Error("Graph does not have node: " + a);
		o = Ae(e, a, t === "post", s, i, r, o);
	}), o;
}
function Ae(e, n, t, r, o, i, s) {
	return n in r || (r[n] = !0, t || (s = i(s, n)), o(n).forEach(function(a) {
		s = Ae(e, a, t, r, o, i, s);
	}), t && (s = i(s, n))), s;
}
function Ve(e, n, t) {
	return et(e, n, t, function(r, o) {
		return r.push(o), r;
	}, []);
}
function nt(e, n) {
	return Ve(e, n, "post");
}
function tt(e, n) {
	return Ve(e, n, "pre");
}
function rt(e, n) {
	var t;
	let r = new Q(), o = {}, i = new Pe(), s;
	function a(d) {
		let c = d.v === s ? d.w : d.v, f = i.priority(c);
		if (f !== void 0) {
			let h = n(d);
			h < f && (o[c] = s, i.decrease(c, h));
		}
	}
	if (e.nodeCount() === 0) return r;
	e.nodes().forEach(function(d) {
		i.add(d, Number.POSITIVE_INFINITY), r.setNode(d);
	});
	let l = e.nodes()[0];
	l !== void 0 && i.decrease(l, 0);
	let u = !1;
	for (; i.size() > 0;) {
		if (s = i.removeMin(), s in o) r.setEdge(s, o[s]);
		else {
			if (u) throw new Error("Input graph is not connected: " + e);
			u = !0;
		}
		(t = e.nodeEdges(s)) == null || t.forEach(a);
	}
	return r;
}
function ot(e, n, t, r) {
	return it(e, n, t, r != null ? r : ((o) => {
		var i;
		return (i = e.outEdges(o)) != null ? i : [];
	}));
}
function it(e, n, t, r) {
	if (t === void 0) return J(e, n, t, r);
	let o = !1, i = e.nodes();
	for (let s = 0; s < i.length; s++) {
		let a = i[s];
		if (a === void 0) continue;
		let l = r(a);
		for (let u = 0; u < l.length; u++) {
			let d = l[u];
			if (!d) continue;
			let c = d.v === a ? d.v : d.w;
			t({
				v: c,
				w: c === d.v ? d.w : d.v
			}) < 0 && (o = !0);
		}
		if (o) return Me(e, n, t, r);
	}
	return J(e, n, t, r);
}
var T = Q;
function M(e, n, t, r) {
	let o = r;
	for (; e.hasNode(o);) o = $(r);
	return t.dummy = n, e.setNode(o, t), o;
}
function Ye(e) {
	let n = new T().setGraph(e.graph());
	return e.nodes().forEach((t) => n.setNode(t, e.node(t))), e.edges().forEach((t) => {
		let r = n.edge(t.v, t.w) || {
			weight: 0,
			minlen: 1
		}, o = e.edge(t);
		n.setEdge(t.v, t.w, {
			weight: r.weight + o.weight,
			minlen: Math.max(r.minlen, o.minlen)
		});
	}), n;
}
function Z(e) {
	let n = new T({ multigraph: e.isMultigraph() }).setGraph(e.graph());
	return e.nodes().forEach((t) => {
		e.children(t).length || n.setNode(t, e.node(t));
	}), e.edges().forEach((t) => {
		n.setEdge(t, e.edge(t));
	}), n;
}
function se(e, n) {
	let t = e.x, r = e.y, o = n.x - t, i = n.y - r, s = e.width / 2, a = e.height / 2;
	if (!o && !i) throw new Error("Not possible to find intersection inside of the rectangle");
	let l, u;
	return o === 0 || Math.abs(i) * s > Math.abs(o) * a ? (i < 0 && (a = -a), l = a * o / i, u = a) : (o < 0 && (s = -s), l = s, u = s * i / o), {
		x: t + l,
		y: r + u
	};
}
function P(e) {
	let n = D(de(e) + 1).map(() => []);
	return e.nodes().forEach((t) => {
		let r = e.node(t), o = r.rank;
		o !== void 0 && (n[o] || (n[o] = []), n[o][r.order] = t);
	}), n;
}
function Be(e) {
	let n = e.nodes().map((r) => {
		let o = e.node(r).rank;
		return o === void 0 ? Number.MAX_VALUE : o;
	}), t = S(Math.min, n);
	e.nodes().forEach((r) => {
		let o = e.node(r);
		Object.hasOwn(o, "rank") && (o.rank -= t);
	});
}
function We(e) {
	let n = e.nodes().map((s) => e.node(s).rank).filter((s) => s !== void 0), t = S(Math.min, n), r = [];
	e.nodes().forEach((s) => {
		let a = e.node(s).rank - t;
		r[a] || (r[a] = []), r[a].push(s);
	});
	let o = 0, i = e.graph().nodeRankFactor;
	Array.from(r).forEach((s, a) => {
		s === void 0 && a % i !== 0 ? --o : s !== void 0 && o && s.forEach((l) => e.node(l).rank += o);
	});
}
function ae(e, n, t, r) {
	let o = {
		width: 0,
		height: 0
	};
	return arguments.length >= 4 && (o.rank = t, o.order = r), M(e, "border", o, n);
}
function st(e, n = Xe) {
	let t = [];
	for (let r = 0; r < e.length; r += n) {
		let o = e.slice(r, r + n);
		t.push(o);
	}
	return t;
}
var Xe = 65535;
function S(e, n) {
	if (n.length > Xe) return e(...st(n).map((r) => e(...r)));
	else return e(...n);
}
function de(e) {
	let t = e.nodes().map((r) => {
		let o = e.node(r).rank;
		return o === void 0 ? Number.MIN_VALUE : o;
	});
	return S(Math.max, t);
}
function ze(e, n) {
	let t = {
		lhs: [],
		rhs: []
	};
	return e.forEach((r) => {
		n(r) ? t.lhs.push(r) : t.rhs.push(r);
	}), t;
}
function le(e, n) {
	let t = Date.now();
	try {
		return n();
	} finally {
		console.log(e + " time: " + (Date.now() - t) + "ms");
	}
}
function q(e, n) {
	return n();
}
var at = 0;
function $(e) {
	return e + ("" + ++at);
}
function D(e, n, t = 1) {
	n ?? (n = e, e = 0);
	let r = (i) => i < n;
	t < 0 && (r = (i) => n < i);
	let o = [];
	for (let i = e; r(i); i += t) o.push(i);
	return o;
}
function W(e, n) {
	let t = {};
	for (let r of n) e[r] !== void 0 && (t[r] = e[r]);
	return t;
}
function X(e, n) {
	let t;
	return typeof n == "string" ? t = (r) => r[n] : t = n, Object.entries(e).reduce((r, [o, i]) => (r[o] = t(i, o), r), {});
}
function He(e, n) {
	return e.reduce((t, r, o) => (t[r] = n[o], t), {});
}
var V = "\0";
function ee(e, n, t) {
	var u, d, c, f, h, g;
	if (!(e && n && t && n.dummy === "edge" && t.dummy === "edge" && n.edgeObj && t.edgeObj && e[n.edgeObj.v] && e[t.edgeObj.v] && e[n.edgeObj.w] && e[t.edgeObj.w])) return 0;
	let r = !0;
	n.edgeObj.w === t.edgeObj.w && (r = !1);
	let o = r ? (d = (u = e[n.edgeObj.v]) == null ? void 0 : u.rank) != null ? d : NaN : (f = (c = e[n.edgeObj.w]) == null ? void 0 : c.rank) != null ? f : NaN, i = Object.entries(e).find((m) => {
		var L, y;
		return ((L = m[1].edgeObj) == null ? void 0 : L.v) === n.edgeObj.v && ((y = m[1].edgeObj) == null ? void 0 : y.w) === n.edgeObj.w && m[1].rank === o;
	}), s = Object.entries(e).find((m) => {
		var L, y;
		return ((L = m[1].edgeObj) == null ? void 0 : L.v) === t.edgeObj.v && ((y = m[1].edgeObj) == null ? void 0 : y.w) === t.edgeObj.w && m[1].rank === o;
	});
	if (!i || !s) return 0;
	let a = (h = i[1].order) != null ? h : NaN, l = (g = s[1].order) != null ? g : NaN;
	return isNaN(a - l) ? 0 : a - l;
}
var ue = "3.1.4";
var ce = class {
	constructor() {
		je(this, "_sentinel");
		let n = {};
		n._next = n._prev = n, this._sentinel = n;
	}
	dequeue() {
		let n = this._sentinel, t = n._prev;
		if (t !== n) return qe(t), t;
	}
	enqueue(n) {
		let t = this._sentinel;
		n._prev && n._next && qe(n), n._next = t._next, t._next._prev = n, t._next = n, n._prev = t;
	}
	toString() {
		let n = [], t = this._sentinel, r = t._prev;
		for (; r !== t;) n.push(JSON.stringify(r, dt)), r = r._prev;
		return "[" + n.join(", ") + "]";
	}
};
function qe(e) {
	e._prev._next = e._next, e._next._prev = e._prev, delete e._next, delete e._prev;
}
function dt(e, n) {
	if (e !== "_next" && e !== "_prev") return n;
}
var $e = ce;
var lt = () => 1;
function be(e, n) {
	if (e.nodeCount() <= 1) return [];
	let t = ct(e, n || lt);
	return ut(t.graph, t.buckets, t.zeroIdx).flatMap((o) => e.outEdges(o.v, o.w) || []);
}
function ut(e, n, t) {
	var a;
	let r = [], o = n[n.length - 1], i = n[0], s;
	for (; e.nodeCount();) {
		for (; s = i.dequeue();) fe(e, n, t, s);
		for (; s = o.dequeue();) fe(e, n, t, s);
		if (e.nodeCount()) {
			for (let l = n.length - 2; l > 0; --l) if (s = (a = n[l]) == null ? void 0 : a.dequeue(), s) {
				r = r.concat(fe(e, n, t, s, !0) || []);
				break;
			}
		}
	}
	return r;
}
function fe(e, n, t, r, o) {
	let i = [], s = o ? i : void 0;
	return (e.inEdges(r.v) || []).forEach((a) => {
		let l = e.edge(a), u = e.node(a.v);
		o && i.push({
			v: a.v,
			w: a.w
		}), u.out -= l, he(n, t, u);
	}), (e.outEdges(r.v) || []).forEach((a) => {
		let l = e.edge(a), u = a.w, d = e.node(u);
		d.in -= l, he(n, t, d);
	}), e.removeNode(r.v), s;
}
function ct(e, n) {
	let t = new T(), r = 0, o = 0;
	e.nodes().forEach((a) => {
		t.setNode(a, {
			v: a,
			in: 0,
			out: 0
		});
	}), e.edges().forEach((a) => {
		let l = t.edge(a.v, a.w) || 0, u = n(a), d = l + u;
		t.setEdge(a.v, a.w, d);
		let c = t.node(a.v), f = t.node(a.w);
		o = Math.max(o, c.out += u), r = Math.max(r, f.in += u);
	});
	let i = ft(o + r + 3).map(() => new $e()), s = r + 1;
	return t.nodes().forEach((a) => {
		he(i, s, t.node(a));
	}), {
		graph: t,
		buckets: i,
		zeroIdx: s
	};
}
function he(e, n, t) {
	var r, o, i;
	t.out ? t.in ? (i = e[t.out - t.in + n]) == null || i.enqueue(t) : (o = e[e.length - 1]) == null || o.enqueue(t) : (r = e[0]) == null || r.enqueue(t);
}
function ft(e) {
	let n = [];
	for (let t = 0; t < e; t++) n.push(t);
	return n;
}
function Ue(e, n) {
	(e.graph().acyclicer === "greedy" ? be(e, r(e)) : ht(e, n != null ? n : null)).forEach((o) => {
		let i = e.edge(o);
		e.removeEdge(o), i.forwardName = o.name, i.reversed = !0, e.setEdge(o.w, o.v, i, $("rev"));
	});
	function r(o) {
		return (i) => o.edge(i).weight;
	}
}
function ht(e, n) {
	let t = [], r = {}, o = {};
	function i(l) {
		Object.hasOwn(o, l) || (o[l] = !0, r[l] = !0, e.outEdges(l).forEach((u) => {
			Object.hasOwn(r, u.w) ? t.push(u) : i(u.w);
		}), delete r[l]);
	}
	function s(l) {
		var u;
		Object.hasOwn(o, l) || (o[l] = !0, r[l] = !0, (u = e.outEdges(l)) == null || u.forEach((d) => {
			var c, f;
			Object.hasOwn(r, d.w) || ((c = n.node(l)) == null ? void 0 : c.rank) > ((f = n.node(d.w)) == null ? void 0 : f.rank) && bt(e, d.w, d) ? t.push(d) : s(d.w);
		}), delete r[l]);
	}
	let a = i;
	return n && typeof n.node == "function" && (a = s), e.sources().forEach(a), e.nodes().forEach(a), t;
}
function Je(e) {
	e.edges().forEach((n) => {
		let t = e.edge(n);
		if (t.reversed) {
			e.removeEdge(n);
			let r = t.forwardName;
			delete t.reversed, delete t.forwardName, e.setEdge(n.w, n.v, t, r);
		}
	});
}
function bt(e, n, t) {
	let r = /* @__PURE__ */ new Set();
	function o(i) {
		var s;
		if (e.sources().includes(i)) return !0;
		r.add(i);
		for (let a of (s = e.inEdges(i)) != null ? s : []) if (!(a.v === t.v && a.w === t.w) && !r.has(a.v) && o(a.v)) return !0;
		return !1;
	}
	return o(n);
}
function Ke(e) {
	e.graph().dummyChains = [], e.edges().forEach((n) => pt(e, n));
}
function pt(e, n) {
	let t = n.v, r = e.node(t).rank, o = n.w, i = e.node(o).rank, s = n.name, a = e.edge(n), l = a.labelRank;
	if (i === r + 1) return;
	e.removeEdge(n);
	let u, d, c;
	for (c = 0, ++r; r < i; ++c, ++r) a.points = [], d = {
		width: 0,
		height: 0,
		edgeLabel: a,
		edgeObj: n,
		rank: r
	}, u = M(e, "edge", d, "_d"), r === l && (d.width = a.width, d.height = a.height, d.dummy = "edge-label", d.labelpos = a.labelpos), e.setEdge(t, u, { weight: a.weight }, s), c === 0 && e.graph().dummyChains.push(u), t = u;
	e.setEdge(t, o, { weight: a.weight }, s);
}
function Qe(e) {
	e.graph().dummyChains.forEach((n) => {
		let t = e.node(n), r = t.edgeLabel, o;
		for (e.setEdge(t.edgeObj, r); t.dummy;) o = e.successors(n)[0], e.removeNode(n), r.points.push({
			x: t.x,
			y: t.y
		}), t.dummy === "edge-label" && (r.x = t.x, r.y = t.y, r.width = t.width, r.height = t.height), n = o, t = e.node(n);
	});
}
function U(e) {
	let n = {};
	function t(r) {
		let o = e.node(r);
		if (Object.hasOwn(n, r)) return o.rank;
		n[r] = !0;
		let i = e.outEdges(r), s = i ? i.map((l) => l == null ? Number.POSITIVE_INFINITY : t(l.w) - e.edge(l).minlen) : [], a = S(Math.min, s);
		return a === Number.POSITIVE_INFINITY && (a = 0), o.rank = a;
	}
	e.sources().forEach(t);
}
function A(e, n) {
	return e.node(n.w).rank - e.node(n.v).rank - e.edge(n).minlen;
}
var ne = Et;
function Et(e) {
	let n = new T({ directed: !1 }), t = e.nodes();
	if (t.length === 0) throw new Error("Graph must have at least one node");
	let r = t[0], o = e.nodeCount();
	n.setNode(r, {});
	let i, s;
	for (; Lt(n, e) < o && (i = yt(n, e), !!i);) s = n.hasNode(i.v) ? A(e, i) : -A(e, i), wt(n, e, s);
	return n;
}
function Lt(e, n) {
	function t(r) {
		let o = n.nodeEdges(r);
		o && o.forEach((i) => {
			let s = i.v, a = r === s ? i.w : s;
			!e.hasNode(a) && !A(n, i) && (e.setNode(a, {}), e.setEdge(r, a, {}), t(a));
		});
	}
	return e.nodes().forEach(t), e.nodeCount();
}
function yt(e, n) {
	return n.edges().reduce((r, o) => {
		let i = Number.POSITIVE_INFINITY;
		return e.hasNode(o.v) !== e.hasNode(o.w) && (i = A(n, o)), i < r[0] ? [i, o] : r;
	}, [Number.POSITIVE_INFINITY, null])[1];
}
function wt(e, n, t) {
	e.nodes().forEach((r) => n.node(r).rank += t);
}
var { preorder: Nt, postorder: Gt } = H, en = Y;
Y.initLowLimValues = pe;
Y.initCutValues = ge;
Y.calcCutValue = nn;
Y.leaveEdge = rn;
Y.enterEdge = on;
Y.exchangeEdges = sn;
function Y(e) {
	e = Ye(e), U(e);
	let n = ne(e);
	pe(n), ge(n, e);
	let t, r;
	for (; t = rn(n);) r = on(n, e, t), sn(n, e, t, r);
}
function ge(e, n) {
	let t = Gt(e, e.nodes());
	t = t.slice(0, t.length - 1), t.forEach((r) => vt(e, n, r));
}
function vt(e, n, t) {
	let o = e.node(t).parent, i = e.edge(t, o);
	i.cutvalue = nn(e, n, t);
}
function nn(e, n, t) {
	let o = e.node(t).parent, i = !0, s = n.edge(t, o), a;
	s || (i = !1, s = n.edge(o, t)), a = s.weight;
	let l = n.inEdges(t) || [], u = n.outEdges(t) || [], d = l.length, c = d + u.length;
	for (let f = 0; f < c; f++) {
		let h = f < d ? l[f] : u[f - d], g = h.v === t;
		if (f >= d && h.w === t) continue;
		let m = g ? h.w : h.v;
		if (m !== o) {
			let L = g === i, y = n.edge(h).weight;
			a += L ? y : -y;
			let b = e.edge(t, m);
			if (b) {
				let p = b.cutvalue;
				a += L ? -p : p;
			}
		}
	}
	return a;
}
function pe(e, n) {
	arguments.length < 2 && (n = e.nodes()[0]), tn(e, {}, 1, n);
}
function tn(e, n, t, r, o) {
	let i = t, s = e.node(r);
	n[r] = !0;
	let a = e.neighbors(r);
	return a && a.forEach((l) => {
		Object.hasOwn(n, l) || (t = tn(e, n, t, l, r));
	}), s.low = i, s.lim = t++, o ? s.parent = o : delete s.parent, t;
}
function rn(e) {
	return e.edges().find((n) => e.edge(n).cutvalue < 0);
}
function on(e, n, t) {
	let r = t.v, o = t.w;
	n.hasEdge(r, o) || (r = t.w, o = t.v);
	let i = e.node(r), s = e.node(o), a = i, l = !1;
	return i.lim > s.lim && (a = s, l = !0), n.edges().filter((d) => l === Ze(e, e.node(d.v), a) && l !== Ze(e, e.node(d.w), a)).reduce((d, c) => A(n, c) < A(n, d) ? c : d);
}
function sn(e, n, t, r) {
	let o = t.v, i = t.w;
	e.removeEdge(o, i), e.setEdge(r.v, r.w, {}), pe(e), ge(e, n), kt(e, n);
}
function kt(e, n) {
	let t = e.nodes().find((o) => !e.node(o).parent);
	if (!t) return;
	let r = Nt(e, [t]);
	r = r.slice(1), r.forEach((o) => {
		let s = e.node(o).parent, a = n.edge(o, s), l = !1;
		a || (a = n.edge(s, o), l = !0), n.node(o).rank = n.node(s).rank + (l ? a.minlen : -a.minlen);
	});
}
function Ze(e, n, t) {
	return t.low <= n.lim && n.lim <= t.lim;
}
var dn = xt;
function xt(e) {
	let n = e.graph().ranker;
	if (typeof n == "function") return n(e);
	switch (n) {
		case "network-simplex":
			an(e);
			break;
		case "tight-tree":
			Ot(e);
			break;
		case "longest-path":
			_t(e);
			break;
		case "none": break;
		default: an(e);
	}
}
var _t = U;
function Ot(e) {
	U(e), ne(e);
}
function an(e) {
	en(e);
}
var ln = Ct;
function Ct(e) {
	let n = jt(e), t = e.graph();
	if (!Array.isArray(t.dummyChains)) return;
	t.dummyChains.forEach((o) => {
		let i = e.node(o), s = i.edgeObj, a = Tt(e, n, s.v, s.w), l = a.path, u = a.lca, d = 0, c = l[d], f = !0;
		for (; o !== s.w;) {
			if (i = e.node(o), f) {
				for (; (c = l[d]) !== u && e.node(c).maxRank < i.rank;) d++;
				c === u && (f = !1);
			}
			if (!f) {
				for (; d < l.length - 1 && e.node(l[d + 1]).minRank <= i.rank;) d++;
				c = l[d];
			}
			c !== void 0 && e.setParent(o, c), o = e.successors(o)[0];
		}
	});
}
function Tt(e, n, t, r) {
	let o = [], i = [], s = Math.min(n[t].low, n[r].low), a = Math.max(n[t].lim, n[r].lim), l;
	l = t;
	do
		l = e.parent(l), o.push(l);
	while (l && (n[l].low > s || a > n[l].lim));
	let u = l, d = r;
	for (; (d = e.parent(d)) !== u;) i.push(d);
	return {
		path: o.concat(i.reverse()),
		lca: u
	};
}
function jt(e) {
	let n = {}, t = 0;
	function r(o) {
		let i = t;
		e.children(o).forEach(r), n[o] = {
			low: i,
			lim: t++
		};
	}
	return e.children(V).forEach(r), n;
}
function un(e) {
	let n = M(e, "root", {}, "_root"), t = Rt(e), r = Object.values(t), o = S(Math.max, r) - 1, i = 2 * o + 1;
	e.graph().nestingRoot = n, e.edges().forEach((a) => e.edge(a).minlen *= i);
	let s = It(e) + 1;
	e.children(V).forEach((a) => {
		cn(e, n, i, s, o, t, a);
	}), e.graph().nodeRankFactor = i;
}
function cn(e, n, t, r, o, i, s) {
	var c;
	let a = e.children(s);
	if (!a.length) {
		s !== n && e.setEdge(n, s, {
			weight: 0,
			minlen: t
		});
		return;
	}
	let l = ae(e, "_bt"), u = ae(e, "_bb"), d = e.node(s);
	e.setParent(l, s), d.borderTop = l, e.setParent(u, s), d.borderBottom = u, a.forEach((f) => {
		var b;
		cn(e, n, t, r, o, i, f);
		let h = e.node(f), g = h.borderTop ? h.borderTop : f, m = h.borderBottom ? h.borderBottom : f, L = h.borderTop ? r : 2 * r, y = g !== m ? 1 : o - ((b = i[s]) != null ? b : 0) + 1;
		e.setEdge(l, g, {
			weight: L,
			minlen: y,
			nestingEdge: !0
		}), e.setEdge(m, u, {
			weight: L,
			minlen: y,
			nestingEdge: !0
		});
	}), e.parent(s) || e.setEdge(n, l, {
		weight: 0,
		minlen: o + ((c = i[s]) != null ? c : 0)
	});
}
function Rt(e) {
	let n = {};
	function t(r, o) {
		let i = e.children(r);
		i && i.length && i.forEach((s) => t(s, o + 1)), n[r] = o;
	}
	return e.children(V).forEach((r) => t(r, 1)), n;
}
function It(e) {
	return e.edges().reduce((n, t) => n + e.edge(t).weight, 0);
}
function fn(e) {
	let n = e.graph();
	e.removeNode(n.nestingRoot), delete n.nestingRoot, e.edges().forEach((t) => {
		e.edge(t).nestingEdge && e.removeEdge(t);
	});
}
var bn = Mt;
function Mt(e) {
	function n(t) {
		let r = e.children(t), o = e.node(t);
		if (r.length && r.forEach(n), o && Object.hasOwn(o, "minRank")) {
			o.borderLeft = [], o.borderRight = [];
			for (let i = o.minRank, s = o.maxRank + 1; i < s; ++i) hn(e, "borderLeft", "_bl", t, o, i), hn(e, "borderRight", "_br", t, o, i);
		}
	}
	e.children(V).forEach(n);
}
function hn(e, n, t, r, o, i) {
	let s = {
		width: 0,
		height: 0,
		rank: i,
		borderType: n
	}, a = o[n][i - 1], l = M(e, "border", s, t);
	o[n][i] = l, e.setParent(l, r), a && e.setEdge(a, l, { weight: 1 });
}
function pn(e) {
	var t;
	let n = (t = e.graph().rankdir) == null ? void 0 : t.toLowerCase();
	(n === "lr" || n === "rl") && En(e);
}
function mn(e) {
	var t;
	let n = (t = e.graph().rankdir) == null ? void 0 : t.toLowerCase();
	(n === "bt" || n === "rl") && Pt(e), (n === "lr" || n === "rl") && (Ft(e), En(e));
}
function En(e) {
	e.nodes().forEach((n) => gn(e.node(n))), e.edges().forEach((n) => gn(e.edge(n)));
}
function gn(e) {
	let n = e.width;
	e.width = e.height, e.height = n;
}
function Pt(e) {
	e.nodes().forEach((n) => me(e.node(n))), e.edges().forEach((n) => {
		var r;
		let t = e.edge(n);
		(r = t.points) == null || r.forEach(me), Object.hasOwn(t, "y") && me(t);
	});
}
function me(e) {
	e.y = -e.y;
}
function Ft(e) {
	e.nodes().forEach((n) => Ee(e.node(n))), e.edges().forEach((n) => {
		var r;
		let t = e.edge(n);
		(r = t.points) == null || r.forEach(Ee), Object.hasOwn(t, "x") && Ee(t);
	});
}
function Ee(e) {
	let n = e.x;
	e.x = e.y, e.y = n;
}
function Le(e, n = null) {
	let t = {}, r = e.nodes().filter((d) => !e.children(d).length), o = r.map((d) => e.node(d).rank), s = D(S(Math.max, o) + 1).map(() => []);
	function a(d) {
		if (t[d]) return;
		t[d] = !0;
		s[e.node(d).rank].push(d);
		let f = e.successors(d);
		f && [...f].sort((g, m) => u(g, m)).forEach(a);
	}
	r.sort((d, c) => e.node(d).rank - e.node(c).rank).forEach(a);
	function u(d, c) {
		return ee(n, e.node(d), e.node(c));
	}
	return s;
}
function ye(e, n) {
	let t = 0;
	for (let r = 1; r < n.length; ++r) t += At(e, n[r - 1], n[r]);
	return t;
}
function At(e, n, t) {
	let r = He(t, t.map((u, d) => d)), o = n.flatMap((u) => {
		let d = e.outEdges(u);
		return d ? d.map((c) => ({
			pos: r[c.w],
			weight: e.edge(c).weight
		})).sort((c, f) => c.pos - f.pos) : [];
	}), i = 1;
	for (; i < t.length;) i <<= 1;
	let s = 2 * i - 1;
	i -= 1;
	let a = new Array(s).fill(0), l = 0;
	return o.forEach((u) => {
		let d = u.pos + i;
		a[d] += u.weight;
		let c = 0;
		for (; d > 0;) d % 2 && (c += a[d + 1]), d = d - 1 >> 1, a[d] += u.weight;
		l += u.weight * c;
	}), l;
}
function we(e, n = []) {
	return n.map((t) => {
		let r = e.inEdges(t);
		if (!r || !r.length) return { v: t };
		{
			let o = r.reduce((i, s) => {
				let a = e.edge(s), l = e.node(s.v);
				return {
					sum: i.sum + a.weight * l.order,
					weight: i.weight + a.weight
				};
			}, {
				sum: 0,
				weight: 0
			});
			return {
				v: t,
				barycenter: o.sum / o.weight,
				weight: o.weight
			};
		}
	});
}
function Ne(e, n) {
	let t = {};
	e.forEach((o, i) => {
		let s = {
			indegree: 0,
			in: [],
			out: [],
			vs: [o.v],
			i
		};
		o.barycenter !== void 0 && (s.barycenter = o.barycenter, s.weight = o.weight), t[o.v] = s;
	}), n.edges().forEach((o) => {
		let i = t[o.v], s = t[o.w];
		i !== void 0 && s !== void 0 && (s.indegree++, i.out.push(s));
	});
	return Vt(Object.values(t).filter((o) => !o.indegree));
}
function Vt(e) {
	let n = [];
	function t(o) {
		return (i) => {
			i.merged || (i.barycenter === void 0 || o.barycenter === void 0 || i.barycenter >= o.barycenter) && Yt(o, i);
		};
	}
	function r(o) {
		return (i) => {
			i.in.push(o), --i.indegree === 0 && e.push(i);
		};
	}
	for (; e.length;) {
		let o = e.pop();
		n.push(o), o.in.reverse().forEach(t(o)), o.out.forEach(r(o));
	}
	return n.filter((o) => !o.merged).map((o) => W(o, [
		"vs",
		"i",
		"barycenter",
		"weight"
	]));
}
function Yt(e, n) {
	let t = 0, r = 0;
	e.weight && (t += e.barycenter * e.weight, r += e.weight), n.weight && (t += n.barycenter * n.weight, r += n.weight), e.vs = n.vs.concat(e.vs), e.barycenter = t / r, e.weight = r, e.i = Math.min(n.i, e.i), n.merged = !0;
}
function Ge(e, n, t, r, o) {
	let i = {}, s = null, a = null, l = o;
	typeof n == "boolean" ? (l = n, i = {}) : n && (i = n, s = t != null ? t : null, a = r != null ? r : null);
	let u = ze(e, (y) => Object.hasOwn(y, "barycenter")), d = u.lhs, c = u.rhs.sort((y, b) => b.i - y.i), f = [], h = 0, g = 0, m = 0;
	d.sort(Bt(a, s, !!l));
	for (let [y, b] of Object.entries(i)) {
		let p = d.findIndex((E) => E.vs[0] === y);
		d.splice(p + 1, 0, b);
	}
	m = Ln(f, c, m), d.forEach((y) => {
		m += y.vs.length, f.push(y.vs), h += y.barycenter * y.weight, g += y.weight, m = Ln(f, c, m);
	});
	let L = { vs: f.flat(1) };
	return g && (L.barycenter = h / g, L.weight = g), L;
}
function Ln(e, n, t) {
	let r;
	for (; n.length && (r = n[n.length - 1]).i <= t;) n.pop(), e.push(r.vs), t++;
	return t;
}
function Bt(e, n, t) {
	return (r, o) => {
		if (r.barycenter < o.barycenter) return -1;
		if (r.barycenter > o.barycenter) return 1;
		if (e && (typeof r.vs[0] == "string" || typeof o.vs[0] == "string")) {
			let a = ee(n, e.node(r.vs[0]), e.node(o.vs[0]));
			if (a !== 0) return a;
		}
		return t ? o.i - r.i : r.i - o.i;
	};
}
function te(e, n, t, r, o) {
	var y, b, p, E, w, k, _, O, j, R, I;
	let i = null, s = o;
	typeof r == "boolean" ? (s = r, i = null) : r !== void 0 && (i = r);
	let a = e.children(n), l = e.node(n), u = l ? l.borderLeft : void 0, d = l ? l.borderRight : void 0, c = {};
	u && (a = a.filter((v) => v !== u && v !== d));
	let f = we(e, a);
	f.forEach((v) => {
		if (e.children(v.v).length) {
			let { result: x } = te(e, v.v, t, i, s);
			c[v.v] = x, Object.hasOwn(x, "barycenter") && Xt(v, x);
		}
	});
	let h = Ne(f, t);
	Wt(h, c);
	let g = {}, m = !1;
	for (let v = 0; v < h.length; v++) for (let x = v + 1; x < h.length; x++) if (!(!h[v] || !h[x] || !((y = h[v]) != null && y.barycenter) || !((b = h[x]) != null && b.barycenter)) && ((p = h[v]) == null ? void 0 : p.barycenter) === h[x].barycenter) {
		let G = (w = (E = h[v]) == null ? void 0 : E.vs[0]) != null ? w : "", N = (_ = (k = h[x]) == null ? void 0 : k.vs[0]) != null ? _ : "", C = e.node(G), B = e.node(N);
		if (C.dummy === "edge" && B.dummy === "edge" && ((O = C.edgeObj) == null ? void 0 : O.v) === ((j = B.edgeObj) == null ? void 0 : j.v) && ((R = C.edgeObj) == null ? void 0 : R.w) === ((I = B.edgeObj) == null ? void 0 : I.w)) if (C.edgeLabel.reversed) {
			g[N] = h[v], h.splice(v, 1), v--;
			break;
		} else g[G] || (g[G] = h[x], h.splice(x, 1), x--);
		else m = !0;
	}
	let L = Ge(h, g, i, e, s);
	if (u && d) {
		L.vs = [
			u,
			L.vs,
			d
		].flat(1);
		let v = e.predecessors(u);
		if (v && v.length) {
			let x = e.node(v[0]), G = e.predecessors(d), N = e.node(G[0]);
			Object.hasOwn(L, "barycenter") || (L.barycenter = 0, L.weight = 0), L.barycenter = (L.barycenter * L.weight + x.order + N.order) / (L.weight + 2), L.weight += 2;
		}
	}
	return Object.defineProperty(L, "result", {
		value: L,
		enumerable: !1,
		configurable: !0,
		writable: !0
	}), Object.defineProperty(L, "usedBias", {
		value: m,
		enumerable: !1,
		configurable: !0,
		writable: !0
	}), L;
}
function Wt(e, n) {
	e.forEach((t) => {
		t.vs = t.vs.flatMap((r) => n[r] ? n[r].vs : r);
	});
}
function Xt(e, n) {
	e.barycenter !== void 0 ? (e.barycenter = (e.barycenter * e.weight + n.barycenter * n.weight) / (e.weight + n.weight), e.weight += n.weight) : (e.barycenter = n.barycenter, e.weight = n.weight);
}
function ve(e, n, t, r) {
	r || (r = e.nodes());
	let o = zt(e), i = new T({ compound: !0 }).setGraph({ root: o }).setDefaultNodeLabel((s) => e.node(s));
	return r.forEach((s) => {
		let a = e.node(s), l = e.parent(s);
		if (a.rank === n || a.minRank <= n && n <= a.maxRank) {
			i.setNode(s), i.setParent(s, l || o);
			let u = e[t](s);
			u && u.forEach((d) => {
				let c = d.v === s ? d.w : d.v, f = i.edge(c, s), h = f !== void 0 ? f.weight : 0;
				i.setEdge(c, s, { weight: e.edge(d).weight + h });
			}), Object.hasOwn(a, "minRank") && i.setNode(s, {
				borderLeft: a.borderLeft[n],
				borderRight: a.borderRight[n]
			});
		}
	}), i;
}
function zt(e) {
	let n;
	for (; e.hasNode(n = $("_root")););
	return n;
}
function ke(e, n, t) {
	let r = {}, o;
	t.forEach((i) => {
		let s = e.parent(i), a, l;
		for (; s;) {
			if (a = e.parent(s), a ? (l = r[a], r[a] = s) : (l = o, o = s), l && l !== s) {
				n.setEdge(l, s);
				return;
			}
			s = a;
		}
	});
}
function re(e, n = {}, t = null) {
	if (typeof n.customOrder == "function") {
		n.customOrder(e, re);
		return;
	}
	let r = de(e), o = yn(e, D(1, r + 1), "inEdges"), i = yn(e, D(r, -1, -1), "outEdges"), s = Le(e, t);
	if (wn(e, s), n.disableOptimalOrderHeuristic) return;
	let a = Number.POSITIVE_INFINITY, l, u = n.constraints || [];
	for (let d = 0, c = 0; c < 4; ++d, ++c) {
		Ht(d % 2 ? o : i, d % 4 >= 2, u, t), s = P(e);
		let f = ye(e, s);
		f < a ? (c = 0, l = Object.assign({}, s), a = f) : f === a && (l = structuredClone(s));
	}
	wn(e, l);
}
function yn(e, n, t) {
	let r = /* @__PURE__ */ new Map(), o = (i, s) => {
		r.has(i) || r.set(i, []), r.get(i).push(s);
	};
	for (let i of e.nodes()) {
		let s = e.node(i);
		if (typeof s.rank == "number" && o(s.rank, i), typeof s.minRank == "number" && typeof s.maxRank == "number") for (let a = s.minRank; a <= s.maxRank; a++) a !== s.rank && o(a, i);
	}
	return n.map(function(i) {
		return ve(e, i, t, r.get(i) || []);
	});
}
function Ht(e, n, t, r) {
	let o = !0, i = new T();
	e.forEach(function(s) {
		t.forEach((d) => i.setEdge(d.left, d.right));
		let a = s.graph().root, { result: l, usedBias: u } = te(s, a, i, r, o);
		n && u && (o = !o), l.vs.forEach((d, c) => s.node(d).order = c), ke(s, i, l.vs);
	});
}
function wn(e, n) {
	Object.values(n).forEach((t) => t.forEach((r, o) => e.node(r).order = o));
}
function qt(e, n) {
	let t = {};
	function r(o, i) {
		let s = 0, a = 0, l = o.length, u = i[i.length - 1];
		return i.forEach((d, c) => {
			let f = Ut(e, d), h = f ? e.node(f).order : l;
			(f || d === u) && (i.slice(a, c + 1).forEach((g) => {
				let m = e.predecessors(g);
				m && m.forEach((L) => {
					let y = e.node(L), b = y.order;
					(b < s || h < b) && !(y.dummy && e.node(g).dummy) && Gn(t, L, g);
				});
			}), a = c + 1, s = h);
		}), i;
	}
	return n.length && n.reduce(r), t;
}
function $t(e, n) {
	let t = {};
	function r(a) {
		var l;
		return ((l = e.node(a)) == null ? void 0 : l.dummy) === "border";
	}
	if (!e.nodes().some(r)) return t;
	function i(a, l, u, d, c) {
		D(l, u).forEach((f) => {
			let h = a[f];
			if (h !== void 0 && e.node(h).dummy) {
				let g = e.predecessors(h);
				g && g.forEach((m) => {
					if (m === void 0) return;
					let L = e.node(m);
					L.dummy && (L.order < d || L.order > c) && Gn(t, m, h);
				});
			}
		});
	}
	function s(a, l) {
		let u = -1, d = -1, c = 0;
		return l.forEach((f, h) => {
			if (r(f)) {
				let g = e.predecessors(f);
				if (g && g.length) {
					let m = g[0];
					if (m === void 0) return;
					d = e.node(m).order, i(l, c, h, u, d), c = h, u = d;
				}
			}
			i(l, c, l.length, d, a.length);
		}), l;
	}
	return n.length && n.reduce(s), t;
}
function Ut(e, n) {
	if (e.node(n).dummy) {
		let t = e.predecessors(n);
		if (t) return t.find((r) => e.node(r).dummy);
	}
}
function Gn(e, n, t) {
	if (n > t) {
		let o = n;
		n = t, t = o;
	}
	let r = e[n];
	r || (e[n] = r = {}), r[t] = !0;
}
function Jt(e, n, t) {
	if (n > t) {
		let o = n;
		n = t, t = o;
	}
	let r = e[n];
	return r !== void 0 && Object.hasOwn(r, t);
}
function Kt(e, n, t, r, o) {
	let i = {}, s = {}, a = {};
	return n.forEach((l) => {
		l.forEach((u, d) => {
			i[u] = u, s[u] = u, a[u] = d;
		});
	}), n.forEach((l) => {
		let u = -1, d = -1, c = !1, f = l, h = l.findIndex((g) => (o == null ? void 0 : o.includes(g)) || Nn(g, e, o));
		h > 0 && (f = [
			l[h],
			...l.slice(0, h),
			...l.slice(h + 1)
		], c = !0), f.forEach((g) => {
			var L;
			let m = r(g);
			if (m && m.length) {
				o != null && o.includes(g) && (m = m.filter((p) => Nn(p, e, o)));
				let y = m.sort((p, E) => {
					let w = a[p], k = a[E];
					return (w !== void 0 ? w : 0) - (k !== void 0 ? k : 0);
				}), b = (y.length - 1) / 2;
				for (let p = Math.floor(b), E = Math.ceil(b); p <= E; ++p) {
					let w = y[p];
					if (w === void 0) continue;
					let k = a[w];
					if (k !== void 0 && s[g] === g && u < k && a[w] !== d && !Jt(t, g, w)) {
						let _ = i[w];
						_ !== void 0 && (s[w] = g, s[g] = i[g] = _, u = k, c && (u = -1, d = (L = a[w]) != null ? L : -1, c = !1));
					}
				}
			}
		});
	}), {
		root: i,
		align: s
	};
}
function Qt(e, n, t, r, o = !1) {
	let i = {}, s = Zt(e, n, t, o), a = o ? "borderLeft" : "borderRight";
	function l(h, g) {
		let m = s.nodes().slice(), L = {}, y = m.pop();
		for (; y;) {
			if (L[y]) h(y);
			else {
				L[y] = !0, m.push(y);
				for (let b of g(y)) m.push(b);
			}
			y = m.pop();
		}
	}
	function u(h) {
		let g = s.inEdges(h);
		g ? i[h] = g.reduce((m, L) => {
			var p;
			let y = (p = i[L.v]) != null ? p : 0, b = s.edge(L);
			return Math.max(m, y + (b !== void 0 ? b : 0));
		}, 0) : i[h] = 0;
	}
	function d(h) {
		let g = s.outEdges(h), m = Number.POSITIVE_INFINITY;
		g && (m = g.reduce((y, b) => {
			let p = i[b.w], E = s.edge(b);
			return Math.min(y, (p !== void 0 ? p : 0) - (E !== void 0 ? E : 0));
		}, Number.POSITIVE_INFINITY));
		let L = e.node(h);
		m !== Number.POSITIVE_INFINITY && L.borderType !== a && (i[h] = Math.max(i[h] !== void 0 ? i[h] : 0, m));
	}
	function c(h) {
		return s.predecessors(h) || [];
	}
	function f(h) {
		return s.successors(h) || [];
	}
	return l(u, c), l(d, f), Object.keys(r).forEach((h) => {
		var m;
		let g = t[h];
		g !== void 0 && (i[h] = (m = i[g]) != null ? m : 0);
	}), i;
}
function Zt(e, n, t, r) {
	let o = new T(), i = e.graph(), s = rr(i.nodesep, i.edgesep, r);
	return n.forEach((a) => {
		let l;
		a.forEach((u) => {
			let d = t[u];
			if (d !== void 0) {
				if (o.setNode(d), l !== void 0) {
					let c = t[l];
					if (c !== void 0) {
						let f = o.edge(c, d);
						o.setEdge(c, d, Math.max(s(e, u, l), f || 0));
					}
				}
				l = u;
			}
		});
	}), o;
}
function er(e, n) {
	return Object.values(n).reduce((t, r) => {
		let o = Number.NEGATIVE_INFINITY, i = Number.POSITIVE_INFINITY;
		Object.entries(r).forEach(([a, l]) => {
			let u = or(e, a) / 2;
			o = Math.max(l + u, o), i = Math.min(l - u, i);
		});
		let s = o - i;
		return s < t[0] && (t = [s, r]), t;
	}, [Number.POSITIVE_INFINITY, null])[1];
}
function nr(e, n) {
	let t = Object.values(n), r = S(Math.min, t), o = S(Math.max, t);
	["u", "d"].forEach((i) => {
		["l", "r"].forEach((s) => {
			let a = i + s, l = e[a];
			if (!l || l === n) return;
			let u = Object.values(l), d = r - S(Math.min, u);
			s !== "l" && (d = o - S(Math.max, u)), d && (e[a] = X(l, (c) => c + d));
		});
	});
}
function tr(e, n = void 0) {
	let t = e.ul;
	return t ? X(t, (r, o) => {
		var s, a;
		if (n) {
			let u = e[n.toLowerCase()];
			if (u && u[o] !== void 0) return u[o];
		}
		let i = Object.values(e).map((l) => {
			let u = l[o];
			return u !== void 0 ? u : 0;
		}).sort((l, u) => l - u);
		return (((s = i[1]) != null ? s : 0) + ((a = i[2]) != null ? a : 0)) / 2;
	}) : {};
}
function vn(e, n) {
	let t = P(e), r = Object.assign(qt(e, t), $t(e, t)), o = {}, i;
	["u", "d"].forEach((a) => {
		i = a === "u" ? t : Object.values(t).reverse(), ["l", "r"].forEach((l) => {
			l === "r" && (i = i.map((f) => Object.values(f).reverse()));
			let d = Kt(e, i, r, (f) => (a === "u" ? e.predecessors(f) : e.successors(f)) || [], n), c = Qt(e, i, d.root, d.align, l === "r");
			l === "r" && (c = X(c, (f) => -f)), o[a + l] = c;
		});
	});
	return nr(o, er(e, o)), tr(o, e.graph().align);
}
function rr(e, n, t) {
	return (r, o, i) => {
		let s = r.node(o), a = r.node(i), l = 0, u;
		if (l += s.width / 2, Object.hasOwn(s, "labelpos")) switch (s.labelpos.toLowerCase()) {
			case "l":
				u = -s.width / 2;
				break;
			case "r":
				u = s.width / 2;
				break;
		}
		if (u && (l += t ? u : -u), u = void 0, l += (s.dummy ? n : e) / 2, l += (a.dummy ? n : e) / 2, l += a.width / 2, Object.hasOwn(a, "labelpos")) switch (a.labelpos.toLowerCase()) {
			case "l":
				u = a.width / 2;
				break;
			case "r":
				u = -a.width / 2;
				break;
		}
		return u && (l += t ? u : -u), l;
	};
}
function or(e, n) {
	return e.node(n).width;
}
function Nn(e, n, t) {
	var s;
	if (!t) return !1;
	let r = (s = n.node(e)) == null ? void 0 : s.edgeObj;
	if (!r || n.node(e).edgeLabel.reversed) return !1;
	let o = t.indexOf(r == null ? void 0 : r.v), i = t.indexOf(r == null ? void 0 : r.w);
	return o !== -1 && i !== -1 && o === (i + 1) % t.length || o === (i - 1) % t.length;
}
function kn(e, n) {
	e = Z(e), ir(e), Object.entries(vn(e, n)).forEach(([t, r]) => e.node(t).x = r);
}
function ir(e) {
	let n = P(e), t = e.graph(), r = t.ranksep, o = t.rankalign, i = 0;
	n.forEach((s) => {
		let a = s.reduce((l, u) => {
			var c;
			let d = (c = e.node(u).height) != null ? c : 0;
			return l > d ? l : d;
		}, 0);
		s.forEach((l) => {
			let u = e.node(l);
			o === "top" ? u.y = i + u.height / 2 : o === "bottom" ? u.y = i + a - u.height / 2 : u.y = i + a / 2;
		}), i += a + r;
	});
}
var xn = /* @__PURE__ */ new WeakMap();
function Oe(e, n = {}) {
	return In(e, q, n), e;
}
function _n(e, n, t) {
	let r = n;
	for (; r !== void 0;) {
		let o = e.parent(r);
		if (o === t) return r;
		r = o;
	}
}
function In(e, n, t) {
	var y;
	let r = e.nodes().filter((b) => e.children(b).length), o = {};
	r.forEach((b) => {
		let p = e.node(b);
		if (p && p.rankdir) {
			let E = new T({
				multigraph: !0,
				compound: !0
			});
			E.setGraph({ rankdir: p.rankdir });
			let w = e.children(b);
			w.forEach((G) => {
				let N = { ...e.node(G) };
				E.setNode(G, N);
				let C = e.parent(G);
				C && C !== b && w.includes(C) && E.setParent(G, C);
			});
			let k = /* @__PURE__ */ new Set();
			e.edges().forEach((G) => {
				let N = _n(e, G.v, b), C = _n(e, G.w, b);
				if (N === G.v && C === G.w) E.setEdge(G, { ...e.edge(G) });
				else if (N && C && N !== C) {
					let B = `${N}\0${C}`;
					k.has(B) || (k.add(B), E.setEdge(N, C, { ...e.edge(G) }));
				}
			}), In(E, n, t);
			let _ = Rn(E);
			Cn(_, n, t, null), Tn(E, _);
			let O = Infinity, j = Infinity, R = -Infinity, I = -Infinity;
			E.nodes().forEach((G) => {
				if (G === b) return;
				let N = E.node(G);
				N && typeof N.x == "number" && typeof N.y == "number" && typeof N.width == "number" && typeof N.height == "number" && (O = Math.min(O, N.x - N.width / 2), R = Math.max(R, N.x + N.width / 2), j = Math.min(j, N.y - N.height / 2), I = Math.max(I, N.y + N.height / 2));
			}), (!isFinite(O) || !isFinite(j) || !isFinite(R) || !isFinite(I)) && (O = j = 0, R = I = 0);
			let v = R - O, x = I - j;
			o[b] = {
				minX: O,
				minY: j,
				maxX: R,
				maxY: I,
				width: v,
				height: x,
				offsetX: O,
				offsetY: j
			}, p._dagreClusterSubgraph = E;
		}
	});
	let i = [], s = (b) => {
		let p = [], E = (e.children(b) || []).filter((w) => w !== b);
		for (; E.length > 0;) {
			let w = E.shift();
			p.push(w), (e.children(w) || []).filter((k) => k !== w).forEach((k) => E.push(k));
		}
		return p;
	}, a = /* @__PURE__ */ new Map();
	r.forEach((b) => {
		let p = e.node(b);
		p && p.rankdir && o[b] && a.set(b, (e.children(b) || []).filter((E) => E !== b));
	});
	let l = new Set([...a.values()].flat()), u = /* @__PURE__ */ new Map();
	a.forEach((b, p) => {
		l.has(p) || u.set(p, s(p));
	});
	let d = new Set([...u.values()].flat()), c = (b) => {
		for (let [p, E] of u) if (E.includes(b)) return p;
		return b;
	}, f = [];
	e.edges().forEach((b) => {
		(d.has(b.v) || d.has(b.w)) && f.push({
			edge: b,
			label: e.edge(b)
		});
	});
	let h = /* @__PURE__ */ new Map();
	d.forEach((b) => {
		let p = e.parent(b);
		h.set(b, typeof p == "string" ? p : void 0);
	}), u.forEach((b, p) => {
		let E = e.node(p), w = [];
		b.forEach((O) => {
			let j = e.node(O);
			j && (w.push({
				id: O,
				node: j,
				parent: h.get(O)
			}), e.removeNode(O));
		});
		let k = f.filter(({ edge: O }) => b.includes(O.v) || b.includes(O.w)), _ = o[p];
		E && (i.push({
			clusterId: p,
			subgraph: E._dagreClusterSubgraph,
			bounds: _,
			children: b,
			removedNodes: w,
			removedEdges: k
		}), E.width = _.width, E.height = _.height);
	});
	let g = /* @__PURE__ */ new Set();
	f.forEach(({ edge: b, label: p }) => {
		let E = c(b.v), w = c(b.w);
		if (E !== w && e.hasNode(E) && e.hasNode(w)) {
			let k = `${E}\0${w}`;
			g.has(k) || (g.add(k), e.setEdge(E, w, {
				...p,
				width: 0,
				height: 0
			}));
		}
	});
	let m = Rn(e), L = Cn(m, n, t, (y = xn.get(e)) != null ? y : null);
	xn.set(e, L), Tn(e, m), g.forEach((b) => {
		let p = b.indexOf("\0"), E = b.slice(0, p), w = b.slice(p + 1);
		e.hasEdge(E, w) && e.removeEdge(E, w);
	}), i.forEach(({ clusterId: b, subgraph: p, bounds: E, removedNodes: w, removedEdges: k }) => {
		var v, x;
		let _ = e.node(b), O = (v = _ == null ? void 0 : _.x) != null ? v : 0, j = (x = _ == null ? void 0 : _.y) != null ? x : 0, R = (E.minX + E.maxX) / 2, I = (E.minY + E.maxY) / 2;
		w.forEach(({ id: G, node: N, parent: C }) => {
			e.setNode(G, N), C !== void 0 && e.setParent(G, C);
		}), k.forEach(({ edge: G, label: N }) => {
			e.setEdge(G, N);
		}), p.nodes().forEach((G) => {
			if (G === b) return;
			let N = p.node(G), C = e.node(G);
			C && N && typeof N.x == "number" && typeof N.y == "number" && (C.x = O + (N.x - R), C.y = j + (N.y - I));
		}), On(e, p, O - R, j - I), delete _._dagreClusterSubgraph;
	}), r.forEach((b) => {
		var w, k;
		let p = e.node(b), E = o[b];
		if (p && p.rankdir && p._dagreClusterSubgraph && E) {
			let _ = p._dagreClusterSubgraph, O = (w = p.x) != null ? w : 0, j = (k = p.y) != null ? k : 0, R = (E.minX + E.maxX) / 2, I = (E.minY + E.maxY) / 2;
			_.nodes().forEach((v) => {
				if (v === b) return;
				let x = _.node(v), G = e.node(v);
				if (G && x && typeof x.x == "number" && typeof x.y == "number") {
					let N = x.x - R, C = x.y - I;
					G.x = O + N, G.y = j + C;
				}
			}), On(e, _, O - R, j - I), delete p._dagreClusterSubgraph;
		}
	});
}
function On(e, n, t, r) {
	n.edges().forEach((o) => {
		if (!e.hasEdge(o)) return;
		let i = n.edge(o), s = e.edge(o);
		s.points = i.points.map((a) => ({
			x: a.x + t,
			y: a.y + r
		})), Object.hasOwn(i, "x") && (s.x = i.x + t, s.y = i.y + r);
	});
}
function Cn(e, n, t, r = null) {
	var l, u;
	let o = (t == null ? void 0 : t.useDynamic) !== !1, i = o && (l = r == null ? void 0 : r.graph) != null ? l : null, s = o && (u = r == null ? void 0 : r.rawNodes) != null ? u : null;
	n("    makeSpaceForEdgeLabels", () => hr(e)), n("    removeSelfEdges", () => Nr(e)), n("    acyclic", () => Ue(e, i)), n("    nestingGraph.run", () => un(e)), n("    rank", () => dn(Z(e))), n("    injectEdgeLabelProxies", () => br(e)), n("    removeEmptyRanks", () => We(e)), n("    nestingGraph.cleanup", () => fn(e)), n("    normalizeRanks", () => Be(e)), n("    assignRankMinMax", () => gr(e)), n("    removeEdgeLabelProxies", () => pr(e)), n("    normalize.run", () => Ke(e)), n("    parentDummyChains", () => ln(e)), n("    addBorderSegments", () => bn(e)), n("    order", () => re(e, t, s)), n("    insertSelfEdges", () => Gr(e)), n("    adjustCoordinateSystem", () => pn(e)), n("    position", () => kn(e, t.corePath)), n("    positionSelfEdges", () => vr(e));
	let a = JSON.parse(JSON.stringify(e._nodes));
	return n("    removeBorderNodes", () => wr(e)), n("    normalize.undo", () => Qe(e)), n("    fixupEdgeLabelCoords", () => Lr(e)), n("    undoCoordinateSystem", () => mn(e)), n("    translateGraph", () => mr(e)), n("    assignNodeIntersects", () => Er(e)), n("    reversePoints", () => yr(e)), n("    acyclic.undo", () => Je(e)), {
		graph: e,
		rawNodes: a
	};
}
function Tn(e, n) {
	e.nodes().forEach((t) => {
		let r = e.node(t), o = n.node(t);
		r && (r.x = o.x, r.y = o.y, r.order = o.order, r.rank = o.rank, n.children(t).length && (r.width = o.width, r.height = o.height));
	}), e.edges().forEach((t) => {
		let r = e.edge(t), o = n.edge(t);
		r.points = o.points, Object.hasOwn(o, "x") && (r.x = o.x, r.y = o.y);
	}), e.graph().width = n.graph().width, e.graph().height = n.graph().height;
}
var sr = [
	"nodesep",
	"edgesep",
	"ranksep",
	"marginx",
	"marginy"
], ar = {
	ranksep: 50,
	edgesep: 20,
	nodesep: 50,
	rankdir: "TB",
	rankalign: "center"
}, dr = [
	"acyclicer",
	"ranker",
	"rankdir",
	"align",
	"rankalign"
], lr = [
	"width",
	"height",
	"rank"
], jn = {
	width: 0,
	height: 0
}, ur = [
	"minlen",
	"weight",
	"width",
	"height",
	"labeloffset"
], cr = {
	minlen: 1,
	weight: 1,
	width: 0,
	height: 0,
	labeloffset: 10,
	labelpos: "r"
}, fr = ["labelpos"];
function Rn(e) {
	let n = new T({
		multigraph: !0,
		compound: !0
	}), t = _e(e.graph());
	return n.setGraph(Object.assign({}, ar, xe(t, sr), W(t, dr))), e.nodes().forEach((r) => {
		let i = xe(_e(e.node(r)), lr);
		Object.keys(jn).forEach((a) => {
			i[a] === void 0 && (i[a] = jn[a]);
		}), n.setNode(r, i);
		let s = e.parent(r);
		s !== void 0 && n.setParent(r, s);
	}), e.edges().forEach((r) => {
		let o = _e(e.edge(r));
		n.setEdge(r, Object.assign({}, cr, xe(o, ur), W(o, fr)));
	}), n;
}
function hr(e) {
	let n = e.graph();
	n.ranksep /= 2, e.edges().forEach((t) => {
		var o;
		let r = e.edge(t);
		r.minlen *= 2, ((o = r.labelpos) != null ? o : "r").toLowerCase() !== "c" && (n.rankdir === "TB" || n.rankdir === "BT" ? r.width += r.labeloffset : r.height += r.labeloffset);
	});
}
function br(e) {
	e.edges().forEach((n) => {
		let t = e.edge(n);
		if (t.width && t.height) {
			let r = e.node(n.v);
			M(e, "edge-proxy", {
				rank: (e.node(n.w).rank - r.rank) / 2 + r.rank,
				e: n
			}, "_ep");
		}
	});
}
function gr(e) {
	let n = 0;
	e.nodes().forEach((t) => {
		let r = e.node(t);
		r.borderTop && (r.minRank = e.node(r.borderTop).rank, r.maxRank = e.node(r.borderBottom).rank, n = Math.max(n, r.maxRank));
	}), e.graph().maxRank = n;
}
function pr(e) {
	e.nodes().forEach((n) => {
		let t = e.node(n);
		if (t.dummy === "edge-proxy") {
			let r = t;
			e.edge(r.e).labelRank = t.rank, e.removeNode(n);
		}
	});
}
function mr(e) {
	let n = Number.POSITIVE_INFINITY, t = 0, r = Number.POSITIVE_INFINITY, o = 0, i = e.graph(), s = i.marginx || 0, a = i.marginy || 0;
	function l(u) {
		let d = u.x, c = u.y, f = u.width, h = u.height;
		n = Math.min(n, d - f / 2), t = Math.max(t, d + f / 2), r = Math.min(r, c - h / 2), o = Math.max(o, c + h / 2);
	}
	e.nodes().forEach((u) => l(e.node(u))), e.edges().forEach((u) => {
		let d = e.edge(u);
		Object.hasOwn(d, "x") && l(d);
	}), n -= s, r -= a, e.nodes().forEach((u) => {
		let d = e.node(u);
		d.x -= n, d.y -= r;
	}), e.edges().forEach((u) => {
		let d = e.edge(u);
		d.points.forEach((c) => {
			c.x -= n, c.y -= r;
		}), Object.hasOwn(d, "x") && (d.x -= n), Object.hasOwn(d, "y") && (d.y -= r);
	}), i.width = t - n + s, i.height = o - r + a;
}
function Er(e) {
	e.edges().forEach((n) => {
		if (n.v === n.w) return;
		let t = e.edge(n), r = e.node(n.v), o = e.node(n.w), i, s;
		t.points ? (i = t.points[0], s = t.points[t.points.length - 1]) : (t.points = [], i = o, s = r), t.points.unshift(se(r, i)), t.points.push(se(o, s));
	});
}
function Lr(e) {
	e.edges().forEach((n) => {
		let t = e.edge(n);
		if (Object.hasOwn(t, "x")) switch ((t.labelpos === "l" || t.labelpos === "r") && (t.width -= t.labeloffset), t.labelpos) {
			case "l":
				t.x -= t.width / 2 + t.labeloffset;
				break;
			case "r":
				t.x += t.width / 2 + t.labeloffset;
				break;
		}
	});
}
function yr(e) {
	e.edges().forEach((n) => {
		let t = e.edge(n);
		t.reversed && t.points.reverse();
	});
}
function wr(e) {
	e.nodes().forEach((n) => {
		if (e.children(n).length) {
			let t = e.node(n), r = e.node(t.borderTop), o = e.node(t.borderBottom), i = e.node(t.borderLeft[t.borderLeft.length - 1]), s = e.node(t.borderRight[t.borderRight.length - 1]);
			t.width = Math.abs(s.x - i.x), t.height = Math.abs(o.y - r.y), t.x = i.x + t.width / 2, t.y = r.y + t.height / 2;
		}
	}), e.nodes().forEach((n) => {
		e.node(n).dummy === "border" && e.removeNode(n);
	});
}
function Nr(e) {
	e.edges().forEach((n) => {
		if (n.v === n.w) {
			let t = e.node(n.v);
			t.selfEdges || (t.selfEdges = []), t.selfEdges.push({
				e: n,
				label: e.edge(n)
			}), e.removeEdge(n);
		}
	});
}
function Gr(e) {
	P(e).forEach((t) => {
		let r = 0;
		t.forEach((o, i) => {
			let s = e.node(o);
			typeof s.rank != "number" && (s.rank = 0), s.order = i + r, (s.selfEdges || []).forEach((a) => {
				M(e, "selfedge", {
					width: a.label.width,
					height: a.label.height,
					rank: s.rank,
					order: i + ++r,
					e: a.e,
					edgeLabel: a.label
				}, "_se"), (!Array.isArray(a.label.points) || a.label.points.length !== 7) && (a.label.points = [
					{
						x: 0,
						y: -10
					},
					{
						x: 0,
						y: -10
					},
					{
						x: 0,
						y: 0
					},
					{
						x: 0,
						y: 10
					},
					{
						x: 0,
						y: 10
					},
					{
						x: 0,
						y: 0
					},
					{
						x: 0,
						y: 0
					}
				]);
			}), delete s.selfEdges;
		});
	});
}
function vr(e) {
	e.nodes().forEach((n) => {
		let t = e.node(n), r = (o) => typeof o == "number" && isFinite(o);
		if (t.dummy === "selfedge") {
			let o = t, i = e.node(o.e.v), s = r(i == null ? void 0 : i.x) ? i.x : 0, a = r(i == null ? void 0 : i.y) ? i.y : 0, l = r(i == null ? void 0 : i.width) ? i.width : 0, u = r(i == null ? void 0 : i.height) ? i.height : 0, d = r(t.x) ? t.x : s, c = r(t.y) ? t.y : a, f = l / 2, h = u / 2;
			o.edgeLabel.points = [
				{
					x: d + f,
					y: c - h
				},
				{
					x: d + f,
					y: c - h
				},
				{
					x: d,
					y: c
				},
				{
					x: d - f,
					y: c + h
				},
				{
					x: d - f,
					y: c + h
				},
				{
					x: d,
					y: c
				},
				{
					x: d,
					y: c
				}
			], o.edgeLabel.x = d, o.edgeLabel.y = c, e.setEdge(o.e, o.edgeLabel), e.removeNode(n);
		} else t && Array.isArray(t.selfEdges) && t.selfEdges.forEach((o) => {
			if (!Array.isArray(o.label.points) || o.label.points.length !== 7) {
				let i = r(t.x) ? t.x : 0, s = r(t.y) ? t.y : 0, a = r(t.width) ? t.width : 0, l = r(t.height) ? t.height : 0, u = a / 2, d = l / 2;
				o.label.points = [
					{
						x: i + u,
						y: s - d
					},
					{
						x: i + u,
						y: s - d
					},
					{
						x: i,
						y: s
					},
					{
						x: i - u,
						y: s + d
					},
					{
						x: i - u,
						y: s + d
					},
					{
						x: i,
						y: s
					},
					{
						x: i,
						y: s
					}
				];
			}
		});
	});
}
function xe(e, n) {
	return X(W(e, n), Number);
}
function _e(e) {
	let n = {};
	return e && Object.entries(e).forEach(([t, r]) => {
		typeof t == "string" && (t = t.toLowerCase()), n[t] = r;
	}), n;
}
function Ce(e) {
	let n = P(e), t = new T({
		compound: !0,
		multigraph: !0
	}).setGraph({});
	return e.nodes().forEach((r) => {
		t.setNode(r, { label: r }), t.setParent(r, "layer" + e.node(r).rank);
	}), e.edges().forEach((r) => t.setEdge(r.v, r.w, {}, r.name)), n.forEach((r, o) => {
		let i = "layer" + o;
		t.setNode(i, { rank: "same" }), r.reduce((s, a) => (t.setEdge(s, a, { style: "invis" }), a));
	}), t;
}
var $o = {
	graphlib: ie,
	version: ue,
	layout: Oe,
	debug: Ce,
	util: {
		time: le,
		notime: q
	}
};
/*! For license information please see dagre.esm.js.LEGAL.txt */
//#endregion
//#region extensions/axioren-orchestrator/src/client/components/TopologyFlow.tsx
const NODE_WIDTH = 232;
const NODE_HEIGHT = 96;
const FIT_VIEW_OPTIONS = {
	padding: "6%",
	maxZoom: 1
};
const DEFAULT_EDGE_OPTIONS = { markerEnd: {
	type: MarkerType.ArrowClosed,
	width: 14,
	height: 14
} };
function layoutWithDagre(rawNodes, rawEdges, direction) {
	const g = new $o.graphlib.Graph();
	g.setDefaultEdgeLabel(() => ({}));
	g.setGraph({
		rankdir: direction,
		nodesep: 34,
		ranksep: 58,
		marginx: 24,
		marginy: 24
	});
	for (const n of rawNodes) g.setNode(n.id, {
		width: NODE_WIDTH,
		height: NODE_HEIGHT
	});
	for (const e of rawEdges) {
		if (e.data?.layer === "swarm") continue;
		g.setEdge(e.source, e.target);
	}
	$o.layout(g);
	return {
		nodes: rawNodes.map((n) => {
			const pos = g.node(n.id) ?? {
				x: 0,
				y: 0
			};
			return {
				...n,
				position: {
					x: Math.round(pos.x - NODE_WIDTH / 2),
					y: Math.round(pos.y - NODE_HEIGHT / 2)
				}
			};
		}),
		edges: rawEdges
	};
}
function buildLiveRepoFlowGraph({ project, catalog, executors, direction }) {
	if (!project) return {
		isRepoLive: true,
		nodes: [],
		edges: []
	};
	const rootId = `repo:${project.path}`;
	const nodes = [];
	const edges = [];
	const title = project.title ?? project.name ?? (project.path.split(/[/\\]/).filter(Boolean).pop() || "Workspace");
	nodes.push({
		id: rootId,
		type: "repoLive",
		position: {
			x: 0,
			y: 0
		},
		data: {
			id: rootId,
			kind: "repo",
			title,
			subtitle: project.isGit ? `git: ${project.branch ?? "detached"}` : "shared workspace",
			status: "ready",
			tone: "accent",
			meta: project.path,
			project,
			direction
		}
	});
	const activeProviders = (catalog.groups ?? []).slice(0, 4);
	const readyByoa = (catalog.byoaAgents ?? []).filter((a) => a.available);
	const readyExecutors = executors.filter((e) => !e.disabled && e.availability?.state === "HEALTHY");
	for (const group of activeProviders) {
		const nid = `provider:${group.id}`;
		nodes.push({
			id: nid,
			type: "repoLive",
			position: {
				x: 0,
				y: 0
			},
			data: {
				id: nid,
				kind: "repo",
				title: group.name ?? group.id,
				subtitle: `${group.models?.length ?? 0} model${(group.models?.length ?? 0) === 1 ? "" : "s"} ready`,
				status: "ready",
				tone: "ok",
				meta: group.models?.[0]?.id ?? null,
				project,
				direction
			}
		});
		edges.push({
			id: `${rootId}->${nid}`,
			source: rootId,
			target: nid,
			style: {
				stroke: AXIO_CONSTANTS.BORDER,
				strokeWidth: 1.5
			}
		});
	}
	for (const agent of readyByoa) {
		const nid = `byoa:${agent.id}`;
		nodes.push({
			id: nid,
			type: "repoLive",
			position: {
				x: 0,
				y: 0
			},
			data: {
				id: nid,
				kind: "repo",
				title: agent.displayName ?? agent.id,
				subtitle: "BYOA CLI ready",
				status: "ready",
				tone: "ok",
				meta: agent.detail ?? agent.id,
				project,
				direction
			}
		});
		edges.push({
			id: `${rootId}->${nid}`,
			source: rootId,
			target: nid,
			style: {
				stroke: AXIO_CONSTANTS.BORDER,
				strokeWidth: 1.5
			}
		});
	}
	if (activeProviders.length === 0 && readyByoa.length === 0) for (const ex of readyExecutors.slice(0, 3)) {
		const nid = `exec:${ex.id}`;
		nodes.push({
			id: nid,
			type: "repoLive",
			position: {
				x: 0,
				y: 0
			},
			data: {
				id: nid,
				kind: "repo",
				title: ex.title ?? ex.id,
				subtitle: ex.availability?.state ?? "HEALTHY",
				status: "ready",
				tone: "ok",
				meta: ex.availability?.detail ?? null,
				project,
				direction
			}
		});
		edges.push({
			id: `${rootId}->${nid}`,
			source: rootId,
			target: nid,
			style: {
				stroke: AXIO_CONSTANTS.BORDER,
				strokeWidth: 1.5
			}
		});
	}
	return {
		isRepoLive: true,
		...layoutWithDagre(nodes, edges, direction)
	};
}
function buildMissionFlowGraph({ goal, exchanges, direction, layers }) {
	const tasks = Array.isArray(goal.tasks) ? goal.tasks : [];
	const byId = new Map(tasks.map((t) => [t.taskId, t]));
	const leaderId = `leader:${goal.goalId}`;
	const gateId = `gate:${goal.goalId}`;
	const allDone = tasks.length > 0 && tasks.every((t) => t.status === "done");
	const anyRunning = tasks.some((t) => t.status === "running" || t.status === "verifying");
	const anyBad = tasks.some((t) => t.status === "failed" || t.status === "blocked" || t.status === "merge_conflict");
	const gatePending = tasks.some((t) => [
		"accepted",
		"running",
		"verifying",
		"recovering",
		"interrupted"
	].includes(t.status));
	const nodes = [{
		id: leaderId,
		type: "leader",
		position: {
			x: 0,
			y: 0
		},
		data: {
			id: leaderId,
			kind: "leader",
			title: "Leader · Planner",
			subtitle: goal.plannerModel ? shortModelName(goal.plannerModel) : "Auto Planner",
			status: anyRunning ? "running" : allDone ? "done" : anyBad ? "blocked" : "accepted",
			tone: anyRunning ? "accent" : allDone ? "ok" : anyBad ? "bad" : "muted",
			meta: `${tasks.length} task${tasks.length === 1 ? "" : "s"}`,
			goal,
			direction,
			showDiff: layers.diff
		}
	}];
	for (const t of tasks) nodes.push({
		id: t.taskId,
		type: "worker",
		position: {
			x: 0,
			y: 0
		},
		data: {
			id: t.taskId,
			kind: "task",
			title: t.name ?? t.title ?? t.taskId,
			subtitle: resolveTaskModelOrExecutor(t),
			status: displayStatus(t) ?? AXIO_CONSTANTS.UNKNOWN,
			tone: STATUS_TONE[displayStatus(t)] ?? "muted",
			meta: t.workspace?.branch ?? t.statusReason ?? (t.dispatcher?.turns != null ? `${t.dispatcher.turns} turns` : null),
			task: t,
			goal,
			direction,
			showDiff: layers.diff
		}
	});
	const verifiedCount = tasks.filter((t) => t.verify?.passed === true).length;
	if (tasks.length > 0) nodes.push({
		id: gateId,
		type: "verifyGate",
		position: {
			x: 0,
			y: 0
		},
		data: {
			id: gateId,
			kind: "gate",
			title: "Verify & Merge Gate",
			subtitle: gatePending ? `${verifiedCount}/${tasks.length} verified` : goal.verdict ? VERDICT_LABEL[goal.verdict] ?? goal.verdict : `${verifiedCount}/${tasks.length} verified`,
			status: gatePending ? "verifying" : goal.verdict === "verified" ? "done" : goal.verdict ? "failed" : anyRunning ? "verifying" : "accepted",
			tone: gatePending ? "accent" : goal.verdict ? VERDICT_TONE[goal.verdict] ?? "muted" : allDone ? "ok" : "muted",
			meta: goal.projectDir ? goal.projectDir.split(/[/\\]/).filter(Boolean).pop() : "workspace",
			goal,
			direction,
			showDiff: layers.diff
		}
	});
	const edges = [];
	const nodeIds = new Set(nodes.map((n) => n.id));
	const hasDependents = /* @__PURE__ */ new Set();
	if (layers.dag) {
		for (const t of tasks) {
			const deps = (t.dependencies ?? []).filter((d) => byId.has(d));
			if (deps.length === 0) {
				const active = t.status === "running";
				edges.push({
					id: `${leaderId}->${t.taskId}`,
					source: leaderId,
					target: t.taskId,
					animated: active,
					data: { layer: "dag" },
					style: {
						stroke: active ? AXIO_CONSTANTS.ACCENT : AXIO_CONSTANTS.BORDER,
						strokeWidth: active ? 2 : 1.5
					}
				});
			} else for (const dep of deps) {
				hasDependents.add(dep);
				const blocking = byId.get(dep)?.status !== "done";
				const active = t.status === "running";
				edges.push({
					id: `${dep}->${t.taskId}`,
					source: dep,
					target: t.taskId,
					animated: active,
					data: { layer: "dag" },
					style: {
						stroke: blocking ? AXIO_CONSTANTS.WARN : active ? AXIO_CONSTANTS.ACCENT : AXIO_CONSTANTS.BORDER,
						strokeWidth: active ? 2 : 1.5,
						strokeDasharray: blocking ? "5 4" : void 0
					}
				});
			}
		}
		if (tasks.length > 0) {
			for (const t of tasks) if (!hasDependents.has(t.taskId)) {
				const active = t.status === "verifying";
				edges.push({
					id: `${t.taskId}->${gateId}`,
					source: t.taskId,
					target: gateId,
					animated: active,
					data: { layer: "dag" },
					style: {
						stroke: active ? AXIO_CONSTANTS.ACCENT : AXIO_CONSTANTS.BORDER,
						strokeWidth: 1.5
					}
				});
			}
		}
	}
	if (layers.swarm) {
		const taskByName = new Map(tasks.map((t) => [t.name ?? "", t.taskId]));
		const seenSwarm = /* @__PURE__ */ new Set();
		for (const ex of exchanges) {
			if (ex.kind !== "swarm") continue;
			if (ex.goalId && ex.goalId !== goal.goalId) continue;
			const fromId = ex.from && nodeIds.has(ex.from) ? ex.from : ex.from ? taskByName.get(ex.from) : void 0;
			const toId = ex.to && nodeIds.has(ex.to) ? ex.to : ex.to ? taskByName.get(ex.to) : void 0;
			if (!fromId || !toId || fromId === toId) continue;
			const key = `${fromId}=>${toId}`;
			if (seenSwarm.has(key)) continue;
			seenSwarm.add(key);
			edges.push({
				id: `swarm:${key}`,
				source: fromId,
				target: toId,
				data: { layer: "swarm" },
				label: ex.topic ?? "swarm",
				style: {
					stroke: AXIO_CONSTANTS.ACCENT,
					strokeWidth: 1.4,
					strokeDasharray: "2 4"
				}
			});
		}
	}
	return {
		isRepoLive: false,
		...layoutWithDagre(nodes, edges, direction)
	};
}
function nodeRoleIcon(kind) {
	if (kind === "repo") return /* @__PURE__ */ react.default.createElement(RepoIcon, { size: 13 });
	if (kind === "leader") return /* @__PURE__ */ react.default.createElement(LeaderIcon, { size: 13 });
	if (kind === "gate") return /* @__PURE__ */ react.default.createElement(VerifyGateIcon, { size: 13 });
	return /* @__PURE__ */ react.default.createElement(OrchestrateIcon, { size: 13 });
}
function CustomCardNode({ data, selected }) {
	const isTB = data.direction !== "LR";
	const statusText = STATUS_LABEL[data.status] ?? data.status;
	return /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-flow-node",
		"data-tone": data.tone,
		"data-selected": selected ? "true" : void 0,
		"data-axio-graph-node": data.id
	}, /* @__PURE__ */ react.default.createElement(fr$1, {
		type: "target",
		position: isTB ? Position.Top : Position.Left
	}), /* @__PURE__ */ react.default.createElement("div", { style: {
		display: "flex",
		alignItems: "center",
		justifyContent: "space-between",
		gap: 6
	} }, /* @__PURE__ */ react.default.createElement("span", { style: {
		display: "inline-flex",
		alignItems: "center",
		gap: 6,
		fontWeight: 500,
		fontSize: 12,
		minWidth: 0
	} }, /* @__PURE__ */ react.default.createElement("span", { className: "ax-node-icon" }, nodeRoleIcon(data.kind)), /* @__PURE__ */ react.default.createElement("span", { style: {
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap"
	} }, data.title)), /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-caption",
		"data-tone": data.tone,
		style: {
			display: "inline-flex",
			alignItems: "center",
			gap: 4,
			fontSize: 11,
			flex: "0 0 auto"
		}
	}, /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-dot",
		"data-kind": DOT_KIND[data.status] ?? "idle"
	}), /* @__PURE__ */ react.default.createElement("span", null, statusText))), /* @__PURE__ */ react.default.createElement("div", { style: {
		display: "flex",
		alignItems: "center",
		justifyContent: "space-between",
		gap: 6
	} }, /* @__PURE__ */ react.default.createElement("span", { className: "ax-pill" }, data.subtitle), data.showDiff !== false && data.task?.artifact?.files?.length ? /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-caption ax-mono",
		style: { fontSize: 11 }
	}, `${data.task.artifact.files.length} file${data.task.artifact.files.length === 1 ? "" : "s"}`) : null), data.meta ? /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-caption ax-mono",
		style: {
			overflow: "hidden",
			textOverflow: "ellipsis",
			whiteSpace: "nowrap",
			fontSize: 11
		}
	}, data.meta) : null, /* @__PURE__ */ react.default.createElement(fr$1, {
		type: "source",
		position: isTB ? Position.Bottom : Position.Right
	}));
}
const NODE_TYPES = {
	repoLive: CustomCardNode,
	leader: CustomCardNode,
	worker: CustomCardNode,
	verifyGate: CustomCardNode
};
function FlowViewportSync({ trigger, wrapRef }) {
	const { fitView } = Sn$1();
	const nodesInitialized = ka();
	(0, react.useEffect)(() => {
		const timers = [];
		const scheduleFit = (delay = 25) => {
			const id = setTimeout(() => {
				const el = wrapRef.current;
				if (!el || el.clientWidth < 40 || el.clientHeight < 40) return;
				try {
					fitView({
						...FIT_VIEW_OPTIONS,
						duration: 120
					});
				} catch {}
			}, delay);
			timers.push(id);
		};
		if (nodesInitialized) {
			scheduleFit(25);
			scheduleFit(220);
		} else scheduleFit(60);
		const el = wrapRef.current;
		if (!el || typeof ResizeObserver !== "function") return () => {
			timers.forEach(clearTimeout);
		};
		let lastW = Math.round(el.clientWidth);
		let lastH = Math.round(el.clientHeight);
		const ro = new ResizeObserver((entries) => {
			const box = entries[0]?.contentRect;
			if (!box) return;
			const w = Math.round(box.width);
			const h = Math.round(box.height);
			if ((lastW < 40 || lastH < 40) && w >= 40 && h >= 40 || Math.abs(w - lastW) > 6 || Math.abs(h - lastH) > 6) {
				lastW = w;
				lastH = h;
				if (w >= 40 && h >= 40) {
					scheduleFit(40);
					scheduleFit(200);
				}
			}
		});
		ro.observe(el);
		return () => {
			ro.disconnect();
			timers.forEach(clearTimeout);
		};
	}, [
		fitView,
		nodesInitialized,
		trigger,
		wrapRef
	]);
	return null;
}
function TopologyFlow({ goal, project, catalog, executors, exchanges, selectedNodeId, onSelectNode, layers = {
	dag: true,
	swarm: true,
	diff: true
}, direction = "TB", viewportKey = "", onToggleDirection, compact = false }) {
	const wrapRef = (0, react.useRef)(null);
	const graph = (0, react.useMemo)(() => {
		if (goal) return buildMissionFlowGraph({
			goal,
			exchanges,
			direction,
			layers
		});
		return buildLiveRepoFlowGraph({
			project,
			catalog,
			executors,
			direction
		});
	}, [
		goal,
		project,
		catalog,
		executors,
		exchanges,
		direction,
		layers
	]);
	const nodesWithSelection = (0, react.useMemo)(() => graph.nodes.map((n) => ({
		...n,
		selected: selectedNodeId === n.id
	})), [graph.nodes, selectedNodeId]);
	if (nodesWithSelection.length === 0) return /* @__PURE__ */ react.default.createElement(EmptyState, {
		what: "No workspace graph yet",
		hint: "Open a workspace session and enable Orchestrate to visualize your live Leader-Worker DAG."
	});
	if (!(typeof window !== "undefined" && typeof window.ResizeObserver === "function")) return /* @__PURE__ */ react.default.createElement("div", {
		ref: wrapRef,
		className: "ax-flow-wrap",
		"data-axio-topology-canvas": goal?.goalId ?? project?.path ?? "live"
	}, nodesWithSelection.map((n) => /* @__PURE__ */ react.default.createElement("div", {
		key: n.id,
		"data-axio-graph-node": n.id
	}, n.data.title)));
	const syncKey = `${goal?.goalId ?? project?.path ?? "live"}:${direction}:${nodesWithSelection.length}:${compact ? "c" : "f"}:${viewportKey}`;
	return /* @__PURE__ */ react.default.createElement("div", {
		ref: wrapRef,
		className: "ax-flow-wrap",
		"data-axio-topology-canvas": goal?.goalId ?? project?.path ?? "live"
	}, /* @__PURE__ */ react.default.createElement(pa, null, /* @__PURE__ */ react.default.createElement(_a, {
		nodes: nodesWithSelection,
		edges: graph.edges,
		nodeTypes: NODE_TYPES,
		defaultEdgeOptions: DEFAULT_EDGE_OPTIONS,
		onNodeClick: (_ev, node) => {
			onSelectNode?.(node.data);
		},
		fitView: true,
		fitViewOptions: FIT_VIEW_OPTIONS,
		minZoom: .25,
		maxZoom: 1.75,
		proOptions: { hideAttribution: true }
	}, /* @__PURE__ */ react.default.createElement(FlowViewportSync, {
		trigger: syncKey,
		wrapRef
	}), /* @__PURE__ */ react.default.createElement(Ua, {
		gap: 18,
		size: 1,
		color: "var(--dsw-alias-border-l2, rgba(255,255,255,0.08))"
	}), /* @__PURE__ */ react.default.createElement(ro, { showInteractive: false }), !compact && nodesWithSelection.length > 6 ? /* @__PURE__ */ react.default.createElement(Co, {
		pannable: true,
		zoomable: true,
		style: {
			width: 120,
			height: 78
		}
	}) : null)), onToggleDirection ? /* @__PURE__ */ react.default.createElement("div", { style: {
		position: "absolute",
		right: 10,
		top: 10,
		zIndex: 5
	} }, /* @__PURE__ */ react.default.createElement(AxButton, {
		label: direction,
		size: "sm",
		onClick: onToggleDirection,
		title: "Toggle Top-Bottom / Left-Right DAG layout"
	})) : null);
}
//#endregion
//#region extensions/axioren-orchestrator/src/client/components/SwarmAndWorktrees.tsx
function SwarmBoardPane({ goalId, exchanges, filterTaskId = null, onPosted }) {
	const [bodyText, setBodyText] = (0, react.useState)("");
	const [topic, setTopic] = (0, react.useState)("contract");
	const [posting, setPosting] = (0, react.useState)(false);
	const items = (0, react.useMemo)(() => {
		return exchanges.filter((ex) => {
			if (goalId && ex.goalId && ex.goalId !== goalId) return false;
			if (filterTaskId && ex.taskId !== filterTaskId) return false;
			return true;
		}).slice(-60).reverse();
	}, [
		exchanges,
		goalId,
		filterTaskId
	]);
	const sendMessage = async () => {
		if (!goalId || !bodyText.trim() || posting) return;
		setPosting(true);
		try {
			const res = await fetch("/axio-bridge/swarm/message", {
				method: "POST",
				cache: "no-store",
				credentials: "same-origin",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({
					goalId,
					taskId: filterTaskId,
					from: "operator",
					to: filterTaskId ?? "all",
					topic,
					body: bodyText.trim()
				})
			});
			if (res.ok) {
				setBodyText("");
				onPosted?.();
			} else showToast("bad", (await res.json().catch(() => null))?.error ?? `Message not sent (HTTP ${res.status})`);
		} catch (error) {
			showToast("bad", `Message not sent: ${error instanceof Error ? error.message : String(error)}`);
		} finally {
			setPosting(false);
		}
	};
	return /* @__PURE__ */ react.default.createElement("div", { style: {
		display: "flex",
		flexDirection: "column",
		height: "100%",
		minHeight: 0
	} }, /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-scroll",
		style: { flex: "1 1 auto" }
	}, items.length === 0 ? /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-caption",
		style: { padding: "14px 12px" }
	}, goalId ? "No swarm exchanges recorded for this mission yet." : "Start an Orchestrate run to stream agent-to-agent messages.") : items.map((ex, idx) => {
		const isFailover = ex.topic === "failover";
		const isBlocker = ex.topic === "blocker";
		return /* @__PURE__ */ react.default.createElement("div", {
			key: `${ex.seq ?? idx}-${ex.kind}`,
			className: "ax-swarm-item"
		}, /* @__PURE__ */ react.default.createElement("div", { style: {
			display: "flex",
			justifyContent: "space-between",
			alignItems: "center",
			gap: 6
		} }, /* @__PURE__ */ react.default.createElement("span", { style: {
			display: "inline-flex",
			alignItems: "center",
			gap: 6,
			fontWeight: 500,
			minWidth: 0
		} }, /* @__PURE__ */ react.default.createElement("span", { style: {
			overflow: "hidden",
			textOverflow: "ellipsis",
			whiteSpace: "nowrap"
		} }, `${ex.from ?? "worker"} → ${ex.to ?? "all"}`), ex.topic ? /* @__PURE__ */ react.default.createElement("span", {
			className: "ax-pill",
			"data-tone": isFailover ? "warn" : isBlocker ? "bad" : "muted"
		}, ex.topic) : null), /* @__PURE__ */ react.default.createElement("span", { className: "ax-caption ax-mono" }, `#${ex.seq ?? "—"}`)), /* @__PURE__ */ react.default.createElement("div", { className: "ax-caption" }, ex.summary ?? ""));
	})), goalId ? /* @__PURE__ */ react.default.createElement("div", { style: {
		display: "flex",
		gap: 6,
		padding: "8px 10px",
		borderTop: `1px solid ${AXIO_CONSTANTS.BORDER}`,
		flex: "0 0 auto"
	} }, /* @__PURE__ */ react.default.createElement("select", {
		"aria-label": "Message topic",
		value: topic,
		onChange: (e) => setTopic(e.target.value),
		style: {
			borderRadius: 7,
			border: `1px solid ${AXIO_CONSTANTS.BORDER}`,
			background: "transparent",
			color: "inherit",
			fontSize: 12,
			padding: "0 6px"
		}
	}, /* @__PURE__ */ react.default.createElement("option", { value: "contract" }, "contract"), /* @__PURE__ */ react.default.createElement("option", { value: "handoff" }, "handoff"), /* @__PURE__ */ react.default.createElement("option", { value: "blocker" }, "blocker")), /* @__PURE__ */ react.default.createElement("input", {
		type: "text",
		"aria-label": "Message swarm workers",
		placeholder: "Message swarm workers…",
		value: bodyText,
		onChange: (e) => setBodyText(e.target.value),
		onKeyDown: (e) => {
			if (e.key === "Enter") {
				e.preventDefault();
				sendMessage();
			}
		},
		style: {
			flex: "1 1 auto",
			minWidth: 0,
			height: 28,
			borderRadius: 7,
			border: `1px solid ${AXIO_CONSTANTS.BORDER}`,
			background: "transparent",
			color: "inherit",
			padding: "0 8px",
			fontSize: 12
		}
	}), /* @__PURE__ */ react.default.createElement(AxButton, {
		label: "Send",
		size: "sm",
		variant: "primary",
		disabled: !bodyText.trim() || posting,
		onClick: () => {
			sendMessage();
		}
	})) : null);
}
const MERGEABLE_STATUS = new Set(["done", "merge_conflict"]);
const ACTIVE_STATUS = new Set([
	"accepted",
	"running",
	"verifying",
	"recovering",
	"interrupted"
]);
function WorktreesPane({ goal, commands, onCommand, busy }) {
	const tasks = goal?.tasks ?? [];
	const [selectedTaskId, setSelectedTaskId] = (0, react.useState)(() => tasks[0]?.taskId ?? null);
	const [diffBody, setDiffBody] = (0, react.useState)(null);
	const targetId = tasks.some((t) => t.taskId === selectedTaskId) ? selectedTaskId : tasks[0]?.taskId ?? null;
	const targetStatus = tasks.find((t) => t.taskId === targetId)?.status;
	(0, react.useEffect)(() => {
		if (!targetId || typeof fetch !== "function") {
			setDiffBody(null);
			return;
		}
		let cancelled = false;
		setDiffBody(null);
		fetch(`/axio-bridge/tasks/${encodeURIComponent(targetId)}/diff`, {
			cache: "no-store",
			credentials: "same-origin"
		}).then((r) => r.json().catch(() => null)).then((b) => {
			if (!cancelled) setDiffBody(b ?? {
				ok: false,
				error: "the server sent no readable answer"
			});
		}).catch((error) => {
			if (!cancelled) setDiffBody({
				ok: false,
				error: String(error)
			});
		});
		return () => {
			cancelled = true;
		};
	}, [targetId, targetStatus]);
	if (tasks.length === 0) return /* @__PURE__ */ react.default.createElement(EmptyState, {
		what: "No worktrees yet",
		hint: "Dispatch an Orchestrate run to inspect isolated git worktree diffs and merge cleanly."
	});
	const activeTask = tasks.find((t) => t.taskId === targetId) ?? tasks[0];
	const fence = Math.max(1, Number(activeTask?.attempts?.count ?? 1));
	const hasWorktree = Boolean(activeTask?.workspace?.branch) && activeTask?.workspace?.status !== "released" && activeTask?.merge?.status !== "merged";
	const canMerge = hasWorktree && commands.has("task.merge") && MERGEABLE_STATUS.has(activeTask?.status ?? "");
	const canDiscard = hasWorktree && !ACTIVE_STATUS.has(activeTask?.status ?? "");
	return /* @__PURE__ */ react.default.createElement("div", { style: {
		display: "flex",
		flexDirection: "column",
		gap: 8,
		padding: 10,
		overflowY: "auto",
		flex: "1 1 auto"
	} }, tasks.map((t) => /* @__PURE__ */ react.default.createElement("button", {
		type: "button",
		key: t.taskId,
		className: "ax-rail-item",
		"data-active": t.taskId === targetId ? "true" : void 0,
		onClick: () => setSelectedTaskId(t.taskId)
	}, /* @__PURE__ */ react.default.createElement("div", { style: {
		display: "flex",
		justifyContent: "space-between",
		alignItems: "center",
		gap: 8
	} }, /* @__PURE__ */ react.default.createElement("span", { style: {
		fontWeight: 500,
		fontSize: 12
	} }, t.name ?? t.taskId), /* @__PURE__ */ react.default.createElement(StatusChip, { status: displayStatus(t) })), /* @__PURE__ */ react.default.createElement("div", { className: "ax-caption ax-mono" }, t.workspace?.branch ?? "Shared workspace (no branch)"))), activeTask ? /* @__PURE__ */ react.default.createElement("div", { style: {
		display: "flex",
		flexDirection: "column",
		gap: 8,
		borderTop: `1px solid ${AXIO_CONSTANTS.BORDER}`,
		paddingTop: 8
	} }, /* @__PURE__ */ react.default.createElement("div", { style: {
		display: "flex",
		justifyContent: "space-between",
		alignItems: "center",
		gap: 8
	} }, /* @__PURE__ */ react.default.createElement("span", { style: {
		fontWeight: 500,
		fontSize: 12
	} }, `Diff · ${activeTask.name ?? activeTask.taskId}`), /* @__PURE__ */ react.default.createElement("div", { style: {
		display: "inline-flex",
		alignItems: "center",
		gap: 6
	} }, canMerge ? /* @__PURE__ */ react.default.createElement(AxButton, {
		label: "Merge",
		size: "sm",
		variant: "primary",
		disabled: busy,
		onClick: () => onCommand("task.merge", {
			taskId: activeTask.taskId,
			expectedFence: fence
		})
	}) : null, canDiscard ? /* @__PURE__ */ react.default.createElement(AxButton, {
		label: "Discard",
		size: "sm",
		variant: "ghost",
		disabled: busy,
		onClick: () => {
			discardTaskWorktree(activeTask.taskId, activeTask.workspace?.branch);
		}
	}) : null)), activeTask.merge?.status === "merged" ? /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-caption",
		"data-tone": "ok"
	}, `Merged into ${activeTask.merge.targetBranch ?? "the base branch"}`) : null, diffBody === null ? /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-caption",
		role: "status"
	}, "Loading diff…") : diffBody.ok === false ? /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-caption",
		role: "alert",
		"data-tone": "bad"
	}, `Diff unavailable: ${diffBody.error ?? "unknown error"}`) : /* @__PURE__ */ react.default.createElement(UnifiedDiffView, { patch: diffBody.patch })) : null);
}
function TaskWorktreeSection({ task, replaySeq, commands, onCommand, busy }) {
	const [diffState, setDiffState] = (0, react.useState)(null);
	const [checkpointsState, setCheckpointsState] = (0, react.useState)(null);
	const taskId = task.taskId;
	(0, react.useEffect)(() => {
		if (!taskId || replaySeq != null || typeof fetch !== "function") return void 0;
		let cancelled = false;
		fetch(`/axio-bridge/tasks/${encodeURIComponent(taskId)}/diff`, {
			cache: "no-store",
			credentials: "same-origin"
		}).then((r) => r.json().catch(() => null).then((body) => ({
			ok: r.ok,
			body
		}))).then((res) => {
			if (!cancelled) setDiffState(res);
		}).catch(() => {
			if (!cancelled) setDiffState(null);
		});
		fetch(`/axio-bridge/tasks/${encodeURIComponent(taskId)}/checkpoints`, {
			cache: "no-store",
			credentials: "same-origin"
		}).then((r) => r.json().catch(() => null).then((body) => ({
			ok: r.ok,
			body
		}))).then((res) => {
			if (!cancelled) setCheckpointsState(res);
		}).catch(() => {
			if (!cancelled) setCheckpointsState(null);
		});
		return () => {
			cancelled = true;
		};
	}, [
		taskId,
		replaySeq,
		task.status
	]);
	const ws = task.workspace ?? null;
	const merge = task.merge ?? null;
	const diffBody = diffState?.body ?? null;
	const checkpoints = Array.isArray(checkpointsState?.body?.checkpoints) ? checkpointsState.body.checkpoints : task.checkpoints ?? [];
	const fence = Math.max(1, Number(task.attempts?.count ?? 1));
	const hasWorktree = Boolean(ws?.branch || diffBody?.branch) && ws?.status !== "released" && replaySeq == null && merge?.status !== "merged";
	const canMerge = hasWorktree && commands.has("task.merge") && MERGEABLE_STATUS.has(task.status);
	const canDiscard = hasWorktree && !ACTIVE_STATUS.has(task.status);
	const canRollback = commands.has("task.rollback") && replaySeq == null;
	return /* @__PURE__ */ react.default.createElement("div", {
		style: {
			display: "flex",
			flexDirection: "column",
			gap: 8
		},
		"data-axio-detail-worktree": "true"
	}, /* @__PURE__ */ react.default.createElement(KeyVal, { rows: [ws ? {
		key: "Workspace",
		value: `${ws.mode ?? "shared"}${ws.branch ? ` · ${ws.branch}` : ""}`
	} : null, merge ? {
		key: "Merge",
		tone: merge.status === "merged" ? "ok" : merge.status === "merge_conflict" ? "bad" : void 0,
		value: merge.status ?? "pending"
	} : null] }), canMerge || canDiscard ? /* @__PURE__ */ react.default.createElement("div", { style: {
		display: "inline-flex",
		alignItems: "center",
		gap: 6
	} }, canMerge ? /* @__PURE__ */ react.default.createElement(AxButton, {
		label: "Merge to base",
		variant: "primary",
		size: "sm",
		disabled: busy,
		onClick: () => onCommand?.("task.merge", {
			taskId,
			expectedFence: fence
		}),
		attributes: { "data-axio-task-cmd": `${taskId}:task.merge` }
	}) : null, canDiscard ? /* @__PURE__ */ react.default.createElement(AxButton, {
		label: "Discard",
		variant: "ghost",
		size: "sm",
		disabled: busy,
		onClick: () => {
			discardTaskWorktree(taskId, ws?.branch ?? diffBody?.branch);
		},
		attributes: { "data-axio-task-cmd": `${taskId}:task.discard` }
	}) : null) : null, diffBody?.ok ? /* @__PURE__ */ react.default.createElement(UnifiedDiffView, { patch: diffBody.patch }) : null, checkpoints.length > 0 ? /* @__PURE__ */ react.default.createElement("div", { style: {
		display: "flex",
		flexDirection: "column",
		gap: 4
	} }, /* @__PURE__ */ react.default.createElement("div", { className: "ax-caption" }, `Checkpoints (${checkpoints.length})`), checkpoints.slice(-4).map((cp, idx) => /* @__PURE__ */ react.default.createElement("div", {
		key: cp.ref ?? cp.sha ?? idx,
		style: {
			display: "flex",
			justifyContent: "space-between",
			alignItems: "center",
			fontSize: 12
		}
	}, /* @__PURE__ */ react.default.createElement("span", { className: "ax-mono" }, `t${cp.turn ?? "?"} · ${String(cp.sha ?? "").slice(0, 7)}`), canRollback ? /* @__PURE__ */ react.default.createElement(AxButton, {
		label: "Rollback",
		size: "sm",
		variant: "ghost",
		disabled: busy,
		onClick: () => onCommand?.("task.rollback", {
			taskId,
			expectedFence: fence,
			toCheckpoint: cp.turn,
			sha: cp.sha
		}),
		attributes: { "data-axio-task-cmd": `${taskId}:task.rollback` }
	}) : null))) : null);
}
function NodeInspectorPane({ node, goal, exchanges, replaySeq, commands, stoppable, onCommand, busy, onClose, onRefresh }) {
	if (!node) return null;
	const task = (node.task?.taskId ? goal?.tasks?.find((t) => t.taskId === node.task?.taskId) : null) ?? node.task ?? null;
	const stopInfo = task ? stoppable.find((s) => s.taskId === task.taskId) : null;
	const canStop = Boolean(task && commands.has("worker.stop") && task.status === "running" && stopInfo);
	return /* @__PURE__ */ react.default.createElement("div", { style: {
		display: "flex",
		flexDirection: "column",
		height: "100%",
		minHeight: 0
	} }, /* @__PURE__ */ react.default.createElement("div", { className: "ax-subtabs" }, /* @__PURE__ */ react.default.createElement("div", { style: {
		display: "inline-flex",
		alignItems: "center",
		gap: 6,
		minWidth: 0
	} }, /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-dot",
		"data-kind": DOT_KIND[task ? displayStatus(task) : node.status] ?? "idle"
	}), /* @__PURE__ */ react.default.createElement("span", { style: {
		fontWeight: 500,
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap"
	} }, node.title)), onClose ? /* @__PURE__ */ react.default.createElement(AxButton, {
		label: "✕",
		size: "sm",
		variant: "ghost",
		onClick: onClose
	}) : null), /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-scroll",
		style: {
			padding: 12,
			display: "flex",
			flexDirection: "column",
			gap: 12,
			flex: "1 1 auto"
		}
	}, task ? /* @__PURE__ */ react.default.createElement(react.default.Fragment, null, /* @__PURE__ */ react.default.createElement(KeyVal, { rows: [
		{
			key: "Status",
			value: /* @__PURE__ */ react.default.createElement(StatusChip, { status: displayStatus(task) })
		},
		{
			key: "Model / Executor",
			value: resolveTaskModelOrExecutor(task)
		},
		{
			key: "Attempts",
			value: `${task.attempts?.count ?? 0}/${task.attempts?.max ?? "?"}`
		},
		{
			key: "Verify",
			tone: task.verify?.passed === true ? "ok" : task.verify?.passed === false ? "bad" : void 0,
			value: task.verify?.passed === true ? "PASS" : task.verify?.passed === false ? "FAIL" : task.verify?.source ?? "Pending"
		},
		task.review?.verdict ? {
			key: "Review",
			tone: task.review.verdict === "approved" ? "ok" : "bad",
			value: task.review.verdict
		} : null
	] }), task.statusReason ? /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-caption",
		"data-tone": displayStatus(task) === "failed" || displayStatus(task) === "blocked" || displayStatus(task) === "merge_conflict" ? "bad" : void 0,
		style: {
			padding: "6px 8px",
			borderRadius: 8,
			background: "var(--dsw-alias-bg-layer-2, rgba(128,128,128,0.08))",
			border: `1px solid ${AXIO_CONSTANTS.BORDER}`
		}
	}, task.statusReason) : null, canStop && stopInfo ? /* @__PURE__ */ react.default.createElement("div", null, /* @__PURE__ */ react.default.createElement(AxButton, {
		label: "Stop Worker",
		size: "sm",
		disabled: busy,
		onClick: () => onCommand("worker.stop", {
			taskId: task.taskId,
			expectedFence: stopInfo.expectedFence
		})
	})) : null, /* @__PURE__ */ react.default.createElement(TaskWorktreeSection, {
		task,
		replaySeq,
		commands,
		onCommand,
		busy
	}), /* @__PURE__ */ react.default.createElement("div", { style: {
		borderTop: `1px solid ${AXIO_CONSTANTS.BORDER}`,
		paddingTop: 10
	} }, /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-caption",
		style: { marginBottom: 6 }
	}, "Node Swarm Activity"), /* @__PURE__ */ react.default.createElement(SwarmBoardPane, {
		goalId: goal?.goalId,
		exchanges,
		filterTaskId: task.taskId,
		onPosted: onRefresh
	}))) : /* @__PURE__ */ react.default.createElement(KeyVal, { rows: [
		{
			key: "Role",
			value: node.kind === "repo" ? "Live Workspace Resource" : node.kind === "leader" ? "Planner & Coordinator" : "Verification & Merge Gate"
		},
		{
			key: "Detail",
			value: node.subtitle
		},
		{
			key: "Scope",
			value: node.meta ?? "Workspace-wide"
		}
	] })));
}
function ProvidersPopoverBody({ catalog, data, commands, onCommand, busy }) {
	const [liveAdapters, setLiveAdapters] = (0, react.useState)(null);
	(0, react.useEffect)(() => {
		if (typeof fetch !== "function") return void 0;
		let cancelled = false;
		fetch("/axio-bridge/adapters", {
			cache: "no-store",
			credentials: "same-origin"
		}).then((r) => r.ok ? r.json() : null).then((b) => {
			if (!cancelled && b?.ok && Array.isArray(b.adapters)) setLiveAdapters(b.adapters);
		}).catch(() => void 0);
		return () => {
			cancelled = true;
		};
	}, [data?.headSeq]);
	const executors = liveAdapters ?? data?.views?.apps?.executors ?? [];
	const groups = catalog.groups ?? [];
	return /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-popover-body",
		style: {
			padding: 10,
			gap: 10
		}
	}, /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-popover-sec",
		style: { paddingLeft: 0 }
	}, "DSH Live LLM Providers"), groups.length === 0 ? /* @__PURE__ */ react.default.createElement("div", { className: "ax-caption" }, "No active providers in DSH catalog. Configure API keys in Settings → Models.") : groups.map((g) => /* @__PURE__ */ react.default.createElement("div", {
		key: g.id,
		className: "ax-dock-worker-row"
	}, /* @__PURE__ */ react.default.createElement("span", { style: { fontWeight: 500 } }, g.name ?? g.id), /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-pill",
		"data-tone": "ok"
	}, `${g.models?.length ?? 0} models`))), /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-popover-sec",
		style: {
			paddingLeft: 0,
			marginTop: 4
		}
	}, "BYOA & Runtime Executors"), executors.map((ex) => {
		const probing = liveAdapters === null && ex.probe == null && ex.availability == null;
		const rawState = ex.probe?.state ?? ex.availability?.state ?? (ex.available === true ? "HEALTHY" : ex.available === false ? "OFFLINE" : "UNCHECKED");
		const disabled = ex.disabled === true;
		const avLabel = disabled ? "Disabled" : probing ? "Checking…" : rawState === "HEALTHY" ? "Ready" : rawState === "OFFLINE" ? "Offline" : rawState === "UNSUPPORTED" ? "Unsupported" : "Unchecked";
		const versionHint = typeof ex.probe?.version === "string" && ex.probe.version.trim() ? ex.probe.version.trim().slice(0, 28) : null;
		return /* @__PURE__ */ react.default.createElement("div", {
			key: ex.id,
			className: "ax-dock-worker-row",
			"data-axio-provider-row": ex.id
		}, /* @__PURE__ */ react.default.createElement("div", { style: {
			display: "flex",
			flexDirection: "column",
			minWidth: 0
		} }, /* @__PURE__ */ react.default.createElement("span", { style: {
			overflow: "hidden",
			textOverflow: "ellipsis",
			whiteSpace: "nowrap"
		} }, ex.displayName ?? ex.title ?? ex.id), versionHint ? /* @__PURE__ */ react.default.createElement("span", {
			className: "ax-caption ax-mono",
			style: {
				fontSize: 10.5,
				overflow: "hidden",
				textOverflow: "ellipsis",
				whiteSpace: "nowrap"
			}
		}, versionHint) : null), /* @__PURE__ */ react.default.createElement("div", { style: {
			display: "inline-flex",
			alignItems: "center",
			gap: 6,
			flex: "0 0 auto"
		} }, /* @__PURE__ */ react.default.createElement("span", {
			className: "ax-pill",
			"data-tone": disabled ? "warn" : AVAILABILITY_TONE[rawState] ?? "muted"
		}, avLabel), commands.has("adapter.test") ? /* @__PURE__ */ react.default.createElement(AxButton, {
			label: "Probe",
			size: "sm",
			variant: "ghost",
			disabled: busy,
			onClick: () => onCommand("adapter.test", { adapterId: ex.id })
		}) : null));
	}));
}
function PermissionsPopoverBody({ data, commands, onCommand, busy }) {
	const [liveDock, setLiveDock] = (0, react.useState)(null);
	const [reason, setReason] = (0, react.useState)("");
	const [confirmOpen, setConfirmOpen] = (0, react.useState)(false);
	(0, react.useEffect)(() => {
		if (typeof fetch !== "function") return void 0;
		let cancelled = false;
		fetch("/axio-bridge/permissions/dock", {
			cache: "no-store",
			credentials: "same-origin"
		}).then((r) => r.ok ? r.json() : null).then((b) => {
			if (!cancelled && b?.ok) setLiveDock(b);
		}).catch(() => void 0);
		return () => {
			cancelled = true;
		};
	}, [data?.headSeq]);
	const dock = liveDock ?? data?.views?.permissionDock ?? {
		fullAccess: { enabled: false },
		items: []
	};
	const isFullAccess = dock.fullAccess?.enabled === true;
	const canToggle = commands.has("sandbox.toggleFullAccess");
	const items = Array.isArray(dock.items) ? dock.items : [];
	return /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-popover-body",
		style: {
			padding: 10,
			gap: 10
		},
		"data-axio-permission-dock": "true"
	}, /* @__PURE__ */ react.default.createElement("div", { style: {
		display: "flex",
		justifyContent: "space-between",
		alignItems: "center",
		gap: 8
	} }, /* @__PURE__ */ react.default.createElement("div", null, /* @__PURE__ */ react.default.createElement("div", { style: { fontWeight: 500 } }, "Sandbox Full Access"), /* @__PURE__ */ react.default.createElement("div", { className: "ax-caption" }, isFullAccess ? "Unconfined write mode" : "Restricted OS containment")), /* @__PURE__ */ react.default.createElement(AxButton, {
		label: isFullAccess ? "Disable" : "Enable",
		size: "sm",
		variant: isFullAccess ? "outline" : "primary",
		disabled: busy || !canToggle,
		onClick: () => setConfirmOpen((v) => !v),
		attributes: { "data-axio-full-access-toggle": "true" }
	})), confirmOpen ? /* @__PURE__ */ react.default.createElement("div", { style: {
		display: "flex",
		flexDirection: "column",
		gap: 6
	} }, /* @__PURE__ */ react.default.createElement("input", {
		type: "text",
		placeholder: "Audited reason…",
		value: reason,
		onChange: (e) => setReason(e.target.value),
		style: {
			height: 28,
			borderRadius: 7,
			border: `1px solid ${AXIO_CONSTANTS.BORDER}`,
			background: "transparent",
			color: "inherit",
			padding: "0 8px",
			fontSize: 12
		}
	}), /* @__PURE__ */ react.default.createElement(AxButton, {
		label: "Confirm",
		size: "sm",
		variant: "primary",
		disabled: busy || !reason.trim(),
		onClick: () => {
			onCommand("sandbox.toggleFullAccess", {
				enabled: !isFullAccess,
				reason: reason.trim()
			});
			setReason("");
			setConfirmOpen(false);
		}
	})) : null, items.length > 0 ? items.map((item) => /* @__PURE__ */ react.default.createElement("div", {
		key: item.id,
		className: "ax-dock-worker-row",
		"data-axio-permission-item": item.id
	}, /* @__PURE__ */ react.default.createElement("span", null, item.title ?? item.id), /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-pill",
		"data-tone": item.status === "blocked" ? "bad" : "ok"
	}, item.status ?? "pending"))) : /* @__PURE__ */ react.default.createElement("div", { className: "ax-caption" }, fmtBytes(0) ? "No pending approval items." : "No pending approval items."));
}
//#endregion
//#region extensions/axioren-orchestrator/src/client/components/RightSidebarTab.tsx
function RightSidebarGraphTab({ sessionId, useSessions }) {
	(0, react.useEffect)(() => {
		ensureAxioStyles();
		orchestration.start();
		return () => orchestration.stop();
	}, []);
	const snap = useStoreValue(orchestration, (s) => s);
	const catalog = useModelsCatalog();
	const projects = useProjects();
	const [subTab, setSubTab] = (0, react.useState)("graph");
	const requestedRightSubTab = useStoreValue(sessionModeStore, (s) => s.requestedRightSubTab);
	(0, react.useEffect)(() => {
		if (!requestedRightSubTab) return;
		setSubTab(requestedRightSubTab);
		requestRightSubTab(null);
	}, [requestedRightSubTab]);
	const [selectedNode, setSelectedNode] = (0, react.useState)(null);
	const [direction, setDirection] = (0, react.useState)("TB");
	const [commands, setCommands] = (0, react.useState)(() => /* @__PURE__ */ new Set());
	const [stoppable, setStoppable] = (0, react.useState)([]);
	const [busy, setBusy] = (0, react.useState)(false);
	(0, react.useEffect)(() => {
		let active = true;
		commandApi.surface().then((res) => {
			if (!active || !res.available) return;
			setCommands(new Set(res.commands));
			setStoppable(res.stoppable);
		});
		return () => {
			active = false;
		};
	}, [snap.headSeq]);
	const sessionCwd = typeof useSessions === "function" && sessionId ? useSessions((s) => s.byId?.[sessionId]?.cwd ?? null) : null;
	const allGoals = snap.data?.views?.board?.goals ?? [];
	const projectGoals = filterGoalsForWorkspace(allGoals, sessionCwd);
	const goal = (projectGoals.length > 0 ? projectGoals : allGoals).at(-1) ?? null;
	const exchanges = snap.data?.views?.agents?.exchanges ?? [];
	const executors = snap.data?.views?.apps?.executors ?? [];
	const activeProject = sessionCwd ? projects.workspaces.find((w) => w.path.toLowerCase() === sessionCwd.toLowerCase()) ?? {
		path: sessionCwd,
		title: sessionCwd.split(/[/\\]/).filter(Boolean).pop(),
		isGit: true
	} : projects.active ?? projects.workspaces[0] ?? null;
	const runCommand = (0, react.useCallback)(async (cmd, payload) => {
		setBusy(true);
		try {
			const res = await commandApi.send(cmd, payload);
			if (res.body?.ok !== true || res.status >= 400) showToast("bad", res.body?.reason ?? res.body?.error ?? `Command failed (HTTP ${res.status})`);
			await orchestration.refresh();
		} finally {
			setBusy(false);
		}
	}, []);
	if (selectedNode) return /* @__PURE__ */ react.default.createElement("div", { className: "ax-sidebar-tab" }, /* @__PURE__ */ react.default.createElement(NodeInspectorPane, {
		node: selectedNode,
		goal,
		exchanges,
		replaySeq: snap.replaySeq,
		commands,
		stoppable,
		onCommand: runCommand,
		busy,
		onClose: () => setSelectedNode(null),
		onRefresh: () => {
			orchestration.refresh();
		}
	}));
	return /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-sidebar-tab",
		"data-axio-right-graph": "true"
	}, /* @__PURE__ */ react.default.createElement("div", { className: "ax-subtabs" }, /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-seg",
		role: "tablist"
	}, /* @__PURE__ */ react.default.createElement("button", {
		type: "button",
		role: "tab",
		"aria-selected": subTab === "graph" ? "true" : "false",
		onClick: () => setSubTab("graph"),
		style: {
			display: "inline-flex",
			alignItems: "center",
			gap: 4
		}
	}, /* @__PURE__ */ react.default.createElement(GraphIcon, { size: 12 }), /* @__PURE__ */ react.default.createElement("span", null, "Graph")), /* @__PURE__ */ react.default.createElement("button", {
		type: "button",
		role: "tab",
		"aria-selected": subTab === "swarm" ? "true" : "false",
		onClick: () => setSubTab("swarm"),
		style: {
			display: "inline-flex",
			alignItems: "center",
			gap: 4
		}
	}, /* @__PURE__ */ react.default.createElement(SwarmIcon, { size: 12 }), /* @__PURE__ */ react.default.createElement("span", null, `Swarm (${exchanges.filter((e) => !goal || !e.goalId || e.goalId === goal.goalId).length})`)), /* @__PURE__ */ react.default.createElement("button", {
		type: "button",
		role: "tab",
		"aria-selected": subTab === "worktrees" ? "true" : "false",
		onClick: () => setSubTab("worktrees"),
		style: {
			display: "inline-flex",
			alignItems: "center",
			gap: 4
		}
	}, /* @__PURE__ */ react.default.createElement(WorktreeIcon, { size: 12 }), /* @__PURE__ */ react.default.createElement("span", null, `Worktrees (${(goal?.tasks ?? []).filter((t) => t?.workspace?.dir && t.workspace?.status !== "released").length})`)))), subTab === "graph" ? /* @__PURE__ */ react.default.createElement("div", { style: {
		display: "flex",
		flexDirection: "column",
		flex: "1 1 auto",
		minHeight: 0,
		width: "100%",
		height: "100%"
	} }, /* @__PURE__ */ react.default.createElement("div", { style: {
		flex: "1 1 0",
		minHeight: 260,
		width: "100%",
		position: "relative",
		display: "flex"
	} }, /* @__PURE__ */ react.default.createElement(TopologyFlow, {
		goal,
		project: activeProject,
		catalog,
		executors,
		exchanges,
		selectedNodeId: null,
		onSelectNode: (node) => setSelectedNode(node),
		direction,
		onToggleDirection: () => setDirection((d) => d === "TB" ? "LR" : "TB"),
		compact: true
	})), /* @__PURE__ */ react.default.createElement("div", { style: {
		flex: "0 1 auto",
		minHeight: 110,
		maxHeight: 220,
		borderTop: `1px solid ${AXIO_CONSTANTS.BORDER}`,
		display: "flex",
		flexDirection: "column"
	} }, /* @__PURE__ */ react.default.createElement(SwarmBoardPane, {
		goalId: goal?.goalId,
		exchanges,
		onPosted: () => {
			orchestration.refresh();
		}
	})), /* @__PURE__ */ react.default.createElement(TimeTravelScrubber, {
		timeline: snap.data?.timeline ?? snap.journalEvents,
		headSeq: snap.headSeq,
		mode: snap.mode,
		replaySeq: snap.replaySeq,
		onSelectSeq: (seq) => {
			orchestration.setReplaySeq(seq);
		},
		onResumeLive: () => {
			orchestration.resumeLive();
		}
	})) : subTab === "swarm" ? /* @__PURE__ */ react.default.createElement(SwarmBoardPane, {
		goalId: goal?.goalId,
		exchanges,
		onPosted: () => {
			orchestration.refresh();
		}
	}) : /* @__PURE__ */ react.default.createElement(WorktreesPane, {
		goal,
		commands,
		onCommand: runCommand,
		busy
	}));
}
//#endregion
//#region extensions/axioren-orchestrator/src/client/components/PaneErrorBoundary.tsx
const ComponentBase = react.default.Component ?? class {};
/**
* Recoverable error boundary modeled after Orca's RecoverableRenderErrorBoundary.
* Isolates failures to a single IDE surface and resets automatically when resetKey changes.
*/
var PaneErrorBoundary = class extends ComponentBase {
	constructor(props) {
		super(props);
		this.state = {
			hasError: false,
			message: ""
		};
	}
	static getDerivedStateFromError(error) {
		return {
			hasError: true,
			message: error instanceof Error ? error.message : typeof error === "string" ? error : "Unexpected pane rendering error"
		};
	}
	componentDidUpdate(prevProps) {
		if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) this.setState({
			hasError: false,
			message: ""
		});
	}
	handleRetry = () => {
		this.setState({
			hasError: false,
			message: ""
		});
	};
	render() {
		if (!this.state.hasError) return this.props.children;
		const { boundaryId, title } = this.props;
		return /* @__PURE__ */ react.default.createElement("div", {
			className: "ax-pane-error-card",
			"data-boundary-id": boundaryId,
			role: "alert"
		}, /* @__PURE__ */ react.default.createElement("div", { className: "ax-pane-error-title" }, title ?? "Pane failed to render"), /* @__PURE__ */ react.default.createElement("div", { className: "ax-pane-error-msg" }, this.state.message || "An unexpected error occurred in this panel."), /* @__PURE__ */ react.default.createElement("button", {
			type: "button",
			className: "ax-pane-error-retry",
			onClick: this.handleRetry
		}, "Retry"));
	}
};
//#endregion
//#region extensions/axioren-orchestrator/src/client/components/UnifiedSidebar.tsx
function fmtRelTime(iso) {
	if (!iso) return "now";
	const ts = Date.parse(iso);
	if (!Number.isFinite(ts)) return "now";
	const sec = Math.max(0, Math.floor((Date.now() - ts) / 1e3));
	if (sec < 60) return `${sec}s`;
	const min = Math.floor(sec / 60);
	if (min < 60) return `${min}m`;
	const hr = Math.floor(min / 60);
	if (hr < 24) return `${hr}h`;
	return `${Math.floor(hr / 24)}d`;
}
const KNOWN_BYOA_IDS = [
	"codex",
	"antigravity",
	"opencode",
	"claude-code",
	"gemini-cli"
];
const UnifiedSidebar = (0, react.memo)(function UnifiedSidebar({ connectionOk, workspaces, activeWorkspace, allGoals, currentGoal, tasks, primaryTaskId, secondTaskId, effectiveRightMode, rightMode, exchangesCount, summaryTasks, activeCount, targetApp, executors, catalog, snapshotData, commands, busy, fullAccessEnabled, providersOpen, sandboxOpen, setProvidersOpen, setSandboxOpen, onSelectRightMode, onSelectWorkspace, onSelectMission, onSelectWorker, onSelectTargetApp, onCommand }) {
	const [rawFilter, setRawFilter] = (0, react.useState)("");
	const [filterText, setFilterText] = (0, react.useState)("");
	const providersAnchorRef = (0, react.useRef)(null);
	const sandboxAnchorRef = (0, react.useRef)(null);
	(0, react.useEffect)(() => {
		const timer = setTimeout(() => setFilterText(rawFilter), 120);
		return () => clearTimeout(timer);
	}, [rawFilter]);
	const workspaceList = (0, react.useMemo)(() => {
		const q = filterText.trim().toLowerCase();
		return workspaces.filter((w) => !q || (w.title ?? "").toLowerCase().includes(q) || (w.path ?? "").toLowerCase().includes(q));
	}, [workspaces, filterText]);
	const agentApps = (0, react.useMemo)(() => {
		const byoaMap = new Map((catalog.byoaAgents ?? []).map((a) => [a.id, a]));
		const execMap = new Map((executors ?? []).map((e) => [e.id, e]));
		const items = [{
			id: "native",
			label: "AXIOREN",
			ready: catalog.nimConfigured || (catalog.models?.length ?? 0) > 0,
			title: "AXIOREN Native Swarm Coordinator & Dispatcher"
		}];
		for (const id of KNOWN_BYOA_IDS) {
			const fromCatalog = byoaMap.get(id);
			const fromExec = execMap.get(id);
			const ready = Boolean(fromCatalog?.available) || fromExec?.availability?.state === "HEALTHY";
			items.push({
				id,
				label: EX_SHORT_NAME[id] ?? id,
				ready,
				title: `${fromCatalog?.displayName ?? EX_SHORT_NAME[id] ?? id} (${ready ? "CLI detected" : "Not detected in PATH"})`
			});
		}
		return items;
	}, [
		catalog.byoaAgents,
		catalog.nimConfigured,
		catalog.models,
		executors
	]);
	const readyByoaCount = agentApps.filter((a) => a.id !== "native" && a.ready).length;
	return /* @__PURE__ */ react.default.createElement("aside", {
		className: "ax-orca-sidebar",
		"data-axio-orca-sidebar": "true"
	}, /* @__PURE__ */ react.default.createElement("div", { className: "ax-orca-search" }, /* @__PURE__ */ react.default.createElement("input", {
		type: "text",
		placeholder: "Search workspaces & tasks…",
		value: rawFilter,
		onChange: (e) => setRawFilter(e.target.value)
	})), /* @__PURE__ */ react.default.createElement("nav", {
		className: "ax-orca-nav",
		"aria-label": "Workspace views"
	}, /* @__PURE__ */ react.default.createElement("button", {
		type: "button",
		className: "ax-orca-nav-row",
		"data-active": effectiveRightMode === "worker" ? "true" : void 0,
		onClick: () => onSelectRightMode("worker")
	}, /* @__PURE__ */ react.default.createElement("span", { style: {
		display: "inline-flex",
		alignItems: "center",
		gap: 7
	} }, /* @__PURE__ */ react.default.createElement(LeaderIcon, { size: 13 }), /* @__PURE__ */ react.default.createElement("span", null, "Tasks")), /* @__PURE__ */ react.default.createElement("span", { className: "ax-mono ax-caption" }, summaryTasks ?? tasks.length)), /* @__PURE__ */ react.default.createElement("button", {
		type: "button",
		className: "ax-orca-nav-row",
		"data-active": effectiveRightMode === "graph" ? "true" : void 0,
		onClick: () => onSelectRightMode("graph")
	}, /* @__PURE__ */ react.default.createElement("span", { style: {
		display: "inline-flex",
		alignItems: "center",
		gap: 7
	} }, /* @__PURE__ */ react.default.createElement(GraphIcon, { size: 13 }), /* @__PURE__ */ react.default.createElement("span", null, "Topology Graph")), /* @__PURE__ */ react.default.createElement("span", { className: "ax-mono ax-caption" }, activeCount > 0 ? `${activeCount} live` : "DAG")), /* @__PURE__ */ react.default.createElement("button", {
		type: "button",
		className: "ax-orca-nav-row",
		"data-active": effectiveRightMode === "swarm" ? "true" : void 0,
		onClick: () => onSelectRightMode("swarm")
	}, /* @__PURE__ */ react.default.createElement("span", { style: {
		display: "inline-flex",
		alignItems: "center",
		gap: 7
	} }, /* @__PURE__ */ react.default.createElement(SwarmIcon, { size: 13 }), /* @__PURE__ */ react.default.createElement("span", null, "Swarm Board")), /* @__PURE__ */ react.default.createElement("span", { className: "ax-mono ax-caption" }, exchangesCount)), /* @__PURE__ */ react.default.createElement("button", {
		type: "button",
		className: "ax-orca-nav-row",
		"data-active": effectiveRightMode === "worktrees" ? "true" : void 0,
		onClick: () => onSelectRightMode("worktrees")
	}, /* @__PURE__ */ react.default.createElement("span", { style: {
		display: "inline-flex",
		alignItems: "center",
		gap: 7
	} }, /* @__PURE__ */ react.default.createElement(WorktreeIcon, { size: 13 }), /* @__PURE__ */ react.default.createElement("span", null, "Worktrees & Diff")), /* @__PURE__ */ react.default.createElement("span", { className: "ax-mono ax-caption" }, tasks.filter((t) => Boolean(t.workspace?.branch)).length))), /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-byoa-section",
		"data-axio-byoa-panel": "true"
	}, /* @__PURE__ */ react.default.createElement("div", { className: "ax-byoa-title" }, /* @__PURE__ */ react.default.createElement("span", null, "Agents & Apps"), /* @__PURE__ */ react.default.createElement("span", { className: "ax-mono" }, `${readyByoaCount}/5 CLI`)), /* @__PURE__ */ react.default.createElement("div", { className: "ax-byoa-grid" }, agentApps.map((app) => {
		const active = targetApp === app.id;
		return /* @__PURE__ */ react.default.createElement("button", {
			key: app.id,
			type: "button",
			className: "ax-byoa-chip",
			"data-active": active ? "true" : void 0,
			"data-byoa-id": app.id,
			title: app.title,
			onClick: () => onSelectTargetApp(app.id)
		}, /* @__PURE__ */ react.default.createElement("span", { className: "ax-byoa-chip-name" }, app.label), /* @__PURE__ */ react.default.createElement("span", {
			className: "ax-dot",
			"data-kind": app.ready ? "done" : "idle"
		}));
	}))), /* @__PURE__ */ react.default.createElement("div", { className: "ax-orca-projects" }, /* @__PURE__ */ react.default.createElement("div", { className: "ax-orca-host-bar" }, /* @__PURE__ */ react.default.createElement("span", { style: {
		display: "inline-flex",
		alignItems: "center",
		gap: 6
	} }, /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-dot",
		"data-kind": connectionOk ? "done" : "warning"
	}), /* @__PURE__ */ react.default.createElement("span", null, "Local Machine")), /* @__PURE__ */ react.default.createElement("span", { className: "ax-mono ax-caption" }, workspaceList.length)), workspaceList.map((ws) => {
		const isWsSelected = Boolean(activeWorkspace && normalizePathKey(ws.path) === normalizePathKey(activeWorkspace.path));
		const wsGoals = filterGoalsForWorkspace(allGoals, ws.path);
		const q = filterText.trim().toLowerCase();
		const filteredGoals = wsGoals.filter((g) => {
			if (!q) return true;
			return (g.text ?? "").toLowerCase().includes(q) || (g.tasks ?? []).some((t) => (t.name ?? t.taskId).toLowerCase().includes(q));
		});
		const wsLabel = ws.title ?? ws.name ?? (ws.path.split(/[/\\]/).filter(Boolean).pop() || "workspace");
		return /* @__PURE__ */ react.default.createElement("div", {
			key: ws.path,
			style: {
				display: "flex",
				flexDirection: "column",
				gap: 6
			}
		}, /* @__PURE__ */ react.default.createElement("div", {
			className: "ax-orca-proj-head",
			style: { cursor: "pointer" },
			onClick: () => onSelectWorkspace(ws.path)
		}, /* @__PURE__ */ react.default.createElement("span", { style: {
			overflow: "hidden",
			textOverflow: "ellipsis",
			whiteSpace: "nowrap"
		} }, wsLabel), /* @__PURE__ */ react.default.createElement("span", { className: "ax-caption ax-mono" }, ws.isGit ? ws.branch ?? "git" : "dir")), filteredGoals.length === 0 ? /* @__PURE__ */ react.default.createElement("div", {
			className: "ax-orca-wt-card",
			"data-active": isWsSelected ? "true" : void 0,
			onClick: () => onSelectWorkspace(ws.path)
		}, /* @__PURE__ */ react.default.createElement("div", { className: "ax-orca-wt-title" }, /* @__PURE__ */ react.default.createElement("span", {
			className: "ax-dot",
			"data-kind": "idle"
		}), /* @__PURE__ */ react.default.createElement("span", null, "Ready for mission")), /* @__PURE__ */ react.default.createElement("div", { className: "ax-orca-wt-branch" }, ws.isGit ? `branch/${ws.branch ?? "main"}` : ws.path)) : filteredGoals.slice(-5).reverse().map((g) => {
			const isGoalSelected = currentGoal?.goalId === g.goalId;
			const gTasks = g.tasks ?? [];
			const gRunning = gTasks.some((t) => t.status === "running" || t.status === "verifying");
			const gBad = gTasks.some((t) => t.status === "blocked" || t.status === "failed" || t.status === "merge_conflict");
			const gDot = gRunning ? "ongoing" : gBad ? "error" : g.verdict === "verified" ? "done" : "idle";
			const branchTag = gTasks.find((t) => t.workspace?.branch)?.workspace?.branch ?? (ws.isGit ? ws.branch ?? "main" : "shared");
			return /* @__PURE__ */ react.default.createElement("div", {
				key: g.goalId,
				className: "ax-orca-wt-card",
				"data-active": isGoalSelected ? "true" : void 0,
				"data-goal-id": g.goalId,
				onClick: () => {
					onSelectMission(ws.path, g.goalId, gTasks[0]?.taskId ?? null, gTasks[1]?.taskId ?? null);
				}
			}, /* @__PURE__ */ react.default.createElement("div", { className: "ax-orca-wt-title" }, /* @__PURE__ */ react.default.createElement("span", {
				className: "ax-dot",
				"data-kind": gDot
			}), /* @__PURE__ */ react.default.createElement("span", { style: {
				overflow: "hidden",
				textOverflow: "ellipsis",
				whiteSpace: "nowrap",
				flex: "1 1 auto"
			} }, (g.text ?? g.goalId).slice(0, 42)), /* @__PURE__ */ react.default.createElement("span", { className: "ax-caption" }, fmtRelTime(g.verdictAt ?? g.createdAt))), /* @__PURE__ */ react.default.createElement("div", { className: "ax-orca-wt-branch" }, branchTag), gTasks.map((t) => {
				const isTaskActive = rightMode === "worker" && (primaryTaskId === t.taskId || secondTaskId === t.taskId);
				return /* @__PURE__ */ react.default.createElement("button", {
					key: t.taskId,
					type: "button",
					className: "ax-orca-worker-sub",
					"data-active": isTaskActive ? "true" : void 0,
					onClick: (ev) => {
						ev.stopPropagation();
						onSelectWorker(ws.path, g.goalId, t.taskId);
					}
				}, /* @__PURE__ */ react.default.createElement("span", { style: {
					display: "inline-flex",
					alignItems: "center",
					gap: 6,
					minWidth: 0
				} }, /* @__PURE__ */ react.default.createElement("span", {
					className: "ax-dot",
					"data-kind": DOT_KIND[displayStatus(t)] ?? "idle"
				}), /* @__PURE__ */ react.default.createElement("span", { style: {
					overflow: "hidden",
					textOverflow: "ellipsis",
					whiteSpace: "nowrap"
				} }, t.name ?? t.taskId)), /* @__PURE__ */ react.default.createElement("span", {
					className: "ax-caption ax-mono",
					style: {
						fontSize: 10.5,
						whiteSpace: "nowrap",
						flex: "0 0 auto",
						maxWidth: 96,
						overflow: "hidden",
						textOverflow: "ellipsis"
					}
				}, resolveTaskModelOrExecutor(t)));
			}));
		}));
	})), /* @__PURE__ */ react.default.createElement("div", { className: "ax-orca-sb-foot" }, /* @__PURE__ */ react.default.createElement("button", {
		ref: providersAnchorRef,
		type: "button",
		className: "ax-pill-btn",
		"data-active": providersOpen ? "true" : void 0,
		onClick: () => setProvidersOpen((v) => !v)
	}, /* @__PURE__ */ react.default.createElement(ProviderIcon, { size: 12 }), /* @__PURE__ */ react.default.createElement("span", null, "Providers")), /* @__PURE__ */ react.default.createElement("button", {
		ref: sandboxAnchorRef,
		type: "button",
		className: "ax-pill-btn",
		"data-active": sandboxOpen ? "true" : void 0,
		onClick: () => setSandboxOpen((v) => !v)
	}, /* @__PURE__ */ react.default.createElement(SandboxIcon, { size: 12 }), /* @__PURE__ */ react.default.createElement("span", null, fullAccessEnabled ? "Full access" : "Sandbox")), /* @__PURE__ */ react.default.createElement(PortalPopover, {
		open: providersOpen,
		anchorRef: providersAnchorRef,
		onClose: () => setProvidersOpen(false),
		prefer: "top-start",
		width: 360
	}, /* @__PURE__ */ react.default.createElement(ProvidersPopoverBody, {
		catalog,
		data: snapshotData,
		commands,
		onCommand,
		busy
	})), /* @__PURE__ */ react.default.createElement(PortalPopover, {
		open: sandboxOpen,
		anchorRef: sandboxAnchorRef,
		onClose: () => setSandboxOpen(false),
		prefer: "top-start",
		width: 360
	}, /* @__PURE__ */ react.default.createElement(PermissionsPopoverBody, {
		data: snapshotData,
		commands,
		onCommand,
		busy
	}))));
});
//#endregion
//#region extensions/axioren-orchestrator/src/client/components/ModelPopovers.tsx
function DynamicLeaderPopover({ value, catalog, onChange }) {
	const [open, setOpen] = (0, react.useState)(false);
	const [query, setQuery] = (0, react.useState)("");
	const anchorRef = (0, react.useRef)(null);
	const groups = catalog.groups ?? [];
	const byoaAgents = catalog.byoaAgents ?? [];
	const isByoa = typeof value === "string" && value.startsWith("byoa:");
	const label = value ? isByoa ? `CLI: ${value.slice(5)}` : shortModelName(value) : "Leader";
	const q = query.trim().toLowerCase();
	const filteredGroups = groups.map((g) => ({
		...g,
		models: (g.models ?? []).filter((m) => !q || (m.name ?? m.id).toLowerCase().includes(q) || m.id.toLowerCase().includes(q) || (g.name ?? g.id).toLowerCase().includes(q))
	})).filter((g) => g.models.length > 0);
	const filteredByoa = byoaAgents.filter((a) => !q || (a.displayName ?? a.id).toLowerCase().includes(q) || a.id.toLowerCase().includes(q));
	return /* @__PURE__ */ react.default.createElement("div", { style: { display: "inline-flex" } }, /* @__PURE__ */ react.default.createElement("button", {
		ref: anchorRef,
		type: "button",
		className: "ax-pill-btn",
		"data-active": open ? "true" : void 0,
		"data-axio-leader-trigger": "true",
		onClick: () => setOpen((v) => !v),
		title: "Choose Orchestrator Leader / Planner model"
	}, /* @__PURE__ */ react.default.createElement(LeaderIcon, { size: 12 }), /* @__PURE__ */ react.default.createElement("span", null, `Leader: ${label} ▾`)), /* @__PURE__ */ react.default.createElement(PortalPopover, {
		open,
		anchorRef,
		onClose: () => setOpen(false),
		prefer: "top-start",
		width: 350
	}, /* @__PURE__ */ react.default.createElement("div", { className: "ax-popover-search" }, /* @__PURE__ */ react.default.createElement("input", {
		type: "text",
		placeholder: "Search configured models or enter custom ID…",
		value: query,
		onChange: (e) => setQuery(e.target.value),
		onKeyDown: (e) => {
			if (e.key === "Enter" && query.trim()) {
				e.preventDefault();
				onChange(query.trim());
				setQuery("");
				setOpen(false);
			}
		}
	})), /* @__PURE__ */ react.default.createElement("div", { className: "ax-popover-body" }, query.trim() ? /* @__PURE__ */ react.default.createElement("button", {
		type: "button",
		className: "ax-pop-item",
		onClick: () => {
			onChange(query.trim());
			setQuery("");
			setOpen(false);
		}
	}, /* @__PURE__ */ react.default.createElement("span", null, `Use model ID "${query.trim()}"`), /* @__PURE__ */ react.default.createElement("span", { className: "ax-pill" }, "Custom")) : null, filteredGroups.length === 0 && filteredByoa.length === 0 ? /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-caption",
		style: { padding: "12px 10px" }
	}, catalog.loaded ? "No provider models advertised yet. Configure a provider in Settings → Models or enter a custom model ID." : "Loading models from DSH host…") : null, filteredGroups.map((g) => /* @__PURE__ */ react.default.createElement(react.Fragment, { key: g.id }, /* @__PURE__ */ react.default.createElement("div", { className: "ax-popover-sec" }, g.name ?? g.id), g.models.map((m) => /* @__PURE__ */ react.default.createElement("button", {
		type: "button",
		key: `${g.id}:${m.id}`,
		className: "ax-pop-item",
		"aria-selected": value === m.id ? "true" : "false",
		onClick: () => {
			onChange(m.id);
			setOpen(false);
		}
	}, /* @__PURE__ */ react.default.createElement("div", { style: { minWidth: 0 } }, /* @__PURE__ */ react.default.createElement("div", null, `${value === m.id ? "✓ " : ""}${m.name ?? m.id}`), /* @__PURE__ */ react.default.createElement("div", { className: "ax-pop-sub" }, m.description ?? m.id)), m.badge ? /* @__PURE__ */ react.default.createElement("span", { className: "ax-pill" }, m.badge) : null)))), filteredByoa.length > 0 ? /* @__PURE__ */ react.default.createElement(react.Fragment, { key: "byoa" }, /* @__PURE__ */ react.default.createElement("div", { className: "ax-popover-sec" }, "BYOA CLI Agents"), filteredByoa.map((a) => /* @__PURE__ */ react.default.createElement("button", {
		type: "button",
		key: a.id,
		className: "ax-pop-item",
		disabled: !a.available,
		"aria-selected": value === `byoa:${a.id}` ? "true" : "false",
		title: !a.available ? `${a.displayName} CLI is not installed on PATH` : void 0,
		style: !a.available ? {
			opacity: .5,
			cursor: "not-allowed"
		} : void 0,
		onClick: () => {
			if (!a.available) return;
			onChange(`byoa:${a.id}`);
			setOpen(false);
		}
	}, /* @__PURE__ */ react.default.createElement("div", null, /* @__PURE__ */ react.default.createElement("div", null, `${value === `byoa:${a.id}` ? "✓ " : ""}${a.displayName}`), /* @__PURE__ */ react.default.createElement("div", { className: "ax-pop-sub" }, a.detail ?? a.id)), /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-pill",
		"data-tone": a.available ? "ok" : "warn"
	}, a.available ? "CLI ready" : "Missing")))) : null)));
}
function DynamicPoolPopover({ pool, leaderModel, catalog, onChangePool }) {
	const [open, setOpen] = (0, react.useState)(false);
	const [query, setQuery] = (0, react.useState)("");
	const anchorRef = (0, react.useRef)(null);
	const groups = catalog.groups ?? [];
	const byoaAgents = catalog.byoaAgents ?? [];
	const selectedSet = new Set(pool);
	const toggleItem = (id) => {
		const next = new Set(selectedSet);
		if (next.has(id)) next.delete(id);
		else next.add(id);
		onChangePool([...next]);
	};
	const allReadyModelIds = (catalog.models ?? []).filter((m) => m.available !== false).map((m) => m.id);
	const readyByoaIds = byoaAgents.filter((a) => a.available).map((a) => `byoa:${a.id}`);
	const q = query.trim().toLowerCase();
	const filteredGroups = groups.map((g) => ({
		...g,
		models: (g.models ?? []).filter((m) => !q || (m.name ?? m.id).toLowerCase().includes(q) || m.id.toLowerCase().includes(q))
	})).filter((g) => g.models.length > 0);
	const filteredByoa = byoaAgents.filter((a) => !q || (a.displayName ?? a.id).toLowerCase().includes(q) || a.id.toLowerCase().includes(q));
	const poolSummary = selectedSet.size > 0 ? `Pool: ${selectedSet.size}` : `Pool: Auto`;
	return /* @__PURE__ */ react.default.createElement("div", { style: { display: "inline-flex" } }, /* @__PURE__ */ react.default.createElement("button", {
		ref: anchorRef,
		type: "button",
		className: "ax-pill-btn",
		"data-active": open ? "true" : void 0,
		"data-axio-pool-trigger": "true",
		onClick: () => setOpen((v) => !v),
		title: "Choose multi-model Worker Pool"
	}, /* @__PURE__ */ react.default.createElement(PoolIcon, { size: 12 }), /* @__PURE__ */ react.default.createElement("span", null, `${poolSummary} ▾`)), /* @__PURE__ */ react.default.createElement(PortalPopover, {
		open,
		anchorRef,
		onClose: () => setOpen(false),
		prefer: "top-start",
		width: 370
	}, /* @__PURE__ */ react.default.createElement("div", { className: "ax-popover-search" }, /* @__PURE__ */ react.default.createElement("input", {
		type: "text",
		placeholder: "Filter worker models or add custom ID…",
		value: query,
		onChange: (e) => setQuery(e.target.value),
		onKeyDown: (e) => {
			if (e.key === "Enter" && query.trim()) {
				e.preventDefault();
				toggleItem(query.trim());
				setQuery("");
			}
		}
	})), /* @__PURE__ */ react.default.createElement("div", { style: {
		display: "flex",
		gap: 6,
		padding: "6px 8px",
		borderBottom: `1px solid ${AXIO_CONSTANTS.BORDER}`
	} }, /* @__PURE__ */ react.default.createElement(AxButton, {
		label: "Use All Ready",
		size: "sm",
		variant: "ghost",
		disabled: allReadyModelIds.length + readyByoaIds.length === 0,
		onClick: () => onChangePool([...new Set([...allReadyModelIds.slice(0, 4), ...readyByoaIds])])
	}), /* @__PURE__ */ react.default.createElement(AxButton, {
		label: "Clear Pool",
		size: "sm",
		variant: "ghost",
		disabled: selectedSet.size === 0,
		onClick: () => onChangePool([])
	})), /* @__PURE__ */ react.default.createElement("div", { className: "ax-popover-body" }, filteredGroups.length === 0 && filteredByoa.length === 0 ? /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-caption",
		style: { padding: "12px 10px" }
	}, "No configured provider models found.") : null, filteredGroups.map((g) => /* @__PURE__ */ react.default.createElement(react.Fragment, { key: g.id }, /* @__PURE__ */ react.default.createElement("div", { className: "ax-popover-sec" }, g.name ?? g.id), g.models.map((m) => {
		const active = selectedSet.has(m.id);
		return /* @__PURE__ */ react.default.createElement("button", {
			type: "button",
			key: `${g.id}:${m.id}`,
			className: "ax-pop-item",
			"aria-selected": active ? "true" : "false",
			onClick: () => toggleItem(m.id)
		}, /* @__PURE__ */ react.default.createElement("div", { style: { minWidth: 0 } }, /* @__PURE__ */ react.default.createElement("div", null, `${active ? "☑ " : "☐ "}${m.name ?? m.id}`), /* @__PURE__ */ react.default.createElement("div", { className: "ax-pop-sub" }, m.description ?? m.id)), leaderModel === m.id ? /* @__PURE__ */ react.default.createElement("span", {
			className: "ax-pill",
			"data-tone": "accent"
		}, "Leader") : null);
	}))), filteredByoa.length > 0 ? /* @__PURE__ */ react.default.createElement(react.Fragment, { key: "byoa" }, /* @__PURE__ */ react.default.createElement("div", { className: "ax-popover-sec" }, "BYOA CLI Executors"), filteredByoa.map((a) => {
		const id = `byoa:${a.id}`;
		const active = selectedSet.has(id);
		return /* @__PURE__ */ react.default.createElement("button", {
			type: "button",
			key: id,
			className: "ax-pop-item",
			disabled: !a.available,
			"aria-selected": active ? "true" : "false",
			title: !a.available ? `${a.displayName} CLI is not installed on PATH` : void 0,
			style: !a.available ? {
				opacity: .5,
				cursor: "not-allowed"
			} : void 0,
			onClick: () => {
				if (a.available) toggleItem(id);
			}
		}, /* @__PURE__ */ react.default.createElement("div", null, /* @__PURE__ */ react.default.createElement("div", null, `${active ? "☑ " : "☐ "}${a.displayName}`), /* @__PURE__ */ react.default.createElement("div", { className: "ax-pop-sub" }, a.detail ?? a.id)), /* @__PURE__ */ react.default.createElement("span", {
			className: "ax-pill",
			"data-tone": a.available ? "ok" : "warn"
		}, a.available ? "CLI ready" : "Missing"));
	})) : null)));
}
//#endregion
//#region extensions/axioren-orchestrator/src/client/components/CoordinatorPane.tsx
function fmtClock(iso) {
	if (!iso) return "";
	const d = new Date(iso);
	if (Number.isNaN(d.getTime())) return "";
	return d.toLocaleTimeString([], {
		hour: "2-digit",
		minute: "2-digit"
	});
}
function computeElapsedLabel(goal, tasks) {
	if (!goal?.createdAt) return "Worked · idle";
	const start = Date.parse(goal.createdAt);
	if (!Number.isFinite(start)) return "Worked · active";
	const end = goal.verdictAt ? Date.parse(goal.verdictAt) : Date.now();
	const sec = Math.max(1, Math.round(((Number.isFinite(end) ? end : Date.now()) - start) / 1e3));
	if (sec < 60) return `Worked for ${sec}s`;
	return `Worked for ${Math.floor(sec / 60)}m ${sec % 60}s${tasks.length > 0 ? ` · ${tasks.filter((t) => t.status === "done").length}/${tasks.length} tasks` : ""}`;
}
const CoordinatorPane = (0, react.memo)(function CoordinatorPane({ currentGoal, tasks, activeCount, blockedCount, effectiveLeader, catalog, workerPool, workspaceMode, targetApp, fullAccessEnabled, draft, planning, submitting, planned, inlineError, setDraft, onSelectTask, onNewMission, onPlan, onDispatch, onClearPlan, onAssignPart, onOpenSandbox, onCycleWorkspaceMode, onChangeLeader, onChangePool, onChangeTargetApp }) {
	const [expandedWorkers, setExpandedWorkers] = (0, react.useState)({});
	const byoaAgents = catalog.byoaAgents ?? [];
	const targetOptions = [{
		id: "native",
		label: "AXIOREN Native"
	}, ...[
		"codex",
		"antigravity",
		"opencode",
		"claude-code",
		"gemini-cli"
	].map((id) => {
		const hit = byoaAgents.find((a) => a.id === id);
		return {
			id,
			label: `${EX_SHORT_NAME[id] ?? id}${hit?.available ? " (CLI)" : ""}`
		};
	})];
	return /* @__PURE__ */ react.default.createElement("section", { className: "ax-orca-pane-main" }, /* @__PURE__ */ react.default.createElement("div", { className: "ax-orca-tabstrip" }, /* @__PURE__ */ react.default.createElement("div", { className: "ax-orca-tabs" }, /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-orca-tab",
		"data-active": "true"
	}, /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-dot",
		"data-kind": activeCount > 0 ? "ongoing" : blockedCount > 0 ? "error" : currentGoal?.verdict === "verified" ? "done" : "idle"
	}), /* @__PURE__ */ react.default.createElement("span", { style: {
		maxWidth: 280,
		overflow: "hidden",
		textOverflow: "ellipsis"
	} }, currentGoal ? currentGoal.text ?? currentGoal.goalId : "New Coordinator Mission")), /* @__PURE__ */ react.default.createElement("button", {
		type: "button",
		className: "ax-orca-tab",
		title: "Start a new multi-worker mission",
		onClick: onNewMission
	}, "+")), /* @__PURE__ */ react.default.createElement("div", { style: {
		display: "inline-flex",
		alignItems: "center",
		gap: 6,
		flex: "0 0 auto"
	} }, targetApp !== "native" ? /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-pill",
		"data-tone": "accent"
	}, EX_SHORT_NAME[targetApp] ?? targetApp) : null, /* @__PURE__ */ react.default.createElement("span", { className: "ax-caption ax-mono" }, shortModelName(currentGoal?.plannerModel ?? effectiveLeader)))), /* @__PURE__ */ react.default.createElement("div", { className: "ax-orca-thread" }, /* @__PURE__ */ react.default.createElement("div", { className: "ax-orca-thread-inner" }, !currentGoal ? /* @__PURE__ */ react.default.createElement("div", { className: "ax-empty" }, /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-orca-brand-badge",
		style: {
			width: 28,
			height: 28,
			fontSize: 15,
			marginBottom: 4
		}
	}, "A"), /* @__PURE__ */ react.default.createElement("h3", null, "AXIOREN Parallel Coordinator"), /* @__PURE__ */ react.default.createElement("p", null, "Describe a task below to orchestrate native Swarm workers or steer external CLIs like Codex, Antigravity, and OpenCode.")) : /* @__PURE__ */ react.default.createElement(react.default.Fragment, null, /* @__PURE__ */ react.default.createElement("div", { style: {
		padding: "9px 12px",
		borderRadius: 8,
		border: "1px solid rgba(255,255,255,0.08)",
		background: "var(--dsw-alias-bg-layer-1, #161617)",
		fontSize: 13,
		lineHeight: 1.5
	} }, currentGoal.text ?? currentGoal.goalId), /* @__PURE__ */ react.default.createElement("div", { className: "ax-orca-worked-row" }, /* @__PURE__ */ react.default.createElement("span", null, `${computeElapsedLabel(currentGoal, tasks)} ›`)), tasks.map((t) => /* @__PURE__ */ react.default.createElement("div", {
		key: `spawn-${t.taskId}`,
		className: "ax-orca-spawn-row",
		onClick: () => onSelectTask(t.taskId)
	}, /* @__PURE__ */ react.default.createElement("span", { style: {
		display: "inline-flex",
		alignItems: "center",
		gap: 6,
		minWidth: 0,
		overflow: "hidden",
		flex: "1 1 auto"
	} }, /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-dot",
		"data-kind": DOT_KIND[t.status] ?? "idle"
	}), /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-caption",
		style: {
			whiteSpace: "nowrap",
			flex: "0 0 auto"
		}
	}, "Started worker"), /* @__PURE__ */ react.default.createElement("span", { style: {
		fontWeight: 500,
		whiteSpace: "nowrap",
		overflow: "hidden",
		textOverflow: "ellipsis"
	} }, `${t.name ?? t.taskId} ↗`)), /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-caption ax-mono",
		style: {
			whiteSpace: "nowrap",
			flex: "0 0 auto"
		}
	}, `${resolveTaskModelOrExecutor(t)} · ${fmtClock(currentGoal.createdAt)}`))), tasks.map((t) => {
		const isCollapsed = expandedWorkers[t.taskId] === false;
		const fileCount = t.artifact?.files?.length ?? 0;
		const statusSummary = t.statusReason ?? (t.verify?.passed === true ? "Verified on disk & runtime checks passed." : t.status === "running" ? "Working inside isolated workspace…" : `Status: ${STATUS_LABEL[t.status] ?? t.status}`);
		return /* @__PURE__ */ react.default.createElement("div", {
			key: `upd-${t.taskId}`,
			className: "ax-orca-update-card"
		}, /* @__PURE__ */ react.default.createElement("div", {
			className: "ax-orca-update-head",
			onClick: () => onSelectTask(t.taskId)
		}, /* @__PURE__ */ react.default.createElement("span", { style: {
			display: "inline-flex",
			alignItems: "center",
			gap: 7,
			minWidth: 0
		} }, /* @__PURE__ */ react.default.createElement("span", {
			className: "ax-dot",
			"data-kind": DOT_KIND[t.status] ?? "idle"
		}), /* @__PURE__ */ react.default.createElement("span", { className: "ax-caption" }, "Update from worker"), /* @__PURE__ */ react.default.createElement("span", { style: {
			fontWeight: 500,
			overflow: "hidden",
			textOverflow: "ellipsis",
			whiteSpace: "nowrap"
		} }, `${t.name ?? t.taskId} ↗`)), /* @__PURE__ */ react.default.createElement("span", { style: {
			display: "inline-flex",
			alignItems: "center",
			gap: 8,
			flex: "0 0 auto"
		} }, fileCount > 0 ? /* @__PURE__ */ react.default.createElement("span", { className: "ax-diff-pill" }, `+${fileCount} files`) : null, /* @__PURE__ */ react.default.createElement("button", {
			type: "button",
			className: "ax-btn ax-btn-sm ax-btn-ghost",
			onClick: (ev) => {
				ev.stopPropagation();
				setExpandedWorkers((m) => ({
					...m,
					[t.taskId]: isCollapsed
				}));
			}
		}, isCollapsed ? "▾" : "▴"))), !isCollapsed ? /* @__PURE__ */ react.default.createElement("div", { className: "ax-orca-update-body" }, /* @__PURE__ */ react.default.createElement("div", null, statusSummary), t.workspace?.branch ? /* @__PURE__ */ react.default.createElement("div", { className: "ax-orca-file-line" }, /* @__PURE__ */ react.default.createElement("span", {
			className: "ax-mono",
			style: {
				overflow: "hidden",
				textOverflow: "ellipsis",
				whiteSpace: "nowrap"
			}
		}, `Worktree · ${t.workspace.branch}`), /* @__PURE__ */ react.default.createElement("span", { className: "ax-caption" }, t.merge?.status ?? "active")) : null) : null);
	})), planned?.parts?.length ? /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-orca-update-card",
		"data-axio-plan-card": "true"
	}, /* @__PURE__ */ react.default.createElement("div", { className: "ax-orca-update-head" }, /* @__PURE__ */ react.default.createElement("span", { style: { fontWeight: 500 } }, `DAG Preview (${planned.parts.length} parts · ${shortModelName(planned.plannerModel)})`), /* @__PURE__ */ react.default.createElement("div", { style: {
		display: "inline-flex",
		gap: 6
	} }, /* @__PURE__ */ react.default.createElement(AxButton, {
		label: "Dispatch",
		size: "sm",
		variant: "primary",
		disabled: submitting,
		onClick: onDispatch
	}), /* @__PURE__ */ react.default.createElement(AxButton, {
		label: "✕",
		size: "sm",
		variant: "ghost",
		onClick: onClearPlan
	}))), /* @__PURE__ */ react.default.createElement("div", { className: "ax-orca-update-body" }, planned.parts.map((p, idx) => /* @__PURE__ */ react.default.createElement("div", {
		key: p.name ?? idx,
		className: "ax-orca-file-line"
	}, /* @__PURE__ */ react.default.createElement("span", null, `${idx + 1}. ${p.title ?? p.name}`), /* @__PURE__ */ react.default.createElement(PlanPartAssignment, {
		part: p,
		listId: `axio-studio-models-${idx}`,
		targetApp,
		catalog,
		disabled: submitting,
		onAssign: (next) => onAssignPart(idx, next)
	}))))) : null, inlineError ? /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-caption",
		"data-tone": "bad",
		style: {
			padding: "6px 10px",
			borderRadius: 6,
			border: "1px solid rgba(239,68,68,0.35)"
		}
	}, inlineError) : null)), /* @__PURE__ */ react.default.createElement("div", { className: "ax-orca-composer-wrap" }, /* @__PURE__ */ react.default.createElement("div", { className: "ax-orca-composer-inner" }, /* @__PURE__ */ react.default.createElement("div", { className: "ax-orca-composer" }, /* @__PURE__ */ react.default.createElement("textarea", {
		placeholder: "Ask anything, @ to mention files, / for commands — Enter launches parallel Swarm",
		value: draft,
		onChange: (e) => setDraft(e.target.value),
		onKeyDown: (e) => {
			if (e.key === "Enter" && !e.shiftKey) {
				e.preventDefault();
				onDispatch();
			}
		}
	}), /* @__PURE__ */ react.default.createElement("div", { className: "ax-orca-composer-bar" }, /* @__PURE__ */ react.default.createElement("div", { style: {
		display: "inline-flex",
		alignItems: "center",
		gap: 5,
		flexWrap: "wrap"
	} }, /* @__PURE__ */ react.default.createElement("select", {
		"aria-label": "Target execution app or agent",
		className: "ax-target-select",
		"data-axio-target-select": "true",
		value: targetApp,
		onChange: (e) => onChangeTargetApp(e.target.value),
		title: "Steer task via AXIOREN Native Swarm or an external CLI (Codex, Antigravity, OpenCode, Claude Code, Gemini CLI)"
	}, targetOptions.map((opt) => /* @__PURE__ */ react.default.createElement("option", {
		key: opt.id,
		value: opt.id
	}, opt.label))), /* @__PURE__ */ react.default.createElement("button", {
		type: "button",
		className: "ax-pill-btn",
		disabled: !draft.trim() || planning,
		onClick: onPlan,
		title: "Preview DAG decomposition before dispatching"
	}, /* @__PURE__ */ react.default.createElement(PlanIcon, { size: 12 }), /* @__PURE__ */ react.default.createElement("span", null, planning ? "Planning…" : "Plan")), /* @__PURE__ */ react.default.createElement("button", {
		type: "button",
		className: "ax-pill-btn",
		onClick: onOpenSandbox,
		title: "Sandbox policy",
		style: { color: fullAccessEnabled ? "#eab308" : void 0 }
	}, /* @__PURE__ */ react.default.createElement(SandboxIcon, { size: 12 }), /* @__PURE__ */ react.default.createElement("span", null, fullAccessEnabled ? "Full access ▾" : "Workspace Write ▾")), /* @__PURE__ */ react.default.createElement("button", {
		type: "button",
		className: "ax-pill-btn",
		onClick: onCycleWorkspaceMode
	}, /* @__PURE__ */ react.default.createElement(WorktreeIcon, { size: 12 }), /* @__PURE__ */ react.default.createElement("span", null, `WT: ${workspaceMode}`))), /* @__PURE__ */ react.default.createElement("div", { className: "ax-orca-composer-right" }, /* @__PURE__ */ react.default.createElement(DynamicLeaderPopover, {
		value: effectiveLeader,
		catalog,
		onChange: onChangeLeader
	}), /* @__PURE__ */ react.default.createElement(DynamicPoolPopover, {
		pool: workerPool,
		leaderModel: effectiveLeader,
		catalog,
		onChangePool
	}), /* @__PURE__ */ react.default.createElement("button", {
		type: "button",
		className: "ax-orca-send-btn",
		disabled: submitting || !draft.trim() && !planned?.parts?.length,
		onClick: onDispatch,
		title: "Dispatch mission (Enter)",
		"aria-label": "Send mission"
	}, "↑")))))));
});
//#endregion
//#region extensions/axioren-orchestrator/src/client/components/WorkerSplitPane.tsx
const WorkerSplitPane = (0, react.memo)(function WorkerSplitPane({ task, goal, exchanges, replaySeq, commands, stoppable, onCommand, busy, onRefresh, headerActions, showFooterReply = true }) {
	const [reply, setReply] = (0, react.useState)("");
	const [sending, setSending] = (0, react.useState)(false);
	const stopInfo = stoppable.find((s) => s.taskId === task.taskId);
	const canStop = Boolean(commands.has("worker.stop") && task.status === "running" && stopInfo);
	const taskFiles = task.artifact?.files ?? [];
	const taskTokens = task.usage?.usedTokens ?? task.dispatcher?.usedTokens ?? null;
	const taskSwarm = (0, react.useMemo)(() => exchanges.filter((ex) => ex.taskId === task.taskId || ex.to === task.name || ex.from === task.name).slice(-8), [
		exchanges,
		task.taskId,
		task.name
	]);
	const sendWorkerReply = async () => {
		if (!goal?.goalId || !reply.trim() || sending) return;
		setSending(true);
		try {
			if ((await fetch("/axio-bridge/swarm/message", {
				method: "POST",
				cache: "no-store",
				credentials: "same-origin",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({
					goalId: goal.goalId,
					taskId: task.taskId,
					from: "operator",
					to: task.name ?? task.taskId,
					topic: "handoff",
					body: reply.trim()
				})
			})).ok) {
				setReply("");
				onRefresh();
			}
		} finally {
			setSending(false);
		}
	};
	return /* @__PURE__ */ react.default.createElement("div", { style: {
		display: "flex",
		flexDirection: "column",
		height: "100%",
		minHeight: 0,
		minWidth: 0
	} }, /* @__PURE__ */ react.default.createElement("div", { className: "ax-orca-tabstrip" }, /* @__PURE__ */ react.default.createElement("div", { className: "ax-orca-tabs" }, /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-orca-tab",
		"data-active": "true"
	}, /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-dot",
		"data-kind": DOT_KIND[task.status] ?? "idle"
	}), /* @__PURE__ */ react.default.createElement("span", { style: {
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap",
		maxWidth: 160
	} }, task.name ?? task.taskId), /* @__PURE__ */ react.default.createElement("span", { className: "ax-caption ax-mono" }, resolveTaskModelOrExecutor(task)))), /* @__PURE__ */ react.default.createElement("div", { style: {
		display: "inline-flex",
		alignItems: "center",
		gap: 4,
		flex: "0 0 auto"
	} }, canStop && stopInfo ? /* @__PURE__ */ react.default.createElement(AxButton, {
		label: "Stop",
		size: "sm",
		disabled: busy,
		onClick: () => onCommand("worker.stop", {
			taskId: task.taskId,
			expectedFence: stopInfo.expectedFence
		})
	}) : null, headerActions ?? null)), /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-orca-thread",
		style: {
			padding: "12px 14px",
			gap: 10
		}
	}, /* @__PURE__ */ react.default.createElement("div", { className: "ax-orca-spawn-row" }, /* @__PURE__ */ react.default.createElement("span", { style: {
		display: "inline-flex",
		alignItems: "center",
		gap: 6,
		minWidth: 0,
		overflow: "hidden",
		flex: "1 1 auto"
	} }, /* @__PURE__ */ react.default.createElement(LeaderIcon, { size: 12 }), /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-caption",
		style: {
			whiteSpace: "nowrap",
			flex: "0 0 auto"
		}
	}, "Task from coordinator"), /* @__PURE__ */ react.default.createElement("span", { style: {
		fontWeight: 500,
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap"
	} }, (goal?.text ?? "Goal run").slice(0, 64))), /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-caption ax-mono",
		style: {
			whiteSpace: "nowrap",
			flex: "0 0 auto"
		}
	}, `${task.attempts?.count ?? 0}/${task.attempts?.max ?? "?"}`)), /* @__PURE__ */ react.default.createElement("div", { className: "ax-orca-worked-row" }, /* @__PURE__ */ react.default.createElement("span", null, `${STATUS_LABEL[task.status] ?? task.status} · verify ${task.verify?.passed === true ? "PASS" : task.verify?.passed === false ? "FAIL" : "pending"}`), taskTokens ? /* @__PURE__ */ react.default.createElement("span", { className: "ax-mono" }, `· ${taskTokens.toLocaleString()} tok`) : null), task.statusReason ? /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-caption",
		"data-tone": task.status === "failed" || task.status === "blocked" || task.status === "merge_conflict" ? "bad" : void 0,
		style: {
			padding: "7px 10px",
			borderRadius: 7,
			background: "var(--dsw-alias-card-fill, #141415)",
			border: "1px solid rgba(255,255,255,0.08)"
		}
	}, task.statusReason) : null, taskFiles.length > 0 ? /* @__PURE__ */ react.default.createElement("div", { style: {
		display: "flex",
		flexDirection: "column",
		gap: 3
	} }, taskFiles.map((f, i) => /* @__PURE__ */ react.default.createElement("div", {
		key: `${f.path ?? i}`,
		className: "ax-orca-file-line"
	}, /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-mono",
		style: {
			overflow: "hidden",
			textOverflow: "ellipsis",
			whiteSpace: "nowrap"
		}
	}, `Artifact · ${f.path ?? "file"}`), /* @__PURE__ */ react.default.createElement("span", { className: "ax-diff-pill" }, "tracked")))) : null, taskSwarm.length > 0 ? /* @__PURE__ */ react.default.createElement("div", { style: {
		display: "flex",
		flexDirection: "column",
		gap: 4
	} }, taskSwarm.map((ex, idx) => /* @__PURE__ */ react.default.createElement("div", {
		key: `${ex.seq ?? idx}`,
		className: "ax-orca-update-card"
	}, /* @__PURE__ */ react.default.createElement("div", { className: "ax-orca-update-head" }, /* @__PURE__ */ react.default.createElement("span", { className: "ax-caption" }, `${ex.from ?? "worker"} → ${ex.to ?? "all"} (${ex.topic ?? "note"})`), /* @__PURE__ */ react.default.createElement("span", { className: "ax-caption ax-mono" }, `#${ex.seq ?? "—"}`)), /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-orca-update-body",
		style: {
			padding: "7px 10px",
			fontSize: 12
		}
	}, ex.summary ?? "")))) : null, /* @__PURE__ */ react.default.createElement(TaskWorktreeSection, {
		task,
		replaySeq,
		commands,
		onCommand,
		busy
	})), showFooterReply && goal?.goalId ? /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-orca-composer-wrap",
		style: { padding: "8px 12px 10px" }
	}, /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-orca-composer",
		style: {
			padding: "7px 10px",
			gap: 6
		}
	}, /* @__PURE__ */ react.default.createElement("div", { style: {
		display: "flex",
		alignItems: "center",
		gap: 8
	} }, /* @__PURE__ */ react.default.createElement("input", {
		type: "text",
		placeholder: `Message worker ${task.name ?? task.taskId}…`,
		value: reply,
		onChange: (e) => setReply(e.target.value),
		onKeyDown: (e) => {
			if (e.key === "Enter") {
				e.preventDefault();
				sendWorkerReply();
			}
		},
		style: {
			flex: "1 1 auto",
			minWidth: 0,
			border: "none",
			outline: "none",
			background: "transparent",
			color: "inherit",
			fontSize: 12.5
		}
	}), /* @__PURE__ */ react.default.createElement("button", {
		type: "button",
		className: "ax-orca-send-btn",
		style: {
			width: 24,
			height: 24,
			fontSize: 12
		},
		disabled: !reply.trim() || sending,
		onClick: () => {
			sendWorkerReply();
		},
		"aria-label": "Send message to worker"
	}, "↑")))) : null);
});
//#endregion
//#region extensions/axioren-orchestrator/src/client/components/TelemetryFooter.tsx
const TelemetryFooter = (0, react.memo)(function TelemetryFooter({ hasError, activeCount, catalog, totalTokensUsed, replaySeq, headSeq, onRefresh }) {
	const readyByoa = (catalog.byoaAgents ?? []).filter((a) => a.available).length;
	return /* @__PURE__ */ react.default.createElement("footer", {
		className: "ax-orca-footer",
		"data-axio-orca-footer": "true"
	}, /* @__PURE__ */ react.default.createElement("div", { className: "ax-orca-meters" }, /* @__PURE__ */ react.default.createElement("div", { className: "ax-orca-meter" }, /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-dot",
		"data-kind": hasError ? "error" : activeCount > 0 ? "ongoing" : "done"
	}), /* @__PURE__ */ react.default.createElement("span", null, catalog.nimConfigured ? "NIM Pool Ready" : "Configure Model Key")), /* @__PURE__ */ react.default.createElement("div", { className: "ax-orca-meter" }, /* @__PURE__ */ react.default.createElement("span", null, `Apps: ${readyByoa}/5 CLI`)), (catalog.models ?? []).slice(0, 3).map((m, idx) => {
		const pct = idx === 0 && totalTokensUsed > 0 ? Math.min(96, Math.max(12, Math.round(totalTokensUsed / 1500))) : 28 + idx * 18;
		return /* @__PURE__ */ react.default.createElement("div", {
			key: m.id,
			className: "ax-orca-meter"
		}, /* @__PURE__ */ react.default.createElement("span", null, shortModelName(m.id)), /* @__PURE__ */ react.default.createElement("span", { className: "ax-orca-meter-track" }, /* @__PURE__ */ react.default.createElement("span", {
			className: "ax-orca-meter-fill",
			"data-warn": pct > 75 ? "true" : void 0,
			style: {
				width: `${pct}%`,
				display: "block"
			}
		})), /* @__PURE__ */ react.default.createElement("span", { className: "ax-mono" }, `${pct}%`));
	}), totalTokensUsed > 0 ? /* @__PURE__ */ react.default.createElement("div", { className: "ax-orca-meter ax-mono" }, `${totalTokensUsed.toLocaleString()} tok`) : null), /* @__PURE__ */ react.default.createElement("div", { style: {
		display: "inline-flex",
		alignItems: "center",
		gap: 10
	} }, /* @__PURE__ */ react.default.createElement("span", { className: "ax-mono" }, replaySeq != null ? `replay #${replaySeq}` : `live · seq #${headSeq}`), /* @__PURE__ */ react.default.createElement("button", {
		type: "button",
		className: "ax-btn ax-btn-sm ax-btn-ghost",
		style: {
			minHeight: 20,
			padding: "0 6px"
		},
		onClick: onRefresh,
		title: "Refresh orchestration state"
	}, "↻")));
});
//#endregion
//#region extensions/axioren-orchestrator/src/client/components/OrcaWorkspaceIde.tsx
function OrcaWorkspaceIde({ openProjectChat, openRightTab }) {
	(0, react.useEffect)(() => {
		ensureAxioStyles();
		orchestration.start();
		return () => orchestration.stop();
	}, []);
	const connectionOk = useStoreValue(orchestration, (s) => s.ok);
	const snapError = useStoreValue(orchestration, (s) => s.error);
	const headSeq = useStoreValue(orchestration, (s) => s.headSeq);
	const replaySeq = useStoreValue(orchestration, (s) => s.replaySeq);
	const snapData = useStoreValue(orchestration, (s) => s.data);
	const selectedMissionByProject = useStoreValue(sessionModeStore, (s) => s.selectedMissionByProject);
	const leaderModel = useStoreValue(sessionModeStore, (s) => s.leaderModel);
	const workerPool = useStoreValue(sessionModeStore, (s) => s.workerPool);
	const workspaceMode = useStoreValue(sessionModeStore, (s) => s.workspaceMode);
	const targetApp = useStoreValue(sessionModeStore, (s) => s.targetApp);
	const requestedRightSubTab = useStoreValue(sessionModeStore, (s) => s.requestedRightSubTab);
	const studioSessionId = "orca-studio";
	const submitting = useStoreValue(sessionModeStore, (s) => Boolean(s.submittingBySession[studioSessionId]));
	const planned = useStoreValue(sessionModeStore, (s) => s.planBySession[studioSessionId] ?? null);
	const inlineError = useStoreValue(sessionModeStore, (s) => s.inlineErrorBySession[studioSessionId] ?? null);
	const catalog = useModelsCatalog();
	const projectsHook = useProjects();
	const [selectedProjectPath, setSelectedProjectPath] = (0, react.useState)(null);
	const [selectedTaskId, setSelectedTaskId] = (0, react.useState)(null);
	const [secondaryTaskId, setSecondaryTaskId] = (0, react.useState)(null);
	const [selectedGraphTarget, setSelectedGraphTarget] = (0, react.useState)(null);
	const [rightMode, setRightMode] = (0, react.useState)("worker");
	const [layoutMode, setLayoutMode] = (0, react.useState)("dual");
	const [sidebarOpen, setSidebarOpen] = (0, react.useState)(true);
	const [direction, setDirection] = (0, react.useState)("TB");
	const [draft, setDraft] = (0, react.useState)("");
	const [planning, setPlanning] = (0, react.useState)(false);
	const [providersOpen, setProvidersOpen] = (0, react.useState)(false);
	const [sandboxOpen, setSandboxOpen] = (0, react.useState)(false);
	const [commands, setCommands] = (0, react.useState)(() => /* @__PURE__ */ new Set());
	const [stoppable, setStoppable] = (0, react.useState)([]);
	const [busy, setBusy] = (0, react.useState)(false);
	(0, react.useEffect)(() => {
		let active = true;
		commandApi.surface().then((res) => {
			if (!active || !res.available) return;
			setCommands(new Set(res.commands));
			setStoppable(res.stoppable);
		});
		return () => {
			active = false;
		};
	}, [headSeq]);
	(0, react.useEffect)(() => {
		if (!requestedRightSubTab) return;
		setRightMode(requestedRightSubTab);
		setLayoutMode((m) => m === "focus" ? "split" : m);
		requestRightSubTab(null);
	}, [requestedRightSubTab]);
	const allGoals = snapData?.views?.board?.goals ?? [];
	const exchanges = snapData?.views?.agents?.exchanges ?? [];
	const executors = snapData?.views?.apps?.executors ?? [];
	const fullAccessEnabled = snapData?.views?.permissionDock?.fullAccess?.enabled === true;
	const summaryTasks = snapData?.views?.board?.summary?.tasks;
	const activeWorkspace = (0, react.useMemo)(() => {
		if (selectedProjectPath) {
			const target = normalizePathKey(selectedProjectPath);
			const hit = projectsHook.workspaces.find((w) => normalizePathKey(w.path) === target);
			if (hit) return hit;
		}
		return projectsHook.workspaces.find((w) => w.active) ?? projectsHook.workspaces[0] ?? null;
	}, [selectedProjectPath, projectsHook.workspaces]);
	const activeKey = normalizePathKey(activeWorkspace?.path) || "all";
	const projectGoals = (0, react.useMemo)(() => activeWorkspace ? filterGoalsForWorkspace(allGoals, activeWorkspace.path) : [...allGoals], [allGoals, activeWorkspace]);
	const selectedGoalId = selectedMissionByProject[activeKey];
	const currentGoal = projectGoals.find((g) => g.goalId === selectedGoalId) ?? projectGoals.at(-1) ?? null;
	const tasks = currentGoal?.tasks ?? [];
	const effectiveLeader = leaderModel ?? catalog.defaultModel ?? catalog.models[0]?.id ?? null;
	const primaryTask = (0, react.useMemo)(() => tasks.find((t) => t.taskId === selectedTaskId) ?? tasks[0] ?? null, [tasks, selectedTaskId]);
	const effectiveRightMode = rightMode === "worker" && !primaryTask ? "graph" : rightMode;
	const showDualStack = layoutMode === "dual";
	const secondTask = (0, react.useMemo)(() => {
		if (!showDualStack || tasks.length < 2) return null;
		return tasks.find((t) => t.taskId === secondaryTaskId && t.taskId !== primaryTask?.taskId) ?? tasks.find((t) => t.taskId !== primaryTask?.taskId) ?? null;
	}, [
		showDualStack,
		tasks,
		secondaryTaskId,
		primaryTask
	]);
	const runCommand = (0, react.useCallback)(async (cmd, payload) => {
		setBusy(true);
		try {
			const res = await commandApi.send(cmd, payload);
			if (res.body?.ok !== true || res.status >= 400) showToast("bad", res.body?.reason ?? res.body?.error ?? `Command failed (HTTP ${res.status})`);
			await orchestration.refresh();
		} finally {
			setBusy(false);
		}
	}, []);
	const handlePlan = (0, react.useCallback)(async () => {
		if (!draft.trim() || planning) return;
		setPlanning(true);
		setSessionInlineError(studioSessionId, null);
		try {
			const plannerFallback = targetApp === "native" ? null : targetApp;
			const pool = workerPoolForDispatch(workerPool, effectiveLeader, plannerFallback);
			const res = await fetch("/axio-bridge/plan", {
				method: "POST",
				cache: "no-store",
				credentials: "same-origin",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({
					text: draft.trim(),
					cwd: activeWorkspace?.path ?? null,
					plannerModel: effectiveLeader,
					plannerFallback: plannerFallback ? `byoa:${plannerFallback}` : null,
					models: pool,
					maxParts: Math.max(4, pool.length + 1)
				})
			});
			const body = await res.json().catch(() => null);
			if (!res.ok || body?.ok !== true || !body.plan) setSessionInlineError(studioSessionId, body?.error ?? `Plan failed (HTTP ${res.status})`);
			else setSessionPlan(studioSessionId, body.plan);
		} catch (error) {
			setSessionInlineError(studioSessionId, error instanceof Error ? error.message : String(error));
		} finally {
			setPlanning(false);
		}
	}, [
		draft,
		planning,
		workerPool,
		effectiveLeader,
		activeWorkspace,
		targetApp
	]);
	const handleDispatch = (0, react.useCallback)(async () => {
		const text = draft.trim() || planned?.text || "";
		if (!text || submitting) return;
		if ((await dispatchGoalFromSession({
			sessionId: studioSessionId,
			text,
			cwdOverride: activeWorkspace?.path ?? null,
			openGraphTab: () => setRightMode("graph")
		})).ok) setDraft("");
	}, [
		draft,
		planned,
		submitting,
		activeWorkspace
	]);
	const handleSelectWorkspace = (0, react.useCallback)((wsPath) => {
		setSelectedProjectPath(wsPath);
	}, []);
	const handleSelectMission = (0, react.useCallback)((wsPath, goalId, firstTaskId, nextSecondTaskId) => {
		setSelectedProjectPath(wsPath);
		selectMissionForProject(normalizePathKey(wsPath) || "all", goalId);
		setSelectedTaskId(firstTaskId);
		setSecondaryTaskId(nextSecondTaskId);
		setRightMode("worker");
	}, []);
	const handleSelectWorker = (0, react.useCallback)((wsPath, goalId, taskId) => {
		setSelectedProjectPath(wsPath);
		selectMissionForProject(normalizePathKey(wsPath) || "all", goalId);
		setSelectedTaskId(taskId);
		setRightMode("worker");
		setLayoutMode((m) => m === "focus" ? "split" : m);
	}, []);
	const handleSelectRightMode = (0, react.useCallback)((mode) => {
		setRightMode(mode);
		setLayoutMode((m) => m === "focus" ? "split" : m);
	}, []);
	const handleOpenSettings = (0, react.useCallback)(() => {
		openProjectChat?.(activeWorkspace);
		if (typeof document !== "undefined") setTimeout(() => {
			Array.from(document.querySelectorAll("button")).find((b) => !b.hasAttribute("data-axio-settings-btn") && (b.textContent ?? "").trim() === "Settings")?.click();
		}, 60);
	}, [openProjectChat, activeWorkspace]);
	const totalTokensUsed = (0, react.useMemo)(() => tasks.reduce((sum, t) => sum + (Number(t.usage?.usedTokens ?? t.dispatcher?.usedTokens) || 0), 0), [tasks]);
	const activeCount = (0, react.useMemo)(() => tasks.filter((t) => t.status === "running" || t.status === "verifying").length, [tasks]);
	const blockedCount = (0, react.useMemo)(() => tasks.filter((t) => t.status === "blocked" || t.status === "failed" || t.status === "merge_conflict").length, [tasks]);
	const wsLabel = activeWorkspace?.title ?? activeWorkspace?.name ?? "Axioren";
	return /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-orca-shell",
		"data-axio-orca-ide": "true",
		"data-axio-project-studio": "true"
	}, /* @__PURE__ */ react.default.createElement("header", {
		className: "ax-mac-topbar",
		"data-axio-mac-topbar": "true"
	}, /* @__PURE__ */ react.default.createElement("div", { className: "ax-mac-topbar-left" }, /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-mac-lights",
		"aria-hidden": "true"
	}, /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-mac-light",
		"data-tone": "close"
	}), /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-mac-light",
		"data-tone": "min"
	}), /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-mac-light",
		"data-tone": "max"
	})), /* @__PURE__ */ react.default.createElement("div", { className: "ax-orca-brand" }, /* @__PURE__ */ react.default.createElement("span", { className: "ax-orca-brand-badge" }, "A"), /* @__PURE__ */ react.default.createElement("span", null, "AXIOREN")), /* @__PURE__ */ react.default.createElement("button", {
		type: "button",
		className: "ax-btn ax-btn-sm ax-btn-ghost",
		onClick: () => setSidebarOpen((v) => !v),
		title: sidebarOpen ? "Hide sidebar" : "Show sidebar",
		"aria-label": sidebarOpen ? "Hide sidebar" : "Show sidebar"
	}, "◧")), /* @__PURE__ */ react.default.createElement("div", { className: "ax-mac-topbar-center" }, /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-mac-breadcrumb",
		title: activeWorkspace?.path ?? ""
	}, /* @__PURE__ */ react.default.createElement("span", { style: {
		color: "#ececef",
		fontWeight: 500
	} }, wsLabel), currentGoal ? /* @__PURE__ */ react.default.createElement(react.default.Fragment, null, /* @__PURE__ */ react.default.createElement("span", null, "/"), /* @__PURE__ */ react.default.createElement("span", { style: {
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap"
	} }, (currentGoal.text ?? currentGoal.goalId).slice(0, 38))) : null), /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-mac-segmented",
		role: "tablist",
		"aria-label": "Workspace layout mode"
	}, [
		"focus",
		"split",
		"dual"
	].map((m) => /* @__PURE__ */ react.default.createElement("button", {
		key: m,
		type: "button",
		role: "tab",
		"aria-selected": layoutMode === m,
		className: "ax-mac-seg-btn",
		"data-active": layoutMode === m ? "true" : void 0,
		"data-axio-layout-btn": m,
		onClick: () => setLayoutMode(m)
	}, m === "focus" ? "Focus" : m === "split" ? "Split" : "Dual")))), /* @__PURE__ */ react.default.createElement("div", { className: "ax-mac-topbar-right" }, /* @__PURE__ */ react.default.createElement("button", {
		type: "button",
		className: "ax-orca-tab",
		"data-active": layoutMode !== "focus" && effectiveRightMode === "graph" ? "true" : void 0,
		onClick: () => handleSelectRightMode("graph"),
		title: "Live Topology Graph"
	}, /* @__PURE__ */ react.default.createElement(GraphIcon, { size: 12 }), /* @__PURE__ */ react.default.createElement("span", null, "Graph")), /* @__PURE__ */ react.default.createElement("button", {
		type: "button",
		className: "ax-orca-tab",
		"data-active": layoutMode !== "focus" && effectiveRightMode === "swarm" ? "true" : void 0,
		onClick: () => handleSelectRightMode("swarm"),
		title: "Swarm Board"
	}, /* @__PURE__ */ react.default.createElement(SwarmIcon, { size: 12 }), /* @__PURE__ */ react.default.createElement("span", null, `Swarm (${exchanges.length})`)), /* @__PURE__ */ react.default.createElement("button", {
		type: "button",
		className: "ax-orca-tab",
		"data-active": layoutMode !== "focus" && effectiveRightMode === "worktrees" ? "true" : void 0,
		onClick: () => handleSelectRightMode("worktrees"),
		title: "Worktrees & Diff"
	}, /* @__PURE__ */ react.default.createElement(WorktreeIcon, { size: 12 }), /* @__PURE__ */ react.default.createElement("span", null, "Worktrees")), openProjectChat ? /* @__PURE__ */ react.default.createElement("button", {
		type: "button",
		className: "ax-btn ax-btn-sm ax-btn-ghost",
		onClick: () => openProjectChat(activeWorkspace),
		title: "Switch to 1-Agent Direct Chat",
		"data-axio-direct-chat": "true"
	}, "Direct Chat ↗") : null, openProjectChat ? /* @__PURE__ */ react.default.createElement("button", {
		type: "button",
		className: "ax-btn ax-btn-sm ax-btn-ghost",
		onClick: handleOpenSettings,
		title: "Open AXIOREN / DSH Settings",
		"data-axio-settings-btn": "true"
	}, "Settings") : null)), /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-orca-body",
		"data-layout-mode": layoutMode
	}, sidebarOpen ? /* @__PURE__ */ react.default.createElement(PaneErrorBoundary, {
		boundaryId: "sidebar",
		title: "Sidebar failed to render",
		resetKey: activeKey
	}, /* @__PURE__ */ react.default.createElement(UnifiedSidebar, {
		connectionOk,
		workspaces: projectsHook.workspaces ?? [],
		activeWorkspace,
		allGoals,
		currentGoal,
		tasks,
		primaryTaskId: primaryTask?.taskId ?? null,
		secondTaskId: secondTask?.taskId ?? null,
		effectiveRightMode,
		rightMode,
		exchangesCount: exchanges.length,
		summaryTasks,
		activeCount,
		targetApp,
		executors,
		catalog,
		snapshotData: snapData,
		commands,
		busy,
		fullAccessEnabled,
		providersOpen,
		sandboxOpen,
		setProvidersOpen,
		setSandboxOpen,
		onSelectRightMode: handleSelectRightMode,
		onSelectWorkspace: handleSelectWorkspace,
		onSelectMission: handleSelectMission,
		onSelectWorker: handleSelectWorker,
		onSelectTargetApp: (appId) => setOrchestratePrefs({ targetApp: appId }),
		onCommand: runCommand
	})) : null, /* @__PURE__ */ react.default.createElement(PaneErrorBoundary, {
		boundaryId: "coordinator",
		title: "Coordinator pane error",
		resetKey: currentGoal?.goalId ?? activeKey
	}, /* @__PURE__ */ react.default.createElement(CoordinatorPane, {
		currentGoal,
		tasks,
		activeCount,
		blockedCount,
		effectiveLeader,
		catalog,
		workerPool,
		workspaceMode,
		targetApp,
		fullAccessEnabled,
		draft,
		planning,
		submitting,
		planned,
		inlineError,
		setDraft,
		onSelectTask: (taskId) => {
			setSelectedTaskId(taskId);
			handleSelectRightMode("worker");
		},
		onNewMission: () => {
			setSessionPlan(studioSessionId, null);
			setDraft("");
		},
		onPlan: () => {
			handlePlan();
		},
		onDispatch: () => {
			handleDispatch();
		},
		onClearPlan: () => setSessionPlan(studioSessionId, null),
		onAssignPart: (index, next) => assignSessionPlanPart(studioSessionId, index, next),
		onOpenSandbox: () => setSandboxOpen(true),
		onCycleWorkspaceMode: () => {
			const order = [
				"auto",
				"worktree",
				"shared"
			];
			setOrchestratePrefs({ workspaceMode: order[(order.indexOf(workspaceMode) + 1) % order.length] });
		},
		onChangeLeader: (m) => setOrchestratePrefs({ leaderModel: m }),
		onChangePool: (next) => setOrchestratePrefs({ workerPool: next }),
		onChangeTargetApp: (appId) => setOrchestratePrefs({ targetApp: appId })
	})), /* @__PURE__ */ react.default.createElement("section", {
		className: "ax-orca-pane-right",
		"data-axio-orca-right": "true"
	}, /* @__PURE__ */ react.default.createElement(PaneErrorBoundary, {
		boundaryId: "right-pane",
		title: "Right workspace pane error",
		resetKey: `${effectiveRightMode}:${primaryTask?.taskId ?? ""}:${secondTask?.taskId ?? ""}`
	}, effectiveRightMode === "worker" && primaryTask ? /* @__PURE__ */ react.default.createElement(react.default.Fragment, null, /* @__PURE__ */ react.default.createElement("div", { className: "ax-orca-split-half" }, /* @__PURE__ */ react.default.createElement(WorkerSplitPane, {
		task: primaryTask,
		goal: currentGoal,
		exchanges,
		replaySeq,
		commands,
		stoppable,
		onCommand: runCommand,
		busy,
		onRefresh: () => {
			orchestration.refresh();
		},
		showFooterReply: !secondTask,
		headerActions: /* @__PURE__ */ react.default.createElement("div", { style: {
			display: "inline-flex",
			alignItems: "center",
			gap: 3
		} }, /* @__PURE__ */ react.default.createElement("button", {
			type: "button",
			className: "ax-orca-tab",
			onClick: () => setRightMode("graph"),
			title: "Switch to Live Topology Graph"
		}, /* @__PURE__ */ react.default.createElement(GraphIcon, { size: 12 }), /* @__PURE__ */ react.default.createElement("span", null, "Graph")), /* @__PURE__ */ react.default.createElement("button", {
			type: "button",
			className: "ax-orca-tab",
			onClick: () => setRightMode("worktrees"),
			title: "Switch to Worktrees & Diff"
		}, /* @__PURE__ */ react.default.createElement(DiffIcon, { size: 12 }), /* @__PURE__ */ react.default.createElement("span", null, "Diff")), tasks.length >= 2 ? /* @__PURE__ */ react.default.createElement("button", {
			type: "button",
			className: "ax-orca-tab",
			"data-active": layoutMode === "dual" ? "true" : void 0,
			onClick: () => setLayoutMode((m) => m === "dual" ? "split" : "dual"),
			title: "Toggle stacked dual-worker panes"
		}, "⊞") : null)
	})), secondTask ? /* @__PURE__ */ react.default.createElement("div", { className: "ax-orca-split-half" }, /* @__PURE__ */ react.default.createElement(WorkerSplitPane, {
		task: secondTask,
		goal: currentGoal,
		exchanges,
		replaySeq,
		commands,
		stoppable,
		onCommand: runCommand,
		busy,
		onRefresh: () => {
			orchestration.refresh();
		},
		headerActions: tasks.length > 2 ? /* @__PURE__ */ react.default.createElement("select", {
			value: secondTask.taskId,
			onChange: (e) => setSecondaryTaskId(e.target.value),
			style: {
				height: 22,
				borderRadius: 5,
				border: "1px solid rgba(255,255,255,0.12)",
				background: "transparent",
				color: "inherit",
				fontSize: 11
			}
		}, tasks.filter((t) => t.taskId !== primaryTask.taskId).map((t) => /* @__PURE__ */ react.default.createElement("option", {
			key: t.taskId,
			value: t.taskId,
			style: { background: "#161617" }
		}, t.name ?? t.taskId))) : null
	})) : null) : /* @__PURE__ */ react.default.createElement("div", { style: {
		display: "flex",
		flexDirection: "column",
		height: "100%",
		minHeight: 0
	} }, /* @__PURE__ */ react.default.createElement("div", { className: "ax-orca-tabstrip" }, /* @__PURE__ */ react.default.createElement("div", { className: "ax-orca-tabs" }, primaryTask ? /* @__PURE__ */ react.default.createElement("button", {
		type: "button",
		className: "ax-orca-tab",
		"data-active": effectiveRightMode === "worker" ? "true" : void 0,
		onClick: () => setRightMode("worker")
	}, /* @__PURE__ */ react.default.createElement("span", null, primaryTask.name ?? "Worker")) : null, /* @__PURE__ */ react.default.createElement("button", {
		type: "button",
		className: "ax-orca-tab",
		"data-active": effectiveRightMode === "graph" ? "true" : void 0,
		onClick: () => setRightMode("graph")
	}, /* @__PURE__ */ react.default.createElement(GraphIcon, { size: 12 }), /* @__PURE__ */ react.default.createElement("span", null, "Graph")), /* @__PURE__ */ react.default.createElement("button", {
		type: "button",
		className: "ax-orca-tab",
		"data-active": effectiveRightMode === "swarm" ? "true" : void 0,
		onClick: () => setRightMode("swarm")
	}, /* @__PURE__ */ react.default.createElement(SwarmIcon, { size: 12 }), /* @__PURE__ */ react.default.createElement("span", null, `Swarm (${exchanges.length})`)), /* @__PURE__ */ react.default.createElement("button", {
		type: "button",
		className: "ax-orca-tab",
		"data-active": effectiveRightMode === "worktrees" ? "true" : void 0,
		onClick: () => setRightMode("worktrees")
	}, /* @__PURE__ */ react.default.createElement(WorktreeIcon, { size: 12 }), /* @__PURE__ */ react.default.createElement("span", null, "Worktrees"))), openRightTab ? /* @__PURE__ */ react.default.createElement("button", {
		type: "button",
		className: "ax-btn ax-btn-sm ax-btn-ghost",
		onClick: () => openRightTab("axio-graph"),
		title: "Also dock in right sidebar"
	}, "Dock ↗") : null), effectiveRightMode === "graph" ? /* @__PURE__ */ react.default.createElement("div", { style: {
		display: "flex",
		flexDirection: "column",
		flex: "1 1 auto",
		minHeight: 0
	} }, /* @__PURE__ */ react.default.createElement(TopologyFlow, {
		goal: currentGoal,
		project: activeWorkspace,
		catalog,
		executors,
		exchanges,
		selectedNodeId: selectedGraphTarget?.id ?? null,
		onSelectNode: (target) => {
			setSelectedGraphTarget(target);
			if (target.task?.taskId) {
				setSelectedTaskId(target.task.taskId);
				setRightMode("worker");
			}
		},
		direction,
		viewportKey: `orca:${activeKey}:${effectiveRightMode}:${layoutMode}`,
		onToggleDirection: () => setDirection((d) => d === "TB" ? "LR" : "TB")
	}), /* @__PURE__ */ react.default.createElement(TimeTravelScrubber, {
		headSeq,
		replaySeq,
		onSeek: (seq) => {
			orchestration.seek(seq);
		}
	})) : null, effectiveRightMode === "swarm" ? /* @__PURE__ */ react.default.createElement(SwarmBoardPane, {
		goalId: currentGoal?.goalId ?? null,
		exchanges,
		onPosted: () => {
			orchestration.refresh();
		}
	}) : null, effectiveRightMode === "worktrees" ? /* @__PURE__ */ react.default.createElement(WorktreesPane, {
		goal: currentGoal,
		commands,
		onCommand: runCommand,
		busy
	}) : null)))), /* @__PURE__ */ react.default.createElement(TelemetryFooter, {
		hasError: Boolean(snapError),
		activeCount,
		catalog,
		totalTokensUsed,
		replaySeq,
		headSeq,
		onRefresh: () => {
			orchestration.refresh();
		}
	}));
}
//#endregion
//#region extensions/axioren-orchestrator/src/client/components/ProjectGraphStudio.tsx
function ProjectGraphStudio({ openProjectChat, openRightTab }) {
	return /* @__PURE__ */ react.default.createElement(OrcaWorkspaceIde, {
		openProjectChat,
		openRightTab
	});
}
//#endregion
//#region extensions/axioren-orchestrator/src/client/components/RadialQuickMenu.tsx
const RADIUS_OUTER = 98;
const RADIUS_INNER = 39;
const CENTER = 110;
const VIEW_SIZE = 220;
function polar(cx, cy, r, deg) {
	const rad = (deg - 90) * Math.PI / 180;
	return {
		x: cx + r * Math.cos(rad),
		y: cy + r * Math.sin(rad)
	};
}
function wedgePath(idx, total, rInner, rOuter) {
	const span = 360 / total;
	const startDeg = idx * span - span / 2 + 1.2;
	const endDeg = idx * span + span / 2 - 1.2;
	const p1 = polar(CENTER, CENTER, rOuter, startDeg);
	const p2 = polar(CENTER, CENTER, rOuter, endDeg);
	const p3 = polar(CENTER, CENTER, rInner, endDeg);
	const p4 = polar(CENTER, CENTER, rInner, startDeg);
	const large = span > 180 ? 1 : 0;
	return [
		`M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
		`A ${rOuter} ${rOuter} 0 ${large} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
		`L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
		`A ${rInner} ${rInner} 0 ${large} 0 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
		"Z"
	].join(" ");
}
function outerRimArcPath(idx, total, r) {
	const span = 360 / total;
	const startDeg = idx * span - span / 2 + 2;
	const endDeg = idx * span + span / 2 - 2;
	const p1 = polar(CENTER, CENTER, r, startDeg);
	const p2 = polar(CENTER, CENTER, r, endDeg);
	return `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)} A ${r} ${r} 0 0 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
}
function shouldSuppressRadialMenu(target, shiftKey) {
	if (shiftKey) return false;
	if (!(target instanceof HTMLElement)) return false;
	if (target.closest("input, textarea, select, [contenteditable=\"true\"], .ax-popover, .ax-flow-node")) return true;
	const sel = typeof window !== "undefined" ? window.getSelection?.()?.toString() : "";
	return Boolean(sel && sel.trim().length > 0);
}
/**
* Circular 5-wedge Quick-Action Radial Menu (`shell.overlay`):
* Opens at cursor on right-click outside editable inputs (or Shift+Right-Click anywhere),
* giving 1-click access to Workspace Files, Live Graph, Worktree Diff, Terminal, and AXIOREN Studio.
*/
function RadialQuickMenu({ openRightTab, openGraphTab, toggleStudioPanel }) {
	const [pos, setPos] = (0, react.useState)(null);
	const [hoveredIdx, setHoveredIdx] = (0, react.useState)(0);
	(0, react.useEffect)(() => {
		ensureAxioStyles();
	}, []);
	(0, react.useEffect)(() => {
		if (typeof window === "undefined") return void 0;
		const onContextMenu = (e) => {
			if (shouldSuppressRadialMenu(e.target, e.shiftKey)) return;
			e.preventDefault();
			const pad = 128;
			const vw = window.innerWidth || 1280;
			const vh = window.innerHeight || 800;
			const x = Math.max(pad, Math.min(vw - pad, e.clientX));
			const y = Math.max(pad, Math.min(vh - pad, e.clientY));
			setHoveredIdx(0);
			setPos({
				x,
				y
			});
		};
		const onKeyDown = (e) => {
			if (e.key === "Escape") setPos(null);
		};
		window.addEventListener("contextmenu", onContextMenu);
		window.addEventListener("keydown", onKeyDown);
		return () => {
			window.removeEventListener("contextmenu", onContextMenu);
			window.removeEventListener("keydown", onKeyDown);
		};
	}, []);
	if (!pos || typeof document === "undefined" || !document.body) return null;
	const items = [
		{
			id: "files",
			label: "Open workspace files",
			icon: /* @__PURE__ */ react.default.createElement(RepoIcon, { size: 18 }),
			onSelect: () => {
				openRightTab?.("files");
			}
		},
		{
			id: "graph",
			label: "Open Topology Graph",
			icon: /* @__PURE__ */ react.default.createElement(GlobeIcon, { size: 18 }),
			onSelect: () => {
				requestRightSubTab("graph");
				openGraphTab?.();
			}
		},
		{
			id: "diff",
			label: "Open Worktrees & Diff",
			icon: /* @__PURE__ */ react.default.createElement(DiffBoxIcon, { size: 18 }),
			onSelect: () => {
				requestRightSubTab("worktrees");
				openGraphTab?.();
			}
		},
		{
			id: "terminal",
			label: "Open terminal",
			icon: /* @__PURE__ */ react.default.createElement(TerminalBoxIcon, { size: 18 }),
			onSelect: () => {
				openRightTab?.("terminal");
			}
		},
		{
			id: "studio",
			label: "Open Swarm Board",
			icon: /* @__PURE__ */ react.default.createElement(SwarmBubbleIcon, { size: 18 }),
			onSelect: () => {
				toggleStudioPanel?.();
			}
		}
	];
	const activeItem = items[hoveredIdx] ?? items[0];
	return react_dom.createPortal(/* @__PURE__ */ react.default.createElement("div", {
		className: "ax-radial-backdrop",
		"data-axio-radial-menu": "true",
		onMouseDown: (e) => {
			if (e.target === e.currentTarget) setPos(null);
		},
		onContextMenu: (e) => {
			e.preventDefault();
			setPos(null);
		}
	}, /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-radial-ring",
		style: {
			left: pos.x - CENTER,
			top: pos.y - CENTER
		}
	}, /* @__PURE__ */ react.default.createElement("svg", {
		width: VIEW_SIZE,
		height: VIEW_SIZE,
		viewBox: `0 0 ${VIEW_SIZE} ${VIEW_SIZE}`,
		className: "ax-radial-svg"
	}, /* @__PURE__ */ react.default.createElement("circle", {
		cx: CENTER,
		cy: CENTER,
		r: 106,
		className: "ax-radial-outer-bg"
	}), items.map((item, idx) => {
		const active = idx === hoveredIdx;
		const iconPt = polar(CENTER, CENTER, 137 / 2, idx * (360 / items.length));
		return /* @__PURE__ */ react.default.createElement("g", {
			key: item.id,
			"data-axio-radial-wedge": item.id,
			"data-active": active ? "true" : void 0,
			className: "ax-radial-wedge",
			onMouseEnter: () => setHoveredIdx(idx),
			onClick: () => {
				setPos(null);
				item.onSelect();
			}
		}, /* @__PURE__ */ react.default.createElement("path", {
			d: wedgePath(idx, items.length, RADIUS_INNER, RADIUS_OUTER),
			className: "ax-radial-slice"
		}), active ? /* @__PURE__ */ react.default.createElement("path", {
			d: outerRimArcPath(idx, items.length, 102),
			className: "ax-radial-rim"
		}) : null, /* @__PURE__ */ react.default.createElement("foreignObject", {
			x: iconPt.x - 12,
			y: iconPt.y - 12,
			width: 24,
			height: 24,
			style: { pointerEvents: "none" }
		}, /* @__PURE__ */ react.default.createElement("div", { className: "ax-radial-icon" }, item.icon)));
	}), /* @__PURE__ */ react.default.createElement("circle", {
		cx: CENTER,
		cy: CENTER,
		r: 33,
		className: "ax-radial-hub",
		onClick: () => setPos(null)
	}), /* @__PURE__ */ react.default.createElement("circle", {
		cx: CENTER,
		cy: CENTER,
		r: 3,
		className: "ax-radial-hub-dot",
		style: { pointerEvents: "none" }
	})), /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-radial-label",
		"data-axio-radial-label": "true"
	}, activeItem.label))), document.body);
}
//#endregion
//#region extensions/axioren-orchestrator/src/client/index.tsx
const __v4 = {
	AxSidebarMark,
	AxSidebarName,
	AxElementMark,
	AxElementWordmark,
	OrchestrateToolbarControls,
	ActiveMissionStrip,
	HeaderMissionPill,
	HeaderModeSwitcher,
	OrchestratePlaceholder,
	OrchestrateWorkspacePanel,
	RightSidebarGraphTab,
	ProjectGraphStudio,
	OrcaWorkspaceIde,
	WorkspaceStatusStrip,
	TopologyFlow,
	buildMissionFlowGraph,
	buildLiveRepoFlowGraph,
	TimeTravelScrubber,
	SwarmBoardPane,
	WorktreesPane,
	NodeInspectorPane,
	TaskWorktreeSection,
	PermissionsPopoverBody,
	ProvidersPopoverBody,
	RadialQuickMenu,
	sessionModeStore,
	setSessionOrchestrate,
	orchestration,
	dispatchGoalFromSession,
	discardTaskWorktree
};
const inject = ["slots", "layout"];
function AxSidebarMark() {
	return /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-brand-hex",
		"data-axio-sidebar-mark": "true",
		"aria-hidden": "true"
	}, /* @__PURE__ */ react.default.createElement(AxCrystalIcon, { size: 24 }));
}
function AxSidebarName() {
	return /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-brand-word",
		"data-axio-sidebar-name": "true"
	}, "AXIOREN", /* @__PURE__ */ react.default.createElement("sup", { className: "ax-brand-idx" }, "08"));
}
function AxElementMark() {
	return /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-element-tile",
		"data-axio-element-mark": "true",
		"aria-hidden": "true"
	}, /* @__PURE__ */ react.default.createElement("span", { className: "ax-el-num" }, "08"), /* @__PURE__ */ react.default.createElement("span", { className: "ax-el-valence" }), /* @__PURE__ */ react.default.createElement("span", { className: "ax-el-sym" }, "Ax"), /* @__PURE__ */ react.default.createElement("span", { className: "ax-el-mass" }, "8.04"));
}
function AxElementWordmark() {
	return /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-element-wordmark",
		"data-axio-element-wordmark": "true"
	}, /* @__PURE__ */ react.default.createElement("span", { className: "ax-element-title" }, "AXIOREN"));
}
function SessionGraphHeaderAction({ openGraphTab, onNewSession, sessionId }) {
	return /* @__PURE__ */ react.default.createElement("div", { style: {
		display: "inline-flex",
		alignItems: "center",
		gap: 6
	} }, /* @__PURE__ */ react.default.createElement(HeaderModeSwitcher, {
		sessionId,
		onNewSession,
		openGraphTab
	}), /* @__PURE__ */ react.default.createElement(HeaderMissionPill, {
		sessionId,
		openGraphTab
	}), /* @__PURE__ */ react.default.createElement("button", {
		type: "button",
		className: "ax-btn ax-btn-sm ax-btn-ghost",
		title: "Open AXIOREN Inspector (Topology Graph, Swarm Board & Worktree Diff)",
		"data-axio-open-graph": "true",
		onClick: () => openGraphTab?.(sessionId)
	}, "Inspector"));
}
function WorkspaceStatusStrip({ wide = true, onOpenInspector }) {
	const snapshot = useStoreValue(orchestration, (s) => s);
	const catalog = useModelsCatalog();
	const [open, setOpen] = (0, react.useState)(false);
	const [commands, setCommands] = (0, react.useState)(() => /* @__PURE__ */ new Set());
	const [busy, setBusy] = (0, react.useState)(false);
	const anchorRef = (0, react.useRef)(null);
	(0, react.useEffect)(() => {
		orchestration.start();
		return () => orchestration.stop();
	}, []);
	(0, react.useEffect)(() => {
		if (!open) return void 0;
		let active = true;
		commandApi.surface().then((res) => {
			if (active && res.available) setCommands(new Set(res.commands));
		});
		return () => {
			active = false;
		};
	}, [open, snapshot.headSeq]);
	const runCommand = (0, react.useCallback)(async (cmd, payload) => {
		setBusy(true);
		try {
			await commandApi.send(cmd, payload);
			await orchestration.refresh();
		} finally {
			setBusy(false);
		}
	}, []);
	const activeCount = (((snapshot.data?.views?.board?.goals ?? []).at(-1) ?? null)?.tasks ?? []).filter((t) => t.status === "running" || t.status === "verifying").length;
	const summary = snapshot.data?.views?.board?.summary;
	const blockedCount = summary?.blocked ?? 0;
	const failedCount = summary?.failed ?? 0;
	const needsAttention = blockedCount + failedCount;
	const attentionLabel = blockedCount > 0 && failedCount > 0 ? `${blockedCount} blocked · ${failedCount} failed` : blockedCount > 0 ? `${blockedCount} blocked` : `${failedCount} failed`;
	const anyActive = (summary?.active ?? 0) > 0 || activeCount > 0;
	const state = snapshot.error ? "disconnected" : !snapshot.ok ? "connecting" : anyActive ? `${Math.max(activeCount, summary?.active ?? 0)} active` : needsAttention > 0 ? attentionLabel : "ready";
	const dotKind = snapshot.error ? "error" : anyActive ? "ongoing" : needsAttention > 0 ? "warning" : "done";
	const byoa = catalog.byoaAgents ?? [];
	const readyCli = byoa.filter((a) => a.available).length;
	const taskCount = summary?.tasks ?? 0;
	const trailingText = catalog.loaded && byoa.length > 0 ? `${readyCli}/${byoa.length} CLI` : `${taskCount} tasks`;
	return /* @__PURE__ */ react.default.createElement(react.default.Fragment, null, /* @__PURE__ */ react.default.createElement("button", {
		ref: anchorRef,
		type: "button",
		className: "ax-status-strip",
		"data-axio-status-strip": "true",
		"data-compact": wide === false ? "true" : void 0,
		"data-active": open ? "true" : void 0,
		onClick: () => setOpen((v) => !v),
		"aria-label": `AXIOREN Engines (${state})`,
		title: `AXIOREN · ${state} · ${taskCount} total task${taskCount === 1 ? "" : "s"} (click for Providers & CLI Engines)`
	}, wide === false ? /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-status-mini",
		"data-axio-status-mini": "true",
		"aria-hidden": "true"
	}, /* @__PURE__ */ react.default.createElement(OrchestrateIcon, { size: 14 }), /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-status-mini-dot",
		"data-kind": dotKind
	})) : /* @__PURE__ */ react.default.createElement(react.default.Fragment, null, /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-dot",
		"data-kind": dotKind,
		"aria-hidden": "true"
	}), /* @__PURE__ */ react.default.createElement("span", { className: "ax-status-label" }, `AXIOREN · ${state}`), /* @__PURE__ */ react.default.createElement("span", { className: "ax-caption ax-status-count" }, trailingText))), /* @__PURE__ */ react.default.createElement(PortalPopover, {
		open,
		anchorRef,
		onClose: () => setOpen(false),
		prefer: "top-start",
		width: 360
	}, /* @__PURE__ */ react.default.createElement("div", { className: "ax-pop-head" }, /* @__PURE__ */ react.default.createElement("span", { className: "ax-pop-title" }, "Engines & CLI Providers"), onOpenInspector ? /* @__PURE__ */ react.default.createElement(AxButton, {
		label: "Open Inspector",
		size: "sm",
		onClick: () => {
			setOpen(false);
			onOpenInspector();
		}
	}) : null), /* @__PURE__ */ react.default.createElement(ProvidersPopoverBody, {
		catalog,
		data: snapshot.data,
		commands,
		onCommand: runCommand,
		busy
	})));
}
/** The main panel id shared by the sidebar.panellist entry and the synced ui-sidebar navigation row. */
const AXIO_WORKSPACE_PANEL_ID = "axio-workspace";
/** The sidebar's AXIOREN Orchestrate entry icon; the sidebar owns the button, label, and selected state around it. */
function AxWorkspacePanelIcon({ size }) {
	return /* @__PURE__ */ react.default.createElement(OrchestrateIcon, { size });
}
/**
* AXIOREN Orchestrate main panel (`main` slot, key `axio-workspace` — G5/D2):
* the synced ui-sidebar navigation row (`panelId: 'axio-workspace'`) opens it
* through `layout.selectPanel`. The body reuses the composer's Orchestrate
* components over the session-mode and orchestration stores; the latest
* Orchestrate-ON session carries the mission strip.
*/
function OrchestrateWorkspacePanel({ useSessions, openGraphTab, onNewSession, onOpenSession }) {
	(0, react.useEffect)(() => {
		ensureAxioStyles();
		orchestration.start();
		return () => orchestration.stop();
	}, []);
	const mode = useStoreValue(sessionModeStore, (s) => s);
	const snapshot = useStoreValue(orchestration, (s) => s);
	const onSessions = Object.keys(mode.orchestrateBySession).filter((id) => mode.orchestrateBySession[id]);
	const sessionId = onSessions.at(-1) ?? null;
	const missionActive = sessionId !== null && Boolean(mode.submittingBySession[sessionId] || (mode.planBySession[sessionId]?.parts?.length ?? 0) > 0 || mode.inlineErrorBySession[sessionId]);
	const summary = snapshot.data?.views?.board?.summary;
	const recentGoals = (snapshot.data?.views?.board?.goals ?? []).slice(-8).reverse();
	const status = snapshot.error ? "engines disconnected" : !snapshot.ok ? "connecting to engines…" : `${summary?.active ?? 0} active · ${summary?.tasks ?? 0} tasks total`;
	return /* @__PURE__ */ react.default.createElement("div", {
		className: "ax-orchestrate-panel",
		"data-axio-panel": "axio-workspace",
		"data-axio-workspace": "true"
	}, /* @__PURE__ */ react.default.createElement("header", { className: "ax-orchestrate-head" }, /* @__PURE__ */ react.default.createElement("span", {
		className: "ax-orchestrate-glyph",
		"aria-hidden": "true"
	}, /* @__PURE__ */ react.default.createElement(OrchestrateIcon, { size: 18 })), /* @__PURE__ */ react.default.createElement("div", { className: "ax-orchestrate-headtext" }, /* @__PURE__ */ react.default.createElement("h2", { className: "ax-orchestrate-title" }, "AXIOREN Orchestrate"), /* @__PURE__ */ react.default.createElement("span", { className: "ax-caption" }, status)), /* @__PURE__ */ react.default.createElement(AxButton, {
		label: "New session",
		size: "sm",
		variant: "primary",
		onClick: () => onNewSession?.()
	}), /* @__PURE__ */ react.default.createElement(AxButton, {
		label: "Open Inspector",
		size: "sm",
		onClick: () => openGraphTab?.(sessionId ?? void 0)
	})), /* @__PURE__ */ react.default.createElement("div", { className: "ax-orchestrate-body" }, sessionId !== null && missionActive ? /* @__PURE__ */ react.default.createElement(ActiveMissionStrip, {
		sessionId,
		useSessions,
		openGraphTab
	}) : recentGoals.length > 0 ? null : /* @__PURE__ */ react.default.createElement("div", { className: "ax-empty" }, /* @__PURE__ */ react.default.createElement("h3", null, "No active mission"), /* @__PURE__ */ react.default.createElement("p", null, onSessions.length > 0 ? "Orchestrate is on for the latest session — describe what to orchestrate in the composer and press Enter to dispatch." : "Turn on Orchestrate in the composer (Direct | Swarm switcher), then describe a goal to run it across models and isolated worktrees.")), recentGoals.length > 0 ? /* @__PURE__ */ react.default.createElement("section", {
		"aria-label": "Recent missions",
		className: "ax-orchestrate-recent"
	}, /* @__PURE__ */ react.default.createElement("h3", { className: "ax-caption" }, "Recent missions"), recentGoals.map((goal) => {
		const tasks = goal.tasks ?? [];
		const done = tasks.filter((t) => t.status === "done").length;
		const lead = tasks.find((t) => t.status === "running" || t.status === "verifying") ?? tasks.find((t) => t.status !== "done") ?? tasks[0];
		const { sessionId: missionSession } = goal;
		return /* @__PURE__ */ react.default.createElement("button", {
			key: goal.goalId,
			type: "button",
			className: "ax-dock-worker-row",
			disabled: !missionSession,
			title: missionSession ? "Open this mission in its session" : "This mission was not started from a session",
			onClick: () => {
				if (missionSession) onOpenSession?.(missionSession);
			}
		}, /* @__PURE__ */ react.default.createElement("span", { className: "ax-orchestrate-recent-title" }, /* @__PURE__ */ react.default.createElement("span", {
			className: "ax-dot",
			"data-kind": DOT_KIND[lead?.status ?? ""] ?? "idle",
			"aria-hidden": "true"
		}), /* @__PURE__ */ react.default.createElement("span", null, goal.text ?? goal.goalId)), /* @__PURE__ */ react.default.createElement("span", { className: "ax-caption" }, `${done}/${tasks.length} done`));
	})) : null));
}
/** The conversation the shell has open or will restore at boot: ui-workspace persists its selection here. */
function selectedSessionId() {
	if (typeof localStorage === "undefined") return null;
	try {
		const saved = JSON.parse(localStorage.getItem("dsh.sessions.current") ?? "null");
		return typeof saved?.sessionId === "string" ? saved.sessionId : null;
	} catch {
		return null;
	}
}
function apply(ctx) {
	ensureAxioStyles();
	if (typeof document !== "undefined") ctx.effect(() => {
		const prevTitle = document.title;
		document.title = "AXIOREN";
		return () => {
			if (document.title === "AXIOREN" && prevTitle) document.title = prevTitle;
		};
	}, "axioren-orchestrator: document title");
	const layout = ctx.get("layout");
	if (layout === void 0) throw new Error("AXIOREN requires the layout service");
	const openRightTab = (tabId) => {
		try {
			const sr = ctx.get("sidebarRight");
			if (sr && typeof sr.openTab === "function") sr.openTab(tabId);
			else showToast("warn", `Open a session first to view "${tabId}" inspector`);
		} catch (error) {
			showToast("warn", `Open a session first to view "${tabId}" inspector`);
			ctx.logger?.warn?.(`AXIOREN: could not open right tab ${tabId}: ${String(error)}`);
		}
	};
	const openGraphTab = () => openRightTab("axio-graph");
	const openMissionSession = (sessionId) => {
		const uiWs = ctx.get("uiWorkspace");
		if (typeof uiWs?.openSession !== "function") return;
		setSessionOrchestrate(sessionId, true);
		uiWs.openSession(sessionId);
	};
	let besideMissionInFlight = false;
	/** Create a session beside one that has missions but no chat turns, which the shell would hand out again as new. */
	const startBesideMission = () => {
		if (besideMissionInFlight) return true;
		const current = selectedSessionId();
		const goals = orchestration.getSnapshot().data?.views?.board?.goals ?? [];
		if (current === null || !goals.some((goal) => goal.sessionId === current)) return false;
		const workspaces = ctx.get("workspaces");
		const sessions = ctx.get("sessions");
		const uiWs = ctx.get("uiWorkspace");
		const workspace = workspaces?.list.getSnapshot().items.find((item) => item.sessionIds.includes(current));
		if (!sessions || !uiWs || !workspace) return false;
		besideMissionInFlight = true;
		sessions.create({ workspaceId: workspace.workspaceId }).then((id) => uiWs.openSession(id), (error) => showToast("bad", error instanceof Error ? error.message : String(error))).finally(() => {
			besideMissionInFlight = false;
		});
		return true;
	};
	const triggerNewSession = () => {
		if (startBesideMission()) return;
		try {
			const uiWs = ctx.get("uiWorkspace");
			if (uiWs && typeof uiWs.startSession === "function") {
				uiWs.startSession(uiWs.currentId);
				return;
			}
		} catch {}
		if (typeof document !== "undefined") Array.from(document.querySelectorAll("button")).find((b) => /New Session/i.test(b.textContent ?? ""))?.click();
	};
	const toggleStudioPanel = () => {
		requestRightSubTab("swarm");
		openGraphTab();
	};
	if (typeof ctx.inject === "function") ctx.inject(["conversation"], (scope) => {
		const conv = scope.conversation;
		if (!conv || typeof conv.registerSubmitInterceptor !== "function") return;
		ctx.effect(() => conv.registerSubmitInterceptor((async ({ sessionId, text }) => {
			if (!sessionModeStore.getSnapshot().orchestrateBySession[sessionId]) return void 0;
			const res = await dispatchGoalFromSession({
				sessionId,
				text,
				openGraphTab
			});
			if (res.ok) return { kind: "success" };
			return {
				kind: "error",
				text: res.error
			};
		})), "axioren-orchestrator: single-composer orchestrate interceptor");
	});
	ctx.slots.inject("sidebar.footer.action", () => ctx.slots.register({
		name: "sidebar.footer.action",
		id: "axio-workspace-status",
		order: 50,
		inject: () => ({ onOpenInspector: openGraphTab })
	}, WorkspaceStatusStrip));
	ctx.slots.inject("main", () => ctx.slots.register({
		name: "main",
		key: AXIO_WORKSPACE_PANEL_ID,
		inject: () => ({
			openGraphTab,
			onNewSession: triggerNewSession,
			onOpenSession: openMissionSession
		})
	}, OrchestrateWorkspacePanel));
	ctx.slots.inject("sidebar.panellist", () => ctx.slots.register({
		name: "sidebar.panellist",
		id: AXIO_WORKSPACE_PANEL_ID,
		order: -100,
		label: "AXIOREN Orchestrate"
	}, AxWorkspacePanelIcon));
	if (selectedSessionId() === null) ctx.effect(() => {
		let attempts = 0;
		const info = layout.panelInfo;
		const timer = setInterval(() => {
			attempts += 1;
			layout.selectPanel(AXIO_WORKSPACE_PANEL_ID);
			if ((info === void 0 ? void 0 : info.getSnapshot().activePanelId) === AXIO_WORKSPACE_PANEL_ID || attempts >= 25) clearInterval(timer);
		}, 200);
		return () => clearInterval(timer);
	}, "axioren-orchestrator: auto-open workspace");
	ctx.slots.inject("conversation.input.left", () => ctx.slots.register({
		name: "conversation.input.left",
		id: "axio-orchestrate-controls",
		order: 20,
		inject: () => ({ openGraphTab })
	}, OrchestrateToolbarControls));
	ctx.slots.inject("conversation.input.dock", () => ctx.slots.register({
		name: "conversation.input.dock",
		id: "axio-active-mission-strip",
		order: 10,
		inject: () => ({ openGraphTab })
	}, ActiveMissionStrip));
	ctx.slots.inject("conversation.input.placeholder", () => ctx.slots.register({
		name: "conversation.input.placeholder",
		id: "axio-orchestrate-placeholder",
		priority: 50,
		select: (owner) => owner?.sessionId ?? null
	}, OrchestratePlaceholder));
	ctx.slots.inject("conversation.session.header.actions", () => ctx.slots.register({
		name: "conversation.session.header.actions",
		id: "axio-header-graph",
		order: 20,
		inject: () => ({
			openGraphTab,
			onNewSession: triggerNewSession
		})
	}, SessionGraphHeaderAction));
	ctx.slots.inject("sidebar.brand.mark", () => ctx.slots.register({
		name: "sidebar.brand.mark",
		id: "axio-sidebar-mark",
		priority: -10
	}, AxSidebarMark));
	ctx.slots.inject("sidebar.brand.name", () => ctx.slots.register({
		name: "sidebar.brand.name",
		id: "axio-sidebar-name",
		priority: -10
	}, AxSidebarName));
	ctx.slots.inject("conversation.hero.brand.mark", () => ctx.slots.register({
		name: "conversation.hero.brand.mark",
		id: "axio-element-mark",
		priority: -10
	}, AxElementMark));
	ctx.slots.inject("conversation.hero.brand.name", () => ctx.slots.register({
		name: "conversation.hero.brand.name",
		id: "axio-element-name",
		priority: -10
	}, AxElementWordmark));
	ctx.slots.inject("shell.overlay", () => ctx.slots.register({
		name: "shell.overlay",
		id: "axio-toast-banner"
	}, ToastBanner));
	ctx.slots.inject("shell.overlay", () => ctx.slots.register({
		name: "shell.overlay",
		id: "axio-radial-menu",
		inject: () => ({
			openRightTab,
			openGraphTab,
			toggleStudioPanel
		})
	}, RadialQuickMenu));
	if (typeof ctx.inject === "function") ctx.inject(["sidebarRightTabs"], (scope) => {
		const srt = scope.sidebarRightTabs;
		const sEffect = scope.effect;
		const reg = () => srt.register({
			id: "axio-graph",
			kind: "axio-graph",
			priority: "extension",
			title: () => "AXIOREN Graph",
			guide: [{
				id: "axio-graph",
				order: 65,
				title: () => "AXIOREN Graph",
				description: () => "Live Leader-Worker DAG, Swarm Board & Worktree Diffs"
			}]
		});
		if (typeof sEffect === "function") sEffect(reg, "axioren-orchestrator: sidebar-right graph tab");
		else ctx.effect(reg, "axioren-orchestrator: sidebar-right graph tab");
	});
	ctx.slots.inject("sidebar.right.pane.tab", () => ctx.slots.register({
		name: "sidebar.right.pane.tab",
		key: "axio-graph"
	}, RightSidebarGraphTab));
}
//#endregion
exports.__v4 = __v4;
exports.apply = apply;
exports.inject = inject;

      return module.exports
    },
  })
})(typeof window !== 'undefined' ? window : globalThis)
