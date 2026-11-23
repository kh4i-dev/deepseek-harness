// Render G0-PREFLIGHT.md to a PNG screenshot (real page render, then capture).
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
const repo = path.resolve(import.meta.dirname, '../..')
const { chromium } = createRequire(path.join(repo, 'apps/web/package.json'))('playwright')
const md = fs.readFileSync(path.join(import.meta.dirname, 'G0-PREFLIGHT.md'), 'utf8')
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const inline = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
const lines = md.split('\n')
const out = []
let i = 0
while (i < lines.length) {
  const l = lines[i]
  if (l.startsWith('|') && i + 1 < lines.length && /^\|[\s:|-]+\|/.test(lines[i + 1])) {
    const head = lines[i].split('|').slice(1, -1).map((c) => `<th>${inline(c.trim())}</th>`).join('')
    i += 2
    const rows = []
    while (i < lines.length && lines[i].startsWith('|')) {
      rows.push(`<tr>${lines[i].split('|').slice(1, -1).map((c) => `<td>${inline(c.trim())}</td>`).join('')}</tr>`)
      i += 1
    }
    out.push(`<table><tr>${head}</tr>${rows.join('')}</table>`)
    continue
  }
  if (l.startsWith('### ')) { out.push(`<h3>${inline(l.slice(4))}</h3>`); i += 1; continue }
  if (l.startsWith('## ')) { out.push(`<h2>${inline(l.slice(3))}</h2>`); i += 1; continue }
  if (l.startsWith('# ')) { out.push(`<h1>${inline(l.slice(2))}</h1>`); i += 1; continue }
  if (l.startsWith('- ')) { out.push(`<li>${inline(l.slice(2))}</li>`); i += 1; continue }
  if (/^\d+\./.test(l)) { out.push(`<li>${inline(l.replace(/^\d+\.\s*/, ''))}</li>`); i += 1; continue }
  out.push(l.trim() ? `<p>${inline(l)}</p>` : '')
  i += 1
}
const html = `<!doctype html><meta charset="utf-8"><style>
body{font-family:'Segoe UI',system-ui,sans-serif;max-width:1100px;margin:32px auto;padding:0 24px;background:#0d1117;color:#e6edf3;line-height:1.55}
h1{color:#58a6ff;border-bottom:1px solid #30363d;padding-bottom:8px}
h2{color:#79c0ff;margin-top:28px}
code{background:#161b22;padding:2px 6px;border-radius:6px;color:#ffa657}
table{border-collapse:collapse;width:100%;margin:12px 0}
th,td{border:1px solid #30363d;padding:8px 10px;text-align:left;vertical-align:top;font-size:14px}
th{background:#161b22;color:#79c0ff}
li{margin:4px 0} pre{background:#161b22;padding:12px;border-radius:8px;overflow:auto}
</style><article>${out.join('\n')}</article>`
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1200, height: 900 } })
await page.setContent(html, { waitUntil: 'load' })
await page.screenshot({ path: path.join(import.meta.dirname, 'g0-preflight.png'), fullPage: true })
await browser.close()
console.log('rendered g0-preflight.png')
