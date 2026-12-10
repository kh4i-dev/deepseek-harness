// Build the before/after evidence index for the Quiet Workspace redesign.
// Pairs audit/ui-redesign/baseline-measured (before) with after-final (after)
// per surface × scheme, and embeds the measured summary numbers.
//
// Usage: node audit/ui-redesign/build-evidence-index.mjs
import fs from 'node:fs'
import path from 'node:path'

const repo = path.resolve(import.meta.dirname, '../..')
const base = path.join(repo, 'audit/ui-redesign')
const beforeDir = path.join(base, 'baseline-measured')
const afterDir = path.join(base, 'after-final')

const SURFACES = ['work', 'board', 'graph', 'review', 'agents', 'replay', 'apps', 'direct']
const SCHEMES = ['light', 'dark']
const WIDTHS = ['1366x768', '1600x900', '1920x1080']

const exists = (dir, name) => fs.existsSync(path.join(dir, `${name}.png`))
const pairs = []
for (const surface of SURFACES) {
  for (const scheme of SCHEMES) {
    for (const width of WIDTHS) {
      const name = `${surface}-${scheme}-${width}`
      if (exists(afterDir, name) && exists(beforeDir, name)) pairs.push({ name, surface, scheme, width })
    }
  }
}

const beforeData = JSON.parse(fs.readFileSync(path.join(beforeDir, 'measurements.json'), 'utf8'))
const afterData = JSON.parse(fs.readFileSync(path.join(afterDir, 'measurements.json'), 'utf8'))

const agg = (data, prefix) => {
  const entries = Object.entries(data.measurements ?? {}).filter(([key]) => prefix === '' ? !key.startsWith('direct-') : key.startsWith(prefix))
  let failures = 0
  let worst = Infinity
  let smallest = Infinity
  for (const [, entry] of entries) {
    failures += entry.failingContrast?.length ?? 0
    if (entry.worstContrast !== undefined) worst = Math.min(worst, entry.worstContrast)
    if (entry.smallestFont !== undefined) smallest = Math.min(smallest, entry.smallestFont)
  }
  return { failures, worst: Number.isFinite(worst) ? worst : null, smallest: Number.isFinite(smallest) ? smallest : null }
}
const wsBefore = agg(beforeData, '')
const wsAfter = agg(afterData, '')
const dirBefore = agg(beforeData, 'direct-')
const dirAfter = agg(afterData, 'direct-')

const rows = pairs.map(({ name, surface, scheme, width }) => `
  <section class="pair" id="${name}">
    <figure><a href="baseline-measured/${name}.png"><img src="baseline-measured/${name}.png" alt="Before — ${surface} ${scheme} ${width}" loading="lazy"></a><figcaption>Before · ${surface} · ${scheme} · ${width}</figcaption></figure>
    <figure><a href="after-final/${name}.png"><img src="after-final/${name}.png" alt="After — ${surface} ${scheme} ${width}" loading="lazy"></a><figcaption>After · ${surface} · ${scheme} · ${width}</figcaption></figure>
  </section>`).join('\n')

const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>AXIOREN — Quiet Workspace before/after (measured)</title>
<style>
body{margin:0;background:#14161a;color:#edf0f5;font:15px/1.6 system-ui}
main{max-width:1720px;margin:auto;padding:32px}
h1,h2{font-weight:500}
a{color:#a9c4ff}
table{border-collapse:collapse;margin:16px 0;font-variant-numeric:tabular-nums}
td,th{border:1px solid #40434a;padding:6px 12px;text-align:left}
figure{margin:0}
img{width:100%;display:block;border:1px solid #40434a;border-radius:8px}
figcaption{padding:8px 0;color:#c7ccd4}
.pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px;margin:28px 0}
nav a{margin-right:14px;white-space:nowrap}
@media(max-width:900px){.pair{grid-template-columns:1fr}}
</style>
<main>
<h1>AXIOREN · Quiet Workspace redesign — before/after (measured)</h1>
<p>Before: <code>baseline-measured/</code> · After: <code>after-final/</code> · Both captured from the real app (recorded live-NIM journal; no new model calls). Measurements: <code>measurements.json</code> in each directory; harness: <code>audit-current.mjs</code>.</p>
<h2>Measured summary</h2>
<table>
<tr><th>Metric</th><th>Before</th><th>After</th></tr>
<tr><td>Orchestrate contrast failures (AA)</td><td>${wsBefore.failures}</td><td><b>${wsAfter.failures}</b></td></tr>
<tr><td>Orchestrate worst contrast</td><td>${wsBefore.worst}:1</td><td><b>${wsAfter.worst}:1</b></td></tr>
<tr><td>Orchestrate smallest font</td><td>${wsBefore.smallest}px</td><td><b>${wsAfter.smallest}px</b></td></tr>
<tr><td>Direct contrast failures (AA)</td><td>${dirBefore.failures}</td><td><b>${dirAfter.failures}</b></td></tr>
<tr><td>Direct worst contrast</td><td>${dirBefore.worst}:1</td><td><b>${dirAfter.worst}:1</b></td></tr>
</table>
<p>System: <a href="design-system.md">design-system.md</a> · Delivery: <a href="DELIVERY.md">DELIVERY.md</a> · Audit: <a href="audit-2026-11-21.md">audit-2026-11-21.md</a></p>
<h2>Surfaces</h2>
<nav>${SURFACES.map(s => `<a href="#${s}-light-1600x900">${s}</a>`).join('')}</nav>
${rows}
</main>
`

fs.writeFileSync(path.join(base, 'evidence-index.html'), html)
console.log(`wrote evidence-index.html with ${pairs.length} before/after pairs`)
