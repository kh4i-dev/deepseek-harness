// Broader reply-read probe: the guard's [data-dil-response] selector may have
// drifted from ChatGPT's current DOM. Compare selectors and dump the tail.
import { attach } from './bridge.mjs'

const { session } = await attach()
const info = await session.evaluate(`(() => {
  const dil = [...document.querySelectorAll('[data-dil-response]')]
  const roles = [...document.querySelectorAll('[data-message-author-role="assistant"]')]
  const turns = [...document.querySelectorAll('[data-testid^="conversation-turn"]')]
  const lastTurn = turns.at(-1)
  return JSON.stringify({
    dilCount: dil.length,
    dilLastTextLength: (dil.at(-1)?.innerText || '').length,
    roleCount: roles.length,
    roleLastTextLength: (roles.at(-1)?.innerText || '').length,
    roleLastHead: (roles.at(-1)?.innerText || '').slice(0, 200),
    turnCount: turns.length,
    lastTurnHead: (lastTurn?.innerText || '').slice(0, 200),
    generating: !!document.querySelector('[data-testid="stop-button"]'),
  })
})()`)
console.log(info)
session.close()
