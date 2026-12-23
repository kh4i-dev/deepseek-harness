// index.js — axioren-orchestrator host plugin (out-of-tree cordis, KHÔNG sửa core DSH).
//
// The plugin is a thin Cordis wrapper over `createBridgeCore` (src/core.js —
// the single source of the bridge boot sequence, shared with the standalone
// runner used by the P6 product entry). Host-specific glue lives here: journal
// broadcast onto the Cordis event system, the same-origin `/axio-bridge/*`
// route on the host webServer (Peer auth), host LLM catalog + workspace
// registry adapters, and the web origin used by the Origin fence.
//
// Config contract (env): see src/core.js header. AXIO_ORCHESTRATOR=0 keeps the
// plugin inert (Mode 1 direct agent only).

import { createBridgeCore, BridgeConfigError } from './core.js'

export const name = 'axioren-orchestrator'

export const inject = []

export function apply(ctx) {
  const env = process.env
  if (env.AXIO_ORCHESTRATOR === '0') {
    ctx.logger?.info?.('axioren-orchestrator: AXIO_ORCHESTRATOR=0 — chạy thuần Mode 1 Agent')
    return
  }
  let core
  try {
    core = createBridgeCore({
      env,
      log: (...a) => { try { ctx.logger?.info?.(`[axioren-orchestrator] ${a.join(' ')}`) } catch { /* im */ } },
      warn: (message) => { try { ctx.logger?.warn?.(`[axioren-orchestrator] ${message}`) } catch { /* im */ } },
      onJournalEvent: (event) => { try { ctx.emit('axio:journal-event', event) } catch { /* observer hỏng không chặn journal */ } },
      getWebOrigin: () => {
        try { return ctx.get('webServer')?.getOrigin?.() ?? null } catch { return null }
      },
      listHostLlmCatalog: async () => {
        try {
          const llm = ctx.get('llm')
          if (!llm || typeof llm.listProviders !== 'function' || typeof llm.listModels !== 'function') {
            return { groups: [], failures: [] }
          }
          const providers = llm.listProviders()
          const settled = await Promise.all(providers.map(async (provider) => {
            try {
              const models = await llm.listModels(provider.id)
              const entries = (Array.isArray(models) ? models : []).map((m) => ({
                id: m.id,
                name: m.name ?? m.id,
                ...(m.description !== undefined ? { description: m.description } : {}),
                ...(m.badge !== undefined ? { badge: m.badge } : {}),
              }))
              return { kind: 'group', group: { id: provider.id, name: provider.name ?? provider.id, models: entries } }
            } catch (error) {
              return {
                kind: 'failure',
                failure: { id: provider.id, name: provider.name ?? provider.id, message: error instanceof Error ? error.message : String(error) },
              }
            }
          }))
          return {
            groups: settled.filter((r) => r.kind === 'group' && r.group.models.length > 0).map((r) => r.group),
            failures: settled.filter((r) => r.kind === 'failure').map((r) => r.failure),
          }
        } catch {
          return { groups: [], failures: [] }
        }
      },
      listHostWorkspaces: () => {
        try {
          const reg = ctx.get('workspaceRegistry')
          const items = typeof reg?.list === 'function' ? reg.list() : []
          return items.map((w) => ({ id: w.id, title: w.title, path: w.path }))
        } catch {
          return []
        }
      },
      registerHostWorkspace: async (dirPath, title) => {
        try {
          const reg = ctx.get('workspaceRegistry')
          if (typeof reg?.create !== 'function') return null
          const norm = String(dirPath).toLowerCase()
          const existing = (typeof reg.list === 'function' ? reg.list() : []).find((w) => String(w.path).toLowerCase() === norm)
          if (existing) return { id: existing.id, title: existing.title, path: existing.path }
          const created = await reg.create(dirPath, title)
          return created ? { id: created.id, title: created.title, path: created.path } : null
        } catch {
          return null
        }
      },
    })
  } catch (error) {
    // Misconfiguration must fail loud per repo rules — but a plugin boot must
    // not take the whole host down: log structured and stay inert.
    if (error instanceof BridgeConfigError) {
      ctx.logger?.warn?.(`axioren-orchestrator: ${error.message} — orchestrator KHÔNG khởi động`)
    } else {
      throw error
    }
    return
  }

  // ctx.effect(fn) gọi fn NGAY để LẤY disposer (hợp đồng cordis — observed
  // 15/11: disposer chạy ngay nếu viết nhầm () => {cleanup}; đúng cách = factory
  // TRẢ VỀ hàm disposer).
  ctx.effect(() => core.close, 'axioren-orchestrator: owned runtime')

  // GATE 3.5 — host/plugin contract chính thức: route same-origin
  // `/axio-bridge/*` trên webServer, auth 'required' ⇒ host tự làm Host-fence +
  // sec-fetch-site + Origin-fence + Peer cookie. headless (không webServer)
  // không đăng ký — loopback driver vẫn chạy.
  ctx.inject(['webServer'], (webCtx) => {
    try {
      const dispose = webCtx.webServer.register({
        kind: 'prefix',
        path: '/axio-bridge',
        auth: 'required',
        handler: (req, res) => {
          void core.sameOriginHandler(req, res).catch((error) => {
            try { res.writeHead(500, { 'content-type': 'application/json' }) } catch { /* headers đã gửi */ }
            if (!res.writableEnded) res.end(JSON.stringify({ ok: false, error: String(error) }))
          })
        },
      })
      webCtx.effect(() => dispose, 'axioren-orchestrator: /axio-bridge route')
    } catch (error) {
      ctx.logger?.warn?.(`axioren-orchestrator: đăng ký /axio-bridge thất bại: ${String(error)} — panel same-origin sẽ 404`)
    }
  })

  void core.listen().catch((error) => {
    ctx.logger?.error?.(`axioren-orchestrator: bridge HTTP không listen được: ${String(error)}`)
  })
}