import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const release = process.env.AXIO_SIDECAR_DEBUG !== '1'
const build = spawnSync('cargo', ['build', ...(release ? ['--release'] : [])], { cwd: root, env: process.env, stdio: 'inherit' })
if (build.error) throw build.error
if (build.status !== 0) process.exit(build.status ?? 1)

const names = {
  win32: 'axio_sidecar_native.dll',
  linux: 'libaxio_sidecar_native.so',
  darwin: 'libaxio_sidecar_native.dylib',
}
const library = names[process.platform]
if (!library) throw new Error(`unsupported sidecar platform: ${process.platform}`)
const source = path.join(root, 'target', release ? 'release' : 'debug', library)
const destination = path.join(root, 'npm', `axio-sidecar.${process.platform}-${process.arch}.node`)
fs.mkdirSync(path.dirname(destination), { recursive: true })
fs.copyFileSync(source, destination)
console.log(JSON.stringify({ ok: true, native: destination }))
