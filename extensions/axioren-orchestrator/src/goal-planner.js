// goal-planner.js — P6 AI Auto-Planner: decomposes a natural-language goal into
// a validated multi-part DAG (`parts[]`) before durable BridgeEngine admission.

import fs from 'node:fs'
import path from 'node:path'
import { validateGoal } from './admission.js'
import { parseByoaRef } from './executors/cli-model.js'
import { nimCallModel } from './nim-client.js'
import { extractJsonBlock } from './reviewer-llm.js'

// The budget counts every call of a run, and each call resends the conversation, so it grows with turns
// rather than with output: a worker that only read a 15-file source tree had used 43k tokens after 7 of
// its 12 turns. `maxTurns` bounds a runaway worker; this bounds an unusually expensive one.
const BASE_PART_TOKEN_BUDGET = 150_000
const TOKENS_PER_EXTRA_WRITE = 50_000
const MAX_PART_TOKEN_BUDGET = 400_000

const IGNORED_DIRS = new Set(['.git', 'node_modules', '.next', 'dist', 'build', 'target'])

/**
 * Separate parts that a planner model ran together in one object by omitting `},{`. `JSON.parse`
 * keeps only the last of two equal keys, so the earlier part would vanish without an error.
 * A key that repeats inside an element of the top-level `parts` array starts the next part.
 * @param {string} json One JSON object.
 * @returns {{ json: string, split: boolean }}
 */
function splitMergedParts(json) {
  const stack = []
  let out = ''
  let copied = 0
  let comma = -1
  for (let i = 0; i < json.length; i += 1) {
    const ch = json[i]
    const top = stack.at(-1)
    if (ch === '"') {
      const start = i
      for (i += 1; i < json.length && json[i] !== '"'; i += 1) if (json[i] === '\\') i += 1
      if (top?.expectsKey !== true) continue
      const key = JSON.parse(json.slice(start, i + 1))
      top.expectsKey = false
      top.key = key
      if (top.isPart && top.keys.has(key)) {
        out += `${json.slice(copied, comma)}},{`
        copied = comma + 1
        top.keys.clear()
      }
      top.keys.add(key)
    } else if (ch === '{') {
      stack.push({ isPart: stack.length === 2 && top.isPartsArray === true, expectsKey: true, keys: new Set(), key: null })
    } else if (ch === '[') {
      stack.push({ isPartsArray: stack.length === 1 && top.key === 'parts' })
    } else if (ch === '}' || ch === ']') {
      stack.pop()
    } else if (ch === ',' && top?.keys) {
      comma = i
      top.expectsKey = true
    }
  }
  return { json: out + json.slice(copied), split: copied > 0 }
}

/**
 * Parse planner JSON without losing run-together parts.
 * @param {string} text One JSON object.
 * @returns {unknown}
 * @throws {Error} When the text is not JSON, or a separated part has no `name` or `spec` of its own.
 */
function parsePlannerJson(text) {
  const { json, split } = splitMergedParts(text)
  const parsed = JSON.parse(json)
  if (split && !parsed.parts.every((part) => typeof part?.name === 'string' && part.spec !== null && typeof part.spec === 'object')) {
    throw new Error('planner repeated a key inside one part')
  }
  return parsed
}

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
      const parsed = parsePlannerJson(candidate.trim())
      if (parsed && typeof parsed === 'object' && Array.isArray(parsed.parts)) {
        return parsed
      }
    } catch {
      // Try next JSON block candidate.
    }
  }

  const fallback = extractJsonBlock(cleaned, parsePlannerJson)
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
  if (!normalized || path.posix.isAbsolute(normalized) || /^[A-Za-z]:/.test(normalized) || normalized.split('/').includes('..')) {
    return null
  }
  return normalized
}

class PlanDependencyError extends Error {}

function dependencyKey(name) {
  return name.trim().toLowerCase().replace(/[\s_-]+/g, '-')
}

function normalizePlannedParts(rawParts, { availableModels = [], maxParts = 6 } = {}) {
  if (!Array.isArray(rawParts) || rawParts.length === 0) return []
  // Some models close the list with an empty object; a worker for it would have nothing to do.
  const filled = rawParts.filter((raw) => raw && typeof raw === 'object' && Object.keys(raw).length > 0)
  const limit = Math.max(1, maxParts)
  const capped = filled.slice(0, limit)
  const dropped = filled.slice(limit)
  const modelPool = Array.isArray(availableModels)
    ? availableModels.map((m) => (typeof m === 'string' ? m.trim() : '')).filter(Boolean)
    : []

  const normalized = capped.map((raw, index) => {
    const item = raw && typeof raw === 'object' ? raw : {}
    const name = typeof item.name === 'string' && item.name.trim() ? item.name.trim() : `part-${index + 1}`
    const kind = typeof item.kind === 'string' && item.kind.trim() ? item.kind.trim() : 'model-task'
    const complexity = ['trivial', 'focused', 'multi-step'].includes(item.complexity) ? item.complexity : 'focused'
    const rawDeps = Array.isArray(item.dependsOn) ? item.dependsOn : (Array.isArray(item.depends_on) ? item.depends_on : [])
    const dependsOn = rawDeps.map((d) => (typeof d === 'string' ? d.trim() : d))

    // A CLI model comes only from the operator's pool reference, never from planner output.
    // Writes and checks reach the part only through the path filter below.
    const { model: _plannerModel, fallbackModels: _plannerFallbackModels, env: _plannerEnv, writes: plannerWrites, verifyChecks: plannerChecks, ...rawSpec } = item.spec && typeof item.spec === 'object' && !Array.isArray(item.spec) ? item.spec : {}
    const rawWrites = Array.isArray(plannerWrites) ? plannerWrites : []
    const writes = []
    for (const w of rawWrites) {
      if (!w || typeof w !== 'object') continue
      const safePath = sanitizeRelPath(w.path)
      if (!safePath) continue
      writes.push({ path: safePath, content: typeof w.content === 'string' ? w.content : '', unpinned: true })
    }

    const rawChecks = Array.isArray(plannerChecks)
      ? plannerChecks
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
    } else if (!requestedModel.startsWith('byoa:')) {
      assignedModel = requestedModel
    }

    let preferredAgent = typeof item.preferredAgent === 'string' && item.preferredAgent.trim()
      ? item.preferredAgent.trim()
      : (typeof rawSpec.preferredAgent === 'string' && rawSpec.preferredAgent.trim() ? rawSpec.preferredAgent.trim() : '')

    const byoaRef = parseByoaRef(assignedModel)
    let cliModel = null
    if (assignedModel.startsWith('byoa:')) {
      if (byoaRef) {
        preferredAgent = byoaRef.agent
        cliModel = byoaRef.model
      }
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

    const defaultBudget = Math.min(MAX_PART_TOKEN_BUDGET, BASE_PART_TOKEN_BUDGET + Math.max(0, writes.length - 1) * TOKENS_PER_EXTRA_WRITE)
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
        ...(cliModel ? { model: cliModel } : {}),
        description,
        dispatcher: rawDispatcher,
        ...(writes.length > 0 ? { writes } : {}),
        ...(verifyChecks.length > 0 ? { verifyChecks } : {}),
      },
    }
  })
  const names = normalized.map((p) => p.name)
  const validNames = new Set(names)
  const namesByKey = new Map()
  for (const name of names) {
    const key = dependencyKey(name)
    if (!namesByKey.has(key)) namesByKey.set(key, [])
    namesByKey.get(key).push(name)
  }
  const droppedNames = dropped.map((raw, index) => {
    const item = raw && typeof raw === 'object' ? raw : {}
    return typeof item.name === 'string' && item.name.trim() ? item.name.trim() : `part-${limit + index + 1}`
  })
  const validList = names.length > 0 ? names.join(', ') : '(none)'
  const reject = (message) => {
    throw new PlanDependencyError(`plan dependency error: ${message}. Valid task names: ${validList}`)
  }
  return normalized.map((p) => {
    if (!Array.isArray(p.dependsOn)) return p
    const resolved = []
    for (const rawDep of p.dependsOn) {
      if (typeof rawDep !== 'string') {
        reject(`task "${p.name}" has a non-string dependsOn entry ${JSON.stringify(rawDep) ?? String(rawDep)}; dependsOn entries must be strings naming another task`)
      }
      const dep = rawDep.trim()
      let matched = null
      if (validNames.has(dep)) {
        matched = dep
      } else {
        const candidates = namesByKey.get(dependencyKey(dep)) ?? []
        if (candidates.length > 1) {
          reject(`task "${p.name}" depends on "${rawDep}", which is ambiguous: it matches tasks ${candidates.map((n) => `"${n}"`).join(', ')}`)
        }
        if (candidates.length === 1) {
          matched = candidates[0]
        } else {
          const cut = droppedNames.find((n) => n === dep || dependencyKey(n) === dependencyKey(dep))
          if (cut !== undefined) {
            reject(`task "${p.name}" depends on "${rawDep}": task "${cut}" was cut because the plan returned ${filled.length} parts and only the first ${limit} are kept (maxParts=${maxParts})`)
          }
          reject(`task "${p.name}" depends on unknown task "${rawDep}"`)
        }
      }
      if (matched === p.name) {
        reject(`task "${p.name}" depends on itself (dependency cycle)`)
      }
      if (!resolved.includes(matched)) resolved.push(matched)
    }
    if (resolved.length === 0) {
      const { dependsOn: _drop, ...rest } = p
      return rest
    }
    return { ...p, dependsOn: resolved }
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
 * @param {string} [options.repairReason] Rejection reason of the previous plan attempt sent back to the model for one repair.
 * @param {number} [options.maxParts=6] Maximum subtasks produced by the planner.
 * @param {number} [options.maxTokens=4096] Token budget for planner JSON output.
 * @returns {Promise<{ok: true, parts: Array, plannerModel: string | null, usedTokens: number | null} | {ok: false, code: string, error: string, dependencyError?: boolean}>}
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
  repairReason,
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
    '{"parts":[{"name":"kebab-case","kind":"model-task","complexity":"focused","dependsOn":[],"tokenBudget":24000,"spec":{"description":"clear implementation instructions + exact shared DOM IDs/CSS classes/exports","dispatcher":{"model":"<model-id>"},"writes":[{"path":"relative/file.ext","content":"short single-line anchor (<= 60 chars, e.g. <!DOCTYPE html> or export function createCounter)"}],"verifyChecks":[{"type":"file-exists","path":"relative/file.ext"}]}}]}',
    `Available worker models: ${modelsText}.`,
    'dependsOn entries must copy the exact name of another part in the same plan.',
    'Rules: when the goal lists independent items, return one part per item so they run in parallel; keep each description concise (<= 180 chars) and writes[].content <= 40 chars single-line; for small tightly-coupled multi-file web apps (<4 files sharing DOM IDs/styles/handlers), prefer 1 cohesive part owning all sibling files OR include the exact HTML element IDs, CSS class names, and script/stylesheet links in every part description; for vanilla HTML apps loaded with `<script src="app.js">`, NEVER use ES module `export`/`import` unless `<script type="module">` is declared (and include `{"type":"html-runtime-smoke","path":"index.html"}` in verifyChecks for web pages); never write placeholder/stub code; every writes[].path must belong to only one part; dependsOn must be acyclic; each part must declare writes and verifyChecks; for parts that declare TypeScript files under a project with tsconfig.json add spec.verify.types=true, and for parts that declare Vitest test files add spec.verify.vitest=true; FOLDER RULE: when the goal text names a target folder for the code (any wording in any language, e.g. "trong thu muc X/" or "in the X/ directory"), every writes[].path and verifyChecks[].path of every affected part MUST start with that exact folder prefix followed by / - workers follow the description literally, and a declared path outside that folder makes the write audit reject the whole run',
  ].join('\n')

  const repairLines = typeof repairReason === 'string' && repairReason.trim()
    ? [
        `The previous plan was rejected: ${repairReason.trim()}`,
        'Return a corrected plan. dependsOn entries must copy the exact name of another part in the same plan.',
      ]
    : []
  const user = [
    `GOAL: ${text.trim()}`,
    `EXISTING WORKSPACE FILES (${files.length}): ${files.length > 0 ? files.join(', ') : '(empty repository)'}`,
    'Return ONLY the JSON object.',
    ...repairLines,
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

  let parts
  try {
    parts = normalizePlannedParts(parsed.parts, { availableModels, maxParts })
  } catch (error) {
    if (error instanceof PlanDependencyError) {
      return { ok: false, code: 'PLAN_INVALID', error: String(error.message), dependencyError: true }
    }
    throw error
  }
  if (parts.length === 0) {
    return { ok: false, code: 'PLAN_INVALID', error: 'planner produced zero valid parts after normalization' }
  }

  try {
    validateGoal({ text: text.trim(), parts })
  } catch (error) {
    const message = String(error?.message ?? error)
    const dependencyFailure = /depend|cycle/i.test(message)
    return {
      ok: false,
      code: 'PLAN_INVALID',
      error: `planned DAG failed validation: ${message}`,
      ...(dependencyFailure ? { dependencyError: true } : {}),
    }
  }

  const totalTokens = res?.usage?.total_tokens ?? res?.usage?.totalTokens ?? null
  return {
    ok: true,
    parts,
    plannerModel: typeof res?.model === 'string' && res.model.trim() ? res.model : (nim?.model ?? null),
    usedTokens: typeof totalTokens === 'number' && Number.isFinite(totalTokens) ? totalTokens : null,
  }
}
