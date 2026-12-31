// The application owns the parent turn. Nothing here can create a turn or send a worker a task.
import type {MemberRecord} from "../shared/contracts.js";
import type {TeamState} from "../shared/team.js";
import {onRoster} from "../shared/worker-count.js";
import type {WakeupScheduler} from "./wakeup-scheduler.js";
import type {SwarmStore} from "../store/swarm-store.js";
import {pinnedMessages} from "./board-engine.js";
import {isTerminalReviewConfirmation} from "./deterministic-monitor.js";

// A parked worker is not necessarily a delivered worker. In particular an
// explicit next_steps:[] disables the automatic check, not the need for evidence.
export function missingReceipt(store:SwarmStore,m:MemberRecord,team?:TeamState){
  const substitute=team?.receipts?.findLast(r=>r.owner===m.instanceId&&r.source==="coordinator");
  if(substitute&&substitute.reply>=m.lastDeliveredSeq&&substitute.reply>=(m.lastPostSeq??0)){
    const pending=store.getPendingWakeMessages({swarmId:m.swarmId,instanceId:m.instanceId,role:"worker",
      since:substitute.reply,mentionsOnly:true});
    return pending.some(r=>r.senderInstanceId!=="system");
  }
  if(!m.lastPostSeq||!m.lastCompletedTurnId)return true;
  const cursor=Math.max(m.waitSince,m.lastDeliveredSeq,m.lastReadSeq);
  return store.getPendingWakeMessages({swarmId:m.swarmId,instanceId:m.instanceId,role:"worker",
    since:Math.min(m.lastPostSeq,cursor),mentionsOnly:true}).some(msg=>
      msg.senderInstanceId!=="system"&&(msg.seq>cursor||
        (msg.seq>m.lastPostSeq!&&["brief","contract","question","review","blocker"].includes(msg.kind)&&
        !isTerminalReviewConfirmation(msg))));
}
export function openBlockers(store:SwarmStore,room:string){
  return pinnedMessages(store.listPinEvents(room)).filter(p=>p.kind==="blocker").map(p=>p.seq);
}

export function coordination(room:string, head:number, team:TeamState, roster:MemberRecord[],
  wakes:Pick<WakeupScheduler,"hasPendingWork">, nativeTargets:string[],store:SwarmStore) {
  const working:string[]=[], available:string[]=[], review:string[]=[], blocked:string[]=[], queued:string[]=[];
  const replies:Record<string,number>=Object.create(null);
  const active=team.jobs.filter(j=>j.state!=="done"&&j.state!=="cancelled");
  const pending=team.nativePending?.length??0;
  const members=roster.filter(m=>m.role==="worker"&&onRoster(m));
  const targets=new Set(nativeTargets);
  const deliveries:Array<[string,string|null,number|null,string|null]>=[];
  const events=members.map(m=>{
    const id=m.instanceId, name=m.logicalName;
    const native=team.nativeWorkers?.[id];
    const jobs=active.filter(j=>j.owner===id);
    const busy=m.runState==="working"||!!m.activeTurnId||wakes.hasPendingWork(room,id);
    const action=native&&targets.has(native.path);
    const needsReview=native?.waitingForReport||jobs.some(j=>j.state==="review")||
      (!action&&!busy&&!m.lastErrorCode&&!jobs.length&&missingReceipt(store,m,team));
    if(m.lastPostSeq)replies[name]=m.lastPostSeq;
    if(m.lastErrorCode)blocked.push(name);
    else if(busy)working.push(name);
    else if(needsReview)review.push(name);
    else if(jobs.length||action)queued.push(name);
    else available.push(name);
    if(m.lastCompletedTurnId||m.lastPostSeq||m.lastErrorCode)
      deliveries.push([id,m.lastCompletedTurnId,m.lastPostSeq,m.lastErrorCode]);
    // Ignore tool reads, coordinator chatter, renames, graph heartbeats and time.
    return [id,m.lastCompletedTurnId,m.lastPostSeq,m.lastErrorCode,!!needsReview,!!action,busy];
  });
  const blockers=working.length||pending||active.length?[]:openBlockers(store,room);
  // An accepted dispatch only changes queued -> working. A wait must not
  // return until something is ready for the parent to handle.
  const key=JSON.stringify([team.paused,team.closedAt,team.brief?.version,pending,team.completed,events,blockers,
    active.map(j=>[j.id,j.seq,j.state])]);
  const open=working.length+blocked.length+review.length+queued.length+pending+active.length+targets.size+blockers.length;
  const stage=team.closedAt?"closed":team.paused?"paused":pending?"verify_native":targets.size?"relay_native":
    review.length?"review":blocked.length||blockers.length?"blocked":working.length?"working":queued.length||active.length?"check_queue":
    !members.length?"empty":team.checkpoint?.head===head&&team.checkpoint.outcome==="complete"?"complete":"reassign_or_verify";
  return {key,deliveries:JSON.stringify(deliveries),summary:{room,revision:team.revision,head_seq:head,stage,working,available,queued,review,
    blocked,open_blockers:blockers,last_worker_posts:replies,brief_version:team.brief?.version,
    review_reasons:active.filter(j=>j.unit&&j.state==="review").map(j=>({job:j.id,reason:j.issue})),unconfirmed_native:pending,ready_native:targets.size,
    unfinished:active.length,can_confirm:!open&&!!members.length&&!team.paused&&!team.closedAt}};
}
export type Coordination=ReturnType<typeof coordination>;

export type HostMeta={
  threadId?:unknown;
  callId?:unknown;
  "x-codex-turn-metadata"?:{turn_id?:unknown;thread_id?:unknown};
};
type Scope={thread:string;turn:string;room:string;seen:string;stop?:string};
type Event={session_id?:unknown;turn_id?:unknown;event?:unknown;stop_hook_active?:unknown};

export function guidance(info:Coordination) {
  const d=info.summary;
  const inspect="请核对原目标及最新交付。有缺口立即用 team_mode(assign) 交给合适的原成员，安排修正、集成或交叉复核。";
  switch(d.stage){
    case "verify_native":return "先核对 list_agents 和 native_sync 确认实际成员，切勿重复创建。";
    case "relay_native":return "有原生交接待发送。先 native_sync 核对，再向原路径执行尚未发送的 followup_task，按路径及序号去重。";
    case "review":return "有成员的交付待核对。读 team_mode(status) 及对应回执，先查阻碍，按证据 resolve 或返修，不能盲目重试。";
    case "blocked":return "存在阻碍。检查 blocked 和 open_blockers，核实解决后用 done 引用原 blocker 的 #序号。保留原线程，推进其他工作，不自动重试认证或额度错误。";
    case "working":return (d.available.length?inspect:"")+"还有成员在工作。继续自己的部分，空下来用 swarm_wait(wait_until=progress) 等下一份交付，谁先交先处理谁。";
    case "check_queue":return "仍有待交接任务。查 team_mode(status) 的依赖、回执与错误，不要空等或重复派工。";
    case "reassign_or_verify":return "原成员可接手。"+inspect+"全员待命不代表目标完成。已经验收才用 team_mode(checkpoint, outcome=complete) 记录依据，保留团队。";
    case "complete":return "已登记本次总目标验收，保留原队待命。";
    case "paused":return "已暂停，等用户明确要求恢复。";
    case "closed":return "已关闭，历史只读。";
    case "empty":return "尚无成员，不自动加人。";
  }
}

// Dispatch or an explicitly requested progress check in this host turn arms it.
// Keep it in memory. Reopening an old room, a hook, a UI call, or starting a new
// turn does not inherit it. No prompt, transcript or tool output enters a hook.
export class CoordinatorTurn {
  private scope?:Scope;

  record(meta:HostMeta|undefined,thread:string|null,room:string,tool:string,args:unknown,
    progress:()=>Coordination|undefined) {
    const a=args as {action?:string;outcome?:string;user_requested?:boolean};
    if(!room||tool==="finish_swarm"||tool==="team_mode"&&["pause","close","checkpoint"].includes(a?.action??"")){
      this.scope=undefined;
      return;
    }
    if(a?.user_requested!==true||!(tool==="swarm"&&a.action==="add"||
      tool==="team_mode"&&(["assign","resume","status"].includes(a.action??"")||
      a.action==="resolve"&&a.outcome==="retry")))return;
    const host=meta?.["x-codex-turn-metadata"];
    const turn=host?.turn_id;
    if(!thread||meta?.threadId!==thread||host?.thread_id!==thread||typeof turn!=="string"||!turn)return;
    const current=progress();
    if(!current||["closed","paused","empty","complete"].includes(current.summary.stage))return;
    if(this.scope?.thread===thread&&this.scope.turn===turn&&this.scope.room===room){
      this.scope.seen=current.key;
      return;
    }
    this.scope={thread,turn,room,seen:current.key};
  }

  check(meta:HostMeta|undefined,thread:string|null,room:string,args:unknown,
    progress:()=>Coordination|undefined,refresh:()=>void) {
    const s=this.scope,a=args as Event;
    // Unrelated events must return before binding a room or reading the store.
    if(!s||!a||meta?.callId!==undefined||!thread||thread!==s.thread||meta?.threadId!==thread||
       a.session_id!==thread||a.turn_id!==s.turn||room!==s.room||
       (a.event!=="Stop"&&a.event!=="PostToolUse"))return {};
    const p=progress();
    if(!p||["closed","paused","complete","empty"].includes(p.summary.stage))return {};
    if(a.event==="PostToolUse"){
      refresh();
      if(s.seen===p.key)return {};
      s.seen=p.key;
      // Only counts and fixed instructions. Never put worker-authored text in a hook.
      return {hookSpecificOutput:{hookEventName:"PostToolUse",additionalContext:
        "本轮蜂群有进展。"+p.summary.working.length+" 人执行中，"+p.summary.available.length+" 人可接手。"+guidance(p)}};
    }
    // Never loop on an unchanged decision, even on hosts that omit stop_hook_active.
    // A genuine new delivery can require another decision in the same user turn.
    if(s.stop===p.key)return {};
    s.stop=p.key;
    s.seen=p.key;
    return {decision:"block",reason:"仅本轮用户已授权的蜂群目标尚未核对。"+guidance(p)+
      "读最新回帖，再决定接续或验收。用 team_mode(action=checkpoint,room,revision,expected_head_seq,outcome,evidence) 记录总目标已验收 complete 或真实阻碍 blocked。用户叫停立即停止，不为保持在线制造工作。"};
  }
}
