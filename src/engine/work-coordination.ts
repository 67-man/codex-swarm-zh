import type {MemberRecord} from "../shared/contracts.js";
import type {TeamJob,TeamState} from "../shared/team.js";
import {academicTrack} from "../shared/academic.js";
import {baseVersion,briefChanged,deliveryIssue,guide,fieldsFor,instruction,overlaps,reviewFor,type WorkUnit,type Receipt} from "../shared/work.js";

export const openJob=(j:TeamJob)=>j.state!=="done"&&j.state!=="cancelled";
const changing=(a?:WorkUnit,b?:WorkUnit)=>!!a&&!!b&&a.effect==="change"&&b.effect==="change"&&overlaps(a,b);

// Conflict detection is about a logical work item. It neither narrows nor
// expands host file leases, and it never claims to merge the underlying data.
export function lockOwner(t:TeamState,u:WorkUnit,exclude?:number){
  return t.jobs.find(j=>j.id!==exclude&&(j.state==="running"||j.state==="review")&&changing(j.unit,u));
}
export function initialCheck(t:TeamState|null,rows:{unit?:WorkUnit}[]){
  const earlier:WorkUnit[]=[];
  for(const {unit} of rows){
    if(!unit)continue;
    if(!t)throw Error("WORK_TEAM: 只有活动团队支持成果分工。");
    if(unit.base!==undefined&&unit.base!==baseVersion(t.receipts,unit))
      throw Error("WORK_BASE: 成果基线已有变化，先核对最新交付。");
    if(lockOwner(t,unit)||earlier.some(prev=>changing(prev,unit))||t.nativePending?.some(p=>changing(p.unit,unit)))
      throw Error("WORK_CONFLICT: 同一对象的相同部分已有修改。按实际范围拆分，或在原任务交付后安排下一步。");
    earlier.push(unit);
  }
}
export function workInstruction(t:TeamState,j:TeamJob){
  return instruction(t.brief,j.unit,j.baseVersion);
}
export function reviewReason(t:TeamState,j:TeamJob){
  if(!j.unit)return;
  if(briefChanged(t.brief,j))return "任务书已更新，按当前版复核";
  if(j.baseVersion!==baseVersion(t.receipts,j.unit))return "对象基线已变化，核对最新版本";
  return deliveryIssue(j.unit,j.receipt)??
    (reviewFor(j.unit)==="user"?"待用户确认":reviewFor(j.unit)==="coordinator"?"待协调者复核":undefined);
}
export function recordReceipt(t:TeamState,j:TeamJob,source:Receipt["source"],decision:Receipt["decision"],evidence?:string){
  if(!j.unit||!j.receipt||!j.reply)throw Error("WORK_EVIDENCE: 缺少任务、回帖或交付依据。");
  const issue=deliveryIssue(j.unit,j.receipt);
  if(issue)throw Error("WORK_EVIDENCE: "+issue);
  if(t.receipts?.some(r=>r.job===j.id))throw Error("WORK_DUPLICATE: 本任务已有交付。");
  (t.receipts??=[]).push({job:j.id,owner:j.owner,unit:j.unit,brief:decision==="report"?(j.briefVersion??0):(t.brief?.version??0),receipt:j.receipt,
    source,decision,evidence,reply:j.reply,at:Date.now()});
  delete j.issue;
}
export function projectView(t:TeamState){
  if(!t.brief&&!t.receipts?.length&&!t.jobs.some(j=>j.unit)&&!t.nativePending?.some(p=>p.unit))return;
  const areas=[...new Set([...(t.brief?.areas??[]),...t.jobs.filter(openJob).flatMap(j=>j.unit?[guide(j.unit.area).id]:[]),
    ...(t.nativePending??[]).flatMap(p=>p.unit?[guide(p.unit.area).id]:[])])];
  if(!areas.length&&t.receipts?.length)areas.push(guide(t.receipts.at(-1)!.unit.area).id);
  return {brief:t.brief,areas:areas.map(n=>({id:n,label:guide(n).label})),delivered:t.receipts?.length??0,
    review:t.jobs.filter(j=>j.state==="review"&&j.unit).length,recent:t.receipts?.slice(-6)??[]};
}
export function memberWork(t:TeamState,m:MemberRecord){
  const jobs=t.jobs.filter(j=>j.owner===m.instanceId&&openJob(j));
  const current=jobs.find(j=>j.state==="running")??jobs.find(j=>j.state==="review")??jobs[0];
  const next=jobs.find(j=>j.state==="queued");
  const last=t.receipts?.findLast(r=>r.owner===m.instanceId);
  if(!t.brief&&!current?.unit&&!last)return;
  const unit=current?.unit;
  const active=m.runState==="working"||m.activeTurnId;
  const native=t.nativeWorkers?.[m.instanceId];
  const lock=unit?lockOwner(t,unit,current?.id):undefined;
  const waiting=next?.after.map(id=>"T"+id).join("、");
  const stage=t.closedAt?"已归档":m.lastErrorCode==="teamInterrupted"?"重载待核对":m.lastErrorCode?"受阻":
    t.paused&&!active?"已暂停":active?"工作中":current?.state==="review"||native?.waitingForReport?"交付待验":
    current?.state==="running"&&native?"待主会话转达":waiting?"等待依赖":lock?"等待同一部分":
    current?"已安排":m.runState==="stopped"?"离线":"待命";
  const reason=t.closedAt?"历史只读":m.lastErrorCode==="teamInterrupted"?"需要核实现有成果，未重派":
    m.lastErrorCode?"保留原线程，等待排障":t.paused?(active?"当前任务继续，后续已暂停":"用户允许恢复后只续缺口"):
    current?.issue||(active&&current?.unit&&briefChanged(t.brief,current)?"要求已更新，交付后需复核":!active&&waiting?"等待 "+waiting+" 交付":!active&&lock?"等待 T"+lock.id+" 释放修改范围":
    !active&&current?.state==="running"&&native?"等待主会话向原路径交接":
    !active&&native?.waitingForReport?"未收到可核实的公开回执":
    !active&&current?.state==="review"?"请先核对交付与当前要求":
    !current&&!active?(last?"已交付，暂无下一项":"暂无待办"):undefined);
  const study=current?unit:last?.unit;
  return {stage,reason,unit,academic_stage:study?academicTrack(study)?.label:undefined,brief_version:current?.briefVersion,base:current?.baseVersion,job:current?.id,
    next:next?{job:next.id,summary:next.summary||next.text.slice(0,52),after:next.after}:undefined,
    proof:unit?fieldsFor(unit):undefined,review_by:unit?reviewFor(unit):undefined,report:current?.receipt,last};
}

// This view never writes, resumes or sends messages. Full receipts remain
// addressable after terminal jobs roll out of the short queue history.
export function handover(t:TeamState,roster:MemberRecord[],head:number,offset=0){
  const receipts=t.receipts??[],workers=roster.filter(m=>m.role==="worker"&&m.isCurrentAlias&&m.phase==="RUNNING");
  const records=receipts.slice().reverse().slice(offset,offset+25);
  return {revision:t.revision,head_seq:head,paused:t.paused,read_only:true,brief:t.brief,
    history_total:receipts.length,history:records,next_offset:offset+records.length<receipts.length?offset+records.length:undefined,
    workers:workers.map(m=>({name:m.logicalName,instance_id:m.instanceId,thread_id:m.threadId,
      confirmed_seq:receipts.findLast(r=>r.owner===m.instanceId)?.reply,last_post_seq:m.lastPostSeq,last_delivered_seq:m.lastDeliveredSeq,error:m.lastErrorCode,
      status:memberWork(t,m),mode:t.nativeWorkers?.[m.instanceId]?"native":"independent"})),
    registered:(t.nativePending??[]).map(p=>({name:p.name,task_name:p.task,unit:p.unit})),
    remaining:t.jobs.filter(openJob).map(j=>({job:j.id,owner:j.owner,state:j.state,after:j.after,summary:j.summary||j.text.slice(0,80),
      unit:j.unit,reply:j.reply,issue:j.issue,sequence:j.seq,removed_dependencies:j.removed_dependencies})),
    next_step:"先比对实际成果、已交付和仍待补的部分。受阻项不要重试。已由协调者补完的工作须按依据核销，用户明确同意后才恢复其余分工。"};
}
