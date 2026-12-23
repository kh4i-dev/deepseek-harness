import { isAllowedTaskEnvKey } from './executors/cli-env.js'
import { isValidCliModel } from './executors/cli-model.js'

/** Validate the complete caller-supplied task graph before durable admission. */
export class AdmissionError extends Error {
  constructor(message) { super(message); this.name = 'AdmissionError'; this.code = 'invalid-goal'; this.status = 422 }
}

/** Reject malformed task data, repeated identities, missing dependencies and cycles without effects. */
export function validateGoal(input) {
  const fail = (message) => { throw new AdmissionError(message) }
  const object = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
  if (!object(input) || typeof input.text !== 'string' || !input.text.trim()) fail('goal.text must be a nonempty string')
  if (input.goalId !== undefined && (typeof input.goalId !== 'string' || !input.goalId.trim())) fail('goalId must be a nonempty string')
  if (!Array.isArray(input.parts) || !input.parts.length) fail('parts must be a nonempty array')
  const names = new Map()
  for (const p of input.parts) {
    if (!object(p) || typeof p.name !== 'string' || !p.name.trim() || p.name !== p.name.trim()) fail('each part requires a nonempty, trimmed name')
    if (names.has(p.name)) fail(`duplicate task name: ${p.name}`)
    names.set(p.name, p)
    for (const field of ['kind', 'title', 'complexity']) if (p[field] !== undefined && typeof p[field] !== 'string') fail(`invalid ${field}: ${p.name}`)
    if (p.needsIndependentVerify !== undefined && typeof p.needsIndependentVerify !== 'boolean') fail('needsIndependentVerify must be boolean')
    if (p.toolNeeds !== undefined && (!Array.isArray(p.toolNeeds) || p.toolNeeds.some(n => typeof n !== 'string'))) fail('toolNeeds must contain strings')
    if (p.dependsOn !== undefined && (!Array.isArray(p.dependsOn) || p.dependsOn.some(n => typeof n !== 'string' || !n))) fail(`invalid dependsOn: ${p.name}`)
    if (p.depends_on !== undefined) fail('use dependsOn for task dependencies')
    if (p.maxAttempts !== undefined && (!Number.isInteger(p.maxAttempts) || p.maxAttempts < 1)) fail('maxAttempts must be a positive integer')
    if (p.tokenBudget !== undefined && p.tokenBudget !== null && (!Number.isInteger(p.tokenBudget) || p.tokenBudget < 0)) fail('tokenBudget must be a nonnegative integer')
    if (p.spec !== undefined && !object(p.spec)) fail(`invalid spec: ${p.name}`)
    const spec = p.spec ?? {}
    for (const field of ['description', 'plannerModel']) if (spec[field] !== undefined && typeof spec[field] !== 'string') fail(`invalid spec.${field}`)
    if (spec.model !== undefined && spec.model !== null && !isValidCliModel(spec.model)) fail(`invalid spec.model: ${p.name}`)
    if (spec.fallbackModels !== undefined && (!Array.isArray(spec.fallbackModels) || spec.fallbackModels.length > 10 || spec.fallbackModels.some((m) => !isValidCliModel(m) || m.startsWith('byoa:')))) fail(`invalid spec.fallbackModels: ${p.name}`)
    if (spec.pool !== undefined && (!Array.isArray(spec.pool) || spec.pool.some(n => typeof n !== 'string' || !n))) fail('pool must contain model identifiers')
    if (spec.verifyPlan !== undefined && !object(spec.verifyPlan)) fail('verifyPlan must be an object')
    if (spec.verify !== undefined) {
      if (!object(spec.verify)) fail(`invalid spec.verify: ${p.name}`)
      for (const [key, value] of Object.entries(spec.verify)) {
        if ((key !== 'types' && key !== 'vitest') || typeof value !== 'boolean') fail(`invalid spec.verify.${key}: ${p.name}`)
      }
    }
    if (spec.env !== undefined && (!object(spec.env) || Object.entries(spec.env).some(([key, value]) => !isAllowedTaskEnvKey(key) || typeof value !== 'string'))) fail(`invalid spec.env: ${p.name}`)
    if (spec.writes !== undefined && (!Array.isArray(spec.writes) || spec.writes.some(w => !object(w) || typeof w.path !== 'string' || !w.path || typeof w.content !== 'string'))) fail(`invalid writes: ${p.name}`)
    if (spec.prompt !== undefined && typeof spec.prompt !== 'string') fail('prompt must be a string')
    for (const checks of [p.verifyChecks, spec.verifyChecks, spec.verifyPlan?.checks]) {
      if (checks !== undefined && (!Array.isArray(checks) || checks.some(c => !object(c) || typeof c.type !== 'string' || typeof c.path !== 'string' || !c.path || (c.type === 'contains' && typeof c.text !== 'string') || (c.type === 'sha256-equals' && (typeof c.sha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(c.sha256)))))) fail(`invalid verification checks: ${p.name}`)
    }
    if (spec.maxReviewerRepairs !== undefined && (!Number.isInteger(spec.maxReviewerRepairs) || spec.maxReviewerRepairs < 0)) fail('maxReviewerRepairs must be a nonnegative integer')
  }
  const visiting = new Set(), done = new Set()
  const visit = (name) => {
    if (visiting.has(name)) fail(`dependency cycle at ${name}`)
    if (done.has(name)) return
    visiting.add(name)
    for (const dep of names.get(name).dependsOn ?? []) {
      if (!names.has(dep)) fail(`missing dependency ${dep} for ${name}`)
      visit(dep)
    }
    visiting.delete(name); done.add(name)
  }
  for (const name of names.keys()) visit(name)
  return input
}
