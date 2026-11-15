/**
 * UI Component Renderers for Mission Control
 * Builds accessible DOM nodes with strict honest representation of runtime state.
 */

/** Helper to create DOM element with attributes and text */
export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, val] of Object.entries(attrs)) {
    if (key === 'className' || key === 'class') {
      node.className = val;
    } else if (key.startsWith('on') && typeof val === 'function') {
      node.addEventListener(key.slice(2).toLowerCase(), val);
    } else if (key === 'text') {
      node.textContent = String(val);
    } else if (key === 'html') {
      node.innerHTML = String(val);
    } else if (val !== null && val !== undefined && val !== false) {
      node.setAttribute(key, val === true ? '' : String(val));
    }
  }
  const childArr = Array.isArray(children) ? children : [children];
  for (const child of childArr) {
    if (child === null || child === undefined) continue;
    if (typeof child === 'string' || typeof child === 'number') {
      node.appendChild(document.createTextNode(String(child)));
    } else if (child instanceof Node) {
      node.appendChild(child);
    }
  }
  return node;
}

/**
 * Render Fleet Worker Cards.
 * Process existence is never presented as an active agent heartbeat.
 * @param {Array<object>} fleet
 * @param {HTMLElement} container
 */
export function renderFleet(fleet, container) {
  container.innerHTML = '';
  if (!Array.isArray(fleet) || fleet.length === 0) {
    container.appendChild(el('div', { class: 'muted', text: 'Chưa có thông tin tiến trình worker.' }));
    return;
  }

  for (const w of fleet) {
    const isObserved = w.availability === 'Process observed' || (Array.isArray(w.processes) && w.processes.length > 0);
    const badgeClass = isObserved ? 'badge badge-observed' : 'badge badge-not-observed';
    const badgeText = isObserved ? 'Process observed' : 'Process not observed';

    const card = el('div', { class: 'worker' }, [
      el('div', { class: 'worker-header' }, [
        el('h3', { text: w.worker || 'Worker' }),
        el('span', { class: badgeClass, role: 'status', text: badgeText })
      ]),
      el('dl', { class: 'metrics' }, [
        el('dt', { text: 'Status' }),
        el('dd', { class: w.status === 'UNKNOWN' ? 'unknown' : '', text: w.status || 'UNKNOWN' }),

        el('dt', { text: 'Model' }),
        el('dd', { class: w.model === 'UNKNOWN' ? 'unknown' : '', text: w.model || 'UNKNOWN' }),

        el('dt', { text: 'Quota' }),
        el('dd', { class: w.quota === 'UNKNOWN' ? 'unknown' : '', text: w.quota || 'UNKNOWN' }),

        el('dt', { text: 'Task / Session' }),
        el('dd', { class: 'unknown', text: w.session || w.task || 'UNKNOWN' }),

        el('dt', { text: 'Owner' }),
        el('dd', { class: 'unknown', text: w.owner || 'UNKNOWN' }),

        el('dt', { text: 'Heartbeat' }),
        el('dd', { class: 'unknown', text: w.heartbeat ? new Date(w.heartbeat).toLocaleTimeString() : 'UNKNOWN' }),

        el('dt', { text: 'Worktree' }),
        el('dd', { class: 'unknown', text: w.worktree || 'UNKNOWN' }),

        el('dt', { text: 'Processes' }),
        el('dd', { text: Array.isArray(w.processes) && w.processes.length > 0 ? w.processes.join(', ') : 'None' })
      ])
    ]);

    container.appendChild(card);
  }
}

/**
 * Canonical task status to board column mapping.
 * Never drops an unrecognized status — maps unknown statuses to 'Unmapped / Khác'.
 */
export const STATUS_COLUMN_MAP = {
  accepted: 'Backlog',
  queued: 'Assigned',
  running: 'Running',
  recovering: 'Running',
  verifying: 'Review',
  done: 'Done',
  blocked: 'Blocked',
  failed: 'Blocked',
  interrupted: 'Blocked',
  cancelled: 'Blocked'
};

export const BOARD_COLUMNS = [
  'Backlog',
  'Assigned',
  'Running',
  'Review',
  'Done',
  'Blocked',
  'Unmapped / Khác'
];

/**
 * Render Orchestration Task Board.
 * @param {object|null} registry
 * @param {HTMLElement} container
 * @param {object} callbacks
 */
export function renderBoard(registry, container, callbacks = {}) {
  container.innerHTML = '';
  const tasks = registry?.projection?.tasks || [];

  for (const colName of BOARD_COLUMNS) {
    const matchingTasks = tasks.filter(t => {
      const mapped = STATUS_COLUMN_MAP[t.status];
      if (colName === 'Unmapped / Khác') {
        return !mapped;
      }
      return mapped === colName;
    });

    const colEl = el('div', { class: 'column' }, [
      el('div', { class: 'column-header' }, [
        el('h3', { text: colName }),
        el('span', { class: 'column-count', text: String(matchingTasks.length) })
      ])
    ]);

    const listEl = el('div', { class: 'task-list' });
    if (matchingTasks.length === 0) {
      listEl.appendChild(el('div', { class: 'faint', text: 'Trống' }));
    } else {
      for (const t of matchingTasks) {
        // Honest task naming: use projection name, title, or fallback to taskId
        const taskName = t.name || t.title || t.taskId;
        const statusBadgeClass = `badge badge-status badge-status-${t.status || 'unknown'}`;

        const taskCard = el('div', { class: 'task' }, [
          el('div', { class: 'task-header' }, [
            el('span', { class: 'task-name', text: taskName }),
            el('span', { class: statusBadgeClass, text: t.status || 'unknown' })
          ]),
          el('div', { class: 'task-meta' }, [
            el('span', { text: `ID: ${t.taskId}` }),
            el('span', { text: `· Executor: ${t.executor?.id || 'N/A'}` }),
            t.kind ? el('span', { text: `· Kind: ${t.kind}` }) : null
          ]),
          el('div', { class: 'task-actions' }, [
            el('button', {
              type: 'button',
              text: 'Chi tiết',
              onClick: () => callbacks.onInspectTask?.(t)
            }),
            el('button', {
              type: 'button',
              text: 'Reassign',
              title: callbacks.commandEnabled ? 'Thử gửi lệnh reassign tới command API' : 'Bị vô hiệu hóa cho tới khi có command adapter',
              disabled: callbacks.commandEnabled ? null : true,
              onClick: () => callbacks.onCommand?.('reassign', { taskId: t.taskId })
            }),
            el('button', {
              type: 'button',
              class: 'danger',
              text: 'Hủy',
              title: callbacks.commandEnabled ? 'Thử gửi lệnh hủy tới command API' : 'Bị vô hiệu hóa cho tới khi có command adapter',
              disabled: callbacks.commandEnabled ? null : true,
              onClick: () => callbacks.onCommand?.('cancel', { taskId: t.taskId })
            })
          ])
        ]);

        listEl.appendChild(taskCard);
      }
    }

    colEl.appendChild(listEl);
    container.appendChild(colEl);
  }
}

/**
 * Parse Git porcelain worktree output into structured records.
 * @param {string} raw
 * @returns {Array<{ path: string, head: string, branch: string, isBare: boolean }>}
 */
export function parseWorktrees(raw) {
  if (!raw || typeof raw !== 'string') return [];
  const entries = [];
  let current = {};

  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (current.path) entries.push(current);
      current = {};
      continue;
    }
    if (trimmed.startsWith('worktree ')) {
      current.path = trimmed.slice(9).trim();
    } else if (trimmed.startsWith('HEAD ')) {
      current.head = trimmed.slice(5).trim();
    } else if (trimmed.startsWith('branch ')) {
      current.branch = trimmed.slice(7).replace('refs/heads/', '').trim();
    } else if (trimmed === 'bare') {
      current.isBare = true;
    } else if (trimmed === 'detached') {
      current.isDetached = true;
    }
  }
  if (current.path) entries.push(current);
  return entries;
}

/**
 * Render Integration Queue Worktrees.
 * @param {string} rawWorktrees
 * @param {HTMLElement} container
 * @param {object} callbacks
 */
export function renderWorktrees(rawWorktrees, container, callbacks = {}) {
  container.innerHTML = '';
  const list = parseWorktrees(rawWorktrees);

  if (list.length === 0) {
    container.appendChild(el('p', { class: 'muted', text: 'Chưa có dữ liệu worktree từ Git.' }));
    return;
  }

  const table = el('table', { class: 'worktrees-table' }, [
    el('thead', {}, [
      el('tr', {}, [
        el('th', { text: 'Đường dẫn Worktree' }),
        el('th', { text: 'Nhánh' }),
        el('th', { text: 'HEAD' }),
        el('th', { text: 'Thao tác' })
      ])
    ])
  ]);

  const tbody = el('tbody');
  for (const w of list) {
    tbody.appendChild(el('tr', {}, [
      el('td', {}, [el('code', { text: w.path })]),
      el('td', { text: w.branch || (w.isDetached ? '(detached HEAD)' : (w.isBare ? '(bare)' : 'UNKNOWN')) }),
      el('td', {}, [el('code', { text: (w.head || '').slice(0, 8) || 'N/A' })]),
      el('td', {}, [
        el('div', { style: 'display: flex; gap: 6px;' }, [
          el('button', {
            type: 'button',
            text: 'Diff',
            title: 'Xem diff từ backend',
            onClick: () => callbacks.onInspect?.('diff', w.path)
          }),
          el('button', {
            type: 'button',
            text: 'Log',
            title: 'Xem commit log từ backend',
            onClick: () => callbacks.onInspect?.('logs', w.path)
          })
        ])
      ])
    ]));
  }

  table.appendChild(tbody);
  container.appendChild(table);
}

/**
 * Render Runtime Evidence receipts.
 * @param {Array<object>} evidence
 * @param {HTMLElement} container
 */
export function renderEvidence(evidence, container) {
  container.innerHTML = '';
  if (!Array.isArray(evidence) || evidence.length === 0) {
    container.appendChild(el('p', { class: 'muted', text: 'Chưa có evidence receipt trong thư mục được cấu hình.' }));
    return;
  }

  for (const item of evidence) {
    const details = el('details', {}, [
      el('summary', { text: `Receipt: ${item.name}` }),
      el('pre', { text: JSON.stringify(item.data, null, 2) })
    ]);
    container.appendChild(details);
  }
}
