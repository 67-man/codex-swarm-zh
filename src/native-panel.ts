// Codex Swarm ZH · modified by 67-man. See NOTICE and LICENSE.
import { authBlocked, AUTH_NOTICE } from "./shared/worker-auth.js";
// Local Codex integration for Anthemy/codex-swarm 0.6.0. No Web server.
import fs from "node:fs";
import path from "node:path";
import {randomUUID} from "node:crypto";
import {loadPanel} from "./panel-resource.js";
import {z} from "zod/v4";
import {modeOf,workerMode,memberPosition,type WorkerMode} from "./shared/team.js";
import {CoordinatorTurn,guidance,type HostMeta} from "./engine/coordination.js";
import {academicCatalog,isAcademic} from "./shared/academic.js";
import {briefPatch,guide,guides,updateBrief,type BriefPatch} from "./shared/work.js";
import {handover} from "./engine/work-coordination.js";
import {parseSwarmToolInput} from "./mcp/tool-schemas.js";
import {effortLevels} from "./shared/effort.js";
import type {SwarmStore} from "./store/swarm-store.js";
import type {LifecycleManager} from "./engine/lifecycle-manager.js";
import {canonicalizePath} from "./shared/paths.js";
import {address,groupLabel,groupName,shortText,teamInput,teamName} from "./engine/team-coordinator.js";
import {memberLabel,matchesMember} from "./shared/worker-name.js";
import {onRoster,workerCount,workerPolicy} from "./shared/worker-count.js";
const teamBoardInput=z.strictObject({view:z.literal("network").optional()});
const uri="ui://swarm-zh/v0.2.0-beta.16/board.html",mimeType="text/html;profile=mcp-app";
const meta={ui:{resourceUri:uri},"ui/resourceUri":uri,"openai/outputTemplate":uri};
const teamUri=uri.replace("/board.html","/team.html");
const teamMeta={ui:{resourceUri:teamUri},"ui/resourceUri":teamUri,"openai/outputTemplate":teamUri,
  "openai/ui":{entrypoints:[{type:"thread"}]}};
const room=z.string().regex(/^[0-9a-f-]{36}$/);
const open=z.strictObject({project:z.string().min(1),title:z.string().min(1).max(240).optional(),room:room.optional(),model:z.string().min(1).max(128).optional(),coordinator_effort:z.enum(effortLevels).optional().describe("当前主会话实际档位；未确认时省略。新建同模型成员默认继承。"),
  user_requested:z.literal(true).optional().describe("仅在用户明确要求启用蜂群时填 true。查看已有房间不传。"),
  brief:briefPatch.optional().describe("新团队的共享任务书，提供 goal、criteria、areas 和必要的 rules。"),
  worker_mode:workerMode.optional().describe("仅新建时可选。默认 native 原生子智能体，用户选择独立线程时传 independent。已有房间按看板选择。"),
  team_name:teamName.optional().describe("新建必填。主 Agent 根据任务现场创作一个新颖的英文队名，不套用固定词库。尊重用户指定的中英文名。"),
  group_label:groupLabel.optional().describe("主 Agent 按共同成果决定小组或部门的称呼。add 时每人分别填 position 和 group。"),
  team_mode:z.literal(true).optional().describe("兼容已有接口，不能替代用户明确要求。")});

// An explicit assertion by the coordinator, never inferred from the prompt, topic or room.
function requireRequest(requested:unknown){
  if(requested!==true)throw Error("SWARM_EXPLICIT_REQUEST_REQUIRED: 默认单人处理。只有用户明确要求使用蜂群处理本目标才允许传 user_requested=true。请勿自行开启或询问。");
}
const switchMode=z.strictObject({room:room.optional(),revision:z.number().int().positive().optional(),worker_mode:workerMode});
const syncNative=z.strictObject({room,revision:z.number().int().positive().optional(),
  cancel_unstarted:z.array(z.string().regex(/^[a-z0-9_]+$/)).min(1).optional().describe("仅在核实 spawn_agent 未启动后清理未加入的 task_name，须传最新 revision。不停止真实成员。")});
function newIdentity(input:{team_name?:string;group_label?:string;worker_mode?:WorkerMode;brief?:BriefPatch},preferred:WorkerMode){
  if(!input.team_name)throw Error("TEAM_NAME_REQUIRED: 主 Agent 请现场取一个队名填入 team_name，不要向用户索要名字。");
  return {name:input.team_name,groupLabel:input.group_label,workerMode:input.worker_mode??preferred,
    brief:input.brief?updateBrief(undefined,input.brief):undefined};
}
// Existing heartbeat only. No member names, contents or per-frame messages.
const graphMotion=z.strictObject({state:z.enum(["flowing","reduced","hidden","archive","empty"]),
  links:z.number().int().nonnegative(),frames:z.number().int().nonnegative()});
const state=z.strictObject({room,graph_motion:graphMotion.optional(),after:z.number().int().nonnegative().default(0),mode:z.enum(["inline","fullscreen"]).optional()});
const result=(d:unknown,ui=false)=>({structuredContent:d,content:[{type:"text",text:JSON.stringify(d)}],...(ui?{_meta:meta}:{})});
const schema=(v:z.ZodType)=>z.toJSONSchema(v,{io:"input"});
const direct=z.strictObject({room,instance_id:z.string().regex(/^[a-z0-9][a-z0-9_-]{0,23}#[1-9][0-9]*$/).optional(),name:address,text:z.string().trim().min(1).max(8000)});
const instance=z.string().regex(/^[a-z0-9][a-z0-9_-]{0,23}#[1-9][0-9]*$/);
const memberModels=z.strictObject({room,instance_id:instance});
const removeMember=z.strictObject({room,revision:z.number().int().positive(),instance_id:instance});
const editMember=z.strictObject({room,instance_id:instance,profile_version:z.number().int().nonnegative(),revision:z.number().int().positive().optional(),
  original_model:z.string().min(1),original_effort:z.enum(effortLevels).nullable(),
  name:z.string().trim().min(1).max(24).optional(),position:shortText.optional(),current_work:shortText.optional(),
  groups:z.array(groupName).max(16).optional(),model:z.string().min(1).max(128).optional(),effort:z.enum(effortLevels).optional()});
const editTeam=z.strictObject({room,revision:z.number().int().positive(),team_name:teamName.optional(),group_label:groupLabel.optional(),groups:teamInput.shape.groups});
const appOnly={ui:{visibility:["app"]}};
const finish=z.strictObject({
  room, expected_head_seq:z.number().int().positive().describe("全体验收后协调者最新的无收件人 done 序号。")
});
const recovery=z.strictObject({
  room,instance_id:z.string().regex(/^[a-z0-9][a-z0-9_-]{0,23}#[1-9][0-9]*$/),
  thread_id:z.string().min(1).max(144),brief_seq:z.number().int().positive(),
  worker_auth_restored:z.literal(true)
});
const guardInput=z.strictObject({session_id:z.string().min(1).max(144),turn_id:z.string().min(1).max(144),
  event:z.enum(["Stop","PostToolUse"]),stop_hook_active:z.boolean().optional()});
const tools=[
 {name:"coordinator_guard",description:"仅限 Codex 的任务进度和结束事件。不启动团队、不接管对话、不派工。",inputSchema:schema(guardInput),
   annotations:{readOnlyHint:true,openWorldHint:false},_meta:appOnly},
 {name:"set_worker_mode",description:"仅切换新成员的来源，不创建、重派或迁移现有成员。",inputSchema:schema(switchMode),annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:false},_meta:appOnly},
 {name:"native_sync",title:"同步原生子智能体",description:"仅在用户已开启蜂群时同步本对话的原生子智能体。swarm.add 返回 awaiting_native_spawn 后主会话先执行 native_actions 的 spawn_agent。后续按返回的 followup_task 接续。必须核实原路径，不重复启动，不自动切换。",inputSchema:schema(syncNative),annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:false}},
 {name:"member_models",description:"只读查询本工作端可选模型及思考强度。",inputSchema:schema(memberModels),annotations:{readOnlyHint:true,openWorldHint:false},_meta:appOnly},
 {name:"remove_member",description:"仅从当前团队移出一个实例，保留团队、工作目录和历史。",inputSchema:schema(removeMember),annotations:{readOnlyHint:false,destructiveHint:true,openWorldHint:false},_meta:appOnly},
 {name:"edit_member",description:"保存成员资料及下一轮模型设置。不发消息或启动成员。",inputSchema:schema(editMember),annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:false},_meta:appOnly},
 {name:"edit_team",description:"一次保存团队名、分类称呼和完整分组，不会派发任务。",inputSchema:schema(editTeam),annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:false},_meta:appOnly},
 {name:"team_context",description:"兼容旧版的空响应，不读取团队、不注入提示。",inputSchema:schema(z.strictObject({session_id:z.string().min(1).max(144)})),
  annotations:{readOnlyHint:true,openWorldHint:false},_meta:{ui:{visibility:["app"]}}},
 {name:"team_board",title:"蜂群 · 团队看板",description:"打开本对话的团队侧栏。要直接看关系图时传 view=network。无需 room，不创建或派发成员。",
  inputSchema:schema(teamBoardInput),annotations:{readOnlyHint:true,openWorldHint:false},_meta:teamMeta},
 {name:"team_mode",title:"持续团队",description:"仅限已明确启用的目标或明确要求的查看、管理。普通对话禁止自动查团队。guide 查领域工作指南，专业学术研究用 area=academic 获取 12 种研究任务，将所选 track 写入 unit。brief 更新共享任务书，assign 可用 unit 标记对象、部分与验收方式。handover 只读核对原人、任务依赖和分领域成果记录，绝不自动恢复。获授权后持续跟进每次交付，不因首轮做完就停止。status 加 user_requested=true 跟进同一未完成目标，纯查看不加。enable、resume、assign、返修须传 user_requested=true。空闲就用 swarm_wait(progress)，有缺口对原人 assign。总目标验收后 checkpoint 带最新 expected_head_seq、outcome=complete 和 evidence，确有阻碍用 blocked。worker_limit 为 null 表示插件不设人数上限，超过 3 人只提示。enable 开启，多人共同交付时用 organize 的 groups 把不同岗位编入同组。positions 是个人岗位，current_work 是当前工作。不要按职位一人建一组。remove 传 member 或 instance_id 单独移出一人，不重建房间。assign 传 summary 作为简短工作，after 记录真实前序交接，pause 暂停后续派发，resume 继续，resolve 核对交付，close 只在用户明确关闭团队时使用。写入提供 room，除 enable 外还需最新 revision。",inputSchema:schema(teamInput),annotations:{readOnlyHint:false,destructiveHint:true,openWorldHint:false}},
 {name:"finish_swarm",description:"仅用户明确要求结束整个蜂群且已经全部验收时使用。关闭后房间只读。阶段交付只用 post_message，平常保留待命团队。",inputSchema:schema(finish),annotations:{readOnlyHint:false,destructiveHint:true,openWorldHint:false}},
 {name:"resume_after_auth",description:"Only after the user confirms the worker login has been restored. Request one confirmation on the original paused worker. Does not log in or recreate a worker. Check status and actual reply separately.",inputSchema:schema(recovery),annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:true}},
 {name:"direct_message",description:"Relay a user instruction to one active worker thread without writing it to the board. Only for explicit user steering.",inputSchema:schema(direct),annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:false}},
 {name:"open_board",description:"仅用户明确要求开启蜂群才可新建。新团队默认原生子智能体。新建须传 user_requested=true、主 Agent 即兴创作的 team_name、绝对项目路径、目标标题和实际模型。有工作目标时用 brief 提供领域、目标和验收条件。只看已有房间传 project 和 room。",inputSchema:schema(open),annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:false},_meta:meta},
 {name:"view_state",description:"Embedded board synchronization only.",inputSchema:schema(state),annotations:{readOnlyHint:true,openWorldHint:false},_meta:{ui:{visibility:["app"]}}},
 {name:"panel_status",description:"核对已加载的蜂群版本、人数规则、当前房间及内嵌看板握手。",inputSchema:{type:"object",properties:{},additionalProperties:false},annotations:{readOnlyHint:true,openWorldHint:false}}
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
 private viewed=new Map<string,{mode:string,time:number,motion?:z.infer<typeof graphMotion>}>();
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
   if(id!==this.active)this.nativeIssue="";
   this.active=id; this.project=project; this.lastRoom=id; this.allowed.set(id,project);
 }
 private coordinatorTurn=new CoordinatorTurn();
 // Must run before bindHost. An unrelated hook must not claim or even inspect an existing team.
 guard(meta:HostMeta|undefined,raw:unknown){
   const id=this.active;
   if(!id||id!==this.lastRoom)return result({});
   const response=this.coordinatorTurn.check(meta,this.thread,id,raw,
     ()=>this.store.ownsTeam(id,this.bridge)?this.lifecycle.progress(id):undefined,
     ()=>{
       if(this.lifecycle.nativeAgents.needsSync(id)){
         void this.lifecycle.nativeAgents.sync(this.context(id),true)
           .then(()=>{this.nativeIssue=""}).catch(()=>{this.nativeIssue="原生状态待核对，请在主会话同步。";});
       }
     });
   return result(response);
 }
 dispatched(meta:HostMeta|undefined,name:string,raw:unknown){
   if(name!=="swarm"&&name!=="team_mode"&&name!=="finish_swarm")return;
   this.coordinatorTurn.record(meta,this.thread,this.active,name,raw,()=>
     this.active===this.lastRoom&&this.store.ownsTeam(this.active,this.bridge)?this.lifecycle.progress(this.active):undefined);
 }
 private nativeIssue="";
 private context(id:string){
   if(!this.thread||this.active!==id||this.lastRoom!==id||!this.store.ownsTeam(id,this.bridge))throw Error("TEAM_SCOPE: 请回到原对话的当前团队。");
   return {room:id,parent:this.thread,project:this.project,bridge:this.bridge};
 }
 private summary(id:string) {
   const room=this.store.getSwarm(id)!;
   const team=this.lifecycle.teams.describeRoom(id);
   const progress=this.lifecycle.progress(id);
   return {room:id,head_seq:room.headSeq,project:room.cwd,title:room.title,member_count:team?.roster.length,...team,
     ...workerCount(this.store.listMembers(id,{includeKilled:false})),
     coordination:progress?.summary,
     native_actions:team?.closed_at_ms||this.nativeIssue?[]:this.lifecycle.nativeAgents.actions(id),
     native_sync_issue:this.nativeIssue||undefined,
     next_step:team?.closed_at_ms?"已关闭，保留历史。":this.nativeIssue?"先 native_sync 核对原生线程，保留进度，不重复派工。":
       progress?guidance(progress):this.lifecycle.nextStep(id)};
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
   const native=this.store.teamState(id)?.nativeWorkers;
   const names=new Map(raw.map(m=>[m.instanceId,m.isCurrentAlias?m.logicalName:m.instanceId]));
   // Keep the full lookup for historical posts. The presentation list only
   // contains the same current instances used by status and team_mode.
   const roster=r.status==="ACTIVE"?raw.filter(onRoster):raw;
   const members=roster.map(m=>{
     const initial=m.role==="worker"?this.store.initialBrief(id,m.instanceId):null;
     const source=native?.[m.instanceId];
     const review=m.logicalName.startsWith("verifier")||initial?.startsWith("@"+m.logicalName+" "+policy+"\n"+reviewPolicy+"\n[任务]\n");
     const fallback=initial?visibleBrief(initial).replace(/^@[a-z0-9_-]+ /i,"").slice(0,320):undefined;
     return {name:names.get(m.instanceId),agent_id:m.threadId,model:m.model,effort:m.effort,reported_effort:source?source.confirmedEffort:this.lifecycle.reportedEffort(m.threadId,m.model),role:m.role==="coordinator"?"协调者":review?"独立验证":"执行者",
     instance_id:m.instanceId,profile_version:m.profile?.version??0,
     worker_mode:m.role==="coordinator"?undefined:source?"native":"independent",
     native_path:source?.path,native_nickname:source?.hostName,needs_report:source?.waitingForReport,
     display_name:m.isCurrentAlias?(info.get(m.instanceId)?.display_name??memberLabel(m)):m.instanceId,
     handle:m.isCurrentAlias?m.profile?.name:undefined,
     position:info.get(m.instanceId)?.position??m.profile?.position,
     current_work:info.get(m.instanceId)?.current_work??(m.profile?.workTurn===m.lastCompletedTurnId?m.profile?.work:undefined),
     work_note:info.get(m.instanceId)?.work_note??(m.profile?.workTurn===m.lastCompletedTurnId?m.profile?.work:undefined),
     next_settings:!!m.profile?.pending&&m.profile.pending.model===m.model&&m.profile.pending.effort===m.effort&&
       ((!!m.activeTurnId&&m.activeTurnId===m.profile.pending.turn)||this.lifecycle.reportedEffort(m.threadId,m.model)!==m.effort),
     responsibility:info.get(m.instanceId)?.responsibility,
     task:authBlocked(m)?AUTH_NOTICE:info.get(m.instanceId)?.task??r.plan?.tasks?.[m.logicalName]??fallback??(m.role==="coordinator"?r.title:"等待分工"),status:m.phase==="KILLED"?"retired":m.lastErrorCode?"blocked":m.runState==="working"?"active":"standby",lastRead:m.lastReadSeq,phase:m.runState,wake:m.wakeMode,workspace:m.workspaceMode};
   });
   const endpoints=new Map(raw.map(m=>[m.instanceId,m]));
   const posts=this.store.queryMessages({swarmId:id,since:after,limit:60,includeBriefBodies:true}).map(p=>({
     seq:p.seq,ts:p.createdAtMs,body:p.kind==="brief"?visibleBrief(p.fullBriefText||p.bodyText):p.bodyText,sender:names.get(p.senderInstanceId)??p.senderName,kind:p.kind,channel:p.channel,
     sender_id:p.senderInstanceId,target_ids:p.mentions.map(x=>x.targetInstanceId),
     broadcast:p.mentions.some(x=>x.mentionToken==="@all"),
     direct_ids:p.mentions.flatMap(x=>{
       const target=endpoints.get(x.targetInstanceId);
       // Group-prefix and channel broadcasts are feed events, not private routes.
       return target&&matchesMember(target,x.mentionToken.slice(1))?[x.targetInstanceId]:[];
     }),
     to:p.mentions.flatMap(x=>names.get(x.targetInstanceId)??[])}));
   return {room:id,title:r.title,project:r.cwd,after,total:r.headSeq,members,member_count:members.length,posts,team,...workerCount(raw),profile_editor:true,native_sync_issue:this.nativeIssue||undefined,archived:id!==this.active||r.status!=="ACTIVE"};
 }
 private requireLivePanel(id:string){
   const v=this.viewed.get(id),r=this.store.getSwarm(id);
   if(!v||Date.now()-v.time>30000||this.active!==id||this.lastRoom!==id||r?.status!=="ACTIVE"||
      r.cwd!==this.project||!this.thread||r.coordinatorThreadId!==this.thread||
      (this.store.teamState(id)&&!this.store.ownsTeam(id,this.bridge)))
     throw Error("请回到本对话中已连接的活动看板。历史看板只读。");
 }
 async special(name:string,raw:unknown){
   if(name==="set_worker_mode"){
     const p=switchMode.parse(raw);
     if(!this.thread)throw Error("TEAM_SCOPE: 宿主没有提供会话身份。");
     if(p.room){
       this.requireLivePanel(p.room);
       const s=await this.lifecycle.changeTeam(p.room,{...p,action:"organize"});
       return result({saved:true,worker_mode:modeOf(s),revision:s.revision,board:this.snapshot(p.room,this.store.getSwarm(p.room)!.headSeq)});
     }
     if(this.active||this.lastRoom||p.revision!==undefined)throw Error("TEAM_SCOPE: 只能在空看板预选模式。");
     this.store.setWorkerPreference(this.thread,p.worker_mode);
     return result({saved:true,worker_mode:p.worker_mode});
   }
   if(name==="native_sync"){
     const p=syncNative.parse(raw),ctx=this.context(p.room);
     await this.lifecycle.nativeAgents.sync(ctx);
     if(p.cancel_unstarted){
       if(!p.revision)throw Error("TEAM_CHANGED: 请先核对最新 revision。");
       this.lifecycle.nativeAgents.cancel(ctx,p.cancel_unstarted,p.revision);
     }
     this.nativeIssue="";
     return result({...this.summary(p.room),...this.lifecycle.nativeAgents.pending(ctx)});
   }
   if(name==="swarm"&&(raw as {action?:string})?.action==="add"&&this.active){
     const team=this.store.teamState(this.active);
     if(team&&modeOf(team)==="native"){
       const args=parseSwarmToolInput(this.prepare(name,raw));
       return result(this.lifecycle.nativeAgents.plan(this.context(this.active),args));
     }
   }
   if(name==="member_models"){
     const p=memberModels.parse(raw);this.requireLivePanel(p.room);
     if(this.store.isNative(p.room,p.instance_id))throw Error("NATIVE_MODEL: 模型和思考强度由原生宿主管理。");
     const m=this.store.getMemberByInstanceId(p.room,p.instance_id);
     if(m?.phase!=="RUNNING"||!m.isCurrentAlias||m.role!=="worker"||m.lastErrorCode)throw Error("当前成员不可更改模型。");
     const models=await this.lifecycle.memberModels();
     this.requireLivePanel(p.room);
     return result({models});
   }
   if(name==="remove_member"){
     const p=removeMember.parse(raw);this.requireLivePanel(p.room);
     const next=await this.lifecycle.changeTeam(p.room,{...p,action:"remove"});
     return result({removed:p.instance_id,revision:next.revision,workspace_removed:false,
       board:this.snapshot(p.room,this.store.getSwarm(p.room)!.headSeq)});
   }
   if(name==="edit_team"){
     const p=editTeam.parse(raw);this.requireLivePanel(p.room);
     await this.lifecycle.changeTeam(p.room,{...p,action:"organize"});
     return result({saved:true});
   }
   if(name==="edit_member"){
     const p=editMember.parse(raw);this.requireLivePanel(p.room);
     if((p.model===undefined)!==(p.effort===undefined))throw Error("请选择模型和思考强度。");
     if(p.model&&p.effort){
       if(this.store.isNative(p.room,p.instance_id))throw Error("NATIVE_MODEL: 不能从插件改写原生子智能体的模型。");
       const m=this.store.getMemberByInstanceId(p.room,p.instance_id);
       if(m?.role!=="worker"||!m.isCurrentAlias||m.phase!=="RUNNING"||m.lastErrorCode)throw Error("仅可调整正常在队的工作成员。");
       const models=await this.lifecycle.memberModels();
       if(!models.some(x=>x.model===p.model&&x.efforts.includes(p.effort!)))
         throw Error("工作端不支持该模型和思考强度组合，未保存。");
     }
     await this.lifecycle.editWorkerProfile(p.room,p.instance_id,()=>{
       this.requireLivePanel(p.room);
       this.store.saveProfile(p.room,this.bridge,p);
     });
     return result({saved:true,next_turn:!!p.model});
   }
   // Backward compatibility for installations with a legacy submit hook.
   // Never activate a room or inject collaboration instructions on a user prompt.
   if(name==="team_context")return result({});
   if(name==="team_board"){
     const {view}=teamBoardInput.parse(raw);
     const recent=this.active?this.store.getSwarm(this.active):this.thread?this.store.findLatestSwarmByCoordinatorThread(this.thread):null;
     if(!recent) return {...result({empty:true,room:"",worker_mode:this.thread?this.store.workerPreference(this.thread):undefined,title:"团队看板",members:[],posts:[],archived:true,after:0,total:0}),_meta:teamMeta};
     this.lastRoom=recent.swarmId; this.allowed.set(recent.swarmId,recent.cwd);
     return {...result({...this.snapshot(recent.swarmId,0),initial_view:view}),_meta:teamMeta};
   }
   if(name==="team_mode"){
     const args=teamInput.parse(raw);
     if(args.action==="guide")return result({areas:args.area?[guide(args.area)]:guides,custom:true,
       academic_tracks:args.area&&isAcademic(args.area)?academicCatalog().map(({id,label,fields,instruction,review})=>
         ({id,label,fields,instruction,review})):undefined,
       note:"按实际成果选领域或自定义。专业学术用 area=academic 查研究任务，unit.track 指定阶段。关键主张须协调者复核。不会创建团队或调用外部软件。"});
     if(args.action==="status"){
       const bound=this.thread?this.store.teamForThread(this.thread):null;
       if(!bound)return result({...workerPolicy,enabled:false,room:this.active||null,has_thread:!!this.thread,worker_mode:this.thread?this.store.workerPreference(this.thread):undefined});
       if(bound.swarmId!==this.active||args.room&&args.room!==this.active)throw Error("TEAM_SCOPE: 当前连接与团队不匹配。");
       if(args.user_requested&&this.active===this.lastRoom&&this.lifecycle.nativeAgents.needsSync(this.active)){
         try{await this.lifecycle.nativeAgents.sync(this.context(this.active),true,true);this.nativeIssue="";}
         catch{this.nativeIssue="原生状态待核对，请在主会话同步。";}
       }
       return result(this.summary(bound.swarmId));
     }
     if(!this.thread || !this.active || args.room!==this.active || this.lastRoom!==this.active)
       throw Error("TEAM_SCOPE: 只能管理当前对话的活动房间。");
     if(args.action==="handover"){
       const t=this.store.teamState(this.active);
       if(!t||!this.store.ownsTeam(this.active,this.bridge))throw Error("TEAM_SCOPE");
       return result({room:this.active,...handover(t,this.store.listMembers(this.active),this.store.getSwarm(this.active)!.headSeq,args.offset)});
     }
     if(args.action==="enable" || args.action==="resume" || args.action==="assign" ||
        args.action==="brief"||(args.action==="resolve"&&args.outcome==="retry"))requireRequest(args.user_requested);
     if(args.action==="checkpoint"&&args.outcome==="complete"&&this.nativeIssue)
       throw Error("NATIVE_SYNC: 请先核对原生成员状态。");
     if(args.action==="enable"){
       const identity=this.store.teamState(this.active)?undefined:newIdentity(args,this.store.workerPreference(this.thread));
       this.lifecycle.teams.claim(this.active,this.thread,this.bridge,identity);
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
     if ((!a.room||a.team_mode)&&!this.thread) throw Error("TEAM_ID_MISSING: 宿主未提供当前对话编号，不能安全创建长期团队。");
     const bound=this.thread?this.store.teamForThread(this.thread):null;
     // Every new swarm is a persistent team. Viewing old records is read-only.
     const startTeam=!!a.team_mode||(!a.room&&!bound);
     if(!a.room||a.team_mode)requireRequest(a.user_requested);
     if(bound&&!id) {
       if(bound.cwd!==project)throw Error("TEAM_SCOPE: 本对话已经绑定其他项目。");
       id=bound.swarmId;
     }
     if (id && id.length===36 && this.store.teamState(id) &&
         this.store.getSwarm(id)?.coordinatorThreadId!==this.thread)
       throw Error("TEAM_SCOPE: 不允许从其他对话访问团队。");
     if(a.team_mode && id && id!==this.active)throw Error("TEAM_SCOPE: 历史房间不可直接启用团队模式。");
     // Validate all creation-only fields before creating even an empty room.
     const identity=startTeam&&(!id||!this.store.teamState(id))?newIdentity(a,this.store.workerPreference(this.thread!)):undefined;
     if(a.brief&&!identity)throw Error("WORK_BRIEF: 原团队用 team_mode 的 brief 更新任务书。");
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
       this.lifecycle.teams.claim(id,this.thread!,this.bridge,identity);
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
       this.viewed.set(a.room,{mode:a.mode,time:Date.now(),motion:a.graph_motion});
       if(!data.archived && this.lastRoom===a.room && (data.team?.pending_native.length ||
          data.members.some(m=>m.worker_mode==="native"&&m.status!=="retired")) && this.store.ownsTeam(a.room,this.bridge)){
         // Never hold up a panel heartbeat on a second process or an offline host.
         void this.lifecycle.nativeAgents.sync(this.context(a.room),true)
           .then(()=>{this.nativeIssue=""}).catch(()=>{this.nativeIssue="原生状态待核对，请在主会话同步。";});
       }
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
     if(d.instance_id&&this.store.getActiveMemberByName(d.room,d.name)?.instanceId!==d.instance_id)
       throw Error("TEAM_CHANGED: 原收件人已离队，请重新选择。");
     return result(await this.lifecycle.direct(d.room,d.name,d.text));
   }
   if(name==="panel_status"){
     const v=this.viewed.get(this.lastRoom);
     const active=!!this.active&&this.lastRoom===this.active&&this.store.getSwarm(this.active)?.status==="ACTIVE";
     const team=active?this.store.teamState(this.active):null;
     return result({...workerPolicy,room:this.lastRoom,active,worker_mode:team?modeOf(team):undefined,native_sync_issue:this.nativeIssue||undefined,team_mode:active&&!!this.store.teamState(this.active),mode:v?.mode??"no-handshake",last_sync_ms:v?.time??null,graph_motion:v?.motion,ready:!!v&&Date.now()-v.time<30000});
   }
   return null;
 }
 prepare(name:string,arg:unknown,notify?:(message:string)=>void){
   if(!this.active||this.lastRoom!==this.active||this.store.getSwarm(this.active)?.status!=="ACTIVE")throw Error("Call open_board via native MCP first.");
   const a=structuredClone(arg) as Record<string,unknown>;
   const currentTeam=this.store.teamState(this.active);
   if(currentTeam&&!this.store.ownsTeam(this.active,this.bridge))throw Error("TEAM_SCOPE: 无法接管其他连接的团队。");
   if(currentTeam&&name==="swarm"&&a.action==="kill"){
     if(a.cascade||a.force||a.all||a.all_workers||a.names||typeof a.name!=="string"||
        Object.keys(a).some(k=>!["action","name","cascade","all_workers","force"].includes(k)))
       throw Error("TEAM_MEMBER: 只支持精确点名单独移出一人，不能级联或清空团队。");
     const m=this.lifecycle.teams.removalTarget(this.active,{action:"remove",room:this.active,
       revision:currentTeam.revision,member:address.parse(a.name)});
     a.name=m.logicalName;a.cascade=false;
   }
   if(currentTeam?.paused&&name==="swarm"&&a.action==="add")throw Error("团队已暂停。");
   if(name==="swarm"&&a.action==="add"){
     requireRequest(a.user_requested);
     const roster=this.store.listMembers(this.active,{includeKilled:false});
     if(roster.some(m=>m.role==="worker" && authBlocked(m)))
       throw Error(AUTH_NOTICE);
     const v=this.viewed.get(this.active);
     if(!v||Date.now()-v.time>30000)throw Error("PANEL_NOT_CONNECTED: open the native card first. No workers started.");
     if(!Array.isArray(a.members)||!a.members.length)throw Error("请用 members 提供至少一名成员的工作说明。");
     for(const m of a.members){
       if(!m||typeof m.brief!=="string"||!m.brief.trim()||m.model_provider||m.fork||m.skills||m.sandbox==="danger-full-access")throw Error("Provide an explicit, scoped worker brief. No provider change, fork, skills or full access.");
       if(typeof m.name!=="string"||!m.name.trim())throw Error("MEMBER_NAME_REQUIRED: 请主 Agent 给每位成员现场取名后填写 name。");
       if(m.group!==null&&!groupName.safeParse(m.group).success)throw Error("MEMBER_GROUP_REQUIRED: 请主 Agent 按每人实际职责给出部门或分组名称 group。只有用户明确不要分类才传 null。");
       if(!memberPosition.safeParse(m.position).success)throw Error("MEMBER_POSITION_REQUIRED: 请为每位成员填写具体岗位 position。多个岗位协作时共用组名 group，当前任务另填 summary。");
       m.brief=policy+(m.verifier?"\n"+reviewPolicy:"")+"\n[任务]\n"+m.brief;
       m.mcp_allowlist=[];
       if(m.verifier || m.sandbox!=="workspace-write"||/^verifier/i.test(m.name))m.sandbox="read-only";
       if(m.sandbox==="workspace-write"&&(!m.workspace||m.workspace==="inherit")&&!m.owned_paths?.length)throw Error("Specify non-overlapping owned_paths or an isolated Git workspace.");
     }
     const {warning}=workerCount(roster,a.members.length);
     if(warning)notify?.(warning);
   }
   if(a.acceptance_cmd||a.model_provider||a.force||a.fork||a.skills||a.sandbox==="danger-full-access")throw Error("Unsafe or unsupported override.");
   return a;
 }
}
