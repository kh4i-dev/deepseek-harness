/**
 * Narrow the optional service read for tests: `ctx.get` returns
 * `AxiorenService | undefined`, and a failed load must fail the test with a
 * named reason instead of a deep property-access TypeError.
 */
import type { Context } from '@deepseek-ai/cordis'
import type AxiorenService from '../src/index.ts'

/** Read the observability service, failing the test when the plugin did not load. */
export function requireService(ctx: Context): AxiorenService {
  const service: AxiorenService | undefined = ctx.get('axiorenObservability')
  if (service === undefined) throw new Error('axiorenObservability service did not load from the plugin row')
  return service
}
