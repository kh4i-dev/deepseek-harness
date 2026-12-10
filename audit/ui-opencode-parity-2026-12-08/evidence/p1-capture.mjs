// Capture P1 identity evidence from a running Axioren Web server.
// Usage: node p1-capture.mjs <url>
import { createHash } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright'

const url = process.argv[2]
if (url === undefined) throw new Error('usage: node p1-capture.mjs <url>')
const here = import.meta.dirname

/** Visible rendered text of leaf elements, excluding scripts, styles, and hidden nodes. */
const visibleText = expression => `(() => {
  const element = document.querySelector(${JSON.stringify(expression)})
  const scope = element ?? document.body
  return [...scope.querySelectorAll('body *')]
    .filter(node => node.children.length === 0 && node.offsetParent !== null
      && !['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT'].includes(node.tagName))
    .map(node => node.textContent ?? '')
    .filter(text => text.trim() !== '')
})()`

const browser = await chromium.launch({ headless: true })
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: 'light' })
  const page = await context.newPage()
  await page.goto(url, { waitUntil: 'load' })
  await page.waitForFunction(() => document.body.innerText.trim().length > 0)
  const light = await page.screenshot({ path: join(here, 'p1-web-light.png') })

  const manifest = await page.evaluate(async () => {
    const response = await fetch('./manifest.webmanifest')
    return response.ok ? await response.json() : null
  })
  const snapshot = {
    title: await page.title(),
    lang: await page.evaluate(() => document.documentElement.lang),
    appleTitle: await page.evaluate(
      () => document.querySelector('meta[name="apple-mobile-web-app-title"]')?.getAttribute('content') ?? null,
    ),
    visibleText: await page.evaluate(visibleText('body')),
  }
  const leaked = snapshot.visibleText.filter(text => /deepseek|dsh/i.test(text))
  const branded = snapshot.visibleText.filter(text => /axio/i.test(text))

  await page.emulateMedia({ colorScheme: 'dark' })
  await page.waitForTimeout(300)
  const dark = await page.screenshot({ path: join(here, 'p1-web-dark.png') })

  const digest = bytes => createHash('sha256').update(bytes).digest('hex').slice(0, 16)
  const report = {
    origin: new URL(url).origin,
    title: snapshot.title,
    lang: snapshot.lang,
    appleTitle: snapshot.appleTitle,
    manifestName: manifest?.name ?? null,
    manifestShortName: manifest?.short_name ?? null,
    leakedVisibleText: leaked,
    brandedVisibleText: branded,
    renderedTextSample: snapshot.visibleText.slice(0, 25),
    lightHash: digest(light),
    darkHash: digest(dark),
  }
  if (report.title !== 'Axioren') throw new Error(`unexpected title: ${report.title}`)
  if (report.manifestName !== 'Axioren') throw new Error(`unexpected manifest name: ${report.manifestName}`)
  if (report.lightHash === report.darkHash) throw new Error('theme screenshots are identical')
  if (leaked.length > 0) throw new Error(`visible DeepSeek text: ${leaked.join(' | ')}`)
  await writeFile(join(here, 'p1-web-report.json'), `${JSON.stringify(report, null, 2)}\n`)
  console.info(JSON.stringify(report, null, 2))
  await context.close()
} finally {
  await browser.close()
}
