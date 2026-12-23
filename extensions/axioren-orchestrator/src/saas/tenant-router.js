function routerError(code, message) {
  const err = new Error(message)
  err.code = code
  return err
}

/**
 * Per-tenant model routing and isolated API credential store.
 * Raw API keys remain inside private storage and are never exposed in describe calls.
 */
export class TenantModelRouter {
  #configs = new Map()
  #keys = new Map()

  /**
   * Configure model routing and provider key for a single tenant.
   * @param {string} tenantId
   * @param {object} config
   * @param {string} config.provider
   * @param {string} config.model Default model id for this tenant.
   * @param {string} [config.baseUrl]
   * @param {string|null} [config.apiKey]
   * @param {string[]} [config.allowedModels]
   */
  configureTenant(tenantId, { provider, model, baseUrl = null, apiKey = null, allowedModels = null }) {
    if (typeof tenantId !== 'string' || !tenantId) throw routerError('INVALID_TENANT', 'tenantId required')
    if (typeof provider !== 'string' || !provider) throw routerError('INVALID_CONFIG', 'provider required')
    if (typeof model !== 'string' || !model) throw routerError('INVALID_CONFIG', 'model required')
    const allowed = Array.isArray(allowedModels) && allowedModels.length > 0
      ? [...new Set([model, ...allowedModels])]
      : [model]
    this.#configs.set(tenantId, {
      tenantId,
      provider,
      model,
      baseUrl: baseUrl ?? null,
      allowedModels: allowed,
      updatedAt: new Date().toISOString(),
    })
    if (typeof apiKey === 'string' && apiKey.length > 0) {
      this.#keys.set(tenantId, apiKey)
    } else if (apiKey === null) {
      this.#keys.delete(tenantId)
    }
    return this.describeTenantConfig(tenantId)
  }

  /**
   * Return redacted tenant routing metadata without exposing API keys.
   * @param {string} tenantId
   */
  describeTenantConfig(tenantId) {
    const cfg = this.#configs.get(tenantId)
    if (!cfg) return null
    return {
      tenantId: cfg.tenantId,
      provider: cfg.provider,
      model: cfg.model,
      baseUrl: cfg.baseUrl,
      allowedModels: [...cfg.allowedModels],
      hasApiKey: this.#keys.has(tenantId),
      updatedAt: cfg.updatedAt,
    }
  }

  /**
   * Resolve model route and isolated key accessor strictly scoped to `tenantId`.
   * @param {string} tenantId
   * @param {{ requestedModel?: string|null }} [options]
   */
  resolveRoute(tenantId, { requestedModel = null } = {}) {
    const cfg = this.#configs.get(tenantId)
    if (!cfg) throw routerError('TENANT_ROUTE_UNCONFIGURED', `no model config for tenant ${tenantId}`)
    const chosenModel = requestedModel ?? cfg.model
    if (!cfg.allowedModels.includes(chosenModel)) {
      throw routerError('MODEL_NOT_ALLOWED', `model ${chosenModel} is not allowed for tenant ${tenantId}`)
    }
    if (!this.#keys.has(tenantId)) {
      throw routerError('TENANT_KEY_MISSING', `no API key configured for tenant ${tenantId}`)
    }
    const key = this.#keys.get(tenantId)
    return {
      tenantId,
      provider: cfg.provider,
      model: chosenModel,
      baseUrl: cfg.baseUrl,
      getApiKey: () => key,
    }
  }
}
