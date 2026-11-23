(() => {
  const rect = (el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } }
  const all = [...document.querySelectorAll('button, [role="button"], input[type="submit"]')]
  const relevant = all.filter((el) => {
    const label = `${el.getAttribute('aria-label') ?? ''} ${el.getAttribute('data-testid') ?? ''} ${el.className ?? ''}`
    return /send|gửi|submit/i.test(label)
  }).map((el) => ({
    tag: el.tagName, ariaLabel: el.getAttribute('aria-label'), testid: el.getAttribute('data-testid'),
    type: el.getAttribute('type'), disabled: el.disabled ?? null,
    ariaDisabled: el.getAttribute('aria-disabled'), rect: rect(el),
    cls: (typeof el.className === 'string' ? el.className : '').slice(0, 120),
    hidden: el.offsetParent === null,
  }))

  const composer = document.querySelector('[contenteditable="true"][aria-label="Hỏi ChatGPT"]')
  const form = composer?.closest('form')
  const formButtons = form ? [...form.querySelectorAll('button')].map((el) => ({
    ariaLabel: el.getAttribute('aria-label'), testid: el.getAttribute('data-testid'),
    type: el.getAttribute('type'), rect: rect(el), disabled: el.disabled ?? null,
  })) : []

  // Every button in the page, with the ones sized like composer actions kept.
  const nearComposer = all.map((el) => ({ el, r: rect(el) }))
    .filter(({ r }) => r.w > 0 && r.y > window.innerHeight - 120)
    .map(({ el, r }) => ({
      ariaLabel: el.getAttribute('aria-label'), testid: el.getAttribute('data-testid'),
      type: el.getAttribute('type'), rect: r, disabled: el.disabled ?? null,
      cls: (typeof el.className === 'string' ? el.className : '').slice(0, 70),
    }))

  const lastChildOfComposerFooter = composer?.closest('[class*="ComposerLayoutFooter"]')
  const tailButtons = lastChildOfComposerFooter
    ? [...lastChildOfComposerFooter.querySelectorAll('button')].map((el) => ({
        ariaLabel: el.getAttribute('aria-label'), testid: el.getAttribute('data-testid'),
        rect: rect(el), disabled: el.disabled ?? null,
      }))
    : []

  return { formPresent: Boolean(form), formButtons, sendLikeElements: relevant, nearComposer, tailButtons }
})()
