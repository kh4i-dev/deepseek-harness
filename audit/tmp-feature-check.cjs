const fs = require('fs')
const p = 'extensions/jev-hub-bridge/lib/client.js'
const s = fs.readFileSync(p, 'utf8')
const checks = {
  'AVAILABILITY_LABEL': s.includes('const AVAILABILITY_LABEL'),
  'AVAILABILITY_TONE': s.includes('const AVAILABILITY_TONE'),
  'EX_SHORT_NAME': s.includes('const EX_SHORT_NAME'),
  'ax-avail-badge CSS': s.includes('ax-avail-badge'),
  'DiagnosticsBox def': s.includes('function DiagnosticsBox'),
  'DiagnosticsBox call': s.includes('h(DiagnosticsBox, { sys, writer })'),
  'details open false': s.includes('open: false'),
  'ExecutorCard uses EX_SHORT_NAME': s.includes('EX_SHORT_NAME[ex.id] ?? ex.title ?? ex.id'),
}
for (const [k, v] of Object.entries(checks)) console.log((v ? 'PASS' : 'FAIL').padEnd(5), k)
const sv = fs.readFileSync('extensions/jev-hub-bridge/src/orchestration-views.js', 'utf8')
console.log('--- orchestration-views.js ---')
for (const [k, v] of Object.entries({
  'resolveAvailability fn': sv.includes('function resolveAvailability'),
  'UNSUPPORTED state': sv.includes('UNSUPPORTED'),
  'UNKNOWN state': sv.includes('UNKNOWN'),
  'OFFLINE state': sv.includes('OFFLINE'),
  'HEALTHY state': sv.includes('HEALTHY'),
  'dispatchStateOf fn': sv.includes('function dispatchStateOf'),
})) console.log((v ? 'PASS' : 'FAIL').padEnd(5), k)
