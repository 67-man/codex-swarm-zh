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
import {memberLabel} from '../build/shared/worker-name.js';
import {parseSwarmToolInput} from '../build/mcp/tool-schemas.js';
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

test("the coordinator supplies every name and department, including Chinese handles and read-only reviewers",async t=>{
 const {runner,store}=suite(t,0);
 runner.teams.claim(sid,caller.codexThreadId,caller.bridgeSessionId,{name:"独立团队",workerMode:"independent",groupLabel:"制作环节"});
 let number=0;
 runner.roster.deps.workspaces.prepareWorkspace=async()=>({workspacePath:project,gitBranch:null});
 runner.workerTransport.spawnOrFork=async()=>({threadId:"bound-"+(++number)});
 runner.workerTransport.resolveSkillInputs=async()=>[];
 const add=async members=>runner.handleSwarmTool(caller,parseSwarmToolInput({action:"add",members}));
 const first={name:"Zephyr",group:"设计",brief:"first",sandbox:"read-only",next_steps:[]};
 await assert.rejects(add([first,{brief:"missing",group:"组"}]),/name/);
 await assert.rejects(add([first,{name:"Rill",brief:"missing"}]),/group/);
 await assert.rejects(add([first,{...first,name:"ZEPHYR"}]),/Duplicate/);
 await assert.rejects(add(Array.from({length:17},(_,i)=>({...first,name:"case"+i,group:"组"+i}))),/16/);
 assert.throws(()=>parseSwarmToolInput({action:"add",name:"auto",n:3,brief:"no generated workers"}));
 assert.equal(number,0);
 const a=await add([first,{...first,name:"小满",brief:"custom"},{...first,name:"Astra",group:"校对",verifier:true,sandbox:"workspace-write"}]);
 assert.equal(a.added.at(-1).sandbox,"read-only");
 assert.deepEqual(a.added.map(m=>m.display_name),["Zephyr","小满","Astra"]);
 assert.deepEqual(a.added.map(m=>m.group),["设计","设计","校对"]);
 assert.match(a.added[1].name,/^w-[a-f0-9]{20}$/);
 const team=runner.teams.describeRoom(sid);
 assert.equal(team.team_name,"独立团队");assert.equal(team.group_label,"制作环节");
 assert.deepEqual(team.groups,[{name:"设计",members:["zephyr",a.added[1].name]},{name:"校对",members:["astra"]}]);
 const person=store.getActiveMemberByName(sid,"小满");
 assert.equal(memberLabel(person),"小满");
 assert.equal(person.instanceId,a.added[1].instance_id);
 assert.equal(memberLabel({logicalName:"historic"},"Historic"),"Historic");
 assert.equal(memberLabel({logicalName:"historic"},"Other"),"historic");
 const router=new MentionRouter(store);
 assert.deepEqual(router.extractMentionTokens("@Zephyr @zephyr @Astra").names,["zephyr","astra"]);
 await assert.rejects(add([{...first,name:"ZEPHYR"}]),/already active/);
 await add([{...first,name:"Glen"}]);
 assert.equal(runner.teams.describeRoom(sid).groups[0].members.at(-1),"glen");
 store.markMemberKilled({swarmId:sid,instanceId:"glen#1",archiveRef:null});
 const replacement=await add([{...first,name:"Glen",group:null}]);
 assert.equal(replacement.added[0].instance_id,"glen#2");
 assert.equal(replacement.added[0].display_name,"Glen");
 assert.equal(replacement.added[0].group,null);
});

test("one continuous team per host conversation; opening history never upgrades a legacy room",async t=>{
 const {runner,store,calls}=suite(t,0);
 runner.roster.deps.workspaces.detectGitRepoRoot=async()=>null;
 const open={project,title:"Test",model:"test-only",user_requested:true,team_name:"Freeform",group_label:"职能"};
 const lead=new NativePanel(store,runner,"own","another-thread");
 await assert.rejects(lead.special("open_board",{...open,user_requested:undefined}),/SWARM_EXPLICIT_REQUEST_REQUIRED/);
 await assert.rejects(lead.special("open_board",{...open,team_name:undefined}),/TEAM_NAME_REQUIRED/);
 await assert.rejects(lead.special("open_board",{...open,team_mode:true,user_requested:undefined}),/SWARM_EXPLICIT_REQUEST_REQUIRED/);
 assert.equal(store.findLatestSwarmByCoordinatorThread("another-thread"),null);
 assert((await lead.special("team_board",{})).structuredContent.empty);
 const fresh=(await lead.special("open_board",open)).structuredContent;
 assert.equal(fresh.team.team_name,open.team_name);
 await assert.rejects(lead.special("open_board",{project}),/SWARM_EXPLICIT_REQUEST_REQUIRED/);
 assert.equal((await lead.special("open_board",{project,room:fresh.room})).structuredContent.room,fresh.room);
 assert.equal(fresh.team.group_label,open.group_label);
 assert.deepEqual((await lead.special("team_context",{session_id:"another-thread"})).structuredContent,{});
 assert.equal((await lead.special("open_board",{...open,team_name:"Ignore"})).structuredContent.team.team_name,open.team_name);
 for(const action of ["enable","assign","resume"]){
   await assert.rejects(lead.special("team_mode",{action,room:fresh.room,revision:fresh.team.revision}),/SWARM_EXPLICIT_REQUEST_REQUIRED/);
 }
 assert.throws(()=>lead.prepare("swarm",{action:"add",members:[]}),/SWARM_EXPLICIT_REQUEST_REQUIRED/);
 assert.equal(fresh.team.enabled,true);assert.equal(fresh.team.roster.length,1);
 assert.equal((await lead.special("team_mode",{action:"status"})).structuredContent.room,fresh.room);
 await assert.rejects(lead.special("open_board",{...open,team_mode:false}));
 const guest=new NativePanel(store,runner,"guest",null);
 const read=(await guest.special("open_board",{project,room:sid})).structuredContent;
 assert(read.archived&&!read.team);
 await assert.rejects(guest.special("open_board",open),/TEAM_ID_MISSING/);
 await assert.rejects(guest.special("open_board",{...open,team_mode:true}),/TEAM_ID_MISSING/);
 assert.equal(calls.length,0);
});

test("synchronous rejection at the first turn/start retains the row, thread and original brief",async t=>{
 const {store,runner,mock,history}=suite(t,0);
 const invoked=[];
 runner.roster.deps.workspaces.prepareWorkspace=async()=>({workspacePath:project,gitBranch:null});
 runner.workerTransport.spawnOrFork=async()=>({threadId:"synthetic-bound-thread"});
 runner.workerTransport.resolveSkillInputs=async()=>[];
 mock.request=async method=>{invoked.push(method);if(method==="turn/start")throw new Error("HTTP 401 DUMMY_ONLY");throw Error("unexpected RPC")};
 await assert.rejects(runner.handleSwarmTool(caller,{action:"add",members:[{name:"member1",group:null,brief:"small test",sandbox:"read-only"}]}),/认证失败/);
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

const worker = m => ({role:"worker",swarmId:sid,instanceId:m.instanceId,logicalName:m.logicalName,
  generation:m.generation,parentInstanceId:"coordinator#1"});
async function waitFor(test, timeout=1500) {
 const end=Date.now()+timeout;
 while(!test() && Date.now()<end) await wait(5);
 assert(test(), "Expected the same worker to wake");
}
async function boundedWait(runner,since,options={}) {
 const guard=new AbortController();
 const timer=setTimeout(()=>guard.abort(),1200);
 try {
   const out=await runner.handleSwarmWait(caller,{since,wait_until:"all_idle",...options},undefined,guard.signal);
   assert(!guard.signal.aborted,"wait did not converge");
   return out;
 } finally { clearTimeout(timer); }
}

test("a coordinator milestone never stops another lane, even for inferred [done]",async t=>{
 const {runner,store,finish,get,calls}=suite(t,2);
 await runner.handlePostMessage(worker(get(1)),{kind:"done",text:"@coordinator A complete"});
 await finish(1,"completed");
 const milestone=await runner.handlePostMessage(caller,{kind:"done",text:"A 线交付，B 线继续"});
 assert.match(milestone.next_step,/member2/);
 const inferred=await runner.handlePostMessage(caller,{text:"[done] first milestone"});
 assert.equal(inferred.kind,"done");
 assert.equal(store.getSwarm(sid).status,"ACTIVE");
 assert.equal(get(2).activeTurnId,"first-2");
 assert.equal(get(1).runState,"waiting");
 await assert.rejects(runner.finishSwarm(sid,inferred.seq),/工作中/);
 assert.equal(calls.length,0);
 const review=await runner.handlePostMessage(caller,{kind:"review",text:"@member1 recheck A"});
 assert.deepEqual(review.woken_targets,["member1"]);
 await waitFor(()=>get(1).activeTurnId);
 assert.equal(get(1).threadId,"fixture-1");assert.equal(get(2).threadId,"fixture-2");
 assert.deepEqual(calls,[{method:"turn/start",thread:"fixture-1"}]);
});

test("all_idle waits through a queued handoff, then returns even if the reply was already read",async t=>{
 const {runner,finish,get,calls}=suite(t);
 await finish(1,"completed");
 const dispatch=await runner.handlePostMessage(caller,{kind:"review",text:"@member1 verify the integrated result"});
 const early=await runner.handlePostMessage(caller,{kind:"done",text:"coordinator checkpoint"});
 assert.match(early.next_step,/member1/);
 await assert.rejects(runner.finishSwarm(sid,early.seq));
 let returned=false;
 const pending=boundedWait(runner,dispatch.seq).then(out=>{returned=true;return out});
 await waitFor(()=>get().activeTurnId);
 assert(!returned);
 const result=await runner.handlePostMessage(worker(get()),{kind:"done",text:"verified clean"});
 await finish(1,"completed",null,"",get().activeTurnId);
 const out=await pending;
 assert.deepEqual(out.waiting_members,["member1"]);
 assert.equal(out.messages.at(-1).seq,result.seq);
 const again=await boundedWait(runner,result.seq);
 assert.deepEqual(again.messages,[]);
 assert.match(again.next_step,/原成员/);
 assert.equal(calls.length,1);
});

test("the coordinator receives an unaddressed handoff while another worker is still working",async t=>{
 const {runner,get}=suite(t,2);
 for(const [kind,mentions_only] of [["done",true],["review",true],["discovery",false]]){
   const since=(await runner.handleSwarmTool(caller,{action:"status"})).head_seq;
   const p=boundedWait(runner,since,{wait_until:"mention",mentions_only});
   await wait(5);
   const r=await runner.handlePostMessage(worker(get()),{kind,text:"result without explicit mention"});
   const got=await p;
   assert.equal(got.messages.at(-1).seq,r.seq);
   assert(got.working_members.includes("member2"));
 }
});

test("unresolved blockers, missing evidence, stale sequence or failed login prevent final closure",async t=>{
 const {runner,store,finish,calls}=suite(t);
 await finish(1,"completed");
 const first=await runner.handlePostMessage(caller,{kind:"done",text:"local checkpoint"});
 await assert.rejects(runner.finishSwarm(sid,first.seq),/未交付/);
 const b=await runner.handlePostMessage(caller,{kind:"blocker",text:"need upstream input"});
 await assert.rejects(runner.finishSwarm(sid,first.seq),/序号/);
 await assert.rejects(runner.finishSwarm(sid,b.seq),/最终验收/);
 const last=await runner.handlePostMessage(caller,{kind:"done",text:"another checkpoint"});
 await assert.rejects(runner.finishSwarm(sid,last.seq),/blocker/);
 store.updateMemberRuntime(sid,"member1#1",{lastErrorCode:"unauthorized",runState:"stopped"});
 await assert.rejects(runner.finishSwarm(sid,last.seq),/错误/);
 assert.equal(store.getSwarm(sid).status,"ACTIVE");assert.equal(calls.length,0);
});

test("a completed milestone is quiet, reusable, and only explicitly closed after final acceptance",async t=>{
 const {store,runner,get,finish,mon,calls,history}=suite(t);
 const block=await runner.handlePostMessage(worker(get()),{kind:"blocker",text:"@coordinator input needed"});
 await runner.handlePostMessage(worker(get()),{kind:"done",text:"@coordinator resolved #"+block.seq});
 await finish(1,"completed");
 const stage=await runner.handlePostMessage(caller,{kind:"done",text:"first checkpoint"});
 await mon.runScanOnce(Date.now()+600000);
 assert.equal(history().at(-1).seq,stage.seq);
 assert.equal(store.getSwarm(sid).status,"ACTIVE");
 await runner.handlePostMessage(caller,{kind:"review",text:"@member1 verify integration"});
 await waitFor(()=>get().activeTurnId);
 await runner.handlePostMessage(worker(get()),{kind:"done",text:"@coordinator verified"});
 await finish(1,"completed",null,"",get().activeTurnId);
 const last=await runner.handlePostMessage(caller,{kind:"done",text:"accepted"});
 await runner.finishSwarm(sid,last.seq);
 assert.equal(store.getSwarm(sid).status,"COMPLETED");
 assert.equal(get().runState,"stopped"); assert.equal(get().threadId,"fixture-1");
 assert.deepEqual(calls.map(c=>c.method),["turn/start","thread/unsubscribe"]);
 await runner.turnDriver.handleNotification({method:"turn/started",params:{threadId:"fixture-1",turn:{id:"late"}}});
 assert.equal(get().runState,"stopped");
 await assert.rejects(runner.handlePostMessage(caller,{kind:"contract",text:"stale write"}));
 await assert.rejects(runner.handlePostMessage(worker(get()),{kind:"done",text:"late reply"}));
 assert.equal(history().at(-1).seq,last.seq);
});

test("long-idle workers resume their original thread, without creating a replacement",async t=>{
 const {runner,store,get,finish,calls}=suite(t);
 await runner.handlePostMessage(worker(get()),{kind:"done",text:"@coordinator component done"});
 await finish(1,"completed");
 store.updateMemberRuntime(sid,get().instanceId,{idleSinceMs:Date.now()-3600000});
 await runner.turnDriver.evictIdleWorkers();
 assert.equal(get().runState,"stopped");
 assert.equal(get().threadId,"fixture-1");
 await runner.handlePostMessage(caller,{kind:"review",text:"@member1 recheck the integrated build"});
 await waitFor(()=>get().activeTurnId);
 assert.equal(get().threadId,"fixture-1");
 assert.equal(get().instanceId,"member1#1");
 assert.deepEqual(calls.filter(c=>c.method.startsWith("thread/")||c.method==="turn/start"),[
   {method:"thread/unsubscribe",thread:"fixture-1"},
   {method:"thread/resume",thread:"fixture-1"},
   {method:"thread/settings/update",thread:"fixture-1"},
   {method:"turn/start",thread:"fixture-1"}]);
});

test("a silent review turn cannot reuse a stale delivery as evidence for final acceptance",async t=>{
 const {runner,store,get,finish}=suite(t);
 await runner.handlePostMessage(worker(get()),{kind:"done",text:"@coordinator first attempt"});
 await finish(1,"completed");
 await runner.handlePostMessage(caller,{kind:"review",text:"@member1 check the new version"});
 await waitFor(()=>get().activeTurnId);
 await finish(1,"completed",null,"",get().activeTurnId);
 const r=await runner.handlePostMessage(caller,{kind:"done",text:"A complete"});
 await assert.rejects(runner.finishSwarm(sid,r.seq),/未交付/);
 assert.equal(store.getSwarm(sid).status,"ACTIVE");
});

async function resident(t,n=2) {
 const fixture=suite(t,n);
 const {runner,finish,store,get}=fixture;
 for(let i=1;i<=n;i++) await finish(i,"completed");
 runner.teams.claim(sid,caller.codexThreadId,caller.bridgeSessionId,{name:"Fixture Studio",workerMode:"independent"});
 const team=()=>runner.teams.describeRoom(sid);
 const act=(action,fields={})=>runner.changeTeam(sid,{action,room:sid,revision:team().revision,...fields});
 const postResult=async(i,options={})=>{
   await waitFor(()=>get(i).activeTurnId);
   const job=team().tasks.find(j=>j.owner===get(i).logicalName&&j.state==="running");
   const turn=get(i).activeTurnId;
   await runner.handlePostMessage(worker(get(i)),{kind:"done",text:"@coordinator verified #"+job.seq,...options});
   await finish(i,"completed",null,"",turn);
 };
 return {...fixture,team,act,postResult};
}

async function boardTeam(t,n=3){
 const base=await resident(t,n);
 const {runner,store}=base;
 const panel=new NativePanel(store,runner,caller.bridgeSessionId,caller.codexThreadId);
 panel.bindHost(caller.codexThreadId);
 const rpc=async(method,args={})=>(await panel.special(method,args)).structuredContent;
 const read=()=>rpc("view_state",{room:sid,mode:"inline"});
 const first=await read();
 const edit=async (index,changes,snapshot)=>{
   const d=snapshot||await read(),m=d.members[index];
   return rpc("edit_member",{room:sid,instance_id:m.instance_id,revision:d.team.revision,profile_version:m.profile_version,
     original_model:m.model,original_effort:m.effort,...changes});
 };
 return {...base,panel,rpc,read,edit,first};
}
async function workerBatchFixture(t){
 const {runner,store,calls}=suite(t,0);
 runner.teams.claim(sid,caller.codexThreadId,caller.bridgeSessionId,{name:"Fixture Studio",workerMode:"independent"});
 const panel=new NativePanel(store,runner,caller.bridgeSessionId,caller.codexThreadId);
 panel.bindHost(caller.codexThreadId);
 let n=0;
 runner.roster.deps.batchTurnStaggerMs=0;
 runner.roster.deps.workspaces.prepareWorkspace=async()=>({workspacePath:project,gitBranch:null});
 runner.workerTransport.spawnOrFork=async()=>({threadId:"mock-worker-"+(++n)});
 runner.workerTransport.resolveSkillInputs=async()=>[];
 const notes=[];
 const read=async()=> (await panel.special("view_state",{room:sid,mode:"inline"})).structuredContent;
 const add=async count=>{
   const request={action:"add",user_requested:true,members:Array.from({length:count},(_,i)=>({name:"fixture"+(n+i),group:"检查",brief:"fixture "+i,next_steps:[]}))};
   const args=panel.prepare("swarm",request,text=>notes.push(text));
   return runner.handleSwarmTool(panel.caller(),parseSwarmToolInput(args));
 };
 return {runner,store,calls,read,add,notes,panel};
}
test("the fourth retained worker warns without confirmation or a board post, including across batches",async t=>{
 const {runner,store,calls,read,add,notes,panel}=await workerBatchFixture(t);
 await assert.rejects(add(4),/PANEL_NOT_CONNECTED/);
 const empty=await read();
 assert.equal(empty.worker_count,0);assert.equal(empty.warning,undefined);
 const first=await add(3);
 assert.equal(first.worker_count,3);assert.equal(first.warning,undefined);
 assert.equal((await read()).warning,undefined);assert.equal(notes.length,0);
 for(const m of first.added)store.updateMemberRuntime(sid,m.instance_id,{runState:"waiting",activeTurnId:null});
 const fourth=await add(1);
 assert.equal(fourth.status,"added");assert.equal(fourth.worker_count,4);
 assert.match(fourth.warning,/4 名 worker.*额度/);
 assert.equal(notes.length,1);assert.match(notes[0],/4 名 worker/);
 const view=await read();
 assert.equal(view.warning,fourth.warning);assert.equal(view.members.length,5);
 assert.equal(view.posts.length,4);assert(view.posts.every(p=>p.kind==="brief"));
 const team=(await panel.special("team_mode",{action:"status"})).structuredContent;
 assert.equal(team.worker_count,4);assert.equal(team.warning,fourth.warning);
 assert.equal((await runner.handleSwarmTool(caller,{action:"status"})).warning,fourth.warning);
 assert.equal(calls.filter(c=>c.method==="turn/start").length,4);
 store.markMemberKilled({swarmId:sid,instanceId:fourth.added[0].instance_id,archiveRef:null});
 const back=await read();assert.equal(back.worker_count,3);assert.equal(back.warning,undefined);
});
test("single additions above 3 and 16 keep every requested worker and original guards",async t=>{
 const {read,add,notes,panel,store}=await workerBatchFixture(t);
 await read();
 const four=await add(4);assert.equal(four.added.length,4);assert.match(four.warning,/4 名 worker/);
 const rest=await add(17);
 assert.equal(rest.added.length,17);assert.equal(rest.worker_count,21);assert.equal(notes.length,2);
 assert.equal(new Set([...four.added,...rest.added].map(m=>m.name)).size,21);
 assert.match((await read()).warning,/21 名 worker/);
 assert.throws(()=>panel.prepare("swarm",{action:"add",user_requested:true,members:[{brief:"unsafe",sandbox:"danger-full-access"}]}),/full access/);
 assert.throws(()=>panel.prepare("swarm",{action:"add",user_requested:true,members:[]}),/members/);
 store.updateMemberRuntime(sid,four.added[0].instance_id,{lastErrorCode:"unauthorized",runState:"stopped",activeTurnId:null});
 await assert.rejects(add(1),/认证/);assert.equal(notes.length,2);
});
test("a large group may receive one assignment per worker, independently of the per-worker backlog guard",async t=>{
 const {team,act,rpc,calls}=await boardTeam(t,65);
 const members=team().roster.slice(1).map(m=>m.name);
 await act("pause");
 const change=fields=>rpc("team_mode",{room:sid,revision:team().revision,user_requested:true,...fields});
 await change({action:"organize",groups:[{name:"校对",members}]});
 await change({action:"assign",tasks:[{group:"校对",text:"检查各自负责的章节"}]});
 assert.equal(team().tasks.length,65);assert.equal(new Set(team().tasks.map(j=>j.owner)).size,65);
 await assert.rejects(change({action:"assign",tasks:Array.from({length:64},()=>({member:members[0],text:"重复任务"}))}),/同一成员/);
 assert.equal(team().tasks.length,65);assert.equal(calls.length,0);
});

test("a team name persists independently of goals and classifications can be freely named",async t=>{
 const {first,read,rpc,store,runner,team,calls,history}=await boardTeam(t);
 assert.equal(first.team.team_name,"Fixture Studio");
 const before=history().length;
 const out=await rpc("edit_team",{room:sid,revision:first.team.revision,team_name:"晚风剧场",group_label:"制作环节"});
 assert.equal(out.saved,true);
 assert.equal(team().team_name,"晚风剧场");assert.equal(team().group_label,"制作环节");
 await assert.rejects(rpc("edit_team",{room:sid,revision:first.team.revision,team_name:"old"}),/TEAM_CHANGED/);
 await rpc("team_mode",{action:"organize",room:sid,revision:team().revision,
  groups:[{name:"剪辑",members:["member1","member2"]},{name:"调色",members:["member2","member3"]}],
  positions:{member1:"剪辑师",coordinator:"导演"},current_work:{coordinator:"核对样片"}});
 const view=await read();
 assert.equal(view.title,first.title);assert.equal(view.team.roster[0].current_work,"核对样片");
 assert.equal(view.team.roster[0].position,"导演");assert.equal(view.members[1].position,"剪辑师");
 assert.equal(view.team.groups.length,2);
 assert.equal(history().length,before);assert.equal(calls.length,0);
 store.releaseTeams(caller.bridgeSessionId);
 const other=new NativePanel(store,runner,"new-service",caller.codexThreadId);
 other.bindHost(caller.codexThreadId);
 assert.equal((await other.special("team_board",{})).structuredContent.team.team_name,"晚风剧场");
});
test("Chinese renames are atomic and route from both names to the same original thread",async t=>{
 const {edit,read,first,team,rpc,store,get,history,calls,postResult}=await boardTeam(t);
 const original=get(1),text=history()[0].bodyText;
 await edit(1,{name:"小雨",position:"设计师",groups:["制图","动效"],current_work:"画图标"});
 const view=await read();
 assert.equal(view.members[1].display_name,"小雨");
 assert.equal(view.team.roster[1].display_name,"小雨");
 assert.equal(view.team.roster[1].thread_id,original.threadId);
 assert.equal(view.team.roster[1].instance_id,original.instanceId);
 assert.equal(history()[0].bodyText,text);
 await assert.rejects(edit(1,{name:"过期改名"},first),/TEAM_CHANGED/);
 await assert.rejects(edit(2,{name:"小雨",groups:["非法重复"]}),/名字/);
 await assert.rejects(edit(1,{name:"all"}),/保留名/);
 await assert.rejects(edit(0,{name:"Leader"}),/主会话/);
 assert.equal(team().groups.length,2);
 assert.equal(calls.length,0);
 const router=new MentionRouter(store);
 const resolve=text=>router.resolveRecipients({swarmId:sid,senderInstanceId:"coordinator#1",channel:"main",text});
 assert.deepEqual(resolve("@小雨，请核对 @member1 的结果").map(x=>x.member.threadId),[original.threadId]);
 assert.equal(resolve("参考 "+String.fromCharCode(96)+"@小雨"+String.fromCharCode(96)+" 和 a@小雨.com").length,0);
 await rpc("team_mode",{action:"organize",room:sid,revision:team().revision,positions:{"小雨":"美术指导"}});
 await rpc("team_mode",{action:"assign",user_requested:true,room:sid,revision:team().revision,tasks:[{member:"小雨",summary:"整理图标",text:"整理图标并提交资产清单。"}]});
 assert.equal(team().roster[1].current_work,"整理图标");
 await postResult(1);
 await edit(1,{name:"Daisy",groups:["剪辑"]});
 assert.equal(resolve("@小雨 复核")[0].member.threadId,original.threadId);
 assert.equal(resolve("@daisy check")[0].member.threadId,original.threadId);
 assert.equal(team().roster[1].current_work,undefined);
 assert.deepEqual(team().groups.map(g=>g.name),["剪辑"]);
 assert.equal(team().roster[1].position,"美术指导");
});
test("real handoff links survive each predecessor and distinguish waiting from delivery",async t=>{
 const {team,act,postResult,edit}=await boardTeam(t);
 await act("assign",{tasks:[
   {member:"member1",text:"实现页面"},{member:"member2",text:"编写接口"},
   {member:"member3",text:"检查结果",summary:"联调",after:[1,2]}]});
 assert.deepEqual(team().handoffs.map(h=>[h.from,h.to,h.state]),[["member1","member3","waiting"],["member2","member3","waiting"]]);
 assert.equal(team().roster[3].state,"queued");assert.equal(team().roster[3].current_work,"联调");
 await postResult(1);
 assert.deepEqual(team().handoffs.map(h=>h.state),["delivered","waiting"]);
 assert(team().handoffs[0].reply>0);
 await edit(2,{name:"苏叶",groups:["开发"]});
 await postResult(2);
 assert(team().handoffs.every(h=>h.reply>0&&h.state==="delivered"));
 await postResult(3);
 assert(team().handoffs.every(h=>h.state==="done"));assert.equal(team().completed,3);
});
test("member edits validate the model catalog, never wake a worker, and apply to the next actual task",async t=>{
 const {mock,rpc,read,get,team,edit,calls,act,postResult}=await boardTeam(t,1);
 const sent=[];
 mock.request=async(method,args)=>{
  if(method==="model/list")return args.cursor?{data:[{id:"new-model",supportedReasoningEfforts:[{reasoningEffort:"persistent"},{reasoningEffort:"low"}]}]}:
    {data:[{id:"retired",hidden:true,supportedReasoningEfforts:[{reasoningEffort:"high"}]}],nextCursor:"next"};
  if(method==="turn/start"){sent.push(args);return {turn:{id:"new-"+sent.length}}}
  throw Error("Unexpected call "+method);
 };
 const models=await rpc("member_models",{room:sid,instance_id:get().instanceId});
 assert.deepEqual(models.models.map(m=>m.model),["new-model"]);
 await assert.rejects(edit(1,{model:"new-model",effort:"xhigh",name:"不该保存"}),/不支持/);
 assert.equal(team().roster[1].display_name,"member1");
 await assert.rejects(edit(1,{model:"retired",effort:"high"}),/不支持/);
 await assert.rejects(edit(1,{model:"new-model"}),/选择/);
 await edit(1,{model:"new-model",effort:"persistent"});
 assert.equal(sent.length,0);assert.equal(calls.length,0);
 const before=await read();
 assert(before.members[1].next_settings);
 await act("assign",{tasks:[{member:"member1",text:"first"}]});
 await waitFor(()=>!!get().activeTurnId);
 assert.equal(sent[0].model,"new-model");assert.equal(sent[0].effort,"persistent");
 const id=get().activeTurnId;
 await edit(1,{effort:"low",model:"new-model"});
 assert.equal(get().activeTurnId,id);assert.equal(sent.length,1);
 await postResult(1);
 await act("assign",{tasks:[{member:"member1",text:"second"}]});
 await waitFor(()=>!!get().activeTurnId);
 assert.equal(sent[1].effort,"low");assert.equal(sent[1].threadId,sent[0].threadId);
 await postResult(1);
 const d=await read();
 await act("close",{confirm_close:true,expected_head_seq:team().head_seq??(await read()).total});
 await assert.rejects(edit(1,{name:"after"},d),/只读/);
});


test("300 real queue handoffs keep a fixed identity and bounded history without idle eviction",async t=>{
 const {team,act,postResult,runner,store,get,calls}=await resident(t,1);
 const start=team().roster.map(m=>[m.instance_id,m.thread_id,m.display_name]);
 for(let round=1;round<=300;round++){
   await act("assign",{tasks:[{member:"member1",text:"check "+round}]});
   assert.equal(team().roster[1].task,"check "+round);
   await postResult(1);
   assert.equal(team().completed,round);
   if(round%20===0){
     await runner.handlePostMessage(caller,{kind:"done",text:"coordinator checkpoint "+round});
     store.updateMemberRuntime(sid,get().instanceId,{idleSinceMs:Date.now()-3600000});
     await runner.turnDriver.evictIdleWorkers();
     assert.equal(get().runState,"waiting");
     assert.deepEqual(team().roster.map(m=>[m.instance_id,m.thread_id,m.display_name]),start);
   }
 }
 assert.equal(store.teamState(sid).jobs.length,24);
 assert.equal(calls.filter(c=>c.method==="turn/start").length,300);
 assert.equal(calls.length,300);
 assert.equal(team().tasks.length,0);
 assert.equal(store.getSwarm(sid).headSeq,616);
});

test("groups resolve to fixed instances and release dependent work only after both results",async t=>{
 const {team,act,postResult,get,calls,history}=await resident(t,3);
 await act("organize",{groups:[{name:"实现",members:["member2","member1","member2"]}],roles:{member3:"独立验收"}});
 const identity=team().roster[3].display_name;
 const rev=team().revision;
 await act("assign",{tasks:[{group:"实现",text:"引用 @all 不能额外派工"},{member:"member3",text:"验收",after:[1]}]});
 await assert.rejects(act("assign",{revision:rev,tasks:[{member:"member1",text:"duplicate"}]}),/TEAM_CHANGED/);
 assert.equal(team().tasks.length,3);
 assert.equal(team().tasks[2].state,"queued");
 await postResult(2);
 assert.equal(get(3).activeTurnId,null);
 await postResult(1);
 await waitFor(()=>get(3).activeTurnId);
 assert.deepEqual(calls.map(c=>c.thread).sort(),["fixture-1","fixture-2","fixture-3"]);
 assert.match(history().at(-1).bodyText,/前序交付 #6、#7/);
 await postResult(3);
 assert.equal(team().completed,3);
 await act("organize",{groups:[{name:"复核",members:["member3"]}],roles:{member3:"复核员"}});
 assert.equal(team().roster[3].display_name,identity);
 assert.equal(team().roster[3].responsibility,"复核员");
});

test("pause freezes the remaining queue and a missing result requires review before resuming",async t=>{
 const {runner,get,team,act,postResult,calls}=await resident(t,1);
 await act("assign",{tasks:[{member:"member1",text:"first"},{member:"member1",text:"second",after:[1]}]});
 await waitFor(()=>get().activeTurnId);
 await act("pause");
 await postResult(1);
 assert.equal(team().tasks[0].state,"queued");
 await wait(25);assert.equal(calls.length,1);
 await act("resume");
 await postResult(1,{text:"@coordinator [done] unrelated #9999"});
 assert.equal(team().tasks[0].state,"review");
 await act("resolve",{job:2,outcome:"retry"});
 await postResult(1);
 assert.equal(team().completed,2);
 assert.equal(calls.length,3);
 assert.equal(get().threadId,"fixture-1");
 await assert.rejects(runner.finishSwarm(sid,1),/TEAM_RETAINED/);
});

test("invalid batches roll back, queue-only changes do not launch or copy workers",async t=>{
 const {team,act,calls,history}=await resident(t);
 for(const bad of [
  {member:"member1",text:"bad dependency",after:[2]},
  {member:"coordinator",text:"bad lead"},
  {group:"missing",text:"no group"},
  {member:"member1",group:"missing",text:"ambiguous target"}
 ]) {
   await assert.rejects(act("assign",{tasks:[{member:"member1",text:"should rollback"},bad]}));
   assert.equal(team().tasks.length,0);
 }
 assert.equal(history().length,2);
 assert.equal(calls.length,0);
});

test("only the owning conversation can reattach and live coordinators cannot steal the team",async t=>{
 const {team,store,runner,act,history,calls,get}=await resident(t);
 const before=team();
 const second=new NativePanel(store,runner,"second",null);
 assert.throws(()=>second.bindHost(caller.codexThreadId),/TEAM_BUSY/);
 const third=new NativePanel(store,runner,"other",null);
 third.bindHost("different");
 await assert.rejects(third.special("open_board",{project,room:sid}),/TEAM_SCOPE/);
 assert.throws(()=>third.bindHost(caller.codexThreadId),/TEAM_SCOPE/);
 store.releaseTeams(caller.bridgeSessionId);
 second.bindHost(caller.codexThreadId);
 assert.equal((await second.special("team_board",{})).structuredContent.archived,false);
 assert.deepEqual(team().roster.map(m=>m.thread_id),before.roster.map(m=>m.thread_id));
 assert(team().roster.slice(1).every(m=>m.resume_on_demand));
 assert.equal(get().threadId,"fixture-1");
 assert.equal(calls.length,0);
 assert.equal(history().length,2);
});

test("closing is guarded, archives history and prevents accidental automatic regeneration",async t=>{
 const {act,team,runner,store,postResult,history,calls}=await resident(t,1);
 await act("assign",{tasks:[{member:"member1",text:"validate"}]});
 await assert.rejects(act("close",{confirm_close:true,expected_head_seq:history().at(-1).seq}),/TEAM_BUSY/);
 await postResult(1);
 await assert.rejects(act("close",{confirm_close:true,expected_head_seq:1}));
 await assert.rejects(act("close",{expected_head_seq:history().at(-1).seq}));
 await act("close",{confirm_close:true,expected_head_seq:history().at(-1).seq});
 assert.equal(team().enabled,false);
 assert.equal(store.getSwarm(sid).status,"ARCHIVED");
 assert.equal(store.teamForThread(caller.codexThreadId),null);
 assert(!calls.some(c=>["thread/delete","turn/interrupt"].includes(c.method)));
 assert.throws(()=>runner.teams.claim(sid,caller.codexThreadId,"new",{name:"New team"}),/TEAM_SCOPE/);
});

test("early model replies before turn/start RPC returns advance once without replaying the old assignment",async t=>{
 const {team,act,runner,mock,get,finish}=await resident(t,1);
 let runs=0;
 mock.request=async method=>{
   assert.equal(method,"turn/start");
   const id="early-"+(++runs);
   const job=team().tasks.find(j=>j.state==="running");
   const result=await runner.handlePostMessage(worker(get()),{kind:"done",text:"@coordinator evidence #"+job.seq});
   assert(!result.unread_mentions?.length);
   await finish(1,"completed",null,"",id);
   return {turn:{id}};
 };
 await act("assign",{tasks:[{member:"member1",text:"first"},{member:"member1",text:"second",after:[1]}]});
 await waitFor(()=>team().completed===2);
 await wait(30);
 assert.equal(runs,2);
 assert.equal(get().runState,"waiting");
});

test("pausing before a queued wake prevents execution and resume delivers exactly once",async t=>{
 const {team,act,postResult,calls}=await resident(t,1);
 await act("assign",{tasks:[{member:"member1",text:"pause before wake"}]});
 await act("pause");
 await wait(30);assert.equal(calls.length,0);
 await act("resume");
 await postResult(1);
 assert.equal(calls.length,1); assert.equal(team().completed,1);
});

test("reconnect holds uncertain work and only an explicit retry can start it on its original thread",async t=>{
 const {team,act,postResult,runner,store,get,calls}=await resident(t,1);
 await act("assign",{tasks:[{member:"member1",text:"unfinished"}]});
 await waitFor(()=>get().activeTurnId);
 store.releaseTeams(caller.bridgeSessionId);
 runner.teams.claim(sid,caller.codexThreadId,"replacement");
 assert.equal(get().lastErrorCode,"teamInterrupted");
 assert.equal(team().paused,true);assert.equal(team().tasks[0].state,"review");
 await act("resume");await wait(20);
 assert.equal(calls.length,1);
 await act("resolve",{job:1,outcome:"retry"});
 await postResult(1);
 assert.equal(team().completed,1);assert.equal(get().threadId,"fixture-1");
 assert.equal(calls.filter(c=>c.method==="turn/start").length,2);
});

test("a team never overrides an auth failure or runs dependent work through it",async t=>{
 const {team,act,finish,get,calls}=await resident(t);
 await act("assign",{tasks:[{member:"member1",text:"first"},{member:"member2",text:"verify",after:[1]}]});
 await waitFor(()=>get().activeTurnId);
 await finish(1,"failed","unauthorized","test failure",get().activeTurnId);
 assert.equal(team().tasks[0].state,"review");assert.equal(team().tasks[1].state,"queued");
 await assert.rejects(act("resolve",{job:1,outcome:"retry"}));
 await assert.rejects(act("resolve",{job:1,outcome:"accept"}));
 await act("pause");await act("resume");await wait(20);
 assert.equal(calls.length,1);assert.equal(get().lastErrorCode,"unauthorized");
});

test("the panel saves all groups once, validates the whole draft and rejects stale edits",async t=>{
 const {rpc,read,first,get,history,calls}=await boardTeam(t);
 const groups=[{name:"客户端",members:["member1","member2"]},{name:"验证",members:["member2","member3"]}];
 const request={room:sid,revision:first.team.revision,groups,group_label:"部门"};
 const before=history().length;
 for(const bad of [[groups[0],groups[0]],[groups[0],{name:"坏分组",members:["nobody"]}],[{name:"外部",members:["coordinator"]}]]){
   await assert.rejects(rpc("edit_team",{...request,groups:bad}));
   assert.equal((await read()).team.revision,first.team.revision);assert.deepEqual((await read()).team.groups,[]);
 }
 await rpc("edit_team",request);
 assert.deepEqual((await read()).team.groups,groups);
 await assert.rejects(rpc("edit_team",request),/TEAM_CHANGED/);
 await rpc("edit_team",{room:sid,revision:(await read()).team.revision,team_name:"Ship"});
 const snapshot=await read();
 assert.deepEqual(snapshot.team.groups,groups);
 await rpc("edit_team",{room:sid,revision:snapshot.team.revision,groups:[]});
 assert.deepEqual((await read()).team.groups,[]);
 assert.equal(history().length,before);assert(!calls.some(c=>c.method==="turn/start"));
 assert.equal(get(3).phase,"RUNNING");
});
test("one exact target can leave through the team tool, legacy kill and profile without closing the room",async t=>{
 const {panel,runner,read,rpc,get,act,store,edit,history,calls}=await boardTeam(t);
 const ids=[1,2,3].map(i=>get(i).threadId),before=history().length;
 await act("organize",{groups:[{name:"交互",members:["member1","member2"]},{name:"复核",members:["member2"]}]});
 await edit(2,{name:"小雨"});
 const prev=await read();
 for(const bad of [{name:"coordinator"},{name:"member"},{all_workers:true},{names:["member1","member2"]},{name:"member2",cascade:true},{name:"member2",force:true}]){
  assert.throws(()=>panel.prepare("swarm",{action:"kill",...bad}));
 }
 await assert.rejects(rpc("remove_member",{room:sid,instance_id:"coordinator#1",revision:prev.team.revision}),/TEAM_MEMBER/);
 await assert.rejects(rpc("remove_member",{room:sid,instance_id:"member2#1",revision:prev.team.revision-1}),/TEAM_CHANGED/);
 const legacy=parseSwarmToolInput(panel.prepare("swarm",{action:"kill",name:"小雨"}));
 const out=await runner.handleSwarmTool(panel.caller(),legacy);
 assert.deepEqual(out.killed.map(m=>m.instance_id),["member2#1"]);
 assert.equal(out.killed[0].workspace_removed,false);
 const after=await read();assert.equal(after.archived,false);assert.equal(after.worker_count,2);
 assert.equal(after.team.revision,prev.team.revision+1);
 assert.deepEqual(after.team.groups,[{name:"交互",members:["member1"]}]);
 assert.deepEqual(after.team.roster.slice(1).map(m=>m.thread_id),[ids[0],ids[2]]);
 await assert.rejects(rpc("direct_message",{room:sid,name:"member2",instance_id:"member2#1",text:"old"}),/TEAM_CHANGED/);
 assert.equal(get(2).threadId,ids[1]);assert.equal(get(2).phase,"KILLED");
 assert.equal(history().length,before);assert(!calls.some(c=>c.method==="turn/start"));
 const removal={room:sid,revision:after.team.revision,instance_id:"member1#1"};
 const two=await Promise.allSettled([rpc("remove_member",removal),rpc("remove_member",removal)]);
 assert.equal(two.filter(r=>r.status==="fulfilled").length,1);
 const last=await read();assert.equal(last.worker_count,1);
 const done=await rpc("team_mode",{action:"remove",room:sid,revision:last.team.revision,member:"member3"});
 assert.equal(done.worker_count,0);assert.equal(done.enabled,true);assert.equal(done.room,sid);
 assert.equal(store.getSwarm(sid).status,"ACTIVE");assert.equal(history().length,before);
 assert.deepEqual((await read()).members.map(m=>m.name),["coordinator"]);
});
test("interrupt exactly one active turn, hold dependents for review and let the peer finish normally",async t=>{
 const {runner,rpc,get,team,history,finish,mock,act,postResult}=await boardTeam(t);
 await act("assign",{tasks:[{member:"member1",text:"first"},{member:"member2",text:"second",after:[1]},{member:"member3",text:"third"}]});
 await waitFor(()=>get(1).activeTurnId&&get(3).activeTurnId);
 const other=get(3),from=get(1),head=history().length;
 const real=mock.request,stops=[];
 mock.request=async(m,p)=>{
   if(m==="turn/interrupt"){stops.push(p);await finish(1,"interrupted",null,"",from.activeTurnId);return {}}
   return real(m,p);
 };
 const retired=await rpc("remove_member",{room:sid,instance_id:from.instanceId,revision:team().revision});
 assert.equal(retired.removed,from.instanceId);
 assert.deepEqual(stops,[{threadId:from.threadId,turnId:from.activeTurnId}]);
 assert.equal(history().length,head);assert.equal(get(1).phase,"KILLED");
 assert.equal(get(3).activeTurnId,other.activeTurnId);assert.equal(get(3).threadId,other.threadId);
 const held=team().tasks.find(j=>j.owner==="member2");
 assert.equal(held.state,"review");assert.deepEqual(held.removed_dependencies,[1]);assert.equal(team().handoffs.length,0);
 assert.equal(get(2).activeTurnId,null);await postResult(3);
 assert.equal(team().completed,1);
 await act("resolve",{job:held.id,outcome:"retry"});await postResult(2);
 assert.equal(team().completed,2);assert.equal(team().tasks.length,0);
});
test("unconfirmed interruption, stale instance and foreign room cannot drop a member",async t=>{
 const {runner,rpc,team,act,get}=await boardTeam(t);
 await act("assign",{tasks:[{member:"member1",text:"hold"}]});
 await waitFor(()=>get(1).activeTurnId);
 const rev=team().revision;
 runner.turnDriver.waitForTurnCompleted=async()=>false;
 await assert.rejects(act("remove",{member:"member1"}),/TEAM_BUSY/);
 await assert.rejects(act("remove",{member:"member2",instance_id:"member3#1"}),/TEAM_MEMBER/);
 await assert.rejects(act("remove",{instance_id:"member1#2"}),/TEAM_MEMBER/);
 await assert.rejects(rpc("remove_member",{room:"77777777-3333-4444-bbbb-222222222221",instance_id:"member1#1",revision:rev}));
 assert.equal(team().roster.length,4);assert.equal(team().revision,rev);
 assert.equal(get(1).phase,"RUNNING");
});

test("seven to six without a new post keeps every live list and header consistent",async t=>{
 const {panel,runner,rpc,read,act,get,history,team,store}=await boardTeam(t,6);
 await act("organize",{groups:[{name:"执行",members:team().roster.slice(1).map(m=>m.name)}]});
 const check=async count=>{
   const snapshot=await rpc("team_board",{view:"network"});
   const poll=await rpc("view_state",{room:sid,after:snapshot.total,mode:"fullscreen"});
   const mode=await rpc("team_mode",{action:"status"});
   const status=await runner.handleSwarmTool(panel.caller(),{action:"status"});
   const status2=await runner.handleReadBoard(panel.caller(),{status:true});
   const names=mode.roster.map(m=>m.instance_id);
   assert.equal(names.length,count);assert.equal(mode.member_count,count);
   for(const out of [snapshot,poll,mode,status,status2]){
     assert.equal(out.worker_count,count-1);
     assert.deepEqual((out.members||out.roster).map(m=>m.instance_id),names);
     if(out.team)assert.deepEqual(out.team.roster.map(m=>m.instance_id),names);
     assert(out.warning.includes((count-1)+" 名 worker"));
   }
   assert.equal(status.channels.find(c=>c.name==="main").subscriber_count,count);
   assert.equal(snapshot.member_count,count);assert.equal(poll.posts.length,0);
   return snapshot;
 };
 const before=await check(7);
 const removed=await rpc("remove_member",{room:sid,revision:before.team.revision,instance_id:get(4).instanceId});
 assert.equal(removed.board.member_count,6);
 const after=await check(6);
 assert.equal(before.total,after.total);assert.equal(after.posts.length,history().length);
 assert.deepEqual(before.posts.map(p=>p.body),after.posts.map(p=>p.body));
 assert.equal(after.team.groups[0].members.length,5);
 assert.equal(store.listMembers(sid).length,7,"historical identity is retained");
 assert(!after.members.some(m=>m.instance_id===get(4).instanceId));
});

test("the standard heartbeat can verify a visible moving graph without adding messages",async t=>{
 const {rpc,history,read}=await boardTeam(t,2);
 const before=history().length;
 for(const frames of [16,42]){
   const motion={state:"flowing",links:2,frames};
   await rpc("view_state",{room:sid,after:before,mode:"fullscreen",graph_motion:motion});
   const status=await rpc("panel_status");
   assert.deepEqual(status.graph_motion,motion);
   assert(status.active&&status.ready);
 }
 await read();
 assert.equal((await rpc("panel_status")).graph_motion,undefined);
 assert.equal(history().length,before);
});

async function nativeBoard(t){
 const base=suite(t,0);
 const {runner,store,mock,calls}=base;
 runner.teams.claim(sid,caller.codexThreadId,caller.bridgeSessionId,{name:"Pilot"});
 const panel=new NativePanel(store,runner,caller.bridgeSessionId,caller.codexThreadId);
 panel.bindHost(caller.codexThreadId);
 const rpc=async(name,p={})=>(await panel.special(name,p))?.structuredContent;
 const view=()=>rpc("view_state",{room:sid,mode:"inline"});
 const fixtures={list:[],reads:[],turns:[],next:null};
 mock.request=async(method,params)=>{
   calls.push({method,...params});
   if(method==="thread/list"){
     assert.equal(params.parentThreadId,caller.codexThreadId);
     assert.deepEqual(params.sourceKinds,["subAgentThreadSpawn"]);
     return {data:fixtures.list,nextCursor:null};
   }
   if(method==="thread/read"){
     fixtures.reads.push(params.threadId);
     const entry=fixtures.list.find(m=>m.id===params.threadId);
     return {thread:{...(fixtures.next??entry),turns:fixtures.turns}};
   }
   throw Error("Native transport unexpectedly invoked "+method);
 };
 await view();
 const add=async(name="Flint")=>rpc("swarm",{action:"add",user_requested:true,members:[
   {name,group:"Production",brief:"Read only. Test only.",next_steps:[]}]});
 const sync=()=>rpc("native_sync",{room:sid});
 const record=(key,threadId="actual-child",parent=caller.codexThreadId)=>({
   id:threadId,cwd:project,parentThreadId:parent,reasoningEffort:"high",model:"test-only",agentNickname:"HostNickname",
   source:{subAgent:{thread_spawn:{agent_path:"/root/"+key,parent_thread_id:parent,depth:1}}}
 });
 const final=(id,message,status="completed")=>({id,status,completedAt:9,items:[{type:"agentMessage",text:message}]});
 return {...base,fixtures,add,sync,record,rpc,final,view,panel};
}

test("mode selection never spawns or migrates and stale or archived cards cannot switch modes",async t=>{
 const {rpc,store,calls}=await nativeBoard(t);
 const start=store.teamState(sid);
 assert.equal(start.workerMode,"native");
 const switched=await rpc("set_worker_mode",{room:sid,revision:start.revision,worker_mode:"independent"});
 assert.equal(switched.worker_mode,"independent");assert.equal(switched.board.members.length,1);
 await assert.rejects(rpc("set_worker_mode",{room:sid,revision:start.revision,worker_mode:"native"}),/TEAM_CHANGED/);
 await assert.rejects(rpc("set_worker_mode",{worker_mode:"native"}),/TEAM_SCOPE/);
 assert.equal(store.getSwarm(sid).headSeq,0);
 assert.equal(calls.length,0);
 await assert.rejects(rpc("set_worker_mode",{room:"00000000-0000-0000-0000-000000000000",revision:1,worker_mode:"native"}),/历史/);
});

test("a native plan binds only a real direct child of the selected host, never an independent fork or a sibling",async t=>{
 const {fixtures,record,add,sync,store,rpc,history,view}=await nativeBoard(t);
 const queued=await add("澄安");
 assert.equal(queued.status,"awaiting_native_spawn");
 assert.deepEqual(queued.added,[]);assert.equal(queued.worker_count,0);
 const a=queued.native_actions[0];
 assert.equal(a.tool,"spawn_agent");assert.equal(a.arguments.fork_turns,"none");
 assert(!a.arguments.message.includes("post_message"));
 assert(a.arguments.message.includes("No delegation"));
 const key=a.arguments.task_name;
 const live=record(key);
 fixtures.list=[record(key,"another","different-parent"),record("invalid"),{...live,cwd:path.dirname(project)},
   {...live,source:"appServer"},{...live,source:{subAgent:{thread_spawn:{...live.source.subAgent.thread_spawn,depth:2}}}}];
 const unconfirmed=await sync();
 assert.equal(unconfirmed.worker_count,0);assert.deepEqual(fixtures.reads,[]);
 await assert.rejects(add(),/NATIVE_PENDING/);
 await assert.rejects(rpc("set_worker_mode",{room:sid,revision:unconfirmed.revision,worker_mode:"independent"}),/NATIVE_PENDING/);
 fixtures.list=[live];
 fixtures.turns=[{id:"turn-1",status:"interrupted",completedAt:null,items:[]}];
 const current=await sync();assert.equal(current.worker_count,1);assert.equal(current.roster[1].state,"working");
 assert.equal(current.roster[1].display_name,"澄安");assert.equal(current.roster[1].native_path,"/root/"+key);
 assert.equal(history().length,1);
 assert.equal((await view()).members[1].reported_effort,"high");
 fixtures.turns=[{id:"turn-1",status:"inProgress",items:[]}];
 await sync();
 fixtures.turns=[{...({id:"turn-1",status:"completed",completedAt:45}),items:[
    {type:"agentMessage",phase:"commentary",text:"Never expose"},
    {type:"agentMessage",text:"[swarm:"+key+"] done correct result"}]}];
 await Promise.all([sync(),sync(),sync()]);
 assert.equal(history().length,2);assert.match(history()[1].bodyText,/correct result/);
 assert(!JSON.stringify(history()).includes("Never expose"));
 assert.equal(store.getActiveMemberByName(sid,"澄安").threadId,live.id);
 assert.equal((await sync()).roster[1].state,"standby");
 fixtures.turns=[{id:"private",status:"completed",completedAt:51,items:[
   {type:"agentMessage",text:"[swarm:"+key+"] done old marker must not leak"}]}];
 assert.equal((await sync()).roster[1].state,"standby");
 assert.equal(history().length,2);
});
test("unverified output remains private and is never treated as delivery",async t=>{
 const {fixtures,record,add,sync,final,history}=await nativeBoard(t);
 const key=(await add()).native_actions[0].arguments.task_name;
 fixtures.list=[record(key)];
 fixtures.turns=[final('work-a',"[swarm:unrelated] done private text")];
 const s=await sync();
 assert.equal(s.roster[1].state,"review");assert.equal(s.roster[1].needs_report,true);
 assert.equal(history().length,1);
 assert(!JSON.stringify(s).includes("private text"));
});
test("native agent cannot be silently re-launched or controlled by independent worker code",async t=>{
 const {fixtures,record,add,sync,final,history,runner,rpc,store,calls}=await nativeBoard(t);
 const key=(await add()).native_actions[0].arguments.task_name;
 fixtures.list=[record(key)];
 fixtures.turns=[{id:"busy",status:"inProgress",items:[]}];
 const live=await sync(),agent=live.roster[1];
 await assert.rejects(runner.direct(sid,agent.name,"private"),/NATIVE_ONLY/);
 await assert.rejects(runner.handleSwarmTool(caller,{action:"model",name:agent.name,model:"test-only"}),/NATIVE_MODEL/);
 await assert.rejects(runner.changeTeam(sid,{action:"remove",room:sid,revision:live.revision,instance_id:agent.instance_id}),/NATIVE_BUSY/);
 fixtures.turns=[final("busy","[swarm:"+key+"] done first")];
 const after=await sync();
 await rpc("set_worker_mode",{room:sid,revision:after.revision,worker_mode:"independent"});
 const ret=await rpc("team_mode",{action:"assign",user_requested:true,room:sid,
   revision:store.teamState(sid).revision,tasks:[{member:agent.name,text:"Second task"}]});
 await wait(15);
 assert.equal(ret.native_actions[0].tool,"followup_task");
 assert.equal(ret.native_actions[0].arguments.target,agent.native_path);
 assert.equal(store.getActiveMemberByName(sid,agent.name).threadId,agent.thread_id);
 const seq=ret.native_actions[0].seq;
 fixtures.turns.push(final("next","[swarm:"+key+"_"+seq+"] done second"));
 const finished=await sync();assert.equal(finished.completed,1);assert.equal(finished.native_actions.length,0);
 assert.equal(history().filter(p=>p.kind==="done").length,2);
 const removed=await rpc("team_mode",{action:"remove",room:sid,revision:finished.revision,instance_id:agent.instance_id});
 assert.equal(removed.worker_count,0);
 assert(calls.every(c=>["thread/read","thread/list"].includes(c.method)));
});

// Progress must follow confirmed deliveries, not a visible UI or an idle timer.
function turnGuard(panel,turn="lead-turn"){
 const meta={threadId:caller.codexThreadId,"x-codex-turn-metadata":{turn_id:turn,thread_id:caller.codexThreadId}};
 const record=(name="team_mode",args={action:"assign",user_requested:true})=>panel.dispatched(meta,name,args);
 const check=(event="Stop",overrides={},extra={})=>panel.guard({threadId:caller.codexThreadId,...extra},
  {session_id:caller.codexThreadId,turn_id:turn,event,...overrides}).structuredContent;
 return {check,record,meta};
}
test("the guard never binds or reads an unrelated, passive, archived or unauthorised session",async t=>{
 const {panel,act,store}=await boardTeam(t,1);
 const {check,record,meta}=turnGuard(panel);
 const silent=()=>assert.deepEqual(check(),{});
 record("team_mode",{action:"status"});silent();
 record("team_mode",{action:"organize",user_requested:true});silent();
 record("swarm",{action:"add"});silent();
 record("open_board",{user_requested:true});silent();
 panel.dispatched({threadId:caller.codexThreadId},"swarm",{action:"add",user_requested:true});silent();
 panel.dispatched({...meta,threadId:"another"},"swarm",{action:"add",user_requested:true});silent();
 await act("assign",{tasks:[{member:"member1",text:"test"}]});record();
 const old=store.ownsTeam;
 try{
  store.ownsTeam=()=>{throw Error("unrelated hook must not touch store");};
  assert.deepEqual(check("Stop",{turn_id:"another"}),{});
  assert.deepEqual(check("Stop",{session_id:"other"}),{});
  assert.deepEqual(check("Stop",{}, {callId:"direct-tool"}),{});
  assert.deepEqual(check("PostToolUse",{}, {threadId:"sibling"}),{});
 }finally{store.ownsTeam=old}
 assert.equal(check().decision,"block");
 assert.deepEqual(check("Stop",{stop_hook_active:true}),{});
 await act("pause");silent();
 await act("resume");record("team_mode",{action:"pause"});silent();
});
test("an early worker can be assigned again without waiting for the second worker",async t=>{
 const {act,panel,team,get,runner,postResult,store,calls}=await boardTeam(t,2);
 const {check,record}=turnGuard(panel);
 const original=get(1).threadId;
 await act("assign",{tasks:[1,2].map(i=>({member:"member"+i,text:"work"}))});record();
 await waitFor(()=>get(1).activeTurnId&&get(2).activeTurnId);
 const seq=team().tasks[0].seq;
 const msg=await runner.handlePostMessage(worker(get(1)),{kind:"done",text:"@coordinator #"+seq+" PRIVATE_WORDS_NOT_FOR_HOOK"});
 // This delivery was already read. The park itself must wake progress.
 const wake=boundedWait(runner,msg.seq,{wait_until:"progress"});
 await wait(10);await finishTurn(1);
 async function finishTurn(i){
  const m=get(i);
  await runner.turnDriver.handleNotification({method:"turn/completed",params:{threadId:m.threadId,turn:{id:m.activeTurnId,status:"completed"}}});
 }
 const w=await wake;
 assert.deepEqual(w.messages,[]);assert.deepEqual(w.coordination.available,["member1"]);
 assert.deepEqual(w.coordination.working,["member2"]);assert.equal(w.coordination.stage,"working");
 const progress=check("PostToolUse");
 assert.match(progress.hookSpecificOutput.additionalContext,/有进展/);
 assert(!JSON.stringify(progress).includes("PRIVATE_WORDS_NOT_FOR_HOOK"));
 assert.deepEqual(check("PostToolUse"),{});
 assert.equal(check().decision,"block");assert.deepEqual(check(),{});
 await act("assign",{tasks:[{member:"member1",text:"follow-up"}]});record();
 await postResult(1);
 assert.equal(get(1).threadId,original);assert.equal(get(2).runState,"working");
 assert.equal(calls.filter(c=>c.thread===original).length,2);
 assert.equal(check("Stop",{stop_hook_active:true}).decision,"block");
 await assert.rejects(act("checkpoint",{outcome:"complete",evidence:"premature",expected_head_seq:store.getSwarm(sid).headSeq}),/TEAM_UNFINISHED/);
 await postResult(2);
 const head=store.getSwarm(sid).headSeq;
 await assert.rejects(act("checkpoint",{outcome:"complete",expected_head_seq:head}),/TEAM_EVIDENCE/);
 await assert.rejects(act("checkpoint",{outcome:"complete",evidence:"stale",expected_head_seq:head-1}),/TEAM_CHANGED/);
 await act("checkpoint",{outcome:"complete",evidence:"all three receipts checked",expected_head_seq:head});
 record("team_mode",{action:"checkpoint"});
 assert.equal(team().last_checkpoint.outcome,"complete");assert.equal(team().enabled,true);
 assert.deepEqual(check(),{});assert.equal(get(1).threadId,original);
 await act("assign",{tasks:[{member:"member1",text:"new authorised work"}]});record();
 assert.equal(team().last_checkpoint,undefined);assert.equal(check().decision,"block");
});
test("quiet or failed work cannot be silently accepted, a real blocker can be recorded",async t=>{
 const {act,store,panel,team,runner}=await boardTeam(t,1);
 const {check,record}=turnGuard(panel);
 const stamp=()=>({expected_head_seq:store.getSwarm(sid).headSeq,evidence:"fixture"});
 await assert.rejects(act("checkpoint",{outcome:"complete",...stamp()}),/TEAM_UNFINISHED/);
 record("team_mode",{action:"status",user_requested:true});
 assert.equal(check().decision,"block");
 assert.equal(runner.progress(sid).summary.stage,"review");
 await act("checkpoint",{outcome:"blocked",...stamp()});record("team_mode",{action:"checkpoint"});
 assert.equal(team().last_checkpoint.outcome,"blocked");assert.deepEqual(check(),{});
});
test("default team wait follows a native worker in a hidden panel and returns the next real ticket",async t=>{
 const {fixtures,record,rpc,runner,final,store,history}=await nativeBoard(t);
 const plan=await rpc("swarm",{action:"add",user_requested:true,members:[{name:"Cleo",group:"实现",brief:"one",
   next_steps:[{summary:"复核",text:"two"},{summary:"联调",text:"three"}]}]});
 const k=plan.native_actions[0].arguments.task_name;
 fixtures.list=[record(k)];const seen=[];
 for(let n=1,seq=0;n<=3;n++){
   const ticket=k+(seq?"_"+seq:"");
   fixtures.turns.push(final("t"+n,"[swarm:"+ticket+"] done receipt"+n));
   const guard=new AbortController(),timer=setTimeout(()=>guard.abort(),1350);
   const r=await runner.handleSwarmWait(caller,{since:store.getSwarm(sid).headSeq},undefined,guard.signal);
   clearTimeout(timer);
   assert(!guard.signal.aborted);assert.equal(r.status,"woken");
   assert.equal(r.messages.at(-1).kind,"done");assert.equal(r.coordination.unfinished,3-n);
   if(n<3){
     const a=r.native_actions[0];assert.equal(a.tool,"followup_task");
     assert.equal(a.arguments.target,"/root/"+k);assert.match(a.arguments.message,new RegExp("receipt"+n));
     assert(!a.arguments.message.includes("用 done 向 @coordinator"));
     seen.push(a.seq);seq=a.seq;
   }else{
     assert.equal(r.coordination.stage,"reassign_or_verify");assert(r.coordination.can_confirm);
     assert.equal(r.native_actions.length,0);
   }
 }
 assert.equal(new Set(seen).size,2);assert.equal(history().filter(m=>m.kind==="done").length,3);
 const prev=fixtures.reads.length;
 const idle=await boundedWait(runner,store.getSwarm(sid).headSeq,{wait_until:"progress"});
 assert.equal(idle.coordination.available.length,1);assert.equal(prev,fixtures.reads.length);
});
test("a stale native identity interrupts the wait without replay, disclosure or extra turns",async t=>{
 const {fixtures,add,record,runner,calls,history,final}=await nativeBoard(t);
 const k=(await add()).native_actions[0].arguments.task_name;
 fixtures.list=[record(k)];fixtures.next=record(k,"other","other-parent");fixtures.turns=[final("bad","[swarm:"+k+"] done unrelated")];
 const w=await boundedWait(runner,0,{wait_until:"progress"});
 assert(w.native_sync_issue);assert.deepEqual(w.native_actions,[]);
 assert.equal(history().length,1);assert(!JSON.stringify(w).includes("unrelated"));
 assert(calls.every(c=>c.method==="thread/read"||c.method==="thread/list"));
});
test("a paused team stops progress waits without auto resuming the remaining queue",async t=>{
 const {runner,act,store,get}=await resident(t,1);
 await act("assign",{tasks:[{member:"member1",text:"one"},{member:"member1",text:"two"}]});
 await waitFor(()=>get().activeTurnId);
 const pending=boundedWait(runner,store.getSwarm(sid).headSeq,{wait_until:"progress"});
 await wait(5);await act("pause");
 assert.equal((await pending).coordination.stage,"paused");
 assert.equal(store.teamState(sid).paused,true);
});
test("unresolved blockers prevent goal acceptance without closing the team",async t=>{
 const {runner,store,postResult,act,team}=await resident(t,1);
 await act("assign",{tasks:[{member:"member1",text:"one"}]});
 await postResult(1);
 const blocker=await runner.handlePostMessage(caller,{kind:"blocker",text:"blocked example"});
 const stamp=()=>({expected_head_seq:store.getSwarm(sid).headSeq,evidence:"verified",outcome:"complete"});
 await assert.rejects(act("checkpoint",stamp()),/TEAM_UNFINISHED/);
 assert.deepEqual(runner.progress(sid).summary.open_blockers,[blocker.seq]);
 await runner.handlePostMessage(caller,{kind:"done",text:"resolved #"+blocker.seq});
 await act("checkpoint",stamp());assert(team().enabled);
});

test("closing while waiting for a mention leaves the archived coordinator stopped",async t=>{
 const {runner,act,store,history}=await resident(t,1);
 const seq=history().at(-1).seq;
 const pending=boundedWait(runner,seq,{wait_until:"mention"});
 await wait(15);
 await act("close",{expected_head_seq:seq,confirm_close:true});
 await pending;
 assert.equal(store.getSwarm(sid).status,"ARCHIVED");
 assert.equal(store.getMemberByInstanceId(sid,"coordinator#1").runState,"stopped");
});
test("a slow native read cannot bury a blocker already waiting for a decision",async t=>{
 const {runner,fixtures,add,sync,record,mock}=await nativeBoard(t);
 const k=(await add()).native_actions[0].arguments.task_name;
 fixtures.list=[record(k)];
 fixtures.turns=[{id:"t1",status:"inProgress",items:[]}];await sync();
 const old=mock.request;
 let done;const held=new Promise(r=>{done=r});
 mock.request=async(method,params)=>{if(method==="thread/read")await held;return old(method,params)};
 await runner.postSystemMessage(sid,"@coordinator [blocker] check issue");
 try{
   const response=await boundedWait(runner,0,{wait_until:"progress"});
   assert.equal(response.messages.at(-1).kind,"blocker");
 }finally{done();await wait(15)}
});
