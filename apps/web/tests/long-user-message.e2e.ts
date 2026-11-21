/** A recorded long user message remains readable in its compact and expanded states. */
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, type Browser, type Page } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  compareOrRefreshGolden, launchWebScaffold, seedSession, watchConsole, webSnapshotMode, type WebScaffold,
} from './scaffold.ts'
import { newEnglishPage } from './support.ts'

const FIXTURE = fileURLToPath(new URL('../../../snapshots/web/approval-composer/session.v4.jsonl', import.meta.url))
const EXPECTED = fileURLToPath(new URL('./expected/long-user-message', import.meta.url))
const MODE = webSnapshotMode()

describe('recorded long user message', () => {
  let scaffold: WebScaffold
  let browser: Browser
  let page: Page
  let tripwire: ReturnType<typeof watchConsole>

  beforeAll(async () => {
    scaffold = await launchWebScaffold({})
    await seedSession(scaffold, await readFile(FIXTURE, 'utf8'), 'long-user-message')
    browser = await chromium.launch()
    page = await newEnglishPage(browser)
    tripwire = watchConsole(page)
    await page.goto(scaffold.authenticatedUrl, { waitUntil: 'load' })
    await page.locator('[role="treeitem"]').first().click()
    await page.locator('[role="treeitem"]').nth(1).click()
    await page.getByText('Show more', { exact: true }).waitFor()
  }, 120_000)

  afterAll(async () => {
    await browser?.close()
    await scaffold?.close()
  })

  it('shows the recorded preview and expands and collapses with the keyboard', async () => {
    const row = page.locator('[data-chat-flow-kind="user"]').first()
    const toggle = row.locator('button[aria-controls]')
    expect(await row.getByRole('button', { name: 'Show more' }).count()).toBe(1)
    const content = toggle.locator('..')
    expect(await toggle.getAttribute('aria-expanded')).toBe('false')
    await compareOrRefreshGolden(join(EXPECTED, 'collapsed.expected.md'), await content.ariaSnapshot(), MODE)
    await toggle.focus()
    await page.keyboard.press('Enter')
    expect(await toggle.getAttribute('aria-expanded')).toBe('true')
    await compareOrRefreshGolden(join(EXPECTED, 'expanded.expected.md'), await content.ariaSnapshot(), MODE)
    await page.keyboard.press('Enter')
    expect(await toggle.getAttribute('aria-expanded')).toBe('false')
    expect(tripwire.pageErrors).toEqual([])
    expect(tripwire.warnings).toEqual([])
  })
})
