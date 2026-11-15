/** Native CLI execution is full access; restricted execution has no containment provider. */
import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'

const digest = value => createHash('sha256').update(value).digest('hex')
const failure = (code,error) => ({ok:false,code,error})

/** Build an adapter that requires a durable, one-use owner grant for each exact privileged command. */
export function createGrantedCli({ executionMode = 'restricted', allowlist = [], workspaceDir, timeoutMs = 30000, grantHome, authorizeFullAccess, audit, env = {} }) {
  const active = new Set()
  let closed = false
  const safeEnv = Object.fromEntries(Object.entries(env).filter(([key]) => ['PATH','SystemRoot','SYSTEMROOT','WINDIR','TEMP','TMP','LANG'].includes(key)))
  return {
    id: 'cli',
    async execute(tool,args) {
      if (closed) return failure('adapter-stopped','Adapter has stopped')
      if (tool.name !== 'cli_run') return failure('unknown-cli-tool','CLI accepts cli_run only')
      if (executionMode !== 'full-access') return failure('UNSUPPORTED_CONTAINMENT','Restricted CLI has no OS containment provider; execution blocked')
      if (typeof authorizeFullAccess !== 'function' || typeof audit !== 'function' || !path.isAbsolute(grantHome ?? '')) return failure('full-access-not-authorized','Full access requires an owner channel, durable grants and action auditing')
      if (!Array.isArray(args.command) || !args.command.length || args.command.some(v=>typeof v !== 'string') || !path.isAbsolute(args.command[0])) return failure('invalid-command','An absolute executable and string arguments are required')
      let executable, hash
      try { executable = fs.realpathSync.native(args.command[0]); hash = digest(fs.readFileSync(executable)) } catch (error) { return failure('executable-unavailable',String(error.message)) }
      const trusted = allowlist.find(entry=>typeof entry === 'object' && entry.path === executable && entry.sha256 === hash)
      if (!trusted) return failure('executable-not-trusted','Executable path and SHA-256 do not match configured identity')
      const cwd = path.resolve(args.cwd ?? workspaceDir)
      const commandSha256 = digest(JSON.stringify({executable,hash,args:args.command.slice(1),cwd,env:safeEnv}))
      const request = {accessMode:'full-access',sandboxed:false,executable,executableSha256:hash,args:args.command.slice(1),cwd,commandSha256}
      let grant
      try { grant = await authorizeFullAccess(request) } catch (error) { return failure('grant-channel-failed',String(error.message)) }
      if (closed) return failure('adapter-stopped','Adapter stopped while awaiting authorization')
      if (!grant || typeof grant.id !== 'string' || !grant.id || typeof grant.owner !== 'string' || !grant.owner || grant.commandSha256 !== commandSha256 || !Number.isFinite(grant.expiresAt) || grant.expiresAt <= Date.now()) return failure('grant-invalid','Missing, expired or mismatched full-access grant')
      try {
        fs.mkdirSync(grantHome,{recursive:true})
        const fd=fs.openSync(path.join(grantHome,digest(grant.id)+'.used'),'wx')
        try {fs.writeFileSync(fd,JSON.stringify({commandSha256,owner:grant.owner,at:new Date().toISOString()}));fs.fsyncSync(fd)} finally {fs.closeSync(fd)}
      } catch (error) { return failure(error.code === 'EEXIST' ? 'grant-replayed' : 'grant-record-failed','Grant cannot be durably consumed; no process launched') }
      try { await audit({type:'privileged.authorized',grantId:grant.id,owner:grant.owner,commandSha256,accessMode:'full-access',sandboxed:false}) } catch (error) { return failure('audit-unavailable','Action audit failed before execution; grant remains consumed') }
      if (closed || grant.expiresAt <= Date.now()) return failure('grant-expired-or-stopped','Grant expired or adapter stopped before launch')
      if (fs.realpathSync.native(executable) !== executable || digest(fs.readFileSync(executable)) !== hash) return failure('executable-changed','Executable identity changed while awaiting authorization')
      return await new Promise(resolve => {
        let startedAudit = Promise.resolve()
        let child,stdout='',stderr='',timedOut=false,settled=false,auditFailed=false
        const finish=async (result) => {
          if(settled)return;settled=true;clearTimeout(timer);if(child)active.delete(child)
          await startedAudit
          try {await audit({type:'privileged.finished',grantId:grant.id,pid:child?.pid??null,exitCode:result.result?.exitCode??null,timedOut})} catch (error) {resolve(failure('audit-outcome-unknown','Process may have run; final audit failed; do not retry automatically'));return}
          resolve(auditFailed ? failure('audit-outcome-unknown','Process may have run before action auditing failed; do not retry automatically') : result)
        }
        let timer
        try { child=spawn(executable,args.command.slice(1),{cwd,env:safeEnv,shell:false,windowsHide:true});active.add(child) } catch (error) {void finish(failure('spawn-failed',String(error.message)));return}
        timer=setTimeout(()=>{timedOut=true;if(active.has(child))child.kill('SIGKILL')},timeoutMs)
        child.once('spawn',()=>{startedAudit=Promise.resolve().then(()=>audit({type:'privileged.started',grantId:grant.id,pid:child.pid,accessMode:'full-access',sandboxed:false})).catch(()=>{auditFailed=true;if(active.has(child))child.kill('SIGKILL')})})
        child.stdout?.on('data',d=>{if(stdout.length<8000)stdout+=String(d).slice(0,8000-stdout.length)})
        child.stderr?.on('data',d=>{if(stderr.length<4000)stderr+=String(d).slice(0,4000-stderr.length)})
        child.once('error',error=>{void finish(failure('spawn-error',String(error.message)))})
        child.once('close',code=>{void finish({ok:code===0&&!timedOut,result:{exitCode:code,timedOut,stdout,stderr,spawned:true,accessMode:'full-access',sandboxed:false,externalEffects:'UNKNOWN',descendantCleanup:'UNKNOWN'}})})
      })
    },
    /** Terminate only live handles acquired by this adapter, never an arbitrary PID. */
    async dispose() { closed=true;await Promise.all([...active].map(child=>new Promise(resolve=>{child.once('exit',resolve);child.once('error',resolve);child.kill('SIGKILL')}))) },
  }
}
