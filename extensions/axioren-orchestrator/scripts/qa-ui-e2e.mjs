#!/usr/bin/env node
/**
 * Automated Human-First UI/UX Regression QA Gate (AXIOREN v8 Unified Single Shell).
 * Launches Chromium via native CDP WebSocket (zero external Playwright dependency) and verifies:
 *   TC-UI-001 (P0): Single Unified Shell on launch (no dual-app overlay, zero duplicate nav labels)
 *   TC-UI-002 (P0): In-Page Add Workspace / Folder Picker opens cleanly on Web
 *   TC-UI-003 (P0): Single-Row Composer & [Direct | Swarm] Switcher + Swarm Config Popover at 1440x900 & 960x900
 *   TC-UI-004 (P0): Footer Engines & CLI Providers Popover (Zero UNKNOWN, Native Ready)
 *   TC-UI-005 (P0): Collapsed Sidebar Rail (Zero duplicate [A] icons, centered mini badge)
 *   TC-UI-006 (P0): Active Session + Right Sidebar TopologyFlow renders visible nodes + Swarm/Worktrees tabs
 *   TC-UI-007 (P1): Zero Runtime Console / Page / HTTP 5xx Errors across the entire pass
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import net from 'node:net'
import { spawn } from 'node:child_process'
import { discoverChromiumBinary } from '../src/verify-html-runtime.js'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function parseCliArgs(argv) {
  const out = { url: null, screenshotDir: null, timeoutMs: 70_000 }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--url') out.url = argv[++i]
    else if (a === '--screenshot-dir') out.screenshotDir = argv[++i]
    else if (a === '--timeout-ms') out.timeoutMs = Number(argv[++i]) || out.timeoutMs
  }
  return out
}

async function allocatePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer()
    srv.unref()
    srv.once('error', reject)
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address()
      const port = typeof addr === 'object' && addr ? addr.port : 0
      srv.close(() => resolve(port))
    })
  })
}

async function waitForTargetWsUrl(port, deadlineMs) {
  const start = Date.now()
  while (Date.now() - start < deadlineMs) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`)
      if (res.ok) {
        const list = await res.json()
        const target = Array.isArray(list)
          ? list.find((t) => t?.type === 'page' && typeof t.webSocketDebuggerUrl === 'string')
          : null
        if (target?.webSocketDebuggerUrl) return target.webSocketDebuggerUrl
      }
    } catch { /* retry */ }
    await sleep(150)
  }
  throw new Error(`Chromium CDP target not ready on port ${port}`)
}

class CdpSession {
  constructor(ws) {
    this.ws = ws
    this.seq = 0
    this.pending = new Map()
    this.consoleErrors = []
    this.pageErrors = []
    this.http5xx = []
    ws.addEventListener('message', (ev) => {
      let msg
      try { msg = JSON.parse(String(ev.data)) } catch { return }
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id)
        this.pending.delete(msg.id)
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)))
        else resolve(msg.result)
        return
      }
      if (msg.method === 'Runtime.exceptionThrown') {
        const d = msg.params?.exceptionDetails
        this.pageErrors.push(d?.exception?.description || d?.text || 'exceptionThrown')
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
        const args = (msg.params.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ')
        if (args) this.consoleErrors.push(args)
      } else if (msg.method === 'Network.responseReceived') {
        const status = Number(msg.params?.response?.status ?? 0)
        if (status >= 500) this.http5xx.push(`${status} ${msg.params?.response?.url ?? ''}`)
      }
    })
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++this.seq
      this.pending.set(id, { resolve, reject })
      this.ws.send(JSON.stringify({ id, method, params }))
    })
  }

  async evalJs(fnBody) {
    const wrapped = `(async () => {\n${fnBody}\n})()`
    const res = await this.send('Runtime.evaluate', {
      expression: wrapped,
      awaitPromise: true,
      returnByValue: true,
    })
    if (res?.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'JS eval failed')
    }
    return res?.result?.value
  }

  async setViewport(width, height) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    })
    await sleep(300)
  }

  async capture(filePath) {
    const res = await this.send('Page.captureScreenshot', { format: 'png' })
    fs.mkdirSync(path.dirname(filePath), { recursive: true })
    fs.writeFileSync(filePath, Buffer.from(res.data, 'base64'))
  }
}

async function runQaSuite({ url, screenshotDir, timeoutMs }) {
  const browser = discoverChromiumBinary()
  const browserBin = typeof browser === 'string' ? browser : (browser?.executablePath || browser?.path || browser?.binary)
  if (!browserBin) {
    throw new Error('Chromium/Edge/Chrome binary not found; install Chrome/Edge to run test:ui-qa')
  }
  const cdpPort = await allocatePort()
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'axio-ui-qa-v8-'))
  const proc = spawn(browserBin, [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    `--remote-debugging-port=${cdpPort}`,
    `--user-data-dir=${profileDir}`,
    '--window-size=1440,900',
    '--no-first-run',
    '--no-default-browser-check',
    url,
  ], { stdio: 'ignore', windowsHide: true })

  const results = []
  const recordCase = (id, priority, title, fn) => async () => {
    const t0 = Date.now()
    try {
      const detail = await fn()
      results.push({ id, priority, title, status: 'PASS', elapsedMs: Date.now() - t0, detail })
    } catch (err) {
      results.push({ id, priority, title, status: 'FAIL', elapsedMs: Date.now() - t0, detail: String(err?.message ?? err) })
    }
  }

  let ws = null
  try {
    const wsUrl = await waitForTargetWsUrl(cdpPort, Math.min(20_000, timeoutMs))
    ws = new WebSocket(wsUrl)
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true })
      ws.addEventListener('error', (e) => reject(new Error(e?.message || 'WS connect failed')), { once: true })
    })
    const cdp = new CdpSession(ws)
    await cdp.send('Runtime.enable')
    await cdp.send('Network.enable')
    await cdp.send('Page.enable')
    await cdp.setViewport(1440, 900)

    // A new browser profile has no open session, so the app lands on the Orchestrate panel.
    const booted = await cdp.evalJs(`
      let left = false;
      for (let i = 0; i < 60; i++) {
        const start = left ? null : Array.from(document.querySelectorAll('button')).find((b) => (b.textContent || '').trim() === 'New session');
        if (start) { start.click(); left = true; }
        if (document.querySelector('[data-axio-status-strip="true"]') && document.querySelector('[data-axio-mode-segment="true"]')) return true;
        await new Promise((r) => setTimeout(r, 200));
      }
      return false;
    `)
    if (!booted) throw new Error('AXIOREN v8 Unified Shell did not finish booting within 12s')
    // Dismiss DSH Preview Notice once its Continue button finishes countdown/enables
    await cdp.evalJs(`
      for (let i = 0; i < 30; i++) {
        const cont = Array.from(document.querySelectorAll('button')).find((b) => /^Continue$/i.test((b.textContent || '').trim()));
        if (!cont) break;
        if (!cont.disabled) {
          cont.click();
          await new Promise((r) => setTimeout(r, 250));
          break;
        }
        await new Promise((r) => setTimeout(r, 150));
      }
    `)
    await sleep(300)

    await recordCase('TC-UI-001', 'P0', 'Unified Single Shell at 1440x900 (No Overlay & Zero Duplicate Nav)', async () => {
      await cdp.setViewport(1440, 900)
      const res = await cdp.evalJs(`
        const cont = Array.from(document.querySelectorAll('button')).find((b) => /^Continue$/i.test((b.textContent || '').trim()) && !b.disabled);
        if (cont) { cont.click(); await new Promise((r) => setTimeout(r, 200)); }
        const hasOverlay = Boolean(document.querySelector('.ax-orca-shell'));
        const hasModeSeg = Boolean(document.querySelector('[data-axio-mode-segment="true"]'));
        const hasAddWs = Boolean(Array.from(document.querySelectorAll('button')).find((b) => /add workspace/i.test(b.getAttribute('aria-label') || '')));
        const hasDeadGraphBtn = Boolean(document.querySelector('[data-axio-toolbar-graph="true"]'));
        const stripText = (document.querySelector('[data-axio-status-strip="true"]')?.textContent || '').trim();
        const buttons = Array.from(document.querySelectorAll('button, [role="tab"]'))
          .filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0; })
          .map((b) => (b.textContent || '').replace(/\\s+/g, ' ').trim())
          .filter((t) => t && t.length <= 24);
        const counts = {};
        for (const t of buttons) counts[t] = (counts[t] || 0) + 1;
        const dupes = Object.entries(counts).filter(([, c]) => c >= 2);
        return {
          overflowX: document.documentElement.scrollWidth - window.innerWidth,
          hasOverlay,
          hasModeSeg,
          hasAddWs,
          hasDeadGraphBtn,
          stripText,
          dupes,
        };
      `)
      if (screenshotDir) await cdp.capture(path.join(screenshotDir, 'tc01_unified_shell.png'))
      if (res.hasOverlay) throw new Error('Legacy dual-app .ax-orca-shell overlay still mounted')
      if (!res.hasModeSeg || !res.hasAddWs) throw new Error(`Missing unified shell controls: ${JSON.stringify(res)}`)
      if (res.hasDeadGraphBtn) throw new Error('Removed dead composer Graph button still present')
      if (res.overflowX > 0) throw new Error(`Horizontal overflow ${res.overflowX}px`)
      if (res.dupes.length > 0) throw new Error(`Duplicate nav/button labels detected: ${JSON.stringify(res.dupes)}`)
      return `singleShell=true, overflow=0px, dupes=0, footer="${res.stripText}"`
    })()

    await recordCase('TC-UI-002', 'P0', 'In-Page Add Workspace / Folder Picker Opens on Web', async () => {
      await cdp.setViewport(1440, 900)
      const res = await cdp.evalJs(`
        const addBtn = Array.from(document.querySelectorAll('button')).find((b) => /add workspace/i.test(b.getAttribute('aria-label') || ''));
        if (!addBtn) return { clicked: false };
        addBtn.click();
        let dialog = null;
        for (let i = 0; i < 20; i++) {
          await new Promise((r) => setTimeout(r, 150));
          dialog = Array.from(document.querySelectorAll('[role="dialog"]'))
            .find((d) => /Select Workspace Directory/i.test(d.textContent || '')) ?? null;
          if (dialog) break;
        }
        const text = (dialog?.textContent || '').replace(/\\s+/g, ' ').trim();
        return {
          clicked: true,
          hasDialog: Boolean(dialog),
          hasBreadcrumbOrFolderUi: /Select Workspace Directory|New folder|Show hidden/i.test(text),
          snippet: text.slice(0, 140),
        };
      `)
      if (screenshotDir) await cdp.capture(path.join(screenshotDir, 'tc02_add_workspace_picker.png'))
      await cdp.evalJs(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await new Promise((r) => setTimeout(r, 250));`)
      if (!res.clicked || !res.hasDialog || !res.hasBreadcrumbOrFolderUi) {
        throw new Error(`Add Workspace in-page directory picker did not open: ${JSON.stringify(res)}`)
      }
      return `dialog=true, content="${res.snippet.slice(0, 60)}"`
    })()

    await recordCase('TC-UI-003', 'P0', 'Single-Row Composer & [Direct | Swarm] Switcher + Swarm Config', async () => {
      await cdp.setViewport(1440, 900)
      const directRes = await cdp.evalJs(`
        const directBtn = document.querySelector('[data-axio-mode-direct="true"]');
        if (directBtn) directBtn.click();
        await new Promise((r) => setTimeout(r, 200));
        const modelBtn = document.querySelector('button[aria-label*="Select model" i]');
        const mRect = modelBtn?.getBoundingClientRect();
        return {
          modeAttr: document.documentElement.dataset.axioMode || '',
          modelW: Math.round(mRect?.width ?? 0),
          modelText: (modelBtn?.textContent || '').trim(),
        };
      `)
      if (directRes.modeAttr !== 'direct' || directRes.modelW < 60) {
        throw new Error(`Direct mode ModelSelect missing/collapsed: ${JSON.stringify(directRes)}`)
      }

      const swarm1440 = await cdp.evalJs(`
        const swarmBtn = document.querySelector('[data-axio-orchestrate-toggle="true"]');
        swarmBtn?.click();
        await new Promise((r) => setTimeout(r, 300));
        const cfgBtn = document.querySelector('[data-axio-swarm-config="true"]');
        const modelBtn = document.querySelector('button[aria-label*="Select model" i]');
        const modelHidden = !modelBtn || getComputedStyle(modelBtn).display === 'none' || modelBtn.getBoundingClientRect().width === 0;
        const toolbar = document.querySelector('[data-axio-inline-toolbar="true"]');
        const btns = toolbar ? Array.from(toolbar.querySelectorAll('button')).filter((b) => b.getBoundingClientRect().width > 0) : [];
        const bandTops = [...new Set(btns.map((b) => Math.round(b.getBoundingClientRect().top / 12) * 12))];
        cfgBtn?.click();
        await new Promise((r) => setTimeout(r, 250));
        const hasLeaderTab = Boolean(Array.from(document.querySelectorAll('[role="tab"]')).find((t) => /^Leader$/i.test((t.textContent || '').trim())));
        const hasPoolTab = Boolean(Array.from(document.querySelectorAll('[role="tab"]')).find((t) => /^Pool$/i.test((t.textContent || '').trim())));
        const hasPlanBtn = Boolean(document.querySelector('[data-axio-plan-preview="true"]'));
        return {
          modeAttr: document.documentElement.dataset.axioMode || '',
          cfgText: (cfgBtn?.textContent || '').trim(),
          modelHidden,
          bandCount: bandTops.length,
          hasLeaderTab,
          hasPoolTab,
          hasPlanBtn,
        };
      `)
      if (screenshotDir) await cdp.capture(path.join(screenshotDir, 'tc03_swarm_composer_1row.png'))
      await cdp.evalJs(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await new Promise((r) => setTimeout(r, 150));`)

      if (swarm1440.modeAttr !== 'swarm' || !swarm1440.modelHidden || swarm1440.bandCount !== 1) {
        throw new Error(`Swarm single-row composer invariant violated: ${JSON.stringify(swarm1440)}`)
      }
      if (/Leader:\s*Leader/i.test(swarm1440.cfgText)) {
        throw new Error(`Duplicate label regression in Swarm config: "${swarm1440.cfgText}"`)
      }
      if (!swarm1440.hasLeaderTab || !swarm1440.hasPoolTab || !swarm1440.hasPlanBtn) {
        throw new Error(`Swarm Config popover incomplete: ${JSON.stringify(swarm1440)}`)
      }

      // Check 960x900 zero clip in Direct mode
      await cdp.setViewport(960, 900)
      const narrowRes = await cdp.evalJs(`
        document.querySelector('[data-axio-mode-direct="true"]')?.click();
        await new Promise((r) => setTimeout(r, 250));
        const settings = Array.from(document.querySelectorAll('button')).find((b) => /^Settings$/i.test((b.textContent || '').trim()))?.getBoundingClientRect();
        const modelBtn = document.querySelector('button[aria-label*="Select model" i]')?.getBoundingClientRect();
        return {
          overflowX: document.documentElement.scrollWidth - window.innerWidth,
          settingsW: Math.round(settings?.width ?? 0),
          modelW: Math.round(modelBtn?.width ?? 0),
        };
      `)
      if (narrowRes.overflowX > 0 || narrowRes.modelW < 60) {
        throw new Error(`960x900 narrow layout check failed: ${JSON.stringify(narrowRes)}`)
      }
      return `Direct="${directRes.modelText}" (${directRes.modelW}px), SwarmCfg="${swarm1440.cfgText}" (1 row, bands=1)`
    })()

    await recordCase('TC-UI-004', 'P0', 'Footer Engines & CLI Providers Popover (Zero UNKNOWN)', async () => {
      await cdp.setViewport(1440, 900)
      const res = await cdp.evalJs(`
        const strip = document.querySelector('[data-axio-status-strip="true"]');
        if (!strip) return { foundBtn: false };
        strip.click();
        let rows = [];
        for (let i = 0; i < 30; i++) {
          await new Promise((r) => setTimeout(r, 150));
          rows = Array.from(document.querySelectorAll('[data-axio-provider-row]')).map((r) => ({
            id: r.getAttribute('data-axio-provider-row'),
            text: (r.textContent || '').trim(),
          }));
          const native = rows.find((r) => r.id === 'axio-dispatcher');
          if (native && /Ready/.test(native.text)) break;
        }
        const hasUnknown = rows.some((r) => /\\bUNKNOWN\\b/i.test(r.text));
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await new Promise((r) => setTimeout(r, 150));
        return { foundBtn: true, rowCount: rows.length, hasUnknown, rows };
      `)
      if (!res.foundBtn || res.rowCount < 6) throw new Error(`Providers rows missing: ${JSON.stringify(res)}`)
      if (res.hasUnknown) throw new Error(`UNKNOWN found in Providers popover: ${JSON.stringify(res.rows)}`)
      // The product launcher keeps dsh-agent-loop offline: its worker patch runs a simulated model.
      const dispOk = res.rows.some((r) => r.id === 'axio-dispatcher' && /Ready/.test(r.text))
      if (!dispOk) throw new Error(`Native executor not Ready: ${JSON.stringify(res.rows)}`)
      return `${res.rowCount} providers verified via footer popover, 0 UNKNOWN`
    })()

    await recordCase('TC-UI-005', 'P0', 'Collapsed Sidebar Rail (Zero Duplicate [A] Icons)', async () => {
      await cdp.setViewport(1440, 900)
      const res = await cdp.evalJs(`
        const toggleBtn = document.querySelector('[data-sidebar-toggle]');
        if (!document.querySelector('[data-axio-status-mini="true"]') && toggleBtn) {
          toggleBtn.click();
          await new Promise((r) => setTimeout(r, 400));
        }
        const mini = document.querySelector('[data-axio-status-mini="true"]');
        const strip = document.querySelector('[data-axio-status-strip="true"]');
        const miniRect = mini?.getBoundingClientRect();
        const settingsBtn = Array.from(document.querySelectorAll('button')).find((b) => /settings/i.test(b.getAttribute('aria-label') || ''));
        const settingsRect = settingsBtn?.getBoundingClientRect();
        const centerDiff = miniRect && settingsRect
          ? Math.abs((miniRect.left + miniRect.width / 2) - (settingsRect.left + settingsRect.width / 2))
          : 999;
        const singleLetterABtns = Array.from(document.querySelectorAll('button, a'))
          .filter((b) => b.getBoundingClientRect().width > 0 && (b.textContent || '').trim() === 'A').length;
        return {
          hasMini: Boolean(mini),
          compactAttr: strip?.getAttribute('data-compact') === 'true',
          centerDiff: Math.round(centerDiff),
          singleLetterABtns,
        };
      `)
      if (screenshotDir) await cdp.capture(path.join(screenshotDir, 'tc05_collapsed_rail_v8.png'))
      // Expand sidebar again before next case
      await cdp.evalJs(`
        if (document.querySelector('[data-axio-status-mini="true"]')) {
          document.querySelector('[data-sidebar-toggle]')?.click();
          await new Promise((r) => setTimeout(r, 350));
        }
      `)
      if (!res.hasMini || !res.compactAttr || res.centerDiff > 4) {
        throw new Error(`Collapsed mini status alignment failed: ${JSON.stringify(res)}`)
      }
      if (res.singleLetterABtns > 1) {
        throw new Error(`Duplicate single-letter "A" controls in collapsed rail: ${res.singleLetterABtns}`)
      }
      return `miniAligned=true (diff=${res.centerDiff}px), letterA_count=${res.singleLetterABtns}`
    })()

    await recordCase('TC-UI-006', 'P0', 'Active Session + Right Inspector TopologyFlow Renders Visible Nodes', async () => {
      await cdp.setViewport(1440, 900)
      const pickOrPrep = await cdp.evalJs(`
        const isRealSession = (el) => {
          const text = (el.textContent || '').replace(/\\s+/g, ' ').trim();
          return Boolean(text) && !/^New Session$/i.test(text);
        };
        for (let i = 0; i < 8; i++) {
          const wsRows = Array.from(document.querySelectorAll('[role="treeitem"][aria-expanded="false"]'));
          if (wsRows.length) { wsRows.forEach((w) => w.click()); await new Promise((r) => setTimeout(r, 350)); }
          const realRows = Array.from(document.querySelectorAll('[data-row-key^="session:"]')).filter(isRealSession);
          const sess = realRows.find((el) => /Standalone Pomodoro/i.test(el.textContent || '')) ?? realRows[0] ?? null;
          if (sess) { sess.click(); return { found: true }; }
          await new Promise((r) => setTimeout(r, 200));
        }
        // Fresh dshHome: only "New Session" placeholder exists — connect blank session and focus Direct composer to seed a real session
        const placeholder = document.querySelector('[data-row-key^="session:"]');
        if (placeholder) {
          placeholder.click();
          await new Promise((r) => setTimeout(r, 250));
        }
        document.querySelector('[data-axio-mode-direct="true"]')?.click();
        await new Promise((r) => setTimeout(r, 150));
        let composer = null;
        for (let i = 0; i < 15; i++) {
          composer = document.querySelector('[data-composer-input][contenteditable="true"]');
          if (composer) break;
          await new Promise((r) => setTimeout(r, 150));
        }
        if (composer) {
          composer.click();
          composer.focus();
        }
        return { found: false, hasComposer: Boolean(composer) };
      `)
      if (!pickOrPrep.found && pickOrPrep.hasComposer) {
        await cdp.send('Input.insertText', { text: 'QA smoke session' })
        await sleep(150)
        const sentByBtn = await cdp.evalJs(`
          const sendBtn = document.querySelector('button[aria-label="Send message"]');
          if (sendBtn && !sendBtn.disabled) {
            sendBtn.click();
            return true;
          }
          return false;
        `)
        if (!sentByBtn) {
          await cdp.send('Input.dispatchKeyEvent', {
            type: 'keyDown',
            key: 'Enter',
            code: 'Enter',
            windowsVirtualKeyCode: 13,
            nativeVirtualKeyCode: 13,
          })
          await cdp.send('Input.dispatchKeyEvent', {
            type: 'keyUp',
            key: 'Enter',
            code: 'Enter',
            windowsVirtualKeyCode: 13,
            nativeVirtualKeyCode: 13,
          })
        }
      }
      const res = await cdp.evalJs(`
        for (let i = 0; i < 30; i++) {
          if (document.querySelector('[data-axio-open-graph="true"]')) break;
          await new Promise((r) => setTimeout(r, 200));
        }
        const inspBtn = document.querySelector('[data-axio-open-graph="true"]');
        inspBtn?.click();
        let canvas = null;
        let visibleNodes = 0;
        for (let i = 0; i < 25; i++) {
          await new Promise((r) => setTimeout(r, 200));
          canvas = document.querySelector('[data-axio-right-graph="true"] .ax-flow-wrap');
          const cRect = canvas?.getBoundingClientRect();
          const nodes = Array.from(document.querySelectorAll('[data-axio-right-graph="true"] .react-flow__node'));
          visibleNodes = nodes.filter((n) => {
            const nr = n.getBoundingClientRect();
            return cRect && nr.width > 40 && nr.height > 20 && nr.right > cRect.left && nr.left < cRect.right && nr.bottom > cRect.top && nr.top < cRect.bottom;
          }).length;
          if (visibleNodes > 0) break;
        }
        const modelBtn = document.querySelector('button[aria-label*="Select model" i]');
        const modeSwitcher = document.querySelector('[data-axio-mode-switcher="true"]');
        const swarmTab = Array.from(document.querySelectorAll('[data-axio-right-graph="true"] [role="tab"]')).find((t) => /Swarm/i.test(t.textContent || ''));
        swarmTab?.click();
        await new Promise((r) => setTimeout(r, 250));
        const swarmMounted = Boolean(document.querySelector('[data-axio-right-graph="true"] .ax-swarm-item, [data-axio-right-graph="true"] input[placeholder*="Message swarm"]'));
        const wtTab = Array.from(document.querySelectorAll('[data-axio-right-graph="true"] [role="tab"]')).find((t) => /Worktrees/i.test(t.textContent || ''));
        wtTab?.click();
        await new Promise((r) => setTimeout(r, 250));
        const wtMounted = Boolean(document.querySelector('[data-axio-right-graph="true"] .ax-diff-box, [data-axio-right-graph="true"] .ax-rail-item'));
        const graphTab = Array.from(document.querySelectorAll('[data-axio-right-graph="true"] [role="tab"]')).find((t) => /^Graph$/i.test((t.textContent || '').trim()));
        graphTab?.click();
        await new Promise((r) => setTimeout(r, 500));
        const finalCanvas = document.querySelector('[data-axio-right-graph="true"] .ax-flow-wrap');
        return {
          hasModeSwitcher: Boolean(modeSwitcher),
          modelText: (modelBtn?.textContent || '').trim(),
          visibleNodes,
          swarmMounted,
          wtMounted,
          canvasW: Math.round(finalCanvas?.getBoundingClientRect().width ?? 0),
          canvasH: Math.round(finalCanvas?.getBoundingClientRect().height ?? 0),
        };
      `)
      if (screenshotDir) await cdp.capture(path.join(screenshotDir, 'tc06_right_inspector_graph.png'))
      if (!res.hasModeSwitcher || res.visibleNodes < 1 || !res.swarmMounted || !res.wtMounted) {
        throw new Error(`Right Inspector / TopologyFlow failed: ${JSON.stringify(res)}`)
      }
      return `visibleNodes=${res.visibleNodes} (${res.canvasW}x${res.canvasH}), Swarm/Worktrees OK, Model="${res.modelText}"`
    })()

    await recordCase('TC-UI-007', 'P1', 'Zero Runtime Console/Page/5xx Errors', async () => {
      if (cdp.consoleErrors.length > 0 || cdp.pageErrors.length > 0 || cdp.http5xx.length > 0) {
        throw new Error(JSON.stringify({
          consoleErrors: cdp.consoleErrors,
          pageErrors: cdp.pageErrors,
          http5xx: cdp.http5xx,
        }))
      }
      return 'console=0, pageErrors=0, http5xx=0'
    })()

    const failed = results.filter((r) => r.status === 'FAIL').length
    return { ok: failed === 0, total: results.length, passed: results.length - failed, failed, url, cases: results }
  } finally {
    try { ws?.close() } catch { /* ignore */ }
    try { proc.kill() } catch { /* ignore */ }
    try { fs.rmSync(profileDir, { recursive: true, force: true }) } catch { /* ignore */ }
  }
}

const args = parseCliArgs(process.argv.slice(2))
if (!args.url) {
  console.error('Usage: node scripts/qa-ui-e2e.mjs --url "http://127.0.0.1:<port>/?token=<tok>" [--screenshot-dir "<dir>"]')
  process.exit(2)
}

runQaSuite(args)
  .then((summary) => {
    console.log(JSON.stringify(summary, null, 2))
    process.exit(summary.ok ? 0 : 1)
  })
  .catch((err) => {
    console.error(err?.stack ?? String(err))
    process.exit(1)
  })
