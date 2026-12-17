/**
 * Deterministic error-signature normalization for the verified-loop sandbox.
 *
 * A signature must be STABLE across retries of the same failure kind: volatile
 * tokens (numbers, versions, timestamps, hex ids, sizes) collapse to placeholders
 * before hashing, so "expected 1 received 2" and "expected 1 received 3" produce
 * one signature while a genuinely different error produces another.
 * @module verified-hindsight-loop/signature
 */
import { createHash } from 'node:crypto'

const VOLATILE_RULES = [
  [/\b\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?)?\b/gi, '<ts>'],
  [/\b\d+\.\d+\.\d+(?:[-+][\w.]+)?\b/g, '<ver>'],
  [/\b[0-9a-f]{8,}\b/gi, '<hex>'],
  [/\b\d+(?:\.\d+)?\s?(?:ms|s|mib|mb|kib|kb|gb)\b/gi, '<size>'],
  [/\b\d+\b/g, '<n>'],
]

/** First non-empty trimmed line of a tool-result content (blocks or raw text). */
export function firstMeaningfulLine(content) {
  let text = ''
  if (typeof content === 'string') text = content
  else if (Array.isArray(content)) {
    text = content.map(block => (block !== null && typeof block === 'object' && typeof block.text === 'string' ? block.text : '')).join('\n')
  }
  return text.split('\n').map(line => line.trim()).find(line => line.length > 0) ?? ''
}

/**
 * Normalize one tool failure into a comparable string.
 * @param {{ error?: { name?: string, code?: string, reason?: string }, content?: unknown }} failure - the failed result identity plus model-facing content.
 * @returns {string} the normalized `name:code:firstLine` form with volatile tokens collapsed.
 */
export function normalizeFailure({ error, content } = {}) {
  const name = typeof error?.name === 'string' && error.name !== '' ? error.name : 'ToolError'
  const code = typeof error?.code === 'string' && error.code !== '' ? error.code : 'unknown'
  let line = firstMeaningfulLine(content)
  if (line === '' && typeof error?.reason === 'string') line = error.reason.trim()
  let normalized = `${name}:${code}:${line.toLowerCase()}`
  for (const [pattern, replacement] of VOLATILE_RULES) normalized = normalized.replace(pattern, replacement)
  return normalized.replace(/\s+/g, ' ').trim().slice(0, 300)
}

/**
 * Stable short signature of one failure.
 * @param {{ error?: object, content?: unknown }} failure - the failed result.
 * @returns {string} sha256 of the normalized form, first 10 hex characters.
 */
export function errorSignature(failure) {
  return createHash('sha256').update(normalizeFailure(failure)).digest('hex').slice(0, 10)
}
