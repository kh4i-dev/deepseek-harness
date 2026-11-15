/**
 * Mission Control Main Application Controller
 */
import { MissionControlApi } from './api.js';
import {
  renderFleet,
  renderBoard,
  renderWorktrees,
  renderEvidence,
  el
} from './components.js';

export class MissionControlApp {
  constructor() {
    this.api = null;
    this.latestData = null;
    this.isStale = false;
    this.theme = 'light';
    this.commandsEnabled = false;
  }

  init() {
    this.initApi();
    this.initTheme(this.api?._initialTheme);
    this.bindEvents();
    this.applyCommandAvailability();
    void this.api.fetchObservation();
    this.api.startPolling();
  }

  /**
   * Coordinating controls stay disabled until the backend confirms a command
   * adapter. Probing is the only affordance that stays enabled, because it is
   * what reveals whether that adapter exists.
   */
  applyCommandAvailability() {
    const assign = document.getElementById('assign-btn');
    if (assign) assign.disabled = !this.commandsEnabled;
    for (const button of document.querySelectorAll('.emergency-actions button[data-action]')) {
      button.disabled = !this.commandsEnabled;
    }
  }

  initTheme(preferredTheme) {
    const root = document.documentElement;
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    const theme = preferredTheme || (prefersDark ? 'dark' : 'light');
    this.setTheme(theme);
  }

  setTheme(theme) {
    this.theme = theme;
    const root = document.documentElement;
    const themeBtn = document.getElementById('theme-toggle');
    if (theme === 'dark') {
      root.classList.add('dark');
      if (document.body) document.body.classList.add('dark');
      if (themeBtn) {
        themeBtn.setAttribute('aria-pressed', 'true');
        themeBtn.textContent = 'Giao diện: Tối';
      }
    } else {
      root.classList.remove('dark');
      if (document.body) document.body.classList.remove('dark');
      if (themeBtn) {
        themeBtn.setAttribute('aria-pressed', 'false');
        themeBtn.textContent = 'Giao diện: Sáng';
      }
    }
  }

  toggleTheme() {
    this.setTheme(this.theme === 'dark' ? 'light' : 'dark');
  }

  initApi() {
    this.api = new MissionControlApi({
      pollIntervalMs: 8000,
      onData: (data) => this.handleData(data),
      onAuthError: (status, rule) => this.handleAuthError(status, rule),
      onConnectionError: (err) => this.handleConnectionError(err)
    });

    const hasToken = this.api.initTokenFromHash();
    if (!hasToken) {
      this.setStatusBanner(
        'Cần URL phiên chứa token (#token=...) để xác thực với loopback server. Quan sát đang chạy không xác thực.',
        'warning'
      );
    }
  }

  handleData(data) {
    this.latestData = data;
    this.isStale = false;
    this.updateConnectivityStatus('live', 'Quan sát lúc ' + new Date(data.observedAt).toLocaleTimeString() + ' · tự cập nhật mỗi 8s');
    this.clearStaleWarning();

    const fleetContainer = document.getElementById('fleet');
    if (fleetContainer) renderFleet(data.fleet, fleetContainer);

    const boardContainer = document.getElementById('board');
    if (boardContainer) {
      renderBoard(data.registry, boardContainer, {
        commandEnabled: this.commandsEnabled,
        onInspectTask: (t) => this.showModal('Task ' + t.taskId + ': ' + (t.name || t.title || t.taskId), JSON.stringify(t, null, 2)),
        onCommand: (action, payload) => this.handleCommandAction(action, payload)
      });
    }

    const regStatus = document.getElementById('registry-status');
    if (regStatus) {
      if (data.registry) {
        regStatus.textContent = 'Nguồn canonical: ' + data.registry.source + ' (v' + (data.registry.projection?.version || 1) + ', ' + (data.registry.projection?.eventCount || 0) + ' events)';
      } else {
        regStatus.textContent = 'Registry chưa kết nối. Không tạo task giả hoặc nguồn dữ liệu thay thế.';
      }
    }

    const gitSummary = document.getElementById('git-summary');
    if (gitSummary) {
      const integration = data.integration;
      gitSummary.textContent = integration
        ? 'Checkout: ' + integration.checkout
          + (integration.commits ? '\nCommit gần nhất:\n' + integration.commits : '')
          + (integration.changedFiles ? '\nThay đổi chưa xác minh:\n' + integration.changedFiles : '')
          + (integration.readiness ? '\n' + integration.readiness : '')
        : 'Git observation unavailable';
    }

    const gitContainer = document.getElementById('git-worktrees');
    if (gitContainer) {
      renderWorktrees(data.worktrees, gitContainer, {
        onInspect: (type, target) => this.handleInspect(type, target)
      });
    }

    const rawGit = document.getElementById('git-raw');
    if (rawGit) rawGit.textContent = data.worktrees || 'Git observation unavailable';

    const evidenceContainer = document.getElementById('evidence');
    if (evidenceContainer) renderEvidence(data.evidence, evidenceContainer);

    const rawRegistry = document.getElementById('raw-registry');
    if (rawRegistry) rawRegistry.textContent = JSON.stringify(data.registry, null, 2);

    const errorsContainer = document.getElementById('errors');
    if (errorsContainer) {
      errorsContainer.innerHTML = '';
      if (Array.isArray(data.errors) && data.errors.length > 0) {
        for (const err of data.errors) {
          errorsContainer.appendChild(
            el('div', { class: 'notice error', role: 'alert', text: '[' + err.source + '] ' + err.message })
          );
        }
      }
    }
  }

  handleAuthError(status, rule) {
    this.isStale = true;
    this.latestData = null;
    this.clearObservation('Không có quan sát runtime mới.');
    this.updateConnectivityStatus('disconnected', 'Xác thực bị từ chối (' + status + ' - ' + rule + '). Polling đã dừng.');
    this.showStaleWarning('Mất quyền xác thực (HTTP ' + status + ' — rule: ' + rule + '). Phiên yêu cầu URL mang token hợp lệ (#token=...). Không có quan sát nào được giữ lại như dữ liệu live.');
  }

  /**
   * Drop every observation pane so a revoked session never leaves earlier
   * readings on screen where they could be read as current.
   * @param {string} fleetMessage Message that replaces the fleet cards.
   */
  clearObservation(fleetMessage) {
    const fleet = document.getElementById('fleet');
    if (fleet) fleet.replaceChildren(el('div', { class: 'muted', text: fleetMessage }));

    const board = document.getElementById('board');
    if (board) board.replaceChildren();

    const registryStatus = document.getElementById('registry-status');
    if (registryStatus) registryStatus.textContent = 'Registry chưa kết nối. Không tạo task giả hoặc nguồn dữ liệu thay thế.';

    const gitSummary = document.getElementById('git-summary');
    if (gitSummary) gitSummary.textContent = 'Git observation unavailable';

    const gitWorktrees = document.getElementById('git-worktrees');
    if (gitWorktrees) gitWorktrees.textContent = 'Git observation unavailable';

    const rawGit = document.getElementById('git-raw');
    if (rawGit) rawGit.textContent = '';

    const evidence = document.getElementById('evidence');
    if (evidence) evidence.replaceChildren();

    const rawRegistry = document.getElementById('raw-registry');
    if (rawRegistry) rawRegistry.textContent = '';

    const errors = document.getElementById('errors');
    if (errors) errors.replaceChildren();
  }

  handleConnectionError(err) {
    this.isStale = true;
    this.updateConnectivityStatus('stale', 'Không thể kết nối (' + err.message + '). Đang thử lại...');
    this.showStaleWarning('Mất kết nối tới máy chủ quan sát (' + err.message + '). Dữ liệu hiển thị bên dưới có thể đã cũ.');
  }

  updateConnectivityStatus(state, message) {
    const timeEl = document.getElementById('time-indicator');
    if (!timeEl) return;
    timeEl.innerHTML = '';

    let pillClass = 'live-indicator live';
    let label = 'LIVE';
    if (state === 'stale') {
      pillClass = 'live-indicator stale';
      label = 'MẤT KẾT NỐI (STALE)';
    } else if (state === 'disconnected') {
      pillClass = 'live-indicator disconnected';
      label = 'CHƯA XÁC THỰC';
    }

    timeEl.appendChild(el('span', { class: pillClass, text: label }));
    timeEl.appendChild(el('span', { style: 'margin-left: 8px;', text: message }));
  }

  showStaleWarning(message) {
    let banner = document.getElementById('stale-banner');
    if (!banner) {
      banner = el('div', { id: 'stale-banner', class: 'stale-overlay', role: 'alert' });
      const main = document.querySelector('main');
      if (main) main.insertBefore(banner, main.children[1]);
    }
    banner.textContent = message;
    banner.style.display = 'block';

    const mainContent = document.getElementById('content-sections');
    if (mainContent) mainContent.classList.add('is-stale');
  }

  clearStaleWarning() {
    const banner = document.getElementById('stale-banner');
    if (banner) banner.style.display = 'none';
    const mainContent = document.getElementById('content-sections');
    if (mainContent) mainContent.classList.remove('is-stale');
  }

  setStatusBanner(message, type = 'info') {
    const container = document.getElementById('app-banner');
    if (container) {
      container.className = 'notice ' + type;
      container.textContent = message;
      container.style.display = 'block';
    }
  }

  async handleCommandAction(action, payload = {}) {
    const feedback = document.getElementById('command-feedback');
    if (feedback) {
      feedback.textContent = "Đang gửi lệnh '" + action + "' tới backend...";
      feedback.className = 'notice info';
      feedback.style.display = 'block';
    }

    const res = await this.api.sendCommand(action, payload);
    this.commandsEnabled = res.ok === true;
    this.applyCommandAvailability();
    if (!res.ok) {
      if (feedback) {
        feedback.className = 'notice';
        feedback.innerHTML = '<strong>Backend phản hồi (HTTP ' + res.status + '):</strong> ' + res.error + '. Command adapter với lease fencing chưa sẵn sàng hoặc đang ở chế độ read-only. Không có hành động nào được dispatch.';
      }
    } else {
      if (feedback) {
        feedback.className = 'notice info';
        feedback.textContent = "Lệnh '" + action + "' đã gửi thành công: " + JSON.stringify(res.result);
      }
      void this.api.fetchObservation();
    }
  }

  async handleInspect(type, target) {
    const res = await this.api.inspect(type, target);
    if (!res.ok) {
      this.showModal('Kiểm tra ' + type.toUpperCase() + ': ' + target, res.error + '\n\nBackend loopback hiện tại chỉ cung cấp API quan sát (/api/observe). Các endpoint /api/' + type + ' sẽ được kích hoạt khi adapter tương ứng được mount.');
    } else {
      this.showModal('Kết quả ' + type.toUpperCase() + ': ' + target, JSON.stringify(res.data, null, 2));
    }
  }

  showModal(title, content) {
    const dialog = document.getElementById('app-dialog');
    if (!dialog) return;
    document.getElementById('modal-title').textContent = title;
    document.getElementById('modal-content').textContent = content;
    dialog.showModal();
  }

  bindEvents() {
    const themeBtn = document.getElementById('theme-toggle');
    if (themeBtn) themeBtn.addEventListener('click', () => this.toggleTheme());

    const refreshBtn = document.getElementById('refresh-btn');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', async () => {
        refreshBtn.disabled = true;
        await this.api.fetchObservation();
        refreshBtn.disabled = false;
      });
    }

    const assignBtn = document.getElementById('assign-btn');
    const promptInput = document.getElementById('prompt');
    if (assignBtn) {
      assignBtn.addEventListener('click', () => {
        const text = promptInput?.value?.trim() || '';
        this.handleCommandAction('assign', { prompt: text });
      });
    }

    const probeBtn = document.getElementById('probe-btn');
    if (probeBtn) {
      probeBtn.addEventListener('click', () => {
        this.handleCommandAction('probe', {});
      });
    }

    const emergencyButtons = document.querySelectorAll('.emergency-actions button[data-action]');
    emergencyButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.getAttribute('data-action');
        if (action) this.handleCommandAction(action, {});
      });
    });

    const modalClose = document.getElementById('modal-close-btn');
    const dialog = document.getElementById('app-dialog');
    if (modalClose && dialog) {
      modalClose.addEventListener('click', () => dialog.close());
    }
  }
}
