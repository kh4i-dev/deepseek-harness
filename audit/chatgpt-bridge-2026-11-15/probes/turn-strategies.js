(() => {
  const clean = (t) => (t || '').replace(/\u00a0/g, ' ').trim()
  const virtual = [...document.querySelectorAll('[data-virtualized-turn-content]')].map((el) => ({
    role: el.closest('[data-conversation-role]')?.getAttribute('data-conversation-role') ?? null,
    len: clean(el.innerText).length,
    head: clean(el.innerText).slice(0, 70),
  }))

  const roleNodes = [...document.querySelectorAll('[data-conversation-role]')]
  const ancestorStrategy = roleNodes.map((node) => {
    const role = node.getAttribute('data-conversation-role')
    let best = null
    for (let el = node.parentElement, i = 0; el && i < 8; el = el.parentElement, i += 1) {
      const len = clean(el.innerText).length
      if (!best || len > best.len) best = { level: i, len, head: clean(el.innerText).slice(0, 70) }
    }
    return { role, best }
  })

  const dil = [...document.querySelectorAll('[data-dil-response]')].map((el) => ({
    len: clean(el.innerText).length, head: clean(el.innerText).slice(0, 70),
  }))

  return {
    virtualizedCount: virtual.length,
    virtual,
    ancestorStrategy,
    dilResponses: dil,
    bodyTextTail: clean(document.body.innerText).slice(-400),
  }
})()
