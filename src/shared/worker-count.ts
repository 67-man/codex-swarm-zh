import type {MemberRecord} from "./contracts.js";

// Count retained workers in this room, including idle ones. This says nothing
// about how many model requests are currently in flight.
export const WORKER_WARNING_THRESHOLD=3;
export function workerCount(roster:ReadonlyArray<Pick<MemberRecord,"role"|"phase"|"isCurrentAlias">>,joining=0) {
  const worker_count=roster.filter(m=>m.role==="worker"&&m.phase==="RUNNING"&&m.isCurrentAlias).length+joining;
  if(worker_count<=WORKER_WARNING_THRESHOLD)return {worker_count};
  const warning=(joining?"加入后将有 ":"已有 ")+worker_count+" 名 worker，并行工作可能加快额度消耗。";
  return {worker_count,warning};
}
