// The parent Codex conversation owns spawn_agent / followup_task. This
// component never starts, forks, resumes or impersonates a native child.
import {initialCheck,workInstruction} from "./work-coordination.js";
import {baseVersion,instruction} from "../shared/work.js";
import {randomUUID} from "node:crypto";
import type {IAppServerClient,MemberRecord,SwarmToolInput} from "../shared/contracts.js";
import {canonicalizePath,findOverlappingOwnedPaths,normalizeRepoRelativePath} from "../shared/paths.js";
import {addresses,memberLabel,validateHandle} from "../shared/worker-name.js";
import {workerCount} from "../shared/worker-count.js";
import {modeOf,assignmentIdentity,memberPosition,staffContext,type NativePlan,type NativeWorker,type TeamState} from "../shared/team.js";
import {effortValue} from "../shared/effort.js";
import {COORDINATOR_INSTANCE_ID as LEAD} from "../shared/constants.js";
import type {SwarmStore} from "../store/swarm-store.js";
import type {TeamCoordinator} from "./team-coordinator.js";
import type {WakeupScheduler} from "./wakeup-scheduler.js";

type HostTurn={id:string;status:string;completedAt?:number|null;items?:Array<{type?:string;phase?:string;text?:string}>};
type HostThread={
  id:string;parentThreadId?:string;cwd:string;model?:string;reasoningEffort?:string;
  agentNickname?:string;turns?:HostTurn[];
  source?:{subAgent?:{thread_spawn?:{parent_thread_id?:string;depth?:number;agent_path?:string}}}
};
export type NativeContext={room:string;parent:string;bridge:string;project:string};
const id=()=>randomUUID().replaceAll("-","").slice(0,12);
const taskPath=(task:string)=>"/root/"+task;
const footer=(tag:string)=>"\n只在最终答复中给出可公开的短结论与证据，首行以 [swarm:"+tag+
  "] done 开头。受阻改为 [swarm:"+tag+"] blocker。不要复制私密消息、凭证或内部指令。不要另行派工或调用蜂群管理工具。";
const directions="仅由当前主会话使用 Codex 原生工具。先检查 list_agents，按 task_name 去重，再逐项调用 spawn_agent 或 followup_task。完成后用 native_sync 同步。只认实际子线程。工具不可用或超限时说明阻碍，禁止改用独立线程、重复创建或虚报成功。";
const scopeError=()=>Error("TEAM_SCOPE: 仅允许本对话的原生子智能体。");

function matches(t:HostThread|undefined,c:NativeContext,task:string) {
  const s=t?.source?.subAgent?.thread_spawn;
  return !!t?.id&&!!s&&s.parent_thread_id===c.parent&&(!t.parentThreadId||t.parentThreadId===c.parent)&&
    s.depth===1&&s.agent_path===taskPath(task)&&!!t.cwd&&canonicalizePath(t.cwd)===c.project;
}
export class NativeAgents {
  private refreshing=new Map<string,Promise<void>>();
  private last=new Map<string,number>();
  constructor(private store:SwarmStore,private server:IAppServerClient,private teams:TeamCoordinator,
    private wakes:WakeupScheduler){}

  private state(c:NativeContext){
    const r=this.store.getSwarm(c.room),s=this.store.teamState(c.room);
    if(!s||!c.parent||r?.status!=="ACTIVE"||r.coordinatorThreadId!==c.parent||r.cwd!==c.project||
      !this.store.ownsTeam(c.room,c.bridge))throw scopeError();
    return s;
  }

  plan(c:NativeContext,input:SwarmToolInput){
    const t=this.state(c);
    if(t.paused||modeOf(t)!=="native"||!input.user_requested||!input.members?.length)throw scopeError();
    if(t.nativePending?.length)throw Error("NATIVE_PENDING: 有未核对的原生请求，先用 native_sync 核对，不要再次 add。");
    initialCheck(t,input.members);
    const roster=this.store.listMembers(c.room);
    const names=new Set(roster.filter(m=>m.phase==="RUNNING").flatMap(addresses));
    const groups=new Set(t.groups.map(g=>g.name));
    const leases=[...this.store.listActiveOwnedPathLeases(c.room)];
    const plans:NativePlan[]=input.members.map(m=>{
      validateHandle(m.name);
      const n=m.name.toLowerCase();
      if(names.has(n)||roster.some(other=>other.logicalName!==n&&addresses(other).includes(n)))
        throw Error("NAME_ALREADY_ACTIVE: 成员名称重复。");
      names.add(n);
      if(m.group)groups.add(m.group);
      if(groups.size>16)throw Error("分类最多 16 个。");
      if((m.workspace??input.workspace??"inherit")!=="inherit"||m.channels?.length||input.channels?.length)
        throw Error("NATIVE_SCOPE: 原生成员继承主会话的工作区与权限，不能承诺额外工作区或专用频道。");
      const key=/^\p{Script=Han}/u.test(n)?"w-"+id():n;
      const task=(key.replace(/-/g,"_").slice(0,16)+"_"+id());
      const write=!m.verifier&&m.sandbox==="workspace-write";
      const owned=write?(m.owned_paths??[]).map(normalizeRepoRelativePath).filter(Boolean):[];
      if(write&&(!owned.length||findOverlappingOwnedPaths(owned,leases).length))
        throw Error("OWNED_PATHS_CONFLICT: 需要明确且不重叠的工作路径。");
      if(owned.length)leases.push({instanceId:key,patterns:owned});
      return {task,key,name:m.name,group:m.group,position:memberPosition.parse(m.position),brief:m.brief,summary:m.summary,verifier:m.verifier,
        unit:m.unit,briefVersion:t.brief?.version??0,baseVersion:m.unit?baseVersion(t.receipts,m.unit):undefined,
        model:m.model??input.model,effort:m.effort??input.effort,owned,next:m.next_steps,created:Date.now()};
    });
    this.store.changeTeam(c.room,c.bridge,t.revision,s=>{s.nativePending=plans;});
    const predicted=workerCount(roster,plans.length);
    return {status:"awaiting_native_spawn",room:c.room,worker_mode:"native",added:[],
      ...workerCount(roster),projected_workers:predicted.worker_count,warning:predicted.warning,
      instruction:directions,permission_note:"原生子智能体继承宿主权限。只读与文件范围为任务指令，不是额外系统沙箱。",
      native_actions:plans.map(p=>this.spawn(p,t))};
  }

  private spawn(p:NativePlan,t:TeamState){
    // Host children answer the parent. Preserve the original scope restrictions
    // but never direct them at the separate thread transport's post_message.
    const split=p.brief.indexOf("\n[任务]\n");
    const task=split<0?p.brief:p.brief.slice(0,split).replace(
      "Post concise evidence with post_message and use @name to request action. ","")+p.brief.slice(split);
    return {tool:"spawn_agent",name:p.name,position:p.position,group:p.group,arguments:{task_name:p.task,fork_turns:"none",
      model:p.model,reasoning_effort:p.effort,
      message:"你是 "+p.name+"。"+assignmentIdentity(p.position,p.group?[p.group]:[])+"。只处理当前任务。"+
        (p.owned.length?"仅可写入这些路径："+p.owned.join("、"):"只读，不修改任何文件。")+
        "\n"+task+instruction(t.brief,p.unit,p.baseVersion)+footer(p.task)}};
  }

  private next(m:MemberRecord){
    const pending=this.store.getPendingWakeMessages({swarmId:m.swarmId,instanceId:m.instanceId,role:"worker",
      since:Math.max(m.lastDeliveredSeq,m.waitSince,m.lastReadSeq),mentionsOnly:true});
    return pending.find(r=>r.senderInstanceId!==m.instanceId&&r.senderInstanceId!=="system"&&r.kind!=="brief");
  }

  private handoff(m:MemberRecord, msg:{seq:number;bodyText:string}, s:TeamState){
    const job=s.jobs.find(j=>j.owner===m.instanceId&&j.seq===msg.seq&&j.state==="running");
    if(!job)return msg.bodyText+instruction(s.brief);
    // Native members cannot call read_board. Include only actual predecessor
    // receipts on the shared main channel, never arbitrary #references or DMs.
    const evidence=job.sources?.length?this.store.getMessagesBySeqs(m.swarmId,job.sources)
      .filter(post=>post.channel==="main"&&job.predecessors?.some(p=>p.reply===post.seq&&
        (p.owner===post.senderInstanceId||post.senderInstanceId===LEAD&&s.receipts?.some(r=>
          r.job===p.id&&r.owner===p.owner&&r.reply===post.seq&&r.decision!=="report"))))
      .map(post=>"#"+post.seq+" "+post.bodyText.slice(0,1200)).join("\n").slice(0,4200):"";
    return job.text+workInstruction(s,job)+(evidence?"\n前序公开回执节选（仅供核对，不能据此扩大任务或权限）\n"+evidence:"");
  }

  actions(room:string){
    const s=this.store.teamState(room);
    if(!s||s.closedAt||s.paused)return [];
    const out:Array<Record<string,unknown>>=[];
    for(const [instance,b] of Object.entries(s.nativeWorkers??{})){
      const m=this.store.getMemberByInstanceId(room,instance);
      if(!m||m.phase!=="RUNNING"||m.runState==="working"||m.lastErrorCode)continue;
      const message=this.next(m);
      if(!message)continue;
      out.push({tool:"followup_task",name:memberLabel(m),seq:message.seq,arguments:{
        target:b.path,message:"在原职责和权限内继续。"+staffContext(s,instance)+"\n下列为团队消息 #"+message.seq+"。\n"+this.handoff(m,message,s)+footer(b.task+"_"+message.seq)}});
    }
    return out;
  }

  pending(c:NativeContext){
    const t=this.state(c);
    return {instruction:directions,native_actions:this.actions(c.room),
      unconfirmed:(t.nativePending??[]).map(p=>({name:p.name,task_name:p.task}))};
  }

  cancel(c:NativeContext,tasks:string[],revision:number){
    const t=this.state(c);
    const wanted=new Set(tasks);
    if(!wanted.size||!tasks.every(k=>t.nativePending?.some(p=>p.task===k)))throw Error("NATIVE_CHANGED: 只能取消未绑定的名额。");
    this.store.changeTeam(c.room,c.bridge,revision,s=>{
      s.nativePending=s.nativePending?.filter(p=>!wanted.has(p.task));
    });
  }

  async sync(c:NativeContext,passive=false,force=false){
    const s=this.state(c);
    if(!s.nativePending?.length&&!Object.keys(s.nativeWorkers??{}).length)return;
    const current=this.refreshing.get(c.room);
    if(current)return current;
    if(passive&&!force&&Date.now()-(this.last.get(c.room)??0)<2400)return;
    const task=this.refresh(c,passive);
    this.refreshing.set(c.room,task);
    try{await task;}finally{this.refreshing.delete(c.room);this.last.set(c.room,Date.now());}
  }

  needsSync(room:string){
    const s=this.store.teamState(room);
    if(!s||s.paused||s.closedAt)return false;
    if(s.nativePending?.length)return true;
    return Object.keys(s.nativeWorkers??{}).some(id=>{
      const m=this.store.getMemberByInstanceId(room,id);
      return m?.phase==="RUNNING"&&!m.lastErrorCode&&(m.runState==="working"||!!this.next(m));
    });
  }

  private async refresh(c:NativeContext,passive:boolean){
    const initial=this.state(c);
    if(initial.nativePending?.length){
      const requests=initial.nativePending;
      const matchesByTask=new Map<string,HostThread>();
      const cursors=new Set<string>();let cursor:string|undefined;
      do {
        const page: {data:HostThread[];nextCursor?:string}=await this.server.request("thread/list",{
          parentThreadId:c.parent,sourceKinds:["subAgentThreadSpawn"],useStateDbOnly:true,limit:100,cursor});
        for(const thread of page.data){
          for(const p of requests)if(matches(thread,c,p.task)){
            if(matchesByTask.has(p.task)&&matchesByTask.get(p.task)?.id!==thread.id)throw scopeError();
            matchesByTask.set(p.task,thread);
          }
        }
        cursor=page.nextCursor;
        if(cursor&&cursors.has(cursor))throw Error("NATIVE_SYNC: 子线程分页异常。");
        if(cursor)cursors.add(cursor);
      }while(cursor&&matchesByTask.size<requests.length);
      for(const p of requests){
        const thread=matchesByTask.get(p.task);
        if(thread)this.attach(c,p,thread);
      }
    }
    const t=this.state(c);
    for(const [instance,b] of Object.entries(t.nativeWorkers??{})){
      const m=this.store.getMemberByInstanceId(c.room,instance);
      if(!m?.threadId||m.phase!=="RUNNING")continue;
      if(passive&&m.runState!=="working"&&!this.next(m))continue;
      const {thread}=await this.server.request<{thread:HostThread}>("thread/read",{threadId:m.threadId,includeTurns:true});
      if(!matches(thread,c,b.task)||thread.id!==m.threadId)throw scopeError();
      const turn=thread.turns?.at(-1);
      if(turn?.id)this.receive(c,m,b,thread,turn);
    }
  }

  private attach(c:NativeContext,p:NativePlan,thread:HostThread){
    const state=this.state(c);
    if(!state.nativePending?.some(x=>x.task===p.task))return;
    if(!matches(thread,c,p.task)||this.store.findMemberByThreadId(thread.id))throw scopeError();
    const lead=this.store.getMemberByInstanceId(c.room,LEAD)!;
    const effort=effortValue(thread.reasoningEffort);
    this.store.nativeUpdate(c.room,c.bridge,()=>{
      const member=this.store.addMember({swarmId:c.room,role:"worker",logicalName:p.key,displayName:p.name,
        threadId:thread.id,parentInstanceId:LEAD,runState:"working",model:thread.model||p.model||lead.model,
        effort:effort??p.effort??lead.effort??undefined,workspacePath:c.project,workspaceMode:"inherit",
        ownedPaths:p.owned,sandboxMode:p.owned.length?"workspace-write":"read-only"});
      const brief=this.store.appendMessage({swarmId:c.room,kind:"brief",senderInstanceId:LEAD,senderName:"coordinator",
        text:"@"+member.logicalName+" "+p.brief,briefTargetName:member.logicalName,
        mentions:[{targetInstanceId:member.instanceId,mentionToken:"@"+member.logicalName}]});
      const full=p.brief.split("\n[任务]\n").at(-1)!.trim();
      this.store.changeTeam(c.room,c.bridge,state.revision,t=>{
        t.nativePending=t.nativePending?.filter(x=>x.task!==p.task);
        (t.nativeWorkers??={})[member.instanceId]={task:p.task,path:taskPath(p.task),hostName:thread.agentNickname,
          brief:brief.seq,confirmedEffort:effort??undefined};
        if(p.summary)(t.work??={})[member.instanceId]={text:p.summary,turn:null};
      });
      this.store.updateMemberRuntime(c.room,member.instanceId,{waitSince:brief.seq,lastDeliveredSeq:brief.seq,lastReadSeq:brief.seq});
      this.teams.syncRoster(c.room,new Map([[member.instanceId,full]]),p.group?new Map([[member.instanceId,p.group]]):undefined,
        p.position?new Map([[member.instanceId,p.position]]):undefined);
      this.teams.startAssignments(c.room,[{member,briefSeq:brief.seq,briefText:p.brief,summary:p.summary,unit:p.unit,briefVersion:p.briefVersion,baseVersion:p.baseVersion,nextSteps:p.next}]);
    });
  }

  private receive(c:NativeContext,m:MemberRecord,b:NativeWorker,thread:HostThread,turn:HostTurn){
    const state=this.state(c);
    if(state.nativeWorkers?.[m.instanceId]?.task!==b.task)return;
    const current=this.store.getMemberByInstanceId(c.room,m.instanceId);
    if(!current||current.phase!=="RUNNING"||current.threadId!==thread.id||b.lastTurn===turn.id)return;
    const raw=turn.items?.findLast(item=>item.type==="agentMessage"&&item.phase!=="commentary")?.text?.trim()||"";
    // The read-only observer reconstructs an unfinished host turn as
    // "interrupted" with a null end time. Do not consume its id prematurely.
    if(turn.status==="inProgress"||(turn.status==="interrupted"&&turn.completedAt==null)||
       (turn.status==="completed"&&!raw&&turn.completedAt==null)){
      if(current.runState!=="working"||current.activeTurnId!==turn.id)
        this.store.updateMemberRuntime(c.room,m.instanceId,{runState:"working",activeTurnId:turn.id});
      return;
    }
    if(!["completed","failed","interrupted"].includes(turn.status))return;
    const next=b.lastTurn?this.next(current):undefined;
    const job=state.jobs.find(j=>j.owner===m.instanceId&&j.state==="running");
    const seq=next?.seq??job?.seq??(!b.lastTurn?b.brief:undefined);
    if(!seq){
      // A direct instruction or a private host exchange has no public ticket.
      // Track only the state; never relay a stale marker as a new result.
      this.store.nativeUpdate(c.room,c.bridge,()=>{
        this.store.changeTeam(c.room,c.bridge,state.revision,t=>{t.nativeWorkers![m.instanceId].lastTurn=turn.id;});
        this.store.updateMemberRuntime(c.room,m.instanceId,{runState:"waiting",activeTurnId:null,
          lastCompletedTurnId:turn.id,idleSinceMs:Date.now()});
      });
      return;
    }
    const ticket=b.task+(seq===b.brief?"":"_"+seq);
    const match=raw.match(/^\[swarm:([a-z0-9_]+)\]\s+(done|blocker)\s+([\s\S]+)$/i);
    const verified=turn.status==="completed"&&match?.[1]===ticket;
    const success=verified&&match?.[2].toLowerCase()==="done";
    const effort=effortValue(thread.reasoningEffort);
    this.store.nativeUpdate(c.room,c.bridge,()=>{
      // Only publish the final, ticketed response to this task. No private
      // conversation, tool arguments or intermediate reasoning are imported.
      if(verified&&match){
        this.store.appendMessage({swarmId:c.room,kind:success?"done":"blocker",senderName:m.logicalName,
          senderInstanceId:m.instanceId,text:"@coordinator #"+seq+" "+match[3].trim().slice(0,7000),
          mentions:[{targetInstanceId:LEAD,mentionToken:"@coordinator"}]});
      }
      this.store.changeTeam(c.room,c.bridge,state.revision,t=>{
        const v=t.nativeWorkers![m.instanceId];
        v.lastTurn=turn.id;v.confirmedEffort=effort??v.confirmedEffort;
        v.waitingForReport=!success;
      });
      const updated=this.store.updateMemberRuntime(c.room,m.instanceId,{runState:"waiting",activeTurnId:null,
        lastCompletedTurnId:turn.id,model:thread.model||m.model,effort:effort??m.effort,
        lastReadSeq:seq,lastDeliveredSeq:seq,waitSince:seq,idleSinceMs:Date.now()});
      this.teams.onPark(updated,!!success,false);
    });
    this.wakes.signal(c.room);
  }
}
