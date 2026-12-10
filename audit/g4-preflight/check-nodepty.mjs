// Reference check: does ConPTY work in this environment at all (node-pty)?
import { createRequire } from 'node:module'

const require = createRequire('E:/Workspace/Projects/Axioren/package.json')
const ptyPath = 'E:/Workspace/Projects/Axioren/node_modules/.pnpm/node-pty@1.2.0-beta.15_patc_4aceb3a2f9fa204aa95c83281c405779/node_modules/node-pty'
const pty = require(ptyPath)

const term = pty.spawn(process.env.ComSpec ?? 'cmd.exe', ['/d', '/c', 'echo nodepty-hello'], {
  name: 'xterm-color',
  cols: 100,
  rows: 30,
  cwd: process.cwd(),
  env: process.env,
})
let out = ''
term.onData(d => { out += d })
term.onExit(({ exitCode }) => {
  console.log('node-pty exit', exitCode, 'bytes', out.length, 'has', out.includes('nodepty-hello'))
  console.log('SAMPLE', JSON.stringify(out.slice(0, 300)))
  process.exit(0)
})
setTimeout(() => { console.log('timeout', out.length); process.exit(1) }, 15000)