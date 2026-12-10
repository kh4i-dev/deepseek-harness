const fs = require('fs')
const p = process.argv[2]
const from = parseInt(process.argv[3] || '1', 10)
const to = parseInt(process.argv[4] || '999999', 10)
const src = fs.readFileSync(p, 'utf8')
const lines = src.split('\n')
let depth = 0
let pk = 0, bk = 0, cb = 0
for (let ln = 1; ln <= lines.length; ln++) {
  const line = lines[ln - 1]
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
    if (c === '(') { pk++; depth++ }
    else if (c === ')') { pk--; depth-- }
    else if (c === '[') { bk++; depth++ }
    else if (c === ']') { bk--; depth-- }
    else if (c === '{') { cb++; depth++ }
    else if (c === '}') { cb--; depth-- }
  }
  if (ln >= from && ln <= to) {
    console.log(String(ln).padStart(5), 'depth=' + String(depth).padStart(4), 'p=' + pk, 'b=' + bk, 'c=' + cb, '|', line.slice(0, 100))
  }
}
