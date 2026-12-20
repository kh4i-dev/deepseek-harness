import path from 'node:path'

const BRIDGE_PACKAGE_NAME = 'jev-hub-bridge'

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
 * @param {object} manifest Parsed profile `package.json`.
 * @param {string} bridgePackage Absolute path of the bridge package.
 * @returns {object} A new manifest; the input is not modified.
 */
export function withBridgeBundle(manifest, bridgePackage) {
  const profile = manifest.dsh?.profile ?? {}
  return {
    ...manifest,
    dependencies: { ...manifest.dependencies, [BRIDGE_PACKAGE_NAME]: `file:${bridgePackage}` },
    dsh: {
      ...manifest.dsh,
      profile: { ...profile, bundles: [...new Set([...(profile.bundles ?? []), BRIDGE_PACKAGE_NAME])] },
    },
  }
}
