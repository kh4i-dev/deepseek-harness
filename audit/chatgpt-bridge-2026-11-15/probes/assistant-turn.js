(() => {
  const rect = (el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } }
  const shape = (el) => ({
    tag: el.tagName, cls: (typeof el.className === 'string' ? el.className : '').slice(0, 130),
    testid: el.getAttribute('data-testid'), dil: el.getAttribute('data-dil-response'),
    rect: rect(el), textHead: (el.innerText || '').trim().slice(0, 60),
  })
  const needles = ['Chốt: Codex làm Supervisor', 'QUAY VỀ 1 MÌNH DSH']
  const found = {}
  for (const needle of needles) {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    let node = null
    while (walker.nextNode()) if ((walker.currentNode.nodeValue || '').includes(needle)) { node = walker.currentNode; break }
    const chain = []
    for (let el = node?.parentElement, i = 0; el && i < 8; el = el.parentElement, i += 1) chain.push(shape(el))
    found[needle] = chain
  }
  const classHits = new Set()
  for (const el of document.querySelectorAll('main div')) {
    const cls = typeof el.className === 'string' ? el.className : ''
    for (const token of cls.split(/\s+/)) if (/assistant|markdown|turn|response/i.test(token)) classHits.add(token)
  }
  return { found, candidateClassTokens: [...classHits].slice(0, 40), dilResponses: document.querySelectorAll('[data-dil-response]').length }
})()
