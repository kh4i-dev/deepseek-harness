// project-copy.js — a throwaway copy of a worktree with the packages of its project, for checks that need both.
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'

/** Copy the files Git does not ignore, so that `.env` and similar files stay out. */
async function copySources(workDir, target) {
  const { stdout } = await promisify(execFile)('git', ['-C', workDir, 'ls-files', '-coz', '--exclude-standard'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 30_000, windowsHide: true })
  for (const file of new Set(stdout.split('\0'))) {
    if (file === '' || file.startsWith('node_modules/')) continue
    const source = path.join(workDir, file)
    // A link could lead out of the worktree, and a deleted file is still listed.
    if (!fs.lstatSync(source, { throwIfNoEntry: false })?.isFile()) continue
    const copy = path.join(target, file)
    await fs.promises.mkdir(path.dirname(copy), { recursive: true })
    await fs.promises.copyFile(source, copy)
  }
}

/**
 * Run `use` on a temporary copy of `workDir` that sees the `node_modules` of `projectDir`, then remove it.
 * @param {{ workDir: string, projectDir: string }} options
 * @param {(copy: { scratch: string, root: string, temp: string, modules: string }) => Promise<unknown>} use
 * @returns {Promise<{ value?: unknown, error?: Error }>} `error` when the copy could not be made.
 */
export async function withProjectCopy({ workDir, projectDir }, use) {
  const modules = fs.realpathSync.native(path.join(projectDir, 'node_modules'))
  const scratch = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'axio-verify-')))
  const root = path.join(scratch, 'copy')
  const temp = path.join(scratch, 'tmp')
  const link = path.join(root, 'node_modules')
  try {
    try {
      fs.mkdirSync(root)
      fs.mkdirSync(temp)
      await copySources(workDir, root)
      fs.symlinkSync(modules, link, 'junction')
    } catch (error) { return { error } }
    return { value: await use({ scratch, root, temp, modules }) }
  } finally {
    // Remove the link by itself first, so that clearing the copy can never reach the project's packages.
    try { fs.unlinkSync(link) } catch { /* not created */ }
    fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
  }
}
