/** Windows approval path with a replayed model and a real PowerShell command. */
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, type Browser, type Page } from 'playwright'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { ToolCallId } from '@deepseek-ai/dsh-llm'
import type { ReplayOverrideDoc } from '@deepseek-ai/dsh-llm-replay'
import type { SessionEvent } from '@deepseek-ai/dsh-session'
import { launchWebScaffold, watchConsole, webSnapshotMode, type WebScaffold } from './scaffold.ts'
import { connectFreshWorkspace, newEnglishPage } from './support.ts'

const callId = brandString<ToolCallId>('pwsh-approval-write')
const marker = 'AXIOREN_PWSH_APPROVAL_OK'
const args = JSON.stringify({
  command: `Set-Content -LiteralPath 'approval.txt' -Value '${marker}'`,
  description: 'Write approval evidence', sandbox_permissions: 'workspace-write', justification: 'Write the requested workspace file',
})
const script: ReplayOverrideDoc = [
  { kind: 'chunks', chunks: [
    { type: 'block-start', index: 0, blockType: 'tool-call' },
    { type: 'tool-call-delta', index: 0, id: callId, name: 'pwsh', argumentsDelta: args },
    { type: 'block-end', index: 0, block: { type: 'tool-call', id: callId, name: 'pwsh', arguments: args } },
    { type: 'finish', reason: { kind: 'tool-calls' } },
  ] },
  { kind: 'chunks', chunks: [
    { type: 'block-start', index: 0, blockType: 'text' },
    { type: 'text-delta', index: 0, text: 'Done.' },
    { type: 'block-end', index: 0, block: { type: 'text', text: 'Done.' } },
    { type: 'finish', reason: { kind: 'stop' } },
  ] },
]

describe.skipIf(process.platform !== 'win32' || webSnapshotMode() === 'record')('PowerShell approval on Windows', () => {
  let scaffold: WebScaffold
  let browser: Browser
  let page: Page
  let replayDir: string
  const events: SessionEvent[] = []

  beforeAll(async () => {
    replayDir = await mkdtemp(join(tmpdir(), 'axio-pwsh-approval-'))
    const override = join(replayDir, 'replay.override.json')
    await writeFile(override, JSON.stringify(script))
    scaffold = await launchWebScaffold({ replayFixture: join(replayDir, 'override-only.jsonl'), replayOverride: override })
    scaffold.ctx.on('session/event', (_session, event: SessionEvent) => { events.push(event) })
    browser = await chromium.launch()
    page = await newEnglishPage(browser)
    await page.goto(scaffold.authenticatedUrl)
    await connectFreshWorkspace(page, scaffold.workspaceCwd, 'pwsh-approval')
  }, 120_000)

  afterAll(async () => {
    await browser?.close()
    await scaffold?.close()
    if (replayDir !== undefined) await rm(replayDir, { recursive: true, force: true })
  })

  it('requests approval before executing and writes only after approval', async () => {
    const tripwire = watchConsole(page)
    await page.locator('[aria-label^="Access mode"]').click()
    await page.getByRole('menuitem', { name: 'Read Only' }).click()
    await expect.poll(() => page.locator('[aria-label="Access mode, current: Read Only"]').count()).toBe(1)
    const settled = scaffold.whenTurnSettled(60_000)
    await page.locator('[data-composer-input]').first().fill('Write the requested approval evidence file.')
    await page.getByRole('button', { name: 'Send message', exact: true }).click()
    const panel = page.locator('[data-approval-key]')
    const outcome = await Promise.race([
      panel.waitFor({ timeout: 30_000 }).then(() => 'panel' as const),
      settled.then(() => 'settled' as const),
    ])
    if (outcome === 'settled') throw new Error(`No approval: ${JSON.stringify(events.filter(event => event.type === 'tool/result'))}`)
    await expect.poll(() => page.getByRole('status').filter({ hasText: 'Waiting for your response' }).count()).toBe(1)
    const workDetails = page.locator('[data-step-process] [data-process-activity]').first()
    await workDetails.waitFor()
    expect(await workDetails.getAttribute('aria-expanded')).toBe('false')
    await workDetails.click()
    expect(await workDetails.getAttribute('aria-expanded')).toBe('true')
    await expect.poll(() => page.getByText('Context injection', { exact: false }).first().isVisible()).toBe(true)
    await workDetails.click()
    expect(await workDetails.getAttribute('aria-expanded')).toBe('false')
    const evidence = process.env.AXIO_APPROVAL_EVIDENCE_DIR
    if (evidence !== undefined && evidence !== '') {
      await mkdir(evidence, { recursive: true })
      for (const scheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme: scheme })
        await expect.poll(async () => (await page.locator('body').getAttribute('data-ds-dark-theme') !== null) === (scheme === 'dark')).toBe(true)
        await page.screenshot({ path: join(evidence, `approval-${scheme}.png`), animations: 'disabled' })
      }
    }
    await expect(readFile(join(scaffold.workspaceCwd, 'pwsh-approval', 'approval.txt'), 'utf8')).rejects.toMatchObject({ code: 'ENOENT' })
    await panel.getByRole('button', { name: 'Allow once' }).click()
    await settled
    await expect.poll(() => page.getByRole('status').filter({ hasText: 'Waiting for your response' }).count()).toBe(0)
    expect(await readFile(join(scaffold.workspaceCwd, 'pwsh-approval', 'approval.txt'), 'utf8')).toContain(marker)
    expect(events.some(event => event.type === 'tool/result' && event.data.message.source.callId === callId
      && event.data.message.isError === false)).toBe(true)
    expect(tripwire.pageErrors).toEqual([])
    expect(tripwire.warnings).toEqual([])
  }, 120_000)
})
