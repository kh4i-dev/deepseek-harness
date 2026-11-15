/**
 * Mission Control API Client
 * Manages authenticated loopback communication with memory-only token lifecycle.
 * Token is NEVER persisted to localStorage, cookies, DOM or console logs.
 */

export class MissionControlApi {
  /**
   * @param {object} options
   * @param {number} [options.pollIntervalMs=8000]
   * @param {(data: object) => void} options.onData
   * @param {(status: number, reason: string) => void} options.onAuthError
   * @param {(error: Error) => void} options.onConnectionError
   */
  constructor(options) {
    this.pollIntervalMs = options.pollIntervalMs || 8000;
    this.onData = options.onData;
    this.onAuthError = options.onAuthError;
    this.onConnectionError = options.onConnectionError;

    // Token stored strictly in private instance closure in page memory.
    this._token = null;
    this._initialTheme = null;
    this._pollTimer = null;
    this._busy = false;
    this._authTerminated = false;
  }

  /**
   * Initialize token from URL hash without leaving residue in address bar or history.
   * @returns {boolean} Whether a token was found.
   */
  initTokenFromHash() {
    if (typeof window === 'undefined' || !window.location) return false;
    try {
      const hash = window.location.hash.slice(1);
      const params = new URLSearchParams(hash);
      const token = params.get('token');
      if (token && typeof token === 'string' && token.length >= 32) {
        this._token = token;
      }
      const theme = params.get('theme');
      if (theme === 'dark' || theme === 'light') {
        this._initialTheme = theme;
      }
      // Immediately wipe fragment from location bar to avoid browser history / shoulder surfing leaks.
      if (window.history && window.history.replaceState) {
        window.history.replaceState(null, '', window.location.pathname);
      }
    } catch {
      // Ignore URL parsing errors
    }
    return Boolean(this._token);
  }

  /**
   * Check if client possesses an in-memory session token.
   * @returns {boolean}
   */
  hasToken() {
    return Boolean(this._token);
  }

  /**
   * Request read-only observation state.
   * @returns {Promise<object|null>}
   */
  async fetchObservation() {
    if (this._authTerminated) return null;
    if (this._busy) return null;
    this._busy = true;

    try {
      const headers = {};
      if (this._token) {
        headers['Authorization'] = `Bearer ${this._token}`;
      }

      const response = await fetch('/api/observe', {
        method: 'GET',
        headers,
        cache: 'no-store'
      });

      if (response.status === 401 || response.status === 403) {
        let rule = 'auth-denied';
        try {
          const body = await response.json();
          rule = body.error || rule;
        } catch {
          // ignore json parse error
        }
        this._authTerminated = true;
        this.stopPolling();
        this.onAuthError?.(response.status, rule);
        return null;
      }

      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText}`);
      }

      const data = await response.json();
      this.onData?.(data);
      return data;
    } catch (err) {
      this.onConnectionError?.(err);
      return null;
    } finally {
      this._busy = false;
    }
  }

  /**
   * Probe or dispatch a command to the backend.
   * Real backend responds with 405 when command adapter is unverified / unavailable.
   * @param {string} action
   * @param {object} [payload={}]
   * @returns {Promise<{ ok: boolean, status: number, error?: string, result?: any }>}
   */
  async sendCommand(action, payload = {}) {
    if (this._authTerminated) {
      return { ok: false, status: 401, error: 'Chưa xác thực hoặc token đã hết hiệu lực' };
    }

    try {
      const headers = { 'Content-Type': 'application/json' };
      if (this._token) {
        headers['Authorization'] = `Bearer ${this._token}`;
      }

      const response = await fetch('/api/command', {
        method: 'POST',
        headers,
        body: JSON.stringify({ action, ...payload })
      });

      if (response.status === 405) {
        let message = 'Command adapter unavailable; no action dispatched';
        try {
          const body = await response.json();
          if (body.error) message = body.error;
        } catch {
          // ignore json error
        }
        return { ok: false, status: 405, error: message };
      }

      if (response.status === 401 || response.status === 403) {
        return { ok: false, status: response.status, error: 'Thao tác bị từ chối do không đủ thẩm quyền (Origin/Host/Token)' };
      }

      if (!response.ok) {
        return { ok: false, status: response.status, error: `Lỗi HTTP ${response.status}` };
      }

      const result = await response.json();
      return { ok: true, status: response.status, result };
    } catch (err) {
      return { ok: false, status: 0, error: err.message || 'Không thể kết nối tới server' };
    }
  }

  /**
   * Probe inspect endpoint (e.g. diff or logs).
   * @param {'diff'|'logs'} type
   * @param {string} target
   * @returns {Promise<{ ok: boolean, status: number, data?: any, error?: string }>}
   */
  async inspect(type, target) {
    try {
      const headers = {};
      if (this._token) headers['Authorization'] = `Bearer ${this._token}`;

      const response = await fetch(`/api/${type}?target=${encodeURIComponent(target)}`, {
        method: 'GET',
        headers
      });

      if (response.status === 404) {
        return { ok: false, status: 404, error: `Endpoint /api/${type} chưa được backend hỗ trợ ở chế độ read-only (HTTP 404)` };
      }

      if (!response.ok) {
        return { ok: false, status: response.status, error: `Lỗi HTTP ${response.status}` };
      }

      const data = await response.json();
      return { ok: true, status: 200, data };
    } catch (err) {
      return { ok: false, status: 0, error: err.message || 'Không thể kết nối' };
    }
  }

  /**
   * Start recurring background polling.
   */
  startPolling() {
    this.stopPolling();
    if (this._authTerminated) return;
    this._pollTimer = setInterval(() => {
      void this.fetchObservation();
    }, this.pollIntervalMs);
  }

  /**
   * Stop recurring polling.
   */
  stopPolling() {
    if (this._pollTimer) {
      clearInterval(this._pollTimer);
      this._pollTimer = null;
    }
  }
}
