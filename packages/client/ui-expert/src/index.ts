/**
 * Expert card surfaces: workbuddy AI expert cards for skills, workbuddy AI experts,
 * and workbuddy AI connectors on the Web surface. The Host entry is empty; all
 * browser surfaces are in src/client/.
 * @module @deepseek-ai/dsh-client-ui-expert
 */
import type { Context } from '@deepseek-ai/cordis'

export const inject = []

export function apply(_ctx: Context): void {
  // No Host-side effects; browser half registers surfaces under src/client/index.ts
}