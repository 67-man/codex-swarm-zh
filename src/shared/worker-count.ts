import {CODEX_SWARM_VERSION} from "./constants.js";
import type {MemberRecord} from "./contracts.js";

// Count retained workers in this room, including idle ones. This says nothing
// about how many model requests are currently in flight.
export const WORKER_WARNING_THRESHOLD=3;
// Report the actual loaded executable. A file installed on disk does
// not change an older, still-running server's roster rules.
export const workerPolicy=Object.freeze({
  runtime_version:CODEX_SWARM_VERSION,
  worker_limit:null,
  worker_warning_above:WORKER_WARNING_THRESHOLD
});

// Live lists, team summaries and the concurrency warning share this predicate.
// Historical authors still resolve by instance id in the board transcript.
export function onRoster(m:Pick<MemberRecord,"phase"|"isCurrentAlias">){
  return m.phase==="RUNNING"&&m.isCurrentAlias;
}

export function workerCount(roster:ReadonlyArray<Pick<MemberRecord,"role"|"phase"|"isCurrentAlias">>,joining=0):
  typeof workerPolicy & {worker_count:number;warning?:string} {
  const worker_count=roster.filter(m=>m.role==="worker"&&onRoster(m)).length+joining;
  if(worker_count<=WORKER_WARNING_THRESHOLD)return {...workerPolicy,worker_count};
  const warning=(joining?"加入后将有 ":"已有 ")+worker_count+" 名 worker，并行工作可能加快额度消耗。";
  return {...workerPolicy,worker_count,warning};
}
