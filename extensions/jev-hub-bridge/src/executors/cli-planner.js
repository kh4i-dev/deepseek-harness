// cli-planner.js — lets a BYOA CLI answer the planner prompt when no NIM model can.
import fs from 'node:fs'
import path from 'node:path'
import { parseByoaRef } from './cli-model.js'

/**
 * Build a planner `callModel` that runs a CLI agent once. The CLI starts in `planDir`, never in the
 * project, so a planning run cannot edit the user's files; the prompt already lists them.
 * @param {object} options
 * @param {{ get(id: string): object | undefined } | null | undefined} options.executors Executor registry.
 * @param {string} options.ref Worker reference, `byoa:<agent>` or `byoa:<agent>:<model>`.
 * @param {(id: string) => boolean} [options.isDisabled] Whether the operator turned this CLI off.
 * @param {string} options.planDir Directory for the run; created when missing.
 * @param {() => number} options.timeoutMs Time left for the run when it starts.
 * @returns {((request: { messages: Array<{ content: string }> }) => Promise<object>) | null} Null when `ref` names no known CLI or a disabled one.
 */
export function cliPlannerCall({ executors, ref, isDisabled = () => false, planDir, timeoutMs }) {
  const parsed = parseByoaRef(ref)
  const adapter = parsed ? executors?.get?.(parsed.agent) : null
  if (!adapter || isDisabled(adapter.id)) return null
  const model = parsed.model ?? adapter.defaultModel ?? null
  return async ({ messages }) => {
    fs.mkdirSync(planDir, { recursive: true })
    const text = []
    const errors = []
    const run = adapter.start({
      cwd: planDir,
      prompt: [...messages.map((m) => m.content), 'Answer in plain text only. Do not use tools and do not create files.'].join('\n\n'),
      model,
      timeoutMs: Math.max(1, timeoutMs()),
      onEvent: (event) => {
        if (event?.type === 'message' && event.role === 'assistant') text.push(event.text)
        else if (event?.type === 'error') errors.push(event.message)
      },
    })
    const result = await run.exitPromise
    if (!result.ok) return { error: `${adapter.id}: ${errors[0] ?? result.error ?? 'planning run failed'}` }
    return { message: { content: text.join('\n') }, model: model ?? `byoa:${adapter.id}`, finishReason: 'stop' }
  }
}
