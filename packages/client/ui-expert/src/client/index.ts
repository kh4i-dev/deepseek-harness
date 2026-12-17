import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-primitives/client'
import { ExpertCard, ExpertList } from './components.tsx'
import { createExpertState, registerExperts } from './state.ts'
import { de, en, es, fr, ja, NS, pt, ru, zh } from './locales.ts'
import type { ExpertCardFace } from './types.ts'

export const inject = ['slots', 'locale']

export function apply(ctx: Context): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }, 'expert: dictionaries'))
  const store = createExpertState()
  registerExperts(store, [
    { key: 'mcp:default', summary: {
      key: 'mcp:default',
      displayName: 'Default Expert',
      description: 'Default AI expert',
      skills: ['ai', 'ml', 'data', 'cloud'],
      followerCount: 1000,
      avatar: 'https://example.com/avatar.png',
      source: 'internal',
      provider: 'mcp'
    }},
    { key: 'github:ai', summary: {
      key: 'github:ai',
      displayName: 'GitHub AI',
      description: 'AI integration for GitHub',
      skills: ['github', 'ai', 'automation'],
      followerCount: 850,
      avatar: 'https://example.com/avatar2.png',
      source: 'github',
      provider: 'github'
    }},
  ])

  const face: ExpertCardFace = {
    hooks: { experts: store.state },
    selectExpert: (name) => { /* dispatch selection via ctx.events or inject callback */ },
    resolveText: (text) => ctx.locale.resolveText(text),
  }

  ctx.effect(() => ctx.slots.registerFactory({
    name: 'expert.card', scope: 'root', locale: NS, inject: () => face,
  }, ExpertCard), 'expert: card factory')

  ctx.effect(() => ctx.slots.registerFactory({
    name: 'expert.list', scope: 'root', locale: NS, inject: () => face,
  }, ExpertList), 'expert: list factory')
}