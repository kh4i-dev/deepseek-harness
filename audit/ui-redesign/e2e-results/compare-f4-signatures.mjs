// F4 failure-signature comparison: baseline lane log (2026-11-21) vs the F4
// attribution rerun at HEAD e64927dd. Produces identical / new / fixed file
// sets with per-file test counts.
import { readFileSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const read = (file) => readFileSync(join(here, file), 'utf8')

/** Per-file verdict lines: `❯ <file> (N tests | M failed...) <duration>`. */
function extractVerdicts(log) {
  const verdicts = new Map()
  for (const match of log.matchAll(/(?:❯|✓|×) (apps\/web\/tests\/[^\s(]+\.e2e\.ts) \((\d+) tests?(?: \| (\d+) failed)?(?: \| (\d+) skipped)?\)/g)) {
    const [, file, total, failed, skipped] = match
    verdicts.set(file, { total: Number(total), failed: Number(failed ?? 0), skipped: Number(skipped ?? 0) })
  }
  return verdicts
}

const baseline = extractVerdicts(read('web-lane-full.log'))
const current = extractVerdicts(read('web-lane-f4-attribution.log'))

const report = {
  baselineRun: '2026-11-21 (web-lane-full.log, partial — user-cancelled ~2.6h, failure pattern recorded identical to the complete 124/123/5 run)',
  currentRun: `2026-11-26 (web-lane-f4-attribution.log, full build+lane at ${'e64927dd'} with the host-aggregate typecheck fix)`,
  baselineFilesSeen: baseline.size,
  currentFilesSeen: current.size,
}
const rows = []
for (const [file, base] of baseline) {
  const now = current.get(file)
  if (now === undefined) rows.push({ file, status: 'NOT-SEEN-IN-CURRENT-PARTIAL-LOG', baseline: base })
  else if (now.failed === base.failed && now.total === base.total) rows.push({ file, status: 'IDENTICAL-FAILURE-COUNTS', baseline: base, current: now })
  else if (now.failed < base.failed) rows.push({ file, status: 'IMPROVED', baseline: base, current: now })
  else rows.push({ file, status: 'WORSE', baseline: base, current: now })
}
for (const [file, now] of current) {
  // The baseline log is PARTIAL (107 of the 123 baseline-failed files were
  // captured before cancellation). A current failure absent from it is NOT
  // provably new — label it honestly and let the recorded complete-baseline
  // summary (123 failed files) bound the interpretation.
  if (!baseline.has(file)) rows.push({ file, status: now.failed > 0 ? 'FAILURE-NOT-IN-PARTIAL-BASELINE' : 'CURRENT-PASS-BASELINE-UNOBSERVED', current: now })
}
report.rows = rows.sort((a, b) => a.status.localeCompare(b.status) || a.file.localeCompare(b.file))
report.summary = Object.entries(rows.reduce((acc, row) => { acc[row.status] = (acc[row.status] ?? 0) + 1; return acc }, {}))

writeFileSync(join(here, 'f4-signature-comparison.json'), JSON.stringify(report, null, 2) + '\n')
console.log(JSON.stringify(report.summary))
console.log(`baseline files: ${baseline.size}; current files: ${current.size}; rows: ${rows.length}`)
