import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { BridgeStore } from '../src/store.js'
import { BridgeEngine } from '../src/engine.js'
import { DshExecutor } from '../src/dsh-executor.js'
import { apply } from '../src/index.js'

function engineFixture() {
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'axio-lifecycle-')), store=new BridgeStore(root);store.load()
  const dsh={cliEntry:'controlled', calls:0, spawn(){this.calls++;return {pid:800001,exitPromise:new Promise(()=>{})}},isAlive:()=>false,dispose(){this.disposed=true}}
  const engine=new BridgeEngine({store,dshExecutor:dsh,hubExecutor:{},dirs:{workRoot:root,dshWork:path.join(root,'work'),hubWork:root},isolation:{ok:true,scratchRoot:root,dshHome:root,agentsHome:root},scratchRoot:root,env:{AXIO_DEFAULT_EXECUTOR:'dsh-agent-loop'}})
  const accepted=engine.acceptGoal({goalId:'lifecycle',text:'recover',parts:[{name:'a',complexity:'focused',spec:{writes:[{path:'a.txt',content:'OK'}],verifyChecks:[{type:'contains',path:'a.txt',text:'OK'}],maxReviewerRepairs:0}}]})
  return {root,store,dsh,engine,task:accepted.tasks[0]}
}
test('restart at verifying reuses recorded baseline and never repeats the write',async()=>{
  const f=engineFixture();fs.writeFileSync(path.join(f.root,'work/a.txt'),'OK');f.engine.setTask(f.task,'verifying','simulated crash')
  const before=fs.statSync(path.join(f.root,'work/a.txt')).mtimeMs
  const restored=new BridgeStore(f.root);restored.load()
  const engine=new BridgeEngine({store:restored,dshExecutor:f.dsh,hubExecutor:{},dirs:f.engine.dirs,scratchRoot:f.root,isolation:f.engine.isolation,env:{AXIO_DEFAULT_EXECUTOR:'dsh-agent-loop'}})
  await engine.recoverOnBoot()
  assert.equal(restored.state.tasks[0].status,'done');assert.equal(f.dsh.calls,1);assert.equal(fs.statSync(path.join(f.root,'work/a.txt')).mtimeMs,before)
})
test('unknown live PID and spawn without recorded handle block automatic redispatch',async()=>{
  const f=engineFixture();f.dsh.isAlive=()=>true;await f.engine.recoverOnBoot();assert.equal(f.task.status,'blocked');assert.equal(f.dsh.calls,1)
  const g=engineFixture();g.task.dsh=null;g.task.spawnIntent={attempt:1};await g.engine.recoverOnBoot();assert.equal(g.task.status,'blocked');assert.equal(g.dsh.calls,1)
})
test('disable stops owned executor; kill refuses unrelated PID',()=>{
  const f=engineFixture();f.engine.stop();assert.equal(f.dsh.disposed,true);f.engine.scheduleReady();assert.equal(f.dsh.calls,1)
  const executor=new DshExecutor({cliEntry:path.resolve('apps/cli/lib/bin.js')});assert.equal(executor.kill(process.pid),false)
})
test('failed auth occurs before writer, engine or timers are acquired',()=>{
  const saved={...process.env};const root=fs.mkdtempSync(path.join(os.tmpdir(),'axio-auth-boot-'));const home=path.join(root,'not-a-directory');fs.writeFileSync(home,'owned')
  let effects=0
  try {
    Object.assign(process.env,{AXIO_BRIDGE_PORT:'1',AXIO_HOME:home,AXIO_HUB_URL:'http://127.0.0.1:1'});delete process.env.AXIO_BRIDGE_TOKEN
    assert.throws(()=>apply({effect(){effects++},logger:{warn(){}}}));assert.equal(effects,0)
  } finally { for(const key of Object.keys(process.env))if(!(key in saved))delete process.env[key];Object.assign(process.env,saved) }
})

test('unknown or unmatched retry attempt quarantines workspace across restart',async()=>{
  for(const retry of [false,true]) {
    const f=engineFixture()
    f.engine.acceptGoal({text:'queued',parts:[{name:'b',complexity:'focused',spec:{writes:[]}}]})
    assert.equal(f.dsh.calls,1)
    if(retry) {f.task.spawnIntent={attempt:2};f.task.dsh.attempt=1;f.dsh.isAlive=()=>false}
    else f.dsh.isAlive=()=>true
    await f.engine.recoverOnBoot()
    assert.equal(f.store.state.workspaceQuarantined,true);assert.equal(f.dsh.calls,1)
    const restored=new BridgeStore(f.root);restored.load();assert.equal(restored.state.workspaceQuarantined,true)
  }
})
test('recovery cannot adopt a missing baseline or hide undeclared effects before retry',async()=>{
  for(const missingBaseline of [true,false]) {
    const f=engineFixture();fs.writeFileSync(path.join(f.root,'work/undeclared.txt'),'UNDECLARED')
    if(missingBaseline)delete f.task.workspaceBefore
    await f.engine.reconcileDsh(f.task,'dead worker with absent declared output')
    assert.equal(f.dsh.calls,1);assert.equal(f.task.status,'blocked')
  }
})
test('manual verification rejects a live worker and duplicate verification stays serialized',async()=>{
  const f=engineFixture();fs.writeFileSync(path.join(f.root,'work/a.txt'),'OK');f.dsh.isAlive=()=>true
  await assert.rejects(f.engine.verifyTask(f.task),e=>e.status===409)
  assert.equal(f.task.status,'running');assert.equal(f.dsh.calls,1)
  f.dsh.isAlive=()=>false
  let release;const paused=new Promise(r=>{release=r});const original=f.engine.captureArtifactDiff.bind(f.engine)
  f.engine.captureArtifactDiff=async task=>{await paused;return original(task)}
  const first=f.engine.verifyTask(f.task)
  await assert.rejects(f.engine.verifyTask(f.task),e=>e.status===409)
  release();await first;assert.equal(f.task.status,'done')
})
test('shutdown drains paused Hub admission and does not admit after stop',async()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'axio-stop-'));const store=new BridgeStore(root);store.load()
  let release,admissions=0;const health=new Promise(r=>{release=r})
  const hub={health:()=>health,async ensurePlanner(){},async admit(){admissions++;return {status:202}}}
  const engine=new BridgeEngine({store,hubExecutor:hub,dshExecutor:{},dirs:{workRoot:root,hubWork:root,dshWork:root},env:{AXIO_DEFAULT_EXECUTOR:'dsh-agent-loop'}})
  engine.acceptGoal({text:'paused hub',parts:[{name:'a',complexity:'multi-step',needsIndependentVerify:true}]})
  const stopping=engine.stop();release({project_root:root});await stopping
  assert.equal(admissions,0);assert.equal(engine.operations.size,0)
})
import { spawn } from 'node:child_process'
import { once } from 'node:events'

test('executor disposal awaits termination of its real owned child handle',async()=>{
  const child=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{windowsHide:true,stdio:'ignore'})
  await once(child,'spawn')
  const executor=new DshExecutor({cliEntry:path.resolve('apps/cli/lib/bin.js')});executor.children.set(child.pid,child)
  const exited=once(child,'exit')
  try {await executor.dispose();await exited;assert.ok(child.exitCode!==null||child.signalCode!==null)} finally {if(child.exitCode===null&&child.signalCode===null)child.kill('SIGKILL')}
})

test('an in-process worker renews its lease once a third of the TTL is spent, not on every tick',async()=>{
  const f=engineFixture(), renewals=()=>f.store.eventsSince(0,500).filter(e=>e.type==='axio.task.lease.heartbeat').length
  f.task.executor='axio-dispatcher';f.task.loopOwner={open:true};f.task.status='running'
  f.task.lease={owner:f.store.state.instanceId,pid:process.pid,expiresAt:Date.now()+f.engine.taskLeaseTtlMs}
  await f.engine.tick();await f.engine.tick()
  assert.equal(renewals(),0)
  f.task.lease.expiresAt=Date.now()+f.engine.taskLeaseTtlMs/2
  await f.engine.tick();await f.engine.tick()
  assert.equal(renewals(),1);assert.ok(f.task.lease.expiresAt-Date.now()>f.engine.taskLeaseTtlMs*.9)
})
