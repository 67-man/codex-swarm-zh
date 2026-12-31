import { coordination, guidance } from "./coordination.js";
import { NativeAgents } from "./native-agents.js";
// Codex Swarm ZH · modified by 67-man. See NOTICE and LICENSE.
import {effortValue,panelModels} from "../shared/effort.js";
import { AUTH_NOTICE, authBlocked, authException, authError } from "../shared/worker-auth.js";
import { EventEmitter } from "node:events";
import path from "node:path";
import {
  COORDINATOR_INSTANCE_ID,
  COORDINATOR_WAIT_HEARTBEAT_MS,
  COORDINATOR_WAIT_LEASE_MS,
  INTERRUPT_WAIT_TIMEOUT_MS,
  MAIN_CHANNEL_NAME,
  WAKEUP_DEBOUNCE_MS,
  WAKEUP_MAX_DELAY_MS,
  WORKER_IDLE_EVICT_MS,
  WORKER_IDLE_SCAN_INTERVAL_MS,
  getSwarmPaths
} from "../shared/constants.js";
import type {
  BoardMessageView,
  CallerContext,
  DeliveryMode,
  IAppServerClient,
  IAuthTokenService,
  IDeterministicMonitor,
  ILifecycleManager,
  IMentionRouter,
  IWorkspaceManager,
  MemberRecord,
  MessageKind,
  PostMessageInput,
  PostMessageOutput,
  ProgressReporter,
  ReadBoardInput,
  ReadBoardOutput,
  SwarmRecord,
  SwarmSnapshot,
  SwarmSseEvent,
  SwarmToolInput,
  SwarmToolOutput,
  SwarmWaitInput,
  SwarmWaitOutput
} from "../shared/contracts.js";
import { appendSwarmErrorLog } from "../mcp/tool-dispatch.js";
import { SwarmError } from "../shared/errors.js";
import { canonicalizePath } from "../shared/paths.js";
import { type SwarmStore, toWebMessageView } from "../store/swarm-store.js";
import { readBoard } from "./board-engine.js";
import { RosterManager } from "./roster-manager.js";
import { TurnDriver } from "./turn-driver.js";
import { TeamCoordinator, type TeamInput } from "./team-coordinator.js";
import { WakeupScheduler } from "./wakeup-scheduler.js";
import { WorkerTransport } from "./worker-transport.js";
import { WorkspaceOps } from "./workspace-ops.js";

export { extractPathsFromUnifiedDiff } from "./workspace-ops.js";

function inferMessageKind(explicit: PostMessageInput["kind"], text: string): MessageKind {
  if (explicit) return explicit;
  const trimmed = text.trim();
  if (/^(?:@[A-Za-z0-9_#-]+\s+)*\[done\](?=$|\s|[:.,;!?])/i.test(trimmed)) return "done";
  if (/^(?:@[A-Za-z0-9_#-]+\s+)*\[blocker\](?=$|\s|[:.,;!?])/i.test(trimmed)) return "blocker";
  return "discovery";
}

export interface LifecycleManagerDeps {
  store: SwarmStore;
  appServer: IAppServerClient;
  auth: IAuthTokenService;
  router: IMentionRouter;
  workspaces: IWorkspaceManager;
  getDaemonBaseUrl: () => string;
  onSwarmActivated?: (swarmId: string) => void;
  getOwnedSwarmIds?: () => ReadonlySet<string>;
  swarmHome?: string;
  codexHome?: string;
  defaultModel?: string;
  wakeupDebounceMs?: number;
  wakeupMaxDelayMs?: number;
  idleEvictMs?: number;
  idleScanIntervalMs?: number;
  coordinatorHeartbeatMs?: number;
  coordinatorLeaseMs?: number;
  interruptWaitTimeoutMs?: number;
  transientRetryDelayMs?: number;
  batchTurnStaggerMs?: number;
}

export class LifecycleManager implements ILifecycleManager {
  private readonly store: SwarmStore;
  private readonly auth: IAuthTokenService;
  private readonly router: IMentionRouter;
  private readonly getDaemonBaseUrl: () => string;
  private readonly swarmHome?: string;

  private monitor: IDeterministicMonitor | null = null;
  private readonly sseEmitter = new EventEmitter().setMaxListeners(200);
  private readonly workspaceOps: WorkspaceOps;
  private readonly workerTransport: WorkerTransport;
  private readonly wakeups: WakeupScheduler;
  private readonly turnDriver: TurnDriver;
  private readonly roster: RosterManager;
  public readonly teams: TeamCoordinator;
  public readonly nativeAgents: NativeAgents;
  private readonly idleScanTimer: NodeJS.Timeout;
  private readonly unsubNotifications: () => void;
  private readonly unsubExit: () => void;
  private readonly unsubBlocked: () => void;

  // Local addition: deliver an instruction directly, outside the public board.
  private readonly observed=new Map<string,{model:string;effort:import("../shared/contracts.js").EffortLevel}>();
  private readonly revisions=new Map<string,number>();
  public reportedEffort(id:string|null,model:string){
    const s=id?this.observed.get(id):undefined;
    return s?.model===model?s.effort:null;
  }
  private observe(threadId:string,model:unknown,effort:unknown){
    const level=effortValue(effort);
    if(level&&typeof model==="string")this.observed.set(threadId,{model,effort:level});
    else this.observed.delete(threadId);
  }
  private readWorkerSettings(threadId:string) {
    const m=this.store.findMemberByThreadId(threadId);
    if(!m||m.role!=="worker"||m.phase!=="RUNNING")return;
    const version=(this.revisions.get(threadId)??0)+1;
    this.revisions.set(threadId,version);
    this.observed.delete(threadId);
    void this.directClient.request<{thread?:{id:string;model?:string;reasoningEffort?:string|null}}>("thread/read",{threadId,includeTurns:false}).then(r=>{
      if(this.revisions.get(threadId)===version&&r.thread?.id===threadId)this.observe(threadId,r.thread.model,r.thread.reasoningEffort);
    }).catch(()=>{});
  }
  private readonly directClient: LifecycleManagerDeps["appServer"];
  public async memberModels() {
    // Only list model capabilities. No quota, credentials, or inference.
    return panelModels(this.directClient);
  }
  public async editWorkerProfile(id:string,instance:string,commit:()=>void){
    return this.wakeups.withMemberRpcLock(id,instance,async()=>{commit()});
  }
  private readonly authAttempts = new Set<string>();
  public async resumeAuthenticatedMember(swarmId:string,instanceId:string,threadId:string,briefSeq:number){
    if(this.authAttempts.has(swarmId))throw Error("Another explicit recovery is in progress");
    const swarm=this.store.getSwarm(swarmId);
    const m=this.store.getMemberByInstanceId(swarmId,instanceId);
    if(!swarm||swarm.status!=="ACTIVE"||!m||m.role!=="worker"||!m.isCurrentAlias||
       m.phase!=="RUNNING"||m.threadId!==threadId||!authBlocked(m)||m.activeTurnId||m.runState==="working")
      throw Error("Recovery requires the original paused worker, instance and thread");
    const brief=this.store.getMessagesBySeqs(swarmId,[briefSeq])[0];
    if(!brief||brief.kind!=="brief"||!brief.mentions.some(x=>x.targetInstanceId===m.instanceId))
      throw Error("The original assignment does not match this member");
    if(this.store.listMembers(swarmId,{includeKilled:false}).some(x=>x.role==="worker" && x.activeTurnId && authBlocked(x)))
      throw Error("Confirm completion of the other recovery first");
    this.authAttempts.add(swarmId);
    try{
      this.wakeups.cancel(swarmId,m.instanceId);
      const text="Only confirm recovery. Do not edit files or resume the assignment yet. Do not invoke any tools except read_board and post_message. Read your assignment via read_board({seqs:["+briefSeq+"]}). Reply once via post_message with kind discovery addressed to @coordinator, your own name and the assignment sequence. Await explicit instructions before further work.";
      const out=await this.wakeups.startWorkerTurnWithRecovery({
        swarm,member:m,recoverAuth:true,input:[{type:"text",text,text_elements:[]}]
      });
      if("alreadyBusy" in out)throw Error("Member unavailable, no batch retry");
      const current=this.store.getMemberByInstanceId(swarmId,instanceId);
      if(current?.phase==="RUNNING" && !current.activeTurnId && !this.turnDriver.hasTurnCompleted(out.turn.id)){
         this.emitMemberUpdated(this.store.updateMemberRuntime(swarmId,instanceId,
            {runState:"working",activeTurnId:out.turn.id,idleSinceMs:null}));
      }
      return {instance_id:instanceId,thread_id:threadId,turn_id:out.turn.id,requested:true,verified:false};
    }catch(err){
      if(authException(err))throw authError();
      throw Error("Unable to resume the original worker. Check original home and thread location before any further action.");
    }finally{this.authAttempts.delete(swarmId)}
  }

  public async direct(swarmId:string,name:string,text:string){
    const swarm=this.store.getSwarm(swarmId);
    const m=this.store.resolveMemberRef(swarmId,name);
    if(!swarm||swarm.status!=="ACTIVE"||!m||m.role!=="worker"||m.phase!=="RUNNING"||!m.threadId)throw Error("No live worker by that name.");
    if(this.store.isNative(swarmId,m.instanceId))throw Error("NATIVE_ONLY: 请在主对话使用原生 send_message 或 followup_task，不会创建独立线程。");
    if(authBlocked(m))throw authError();
    if(this.store.teamState(swarmId)?.paused)throw Error("团队已暂停。继续团队后再发送工作指令。");
    const input:[{type:"text",text:string,text_elements:[]}]=[{type:"text",text:"[Direct user instruction. Do not repeat private text on the board.] "+text,text_elements:[]}];
    if(m.activeTurnId){
      await this.directClient.request("turn/steer",{threadId:m.threadId,expectedTurnId:m.activeTurnId,input});
      return {member:name,delivery:"steered"};
    }
    try {
      const out=await this.wakeups.startWorkerTurnWithRecovery({swarm,member:m,input,resumeIfStopped:true});
      if("alreadyBusy" in out)throw Error("Worker became busy; no message sent.");
      const live=this.store.getMemberByInstanceId(swarmId,m.instanceId);
      if(live?.phase==="RUNNING"&&!live.activeTurnId&&!this.turnDriver.hasTurnCompleted(out.turn.id)){
        this.emitMemberUpdated(this.store.updateMemberRuntime(swarmId,m.instanceId,{runState:"working",activeTurnId:out.turn.id,idleSinceMs:null}));
      }
      return {member:name,delivery:"started"};
    } catch (err) {
      if(!authException(err))throw err;
      await this.turnDriver.parkForAuth(m);
      throw authError();
    } finally {
      this.wakeups.signal(swarmId);
    }
  }

  public async finishSwarm(room: string, expectedHead: number): Promise<void> {
    return this.roster.completeSwarm(room, expectedHead);
  }

  public async changeTeam(room:string, input:TeamInput) {
    if(input.action==="checkpoint"&&input.outcome==="complete"&&this.store.listMembers(room,{includeKilled:false})
      .some(m=>m.role==="worker"&&this.turnDriver.hasPendingTurn(room,m.instanceId)))
      throw Error("TEAM_UNFINISHED: 仍有成员的执行结果待确认。");
    if (input.action==="remove") return this.roster.removeTeamWorker(room,input,this.teams);
    if (input.action==="close") return this.roster.closeTeam(room,input,this.teams);
    return this.teams.change(room,input);
  }

  public progress(room:string){
    const team=this.store.teamState(room), r=this.store.getSwarm(room);
    if(!team||!r||r.status!=="ACTIVE"||team.closedAt)return;
    const targets=this.nativeAgents.actions(room).map(a=>(a.arguments as {target:string}).target);
    return coordination(room,r.headSeq,team,this.store.listMembers(room,{includeKilled:false}),this.wakeups,targets,this.store);
  }

  public nextStep(room: string): string {
    if (this.store.getSwarm(room)?.status !== "ACTIVE") return "历史房间只读。";
    const team=this.store.teamState(room);
    if(team?.checkpoint?.outcome==="complete"&&this.progress(room)?.summary.stage==="complete")
      return "已登记本次验收。保留团队待命，不再派工。";
    if(team?.paused)return "团队已暂停，保留原成员。用户要求继续时检查 team_mode 状态再接续。";
    if(team?.nativePending?.length)return "存在未核对的原生子智能体。先核对 list_agents，再用 native_sync 读取实际入队结果。不可重复创建或降级。";
    if(team?.nativeWorkers&&this.nativeAgents.actions(room).length)return "原生成员待接续。用 native_sync 取出 native_actions，主会话向原路径调用 followup_task，再同步。";
    if(team?.nativeWorkers&&this.store.listMembers(room,{includeKilled:false}).some(m=>team.nativeWorkers?.[m.instanceId]?.waitingForReport))
      return "原生工作存在受阻、已中断或缺少有效回执的情况。检查原生线程与看板，未核实前不要宣称完成或重复启动。";
    if(team?.jobs.some(j=>j.state==="review"))return "有待核对项。用 team_mode 的 status 读取任务与回帖，先确认实际进度，再安排复验或返修。";
    const workers = this.store.listMembers(room, {includeKilled: false}).filter(m => m.role === "worker");
    const busy = workers.filter(m => m.runState === "working" || m.activeTurnId || this.wakeups.hasPendingWork(room, m.instanceId));
    const blocked = workers.filter(m => m.lastErrorCode && !busy.includes(m));
    const names = (list: MemberRecord[]) => list.map(m => m.logicalName).join("、");
    const hints: string[] = [];
    if (blocked.length) hints.push(names(blocked) + " 有错误。保留原线程并检查原因，不要盲目重试。");
    const free=workers.filter(m=>!m.lastErrorCode&&!busy.includes(m)&&
      !team?.jobs.some(j=>j.owner===m.instanceId&&j.state!=="cancelled"&&j.state!=="done"));
    if(team&&free.length)hints.push(names(free)+" 可接手后续工作。立即核对该成员最新回帖、剩余目标与验证缺口，有可做项就用 team_mode 的 assign 交回原成员，无须等其他人或用户催促。");
    if (busy.length) hints.push(names(busy) + " 仍在工作或已排队。处理可并行的步骤，再用 swarm_wait 接收结果，不要提前结束本轮。");
    else hints.push(team?"检查团队任务及回帖。有后续工作用 team_mode 的 assign 让原成员接手，按组或个人分配。已验收则留队待命。":
      "检查回帖、产物和总目标。还有缺口就用 post_message 点名原成员修正、复验，无须等用户催促。已验收则待命，不空转。");
    return hints.join("");
  }
  public constructor(deps: LifecycleManagerDeps) {
    this.directClient=deps.appServer;
    this.store = deps.store;
    this.auth = deps.auth;
    this.router = deps.router;
    this.getDaemonBaseUrl = deps.getDaemonBaseUrl;
    this.swarmHome = deps.swarmHome;

    this.workspaceOps = new WorkspaceOps(this.store, deps.workspaces, async (swarmId, text) => {
      await this.postSystemMessage(swarmId, text);
    });
    this.workerTransport = new WorkerTransport(deps.appServer, this.store, (swarm) =>
      this.roster.resolveCoordinatorThreadId(swarm)
    );
    this.wakeups = new WakeupScheduler(
      this.store,
      deps.appServer,
      this.router,
      this.workerTransport,
      (member) => this.emitMemberUpdated(member),
      (swarmId, inWait) => this.monitor?.setCoordinatorWaiting?.(swarmId, inWait),
      deps.wakeupDebounceMs ?? WAKEUP_DEBOUNCE_MS,
      deps.wakeupMaxDelayMs ?? WAKEUP_MAX_DELAY_MS,
      deps.coordinatorHeartbeatMs ?? COORDINATOR_WAIT_HEARTBEAT_MS,
      deps.coordinatorLeaseMs ?? COORDINATOR_WAIT_LEASE_MS,
      {
        postSystemMessage: (swarmId, text) => this.postSystemMessage(swarmId, text),
        hasTurnCompleted: (turnId) => this.turnDriver.hasTurnCompleted(turnId),
        onError: (entry) => {
          if (!this.swarmHome) return;
          appendSwarmErrorLog(
            path.join(getSwarmPaths(this.swarmHome).logsDir, "errors.log"),
            entry
          );
        }
      }
    );
    this.teams = new TeamCoordinator(this.store,this.wakeups,deps.onSwarmActivated);
    this.nativeAgents=new NativeAgents(this.store,deps.appServer,this.teams,this.wakeups);
    this.turnDriver = new TurnDriver({
      onPark: (m,ok,pending)=>this.teams.onPark(m,ok,pending),
      store: this.store,
      appServer: deps.appServer,
      router: this.router,
      workspaceOps: this.workspaceOps,
      wakeups: this.wakeups,
      emitSse: (ev) => this.emitSse(ev),
      emitMemberUpdated: (m) => this.emitMemberUpdated(m),
      postSystemMessage: (swarmId, text) => this.postSystemMessage(swarmId, text),
      getMonitor: () => this.monitor,
      getOwnedSwarmIds: deps.getOwnedSwarmIds,
      idleEvictMs: deps.idleEvictMs ?? WORKER_IDLE_EVICT_MS,
      interruptWaitTimeoutMs: deps.interruptWaitTimeoutMs ?? INTERRUPT_WAIT_TIMEOUT_MS,
      transientRetryDelayMs: deps.transientRetryDelayMs
    });
    this.roster = new RosterManager({
      onRosterChanged: (id,briefs,departments,positions)=>this.teams.syncRoster(id,briefs,departments,positions),
      onFirstAssignments: (id,batch)=>this.teams.startAssignments(id,batch),
      store: this.store,
      appServer: deps.appServer,
      workspaces: deps.workspaces,
      workspaceOps: this.workspaceOps,
      workerTransport: this.workerTransport,
      wakeups: this.wakeups,
      turnDriver: this.turnDriver,
      codexHome: deps.codexHome,
      defaultModelFallback: deps.defaultModel ?? "gpt-5.4",
      batchTurnStaggerMs: deps.batchTurnStaggerMs,
      getBoardUrl: (swarmId) => this.getBoardUrl(swarmId),
      onSwarmActivated: deps.onSwarmActivated,
      emitSse: (ev) => this.emitSse(ev),
      emitMemberUpdated: (m) => this.emitMemberUpdated(m)
    });

    this.unsubNotifications = deps.appServer.onNotification((n) => {
      if(n.method==="thread/settings/updated"){
        const {threadId,threadSettings:s}=n.params;
        if(!s||!this.store.findMemberByThreadId(threadId))return;
        this.revisions.set(threadId,(this.revisions.get(threadId)??0)+1);
        this.observe(threadId,s.model,s.effort);
        return;
      }
      if(n.method==="turn/started")this.readWorkerSettings(n.params.threadId);
      void this.turnDriver.handleNotification(n);
    });
    this.unsubExit = deps.appServer.onUnexpectedExit(() => {
      this.observed.clear();this.revisions.clear();
      this.workerTransport.reset();
      this.turnDriver.handleUnexpectedExit();
    });
    this.unsubBlocked = deps.appServer.onBlockedInteractiveRequest((info) => {
      void this.turnDriver.handleBlockedInteractiveRequest(info);
    });

    const scanMs = deps.idleScanIntervalMs ?? WORKER_IDLE_SCAN_INTERVAL_MS;
    this.idleScanTimer = setInterval(() => {
      void this.turnDriver.evictIdleWorkers();
    }, scanMs);
    this.idleScanTimer.unref();
  }

  public attachMonitor(monitor: IDeterministicMonitor): void {
    this.monitor = monitor;
  }

  public setMonitor(monitor: IDeterministicMonitor): void {
    this.attachMonitor(monitor);
  }

  public getBoardUrl(swarmId: string): string {
    const base = this.getDaemonBaseUrl();
    if (!base) return "";
    return `${base}/board?swarm=${encodeURIComponent(swarmId)}&token=${encodeURIComponent(this.auth.getUiToken())}`;
  }

  public onSseEvent(listener: (event: SwarmSseEvent) => void): () => void {
    this.sseEmitter.on("sse", listener);
    return () => { this.sseEmitter.off("sse", listener); };
  }

  public async shutdown(): Promise<void> {
    this.turnDriver.close();
    clearInterval(this.idleScanTimer);
    this.wakeups.close();
    this.unsubNotifications();
    this.unsubExit();
    this.unsubBlocked();
  }

  public listSwarms(includeArchived = false): SwarmRecord[] {
    return this.store.listSwarms(includeArchived);
  }

  public getFullBrief(swarmId: string, seq: number): string | null {
    return this.store.getFullBrief(swarmId, seq);
  }

  public getAllowedRootsForSwarm(swarmId: string): string[] {
    const swarm = this.store.getSwarm(swarmId);
    if (!swarm) return [];
    const paths = getSwarmPaths(this.swarmHome);
    const roots = new Set<string>([
      canonicalizePath(swarm.cwd),
      path.join(paths.swarmsDir, swarmId),
      path.join(paths.worktreesDir, swarmId),
      path.join(paths.clonesDir, swarmId)
    ]);
    if (swarm.repoRoot) roots.add(canonicalizePath(swarm.repoRoot));
    for (const m of this.store.listMembers(swarmId, { includeKilled: true })) {
      roots.add(canonicalizePath(m.workspacePath));
    }
    return Array.from(roots);
  }

  public getSwarmSnapshot(swarmId: string): SwarmSnapshot {
    const swarm = this.store.getSwarm(swarmId);
    if (!swarm) throw new SwarmError("MEMBER_NOT_FOUND", `Swarm "${swarmId}" does not exist.`, { swarmId });
    const status = this.roster.buildSwarmStatusOutput(swarm, true, true);
    const completedMembers = this.store.listCompletedMemberDoneSeqs(swarmId);
    for (const member of status.members) {
      if (completedMembers[member.name] !== undefined) {
        member.last_done_seq = completedMembers[member.name]!;
      }
    }
    const recentRecords = this.store.queryMessages({
      swarmId,
      limit: 100,
      channel: "*",
      includeBriefBodies: false
    });
    const hasMoreMessages =
      recentRecords.length > 0 &&
      this.store.listMessagesBefore(swarmId, recentRecords[0]!.seq, 1).length > 0;
    const latestTurnDiffs = this.workspaceOps.getLatestDiffsForSwarm(swarmId);
    return {
      swarm,
      status,
      recentMessages: recentRecords.map(toWebMessageView),
      plan: swarm.plan,
      swarmStatus: swarm.status,
      cwd: swarm.cwd,
      hasMoreMessages,
      latestTurnDiffs,
      completedMembers
    };
  }

  public listMessagesBefore(swarmId: string, beforeSeq: number, limit: number): BoardMessageView[] {
    const swarm = this.store.getSwarm(swarmId);
    if (!swarm) throw new SwarmError("MEMBER_NOT_FOUND", `Swarm "${swarmId}" does not exist.`, { swarmId });
    return this.store.listMessagesBefore(swarmId, beforeSeq, limit).map(toWebMessageView);
  }

  public async postSystemMessage(
    swarmId: string,
    text: string,
    channel: string = MAIN_CHANNEL_NAME
  ): Promise<PostMessageOutput> {
    const swarm = this.store.getSwarm(swarmId);
    if (!swarm) throw new SwarmError("MEMBER_NOT_FOUND", `Swarm "${swarmId}" does not exist.`, { swarmId });
    const recipients = this.router.resolveRecipients({ swarmId, senderInstanceId: "system", channel, text });
    const record = this.store.appendMessage({
      swarmId,
      channelName: channel,
      senderInstanceId: "system",
      senderName: "monitor",
      kind: inferMessageKind(undefined, text),
      text,
      mentions: recipients.map((r) => ({ targetInstanceId: r.member.instanceId, mentionToken: r.mentionToken }))
    });
    this.emitSse({ type: "message_posted", swarmId, message: toWebMessageView(record) });
    return this.turnDriver.dispatchToRecipients(swarm, record, recipients, "queue");
  }

  public async handleSwarmTool(caller: CallerContext, input: SwarmToolInput): Promise<SwarmToolOutput> {
    let result: SwarmToolOutput;
    switch (input.action) {
      case "status": {
        const status=await this.roster.handleStatus(caller);
        for(const m of status.members)m.reported_effort=this.reportedEffort(m.thread_id??null,m.model);
        if (caller.role === "coordinator" && status.swarm_id) status.next_step = this.nextStep(status.swarm_id);
        result=status;break;
      }
      case "models": result = await this.roster.handleModels(caller, input.all ?? false); break;
      case "title":
        result = await this.roster.handleTitle(caller, input);
        if(input.plan?.tasks) this.teams.updateDuties(result.swarm_id,input.plan.tasks);
        break;
      case "channel": result = await this.roster.handleChannel(caller, input); break;
      case "add": {
        const added=await this.roster.handleAdd(caller,input);
        if(caller.role==="coordinator"){
          added.next_step=this.nextStep(added.swarm_id);
          const stage=this.progress(added.swarm_id);
          if(stage)Object.assign(added,{coordination:stage.summary,next_step:guidance(stage)});
        }
        result=added;break;
      }
      case "model": result = await this.roster.handleModel(caller, input); break;
      case "kill": {
        const room=caller.swarmId,team=room&&this.store.teamState(room);
        if(!room||!team){result=await this.roster.handleKill(caller,input);break}
        if(caller.role!=="coordinator"||!this.store.ownsTeam(room,caller.bridgeSessionId)||
          !input.name||input.names||input.cascade||input.force||input.all_workers||input.all)
          throw Error("TEAM_MEMBER: 只能由当前主会话点名移出一人。");
        const change:TeamInput={action:"remove",room,member:input.name,revision:team.revision};
        const m=this.teams.removalTarget(room,change);
        await this.changeTeam(room,{...change,instance_id:m.instanceId});
        result={status:"killed",killed:[{name:m.logicalName,instance_id:m.instanceId,
          archive_ref:m.archiveRef,workspace_removed:false}]};
        break;
      }
      case "merge": result = await this.roster.handleMerge(caller, input); break;
      default: {
        const exhaustive: never = input.action;
        throw new SwarmError("INVALID_NAME", `Unknown swarm action: ${String(exhaustive)}`);
      }
    }
    if (caller.role === "coordinator") {
      const swarmId = "swarm_id" in result ? result.swarm_id : caller.swarmId;
      if (swarmId) {
        this.monitor?.recordCoordinatorActivity?.(swarmId);
      } else {
        const active = await this.roster.resolveCallerContext(caller, { createIfMissing: false });
        if (active.swarm) this.monitor?.recordCoordinatorActivity?.(active.swarm.swarmId);
      }
    }
    return result;
  }

  public async handlePostMessage(caller: CallerContext, input: PostMessageInput): Promise<PostMessageOutput> {
    const trimmedText = input.text?.trim();
    if (!trimmedText) throw new SwarmError("INVALID_NAME", "post_message text must be non-empty.");
    const kind = inferMessageKind(input.kind, trimmedText);
    let resolved = await this.roster.resolveCallerContext(caller, { createIfMissing: false });
    if (!resolved.swarm || resolved.swarm.status !== "ACTIVE") {
      if (!resolved.swarm && caller.role === "coordinator" && kind === "contract" && !caller.swarmId) {
        resolved = await this.roster.resolveCallerContext(caller, { createIfMissing: true });
      } else {
        throw new SwarmError(
          "MEMBER_NOT_FOUND",
          'No active swarm exists for post_message (the previous swarm may already be COMPLETED). Start a swarm with swarm{action:"title"} or swarm{action:"add"} first.'
        );
      }
    }
    const swarm = resolved.swarm!;
    const defaultChannel =
      resolved.actorMember?.role === "worker"
        ? (resolved.actorMember.channels.find((c) => c !== MAIN_CHANNEL_NAME) ?? MAIN_CHANNEL_NAME)
        : MAIN_CHANNEL_NAME;
    const channelName = input.channel?.trim() || defaultChannel;
    const delivery: DeliveryMode = input.delivery ?? "queue";

    const recipients = this.router.resolveRecipients({
      swarmId: swarm.swarmId,
      senderInstanceId: resolved.actorInstanceId,
      channel: channelName,
      text: trimmedText
    });

    if ((delivery === "steer" || delivery === "interrupt") && caller.role === "worker") {
      for (const r of recipients) {
        if (!this.store.isAncestorOf(swarm.swarmId, caller.instanceId, r.member.instanceId)) {
          throw new SwarmError(
            "PERMISSION_DENIED",
            `Worker "${caller.logicalName}" may only steer or interrupt its own helper descendants (rejected target: "${r.member.logicalName}").`,
            { target: r.member.instanceId }
          );
        }
      }
    }

    const record = this.store.appendMessage({
      swarmId: swarm.swarmId,
      channelName,
      senderInstanceId: resolved.actorInstanceId,
      senderName: resolved.actorName,
      kind,
      text: trimmedText,
      artifacts: input.artifacts ?? [],
      deliveryMode: delivery,
      mentions: recipients.map((r) => ({ targetInstanceId: r.member.instanceId, mentionToken: r.mentionToken }))
    });

    if (caller.role === "coordinator") {
      this.monitor?.recordCoordinatorActivity?.(swarm.swarmId);
    }

    this.store.resolveMonitorAlertsOnPost(swarm.swarmId, resolved.actorInstanceId);
    this.emitSse({ type: "message_posted", swarmId: swarm.swarmId, message: toWebMessageView(record) });
    const postResult = await this.turnDriver.dispatchToRecipients(swarm, record, recipients, delivery);
    if (caller.role === "coordinator" && kind === "done") {
      return {...postResult, next_step: "已登记本次交付，房间保持活动。" + this.nextStep(swarm.swarmId)};
    }
    if (caller.role === "worker") {
      const unreadMentions = this.wakeups.collectUnreadMentionsForWorker(
        swarm.swarmId,
        caller.instanceId,
        record.seq
      );
      if (unreadMentions.length) return {...postResult, unread_mentions: unreadMentions};
    }
    return postResult;
  }

  public async handleReadBoard(caller: CallerContext, input: ReadBoardInput): Promise<ReadBoardOutput> {
    const resolved = await this.roster.resolveCallerContext(caller, { createIfMissing: false });
    const output=await readBoard(this.store, this.router, caller, input, resolved, (swarm) =>
      this.roster.buildSwarmStatusOutput(swarm, true)
    );
    if(caller.role==="coordinator"&&resolved.swarm)output.next_step=this.nextStep(resolved.swarm.swarmId);
    return output;
  }

  public async handleSwarmWait(
    caller: CallerContext,
    input: SwarmWaitInput,
    onProgress?: ProgressReporter,
    signal?: AbortSignal
  ): Promise<SwarmWaitOutput> {
    const resolved = await this.roster.resolveCallerContext(caller, { createIfMissing: false });
    const room=resolved.swarm?.swarmId;
    const live=room&&caller.role==="coordinator"&&this.store.ownsTeam(room,caller.bridgeSessionId)
      &&caller.codexThreadId&&caller.codexThreadId===resolved.swarm?.coordinatorThreadId
      ? {room,parent:caller.codexThreadId,bridge:caller.bridgeSessionId,project:resolved.swarm.cwd} : undefined;
    const watch=live?{
      read:()=>this.store.ownsTeam(live.room,live.bridge)?this.progress(live.room):undefined,
      refresh:()=>this.nativeAgents.needsSync(live.room)?this.nativeAgents.sync(live,true,true):undefined
    }:undefined;
    const output = await this.wakeups.wait(caller, input, resolved, onProgress, signal, watch);
    if (caller.role === "coordinator" && output.status !== "parked" && resolved.swarm) {
      const p=watch?.read();
      if(p){
        const failed="native_sync_issue" in output;
        return {...output,coordination:p.summary,
          native_actions:failed?[]:this.nativeAgents.actions(resolved.swarm.swarmId),
          next_step:failed?"原生状态暂时无法确认。先核对 native_sync，保留原成员，不要重复交接。":guidance(p)};
      }
      output.next_step = this.nextStep(resolved.swarm.swarmId);
    }
    return output;
  }

  public async cleanSwarm(swarmId: string, force = false): Promise<{ deletedThreads: number; swarmId: string }> {
    return this.roster.cleanSwarm(swarmId, force);
  }

  private emitMemberUpdated(member: MemberRecord): void {
    if (member.role==="worker" && member.lastErrorCode && !member.activeTurnId && member.runState!=="working")
      this.teams.onPark(member,false,false);
    this.emitSse({
      type: "member_updated",
      swarmId: member.swarmId,
      member: this.roster.toMemberStatusView(member, true, true)
    });
  }

  private emitSse(event: SwarmSseEvent): void {
    this.sseEmitter.emit("sse", event);
  }
}
