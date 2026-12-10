// Pre-send readiness probe through the bridge's own attach(): tab identity,
// login state and composer state from the canonical observe snapshot.
import { attach } from './bridge.mjs'

const { session, snapshot } = await attach()
console.log(JSON.stringify(snapshot, null, 2))
session.close()
