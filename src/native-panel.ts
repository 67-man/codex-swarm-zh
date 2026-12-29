// Codex Swarm ZH · modified by 67-man. See NOTICE and LICENSE.
import { authBlocked, AUTH_NOTICE } from "./shared/worker-auth.js";
// Local Codex integration for Anthemy/codex-swarm 0.6.0. No Web server.
import fs from "node:fs";
import path from "node:path";
import {randomUUID} from "node:crypto";
import {loadPanel} from "./panel-resource.js";
import {z} from "zod/v4";
import {effortLevels} from "./shared/effort.js";
import type {SwarmStore} from "./store/swarm-store.js";
import type {LifecycleManager} from "./engine/lifecycle-manager.js";
import {canonicalizePath} from "./shared/paths.js";
import {teamInput} from "./engine/team-coordinator.js";
import {displayName} from "./shared/worker-name.js";
const uri="ui://swarm-zh/v0.2.0-beta.2/board.html",mimeType="text/html;profile=mcp-app";
const meta={ui:{resourceUri:uri},"ui/resourceUri":uri,"openai/outputTemplate":uri};
const teamUri=uri.replace("/board.html","/team.html");
const teamMeta={ui:{resourceUri:teamUri},"ui/resourceUri":teamUri,"openai/outputTemplate":teamUri,
  "openai/ui":{entrypoints:[{type:"thread"}]}};
const room=z.string().regex(/^[0-9a-f-]{36}$/);
const open=z.strictObject({project:z.string().min(1),title:z.string().min(1).max(240).optional(),room:room.optional(),model:z.string().min(1).max(128).optional(),coordinator_effort:z.enum(effortLevels).optional().describe("当前主会话实际档位；未确认时省略。新建同模型成员默认继承。"),
  team_mode:z.boolean().optional().describe("新建看板默认开启本对话的持续团队。用户只需临时蜂群时传 false。按 room 重看历史不会启用团队。")});
const state=z.strictObject({room,after:z.number().int().nonnegative().default(0),mode:z.enum(["inline","fullscreen"]).optional()});
const result=(d:unknown,ui=false)=>({structuredContent:d,content:[{type:"text",text:JSON.stringify(d)}],...(ui?{_meta:meta}:{})});
const schema=(v:z.ZodType)=>z.toJSONSchema(v,{io:"input"});
const direct=z.strictObject({room,name:z.string().toLowerCase().regex(/^[a-z0-9][a-z0-9_-]{0,23}$/),text:z.string().trim().min(1).max(8000)});
const finish=z.strictObject({
  room, expected_head_seq:z.number().int().positive().describe("全体验收后协调者最新的无收件人 done 序号。")
});
const recovery=z.strictObject({
  room,instance_id:z.string().regex(/^[a-z0-9][a-z0-9_-]{0,23}#[1-9][0-9]*$/),
  thread_id:z.string().min(1).max(144),brief_seq:z.number().int().positive(),
  worker_auth_restored:z.literal(true)
});
const tools=[
 {name:"team_context",description:"仅用于 UserPromptSubmit 的只读团队提醒，不传入用户消息。",inputSchema:schema(z.strictObject({session_id:z.string().min(1).max(144)})),
  annotations:{readOnlyHint:true,openWorldHint:false},_meta:{ui:{visibility:["app"]}}},
 {name:"team_board",title:"蜂群 · 团队看板",description:"直接打开当前对话的团队侧栏或最近看板。无需 room，不创建或派发成员。",
  inputSchema:{type:"object",properties:{},additionalProperties:false},annotations:{readOnlyHint:true,openWorldHint:false},_meta:teamMeta},
 {name:"team_mode",title:"持续团队",description:"同一对话每轮工作先用 status 找回原班成员。enable 开启，organize 设置职责与小组，assign 按人或组派发有依赖的任务，pause 暂停后续派发，resume 继续，resolve 核对交付，close 只在用户明确关闭团队时使用。写入提供 room，除 enable 外还需最新 revision。",inputSchema:schema(teamInput),annotations:{readOnlyHint:false,destructiveHint:true,openWorldHint:false}},
 {name:"finish_swarm",description:"仅用户明确要求结束整个蜂群且已经全部验收时使用。关闭后房间只读。阶段交付只用 post_message，平常保留待命团队。",inputSchema:schema(finish),annotations:{readOnlyHint:false,destructiveHint:true,openWorldHint:false}},
 {name:"resume_after_auth",description:"Only after the user confirms the worker login has been restored. Request one confirmation on the original paused worker. Does not log in or recreate a worker. Check status and actual reply separately.",inputSchema:schema(recovery),annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:true}},
 {name:"direct_message",description:"Relay a user instruction to one active worker thread without writing it to the board. Only for explicit user steering.",inputSchema:schema(direct),annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:false}},
 {name:"open_board",description:"新建内嵌蜂群看板默认开启持续团队，传绝对项目路径、目标标题和实际模型。只看已有房间传 project 和 room。临时蜂群用 team_mode=false。",inputSchema:schema(open),annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:false},_meta:meta},
 {name:"view_state",description:"Embedded board synchronization only.",inputSchema:schema(state),annotations:{readOnlyHint:true,openWorldHint:false},_meta:{ui:{visibility:["app"]}}},
 {name:"panel_status",description:"Check actual embedded UI handshake and active room before starting workers.",inputSchema:{type:"object",properties:{},additionalProperties:false},annotations:{readOnlyHint:true,openWorldHint:false}}
];
const policy="Only act within the assigned task. No delegation. No browsers or external services. No credentials or sensitive data in posts. Follow applicable AGENTS.md and user constraints. Post concise evidence with post_message and use @name to request action. ";
const reviewPolicy="Independent verification only. Do not edit the implementation.";
function visibleBrief(body:string) {
  const prefix=body.match(/^@[a-z0-9_-]+ /i)?.[0];
  if(!prefix)return body;
  for(const flags of ["","\n"+reviewPolicy]){
    const marker=prefix+policy+flags+"\n[任务]\n";
    if(body.startsWith(marker))return prefix+body.slice(marker.length);
  }
  return body;
}
export class NativePanel{
 readonly tools=tools;
 readonly resource={uri,mimeType,name:"🐝 Swarm · 蜂群"};
 readonly teamResource={uri:teamUri,mimeType,name:"蜂群 · 团队看板"};
 active="";
 project="";
 private lastRoom='';
 private viewed=new Map<string,{mode:string,time:number}>();
 private allowed=new Map<string,string>();
 constructor(private store:SwarmStore,private lifecycle:LifecycleManager,private bridge:string,private thread:string|null){}
 bindHost(raw:unknown) {
   // The desktop delivers the real conversation id in MCP metadata, not
   // necessarily through CODEX_THREAD_ID. Never accept it in model arguments.
   if (typeof raw==="string" && raw.trim()) {
     if(this.thread && this.thread!==raw)throw Error("TEAM_SCOPE: 该连接属于另一条对话。");
     this.thread=raw;
   }
   if (!this.thread || this.active) return;
   const bound=this.store.teamForThread(this.thread);
   if (!bound) return;
   this.lifecycle.teams.claim(bound.swarmId,this.thread,this.bridge);
   this.select(bound.swarmId,bound.cwd);
 }
 private select(id:string,project:string) {
   this.active=id; this.project=project; this.lastRoom=id; this.allowed.set(id,project);
 }
 private summary(id:string) {
   const room=this.store.getSwarm(id)!;
   const team=this.lifecycle.teams.describeRoom(id);
   return {room:id,head_seq:room.headSeq,project:room.cwd,title:room.title,...team,
     next_step:team?.closed_at_ms?"已关闭，保留历史。":team?.paused?"已暂停，先核对进度。":
       "先查队列和回帖，本轮有新工作时主动按固定成员或小组分工，已有的任务不要重复派发。"};
 }
 resourceRead(u:unknown){
   if(u!==uri&&u!==teamUri)throw Error("Unknown panel");
   return {contents:[{uri:u,mimeType,text:loadPanel(),_meta:{
     ui:{prefersBorder:true,csp:{connectDomains:[],resourceDomains:[]}},
     "openai/ui":{availableDisplayModes:["inline","fullscreen"],preferredDisplayMode:u===teamUri?"fullscreen":"inline"}}}]};
 }
 caller(){return {role:"coordinator" as const,bridgeSessionId:this.bridge,codexThreadId:this.thread,cwd:this.project,swarmId:this.active};}
 private snapshot(id:string,after:number){
   const project=this.allowed.get(id);
   if(!project)throw Error("Open this room in the current session first.");
   const r=this.store.getSwarm(id);
   if(!r||r.cwd!==project)throw Error("Unknown room or project mismatch");
   const raw=this.store.listMembers(id);
   const team=this.lifecycle.teams.describeRoom(id);
   const info=new Map(team?.roster.map(m=>[m.instance_id,m]));
   const names=new Map(raw.map(m=>[m.instanceId,m.isCurrentAlias?m.logicalName:m.instanceId]));
   const members=raw.map(m=>{
     const initial=m.role==="worker"?this.store.initialBrief(id,m.instanceId):null;
     const review=m.logicalName.startsWith("verifier")||initial?.startsWith("@"+m.logicalName+" "+policy+"\n"+reviewPolicy+"\n[任务]\n");
     const fallback=initial?visibleBrief(initial).replace(/^@[a-z0-9_-]+ /i,"").slice(0,320):undefined;
     return {name:names.get(m.instanceId),agent_id:m.threadId,model:m.model,effort:m.effort,reported_effort:this.lifecycle.reportedEffort(m.threadId,m.model),role:m.role==="coordinator"?"协调者":review?"独立验证":"执行者",
     display_name:displayName(names.get(m.instanceId)!), responsibility:info.get(m.instanceId)?.responsibility,
     task:authBlocked(m)?AUTH_NOTICE:info.get(m.instanceId)?.task??r.plan?.tasks?.[m.logicalName]??fallback??(m.role==="coordinator"?r.title:"等待分工"),status:m.phase==="KILLED"?"retired":m.lastErrorCode?"blocked":m.runState==="working"?"active":"standby",lastRead:m.lastReadSeq,phase:m.runState,wake:m.wakeMode,workspace:m.workspaceMode};
   });
   const posts=this.store.queryMessages({swarmId:id,since:after,limit:60,includeBriefBodies:true}).map(p=>({
     seq:p.seq,ts:p.createdAtMs,body:p.kind==="brief"?visibleBrief(p.fullBriefText||p.bodyText):p.bodyText,sender:names.get(p.senderInstanceId)??p.senderName,kind:p.kind,channel:p.channel,
     to:p.mentions.length?p.mentions.map(x=>names.get(x.targetInstanceId)??x.mentionToken.replace(/^@/,"")):p.bodyText.includes("@all")?["all"]:[]}));
   return {room:id,title:r.title,project:r.cwd,after,total:r.headSeq,members,posts,team,archived:id!==this.active||r.status!=="ACTIVE"};
 }
 async special(name:string,raw:unknown){
   if (name==="team_context") {
     const {session_id}=z.strictObject({session_id:z.string().min(1).max(144)}).parse(raw);
     if(this.thread && this.thread!==session_id)return result({});
     const current=this.store.teamForThread(session_id);
     if(!current)return result({});
     const paused=this.store.teamState(current.swarmId)?.paused;
     // Never inject board text, names, or model output into developer context.
     return result({hookSpecificOutput:{hookEventName:"UserPromptSubmit",
       additionalContext:paused?"当前对话有一支已暂停的蜂群团队。保留原成员，除非用户要求继续，不派发任务。":
       "仅对主会话生效。当前对话已开启蜂群团队模式。若本轮有项目工作，先用 team_mode 的 status 读回团队及队列，主动让原成员继续分工、交接与复验，不等待用户再提醒。纯问答、查看、暂停、禁止委派时不要派工。"}});
   }
   if(name==="team_board"){
     z.strictObject({}).parse(raw);
     const recent=this.active?this.store.getSwarm(this.active):this.thread?this.store.findLatestSwarmByCoordinatorThread(this.thread):null;
     if(!recent) return {...result({empty:true,room:"",title:"团队看板",members:[],posts:[],archived:true,after:0,total:0}),_meta:teamMeta};
     this.lastRoom=recent.swarmId; this.allowed.set(recent.swarmId,recent.cwd);
     return {...result(this.snapshot(recent.swarmId,0)),_meta:teamMeta};
   }
   if(name==="team_mode"){
     const args=teamInput.parse(raw);
     if(args.action==="status"){
       const bound=this.thread?this.store.teamForThread(this.thread):null;
       if(!bound)return result({enabled:false,room:this.active||null,has_thread:!!this.thread});
       if(bound.swarmId!==this.active)throw Error("TEAM_SCOPE: 当前连接与团队不匹配。");
       return result(this.summary(bound.swarmId));
     }
     if(!this.thread || !this.active || args.room!==this.active || this.lastRoom!==this.active)
       throw Error("TEAM_SCOPE: 只能管理当前对话的活动房间。");
     if(args.action==="enable"){
       this.lifecycle.teams.claim(this.active,this.thread,this.bridge,true);
     } else {
       const state=await this.lifecycle.changeTeam(this.active,args);
       if(state.closedAt) this.active="";
     }
     return result(this.summary(args.room));
   }
   if(name==="finish_swarm"){
     const d=finish.parse(raw);
     if(!this.active||d.room!==this.active||this.lastRoom!==this.active)
       throw Error("只能结束本会话当前活动的房间。");
     await this.lifecycle.finishSwarm(d.room,d.expected_head_seq);
     if(this.active===d.room)this.active="";
     return result({room:d.room,status:"COMPLETED",archived:true});
   }
   if(name==="open_board"){
     const a=open.parse(raw);
     if(!path.isAbsolute(a.project)||!fs.statSync(a.project).isDirectory())throw Error("Absolute project directory required.");
     const project=canonicalizePath(a.project);
     let id=a.room;
     if (a.team_mode&&!this.thread) throw Error("TEAM_ID_MISSING: 宿主未提供当前对话编号，不能安全创建长期团队。");
     const bound=this.thread?this.store.teamForThread(this.thread):null;
     // Only a new, host-bound board opts in by default. Reopening a card
     // must never promote history or silently convert an existing one-off.
     const startTeam=a.team_mode ?? (!!this.thread && !a.room && !bound && !this.active);
     if(a.team_mode===false && bound && (!id||id===bound.swarmId))
       throw Error("TEAM_RETAINED: 当前团队已开启。如需改为临时蜂群，请先按用户要求关闭原团队。");
     if(bound&&!id) {
       if(bound.cwd!==project)throw Error("TEAM_SCOPE: 本对话已经绑定其他项目。");
       id=bound.swarmId;
     }
     if (id && id.length===36 && this.store.teamState(id) &&
         this.store.getSwarm(id)?.coordinatorThreadId!==this.thread)
       throw Error("TEAM_SCOPE: 不允许从其他对话访问团队。");
     if(a.team_mode && id && id!==this.active)throw Error("TEAM_SCOPE: 历史房间不可直接启用团队模式。");
     if(!id){
       if(!a.title||!a.model)throw Error("Provide title and current model.");
       const existing=this.active?this.store.getSwarm(this.active):null;
       if(existing&&existing.cwd!==project)throw Error("Open a separate Codex conversation for another project.");
       const out=await this.lifecycle.handleSwarmTool({role:"coordinator",bridgeSessionId:this.bridge,codexThreadId:this.thread??this.store.getSwarm(this.active)?.coordinatorThreadId??randomUUID(),cwd:project},{action:"title",title:a.title,model:a.model,effort:a.coordinator_effort});
       id=(out as {swarm_id:string}).swarm_id;
       this.select(id,project);
     }
     if(startTeam) {
       if(this.store.getSwarm(id)?.cwd!==project)throw Error("TEAM_SCOPE: 项目不匹配。");
       this.lifecycle.teams.claim(id,this.thread!,this.bridge,true);
     }
     if(a.room&&a.coordinator_effort&&id===this.active&&project===this.project&&this.store.getSwarm(id)?.status==="ACTIVE"){
       this.store.updateMemberRuntime(id,"coordinator#1",{effort:a.coordinator_effort});
     }
     this.allowed.set(id,project);this.lastRoom=id;
     return result(this.snapshot(id,0),true);
   }
   if(name==="view_state"){
     const a=state.parse(raw),data=this.snapshot(a.room,a.after);
     if(a.mode){
       this.viewed.set(a.room,{mode:a.mode,time:Date.now()});
     }
     return result(data);
   }
   if(name==="resume_after_auth"){
     const d=recovery.parse(raw);
     const v=this.viewed.get(d.room);
     if(d.room!==this.active||this.lastRoom!==this.active||!v||Date.now()-v.time>30000)
       throw Error("Use only the active, connected board. History views cannot resume workers.");
     return result(await this.lifecycle.resumeAuthenticatedMember(d.room,d.instance_id,d.thread_id,d.brief_seq));
   }
   if(name==="direct_message"){
     const d=direct.parse(raw);
     const v=this.viewed.get(d.room);
     if(d.room!==this.active||this.lastRoom!==this.active||!v||Date.now()-v.time>30000)throw Error("No live board for this room");
     return result(await this.lifecycle.direct(d.room,d.name,d.text));
   }
   if(name==="panel_status"){
     const v=this.viewed.get(this.lastRoom);
     const active=!!this.active&&this.lastRoom===this.active&&this.store.getSwarm(this.active)?.status==="ACTIVE";
     return result({room:this.lastRoom,active,team_mode:active&&!!this.store.teamState(this.active),mode:v?.mode??"no-handshake",last_sync_ms:v?.time??null,ready:!!v&&Date.now()-v.time<30000});
   }
   return null;
 }
 prepare(name:string,arg:unknown){
   if(!this.active||this.lastRoom!==this.active||this.store.getSwarm(this.active)?.status!=="ACTIVE")throw Error("Call open_board via native MCP first.");
   const a=structuredClone(arg) as Record<string,unknown>;
   const currentTeam=this.store.teamState(this.active);
   if(currentTeam&&!this.store.ownsTeam(this.active,this.bridge))throw Error("TEAM_SCOPE: 无法接管其他连接的团队。");
   if(currentTeam&&name==="swarm"&&a.action==="kill")throw Error("TEAM_RETAINED: 团队模式保留成员，不能直接清空或移除。");
   if(currentTeam?.paused&&name==="swarm"&&a.action==="add")throw Error("团队已暂停。");
   if(name==="swarm"&&a.action==="add"){
     if(this.store.listMembers(this.active,{includeKilled:false}).some(m=>m.role==="worker" && authBlocked(m)))
       throw Error(AUTH_NOTICE);
     const v=this.viewed.get(this.active);
     if(!v||Date.now()-v.time>30000)throw Error("PANEL_NOT_CONNECTED: open the native card first. No workers started.");
     if(a.tasks||a.n||!Array.isArray(a.members)||!a.members.length||a.members.length>3)throw Error("Use a members array of 1–3 workers. Omit names for automatic English names.");
     if(this.store.listMembers(this.active,{includeKilled:false}).filter(m=>m.role==="worker").length+a.members.length>3)throw Error("Three live workers maximum.");
     for(const m of a.members){
       if(!m||typeof m.brief!=="string"||!m.brief.trim()||m.model_provider||m.fork||m.skills||m.sandbox==="danger-full-access")throw Error("Provide an explicit, scoped worker brief. No provider change, fork, skills or full access.");
       m.brief=policy+(m.verifier?"\n"+reviewPolicy:"")+"\n[任务]\n"+m.brief;
       m.mcp_allowlist=[];
       if(m.verifier || m.sandbox!=="workspace-write"||/^verifier/i.test(m.name))m.sandbox="read-only";
       if(m.sandbox==="workspace-write"&&(!m.workspace||m.workspace==="inherit")&&!m.owned_paths?.length)throw Error("Specify non-overlapping owned_paths or an isolated Git workspace.");
     }
   }
   if(a.acceptance_cmd||a.model_provider||a.force||a.fork||a.skills||a.sandbox==="danger-full-access")throw Error("Unsafe or unsupported override.");
   return a;
 }
}
