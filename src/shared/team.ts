import {z} from "zod/v4";

// Creative decisions belong to the coordinator. The store only validates and persists them.
export const teamName=z.string().trim().min(1).max(36).regex(/^[^\p{Cc}\p{Cf}]+$/u);
export const groupName=z.string().trim().min(1).max(24).regex(/^[^@#\r\n\t]+$/);
export const groupLabel=z.string().trim().max(16).regex(/^[^\p{Cc}\p{Cf}]*$/u);
export type TeamIdentity = {name:string;groupLabel?:string};

// Assignments are bound to instance IDs, never to reusable display aliases.
export interface TeamJob {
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

export const newTeam = (identity:TeamIdentity): TeamState => ({
  teamName:teamName.parse(identity.name), groupLabel:groupLabel.parse(identity.groupLabel??""),
  revision: 1, startedAt: Date.now(), paused: false, groups: [], names: {}, roles: {},
  jobs: [], nextId: 1, completed: 0
});
