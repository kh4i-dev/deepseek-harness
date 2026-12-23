/**
 * Bridge journal poller (P4 E02-A) — reads the canonical AXIOREN journal that
 * `axioren-orchestrator` writes and feeds each new traceable event to the span
 * mapper. The journal is the authoritative record; this poller only DERIVES
 * telemetry from it and never writes. File tailing by sequence: each poll
 * re-reads the file, dispatches events with `seq > lastSeq`, and tolerates a
 * torn tail (the writer truncates and rewrites on append).
 */
import { readFileSync, existsSync } from 'node:fs'

/** One canonical journal event as written by the bridge store. */
export interface BridgeJournalEvent {
  readonly seq: number
  readonly at: string
  readonly type: string
  readonly goalId?: string
  readonly taskId?: string
  readonly payload?: Record<string, unknown>
}

/**
 * Tail one bridge events JSONL file and dispatch each appended event to `onEvent`.
 * Polling fast-forwards to the current head at `start()`, so only events appended
 * after this poller starts are dispatched.
 */
export class BridgeJournalPoller {
  private timer: ReturnType<typeof setInterval> | undefined
  private lastSeq = -1
  private stopped = false

  constructor(
    private readonly eventsPath: string,
    private readonly intervalMs: number,
    private readonly onEvent: (event: BridgeJournalEvent) => void,
  ) {}

  /** Start polling; events after the current journal head are dispatched. */
  start(): void {
    if (this.stopped || this.timer !== undefined) return
    // Fast-forward past the existing journal so a restart does not re-derive
    // spans the store already holds; only NEW events flow after this point.
    this.lastSeq = this.readHead()
    this.timer = setInterval(() => this.poll(), this.intervalMs)
  }

  /** Stop polling and release the timer; dispatched events do not rewind on restart. */
  stop(): void {
    this.stopped = true
    if (this.timer !== undefined) { clearInterval(this.timer); this.timer = undefined }
  }

  private readHead(): number {
    try {
      const events = this.readAll()
      return events.reduce((max, event) => Math.max(max, event.seq), -1)
    } catch { return -1 }
  }

  private readAll(): BridgeJournalEvent[] {
    if (!existsSync(this.eventsPath)) return []
    const raw = readFileSync(this.eventsPath, 'utf8')
    const events: BridgeJournalEvent[] = []
    for (const line of raw.split('\n')) {
      if (line.trim() === '') continue
      try {
        const parsed = JSON.parse(line) as BridgeJournalEvent
        if (typeof parsed.seq === 'number' && typeof parsed.type === 'string') events.push(parsed)
      } catch { /* torn tail line — the writer truncates and rewrites; skip */ }
    }
    return events
  }

  private poll(): void {
    if (this.stopped) return
    let events: BridgeJournalEvent[]
    try { events = this.readAll() } catch { return }
    for (const event of events) {
      if (event.seq <= this.lastSeq) continue
      this.lastSeq = event.seq
      try { this.onEvent(event) } catch { /* one bad mapping must not kill the poller */ }
    }
  }
}
