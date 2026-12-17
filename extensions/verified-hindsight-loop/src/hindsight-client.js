/**
 * Minimal Hindsight REST client for the verified-loop sandbox.
 *
 * Route and body shapes mirror the official adapter's client (identified from
 * the installed `@vectorize-io/hindsight-coding-agents` bundle): bank-scoped URLs
 * `…/v1/default/banks/<encoded-bank><suffix>`, async retain `POST /memories` with
 * `{items, async: true}`, and `POST /memories/recall` with `{query, limit}`.
 * The bank id is ALWAYS explicit — the sandbox never derives it from the repo,
 * which keeps `coding-agent::sandbox-test` isolated from the real project bank.
 * @module verified-hindsight-loop/hindsight-client
 */
export class HindsightClient {
  /**
   * @param {{ apiUrl?: string, bank?: string, fetchImpl?: typeof fetch, timeoutMs?: number, retries?: number }} [options] - daemon URL, explicit sandbox bank, injectable fetch for tests, timeout, and retry budget for 5xx/network errors.
   */
  constructor({ apiUrl = 'http://127.0.0.1:9077', bank = 'coding-agent::sandbox-test', fetchImpl = globalThis.fetch, timeoutMs = 15_000, retries = 1 } = {}) {
    if (typeof bank !== 'string' || bank === '') throw new TypeError('HindsightClient requires an explicit sandbox bank id')
    this.apiUrl = apiUrl
    this.bank = bank
    this.fetchImpl = fetchImpl
    this.timeoutMs = timeoutMs
    this.retries = retries
  }

  /**
   * Build one bank-scoped URL.
   * @param {string} [suffix=''] - route suffix such as `/memories`.
   * @returns {string} the full URL.
   */
  bankUrl(suffix = '') {
    return `${this.apiUrl}/v1/default/banks/${encodeURIComponent(this.bank)}${suffix}`
  }

  async #request(method, url, body) {
    let lastError = null
    for (let attempt = 0; attempt <= this.retries; attempt++) {
      try {
        const response = await this.fetchImpl(url, {
          method,
          headers: { 'content-type': 'application/json' },
          body: body === undefined ? undefined : JSON.stringify(body),
          signal: AbortSignal.timeout(this.timeoutMs),
        })
        if (response.status === 404) return null
        if (!response.ok) {
          const detail = await response.text().catch(() => '')
          const error = new Error(`hindsight ${method} ${url} -> HTTP ${response.status} ${detail.slice(0, 300)}`)
          if (response.status < 500) throw error
          lastError = error
          continue
        }
        return await response.json()
      } catch (error) {
        lastError = error
        if (error instanceof Error && /HTTP \d{3}/.test(error.message) && !/HTTP 5\d\d/.test(error.message)) throw error
      }
    }
    throw lastError ?? new Error('hindsight request failed')
  }

  /**
   * Retain one or more items asynchronously (fire-and-track via operation id).
   *
   * Wire contract (verified against the live daemon): every metadata value
   * MUST be a string — the server rejects non-string values with HTTP 422
   * (`string_type` validation) — so values are coerced at this boundary while
   * the domain record keeps its natural types.
   * @param {Array<{ content: string, metadata?: object, tags?: string[] }>} items - the records to retain.
   * @returns {Promise<object | null>} the server settlement, or null on 404.
   */
  async retain(items) {
    const coerced = items.map((item) => {
      if (item === null || typeof item !== 'object' || item.metadata === undefined || item.metadata === null) return item
      const metadata = {}
      for (const [key, value] of Object.entries(item.metadata)) metadata[key] = String(value)
      return { ...item, metadata }
    })
    return this.#request('POST', this.bankUrl('/memories'), { items: coerced, async: true })
  }

  /**
   * Recall sandbox memories for one query, scope-limited by tags.
   * @param {{ query: string, limit?: number, tags?: string[] }} options - the query and retrieval caps.
   * @returns {Promise<object | null>} the server response, or null on 404.
   */
  async recall({ query, limit = 3, tags }) {
    const body = { query, limit }
    if (tags !== undefined) body.tags = tags
    return this.#request('POST', this.bankUrl('/memories/recall'), body)
  }
}
