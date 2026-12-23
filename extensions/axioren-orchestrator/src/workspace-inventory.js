/** Complete file inventory for task review; external effects remain unobserved. */
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { toLongPath, withinDir } from './policy.js'

/** Hash every workspace file without following links or reading Git administrative data. */
export function inventoryWorkspace(root) {
  const result = { root: toLongPath(root), complete: true, files: {}, issues: [], outsideEffects: 'UNKNOWN' }
  const walk = (dir, relative = '') => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a,b) => a.name.localeCompare(b.name))) {
      if (entry.name === '.git') continue
      const rel = relative ? `${relative}/${entry.name}` : entry.name
      const full = path.join(dir, entry.name), stat = fs.lstatSync(full)
      if (stat.isSymbolicLink()) {
        result.files[rel] = { kind: 'link', target: fs.readlinkSync(full) }
        result.complete = false; result.issues.push(`link cannot be safely attributed: ${rel}`)
      } else if (stat.isDirectory()) walk(full, rel)
      else if (stat.isFile()) {
        const contents = fs.readFileSync(full), after = fs.statSync(full)
        if (stat.size !== after.size || stat.mtimeMs !== after.mtimeMs) throw new Error(`file changed during inventory: ${rel}`)
        result.files[rel] = { kind: 'file', sha256: createHash('sha256').update(contents).digest('hex'), bytes: contents.length }
      } else { result.complete = false; result.issues.push(`unsupported file type: ${rel}`) }
    }
  }
  try { walk(result.root) } catch (error) { result.complete = false; result.issues.push(String(error.message)) }
  return result
}

function sameInventoryEntry(a, b) {
  if (a === b) return true
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false
  if (a.kind !== b.kind) return false
  if (a.kind === 'file') return a.sha256 === b.sha256 && a.bytes === b.bytes
  if (a.kind === 'link') return a.target === b.target
  return JSON.stringify(Object.keys(a).sort().map((k) => [k, a[k]])) === JSON.stringify(Object.keys(b).sort().map((k) => [k, b[k]]))
}

/** Compare all created, changed and deleted paths against canonical declared paths. */
export function reviewWorkspace(before, after, writes = []) {
  if (!before?.complete || !after?.complete || before.root !== after.root) return { complete: false, changes: [], outOfScope: [], reason: 'complete matching before/after inventories required', outsideEffects: 'UNKNOWN' }
  const allowed = new Set()
  for (const write of writes) {
    const canonical = toLongPath(path.resolve(before.root, write.path))
    if (!withinDir(canonical, before.root)) return { complete: false, changes: [], outOfScope: [], reason: 'declared path outside observed workspace', outsideEffects: 'UNKNOWN' }
    allowed.add(path.relative(before.root, canonical).replaceAll('\\', '/').toLowerCase())
  }
  const changes = []
  for (const name of new Set([...Object.keys(before.files), ...Object.keys(after.files)])) {
    const a = before.files[name], b = after.files[name]
    if (!sameInventoryEntry(a, b)) changes.push({ path: name, kind: !a ? 'created' : !b ? 'deleted' : 'modified', before: a ?? null, after: b ?? null })
  }
  return { complete: true, changes, outOfScope: changes.filter(c => !allowed.has(c.path.toLowerCase())), outsideEffects: 'UNKNOWN' }
}
