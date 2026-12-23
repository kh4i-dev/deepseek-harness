/** Settle with `promise`, or reject with the abort reason as soon as `signal` aborts.
 * @param {Promise<unknown>} promise Work that may outlive the abort; its late result is ignored.
 * @param {AbortSignal} signal Signal that ends the wait.
 * @returns {Promise<unknown>} The first of the two outcomes.
 */
export function abortable(promise, signal) {
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(signal.reason)
    if (signal.aborted) onAbort()
    else signal.addEventListener('abort', onAbort, { once: true })
    Promise.resolve(promise).then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort))
  })
}
