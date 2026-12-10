const fs = require('fs')
const p = process.argv[2]
const src = fs.readFileSync(p, 'utf8')
const lines = src.split('\n')
let pk = 0, bk = 0, cb = 0
const pkStack = [], bkStack = [], cbStack = []
for (let ln = 1; ln <= lines.length; ln++) {
  const line = lines[ln - 1]
  let localPk = 0, localBk = 0, localCb = 0
  for (let idx = 0; idx < line.length; idx++) {
    const c = line[idx]
    if (c === '/' && line[idx+1] === '/') break
    if (c === '"' || c === "'" || c === '`') {
      const q = c; idx++
      while (idx < line.length) {
        if (line[idx] === '\\') { idx++; idx++; continue }
        if (line[idx] === q) break
        idx++
      }
      continue
    }
    if (c === '(') { pk++; pkStack.push(ln); localPk++ }
    else if (c === ')') {
      if (!pkStack.length) { console.log('UNMATCHED ) at line', ln, 'col', idx+1); process.exit(1) }
      const origL = pkStack.pop(); pk--; localPk--
      if (localPk < 0) { console.log('NEGATIVE pk at line', ln, 'col', idx+1, 'origOpenAt', origL); process.exit(1) }
    }
    else if (c === '[') { bk++; bkStack.push(ln); localBk++ }
    else if (c === ']') { if (!bkStack.length) { console.log('UNMATCHED ] at line', ln, 'col', idx+1); process.exit(1) } bk--; localBk-- }
    else if (c === '{') { cb++; cbStack.push(ln); localCb++ }
    else if (c === '}') { if (!cbStack.length) { console.log('UNMATCHED } at line', ln, 'col', idx+1); process.exit(1) } cb--; localCb-- }
  }
  if (ln >= 1700 && ln <= 1840) {
    console.log(String(ln).padStart(5), 'pk=' + String(pk).padStart(3), 'bk=' + String(bk).padStart(3), 'cb=' + String(cb).padStart(3),
      '|', localPk !== 0 ? 'delta-p=' + localPk : '',
      line.slice(0, 120))
  }
}
console.log('FINAL pk=' + pk, 'bk=' + bk, 'cb=' + cb)
if (pk > 0) console.log('OPEN parens at lines:', pkStack.slice(-5).join(', '))
if (pk < 0) console.log('EXTRA closes')
if (cb > 0) console.log('OPEN braces at lines:', cbStack.slice(-5).join(', '))
