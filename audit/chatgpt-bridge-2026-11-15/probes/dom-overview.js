(() => {
  const testids = {}
  for (const el of document.querySelectorAll('[data-testid]')) {
    const k = el.getAttribute('data-testid')
    testids[k] = (testids[k] ?? 0) + 1
  }
  const form = document.querySelector('form')
  return {
    href: location.href,
    visibility: document.visibilityState,
    bodyTextHead: (document.body.innerText || '').slice(0, 1200),
    mainExists: Boolean(document.querySelector('main')),
    formAction: form ? { action: form.getAttribute('action'), testid: form.getAttribute('data-testid') } : null,
    testids,
    textareaCount: document.querySelectorAll('textarea').length,
    editableCount: document.querySelectorAll('[contenteditable="true"]').length,
    articleCount: document.querySelectorAll('article').length,
    messageRoleCount: document.querySelectorAll('[data-message-author-role]').length,
    bodyChildSeq: [...document.body.children].map((c) => `${c.tagName}#${c.id || '-'}.${(typeof c.className === 'string' ? c.className : '').slice(0, 40)}`).slice(0, 12),
    scripts: document.scripts.length,
    hasNextData: Boolean(document.querySelector('#__NEXT_DATA__')),
  }
})()
