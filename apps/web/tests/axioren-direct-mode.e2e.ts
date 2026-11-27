// AXIOREN Gate 3.5R closure — Direct Mode smoke on the shipped product surface.
//
// Direct Mode is the single-session assistant path: a workspace, a session, the
// model picker and the composer must all work with no orchestration involved.
// This guards the closure's regression requirement that the bridge work did not
// disturb the plain chat path (including the DeepSeek sign-in wall removed for
// the web client). Queue/Steer requires a running turn and is not covered here.
//
// Keyless: no model turn is sent, so nothing reaches a provider.
import { chromium, type Page } from 'playwright'
import { expect, it } from 'vitest'
import { brandString } from '@deepseek-ai/dsh-brand'
import { createAssistantMessage, createToolResultMessage, createUserMessage, type ToolCallId } from '@deepseek-ai/dsh-llm'
import { launchWebScaffold, watchConsole } from './scaffold.ts'
import { connectFreshWorkspace, newEnglishPage, saveFailureShot } from './support.ts'

it('Direct Mode opens a session with a composer and model picker', async () => {
  const scaffold = await launchWebScaffold({ deepSeekAccountUi: false })
  try {
    const browser = await chromium.launch()
    let failurePage: Page | undefined
    try {
      const page = await newEnglishPage(browser)
      failurePage = page
      const tripwire = watchConsole(page)
      await page.goto(scaffold.authenticatedUrl)
      await connectFreshWorkspace(page, scaffold.workspaceCwd, 'axioren-direct-mode')

      // The composer is the single input the assistant path depends on.
      const composer = page.locator('[data-composer-input][contenteditable="true"]').first()
      await expect.poll(() => composer.isVisible(), { timeout: 30_000 }).toBe(true)

      // The model picker is reachable and names a model without a live provider.
      const picker = page.locator('[data-composer-model-picker], [aria-label*="model" i]').first()
      await expect.poll(() => picker.count(), { timeout: 20_000 }).toBeGreaterThan(0)

      // A draft typed into the composer stays a draft: typing must not submit.
      await composer.click()
      await page.keyboard.type('axioren direct mode draft')
      await expect.poll(() => composer.textContent()).toContain('axioren direct mode draft')

      expect(await page.getByRole('button', { name: 'Account menu', exact: true }).count()).toBe(0)
      await page.getByRole('button', { name: 'Settings', exact: true }).click()
      await page.getByRole('button', { name: 'Models', exact: true }).click()
      await page.keyboard.press('Escape')

      // The removed web sign-in wall must not come back: no Get started dialog.
      expect(await page.getByRole('dialog', { name: 'Get started' }).count(), 'the web client must not wall the app behind sign-in').toBe(0)

      // Clearing the draft leaves the path usable and the console clean.
      await composer.press('ControlOrMeta+KeyA')
      await composer.press('Backspace')
      await expect.poll(() => composer.textContent()).not.toContain('axioren direct mode draft')
      expect(tripwire.pageErrors).toEqual([])
      expect(tripwire.warnings).toEqual([])
    } catch (error) {
      if (failurePage !== undefined) await saveFailureShot(failurePage, 'web-e2e-axioren-direct-mode')
      throw error
    } finally {
      await browser.close()
    }
  } finally {
    await scaffold.close()
  }
})

it('Direct Workspace exposes Tool Activity with a useful empty state', async () => {
  const scaffold = await launchWebScaffold({ deepSeekAccountUi: false })
  try {
    const browser = await chromium.launch()
    let failurePage: Page | undefined
    try {
      const page = await newEnglishPage(browser)
      failurePage = page
      const tripwire = watchConsole(page)
      await page.goto(scaffold.authenticatedUrl)
      await connectFreshWorkspace(page, scaffold.workspaceCwd, 'axioren-tool-activity')
      const composer = page.locator('[data-composer-input][contenteditable="true"]').first()
      await composer.fill('Inspect tool activity')
      await composer.press('Enter')
      await expect.poll(() => page.locator('[data-conversation-tabs]').count(), { timeout: 30_000 }).toBeGreaterThan(0)

      expect(await page.getByRole('tab', { name: 'Tool activity', exact: true }).count()).toBe(0)
      await page.getByRole('button', { name: 'More conversation views', exact: true }).click()
      await page.getByRole('menuitem', { name: 'Tool activity', exact: true }).click()
      await expect.poll(() => page.getByRole('heading', { name: 'No tool activity yet' }).isVisible()).toBe(true)
      await expect.poll(() => page.getByText(/Run a goal or send a prompt that uses tools/).isVisible()).toBe(true)
      await page.screenshot({ path: 'test-results/axioren-tool-activity-empty.png', fullPage: true })
      expect(tripwire.pageErrors).toEqual([])
      expect(tripwire.warnings).toEqual([])
    } catch (error) {
      if (failurePage !== undefined) await saveFailureShot(failurePage, 'web-e2e-axioren-tool-activity')
      throw error
    } finally {
      await browser.close()
    }
  } finally {
    await scaffold.close()
  }
})

it('Tool Activity renders the real Session tool call and result', async () => {
  const scaffold = await launchWebScaffold({ deepSeekAccountUi: false })
  try {
    const browser = await chromium.launch()
    let failurePage: Page | undefined
    try {
      const page = await newEnglishPage(browser)
      failurePage = page
      const tripwire = watchConsole(page)
      await page.goto(scaffold.authenticatedUrl)
      await connectFreshWorkspace(page, scaffold.workspaceCwd, 'axioren-tool-activity-replay')
      const agent = scaffold.ctx.agents.list()[0]
      if (agent === undefined) throw new Error('connected workspace did not create an Agent')
      const callId = brandString<ToolCallId>('call-activity-1')
      agent.session.append('turn/start', { turn: 1 })
      agent.session.append('user/message', createUserMessage({
        content: [{ type: 'text', text: 'Inspect the recorded tool call.' }], source: { kind: 'user' },
      }), { surfaceOp: 'append' })
      agent.session.append('step/start', { turn: 1, step: 1 })
      agent.session.append('assistant/message', {
        turn: 1, step: 1, stream: [],
        message: createAssistantMessage({
          content: [{ type: 'text', text: 'Tool inspection complete.' }],
          source: { provider: 'fixture', model: 'fixture' },
        }),
      }, { surfaceOp: 'append' })
      agent.session.append('tool/call', {
        turn: 1, step: 1, callId, name: 'bash',
        arguments: JSON.stringify({ command: 'echo WEB_E2E_OK', description: 'Echo the test string' }),
      })
      agent.session.append('tool/result', {
        turn: 1, step: 1,
        message: createToolResultMessage({ callId, content: [{ type: 'text', text: 'WEB_E2E_OK\n' }], isError: false }),
      }, { surfaceOp: 'append' })
      agent.session.append('step/end', { turn: 1, step: 1 })
      agent.session.append('turn/end', { turn: 1, reason: { kind: 'completed' } })
      await scaffold.ctx.sessions.flush(agent.session)
      await page.getByText('Tool inspection complete.', { exact: true }).waitFor({ timeout: 15_000 })

      expect(await page.getByRole('tab', { name: 'Tool activity', exact: true }).count()).toBe(0)
      await page.getByRole('button', { name: 'More conversation views', exact: true }).click()
      await page.getByRole('menuitem', { name: 'Tool activity', exact: true }).click()
      const call = page.locator('[data-tool-activity-call]').first()
      await expect.poll(() => call.count(), { timeout: 15_000 }).toBe(1)
      await expect.poll(() => call.textContent()).toContain('Bash')
      await expect.poll(() => call.textContent()).toContain('Echo the test string')
      await call.locator('[data-expandable="true"][role="button"]').press('Enter')
      await expect.poll(() => call.textContent()).toContain('WEB_E2E_OK')
      await page.screenshot({ path: 'test-results/axioren-tool-activity-replay.png', fullPage: true })
      expect(tripwire.pageErrors).toEqual([])
      expect(tripwire.warnings).toEqual([])
    } catch (error) {
      if (failurePage !== undefined) await saveFailureShot(failurePage, 'web-e2e-axioren-tool-activity-replay')
      throw error
    } finally {
      await browser.close()
    }
  } finally {
    await scaffold.close()
  }
})
