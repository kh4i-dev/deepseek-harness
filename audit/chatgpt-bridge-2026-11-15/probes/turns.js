(() => {
  const rect = (el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } }
  const shape = (el) => ({
    tag: el.tagName, id: el.id || null,
    cls: (typeof el.className === 'string' ? el.className : '').slice(0, 110),
    testid: el.getAttribute('data-testid'), messageId: el.getAttribute('data-message-id'),
    turn: el.getAttribute('data-turn'), role: el.getAttribute('data-message-author-role'),
    rect: rect(el), textHead: (el.innerText || '').trim().slice(0, 70),
  })

  const needle = 'HIỆN TẠI TÔI MUỐN CODEX'
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  let node = null
  while (walker.nextNode()) {
    if ((walker.currentNode.nodeValue || '').includes(needle)) { node = walker.currentNode; break }
  }
  const ancestors = []
  for (let el = node?.parentElement, i = 0; el && i < 9; el = el.parentElement, i += 1) ancestors.push(shape(el))

  const attrs = new Set()
  for (const el of document.querySelectorAll('main *')) {
    for (const a of el.attributes ?? []) if (/^(data-|aria-)/.test(a.name)) attrs.add(a.name)
  }

  return {
    needleFound: Boolean(node),
    ancestors,
    attributeNamesInMain: [...attrs].sort(),
    mainChildChain: (() => {
      const chain = []
      for (let el = document.querySelector('main'), i = 0; el && i < 6; el = el.firstElementChild, i += 1) chain.push(shape(el))
      return chain
    })(),
  }
})()
