/**
 * Protocol between the host collector and the client dashboard: one rpc
 * channel with typed request/response payloads. The client validates the
 * response envelope with zod; span payloads are produced by this package's
 * own host face, so only the envelope is re-checked on the wire.
 */
import { z } from 'zod'
import type { AxiorenSpan } from './types.ts'

/** Rpc channel served by the host collector. */
export const AXIOREN_CHANNEL = '/axioren-observability'

/** Rpc method returning spans recorded after a cursor. */
export const AXIOREN_SPANS = 'spans.list'

/** Request for `spans.list`. */
export interface SpansRequest {
  /** Session whose spans are requested. */
  sessionId: string
  /** Return spans with `sequence` strictly greater than this cursor; `-1` for all. */
  sinceSeq: number
}

/** Zod validation for a `spans.list` request payload. */
export const spansRequestSchema = z.object({
  sessionId: z.string().min(1),
  sinceSeq: z.number().int().min(-1),
})

/** Response for `spans.list`. */
export interface SpansResponse {
  readonly spans: readonly AxiorenSpan[]
  /** Cursor to pass as `sinceSeq` on the next call. */
  readonly cursor: number
}

/** Zod validation for the `spans.list` response envelope. */
export const spansResponseSchema = z.object({
  spans: z.array(z.custom<AxiorenSpan>(
    value => typeof value === 'object' && value !== null && 'spanId' in value && 'sequence' in value,
  )),
  cursor: z.number().int().min(-1),
})
