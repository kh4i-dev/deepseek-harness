// @vitest-environment jsdom
import { Context } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import { apply, inject } from '../src/client/index.ts'
import { Config } from '../src/config.ts'
import { OfficialBrandMark, OfficialBrandName } from '../src/client/Brand.tsx'
import { apply as hostApply } from '../src/index.ts'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const HOLES = [
  'sidebar.brand.mark',
  'sidebar.brand.name',
  'conversation.hero.frame',
] as const

const HERO_HOLE = 'conversation.hero.brand.mark'

async function bench(declare = true) {
  const ctx = new Context()
  await ctx.plugin(SlotRegistry).await()
  // The plugin injects `theme` because the whale reads the `useTheme` standard prop that service's owner publishes.
  ctx.provide('theme', {} as never)
  const slots = ctx.get('slots') as SlotRegistry
  const declareHoles = () => slots.register({
    name: 'root',
    children: Object.fromEntries([...HOLES, HERO_HOLE, 'conversation.hero.brand.name', 'conversation.chat.running.mark', 'shell.document.title'].map(name => [name, {
      kind: name === 'conversation.hero.frame' ? 'hoc' : 'single',
      scope: name === 'conversation.chat.running.mark' ? 'session' : 'root',
    }])),
  } as never, () => null)
  const disposeHoles = declare ? declareHoles() : undefined
  return { ctx, slots, declareHoles, disposeHoles }
}

describe('official browser-brand plugin', () => {
  it('adopts Host settings and replaces the identity without leaving duplicate occupants', async () => {
    const subject = await bench()
    const form = createSnapshotStore({ status: 'ready', value: { productBrand: { title: 'Host product', monogram: 'H' } } })
    subject.ctx.provide('configForms', { get: () => form } as never)
    const fiber = subject.ctx.plugin({ inject: [...inject], apply })
    await fiber.await()
    const identity = () => (subject.slots.entries('sidebar.brand.name')[0]!.inject as () => { brand: { title: string } })().brand.title
    expect(identity()).toBe('Host product')
    form.set({ status: 'ready', value: { productBrand: { title: 'Updated product', monogram: 'U' } } })
    expect(identity()).toBe('Updated product')
    expect(subject.slots.entries('sidebar.brand.mark')).toHaveLength(1)
    await fiber.dispose()
    expect(subject.slots.entries('sidebar.brand.name')).toHaveLength(0)
  })
  it('installs one configured identity across title, sidebar, and empty conversation and releases every seat', async () => {
    const subject = await bench()
    const brand = { title: 'Example product', monogram: 'EP' }
    const fiber = subject.ctx.plugin({ inject: [...inject], Config, apply }, { productBrand: brand })
    await fiber.await()
    const holes = ['sidebar.brand.mark', 'sidebar.brand.name', HERO_HOLE, 'conversation.hero.brand.name', 'conversation.chat.running.mark', 'shell.document.title'] as const
    for (const hole of holes) {
      const [entry] = subject.slots.entries(hole)
      expect(entry).toBeDefined()
      expect((entry!.inject as () => { brand: object })().brand).toEqual(brand)
    }
    expect(subject.slots.entries('conversation.hero.frame')).toHaveLength(0)
    await fiber.dispose()
    for (const hole of holes) expect(subject.slots.entries(hole)).toHaveLength(0)
  })

  it('rejects an incomplete product identity', () => {
    expect(() => Config({ productBrand: { title: '', monogram: 'A' } })).toThrow()
  })
  it('keeps the host Loader entry inert', () => {
    expect(() => hostApply(new Context())).not.toThrow()
  })

  it('declares the slot registry and the theme owner of the useTheme prop', () => {
    expect(inject).toEqual(['slots', 'theme'])
  })

  it('registers Axioren sidebar and hero branding in local builds', async () => {
    vi.stubEnv('DSH_CLIENT_BUILD_PROFILE', 'local')
    const subject = await bench()
    const fiber = subject.ctx.plugin({ inject: [...inject], apply })
    await fiber.await()
    const holes = ['sidebar.brand.mark', HERO_HOLE] as const
    expect(subject.slots.entries('sidebar.brand.name')).toHaveLength(0)
    for (const hole of holes) expect(subject.slots.entries(hole)).toHaveLength(1)
    expect(subject.slots.entries('conversation.hero.frame')).toHaveLength(0)
    await fiber.dispose()
    for (const hole of holes) expect(subject.slots.entries(hole)).toHaveLength(0)
  })

  it('fills declarations before or after apply and removes every occupant on teardown', async () => {
    vi.stubEnv('DSH_CLIENT_BUILD_PROFILE', 'official')
    const before = await bench()
    const fiber = before.ctx.plugin({ inject: [...inject], apply })
    await fiber.await()
    for (const hole of HOLES) expect(before.slots.entries(hole)).toHaveLength(1)

    before.disposeHoles?.()
    for (const hole of HOLES) expect(before.slots.entries(hole)).toHaveLength(0)
    before.declareHoles()
    await Promise.resolve()
    for (const hole of HOLES) expect(before.slots.entries(hole)).toHaveLength(1)

    await fiber.dispose()
    for (const hole of HOLES) expect(before.slots.entries(hole)).toHaveLength(0)

    const after = await bench(false)
    await after.ctx.plugin({ inject: [...inject], apply }).await()
    for (const hole of HOLES) expect(after.slots.entries(hole)).toHaveLength(0)
    after.declareHoles()
    await Promise.resolve()
    for (const hole of HOLES) expect(after.slots.entries(hole)).toHaveLength(1)
  })

  it('leaves the conversation hero on its declaring fallback even in official builds', async () => {
    vi.stubEnv('DSH_CLIENT_BUILD_PROFILE', 'official')
    const subject = await bench()
    await subject.ctx.plugin({ inject: [...inject], apply }).await()
    expect(subject.slots.entries(HERO_HOLE)).toHaveLength(0)
  })

  it('registers the whale as a self-contained frame layer without replacing the hero mark', async () => {
    vi.stubEnv('DSH_CLIENT_BUILD_PROFILE', 'official')
    const subject = await bench()
    const fiber = subject.ctx.plugin({ inject: [...inject], apply })
    try {
      await fiber.await()
      const [entry] = subject.slots.entries('conversation.hero.frame')
      expect(entry?.options.id).toBe('pixel-whale')
      expect(entry?.inject).toBeUndefined()
      expect(subject.slots.entries(HERO_HOLE)).toHaveLength(0)
    } finally {
      await fiber.dispose()
    }
  })

  it('renders the official name independently from both requested mark sizes', () => {
    const name = render(<OfficialBrandName />)
    expect(name.container.querySelector('svg')?.getAttribute('viewBox')).toBe('26 0 156 24')
    name.unmount()

    const mark = render(<OfficialBrandMark size={34} />)
    expect(mark.container.querySelector('svg')?.getAttribute('width')).toBe('34')
    mark.rerender(<OfficialBrandMark size={24} />)
    expect(mark.container.querySelector('svg')?.getAttribute('width')).toBe('24')
  })
})
