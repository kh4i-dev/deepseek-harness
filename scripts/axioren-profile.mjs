import fs from 'node:fs'
import path from 'node:path'

const BRIDGE_PACKAGE_NAME = 'axioren-orchestrator'
/** Name of the same package in profiles that an older launcher wrote. */
const FORMER_PACKAGE_NAME = 'jev-hub-bridge'

/**
 * Worker home and real-model patch paths owned by the launcher under the bridge home.
 * @param {object} o
 * @param {string} o.bridgeHome Bridge home inside the granted scratch root.
 * @returns {{ workerDshHome: string, workerPatchFile: string }}
 */
export function bridgeWorkerPaths({ bridgeHome }) {
  return {
    workerDshHome: path.join(bridgeHome, 'dsh-worker'),
    workerPatchFile: path.join(bridgeHome, 'dsh-worker.patch.yml'),
  }
}

/**
 * Add the bridge bundle to a DSH profile manifest. Every product boot runs this against the
 * persistent profile, so the bundle list keeps one entry per name, repairing earlier duplicates.
 * An entry under the package's former name becomes the current one in the same position.
 * @param {object} manifest Parsed profile `package.json`.
 * @param {string} bridgePackage Absolute path of the bridge package.
 * @returns {object} A new manifest; the input is not modified.
 */
export function withBridgeBundle(manifest, bridgePackage) {
  const profile = manifest.dsh?.profile ?? {}
  const { [FORMER_PACKAGE_NAME]: _former, ...dependencies } = manifest.dependencies ?? {}
  const bundles = (profile.bundles ?? []).map((name) => name === FORMER_PACKAGE_NAME ? BRIDGE_PACKAGE_NAME : name)
  return {
    ...manifest,
    dependencies: { ...dependencies, [BRIDGE_PACKAGE_NAME]: `file:${bridgePackage}` },
    dsh: {
      ...manifest.dsh,
      profile: { ...profile, bundles: [...new Set([...bundles, BRIDGE_PACKAGE_NAME])] },
    },
  }
}

/**
 * Remove the link that an older launcher made under the package's former name; its target no longer exists.
 * Anything there that is not a link is left alone.
 * @param {string} profileDir Absolute path of the DSH profile.
 */
export function removeFormerBridgeLink(profileDir) {
  const link = path.join(profileDir, 'node_modules', FORMER_PACKAGE_NAME)
  if (fs.lstatSync(link, { throwIfNoEntry: false })?.isSymbolicLink()) fs.unlinkSync(link)
}
