// Inspect conversation DOM state via CDP
const ws = new WebSocket('ws://127.0.0.1:9222/devtools/page/EDCB63664FCCCCE55D07DDB5AC17BA8D')
ws.onopen = () => {
  const expr = `(() => {
    const bubbles = [...document.querySelectorAll('[data-user-message-bubble]')]
    const compEl = document.querySelector('[data-chatgpt-composer] [contenteditable="true"][role="textbox"]')
    return JSON.stringify({
      href: location.href,
      title: document.title,
      userBubbleCount: bubbles.length,
      composerPresent: !!compEl,
      editorTextLength: (compEl?.innerText || '').length,
      lastBubblePreview: bubbles.slice(-3).map((b,i) => ({ i, text: (b.innerText || '').slice(0, 120) })),
      hasMarkerInBody: (document.body.innerText || '').includes('AXIOREN-REVIEW-12'),
      writingSurfaceCount: document.querySelectorAll('[data-oai-writing-block-surface], [data-writing-block-variant]').length,
    })
  })()`
  ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: expr, returnByValue: true } }))
}
ws.onmessage = e => {
  const m = JSON.parse(e.data)
  if (m.id === 1) {
    console.log(m.result.value ?? '[exception] ' + m.result.exceptionDetails?.text)
    ws.close()
  }
}
setTimeout(() => ws.close(), 8000)
