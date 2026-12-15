// goal-planner.js — P6 AI Auto-Planner: decomposes a natural-language goal into
// a validated multi-part DAG (`parts[]`) before durable BridgeEngine admission.

import fs from 'node:fs'
import path from 'node:path'
import { validateGoal } from './admission.js'
import { nimCallModel } from './nim-client.js'
import { extractJsonBlock } from './reviewer-llm.js'

const IGNORED_DIRS = new Set(['.git', 'node_modules', '.next', 'dist', 'build', 'target'])

/**
 * Strip `<think>...</think>` reasoning blocks and scan string-aware JSON objects
 * to locate a parsed payload carrying an array `parts` field.
 * @param {string} rawText Raw assistant message text.
 * @returns {object | null}
 */
export function extractPlannerJson(rawText) {
  const cleaned = String(rawText ?? '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .trim()
  if (!cleaned) return null

  const candidates = []
  for (const match of cleaned.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)) {
    if (match[1]) candidates.push(match[1])
  }

  let depth = 0
  let start = -1
  let inString = false
  let escaped = false
  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i]
    if (inString) {
      if (escaped) {
        escaped = false
      } else if (ch === '\\') {
        escaped = true
      } else if (ch === '"') {
        inString = false
      }
      continue
    }
    if (ch === '"') {
      inString = true
      continue
    }
    if (ch === '{') {
      if (depth === 0) start = i
      depth += 1
    } else if (ch === '}' && depth > 0) {
      depth -= 1
      if (depth === 0 && start >= 0) {
        candidates.push(cleaned.slice(start, i + 1))
        start = -1
      }
    }
  }

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate.trim())
      if (parsed && typeof parsed === 'object' && Array.isArray(parsed.parts)) {
        return parsed
      }
    } catch {
      // Try next JSON block candidate.
    }
  }

  const fallback = extractJsonBlock(cleaned)
  return fallback && typeof fallback === 'object' && Array.isArray(fallback.parts) ? fallback : null
}

/**
 * Collect up to `limit` workspace-relative file paths for planner context.
 * @param {string | null | undefined} workDir Workspace directory to scan.
 * @param {number} [limit=40] Maximum number of entries returned.
 * @returns {string[]}
 */
export function listWorkspaceFiles(workDir, limit = 40) {
  if (!workDir || !fs.existsSync(workDir)) return []
  const files = []
  const queue = ['']
  while (queue.length > 0 && files.length < limit) {
    const relDir = queue.shift()
    const absDir = relDir ? path.join(workDir, relDir) : workDir
    let entries
    try {
      entries = fs.readdirSync(absDir, { withFileTypes: true })
    } catch {
      continue
    }
    entries.sort((a, b) => a.name.localeCompare(b.name))
    for (const entry of entries) {
      if (files.length >= limit) break
      if (entry.isSymbolicLink()) continue
      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.has(entry.name)) {
          queue.push(relDir ? `${relDir}/${entry.name}` : entry.name)
        }
      } else if (entry.isFile()) {
        files.push(relDir ? `${relDir}/${entry.name}` : entry.name)
      }
    }
  }
  return files
}

function sanitizeRelPath(raw) {
  if (typeof raw !== 'string') return null
  const normalized = raw.replace(/\\/g, '/').trim().replace(/^\.\//, '')
  if (!normalized || path.posix.isAbsolute(normalized) || normalized.includes('..') || normalized.startsWith('/')) {
    return null
  }
  return normalized
}

function normalizePlannedParts(rawParts, { availableModels = [], maxParts = 6 } = {}) {
  if (!Array.isArray(rawParts) || rawParts.length === 0) return []
  const capped = rawParts.slice(0, Math.max(1, maxParts))
  const modelPool = Array.isArray(availableModels)
    ? availableModels.map((m) => (typeof m === 'string' ? m.trim() : '')).filter(Boolean)
    : []

  const normalized = capped.map((raw, index) => {
    const item = raw && typeof raw === 'object' ? raw : {}
    const name = typeof item.name === 'string' && item.name.trim() ? item.name.trim() : `part-${index + 1}`
    const kind = typeof item.kind === 'string' && item.kind.trim() ? item.kind.trim() : 'model-task'
    const complexity = ['trivial', 'focused', 'multi-step'].includes(item.complexity) ? item.complexity : 'focused'
    const rawDeps = Array.isArray(item.dependsOn) ? item.dependsOn : (Array.isArray(item.depends_on) ? item.depends_on : [])
    const dependsOn = rawDeps.map((d) => (typeof d === 'string' ? d.trim() : '')).filter(Boolean)

    const rawSpec = item.spec && typeof item.spec === 'object' && !Array.isArray(item.spec) ? item.spec : {}
    const rawWrites = Array.isArray(rawSpec.writes) ? rawSpec.writes : []
    const writes = []
    for (const w of rawWrites) {
      if (!w || typeof w !== 'object') continue
      const safePath = sanitizeRelPath(w.path)
      if (!safePath) continue
      writes.push({ path: safePath, content: typeof w.content === 'string' ? w.content : '', unpinned: true })
    }

    const rawChecks = Array.isArray(rawSpec.verifyChecks)
      ? rawSpec.verifyChecks
      : (Array.isArray(item.verifyChecks) ? item.verifyChecks : [])
    const verifyChecks = []
    for (const c of rawChecks) {
      if (!c || typeof c !== 'object') continue
      const safePath = sanitizeRelPath(c.path)
      if (!safePath || typeof c.type !== 'string') continue
      if (c.type === 'file-exists') {
        verifyChecks.push({ type: 'file-exists', path: safePath })
      } else if (c.type === 'html-runtime-smoke') {
        verifyChecks.push({ type: 'html-runtime-smoke', path: safePath })
      } else if (c.type === 'contains' && typeof c.text === 'string' && c.text.length > 0) {
        verifyChecks.push({ type: 'contains', path: safePath, text: c.text })
      }
    }
    if (verifyChecks.length === 0 && writes.length > 0) {
      for (const w of writes) verifyChecks.push({ type: 'file-exists', path: w.path })
    }
    if (writes.length === 0 && verifyChecks.length > 0) {
      const seenPaths = new Set()
      for (const c of verifyChecks) {
        if (seenPaths.has(c.path)) continue
        seenPaths.add(c.path)
        writes.push({ path: c.path, content: '', unpinned: true })
      }
    }

    const rawDispatcher = rawSpec.dispatcher && typeof rawSpec.dispatcher === 'object' && !Array.isArray(rawSpec.dispatcher)
      ? { ...rawSpec.dispatcher }
      : {}
    const requestedModel = typeof rawDispatcher.model === 'string' ? rawDispatcher.model.trim() : ''
    let assignedModel = ''
    if (modelPool.length > 0) {
      assignedModel = modelPool.includes(requestedModel)
        ? requestedModel
        : modelPool[index % modelPool.length]
    } else if (requestedModel) {
      assignedModel = requestedModel
    }

    let preferredAgent = typeof item.preferredAgent === 'string' && item.preferredAgent.trim()
      ? item.preferredAgent.trim()
      : (typeof rawSpec.preferredAgent === 'string' && rawSpec.preferredAgent.trim() ? rawSpec.preferredAgent.trim() : '')

    if (assignedModel.startsWith('byoa:')) {
      const agentId = assignedModel.slice(5).trim()
      if (agentId) preferredAgent = agentId
      delete rawDispatcher.model
    } else if (assignedModel) {
      rawDispatcher.model = assignedModel
    } else if (typeof rawDispatcher.model === 'string' && rawDispatcher.model.trim().startsWith('byoa:')) {
      delete rawDispatcher.model
    }

    if (modelPool.length > 0) {
      const fallbacks = modelPool.filter((m) => m !== assignedModel && !m.startsWith('byoa:'))
      if (fallbacks.length > 0) {
        rawDispatcher.fallbackModels = fallbacks
      } else {
        delete rawDispatcher.fallbackModels
      }
    } else if (Array.isArray(rawDispatcher.fallbackModels)) {
      const fallbacks = rawDispatcher.fallbackModels.filter((m) => typeof m === 'string' && !m.trim().startsWith('byoa:'))
      if (fallbacks.length > 0) {
        rawDispatcher.fallbackModels = fallbacks
      } else {
        delete rawDispatcher.fallbackModels
      }
    }
    const defaultTurns = Math.max(10, Math.min(20, 8 + writes.length * 4))
    rawDispatcher.maxTurns = Number.isInteger(rawDispatcher.maxTurns) && rawDispatcher.maxTurns >= 4
      ? Math.max(rawDispatcher.maxTurns, defaultTurns)
      : defaultTurns

    const description = typeof rawSpec.description === 'string' && rawSpec.description.trim()
      ? rawSpec.description.trim()
      : `Implement ${name} for task ${writes.map((w) => w.path).join(', ') || name}`

    const defaultBudget = writes.length >= 2 ? Math.min(120000, 32000 + writes.length * 24000) : 32000
    const tokenBudget = Number.isInteger(item.tokenBudget) && item.tokenBudget >= 1000
      ? Math.max(item.tokenBudget, defaultBudget)
      : defaultBudget

    return {
      name,
      kind,
      complexity,
      ...(dependsOn.length > 0 ? { dependsOn } : {}),
      ...(preferredAgent ? { preferredAgent } : {}),
      tokenBudget,
      spec: {
        ...rawSpec,
        ...(preferredAgent ? { preferredAgent } : {}),
        description,
        dispatcher: rawDispatcher,
        ...(writes.length > 0 ? { writes } : {}),
        ...(verifyChecks.length > 0 ? { verifyChecks } : {}),
      },
    }
  })
  const validNames = new Set(normalized.map((p) => p.name))
  return normalized.map((p) => {
    if (!Array.isArray(p.dependsOn)) return p
    const deps = p.dependsOn.filter((d) => d !== p.name && validNames.has(d))
    if (deps.length === 0) {
      const { dependsOn: _drop, ...rest } = p
      return rest
    }
    return { ...p, dependsOn: deps }
  })
}

/**
 * Use an LLM planner to decompose a goal prompt into validated BridgeEngine `parts[]`.
 * Fails closed when no model is available or the generated plan violates `validateGoal`.
 * @param {object} options
 * @param {string} options.text Natural-language goal description.
 * @param {string | null} [options.workDir] Workspace path scanned for existing files.
 * @param {object | null} [options.nim] NimClient used when `callModel` is omitted.
 * @param {Function | null} [options.callModel] Optional test seam replacing NIM HTTP calls.
 * @param {string[]} [options.availableModels] Optional allowlist / pool for round-robin assignment.
 * @param {number} [options.plannerTimeoutMs] Per-attempt NIM timeout for the planner call; default keeps the NimClient constructor value.
 * @param {number} [options.maxParts=6] Maximum subtasks produced by the planner.
 * @param {number} [options.maxTokens=4096] Token budget for planner JSON output.
 * @returns {Promise<{ok: true, parts: Array, plannerModel: string | null, usedTokens: number | null} | {ok: false, code: string, error: string}>}
 */
export async function planGoalWithModel({
  text,
  workDir = null,
  nim = null,
  callModel = null,
  availableModels = [],
  maxParts = 6,
  maxTokens = 4096,
  plannerTimeoutMs,
} = {}) {
  if (typeof text !== 'string' || !text.trim()) {
    return { ok: false, code: 'PLAN_INVALID', error: 'goal text must be a nonempty string' }
  }
  if (!nim && typeof callModel !== 'function') {
    return { ok: false, code: 'PLANNER_UNAVAILABLE', error: 'planner model is not configured (missing AXIO_CORE_API_KEY/NENE_KEY_NVIDIA)' }
  }

  const files = listWorkspaceFiles(workDir, 40)
  const modelsText = availableModels.length > 0
    ? availableModels.join(', ')
    : (nim?.model ?? 'default model')

  const system = [
    'You are the AXIOREN Goal Auto-Planner.',
    `Decompose the user goal into 1 to ${maxParts} disjoint subtasks so parallel workers on isolated git worktrees do not edit the same file.`,
    'Return ONLY a single valid JSON object (no prose outside JSON) with shape:',
    'Keep internal reasoning minimal and output the compact JSON immediately.',
    '{"parts":[{"name":"kebab-case","kind":"model-task","complexity":"focused","dependsOn":[],"tokenBudget":24000,"spec":{"description":"clear implementation instructions + exact shared DOM IDs/CSS classes/exports + use swarm_post/swarm_read","dispatcher":{"model":"<model-id>"},"writes":[{"path":"relative/file.ext","content":"short single-line anchor (<= 60 chars, e.g. <!DOCTYPE html> or export function createCounter)"}],"verifyChecks":[{"type":"file-exists","path":"relative/file.ext"}]}}]}',
    `Available worker models: ${modelsText}.`,
    'Rules: keep each description concise (<= 180 chars) and writes[].content <= 40 chars single-line; for small tightly-coupled multi-file web apps (<4 files sharing DOM IDs/styles/handlers), prefer 1 cohesive part owning all sibling files OR include the exact HTML element IDs, CSS class names, and script/stylesheet links in every part description; for vanilla HTML apps loaded with `<script src="app.js">`, NEVER use ES module `export`/`import` unless `<script type="module">` is declared (and include `{"type":"html-runtime-smoke","path":"index.html"}` in verifyChecks for web pages); never write placeholder/stub code; every writes[].path must belong to only one part; dependsOn must be acyclic; each part must declare writes and verifyChecks; FOLDER RULE: when the goal text names a target folder for the code (any wording in any language, e.g. "trong thu muc X/" or "in the X/ directory"), every writes[].path and verifyChecks[].path of every affected part MUST start with that exact folder prefix followed by / - workers follow the description literally, and a declared path outside that folder makes the write audit reject the whole run',
  ].join('\n')

  const user = [
    `GOAL: ${text.trim()}`,
    `EXISTING WORKSPACE FILES (${files.length}): ${files.length > 0 ? files.join(', ') : '(empty repository)'}`,
    'Return ONLY the JSON object.',
  ].join('\n')

  const caller = typeof callModel === 'function'
    ? callModel
    : nimCallModel(nim, { maxTokens, temperature: 0.2, chatTemplateKwargs: { enable_thinking: false }, responseFormat: { type: 'json_object' }, timeoutMs: plannerTimeoutMs })

  let res
  try {
    res = await caller({
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      tools: [],
    })
  } catch (error) {
    return { ok: false, code: 'PLAN_INVALID', error: `planner call threw: ${String(error?.message ?? error).slice(0, 240)}` }
  }

  if (res?.error) {
    return { ok: false, code: 'PLAN_INVALID', error: String(res.error).slice(0, 240) }
  }

  const rawText = res?.message?.content ?? ''
  const reasoningChars = typeof res?.message?.reasoning_content === 'string' ? res.message.reasoning_content.length : 0
  const parsed = extractPlannerJson(rawText)
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.parts) || parsed.parts.length === 0) {
    return {
      ok: false,
      code: 'PLAN_INVALID',
      error: `planner returned invalid or empty JSON parts (finishReason=${res?.finishReason ?? 'null'}, contentChars=${String(rawText).length}, reasoningChars=${reasoningChars})`,
    }
  }

  const parts = normalizePlannedParts(parsed.parts, { availableModels, maxParts })
  if (parts.length === 0) {
    return { ok: false, code: 'PLAN_INVALID', error: 'planner produced zero valid parts after normalization' }
  }

  try {
    validateGoal({ text: text.trim(), parts })
  } catch (error) {
    return { ok: false, code: 'PLAN_INVALID', error: `planned DAG failed validation: ${String(error?.message ?? error)}` }
  }

  const totalTokens = res?.usage?.total_tokens ?? res?.usage?.totalTokens ?? null
  return {
    ok: true,
    parts,
    plannerModel: typeof res?.model === 'string' && res.model.trim() ? res.model : (nim?.model ?? null),
    usedTokens: typeof totalTokens === 'number' && Number.isFinite(totalTokens) ? totalTokens : null,
  }
}
