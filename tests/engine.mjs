// No real sessions or model calls. The "workers" below are SQLite :memory: rows only.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import path from 'node:path';
import fs from 'node:fs';
import { SwarmStore } from '../build/store/swarm-store.js';
import { LifecycleManager } from '../build/engine/lifecycle-manager.js';
import { MentionRouter } from '../build/engine/mention-router.js';
import { DeterministicMonitor } from '../build/engine/deterministic-monitor.js';
import { resolveCodexBinary } from '../build/protocol/binary-resolver.js';
import { workerHome } from '../build/protocol/worker-environment.js';
import { AUTH_NOTICE, authException, authError, isWorkerAuthFailure } from '../build/shared/worker-auth.js';
import { NativePanel } from '../build/native-panel.js';
const project=process.cwd(),sid="77777777-3333-4444-bbbb-222222222222";
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const caller={role:"coordinator",swarmId:sid,bridgeSessionId:"test-b",codexThreadId:"test-coord",cwd:project};
function suite(t,n=1){
 const calls=[],store=new SwarmStore(":memory:");
 const original=store.createSwarm({swarmId:sid,cwd:project,coordinatorModel:"test-only",repoRoot:null,
    coordinatorThreadId:caller.codexThreadId,bridgeSessionId:caller.bridgeSessionId,nowMs:10});
 const mock={onNotification(){return ()=>{}},onUnexpectedExit(){return ()=>{}},onBlockedInteractiveRequest(){return ()=>{}},
   async request(method,params){
    calls.push({method,thread:params?.threadId});
    if(method==="config/read")return {config:{}};
    if(method==="thread/resume"||method==="thread/settings/update")return {};
    if(method==="turn/start")return {turn:{id:"continuation-"+calls.length}};
    throw Error("Unexpected mock RPC: "+method);
   }};
 const runner=new LifecycleManager({store,appServer:mock,router:new MentionRouter(store),workspaces:{},
  auth:{},getDaemonBaseUrl:()=>"",getOwnedSwarmIds:()=>new Set([sid]),wakeupDebounceMs:3,wakeupMaxDelayMs:6,
  transientRetryDelayMs:10,idleScanIntervalMs:600000});
 const mon=new DeterministicMonitor({store,orchestrator:runner,quietThresholdMs:1,repeatCooldownMs:10});
 runner.setMonitor(mon);
 let list=[];
 for(let i=1;i<=n;i++){
  const name="member"+i,tid="fixture-"+i;
  const m=store.addMember({swarmId:sid,logicalName:name,parentInstanceId:original.coordinator.instanceId,threadId:tid,
   model:"test-only",sandboxMode:"read-only",workspaceMode:"inherit",workspacePath:project,runState:"working",
   mcpAllowlist:[],nowMs:20+i});
  const post=store.appendMessage({swarmId:sid,senderInstanceId:original.coordinator.instanceId,senderName:"coordinator",
    text:"@"+name+" synthetic assignment",kind:"brief",briefTargetName:name,mentions:[{targetInstanceId:m.instanceId,mentionToken:"@"+name}]});
  list.push(store.updateMemberRuntime(sid,m.instanceId,{activeTurnId:"first-"+i,lastDeliveredSeq:post.seq,lastReadSeq:post.seq,waitSince:post.seq}));
 }
 t.after(async()=>{mon.stop();await runner.shutdown();store.close()});
 const get=(i=1)=>store.getMemberByInstanceId(sid,list[i-1].instanceId);
 const finish=(i=1,status='failed',code='unauthorized',message='DUMMY_ONLY',turnId="first-"+i)=>runner.turnDriver.handleNotification({
    method:'turn/completed',params:{threadId:get(i).threadId,turn:{id:turnId,status,...(status==="failed"?{error:{message,codexErrorInfo:code}}:{})}}
 });
 const history=()=>store.listBoardMessages(sid);
 return {store,calls,runner,mon,mock,get,finish,history};
}
test("explicit and desktop worker paths take precedence over a local npm stub",t=>{
 const root=fs.mkdtempSync(path.join(project,"runtime-fixture-"));
 const npm=path.join(root,"npm/node_modules/@openai/codex/node_modules/@openai/codex-win32-x64/vendor/x86_64-pc-windows-msvc/bin/codex.exe");
 const cli=path.join(root,"desktop.exe"),pin=path.join(root,"pinned.exe");
 fs.mkdirSync(path.dirname(npm),{recursive:true});
 for(const f of [npm,cli,pin])fs.writeFileSync(f,"empty test file");
 const opt={platform:"win32",arch:"x64"};
 assert.equal(resolveCodexBinary({APPDATA:root,CODEX_CLI_PATH:cli},opt),cli);
 assert.equal(resolveCodexBinary({APPDATA:root,CODEX_CLI_PATH:cli,CODEX_SWARM_CODEX_BIN:pin},opt),pin);
 assert.equal(resolveCodexBinary({APPDATA:root},opt),npm);
 for(const f of [npm,cli,pin])fs.unlinkSync(f);
 for(let d=path.dirname(npm);d.startsWith(root+path.sep);d=path.dirname(d))fs.rmdirSync(d);
 fs.rmdirSync(root);
});
test("matching installation path resolves home without exposing account data",()=>{
 const home=path.join(project,"synthetic-home"),board=path.join(home,"swarm-v2"),engine=path.join(home,"skills/swarm/engine");
 assert.equal(workerHome({CODEX_SWARM_HOME:board},engine),home);
 assert.equal(workerHome({CODEX_HOME:home,CODEX_SWARM_HOME:board},engine),home);
 assert.equal(workerHome({CODEX_SWARM_HOME:board},project),undefined);
 assert.throws(()=>workerHome({CODEX_HOME:project,CODEX_SWARM_HOME:board},engine),/mismatch/);
 assert.throws(()=>workerHome({CODEX_HOME:"relative"},engine),/absolute/);
});
test("recognizes structured unauthorized and 401 without confusing quota, ordinary 403 or 5xx",()=>{
 assert(isWorkerAuthFailure({unauthorized:{}}));
 assert(isWorkerAuthFailure({httpConnectionFailed:{http_status_code:401}}));
 assert(isWorkerAuthFailure("other","Your access token could not be refreshed."));
 assert(isWorkerAuthFailure(null,"HTTP 401"));
 for(const c of ["usageLimitExceeded","rateLimitExceeded","contextWindowExceeded","aborted","forbidden"])assert(!isWorkerAuthFailure(c));
 for(const n of [403,429,500,503])assert(!isWorkerAuthFailure({http_status_code:n}));
 assert(authException(authError()));
});
test("three concurrent failures preserve identity and cursors; no stale automatic wake or leaking raw failure details",async t=>{
 const {runner,mon,calls,get,finish,history}=suite(t,3);
 for(const i of [1,2,3])runner.wakeups.schedule(sid,get(i).instanceId,20);
 await Promise.all([finish(1),finish(2),finish(3)]);
 await finish(1);
 for(const i of [1,2,3]){
   const m=get(i);
   assert.equal(m.runState,"stopped");assert.equal(m.lastErrorCode,"unauthorized");
   assert.equal(m.threadId,"fixture-"+i);assert.equal(m.instanceId,"member"+i+"#1");
   assert.equal(m.lastDeliveredSeq,i);assert.equal(m.lastReadSeq,i);assert.equal(m.activeTurnId,null);
   assert.equal(m.lastErrorMessage,AUTH_NOTICE);
 }
 assert.equal(history().filter(x=>x.kind==="blocker").length,3);
 assert(!JSON.stringify(history()).includes("DUMMY_ONLY"));
 const first=history().length;
 for(let i=1;i<=4;i++)await mon.runScanOnce(Date.now()+i*300000);
 await wait(35);
 assert.equal(history().length,first);assert.equal(calls.length,0);
 const r=await runner.handlePostMessage(caller,{kind:"question",text:"@member1 check"});
 assert.deepEqual(r.woken_targets,[]);assert.deepEqual(r.queued_targets,["member1"]);
 await runner.handlePostMessage(caller,{kind:"question",text:"@all check"});
 await assert.rejects(runner.direct(sid,"member1","test"),/认证失败/);
 await wait(22);assert.equal(calls.length,0);assert.equal(get().lastReadSeq,1);
});
test("legacy waiting+unauthorized is held; normal waiting peers still wake",async t=>{
 const {runner,mon,calls,get,store,history}=suite(t,2);
 for(const i of [1,2])store.updateMemberRuntime(sid,get(i).instanceId,{activeTurnId:null,runState:"waiting",lastErrorCode:i===1?"unauthorized":null});
 runner.wakeups.schedule(sid,get().instanceId,0);
 await mon.runScanOnce(Date.now()+300000);await wait(30);
 assert(!calls.some(c=>c.thread==="fixture-1"));
 assert(calls.some(c=>c.thread==="fixture-2"&&c.method==="turn/start"));
 assert(!history().some(x=>x.senderName==="monitor"&&x.bodyText.includes("@member1")));
});
test("explicit recovery binds exact original worker and brief; clears stale error only at successful completion",async t=>{
 const {runner,finish,calls,get}=suite(t,2);await finish(1);await finish(2);
 await assert.rejects(runner.resumeAuthenticatedMember(sid,"member1#1","fixture-2",1));
 await assert.rejects(runner.resumeAuthenticatedMember(sid,"member1#1","fixture-1",2));
 assert.equal(calls.length,0);
 const result=await runner.resumeAuthenticatedMember(sid,"member1#1","fixture-1",1);
 assert.equal(result.verified,false);assert.equal(get().lastErrorCode,"unauthorized");
 assert.equal(calls.filter(c=>c.method==="turn/start").length,1);
 assert(calls.every(c=>!c.thread||c.thread==="fixture-1"));
 await assert.rejects(runner.resumeAuthenticatedMember(sid,"member2#1","fixture-2",2));
 await finish(1,"completed",null,"",result.turn_id);
 assert.equal(get().lastErrorCode,null);assert.equal(get().lastErrorMessage,null);
 assert.equal(get().lastCompletedTurnId,result.turn_id);assert.equal(get(2).lastErrorCode,"unauthorized");
 await finish(1);assert.equal(get().lastErrorCode,null);
});
test("repeated unauthorized remains stopped, no automatic continuation and no worker recreation",async t=>{
 const {runner,calls,get,finish,mon}=suite(t);
 await finish();
 let r=await runner.resumeAuthenticatedMember(sid,"member1#1","fixture-1",1);
 await finish(1,"failed","unauthorized","503 DUMMY_ONLY",r.turn_id);
 await mon.runScanOnce(Date.now()+600000);await wait(45);
 assert.equal(get().runState,"stopped");
 assert.equal(calls.filter(c=>c.method==="turn/start").length,1);
 assert(!calls.some(c=>["thread/start","thread/fork","thread/delete"].includes(c.method)));
});
test("ordinary successful and interrupted turns stay distinct",async t=>{
 const {store,get,finish}=suite(t,2);
 for(const i of [1,2])store.updateMemberRuntime(sid,get(i).instanceId,{lastErrorCode:"previousFailure",lastErrorMessage:"previous"});
 await finish(1,"completed");await finish(2,"interrupted");
 assert.equal(get(1).lastErrorCode,null);assert.equal(get(2).lastErrorCode,"previousFailure");
});
test("no access to recovery from history, disconnected board or without positive confirmation",async t=>{
 const {store,runner,calls}=suite(t);
 const panel=new NativePanel(store,runner,caller.bridgeSessionId,caller.codexThreadId);
 const params={room:sid,instance_id:"member1#1",thread_id:"fixture-1",brief_seq:1};
 await assert.rejects(panel.special("resume_after_auth",params));
 await assert.rejects(panel.special("resume_after_auth",{...params,worker_auth_restored:true}),/connected board/);
 assert.equal(calls.length,0);
});

test("synchronous rejection at the first turn/start retains the row, thread and original brief",async t=>{
 const {store,runner,mock,history}=suite(t,0);
 const invoked=[];
 runner.roster.deps.workspaces.prepareWorkspace=async()=>({workspacePath:project,gitBranch:null});
 runner.workerTransport.spawnOrFork=async()=>({threadId:"synthetic-bound-thread"});
 runner.workerTransport.resolveSkillInputs=async()=>[];
 mock.request=async method=>{invoked.push(method);if(method==="turn/start")throw new Error("HTTP 401 DUMMY_ONLY");throw Error("unexpected RPC")};
 await assert.rejects(runner.handleSwarmTool(caller,{action:"add",members:[{name:"member1",brief:"small test",sandbox:"read-only"}]}),/认证失败/);
 const m=store.getActiveMemberByName(sid,"member1");
 assert.equal(m.runState,"stopped");assert.equal(m.threadId,"synthetic-bound-thread");
 assert.equal(m.lastErrorCode,"unauthorized");assert.deepEqual(invoked,["turn/start"]);
 assert(!JSON.stringify(history()).includes("DUMMY_ONLY"));
 assert.equal(history().filter(m=>m.kind==="brief").length,1);
});
test("expired original thread cannot trigger a replacement on auth recovery",async t=>{
 const {mock,runner,finish,get}=suite(t);
 await finish();
 const calls=[];
 mock.request=async method=>{calls.push(method);if(method==="config/read")return {config:{}};throw Error("thread not found")};
 await assert.rejects(runner.resumeAuthenticatedMember(sid,"member1#1","fixture-1",1),/original worker/);
 assert(!calls.includes("turn/start"));assert(!calls.includes("thread/fork"));
 assert.equal(get().runState,"stopped");assert.equal(get().threadId,"fixture-1");
});
test("a late failed result cannot park a newer active turn",async t=>{
 const {store,get,finish}=suite(t);
 store.updateMemberRuntime(sid,get().instanceId,{activeTurnId:"newer"});
 await finish();
 assert.equal(get().activeTurnId,"newer");assert.equal(get().lastErrorCode,null);
});
test("an auth failure on wake is sanitized even if the provider includes noise",async t=>{
 const {mock,get,runner,store,history}=suite(t);
 store.updateMemberRuntime(sid,get().instanceId,{runState:"waiting",activeTurnId:null});
 mock.request=async method=>{throw Error("401 Unauthorized DUMMY_ONLY")};
 await runner.handlePostMessage(caller,{kind:"question",text:"@member1 checking the wake path"});
 await wait(30);assert.equal(get().lastErrorCode,"unauthorized");
 assert(!JSON.stringify(history()).includes("DUMMY_ONLY"));
 assert.equal(get().lastErrorMessage,AUTH_NOTICE);
});
test("simultaneous recovery requests are serialized and never mixed across workers",async t=>{
 const {get,finish,runner,calls}=suite(t,2);
 await finish(1);await finish(2);
 const things=await Promise.allSettled([1,2].map(i=>runner.resumeAuthenticatedMember(sid,get(i).instanceId,get(i).threadId,i)));
 assert.equal(things.filter(r=>r.status==="fulfilled").length,1);
 assert.equal(calls.filter(c=>c.method==="turn/start").length,1);
});
test("a normal interrupted worker is not tagged as an authentication failure",async t=>{
 const {get,finish,runner}=suite(t);
 await finish(1,"interrupted");
 assert.equal(get().lastErrorCode,null);
 await assert.rejects(runner.resumeAuthenticatedMember(sid,"member1#1","fixture-1",1));
});
test("a confirmation turn that fails with another error does not trigger a retry loop",async t=>{
 const {runner,calls,finish,get}=suite(t);
 await finish();
 const r=await runner.resumeAuthenticatedMember(sid,"member1#1","fixture-1",1);
 await finish(1,"failed","httpConnectionFailed","HTTP 503",r.turn_id);await wait(35);
 assert.equal(calls.filter(c=>c.method==="turn/start").length,1);assert.equal(get().runState,"stopped");
});
test("unread mentions during a confirmation do not trigger an immediate second model request",async t=>{
 const {runner,calls,get,finish}=suite(t);
 await finish();await runner.handlePostMessage(caller,{kind:"question",text:"@member1 pending"});
 const r=await runner.resumeAuthenticatedMember(sid,"member1#1","fixture-1",1);
 await finish(1,"completed",null,"",r.turn_id);await wait(35);
 assert.equal(calls.filter(c=>c.method==="turn/start").length,1);
 assert.equal(get().lastErrorCode,null);assert.equal(get().lastReadSeq,1);
});
test("legacy waiting fields are surfaced as a stopped worker without rewriting history",async t=>{
 const {runner,store,get}=suite(t);
 store.updateMemberRuntime(sid,get().instanceId,{lastErrorCode:"unauthorized",runState:"waiting",activeTurnId:null,lastErrorMessage:"DUMMY_ONLY"});
 const r=await runner.handleSwarmTool(caller,{action:"status"});
 const view=r.members.find(m=>m.name==="member1");
 assert.equal(view.state,"stopped");assert.equal(view.last_error_message,AUTH_NOTICE);assert.equal(get().runState,"waiting");
});
