const fs = require('fs')
const p = process.argv[2]
const src = fs.readFileSync(p, 'utf8')
let i = 0, line = 1
// Track separate stacks for each bracket type
const pk = [] // parens
const bk = [] // brackets
const cb = [] // curly braces
let depth = 0
function scanChar(c, pos) {
  if (c === '(') { pk.push(pos); depth++; }
  else if (c === ')') { if (!pk.length) { console.log('UNMATCHED ) at line', line); process.exit(1) } pk.pop(); depth--; }
  else if (c === '[') { bk.push(pos); depth++; }
  else if (c === ']') { if (!bk.length) { console.log('UNMATCHED ] at line', line); process.exit(1) } bk.pop(); depth--; }
  else if (c === '{') { cb.push(pos); depth++; }
  else if (c === '}') { if (!cb.length) { console.log('UNMATCHED } at line', line); process.exit(1) } cb.pop(); depth--; }
}
for (let idx = 0; idx < src.length; idx++) {
  const c = src[idx]
  if (c === '\n') { line++; continue }
  if (c === '/' && src[idx+1] === '/') { while (idx < src.length && src[idx] !== '\n') idx++; continue }
  if (c === '/' && src[idx+1] === '*') { idx += 2; while (idx < src.length && !(src[idx] === '*' && src[idx+1] === '/')) { if (src[idx] === '\n') line++; idx++ } idx++; continue }
  if (c === '"' || c === "'" || c === '`') {
    const q = c
    i = idx + 1
    while (i < src.length) {
      if (src[i] === '\\') { i += 2; continue }
      if (src[i] === '\n') line++
      if (src[i] === q) { i++; break }
      i++
    }
    idx = i - 1
    continue
  }
  scanChar(c, line)
}
if (depth !== 0) {
  console.log('DEPTH', depth)
  console.log('remaining parens:', JSON.stringify(pk.map(l=>l)))
  console.log('remaining brackets:', JSON.stringify(bk.map(l=>l)))
  console.log('remaining braces:', JSON.stringify(cb.map(l=>l)))
  process.exit(1)
}
console.log('BALANCED')
