import React from 'react'
import type { ModelsCatalog, PlannedPart } from '../types.ts'
import { EX_SHORT_NAME } from '../styles.ts'
import { isValidModelId, readAssignment } from '../state/plan-assignment.ts'
import type { PartAssignment } from '../state/plan-assignment.ts'
import { useCliModels } from '../state/swarm-store.ts'

const NATIVE = 'native'

/** Worker and model pickers for one part of the plan preview. */
export function PlanPartAssignment({
  part,
  listId,
  targetApp,
  catalog,
  disabled,
  onAssign,
}: {
  part: PlannedPart
  /** Unique DOM id for this row's model suggestions. */
  listId: string
  targetApp: string
  catalog: ModelsCatalog
  disabled: boolean
  onAssign: (next: PartAssignment) => void
}) {
  const { agent, model } = readAssignment(part, targetApp === NATIVE ? null : targetApp)
  const agents = catalog.byoaAgents ?? []
  const entry = agents.find((a) => a.id === agent)
  // Native and DSH workers are not BYOA CLI agents; only those adapters own a CLI model catalog.
  const cli = useCliModels(entry ? agent : null)
  const modelSupported = agent === null || entry?.supportsModel !== false
  const suggestions = entry ? cli.models : catalog.models.map((m) => m.id)
  const invalid = model !== null && !isValidModelId(model)
  const label = part.title ?? part.name ?? 'part'
  const hint = !modelSupported
    ? 'This CLI always uses its own default model'
    : invalid
      ? 'Model ids use letters, digits and . _ : / @ # + ~ [ ] -'
      : (cli.error ?? 'Leave empty to use the default model')

  return (
    <span className="ax-part-assign" data-axio-part-assign={part.name}>
      <select
        className="ax-target-select"
        aria-label={`Worker for ${label}`}
        disabled={disabled}
        value={agent ?? NATIVE}
        onChange={(e) => onAssign({ agent: e.target.value === NATIVE ? null : e.target.value, model: null })}
      >
        <option value={NATIVE}>Native</option>
        {agent !== null && !entry ? <option value={agent}>{EX_SHORT_NAME[agent] ?? agent}</option> : null}
        {agents.map((a) => (
          <option key={a.id} value={a.id} disabled={!a.available}>{`${a.displayName ?? a.id}${a.available ? '' : ' (off)'}`}</option>
        ))}
      </select>
      <input
        className="ax-target-select ax-part-model"
        type="text"
        list={listId}
        aria-label={`Model for ${label}`}
        aria-invalid={invalid}
        placeholder={entry?.defaultModel ?? 'Default model'}
        title={hint}
        disabled={disabled || !modelSupported}
        value={model ?? ''}
        onChange={(e) => onAssign({ agent, model: e.target.value.trim() || null })}
      />
      <datalist id={listId}>
        {suggestions.map((id) => <option key={id} value={id} />)}
      </datalist>
    </span>
  )
}
