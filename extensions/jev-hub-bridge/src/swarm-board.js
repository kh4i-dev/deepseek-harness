// swarm-board.js — P7 Peer-to-peer Shared Message Board backed exclusively by
// the canonical bridge event log (`axio.swarm.message`). No secondary store.

const MAX_BODY_CHARS = 2000

/**
 * Shared message board enabling parallel workers inside one goal to exchange
 * interface contracts (DOM IDs, exported functions, API routes) durably.
 */
export class SwarmBoard {
  /**
   * @param {object} options
   * @param {import('./store.js').BridgeStore} options.store Canonical event store.
   * @param {(type: string, opts: { goalId?: string|null, taskId?: string|null, payload?: object }) => object} options.emitEvent Single-writer event append callback.
   */
  constructor({ store, emitEvent }) {
    if (!store || typeof emitEvent !== 'function') {
      throw new Error('SwarmBoard requires store and emitEvent')
    }
    this.store = store
    this.emitEvent = emitEvent
  }

  /**
   * Append a peer message to the canonical journal under `axio.swarm.message`.
   * @param {object} msg
   * @param {string} msg.goalId Owning goal identifier.
   * @param {string | null} [msg.taskId] Sending task identifier.
   * @param {string} msg.from Sender role or part name.
   * @param {string} [msg.to='all'] Target part name or `'all'`.
   * @param {string} [msg.topic='contract'] Short topic tag (`contract`, `question`, `status`, `blocker`).
   * @param {string} msg.body Message body (trimmed, bounded to 2000 chars).
   */
  post({ goalId, taskId = null, from, to = 'all', topic = 'contract', body } = {}) {
    if (typeof goalId !== 'string' || !goalId.trim()) {
      throw new Error('SwarmBoard.post requires a nonempty goalId')
    }
    if (typeof from !== 'string' || !from.trim()) {
      throw new Error('SwarmBoard.post requires a nonempty from')
    }
    if (typeof body !== 'string' || !body.trim()) {
      throw new Error('SwarmBoard.post requires a nonempty body')
    }
    const cleanTo = typeof to === 'string' && to.trim() ? to.trim() : 'all'
    const cleanTopic = typeof topic === 'string' && topic.trim() ? topic.trim().slice(0, 48) : 'contract'
    const cleanBody = body.trim().slice(0, MAX_BODY_CHARS)
    const payload = {
      from: from.trim(),
      to: cleanTo,
      topic: cleanTopic,
      body: cleanBody,
    }
    const ev = this.emitEvent('axio.swarm.message', {
      goalId: goalId.trim(),
      taskId: typeof taskId === 'string' && taskId.trim() ? taskId.trim() : null,
      payload,
    })
    return {
      ok: true,
      seq: ev.seq,
      message: {
        seq: ev.seq,
        at: ev.at,
        goalId: ev.goalId,
        taskId: ev.taskId ?? null,
        ...payload,
      },
    }
  }

  /**
   * Read peer messages for a goal directly from canonical events.
   * @param {object} query
   * @param {string} query.goalId Goal identifier to filter.
   * @param {number} [query.sinceSeq=0] Return messages strictly after this sequence.
   * @param {string | null} [query.to=null] Optional recipient filter (`all`, matching `to`, or matching `from`).
   * @param {number} [query.limit=50] Maximum messages returned.
   */
  read({ goalId, sinceSeq = 0, to = null, limit = 50 } = {}) {
    if (typeof goalId !== 'string' || !goalId.trim()) {
      return { ok: false, error: 'goalId is required', headSeq: this.store.eventSeq ?? 0, messages: [] }
    }
    const targetGoal = goalId.trim()
    const afterSeq = Number.isFinite(Number(sinceSeq)) && Number(sinceSeq) >= 0 ? Number(sinceSeq) : 0
    const cap = Number.isInteger(limit) && limit > 0 ? Math.min(limit, 500) : 50
    const filterTo = typeof to === 'string' && to.trim() ? to.trim() : null
    const rawEvents = this.store.eventsSince(afterSeq, 200000)
    const messages = []
    for (const e of rawEvents) {
      if (e.type !== 'axio.swarm.message' || e.goalId !== targetGoal) continue
      const p = e.payload ?? {}
      const msgTo = typeof p.to === 'string' ? p.to : 'all'
      const msgFrom = typeof p.from === 'string' ? p.from : 'unknown'
      if (filterTo && msgTo !== 'all' && msgTo !== filterTo && msgFrom !== filterTo) continue
      messages.push({
        seq: e.seq,
        at: e.at,
        goalId: e.goalId,
        taskId: e.taskId ?? null,
        from: msgFrom,
        to: msgTo,
        topic: typeof p.topic === 'string' ? p.topic : 'contract',
        body: typeof p.body === 'string' ? p.body : '',
      })
    }
    const sliced = messages.slice(-cap)
    return {
      ok: true,
      goalId: targetGoal,
      headSeq: this.store.eventSeq ?? 0,
      messages: sliced,
    }
  }
}
