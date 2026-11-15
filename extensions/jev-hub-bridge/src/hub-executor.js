// hub-executor.js — Executor A "hub-orchestrator": goi Hub daemon that (service ngoai)
// qua POST /v1/orchestrator/run + poll admission (idempotency theo key) + status.
//
// Ranh giới (CAPABILITY_CONTRACTS §5): Hub so huu run/task/verify/review/budget-run.
// Bridge CHI goi + doc projection cua Hub, KHONG tu cham lai verify/review,
// KHONG tra loi permission cua run (§5.2), KHONG ghi nguoc vao Hub.

import fs from 'node:fs'
import path from 'node:path'

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export class HubExecutor {
  constructor({ hubUrl, log = () => {} }) {
    this.hubUrl = String(hubUrl ?? '').replace(/\/$/, '')
    this.log = log
  }

  async jfetch(url, opts = {}, timeoutMs = 15000) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const res = await fetch(url, { ...opts, signal: controller.signal })
      let body = null
      try { body = await res.json() } catch { /* body rong */ }
      return { status: res.status, body }
    } finally {
      clearTimeout(timer)
    }
  }

  /** Health của Hub (tiêu chí 8 availability + lay projectRoot — né bẫy đường 8.3). */
  async health() {
    const res = await this.jfetch(`${this.hubUrl}/v1/health`)
    if (res.status !== 200) throw new Error(`hub health ${res.status}`)
    return res.body ?? {}
  }

  /**
   * Ghi verify plan TRƯỚC run (khuôn p23b/g2v: verifierFreeze chụp đầu lượt).
   * verifyPlan: { checks: [...] } — path tương đối với projectRoot của Hub.
   */
  writeVerifyPlan(projectRoot, verifyPlan) {
    const hubDir = path.join(projectRoot, '.hub')
    fs.mkdirSync(hubDir, { recursive: true })
    const p = path.join(hubDir, 'verify.json')
    fs.writeFileSync(p, JSON.stringify(verifyPlan, null, 2), 'utf8')
    return p
  }

  /**
   * Cấu hình planner LLM cho project (khuôn p23b/g2v: PUT /v1/config) — idempotent,
   * gọi trước MỌI admission. Planner là cấu hình MOCK của slice (không phải model thật).
   */
  async ensurePlanner(projectRoot, plannerModel) {
    const res = await this.jfetch(`${this.hubUrl}/v1/config`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        schema_version: 1,
        coordinator: { planner: { version: 1, type: 'llm', model: plannerModel } },
      }),
    })
    if (res.status !== 200) throw new Error(`PUT /v1/config planner ${res.status}: ${JSON.stringify(res.body ?? {}).slice(0, 200)}`)
    return true
  }

  /**
   * Admission idempotent: POST /v1/orchestrator/run với idempotencyKey.
   * Gọi lại sau crash với CÙNG key ⇒ Hub trả lại cùng admission (không run thứ hai).
   * Trả { status, taskId, runId, state }.
   */
  async admit({ projectRoot, idempotencyKey, title, description, pool, verifyPlan }) {
    if (verifyPlan) this.writeVerifyPlan(projectRoot, verifyPlan)
    const res = await this.jfetch(`${this.hubUrl}/v1/orchestrator/run`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        approve: true,
        async: true,
        projectRoot,
        idempotencyKey,
        title,
        description,
        pool,
      }),
    })
    const taskId = res.body?.data?.taskId ?? null
    const runId = res.body?.data?.runId ?? null
    if (res.status === 409) {
      // Admission đã tồn tại (recovery resubmit) — lấy lại theo key.
      const existing = await this.admissionState(projectRoot, idempotencyKey)
      return { status: 409, taskId: existing?.taskId ?? taskId, runId, state: existing?.state ?? null }
    }
    return { status: res.status, taskId, runId, state: res.body?.data?.state ?? null }
  }

  async admissionState(projectRoot, idempotencyKey) {
    const res = await this.jfetch(`${this.hubUrl}/v1/orchestrator/admission?projectRoot=${encodeURIComponent(projectRoot)}&idempotencyKey=${encodeURIComponent(idempotencyKey)}`)
    return res.body?.data ?? null
  }

  async status(taskId) {
    const res = await this.jfetch(`${this.hubUrl}/v1/orchestrator/status/${encodeURIComponent(taskId)}`)
    return res.status === 200 ? (res.body?.data ?? null) : null
  }

  /**
   * Danh sách thay đổi của project (GATE 2 — diff thật cho Task A):
   * GET /v1/changes?root=... — Hub là chủ sở hữu diff (A3/A4); bridge chỉ đọc.
   */
  async changes(projectRoot) {
    const res = await this.jfetch(`${this.hubUrl}/v1/changes?root=${encodeURIComponent(projectRoot)}`)
    if (res.status !== 200) throw new Error(`hub changes ${res.status}`)
    return res.body?.data ?? []
  }

  /** Diff một file: GET /v1/changes?root=...&path=... — unified diff do Hub tạo. */
  async change(projectRoot, relPath) {
    const res = await this.jfetch(`${this.hubUrl}/v1/changes?root=${encodeURIComponent(projectRoot)}&path=${encodeURIComponent(relPath)}`)
    if (res.status !== 200) throw new Error(`hub change ${res.status}`)
    return res.body?.data ?? null
  }

  /**
   * Poll tới terminal state. Trả { state, ok, taskId, status, tokens }.
   * KHÔNG retry nội bộ — polling là quan sát, retry thuộc recovery layer.
   */
  async waitForTerminal({ projectRoot, idempotencyKey, taskId, deadlineMs = 600000, pollMs = 1500 }) {
    const deadline = Date.now() + deadlineMs
    let last = null
    while (Date.now() < deadline) {
      await sleep(pollMs)
      const adm = await this.admissionState(projectRoot, idempotencyKey)
      if (adm === null) continue
      last = adm
      const state = adm.state
      if (['finished', 'failed', 'blocked', 'cancelled'].includes(state)) {
        const st = taskId ? await this.status(taskId) : null
        return { state, ok: adm.ok === true, taskId: adm.taskId ?? taskId, status: st, admission: adm }
      }
    }
    return { state: last?.state ?? 'unknown', ok: false, taskId, status: null, admission: last, timedOut: true }
  }
}
