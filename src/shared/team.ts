import {z} from "zod/v4";
import type {Brief,NextWork,Receipt,WorkRecord} from "./work.js";

// Creative decisions belong to the coordinator. The store only validates and persists them.
export const teamName=z.string().trim().min(1).max(36).regex(/^[^\p{Cc}\p{Cf}]+$/u);
export const groupName=z.string().trim().min(1).max(24).regex(/^[^@#\r\n\t]+$/);
export const memberPosition=z.string().trim().min(1).max(32).regex(/^[^@#\p{Cc}\p{Cf}]+$/u);
export const groupLabel=z.string().trim().max(16).regex(/^[^\p{Cc}\p{Cf}]*$/u);
export const workerMode=z.enum(["native","independent"]);
export type WorkerMode=z.infer<typeof workerMode>;
export type TeamIdentity = {name:string;groupLabel?:string;workerMode?:WorkerMode;brief?:Brief};
export type NativePlan=WorkRecord & {
  task:string; name:string; key:string; group:string|null; position?:string; brief:string; summary?:string;
  model?:string; effort?:import("./contracts.js").EffortLevel; verifier?:boolean;
  next?:NextWork[]; created:number; owned:string[];
};
export type NativeWorker={
  task:string; path:string; hostName?:string; brief:number; lastTurn?:string; waitingForReport?:boolean;
  confirmedEffort?:import("./contracts.js").EffortLevel;
};
// Legacy teams retain their transport. New teams select native agents explicitly
// at creation, irrespective of whether the host has enabled native tools.
export const modeOf=(s:TeamState)=>s.workerMode??"independent";

// Assignments are bound to instance IDs, never to reusable display aliases.
export interface TeamJob extends WorkRecord {
  id: number;
  owner: string;
  text: string;
  summary?: string;
  batch?:number;
  initial?:boolean;
  checkOnDelivery?:boolean;
  // 'after' is consumed as the queue progresses. Preserve the original
  // predecessor identities and evidence for the live handoff diagram.
  predecessors?: Array<{id:number;owner:string;reply?:number}>;
  after: number[];
  sources?: number[];
  removed_dependencies?:number[];
  state: "queued" | "running" | "review" | "done" | "cancelled";
  seq?: number;
  reply?: number;
}

export interface TeamState {
  brief?:Brief;
  receipts?:Receipt[];
  checkpoint?:{outcome:"complete"|"blocked";evidence:string;head:number;at:number};
  workerMode?:WorkerMode;
  nativePending?:NativePlan[];
  nativeWorkers?:Record<string,NativeWorker>;
  teamName?:string;
  groupLabel?:string;
  positions?:Record<string,string>;
  work?:Record<string,{text:string;turn:string|null;job?:number}>;
  revision: number;
  startedAt: number;
  closedAt?: number;
  paused: boolean;
  groups: Array<{name: string; members: string[]}>;
  names: Record<string, string>;
  roles: Record<string, string>;
  jobs: TeamJob[];
  nextId: number;
  completed: number;
}

// A position is a person's durable job, a group owns a shared result and a
// task describes what the person is doing now. None change the model or permissions.
export function assignmentIdentity(position?:string,groups:string[]=[]){
  return [position&&"岗位 · "+position,groups.length?"所属小组 · "+groups.join("、"):""].filter(Boolean).join("。");
}
export function staffContext(team:TeamState,id:string){
  return assignmentIdentity(team.positions?.[id],team.groups.filter(g=>g.members.includes(id)).map(g=>g.name));
}
export const newTeam = (identity:TeamIdentity): TeamState => ({
  workerMode:identity.workerMode??"native",brief:identity.brief,
  teamName:teamName.parse(identity.name), groupLabel:groupLabel.parse(identity.groupLabel??""),
  revision: 1, startedAt: Date.now(), paused: false, groups: [], names: {}, roles: {},
  jobs: [], nextId: 1, completed: 0
});
