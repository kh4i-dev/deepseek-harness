import React, { useEffect, useState } from 'react'
import type { ModelCooldown } from '../types.ts'
import { EX_SHORT_NAME } from '../styles.ts'
import { orchestration, useStoreValue } from '../state/swarm-store.ts'

const NONE: readonly ModelCooldown[] = []

function modelsLabel(models: string): string {
  if (models.endsWith('/*')) return `all ${models.slice(0, -2)} models`
  if (models.endsWith('/*-free')) return `free ${models.slice(0, -'/*-free'.length)} models`
  return models
}

/** Lists the models that are out of quota and when each is tried again; renders nothing when there are none. */
export function ModelCooldowns() {
  const cooldowns = useStoreValue(orchestration, (s) => s.data?.modelCooldowns ?? NONE)
  const [now, setNow] = useState(() => Date.now())
  const open = cooldowns.filter((entry) => Date.parse(entry.until) > now)
  const nextEnd = open.length > 0 ? Math.min(...open.map((entry) => Date.parse(entry.until))) : null

  // The bridge sends no event when a cooldown ends, so the list removes it on time by itself.
  useEffect(() => {
    if (nextEnd === null) return undefined
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, nextEnd - Date.now()) + 50)
    return () => clearTimeout(timer)
  }, [nextEnd])

  if (open.length === 0) return null
  return (
    <ul className="ax-cooldowns" aria-label="Models out of quota" data-axio-cooldowns="true">
      {open.map((entry) => (
        <li key={`${entry.agent}:${entry.models}`} className="ax-caption" title={entry.code ?? undefined}>
          <span className="ax-dot" data-kind="warning" aria-hidden="true" />
          <span>
            {`${EX_SHORT_NAME[entry.agent] ?? entry.agent}: ${modelsLabel(entry.models)} out of quota, next try `}
            <time dateTime={entry.until}>{new Date(entry.until).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
          </span>
        </li>
      ))}
    </ul>
  )
}
