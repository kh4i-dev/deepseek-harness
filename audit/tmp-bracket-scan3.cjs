const fs = require('fs')
const p = process.argv[2]
const src = fs.readFileSync(p, 'utf8')
let i = 0
let line = 1
let col = 1
let pk = 0, bk = 0, cb = 0
const pkStack = [], bkStack = [], cbStack = []
while (i < src.length) {
  const c = src[i]
  if (c === '\n') { line++; col = 1; i++; continue }
  if (c === '/' && src[i+1] === '/') {
    while (i < src.length && src[i] !== '\n') i++
    continue
  }
  if (c === '/' && src[i+1] === '*') {
    i += 2
    while (i < src.length && !(src[i] === '*' && src[i+1] === '/')) {
      if (src[i] === '\n') { line++; col = 1 } else { col++ }
      i++
    }
    i += 2
    continue
  }
  if (c === '"' || c === "'" || c === '`') {
    const q = c
    i++
    while (i < src.length) {
      if (src[i] === '\\') { i += 2; continue }
      if (src[i] === '\n') { line++; col = 1 } else { col++ }
      if (src[i] === q) { i++; break }
      i++
    }
    continue
  }
  // Now check bracket chars
  if (c === '(') { pk++; pkStack.push(line); col++; i++; continue }
  if (c === ')') {
    if (!pkStack.length) { console.log('UNMATCHED ) at line', line, 'col', col); process.exit(1) }
    const origL = pkStack.pop(); pk--; col++; i++
    continue
  }
  if (c === '[') { bk++; bkStack.push(line); col++; i++; continue }
  if (c === ']') { if (!bkStack.length) { console.log('UNMATCHED ] at line', line, 'col', col); process.exit(1) } bk--; col++; i++; continue }
  if (c === '{') { cb++; cbStack.push(line); col++; i++; continue }
  if (c === '}') { if (!cbStack.length) { console.log('UNMATCHED } at line', line, 'col', col); process.exit(1) } cb--; col++; i++; continue }
  col++; i++
}
console.log('FINAL pk=' + pk, 'bk=' + bk, 'cb=' + cb)
if (pk > 0) console.log('OPEN parens at lines:', pkStack.slice(-5).join(', '))
if (pk < 0) console.log('EXTRA close parens')
if (cb > 0) console.log('OPEN braces at lines:', cbStack.slice(-5).join(', '))
if (cb < 0) console.log('EXTRA close braces')
if (bk > 0) console.log('OPEN brackets at lines:', bkStack.slice(-5).join(', '))
if (bk < 0) console.log('EXTRA close brackets')
