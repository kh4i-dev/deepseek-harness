(() => {
  const rect = (el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } }
  const desc = (el) => el ? ({
    tag: el.tagName, id: el.id || null,
    cls: typeof el.className === 'string' ? el.className.slice(0, 90) : null,
    testid: el.getAttribute('data-testid'), ariaLabel: el.getAttribute('aria-label'),
    role: el.getAttribute('role'), disabled: el.disabled ?? null,
    rect: rect(el), text: (el.innerText || '').trim().slice(0, 60),
  }) : null

  const composer = document.querySelector('[contenteditable="true"][role="textbox"][aria-label="Hỏi ChatGPT"]')
    ?? [...document.querySelectorAll('[contenteditable="true"]')].find((e) => rect(e).y > window.innerHeight * 0.6)

  const chain = []
  for (let el = composer, i = 0; el && i < 7; el = el.parentElement, i += 1) chain.push(desc(el))

  const container = composer?.closest('form') ?? composer?.parentElement?.parentElement?.parentElement ?? null
  const buttonsInContainer = container ? [...container.querySelectorAll('button')].map(desc) : []

  const sendCandidates = [...document.querySelectorAll('button')]
    .filter((b) => /gửi|send/i.test(`${b.getAttribute('aria-label') ?? ''} ${b.getAttribute('data-testid') ?? ''}`))
    .map(desc)

  const writingBlocks = [...document.querySelectorAll('[data-testid="chatgpt-writing-block"]')].map((el) => ({
    rect: rect(el), visible: rect(el).h > 0,
    editor: desc(el.querySelector('[contenteditable="true"]')),
    text: (el.innerText || '').trim().slice(0, 200),
  }))

  return {
    composer: desc(composer),
    composerText: composer ? (composer.innerText || '') : null,
    composerEmpty: composer ? (composer.innerText || '').trim() === '' : null,
    composerIsActive: document.activeElement === composer,
    activeElementIsInsideWritingBlock: Boolean(document.activeElement?.closest?.('[data-testid="chatgpt-writing-block"]')),
    ancestorChain: chain,
    containerFound: Boolean(container),
    buttonsInContainer,
    sendCandidates,
    writingBlockCount: writingBlocks.length,
    writingBlocks,
    windowInnerHeight: window.innerHeight,
  }
})()
