import {randomInt} from "node:crypto";
// Pick once per team, independently of the project and its changing goal.
const adjectives=["Amber","Silver","Golden","Blue","Coral","Violet","Indigo","Jade","Arctic","Quiet","Bright","Wild","Red","Copper","Cobalt","Swift"];
const nouns=["Falcons","Otters","Bees","Sparrows","Lynx","Owls","Finches","Foxes","Wolves","Orcas","Ravens","Swifts","Robins","Oaks","Pines","Comets"];
export function randomTeamName(){
  return adjectives[randomInt(adjectives.length)]+" "+nouns[randomInt(nouns.length)];
}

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

export const newTeam = (): TeamState => ({
  teamName:randomTeamName(),
  revision: 1, startedAt: Date.now(), paused: false, groups: [], names: {}, roles: {},
  jobs: [], nextId: 1, completed: 0
});
