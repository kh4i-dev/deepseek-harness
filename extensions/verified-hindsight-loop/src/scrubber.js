/**
 * Secret scrubbing for the verified-loop sandbox — a MANDATORY step before any
 * payload leaves the machine toward Hindsight (guardrail: Sanitization & Memory
 * Defense). Pattern redaction runs first, then exact `.env` value matching, then
 * a high-entropy token pass with false-positive guards (word-like tokens and
 * low-entropy strings survive).
 * @module verified-hindsight-loop/scrubber
 */
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

const SECRET_PATTERNS = [
  [/sk-[A-Za-z0-9_\-]{8,}/g, 'api-key'],
  [/ghp_[A-Za-z0-9]{20,}/g, 'github-token'],
  [/github_pat_[A-Za-z0-9_]{20,}/g, 'github-token'],
  [/AKIA[0-9A-Z]{16}/g, 'aws-key'],
  [/xox[baprs]-[A-Za-z0-9-]{10,}/g, 'slack-token'],
  [/Bearer\s+[A-Za-z0-9._~+/=-]{16,}/gi, 'bearer'],
  [/\b(password|passwd|secret|token|api[_-]?key|access[_-]?key)\b(\s*[:=]\s*)("[^"]*"|'[^']*'|\S+)/gi, 'credential-assignment'],
]

const ENTROPY_TOKEN = /[A-Za-z0-9+/_=-]{20,}/g

/**
 * Shannon entropy in bits per character.
 * @param {string} text - the candidate token.
 * @returns {number} entropy; 0 for empty input.
 */
export function shannonEntropy(text) {
  if (!text) return 0
  const counts = new Map()
  for (const ch of text) counts.set(ch, (counts.get(ch) ?? 0) + 1)
  let entropy = 0
  for (const count of counts.values()) {
    const probability = count / text.length
    entropy -= probability * Math.log2(probability)
  }
  return entropy
}

/**
 * Collect `KEY=value` strings (8+ chars) from `.env` files at a repository root.
 * @param {string} repoRoot - directory to scan for `.env` / `.env.*` files.
 * @returns {string[]} secret values to redact by exact match; empty when unreadable.
 */
export function collectEnvValues(repoRoot) {
  const values = []
  let entries = []
  try {
    entries = readdirSync(repoRoot)
  } catch {
    return values // an absent or unreadable root simply contributes no env values
  }
  for (const entry of entries) {
    if (!/^\.env(\..+)?$/.test(entry)) continue
    try {
      const content = readFileSync(path.join(repoRoot, entry), 'utf8')
      for (const line of content.split('\n')) {
        const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line)
        if (!match) continue
        let value = match[2].trim()
        if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1)
        if (value.length >= 8) values.push(value)
      }
    } catch {
      // an unreadable env file is not fatal for scrubbing
    }
  }
  return values
}

function isHighEntropySecret(token) {
  if (token.length < 20 || /\s/.test(token)) return false
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter(re => re.test(token)).length
  if (classes < 3) return false
  return shannonEntropy(token) >= 4.0
}

/**
 * Recursively redact secrets from any JSON-serializable value.
 * @param {unknown} value - the payload to scrub (strings, arrays, objects walk; other types pass through).
 * @param {{ envValues?: string[], repoRoot?: string | null }} [options] - extra env values and/or a repository root whose `.env` files are read.
 * @returns {{ value: unknown, redactionCount: number }} the scrubbed value plus how many replacements happened.
 */
export function redactSecrets(value, { envValues = [], repoRoot = null } = {}) {
  let redactionCount = 0
  const env = repoRoot !== null ? [...envValues, ...collectEnvValues(repoRoot)] : [...envValues]
  const walk = (input) => {
    if (typeof input === 'string') {
      let out = input
      for (const [pattern, type] of SECRET_PATTERNS) {
        out = out.replace(pattern, (match, ...groups) => {
          redactionCount++
          if (type === 'credential-assignment') return `${groups[0]}=[REDACTED:${type}]`
          return `[REDACTED:${type}]`
        })
      }
      for (const secret of env) {
        if (secret.length >= 8 && out.includes(secret)) {
          out = out.split(secret).join('[REDACTED:env]')
          redactionCount++
        }
      }
      out = out.replace(ENTROPY_TOKEN, (token) => {
        if (!isHighEntropySecret(token)) return token
        redactionCount++
        return '[REDACTED:high-entropy]'
      })
      return out
    }
    if (Array.isArray(input)) return input.map(walk)
    if (input !== null && typeof input === 'object') {
      const out = {}
      for (const [key, item] of Object.entries(input)) out[key] = walk(item)
      return out
    }
    return input
  }
  return { value: walk(value), redactionCount }
}
