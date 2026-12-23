import { spawn } from 'node:child_process'

/**
 * Address of an AXIOREN that already serves this port. The app names itself in its public web manifest,
 * so another program on the port is never mistaken for it.
 * @param {number} port Loopback port the launcher is about to use.
 * @returns {Promise<string | null>} The app address, or null when no AXIOREN answers there.
 */
export async function runningAxiorenUrl(port) {
  const url = `http://127.0.0.1:${port}/`
  try {
    const response = await fetch(new URL('manifest.webmanifest', url), { signal: AbortSignal.timeout(3000) })
    return response.ok && (await response.json()).name === 'Axioren' ? url : null
  } catch {
    // Nothing listens there, or what answers is not the app: the normal boot reports a taken port.
    return null
  }
}

/**
 * Open an address in the default Windows browser. Other systems get the printed address only.
 * @param {string} url Address without credentials; the browser signs in with the cookie it already has.
 * @returns {Promise<void>} Resolves once Explorer has the address, or could not be started.
 */
export async function openInBrowser(url) {
  if (process.platform !== 'win32') return
  await new Promise((resolve) => {
    const child = spawn('explorer.exe', [url], { stdio: 'ignore', detached: true })
    child.once('error', (error) => {
      console.error(`could not open the browser: ${error.message}`)
      resolve()
    })
    child.once('spawn', () => {
      child.unref()
      resolve()
    })
  })
}
