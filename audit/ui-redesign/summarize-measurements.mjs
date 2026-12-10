// Summarize a measurements.json produced by audit-current.mjs.
//
// The raw file holds every measured text node; this turns it into the table a
// reviewer reads: the floor of each metric, the worst offenders, and the count
// of identifiers promoted to primary content.
//
// Usage: node audit/ui-redesign/summarize-measurements.mjs <dirName> [dirName...]
import fs from 'node:fs'
import path from 'node:path'

const repo = path.resolve(import.meta.dirname, '../..')
const names = process.argv.slice(2)
if (names.length === 0) throw new Error('usage: node summarize-measurements.mjs <dirName> [dirName...]')

for (const name of names) {
  const file = path.join(repo, 'audit/ui-redesign', name, 'measurements.json')
  const data = JSON.parse(fs.readFileSync(file, 'utf8'))
  console.log(`\n=== ${name} ===`)
  console.log(`head ${data.head?.slice(0, 9) ?? '?'} · ${data.at}`)
  for (const check of data.checks ?? []) console.log(`  ${check.ok ? 'PASS' : 'FAIL'} ${check.name}${check.ok ? '' : ` ${JSON.stringify(check.detail)}`}`)

  const entries = Object.entries(data.measurements ?? {})
  const workspace = entries.filter(([key]) => !key.startsWith('direct-'))
  const direct = entries.filter(([key]) => key.startsWith('direct-'))

  const summarize = (label, rows) => {
    if (rows.length === 0) return
    let minFont = Infinity
    let worst = Infinity
    let failing = 0
    let smallTargets = 0
    let unnamed = 0
    let identifiers = 0
    let overflow = 0
    let inlineStyled = 0
    let elements = 0
    const worstRows = []
    for (const [key, entry] of rows) {
      if (entry.error) { console.log(`  ${label} ${key}: ${entry.error}`); continue }
      minFont = Math.min(minFont, entry.smallestFont ?? Infinity)
      worst = Math.min(worst, entry.worstContrast ?? Infinity)
      failing += entry.failingContrast?.length ?? 0
      smallTargets += entry.smallTargets?.length ?? 0
      unnamed += entry.unnamedControls?.length ?? 0
      identifiers += entry.identifiers?.length ?? 0
      overflow += entry.overflow?.length ?? 0
      inlineStyled += entry.inlineStyled ?? 0
      elements += entry.total ?? 0
      for (const row of (entry.failingContrast ?? []).slice(0, 3)) {
        worstRows.push(`    ${key}: ${row.ratio}:1 ${row.size}px "${row.text}"`)
      }
    }
    console.log(`  ${label}: ${rows.length} captures`)
    console.log(`    smallest font        ${Number.isFinite(minFont) ? minFont : '—'}px`)
    console.log(`    worst contrast       ${Number.isFinite(worst) ? worst : '—'}:1`)
    console.log(`    contrast failures    ${failing}`)
    console.log(`    small hit targets    ${smallTargets}`)
    console.log(`    unnamed controls     ${unnamed}`)
    console.log(`    visible identifiers  ${identifiers}`)
    console.log(`    overflow elements    ${overflow}`)
    console.log(`    inline-styled nodes  ${inlineStyled} of ${elements}`)
    for (const row of worstRows.slice(0, 8)) console.log(row)
  }
  summarize('workspace', workspace)
  summarize('direct', direct)
}
