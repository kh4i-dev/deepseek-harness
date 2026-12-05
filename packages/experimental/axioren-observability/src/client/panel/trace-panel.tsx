import type { ReactNode } from 'react'
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { AxiorenSpan, SpanStatus } from '../../types.ts'
import type { AxiorenKey } from '../locales.ts'
import { eventTypeOf } from '../span-view.ts'

interface TracePanelProps {
  spans: readonly AxiorenSpan[]
  t: TranslateNS<'axioren'>
}

/** Locale key for each span status label. */
const STATUS_KEYS: Record<SpanStatus, AxiorenKey> = {
  ok: 'statusOk',
  error: 'statusError',
  aborted: 'statusAborted',
}

interface TraceNode {
  span: AxiorenSpan
  children: TraceNode[]
}

/**
 * Nest spans by their real lifecycle parent: a span whose parentSpanId names
 * a span in this list becomes its child; everything else (or an unlinked
 * parent) is a root. Roots keep sequence order, children keep sequence order.
 */
function buildTree(spans: readonly AxiorenSpan[]): TraceNode[] {
  const nodes = new Map<string, TraceNode>(spans.map(span => [span.spanId, { span, children: [] }]))
  const roots: TraceNode[] = []
  for (const node of nodes.values()) {
    const parent = node.span.parentSpanId !== undefined ? nodes.get(node.span.parentSpanId) : undefined
    if (parent === undefined || parent === node) roots.push(node)
    else parent.children.push(node)
  }
  return roots
}

function TraceRow({ node, t }: { node: TraceNode; t: TranslateNS<'axioren'> }): ReactNode {
  const { span } = node
  return (
    <li className="axioren-trace-item" data-status={span.status}>
      <span className="axioren-kind">{eventTypeOf(span)}</span>
      <span className={`axioren-status axioren-status--${span.status}`}>{t(STATUS_KEYS[span.status])}</span>
      <time className="axioren-start">{new Date(span.timestamp).toLocaleTimeString()}</time>
      <span className="axioren-duration">{span.duration === undefined ? '—' : `${span.duration} ${t('msUnit')}`}</span>
      {node.children.length > 0 ? (
        <ul className="axioren-trace-children">
          {node.children.map(child => <TraceRow key={child.span.spanId} node={child} t={t} />)}
        </ul>
      ) : null}
    </li>
  )
}

/** Trace tab: spans in their real parent/child hierarchy (turn nests its tools). */
export function TracePanel({ spans, t }: TracePanelProps): ReactNode {
  const tree = buildTree(spans)
  return (
    <section className="axioren-trace-panel">
      <ul className="axioren-trace-tree">
        {tree.map(node => <TraceRow key={node.span.spanId} node={node} t={t} />)}
      </ul>
    </section>
  )
}
