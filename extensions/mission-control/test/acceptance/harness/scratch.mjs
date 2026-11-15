// scratch.mjs — môi trường scratch RIÊNG cho acceptance (không đụng vault, repo hay
// profile của người dùng). Mỗi case nhận một scratch độc lập và phải tự cleanup.
//
// Nguyên tắc:
//  - Mọi đường dẫn nằm dưới os.tmpdir()/axioren-mc-accept-<label>-<rand>.
//  - Port do OS cấp (listen 0) — không hardcode, không chiếm port của app đang chạy.
//  - Cleanup idempotent: kill process đã đăng ký trước, rồi mới rm cây thư mục.

import { execFile } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { mkdtemp, mkdir, writeFile, readdir, readFile, rm, stat } from 'node:fs/promises'
import { createServer } from 'node:net'
import { promisify } from 'node:util'
import os from 'node:os'
import path from 'node:path'

const exec = promisify(execFile)

/** Token phiên do runner sinh — không đọc token từ app/IDE khác. */
export function newToken() {
  return randomBytes(36).toString('base64url')
}

/** Port trống do OS cấp; dùng cho Chrome CDP (plugin tự dùng listen 0). */
export async function allocPort() {
  const server = createServer()
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const { port } = server.address()
  await new Promise(resolve => server.close(resolve))
  return port
}

/** Đường dẫn executable tuyệt đối đã tồn tại (plugin từ chối đường dẫn tương đối). */
export async function resolveBinary(name) {
  const found = await exec(process.platform === 'win32' ? 'where.exe' : 'which', [name])
  const first = found.stdout.split(/\r?\n/).map(line => line.trim()).find(Boolean)
  if (!first) throw new Error(`không tìm thấy executable ${name}`)
  const info = await stat(first)
  if (!info.isFile()) throw new Error(`executable ${name} không phải file: ${first}`)
  return first
}

async function git(cwd, args) {
  return (await exec('git', ['-C', cwd, ...args], { windowsHide: true })).stdout
}

/**
 * Scratch env: repo Git sạch, journal canonical, thư mục receipt, thư mục artifacts.
 * @param {string} label Nhãn ngắn cho tên thư mục tạm.
 */
export async function createScratch(label) {
  const root = await mkdtemp(path.join(os.tmpdir(), `axioren-mc-accept-${label}-`))
  const paths = {
    root,
    repo: path.join(root, 'repo'),
    evidence: path.join(root, 'evidence'),
    journal: path.join(root, 'journal'),
    artifacts: path.join(root, 'artifacts'),
    browser: path.join(root, 'browser'),
  }
  for (const dir of [paths.repo, paths.evidence, paths.journal, paths.artifacts, paths.browser]) await mkdir(dir, { recursive: true })

  await git(paths.repo, ['init', '-q'])
  await git(paths.repo, ['config', 'user.email', 'acceptance@axioren.invalid'])
  await git(paths.repo, ['config', 'user.name', 'Axioren Acceptance'])
  await writeFile(path.join(paths.repo, 'README.md'), '# acceptance scratch repo\n', 'utf8')
  await git(paths.repo, ['add', 'README.md'])
  await git(paths.repo, ['commit', '-q', '-m', 'scratch baseline'])
  const head = (await git(paths.repo, ['rev-parse', '--short', 'HEAD'])).trim()

  const ownedPids = new Set()
  let cleaned = false

  const scratch = {
    label,
    root,
    paths,
    head,
    journalPath: path.join(paths.journal, 'events.jsonl'),
    token: newToken(),
    /** Đăng ký process do test này sinh ra để cleanup không bỏ sót. */
    own(pid) {
      if (Number.isInteger(pid)) ownedPids.add(pid)
      return pid
    },
    disown(pid) {
      ownedPids.delete(pid)
    },
    /** Ghi journal canonical (JSONL, seq tăng đúng 1, kết thúc bằng '\n'). */
    async writeJournal(events) {
      const lines = events.map(event => JSON.stringify(event)).join('\n')
      await writeFile(scratch.journalPath, `${lines}\n`, 'utf8')
      return scratch.journalPath
    },
    /** Đọc lại byte journal — dùng để chứng minh request không ghi vào nguồn canonical. */
    async readJournal() {
      return readFile(scratch.journalPath, 'utf8')
    },
    /** Receipt fixture: hợp lệ + hỏng + tên không khớp filter của reader. */
    async writeReceipts(spec) {
      for (const [name, body] of Object.entries(spec)) {
        await writeFile(path.join(paths.evidence, name), body, 'utf8')
      }
    },
    async cleanup() {
      if (cleaned) return
      cleaned = true
      for (const pid of ownedPids) {
        try { process.kill(pid) } catch { /* process đã chết: không còn gì để dọn */ }
      }
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          await rm(root, { recursive: true, force: true, maxRetries: 3 })
          return
        } catch (error) {
          if (attempt === 3) throw new Error(`cleanup scratch thất bại: ${error.message}`)
          await new Promise(resolve => setTimeout(resolve, 150))
        }
      }
    },
  }
  return scratch
}

/**
 * Snapshot nội dung cây thư mục: dùng để chứng minh request bị chặn KHÔNG tạo side effect.
 * Bỏ qua thư mục `.git` vì Git tự làm mới stat-cache của index khi đọc — đó là
 * bookkeeping của Git, không phải ghi dữ liệu của sản phẩm; trạng thái Git được
 * kiểm riêng bằng `gitState()`.
 * @param {string[]} dirs
 */
export async function snapshotTree(dirs) {
  const files = {}
  for (const dir of dirs) {
    for (const relative of await walk(dir)) {
      const absolute = path.join(dir, relative)
      const info = await stat(absolute)
      const content = info.isFile() ? await readFile(absolute) : Buffer.alloc(0)
      files[path.join(path.basename(dir), relative).replaceAll('\\', '/')] = createHash('sha256').update(content).digest('hex')
    }
  }
  return files
}

/** So sánh hai snapshot; trả danh sách khác biệt (rỗng = không đổi). */
export function diffSnapshots(before, after) {
  const changes = []
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (before[key] !== after[key]) changes.push({ path: key, before: before[key] ?? null, after: after[key] ?? null })
  }
  return changes
}

async function walk(dir, prefix = '') {
  let entries
  try {
    entries = await readdir(path.join(dir, prefix), { withFileTypes: true })
  } catch {
    return []
  }
  const out = []
  for (const entry of entries) {
    const relative = path.join(prefix, entry.name)
    if (entry.isDirectory()) {
      if (entry.name === '.git') continue
      out.push(...await walk(dir, relative))
    } else if (entry.isFile()) out.push(relative)
  }
  return out
}

/** Trạng thái Git nhìn thấy được: HEAD + danh sách file thay đổi (rỗng = sạch). */
export async function gitState(repo) {
  const status = (await exec('git', ['-C', repo, 'status', '--porcelain'], { windowsHide: true })).stdout.trim()
  const head = (await exec('git', ['-C', repo, 'rev-parse', 'HEAD'], { windowsHide: true })).stdout.trim()
  return { head, status }
}

/**
 * Cây process con (đệ quy) của một PID — dùng để chứng minh không để process mồ côi.
 * @param {number} pid PID gốc.
 * @returns {Promise<Array<{ pid: number, parentPid: number, name: string }>>}
 */
export async function descendantsOf(pid) {
  if (process.platform !== 'win32') {
    const { stdout } = await exec('ps', ['-eo', 'pid=,ppid=,comm='])
    const rows = stdout.split(/\r?\n/).map(line => line.trim().split(/\s+/)).filter(row => row.length >= 3)
      .map(([child, parent, ...rest]) => ({ pid: Number(child), parentPid: Number(parent), name: rest.join(' ') }))
    return closure(rows, pid)
  }
  const script = 'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name | ConvertTo-Json -Compress'
  const { stdout } = await exec(await resolveBinary('pwsh'), ['-NoProfile', '-Command', script], { windowsHide: true, maxBuffer: 8 * 1024 * 1024 })
  const parsed = JSON.parse(stdout)
  const rows = (Array.isArray(parsed) ? parsed : [parsed]).map(row => ({ pid: row.ProcessId, parentPid: row.ParentProcessId, name: row.Name }))
  return closure(rows, pid)
}

function closure(rows, rootPid) {
  const found = []
  const parents = new Set([rootPid])
  for (let depth = 0; depth < 6; depth++) {
    let added = false
    for (const row of rows) {
      if (parents.has(row.parentPid) && !parents.has(row.pid)) {
        found.push(row)
        parents.add(row.pid)
        added = true
      }
    }
    if (!added) break
  }
  return found
}

/** PID còn sống? (tín hiệu 0 không gửi gì, chỉ kiểm tra tồn tại). */
export function isAlive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

/** Chờ tới khi predicate đúng hoặc hết hạn; trả false thay vì ném. */
export async function waitFor(predicate, { timeoutMs = 5000, intervalMs = 50 } = {}) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await predicate()) return true
    await new Promise(resolve => setTimeout(resolve, intervalMs))
  }
  return false
}
