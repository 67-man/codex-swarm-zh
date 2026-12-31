import {z} from "zod/v4";
import {workUnit,briefPatch,delivery,baseVersion,overlaps,briefChanged,updateBrief,extractDelivery,type WorkUnit,type NextWork} from "../shared/work.js";
import {memberWork,projectView,recordReceipt,lockOwner,reviewReason} from "./work-coordination.js";
import {missingReceipt,openBlockers} from "./coordination.js";
import {COORDINATOR_INSTANCE_ID as LEAD} from "../shared/constants.js";
import type {MemberRecord, SwarmRecord} from "../shared/contracts.js";
import {teamName,groupName,groupLabel,workerMode,modeOf,staffContext,type TeamState,type TeamJob,type TeamIdentity} from "../shared/team.js";
export {teamName,groupName,groupLabel};
import type {SwarmStore} from "../store/swarm-store.js";
import type {WakeupScheduler} from "./wakeup-scheduler.js";
import {onRoster} from "../shared/worker-count.js";
import {authBlocked} from "../shared/worker-auth.js";
import {handlePattern,memberLabel,matchesMember} from "../shared/worker-name.js";

export const address = z.string().trim().toLowerCase().regex(handlePattern);
const name=address;
export const shortText=z.string().trim().max(32).regex(/^[^\p{Cc}\p{Cf}]*$/u);
const group = z.strictObject({name:groupName,members:z.array(name).min(1)});
const assignment = z.strictObject({
  unit:workUnit.optional().describe("领域、交付对象、独立部分和验收方式。不同领域也能通过 after 接力。"),
  member:name.optional(), group:groupName.optional(), text:z.string().trim().min(1).max(6000),
  summary:shortText.optional().describe("显示在蜜蜂名字下面的当前工作。用 4–10 字动宾短语，如「联调登录接口」。"),
  after:z.array(z.number().int().positive()).optional().describe("本批次的前置任务编号，从 1 开始。仅可引用更早的任务。")
});
export const teamInput = z.strictObject({
  action:z.enum(["guide","brief","handover","status","enable","organize","assign","pause","resume","resolve","checkpoint","remove","close"]),
  area:z.string().trim().min(1).max(36).optional().describe("guide 仅查一个领域。留空列出全部。不打开房间。"),
  brief:briefPatch.optional().describe("brief 更新当前目标、验收要求及指定约束，未提供的条目保留。"),
  offset:z.number().int().nonnegative().optional().describe("handover 只读交接记录的起点，每页 25 项。"),
  receipt:delivery.optional().describe("resolve 验收时补录已实际核验的成果依据。"),
  delivered_by:z.enum(["worker","coordinator"]).optional().describe("协调者实际补完时才用 coordinator，保留真实来源。"),
  user_confirmed:z.literal(true).optional().describe("仅用户确实明确认可该项交付时填写。不可代为确认。"),
  member:address.optional().describe("remove 只按在队成员的精确名字移出一人，不重建团队。"),
  instance_id:z.string().regex(/^[a-z0-9][a-z0-9_-]{0,23}#[1-9][0-9]*$/).optional().describe("remove 可使用 status 中的在队成员实例标识。"),
  room:z.string().uuid().optional(), revision:z.number().int().positive().optional(),
  user_requested:z.literal(true).optional().describe("仅当用户明确要求蜂群处理该目标时，enable、resume、assign、返修传 true。旧团队和普通工作不构成授权。"),
  worker_mode:workerMode.optional().describe("用户选择新增成员方式时用 organize 切换。native 是主会话的原生子智能体，independent 是独立线程。不改变已有成员。"),
  team_name:teamName.optional().describe("首次启用由主 Agent 即兴取英文队名。沿用已有名称，用户指定中英文名优先。"),
  group_label:groupLabel.optional().describe("按任务自选分类称呼，如制作环节、交付模块、研究方向。没有必要就留空。"),
  groups:z.array(group).max(16).optional().describe("按共同成果把多个不同岗位的人编为一组。提交完整清单，可跨组协作。成员使用中文名、英文名或原标识。"),
  positions:z.record(name,shortText).optional().describe("每位成员的固定岗位，在成员卡、详情与关系图提示中展示。续派任务不改变岗位。"),
  current_work:z.record(name,shortText).optional().describe("更新本轮工作短句，包括 coordinator。仅更新显示，不会派发任务。"),
  roles:z.record(name,z.string().trim().min(1).max(320)).optional().describe("按成员标识更新长期职责，包括 coordinator。"),
  tasks:z.array(assignment).min(1).optional().describe("给单人 member 或整个 group 派工。每项仅选一个目标，同一成员按顺序接力。"),
  job:z.number().int().positive().optional(), outcome:z.enum(["retry","accept","cancel","complete","blocked"]).optional(),
  evidence:z.string().trim().min(1).max(600).optional().describe("checkpoint 必填。只写已验收的结果证据或具体阻碍，不含私信和敏感信息。"),
  expected_head_seq:z.number().int().nonnegative().optional(), confirm_close:z.literal(true).optional()
});
export type TeamInput = z.infer<typeof teamInput>;
const terminal = (j: TeamJob) => j.state === "done" || j.state === "cancelled";

function finishJob(team: TeamState, job: TeamJob, done: boolean) {
  job.state = done ? "done" : "cancelled";
  if (done) team.completed++;
  for (const next of team.jobs) {
    if (!terminal(next) && next.after.includes(job.id)) {
      if (!done) finishJob(team,next,false);
      else {
        next.after = next.after.filter(id => id !== job.id);
        if (job.reply) {
          (next.sources ??= []).push(job.reply);
          const prev=next.predecessors?.find(p=>p.id===job.id);
          if(prev)prev.reply=job.reply;
        }
      }
    }
  }
}

export class TeamCoordinator {
  private readonly owners = new Map<string,string>();
  private readonly removing = new Map<string,{finished?:[MemberRecord,boolean,boolean]}>();
  constructor(private store: SwarmStore, private wakes: WakeupScheduler,
    private activate?: (room:string)=>void) {}

  claim(room:string, thread:string, bridge:string, identity?:TeamIdentity) {
    this.store.claimTeam(room,thread,bridge,identity);
    this.owners.set(room,bridge);
    this.activate?.(room);
    this.syncRoster(room);
  }

  private bridge(room:string) {
    const b = this.owners.get(room);
    if (!b || !this.store.ownsTeam(room,b)) throw Error("TEAM_SCOPE: 请先在原对话打开团队。");
    return b;
  }

  // A legacy team may contain independent nicknames. Keep the same threads,
  // messages and duties while using the current @identity everywhere.
  syncRoster(room:string,briefs?:Map<string,string>,departments?:Map<string,string>,positions?:Map<string,string>) {
    const state=this.store.teamState(room);
    if (!state || state.closedAt) return;
    const roster=this.store.listMembers(room,{includeKilled:false});
    if (!departments?.size && !positions?.size && roster.every(m => state.names[m.instanceId]===memberLabel(m,state.names[m.instanceId]) && state.roles[m.instanceId])) return;
    const current=this.store.getSwarm(room)!;
    this.store.changeTeam(room,this.bridge(room),undefined,t=>{
      // Match the coordinator's order, independent of thread startup and storage order.
      // Include one-shot members even when they have no follow-up jobs.
      const live=new Set(roster.map(m=>m.instanceId));
      for(const [id,position] of positions??[])if(live.has(id))(t.positions??={})[id]=position;
      for(const [id,department] of departments??[]){
        if(!live.has(id))continue;
        let group=t.groups.find(g=>g.name===department);
        if(!group){group={name:department,members:[]};t.groups.push(group);}
        if(!group.members.includes(id))group.members.push(id);
      }
      for(const m of roster){
        t.names[m.instanceId]=memberLabel(m,t.names[m.instanceId]);
        if(t.roles[m.instanceId]) continue;
        const plan=current.plan?.tasks?.[m.logicalName];
        t.roles[m.instanceId]=plan || briefs?.get(m.instanceId)?.trim().slice(0,320) || (m.role==="coordinator" ? "分工、整合与验收" :
          m.logicalName.startsWith("verifier") ? "独立验证与复验" : "执行与自测");
      }
    });
  }

  startAssignments(room:string,batch:Array<{member:MemberRecord;briefSeq:number;briefText:string;
    summary?:string;unit?:WorkUnit;nextSteps?:NextWork[];briefVersion?:number;baseVersion?:number}>) {
    const planned=batch.filter(row=>row.unit||row.nextSteps?.length!==0);
    const single=batch.filter(row=>!row.unit&&row.nextSteps?.length===0&&row.summary);
    if(!planned.length&&!single.length)return;
    this.store.changeTeam(room,this.bridge(room),undefined,t=>{
      const batchId=t.nextId;
      for(const row of single)(t.work??={})[row.member.instanceId]={text:row.summary!,turn:row.member.lastCompletedTurnId};
      for(const entry of planned){
        const owner=entry.member.instanceId;
        let previous=t.nextId++;
        t.jobs.push({id:previous,owner,batch:batchId,initial:true,seq:entry.briefSeq,after:[],
          text:entry.briefText.split("\n[任务]\n").at(-1)!.trim().slice(0,6000),summary:entry.summary,
          unit:entry.unit,briefVersion:entry.briefVersion??t.brief?.version??0,
          baseVersion:entry.unit?(entry.baseVersion??baseVersion(t.receipts,entry.unit)):undefined,
          state:"running",checkOnDelivery:!entry.unit&&entry.nextSteps===undefined});
        for(const step of entry.nextSteps??[]){
          const id=t.nextId++;
          t.jobs.push({id,owner,batch:batchId,unit:step.unit,summary:step.summary,text:step.text,state:"queued",
            after:[previous],predecessors:[{id:previous,owner}]});
          previous=id;
        }
      }
    });
  }

  updateDuties(room:string, tasks:Record<string,string>) {
    if(!this.owners.has(room))return;
    const roster=this.store.listMembers(room,{includeKilled:false});
    this.store.changeTeam(room,this.bridge(room),undefined,t=>{
      for(const m of roster) {
        const task=tasks[m.instanceId]??tasks[m.logicalName];
        if(typeof task==="string" && task.trim())t.roles[m.instanceId]=task.trim().slice(0,320);
      }
    });
  }

  describe(room:SwarmRecord, state:TeamState, roster:MemberRecord[]) {
    const live=roster.filter(onRoster);
    const alias=(id:string)=>live.find(m=>m.instanceId===id)?.logicalName ?? id;
    const pending=state.jobs.filter(j=>!terminal(j));
    return {
      enabled:!state.closedAt, paused:state.paused, revision:state.revision, started_at_ms:state.startedAt,
      project_work:projectView(state),
      last_checkpoint:state.checkpoint?.head===room.headSeq?state.checkpoint:undefined,
      team_name:state.teamName,group_label:state.groupLabel||"",worker_mode:modeOf(state),
      pending_native:(state.nativePending??[]).map(p=>({name:p.name,task_name:p.task,group:p.group,position:p.position,summary:p.summary,unit:p.unit})) ,
      completed:state.completed, closed_at_ms:state.closedAt,
      groups:state.groups.map(g=>({name:g.name,members:g.members
        .filter(id=>room.status!=="ACTIVE"||live.some(m=>m.instanceId===id)).map(alias)})).filter(g=>g.members.length),
      roster:live.map(m=>{
        const id=m.instanceId;
        const native=state.nativeWorkers?.[id];
        const current=pending.find(j=>j.owner===id && j.state==="running");
        const review=pending.find(j=>j.owner===id && j.state==="review");
        const latest=state.jobs.findLast(j=>j.owner===id&&j.state==="done"&&j.reply!==undefined&&j.reply===m.lastPostSeq);
        const role=state.roles[id] ?? room.plan?.tasks?.[m.logicalName] ?? "协作";
        const queued=pending.find(j=>j.owner===id&&j.state==="queued");
        const job=current??review??(m.runState!=="working"?queued:undefined);
        const note=state.work?.[id];
        const noteText=note&&note.turn===m.lastCompletedTurnId&&note.job===current?.id?note.text:undefined;
        const position=state.positions?.[id]??m.profile?.position;
        return {name:m.logicalName,display_name:memberLabel(m,state.names[id]),instance_id:id,thread_id:m.threadId,
          work_item:m.role==="worker"?memberWork(state,m):undefined,
          worker_mode:m.role==="coordinator"?undefined:native?"native":"independent",
          native_path:native?.path,native_nickname:native?.hostName,needs_report:native?.waitingForReport,
          position:position||(m.role==="coordinator"?"协调者":undefined),
          current_work:noteText||job?.summary||undefined,
          work_note:noteText,job_id:job?.id,last_work:latest?.summary||latest?.text?.slice(0,60),
          responsibility:role, task:job?.text ?? (m.role==="coordinator"&&role==="分工、整合与验收" ? room.title : role),
          state:m.lastErrorCode?"blocked":m.runState==="working"?"working":review?"review":job?"queued":native?.waitingForReport?"review":"standby",
          pending:pending.filter(j=>j.owner===id&&j.state==="queued").length, last_post_seq:m.lastPostSeq,
          last_error_code:m.lastErrorCode, resume_on_demand:m.role==="worker" && m.runState==="stopped"&&!m.lastErrorCode};
      }),
      tasks:pending.map(j=>({...j,owner:alias(j.owner),predecessors:j.predecessors?.map(p=>({...p,owner:alias(p.owner)}))})),
      handoffs:state.jobs.filter(j=>j.state!=="cancelled"&&(j.state!=="done"||
        (j.batch??j.id)===(state.jobs.at(-1)?.batch??state.jobs.at(-1)?.id))).flatMap(j=>{
        const previous=j.predecessors??state.jobs.filter(p=>j.after.includes(p.id)||(p.reply&&j.sources?.includes(p.reply)));
        return previous.filter(p=>p.owner!==j.owner).map(p=>({
          from:alias(p.owner),to:alias(j.owner),source:p.id,target:j.id,reply:p.reply,
          state:j.after.includes(p.id)?"waiting":j.state==="done"?"done":"delivered"
        }));
      }),
      recent:state.jobs.filter(terminal).slice(-6).map(j=>({id:j.id,owner:alias(j.owner),state:j.state,seq:j.seq,reply:j.reply})),
    };
  }

  describeRoom(id:string) {
    const state=this.store.teamState(id), room=this.store.getSwarm(id);
    return state&&room ? this.describe(room,state,this.store.listMembers(id,{includeKilled:false})) : undefined;
  }

  private workers(id:string) {
    return this.store.listMembers(id,{includeKilled:false}).filter(m=>m.role==="worker"&&m.isCurrentAlias);
  }

  removalTarget(room:string,input:TeamInput){
    this.bridge(room);
    const t=this.store.teamState(room);
    if(!t||t.closedAt||input.room!==room||this.store.getSwarm(room)?.status!=="ACTIVE")
      throw Error("TEAM_SCOPE: 请在原对话的活动团队操作。");
    if(input.revision!==t.revision)throw Error("TEAM_CHANGED: 分工有变化，请先核对成员。");
    if(input.action!=="remove"||!(input.member||input.instance_id)||
       Object.keys(input).some(k=>!["action","room","revision","member","instance_id"].includes(k)))
      throw Error("TEAM_MEMBER: 每次只指定一名工作成员。");
    const targets=this.workers(room).filter(m=>(!input.instance_id||m.instanceId===input.instance_id)&&
      (!input.member||matchesMember(m,input.member)));
    if(targets.length!==1)throw Error("TEAM_MEMBER: 未找到指定的在队工作成员，不能移除指挥官或整组。");
    return targets[0];
  }
  // Defer parking while the selected turn is being interrupted. If the
  // request fails, restore normal handling of the actual completion.
  holdRemoval(m:MemberRecord){
    const key=m.swarmId+":"+m.instanceId;
    const hold:{finished?:[MemberRecord,boolean,boolean]}={};
    this.removing.set(key,hold);
    return (committed:boolean)=>{
      this.removing.delete(key);
      if(!committed&&hold.finished)this.onPark(...hold.finished);
    };
  }
  commitRemoval(room:string,input:TeamInput,id:string){
    if(this.removalTarget(room,input).instanceId!==id||!this.removing.has(room+":"+id))throw Error("TEAM_CHANGED");
    return this.store.retireTeamWorker(room,this.bridge(room),input.revision!,id,t=>{
      t.groups=t.groups.map(g=>({...g,members:g.members.filter(n=>n!==id)})).filter(g=>g.members.length);
      delete t.names[id];delete t.roles[id];delete t.positions?.[id];delete t.work?.[id];
      const cancelled=new Set<number>();
      for(const j of t.jobs)if(j.owner===id&&!terminal(j)){j.state="cancelled";cancelled.add(j.id)}
      // Do not cancel another person's job or pretend an absent prerequisite
      // was delivered. The coordinator may retry or cancel it after review.
      for(const j of t.jobs){
        if(terminal(j))continue;
        const missing=j.after.filter(n=>cancelled.has(n));
        if(!missing.length)continue;
        j.state="review";j.removed_dependencies=[...(j.removed_dependencies??[]),...missing];
        j.after=j.after.filter(n=>!cancelled.has(n));
        j.predecessors=j.predecessors?.filter(p=>!cancelled.has(p.id));
      }
    });
  }

  // The task and the sequenced delivery are committed in one SQLite transaction.
  // Only the intended worker receives a wakeup, even if the task quotes @all.
  change(room:string, input:TeamInput) {
    const launch:string[]=[];
    const bridge=this.bridge(room);
    const workers=this.workers(room);
    const member=(n:string) => {
      const m=workers.find(w=>matchesMember(w,n));
      if (!m) throw Error("TEAM_MEMBER: 未找到在队成员 "+n);
      return m;
    };
    if(input.revision===undefined) throw Error("请先读取 team_mode 的 status，提供当前 revision。");
    const out=this.store.changeTeam(room,bridge,input.revision,(t,append,clearInterruption)=>{
      switch(input.action){
        case "brief": {
          if(!input.brief||!input.user_requested)throw Error("WORK_BRIEF: 请提供明确授权目标的任务书。");
          const next=updateBrief(t.brief,input.brief);
          if(next!==t.brief)delete t.checkpoint;
          t.brief=next;
          break;
        }
        case "organize": {
          if (!input.groups && !input.roles && !input.positions && !input.current_work &&
            !input.worker_mode && !input.team_name && input.group_label===undefined)throw Error("请提供团队名、协作分类、职位或当前工作。");
          if(input.worker_mode && input.worker_mode!==modeOf(t)){
            if(t.nativePending?.length)throw Error("NATIVE_PENDING: 先同步或撤销未加入的原生名额，再切换。不会重派。");
            t.workerMode=input.worker_mode;
          }
          if(input.team_name)t.teamName=input.team_name;
          if(input.group_label!==undefined)t.groupLabel=input.group_label;
          if (input.groups) {
            if (new Set(input.groups.map(g=>g.name)).size!==input.groups.length) throw Error("组名不能重复。");
            t.groups=input.groups.map(g=>({name:g.name,members:[...new Set(g.members.map(n=>member(n).instanceId))]}));
          }
          for(const [n,role] of Object.entries(input.roles??{})) t.roles[n==="coordinator"?LEAD:member(n).instanceId]=role;
          for(const [n,position] of Object.entries(input.positions??{}))
            (t.positions??={})[n==="coordinator"?LEAD:member(n).instanceId]=position;
          for(const [n,text] of Object.entries(input.current_work??{})){
            const m=n==="coordinator"?this.store.getMemberByInstanceId(room,LEAD)!:member(n);
            (t.work??={})[m.instanceId]={text,turn:m.lastCompletedTurnId,job:t.jobs.find(j=>j.owner===m.instanceId&&j.state==="running")?.id};
          }
          break;
        }
        case "assign": {
          if (!input.tasks?.length) throw Error("请提供任务。");
          const rows:number[][]=[];
          const batchId=t.nextId;
          for(const item of input.tasks) {
            if (!!item.member===!!item.group) throw Error("每项选择 member 或 group 作为目标。");
            const targets=item.member?[member(item.member).instanceId]:t.groups.find(g=>g.name===item.group)?.members;
            if (!targets?.length) throw Error("TEAM_GROUP: 未找到在用小组。");
            const after=[...new Set((item.after??[]).flatMap(index=>{
              if (!rows[index-1]) throw Error("前置任务须在本批较早的位置，序号从 1 开始。");
              return rows[index-1];
            }))];
            if(item.unit?.effect==="change"&&t.nativePending?.some(p=>p.unit?.effect==="change"&&overlaps(p.unit,item.unit!)))
              throw Error("WORK_CONFLICT: 原生名额尚未确认，请先核对原任务。");
            if(item.unit?.effect==="change"&&targets.length>1)
              throw Error("WORK_CONFLICT: 整组不能同时修改同一部分。按实际对象或独立部分逐人安排。");
            const batch:number[]=[];
            for(const owner of targets) {
              const m=workers.find(w=>w.instanceId===owner);
              if(!m?.threadId||authBlocked(m)||m.lastErrorCode) throw Error("成员缺失或受阻，不能把分工转给替代线程。");
              const id=t.nextId++;
              t.jobs.push({id,owner,batch:batchId,after:[...after],unit:item.unit,text:item.text,summary:item.summary||undefined,state:"queued",
                predecessors:after.map(source=>({id:source,owner:t.jobs.find(j=>j.id===source)!.owner}))});
              batch.push(id);
            }
            rows.push(batch);
          }
          // Limit backlog depth, never the number of people in a group.
          const depths=new Map<string,number>();
          for(const job of t.jobs)if(!terminal(job)){
            const depth=(depths.get(job.owner)??0)+1;
            if(depth>64)throw Error("同一成员最多保留 64 项未完成任务。");
            depths.set(job.owner,depth);
          }
          break;
        }
        case "pause": t.paused=true; break;
        case "resume": t.paused=false; break;
        case "resolve": {
          const j=t.jobs.find(j=>j.id===input.job);
          if(!j||terminal(j)||!input.outcome||!["retry","accept","cancel"].includes(input.outcome)) throw Error("没有可处理的任务。");
          const m=workers.find(w=>w.instanceId===j.owner);
          if((m?.activeTurnId || m?.runState==="working") || (j.state==="running"&&m&&!m.lastErrorCode)) throw Error("成员仍在处理任务。");
          if(input.outcome==="retry") {
            if(!m||m.activeTurnId||(m.lastErrorCode && m.lastErrorCode!=="teamInterrupted")) throw Error("请先核对原成员及错误。");
            if(m.lastErrorCode==="teamInterrupted") {
              clearInterruption(m.instanceId);
              m.lastErrorCode=null;
            }
            if(j.unit)delete j.unit.base;
            delete j.issue;delete j.receipt;delete j.briefVersion;delete j.baseVersion;
            j.state="queued";delete j.removed_dependencies;delete j.initial;delete j.checkOnDelivery;delete j.seq;delete j.reply;
          } else {
            if(input.outcome==="accept"&&j.unit){
              if(!input.user_requested||j.state!=="review"||!m||j.after.length||j.removed_dependencies?.length||
                m.lastErrorCode&&m.lastErrorCode!=="teamInterrupted"||this.wakes.hasPendingWork(room,m.instanceId))
                throw Error("WORK_REVIEW: 只能核对无未决依赖的原成员交付。");
              if(input.expected_head_seq!==this.store.getSwarm(room)?.headSeq||!input.evidence)
                throw Error("WORK_REVIEW: 请核对最新回帖，提供 expected_head_seq 和实际验收依据 evidence。");
              if(j.unit.review==="user"&&!input.user_confirmed)throw Error("WORK_USER: 此项须由用户确认。");
              const replaced=input.delivered_by==="coordinator";
              const old=briefChanged(t.brief,j)||j.baseVersion!==baseVersion(t.receipts,j.unit);
              if(replaced||old||m.lastErrorCode==="teamInterrupted"){
                if(!input.receipt)throw Error("WORK_EVIDENCE: 需提供按最新要求和基线实际复核过的交付依据。");
              }
              if(lockOwner(t,j.unit,j.id))throw Error("WORK_CONFLICT: 尚有同一部分的修改待交接。");
              const original=j.reply?this.store.getMessagesBySeqs(room,[j.reply])[0]:undefined;
              if(!replaced&&(!original||original.senderInstanceId!==j.owner||original.kind!=="done"||
                  !j.seq||!new RegExp("#"+j.seq+"(?![0-9])").test(original.bodyText)))
                throw Error("WORK_REVIEW: 缺少原成员的对应交付，不能代报其成果。");
              if(input.receipt)j.receipt=input.receipt;
              if(m.lastErrorCode==="teamInterrupted"){clearInterruption(m.instanceId);m.lastErrorCode=null;}
              if(replaced||input.receipt||input.user_confirmed){
                const check=append({swarmId:room,kind:"done",senderInstanceId:LEAD,senderName:"coordinator",mentions:[],
                  text:"[T"+j.id+(replaced?" 协调者补完":" 已复核")+"] "+input.evidence+
                    (j.receipt?"\n交付 "+JSON.stringify(j.receipt):"")});
                j.reply=check.seq;
              }
              recordReceipt(t,j,replaced?"coordinator":"worker",input.user_confirmed?"user":"coordinator",input.evidence);
              const native=t.nativeWorkers?.[j.owner];
              if(native)native.waitingForReport=false;
            }else if(input.outcome==="accept"&&(j.state!=="review" || m?.lastErrorCode || !j.reply))
              throw Error("只能验收已有回帖且无错误的待核对任务。");
            finishJob(t,j,input.outcome==="accept");
          }
          break;
        }
        case "checkpoint": {
          if(!input.evidence||(input.outcome!=="complete"&&input.outcome!=="blocked"))
            throw Error("TEAM_EVIDENCE: 记录已完成的验收依据 complete 或具体阻碍 blocked。");
          if(t.paused||input.expected_head_seq!==this.store.getSwarm(room)?.headSeq)
            throw Error("TEAM_CHANGED: 已暂停或有新回帖，先检查当前进度。");
          if(input.outcome==="complete"&&(!workers.length||t.nativePending?.length||t.jobs.some(j=>!terminal(j))||
            workers.some(m=>m.activeTurnId||m.runState==="working"||m.lastErrorCode||t.nativeWorkers?.[m.instanceId]?.waitingForReport||
              this.wakes.hasPendingWork(room,m.instanceId)||missingReceipt(this.store,m,t))||openBlockers(this.store,room).length))
            throw Error("TEAM_UNFINISHED: 存在未交接、执行中、待核对或受阻的工作，不能登记完成。");
          t.checkpoint={outcome:input.outcome,evidence:input.evidence,head:input.expected_head_seq!,at:Date.now()};
          break;
        }
        case "close": {
          if(t.nativePending?.length)throw Error("NATIVE_PENDING: 先核对待加入的原生子智能体。");
          if (!input.confirm_close || input.expected_head_seq!==this.store.getSwarm(room)?.headSeq)
            throw Error("确认用户要关闭团队后提供 confirm_close=true 和最新 expected_head_seq。");
          if(workers.some(m=>m.runState==="working"||m.activeTurnId||this.wakes.hasPendingWork(room,m.instanceId)))
            throw Error("TEAM_BUSY: 仍有成员在工作。请先暂停队列，等当前工作返回。");
          for(const j of t.jobs) if(!terminal(j)) j.state="cancelled";
          t.closedAt=Date.now();
          break;
        }
        default: throw Error("Invalid team operation");
      }
      if(input.action==="resume") {
        for(const m of workers){
          if(m.lastErrorCode || m.activeTurnId || m.runState==="working")continue;
          if(this.store.getPendingWakeMessages({swarmId:room,instanceId:m.instanceId,role:"worker",
            since:Math.max(m.lastDeliveredSeq,m.waitSince,m.lastReadSeq),mentionsOnly:true}).length)
            launch.push(m.instanceId);
        }
      }
      if (!t.closedAt && !t.paused && ["assign","resume","resolve"].includes(input.action)) {
        this.dispatch(t,workers,room,append,launch);
      }
    });
    if(input.action==="pause")for(const m of workers)this.wakes.cancel(room,m.instanceId);
    for (const id of new Set(launch)) this.wakes.schedule(room,id);
    this.wakes.signal(room);
    return out;
  }

  private dispatch(t:TeamState,workers:MemberRecord[],room:string,
    append: Parameters<Parameters<SwarmStore["changeTeam"]>[3]>[1],launch:string[],parking?:string) {
    for (const m of workers) {
      if (this.removing.has(room+":"+m.instanceId)||m.runState==="working"||m.activeTurnId||m.lastErrorCode||!m.threadId ||launch.includes(m.instanceId)||
          (m.instanceId!==parking && this.wakes.hasPendingWork(room,m.instanceId))) continue;
      const job=t.jobs.find(j=>j.owner===m.instanceId&&!terminal(j));
      if(!job || job.state!=="queued" || job.after.length) continue;
      if(job.unit){
        if(lockOwner(t,job.unit,job.id))continue;
        const base=baseVersion(t.receipts,job.unit);
        if(job.unit.base!==undefined&&job.unit.base!==base){
          job.state="review";job.issue="对象基线已变化，按最新版本重新分配";continue;
        }
        job.baseVersion=base;
      }
      job.briefVersion=t.brief?.version??0;
      const role=[staffContext(t,m.instanceId),t.roles[m.instanceId]].filter(Boolean).join("。");
      const sources=job.sources?.length?"\n先读前序交付 "+job.sources.map(x=>"#"+x).join("、")+"。":"";
      const record=append({swarmId:room,kind:"contract",senderName:"coordinator",senderInstanceId:LEAD,
        text:"@"+(m.profile?.name??m.logicalName)+" [团队任务 T"+job.id+"] "+job.text+
          sources+"\n职责："+role+"。完成后用 done 向 @coordinator 回报，引用本帖 #序号并附验证结果。受阻时发 blocker。",
        mentions:[{targetInstanceId:m.instanceId,mentionToken:"@"+m.logicalName}]});
      job.seq=record.seq;
      job.state="running";
      launch.push(m.instanceId);
    }
    t.jobs=t.jobs.filter(j=>!terminal(j) || j.id>t.nextId-25);
  }

  onPark(m:MemberRecord, ok:boolean, otherMentions:boolean) {
    const room=m.swarmId;
    const hold=this.removing.get(room+":"+m.instanceId);
    if(hold){hold.finished=[m,ok,otherMentions];return}
    const bridge=this.owners.get(room);
    if(!bridge || !this.store.ownsTeam(room,bridge))return;
    const prev=this.store.teamState(room);
    if(!prev?.jobs.some(j=>j.owner===m.instanceId&&!terminal(j)))return;
    const launch:string[]=[];
    this.store.changeTeam(room,bridge,undefined,(t,append)=>{
      const j=t.jobs.find(job=>job.owner===m.instanceId&&job.state==="running");
      if (j?.seq && (!ok || m.lastDeliveredSeq>=j.seq)) {
        const last=m.lastPostSeq && m.lastPostSeq>j.seq?this.store.getMessagesBySeqs(room,[m.lastPostSeq])[0]:null;
        if(last?.senderInstanceId===m.instanceId) j.reply=last.seq;
        if(ok && last?.kind==="done" && last.senderInstanceId===m.instanceId &&
          new RegExp("#"+j.seq+"(?![0-9])").test(last.bodyText)) {
          if(j.unit){
            j.receipt=extractDelivery(last.bodyText);
            j.issue=reviewReason(t,j);
            if(j.issue){j.state="review";return;}
            recordReceipt(t,j,"worker","report");
          }
          finishJob(t,j,true);
          // One bounded verification of the initial delivery. A concrete
          // queue, another direct handoff or a pause always takes precedence.
          if(j.initial&&j.checkOnDelivery&&!otherMentions&&!t.paused&&!m.lastErrorCode&&
              !t.jobs.some(x=>!terminal(x)&&(x.owner===j.owner||x.predecessors?.some(p=>p.owner===j.owner)))&&
              !last.mentions.some(x=>x.targetInstanceId!==LEAD&&x.targetInstanceId!==j.owner)){
            t.jobs.push({id:t.nextId++,owner:j.owner,batch:j.batch,after:[],state:"queued",summary:"核对交付证据",
              sources:[last.seq],predecessors:[{id:j.id,owner:j.owner,reply:last.seq}],
              text:"对照首轮任务 #"+j.seq+" 与刚才的交付，检查是否有未覆盖的验收条件。仅核对已有成果与证据，遵守首轮全部限制；不写文件、不联网、不重复已做的检查。简短报告证据和未解决项，交回主会话决定后续。"});
          }
        }
        else {j.state="review";if(j.unit)j.issue=ok?"任务编号或交付回帖待核对":"执行未确认，保留现场";}
      }
      if(!t.paused && ok) this.dispatch(t,this.workers(room),room,append,launch,otherMentions?undefined:m.instanceId);
    });
    for (const id of launch) this.wakes.schedule(room,id);
  }
}
