(() => {
  const rect = (el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } }
  const roles = [...document.querySelectorAll('[data-conversation-role]')].map((el) => ({
    role: el.getAttribute('data-conversation-role'),
    turnKey: el.getAttribute('data-turn-key'),
    rect: rect(el),
    textHead: (el.innerText || '').trim().slice(0, 90),
  }))
  const bubbles = [...document.querySelectorAll('[data-user-message-bubble]')].map((el) => ({ rect: rect(el), textHead: (el.innerText || '').trim().slice(0, 70) }))
  const composer = document.querySelector('[data-chatgpt-composer]')
  return {
    conversationRoleCount: roles.length,
    roleValues: roles.map((r) => r.role),
    lastRoles: roles.slice(-4),
    userBubbleCount: bubbles.length,
    lastBubbles: bubbles.slice(-3),
    composerFound: Boolean(composer),
    composerContainsPrompt: composer ? Boolean(composer.querySelector('[aria-label="Hỏi ChatGPT"]')) : null,
    composerRect: composer ? rect(composer) : null,
    writingVariants: [...document.querySelectorAll('[data-writing-block-variant]')].map((el) => el.getAttribute('data-writing-block-variant')),
    writingSurfaces: document.querySelectorAll('[data-oai-writing-block-surface]').length,
    agentTurnStarts: document.querySelectorAll('[data-chatgpt-agent-turn-start]').length,
    scrollFooter: document.querySelectorAll('[data-thread-scroll-footer]').length,
    activityRoot: document.querySelectorAll('[data-request-input-activity-root]').length,
  }
})()
