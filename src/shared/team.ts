// Assignments are bound to instance IDs, never to reusable display aliases.
export interface TeamJob {
  id: number;
  owner: string;
  text: string;
  after: number[];
  sources?: number[];
  state: "queued" | "running" | "review" | "done" | "cancelled";
  seq?: number;
  reply?: number;
}

export interface TeamState {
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
  revision: 1, startedAt: Date.now(), paused: false, groups: [], names: {}, roles: {},
  jobs: [], nextId: 1, completed: 0
});
