import {z} from "zod/v4";
import {COORDINATOR_INSTANCE_ID as LEAD} from "../shared/constants.js";
import type {MemberRecord, SwarmRecord} from "../shared/contracts.js";
import type {TeamState, TeamJob} from "../shared/team.js";
import type {SwarmStore} from "../store/swarm-store.js";
import type {WakeupScheduler} from "./wakeup-scheduler.js";
import {authBlocked} from "../shared/worker-auth.js";

const name = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,23}$/);
const label = z.string().trim().min(1).max(24).regex(/^[^@#\r\n\t]+$/);
const group = z.strictObject({name:label,members:z.array(name).min(1).max(16)});
const assignment = z.strictObject({
  member:name.optional(), group:label.optional(), text:z.string().trim().min(1).max(6000),
  after:z.array(z.number().int().positive()).max(24).optional().describe("本批次的前置任务编号，从 1 开始。仅可引用更早的任务。")
});
export const teamInput = z.strictObject({
  action:z.enum(["status","enable","organize","assign","pause","resume","resolve","close"]),
  room:z.string().uuid().optional(), revision:z.number().int().positive().optional(),
  groups:z.array(group).max(16).optional().describe("完整小组清单，成员使用固定英文标识。"),
  roles:z.record(name,z.string().trim().min(1).max(320)).optional().describe("按成员标识更新长期职责，包括 coordinator。"),
  tasks:z.array(assignment).min(1).max(24).optional().describe("给单人 member 或整个 group 派工。每项仅选一个目标，同一成员按顺序接力。"),
  job:z.number().int().positive().optional(), outcome:z.enum(["retry","accept","cancel"]).optional(),
  expected_head_seq:z.number().int().nonnegative().optional(), confirm_close:z.literal(true).optional()
});
export type TeamInput = z.infer<typeof teamInput>;
const fixedNames = ["星野","青禾","林川","小满","云帆","知夏","明澈","远舟","南星","安然","秋白","阿岚","小溪","初阳","清越","松言"];
const terminal = (j: TeamJob) => j.state === "done" || j.state === "cancelled";

function finishJob(team: TeamState, job: TeamJob, done: boolean) {
  job.state = done ? "done" : "cancelled";
  if (done) team.completed++;
  for (const next of team.jobs) {
    if (!terminal(next) && next.after.includes(job.id)) {
      if (!done) finishJob(team,next,false);
      else {
        next.after = next.after.filter(id => id !== job.id);
        if (job.reply) (next.sources ??= []).push(job.reply);
      }
    }
  }
}

export class TeamCoordinator {
  private readonly owners = new Map<string,string>();
  constructor(private store: SwarmStore, private wakes: WakeupScheduler,
    private activate?: (room:string)=>void) {}

  claim(room:string, thread:string, bridge:string, create=false) {
    this.store.claimTeam(room,thread,bridge,create);
    this.owners.set(room,bridge);
    this.activate?.(room);
    this.syncRoster(room);
  }

  private bridge(room:string) {
    const b = this.owners.get(room);
    if (!b || !this.store.ownsTeam(room,b)) throw Error("TEAM_SCOPE: 请先在原对话打开团队。");
    return b;
  }

  // Allocate once per instance, never by visual order or current task.
  syncRoster(room:string,briefs?:Map<string,string>) {
    const state=this.store.teamState(room);
    if (!state || state.closedAt) return;
    const roster=this.store.listMembers(room,{includeKilled:false});
    if (roster.every(m => state.names[m.instanceId])) return;
    const current=this.store.getSwarm(room)!;
    this.store.changeTeam(room,this.bridge(room),undefined,t=>{
      for(const m of roster){
        if(t.names[m.instanceId]) continue;
        const used=new Set(Object.values(t.names));
        t.names[m.instanceId]=m.role==="coordinator" ? "明远" :
          fixedNames.find(n=>!used.has(n)) ?? "队员"+(used.size+1);
        const plan=current.plan?.tasks?.[m.logicalName];
        t.roles[m.instanceId]=plan || briefs?.get(m.instanceId)?.trim().slice(0,320) || (m.role==="coordinator" ? "分工、整合与验收" :
          m.logicalName.startsWith("verifier") ? "独立验证与复验" : "执行与自测");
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
    const live=roster.filter(m=>m.phase==="RUNNING"&&m.isCurrentAlias);
    const alias=(id:string)=>live.find(m=>m.instanceId===id)?.logicalName ?? id;
    const pending=state.jobs.filter(j=>!terminal(j));
    return {
      enabled:!state.closedAt, paused:state.paused, revision:state.revision, started_at_ms:state.startedAt,
      completed:state.completed, closed_at_ms:state.closedAt,
      groups:state.groups.map(g=>({name:g.name,members:g.members.map(alias)})),
      roster:live.map(m=>{
        const id=m.instanceId;
        const current=pending.find(j=>j.owner===id && j.state==="running");
        const review=pending.find(j=>j.owner===id && j.state==="review");
        const role=state.roles[id] ?? room.plan?.tasks?.[m.logicalName] ?? "协作";
        return {name:m.logicalName,display_name:state.names[id] ?? m.logicalName,instance_id:id,thread_id:m.threadId,
          responsibility:role, task:current?.text ?? review?.text ?? (m.role==="coordinator"&&role==="分工、整合与验收" ? room.title : role),
          state:m.lastErrorCode?"blocked":m.runState==="working"?"working":review?"review":current?"queued":"standby",
          pending:pending.filter(j=>j.owner===id&&j.state==="queued").length, last_post_seq:m.lastPostSeq,
          last_error_code:m.lastErrorCode, resume_on_demand:m.role==="worker" && m.runState==="stopped"&&!m.lastErrorCode};
      }),
      tasks:pending.map(j=>({...j,owner:alias(j.owner)})),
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

  // The task and the sequenced delivery are committed in one SQLite transaction.
  // Only the intended worker receives a wakeup, even if the task quotes @all.
  change(room:string, input:TeamInput) {
    const launch:string[]=[];
    const bridge=this.bridge(room);
    const workers=this.workers(room);
    const member=(n:string) => {
      const m=workers.find(w=>w.logicalName===n);
      if (!m) throw Error("TEAM_MEMBER: 未找到在队成员 "+n);
      return m;
    };
    if(input.revision===undefined) throw Error("请先读取 team_mode 的 status，提供当前 revision。");
    const out=this.store.changeTeam(room,bridge,input.revision,(t,append,clearInterruption)=>{
      switch(input.action){
        case "organize": {
          if (!input.groups && !input.roles) throw Error("请提供分组或职责。");
          if (input.groups) {
            if (new Set(input.groups.map(g=>g.name)).size!==input.groups.length) throw Error("组名不能重复。");
            t.groups=input.groups.map(g=>({name:g.name,members:[...new Set(g.members.map(n=>member(n).instanceId))]}));
          }
          for(const [n,role] of Object.entries(input.roles??{})) t.roles[n==="coordinator"?LEAD:member(n).instanceId]=role;
          break;
        }
        case "assign": {
          if (!input.tasks?.length) throw Error("请提供任务。");
          const rows:number[][]=[];
          for(const item of input.tasks) {
            if (!!item.member===!!item.group) throw Error("每项选择 member 或 group 作为目标。");
            const targets=item.member?[member(item.member).instanceId]:t.groups.find(g=>g.name===item.group)?.members;
            if (!targets?.length) throw Error("TEAM_GROUP: 未找到在用小组。");
            const after=[...new Set((item.after??[]).flatMap(index=>{
              if (!rows[index-1]) throw Error("前置任务须在本批较早的位置，序号从 1 开始。");
              return rows[index-1];
            }))];
            const batch:number[]=[];
            for(const owner of targets) {
              const m=workers.find(w=>w.instanceId===owner);
              if(!m?.threadId||authBlocked(m)||m.lastErrorCode) throw Error("成员缺失或受阻，不能把分工转给替代线程。");
              const id=t.nextId++;
              t.jobs.push({id,owner,after:[...after],text:item.text,state:"queued"});
              batch.push(id);
            }
            rows.push(batch);
          }
          if(t.jobs.filter(j=>!terminal(j)).length>64) throw Error("最多保留 64 项未完成任务。");
          break;
        }
        case "pause": t.paused=true; break;
        case "resume": t.paused=false; break;
        case "resolve": {
          const j=t.jobs.find(j=>j.id===input.job);
          if(!j||terminal(j)||!input.outcome) throw Error("没有可处理的任务。");
          const m=workers.find(w=>w.instanceId===j.owner);
          if((m?.activeTurnId || m?.runState==="working") || (j.state==="running"&&m&&!m.lastErrorCode)) throw Error("成员仍在处理任务。");
          if(input.outcome==="retry") {
            if(!m||m.activeTurnId||(m.lastErrorCode && m.lastErrorCode!=="teamInterrupted")) throw Error("请先核对原成员及错误。");
            if(m.lastErrorCode==="teamInterrupted") {
              clearInterruption(m.instanceId);
              m.lastErrorCode=null;
            }
            j.state="queued"; delete j.seq; delete j.reply;
          } else {
            if(input.outcome==="accept"&&(j.state!=="review" || m?.lastErrorCode || !j.reply))
              throw Error("只能验收已有回帖且无错误的待核对任务。");
            finishJob(t,j,input.outcome==="accept");
          }
          break;
        }
        case "close": {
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
    return out;
  }

  private dispatch(t:TeamState,workers:MemberRecord[],room:string,
    append: Parameters<Parameters<SwarmStore["changeTeam"]>[3]>[1],launch:string[],parking?:string) {
    for (const m of workers) {
      if (m.runState==="working"||m.activeTurnId||m.lastErrorCode||!m.threadId ||launch.includes(m.instanceId)||
          (m.instanceId!==parking && this.wakes.hasPendingWork(room,m.instanceId))) continue;
      const job=t.jobs.find(j=>j.owner===m.instanceId&&!terminal(j));
      if(!job || job.state!=="queued" || job.after.length) continue;
      const role=t.roles[m.instanceId]??"";
      const sources=job.sources?.length?"\n先读前序交付 "+job.sources.map(x=>"#"+x).join("、")+"。":"";
      const record=append({swarmId:room,kind:"contract",senderName:"coordinator",senderInstanceId:LEAD,
        text:"@"+m.logicalName+" [团队任务 T"+job.id+" · "+t.names[m.instanceId]+"] "+job.text+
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
          new RegExp("#"+j.seq+"(?![0-9])").test(last.bodyText)) finishJob(t,j,true);
        else j.state="review";
      }
      if(!t.paused && ok) this.dispatch(t,this.workers(room),room,append,launch,otherMentions?undefined:m.instanceId);
    });
    for (const id of launch) this.wakes.schedule(room,id);
  }
}
