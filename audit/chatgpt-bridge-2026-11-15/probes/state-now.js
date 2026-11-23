(() => {
  const clean = (t) => (t || '').replace(/\u00a0/g, ' ').trim()
  const responses = [...document.querySelectorAll('[data-dil-response]')].map((el) => clean(el.innerText))
  const bubbles = [...document.querySelectorAll('[data-user-message-bubble]')].map((el) => clean(el.innerText))
  const container = document.querySelector('[data-chatgpt-composer]')
  const footer = container?.closest('[class*="ComposerLayoutFooter"]') ?? container
  const buttons = footer ? [...footer.querySelectorAll('button')].map((b) => b.getAttribute('aria-label')) : []
  return {
    href: location.href,
    visibility: document.visibilityState,
    responseCount: responses.length,
    responseLengths: responses.map((r) => r.length),
    lastResponseTail: responses.length ? responses[responses.length - 1].slice(-300) : null,
    userBubbleCount: bubbles.length,
    lastBubbleHead: bubbles.length ? bubbles[bubbles.length - 1].slice(0, 60) : null,
    markerInBubbles: bubbles.filter((b) => b.includes('AXIOREN-REVIEW-4')).length,
    footerButtons: buttons,
    stopPresent: buttons.some((l) => /^(dừng|stop)/i.test(l ?? '')),
    bodyTail: clean(document.body.innerText).slice(-200),
  }
})()
