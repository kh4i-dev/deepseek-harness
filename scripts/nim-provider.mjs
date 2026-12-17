/**
 * NVIDIA NIM provider wiring shared by the AXIOREN launcher and the isolated
 * audit harness, so every surface (web composer, CLI, bridge swarm) mounts the
 * same `llm-pi-ai` provider and resolves the same key.
 */
import fs from 'node:fs'
import path from 'node:path'

/** Environment names the NIM provider and the bridge accept for the key. */
const NIM_KEY_NAMES = ['NENE_KEY_NVIDIA', 'NVIDIA_API_KEY']

/** In-process cache for the live NIM catalog (5 minutes). */
let nimCatalogCache = null

/**
 * Fetch the live NVIDIA NIM model catalog from the API.
 * @param {string} apiKey - the NIM API key.
 * @param {string} [baseUrl] - optional base URL override.
 * @returns {Promise<{id: string, name: string, contextWindow?: number, maxTokens?: number}[]>} array of models.
 */
export async function fetchNimModels(apiKey, baseUrl = 'https://integrate.api.nvidia.com/v1') {
  const cached = nimCatalogCache !== null && Date.now() - nimCatalogCache.at < 300_000 ? nimCatalogCache.value : null
  if (cached !== null) return cached

  const res = await fetch(`${baseUrl.replace(/\/$/, '')}/models`, {
    headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(10000),
  })
  if (!res.ok) {
    const txt = await res.text().catch(() => '')
    throw new Error(`NIM /models HTTP ${res.status}: ${txt.slice(0, 200)}`)
  }
  const body = await res.json()
  const list = Array.isArray(body?.data) ? body.data : []
  const models = list
    .map((m) => ({
      id: String(m?.id ?? ''),
      name: m?.displayName ? String(m.displayName) : String(m?.id ?? ''),
      contextWindow: m?.contextWindow,
      maxTokens: m?.maxTokens,
    }))
    .filter((m) => m.id !== '')
  nimCatalogCache = { at: Date.now(), value: models }
  return models
}

/**
 * Build the cordis patch lines for the NIM provider, using live models
 * when the key is available, otherwise falling back to a minimal static list.
 * @param {string} apiKey - the NIM API key.
 * @param {string} [baseUrl] - optional base URL override.
 * @returns {Promise<string[]>} patch lines.
 */
export async function buildNimProviderYamlLinesAsync(apiKey, baseUrl) {
  let models = []
  try {
    models = await fetchNimModels(apiKey, baseUrl)
  } catch (error) {
    // Fallback: static snapshot (kept fresh via fetch on first successful boot)
    models = [
      { id: 'nvidia/nemotron-3.5-lightning-30b-a3b', name: 'Nemotron 3.5 Lightning (30B)' },
      { id: 'z-ai/glm-5.3-flash', name: 'GLM 5.3 Flash' },
      { id: 'minimaxai/minimax-m3.1-flash', name: 'MiniMax M3.1 Flash' },
      { id: 'mistralai/mistral-large-4-1t-a52b', name: 'Mistral Large 4 (1T)' },
      { id: 'moonshotai/kimi-k3.1-pro', name: 'Kimi K3.1 Pro' },
      { id: 'stepfun-ai/step-5-preview', name: 'Step 5 Preview' },
      { id: 'nvidia/nemotron-3-ultra-550b-a55b', name: 'Nemotron 3 Ultra (550B)' },
    ]
  }

  const modelLines = models.map((m) => [
    '          - id: ' + m.id,
    '            name: ' + m.name,
    '            contextWindow: ' + (m.contextWindow ?? 131072),
    '            maxTokens: ' + (m.maxTokens ?? 16384),
  ].join('\n')).join('\n')

  return [
    '- id: llm-pi-ai',
    '  config:',
    '    providers:',
    '      nvidia-nim:',
    '        displayName: NVIDIA NIM',
    '        api: openai-completions',
    '        apiKeyEnv: NENE_KEY_NVIDIA',
    '        baseURL: https://integrate.api.nvidia.com/v1',
    '        models:',
    modelLines,
    '- id: agent-default-model',
    "  name: '@deepseek-ai/dsh-agent-default-model'",
    '  config:',
    '    provider: nvidia-nim',
    '    model: z-ai/glm-5.3-flash',
  ]
}

/**
 * Synchronous wrapper that returns the static list (for callers that can't await).
 * Use the async version in the boot scripts for live models.
 * @returns {string[]} patch lines with static models.
 */
export function buildNimProviderYamlLines() {
  const models = [
    { id: 'nvidia/nemotron-3.5-lightning-30b-a3b', name: 'Nemotron 3.5 Lightning (30B)' },
    { id: 'z-ai/glm-5.3-flash', name: 'GLM 5.3 Flash' },
    { id: 'minimaxai/minimax-m3.1-flash', name: 'MiniMax M3.1 Flash' },
    { id: 'mistralai/mistral-large-4-1t-a52b', name: 'Mistral Large 4 (1T)' },
    { id: 'moonshotai/kimi-k3.1-pro', name: 'Kimi K3.1 Pro' },
    { id: 'stepfun-ai/step-5-preview', name: 'Step 5 Preview' },
    { id: 'nvidia/nemotron-3-ultra-550b-a55b', name: 'Nemotron 3 Ultra (550B)' },
  ]

  const modelLines = models.map((m) => [
    '          - id: ' + m.id,
    '            name: ' + m.name,
    '            contextWindow: 131072',
    '            maxTokens: 16384',
  ].join('\n')).join('\n')

  return [
    '- id: llm-pi-ai',
    '  config:',
    '    providers:',
    '      nvidia-nim:',
    '        displayName: NVIDIA NIM',
    '        api: openai-completions',
    '        apiKeyEnv: NENE_KEY_NVIDIA',
    '        baseURL: https://integrate.api.nvidia.com/v1',
    '        models:',
    modelLines,
    '- id: agent-default-model',
    "  name: '@deepseek-ai/dsh-agent-default-model'",
    '  config:',
    '    provider: nvidia-nim',
    '    model: z-ai/glm-5.3-flash',
  ]
}

/**
 * Resolve the NIM key: the launching environment first, then the repository
 * `.env` (gitignored, and the credentials service already ranks it as the
 * project fallback). The key value is never logged or echoed.
 * @param {Record<string, string | undefined>} [env] - launching environment.
 * @param {string} repoRoot - repository root holding `.env`.
 * @returns {{ name: string, value: string } | null} the first hit, or null.
 */
export function resolveNimKey(env, repoRoot) {
  for (const name of NIM_KEY_NAMES) {
    const value = env?.[name]
    if (value !== undefined && value !== '') return { name, value }
  }
  const envFile = path.join(repoRoot, '.env')
  if (!fs.existsSync(envFile)) return null
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const match = /^\s*(?:export\s+)?([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/.exec(line)
    if (match === null) continue
    const [, name, raw] = match
    if (!NIM_KEY_NAMES.includes(name)) continue
    const value = raw.replace(/^['"]/, '').replace(/['"]$/, '')
    if (value !== '') return { name, value }
  }
  return null
}