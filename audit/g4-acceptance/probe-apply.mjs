// Probe: did the observability client apply run in the live browser?
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
const require = createRequire(new URL('../../apps/web/package.json', import.meta.url))
const { chromium } = require('playwright')

const root = process.argv[2]
const log = readFileSync(`${root}/web.log`, 'utf8')
const url = log.match(/dsh web: (\S+)/)[1]

const browser = await chromium.launch({ headless: true })
const page = await browser.newPage()
const errors = []
page.on('pageerror', (error) => errors.push(`pageerror: ${error.message.slice(0, 200)}`))
page.on('console', (message) => { if (['error', 'warning'].includes(message.type())) errors.push(`${message.type()}: ${message.text().slice(0, 200)}`) })
await page.goto(url, { waitUntil: 'load', timeout: 30_000 })
await page.waitForTimeout(5000)
const state = await page.evaluate(`(() => ({
  applied: window.__AXIOREN_DEBUG__ ?? null,
  pending: window.__ModuleLoader__ !== undefined && Array.isArray(window.__ModuleLoader__.pendingQueue)
    ? window.__ModuleLoader__.pendingQueue.length
    : null,
}))()`)
console.log('PROBE', JSON.stringify(state, null, 1))
console.log('ERRORS', JSON.stringify(errors.slice(-8)))
await browser.close()
