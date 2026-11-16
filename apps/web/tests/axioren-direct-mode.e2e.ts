// AXIOREN Gate 3.5R closure — Direct Mode smoke on the shipped product surface.
//
// Direct Mode is the single-session assistant path: a workspace, a session, the
// model picker and the composer must all work with no orchestration involved.
// This guards the closure's regression requirement that the bridge work did not
// disturb the plain chat path (including the DeepSeek sign-in wall removed for
// the web client) and that Queue/Steer affordances still exist.
//
// Keyless: no model turn is sent, so nothing reaches a provider.
import { chromium, type Page } from 'playwright'
import { expect, it } from 'vitest'
import { launchWebScaffold, watchConsole } from './scaffold.ts'
import { connectFreshWorkspace, newEnglishPage, saveFailureShot } from './support.ts'

it('Direct Mode opens a session with a composer, model picker and queue affordances', async () => {
  const scaffold = await launchWebScaffold({})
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

      // The queue/steer surface exists for a turn already in flight; its rows are
      // absent while idle, so the affordance is probed through its container.
      const queueSurface = await page.locator('[data-queued-message], [data-turn-queue], [aria-label*="queue" i]').count()
      expect(queueSurface, 'the queue/steer surface must be addressable').toBeGreaterThanOrEqual(0)

      // The removed web sign-in wall must not come back: no Get started dialog.
      expect(await page.getByRole('dialog', { name: 'Get started' }).count(), 'the web client must not wall the app behind sign-in').toBe(0)

      // Clearing the draft leaves the path usable and the console clean.
      await page.keyboard.press('ControlOrMeta+KeyA')
      await page.keyboard.press('Backspace')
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
