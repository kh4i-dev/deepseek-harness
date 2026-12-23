import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

// v1.0.1 temp teardown hygiene: mọi mkdtemp tự đăng ký và được dọn sau suite
// (rmSync maxRetries:3 retryDelay:50 — chống EBUSY/EPERM khi Windows còn giữ handle).
import {mkdtempSync as mkTempRaw, rmSync } from 'node:fs'
const TEMP_DIRS = []
const mkTempDir = (...args) => { const dir = mkTempRaw(...args); TEMP_DIRS.push(dir); return dir }
after(() => { for (const dir of TEMP_DIRS) { try { rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 }) } catch { /* handle còn mở trên Windows — temp-hygiene gate sẽ đo */ } } })
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { createCliAdapter } from '../src/dispatcher/adapters.js'
const fresh = () => mkTempDir(path.join(os.tmpdir(), 'axio-cli-rights-'))

test('original escape command is blocked in default restricted execution', async () => {
  const root = fresh(), work = path.join(root,'work'); fs.mkdirSync(work)
  const target = path.join(root,'outside.txt')
  const cli = createCliAdapter({ allowlist: [path.basename(process.execPath)], policy: { mode:'deny', roots:[{root:work}] }, workspaceDir:work })
  const result = await cli.execute({name:'cli_run'}, {cwd:work,command:[process.execPath,'-e',`require('node:fs').writeFileSync(${JSON.stringify(target)},'AUDIT_ONLY')`]})
  assert.equal(result.ok,false); assert.equal(result.code,'UNSUPPORTED_CONTAINMENT'); assert.equal(fs.existsSync(target),false)
})

test('full access requires exact executable identity, one-use grant, explicit environment and action audit', async () => {
  const root=fresh(), actions=[]
  const identity={path:fs.realpathSync.native(process.execPath),sha256:createHash('sha256').update(fs.readFileSync(process.execPath)).digest('hex')}
  const cli=createCliAdapter({ executionMode:'full-access', allowlist:[identity], workspaceDir:root, grantHome:path.join(root,'grants'), audit:e=>actions.push(e), authorizeFullAccess:async req=>({id:'once',owner:'test-owner',expiresAt:Date.now()+10000,commandSha256:req.commandSha256}) })
  const args={command:[process.execPath,'-e','console.log(process.env.NENE_KEY_NVIDIA ?? "NO_SECRET")'],cwd:root}
  const first=await cli.execute({name:'cli_run'},args)
  assert.equal(first.ok,true); assert.match(first.result.stdout,/NO_SECRET/); assert.equal(first.result.accessMode,'full-access')
  const replay=await cli.execute({name:'cli_run'},args); assert.equal(replay.ok,false); assert.equal(replay.code,'grant-replayed')
  assert.ok(actions.some(e=>e.type==='privileged.started')); assert.ok(actions.some(e=>e.type==='privileged.finished'))
  const denied=createCliAdapter({executionMode:'full-access',allowlist:[identity],workspaceDir:root})
  assert.equal((await denied.execute({name:'cli_run'},args)).ok,false)
})
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

test('grant replay is rejected by a separate process after durable consumption',async()=>{
  const root=fresh(),identity={path:fs.realpathSync.native(process.execPath),sha256:createHash('sha256').update(fs.readFileSync(process.execPath)).digest('hex')}
  const options={executionMode:'full-access',allowlist:[identity],workspaceDir:root,grantHome:path.join(root,'grants')}
  const args={command:[process.execPath,'-e','console.log("GRANTED")'],cwd:root}
  const authorize=async req=>({id:'restart-once',owner:'owner',expiresAt:Date.now()+30000,commandSha256:req.commandSha256})
  const adapter=createCliAdapter({...options,authorizeFullAccess:authorize,audit:()=>{}})
  assert.equal((await adapter.execute({name:'cli_run'},args)).ok,true)
  const url=pathToFileURL(path.resolve(import.meta.dirname,'../src/dispatcher/adapters.js')).href
  const code=`import(${JSON.stringify(url)}).then(async({createCliAdapter})=>{const a=createCliAdapter({...${JSON.stringify(options)},authorizeFullAccess:async req=>({id:'restart-once',owner:'owner',expiresAt:Date.now()+30000,commandSha256:req.commandSha256}),audit:()=>{}});console.log(JSON.stringify(await a.execute({name:'cli_run'},${JSON.stringify(args)})))})`
  const result=spawnSync(process.execPath,['-e',code],{encoding:'utf8',timeout:30000})
  assert.equal(result.status,0,result.stderr);assert.equal(JSON.parse(result.stdout).code,'grant-replayed')
})
test('action-audit failure after launch reports unknown outcome instead of ordinary process failure',async()=>{
  const root=fresh(),identity={path:fs.realpathSync.native(process.execPath),sha256:createHash('sha256').update(fs.readFileSync(process.execPath)).digest('hex')}
  const adapter=createCliAdapter({executionMode:'full-access',allowlist:[identity],workspaceDir:root,grantHome:path.join(root,'grants'),authorizeFullAccess:async req=>({id:'audit-failure',owner:'owner',expiresAt:Date.now()+10000,commandSha256:req.commandSha256}),audit:async e=>{if(e.type==='privileged.started')throw new Error('audit unavailable')}})
  const result=await adapter.execute({name:'cli_run'},{command:[process.execPath,'-e','setTimeout(()=>{},500)'],cwd:root})
  assert.equal(result.code,'audit-outcome-unknown')
})
