// Codex Swarm ZH · modified by 67-man. See NOTICE and LICENSE.
import { AUTH_CODE, AUTH_NOTICE, authBlocked, authException, authStop, authError } from "../shared/worker-auth.js";
import { EventEmitter } from "node:events";
import type {Coordination} from "./coordination.js";
import {instruction} from "../shared/work.js";
import { COORDINATOR_INSTANCE_ID, COORDINATOR_LOGICAL_NAME } from "../shared/constants.js";
import type {
  BoardMessageRecord,
  CallerContext,
  IAppServerClient,
  IMentionRouter,
  MemberRecord,
  MessageArtifact,
  PostMessageUnreadMentionView,
  ProgressReporter,
  SwarmRecord,
  SwarmWaitInput,
  SwarmWaitOutput
} from "../shared/contracts.js";
import { type SwarmStore, toBoardMessageView } from "../store/swarm-store.js";
import type { WorkerTransport } from "./worker-transport.js";

interface PendingWakeTimer {
  firstScheduledAtMs: number;
  timer: NodeJS.Timeout;
}

function hasUrgentCoordinatorMessage(messages: readonly BoardMessageRecord[]): boolean {
  return messages.some(
    (m) =>
      m.kind === "blocker" ||
      m.kind === "question" ||
      m.senderInstanceId === "user" ||
      m.senderInstanceId === "system"
  );
}

function isBriefAddressedTo(
  message: BoardMessageRecord,
  recipientInstanceId: string,
  recipientName: string
): boolean {
  if (message.kind !== "brief") return false;
  const headerMatch = /^\[brief -> @([^\s|]+)\s*\|/.exec(message.bodyText);
  if (headerMatch) {
    if (headerMatch[1].toLowerCase() !== recipientName.toLowerCase()) {
      return false;
    }
    return (
      message.mentions.length === 0 ||
      message.mentions.some((mt) => mt.targetInstanceId === recipientInstanceId)
    );
  }
  return message.mentions.some((mt) => mt.targetInstanceId === recipientInstanceId);
}

const WAKEUP_INLINE_MAX_CHARS = 2048;
const WAKEUP_PREVIEW_MAX_CHARS = 100;
const WAKEUP_MAX_IMPORTANT_CONTEXT_LINES = 8;

const IMPORTANT_UNRELATED_KINDS = new Set(["contract", "decision", "blocker"]);

export interface WakeupSchedulerOptions {
  postSystemMessage?: (swarmId: string, text: string) => Promise<unknown>;
  onError?: (entry: Record<string, unknown>) => void;
  hasTurnCompleted?: (turnId: string) => boolean;
  activeWriterBackoffMs?: number;
}

function isThreadNotFoundError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /thread not found|no rollout found/i.test(msg);
}

function isActiveWriterError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /already has an active writer/i.test(msg);
}

function formatArtifactsSuffix(artifacts: readonly MessageArtifact[]): string {
  if (!artifacts || artifacts.length === 0) return "";
  const parts = artifacts
    .slice(0, 8)
    .map((a) => {
      const target = a.path ?? a.commit ?? a.summary ?? "";
      return target ? `${a.kind}:${target}` : a.kind;
    });
  const suffix = artifacts.length > 8 ? `, +${artifacts.length - 8} more` : "";
  return ` [artifacts: ${parts.join(", ")}${suffix}]`;
}

function formatCompactIndexLine(
  m: BoardMessageRecord,
  sourceText: string,
  charCount = sourceText.length
): string {
  const singleLine = sourceText.replace(/\s+/g, " ").trim();
  const preview =
    singleLine.length > WAKEUP_PREVIEW_MAX_CHARS
      ? `${singleLine.slice(0, WAKEUP_PREVIEW_MAX_CHARS)}...`
      : singleLine;
  return `#${m.seq} [${m.channel}] (${m.kind}) ${m.senderName} — ${charCount}c: ${preview}; call read_board{seqs:[${m.seq}]}.`;
}

function formatWakeupPrompt(
  recipientInstanceId: string,
  recipientName: string,
  parentName: string,
  sinceCursor: number,
  pendingMessages: readonly BoardMessageRecord[],
  otherUnreadMessages: readonly BoardMessageRecord[],
  fullBriefLookup: (seq: number) => string | null
): string {
  const importantContext: BoardMessageRecord[] = [];
  const collapsedContext: BoardMessageRecord[] = [];
  for (const m of otherUnreadMessages) {
    if (IMPORTANT_UNRELATED_KINDS.has(m.kind)) {
      importantContext.push(m);
    } else {
      collapsedContext.push(m);
    }
  }
  const keptImportant = importantContext.slice(-WAKEUP_MAX_IMPORTANT_CONTEXT_LINES);
  const droppedImportant = importantContext.slice(
    0,
    Math.max(0, importantContext.length - keptImportant.length)
  );
  const allCollapsed = [...droppedImportant, ...collapsedContext].sort((a, b) => a.seq - b.seq);

  const surfaced = [...pendingMessages, ...keptImportant].sort((a, b) => a.seq - b.seq);
  const totalUnread = pendingMessages.length + otherUnreadMessages.length;
  const lines: string[] = [
    `[swarm wakeup for @${recipientName} — ${pendingMessages.length} direct / ${totalUnread} total unread]`
  ];

  for (const m of surfaced) {
    if (m.kind === "brief") {
      if (isBriefAddressedTo(m, recipientInstanceId, recipientName)) {
        const full = fullBriefLookup(m.seq) ?? m.bodyText;
        lines.push(
          full.length <= WAKEUP_INLINE_MAX_CHARS
            ? `#${m.seq} [${m.channel}] (${m.kind}) ${m.senderName}: ${full}${formatArtifactsSuffix(m.artifacts)}`
            : formatCompactIndexLine(m, full, full.length)
        );
      } else {
        lines.push(formatCompactIndexLine(m, m.bodyText, m.briefCharCount ?? m.bodyText.length));
      }
      continue;
    }
    const isDirectMention = m.mentions.some((mt) => mt.targetInstanceId === recipientInstanceId);
    if (isDirectMention && m.bodyText.length <= WAKEUP_INLINE_MAX_CHARS) {
      lines.push(
        `#${m.seq} [${m.channel}] (${m.kind}) ${m.senderName}: ${m.bodyText}${formatArtifactsSuffix(m.artifacts)}`
      );
    } else {
      lines.push(formatCompactIndexLine(m, m.bodyText, m.bodyText.length));
    }
  }

  if (allCollapsed.length > 0) {
    const firstSeq = allCollapsed[0]!.seq;
    const lastSeq = allCollapsed[allCollapsed.length - 1]!.seq;
    const range = firstSeq === lastSeq ? `#${firstSeq}` : `#${firstSeq}..#${lastSeq}`;
    lines.push(
      `[+${allCollapsed.length} other unread board post(s) (${range}); call read_board{since:${sinceCursor}} if needed]`
    );
  }

  lines.push(
    `Resume your original responsibility from the latest evidence. Act on new requests, check the result and hand off to the next acting peer (or @${parentName} [done] ...). Continue any remaining authorized steps now. Do not restart completed work. If a message is purely informational and no work remains, park silently without a courtesy reply.`
  );
  return lines.join("\n\n");
}

export class WakeupScheduler {
  private readonly coordinatorWakeEmitter = new EventEmitter().setMaxListeners(200);
  private readonly wakeupTimers = new Map<string, PendingWakeTimer>();
  private readonly inFlightWakeups = new Set<string>();
  private readonly rescheduleAfterFlight = new Set<string>();
  private readonly steeredSeqs = new Map<string, Set<number>>();
  private readonly turnStartDeliveredSeq = new Map<string, number>();
  // A very fast worker can post and finish before its turn/start RPC resolves.
  // Track what was actually sent without advancing the persisted cursor on an RPC failure.
  private readonly sentThrough = new Map<string, number>();
  public inFlightSeq(room:string, id:string) {
    return this.sentThrough.get(room+":"+id) ?? 0;
  }
  private readonly memberRpcLocks = new Map<string, Promise<void>>();
  private readonly activeWriterRetries = new Map<string, number>();
  private shuttingDown = false;

  public constructor(
    private readonly store: SwarmStore,
    private readonly appServer: IAppServerClient,
    private readonly router: IMentionRouter,
    private readonly workerTransport: WorkerTransport,
    private readonly emitMemberUpdated: (member: MemberRecord) => void,
    private readonly onCoordinatorWait: (swarmId: string, inWait: boolean) => void,
    private readonly wakeupDebounceMs: number,
    private readonly wakeupMaxDelayMs: number,
    private readonly coordinatorHeartbeatMs: number,
    private readonly coordinatorLeaseMs: number,
    private readonly options: WakeupSchedulerOptions = {}
  ) {}

  public markSteeredSeq(swarmId: string, instanceId: string, seq: number): void {
    const key = `${swarmId}:${instanceId}`;
    let set = this.steeredSeqs.get(key);
    if (!set) {
      set = new Set<number>();
      this.steeredSeqs.set(key, set);
    }
    set.add(seq);
  }

  public hasSteeredSeq(swarmId: string, instanceId: string, seq: number): boolean {
    return this.steeredSeqs.get(`${swarmId}:${instanceId}`)?.has(seq) ?? false;
  }

  public pruneSteeredSeqs(swarmId: string, instanceId: string, upToSeq: number): void {
    const key = `${swarmId}:${instanceId}`;
    const set = this.steeredSeqs.get(key);
    if (!set) return;
    for (const seq of set) {
      if (seq <= upToSeq) set.delete(seq);
    }
    if (set.size === 0) this.steeredSeqs.delete(key);
  }

  public getTurnStartDeliveredSeq(swarmId: string, instanceId: string): number | undefined {
    return this.turnStartDeliveredSeq.get(`${swarmId}:${instanceId}`);
  }

  public clearTurnStartDeliveredSeq(swarmId: string, instanceId: string): void {
    this.turnStartDeliveredSeq.delete(`${swarmId}:${instanceId}`);
  }

  public async withMemberRpcLock<T>(
    swarmId: string,
    instanceId: string,
    fn: () => Promise<T>
  ): Promise<T> {
    const key = `${swarmId}:${instanceId}`;
    const prev = this.memberRpcLocks.get(key) ?? Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = prev.catch(() => undefined).then(() => gate);
    this.memberRpcLocks.set(key, tail);
    await prev.catch(() => undefined);
    try {
      return await fn();
    } finally {
      release();
      if (this.memberRpcLocks.get(key) === tail) {
        this.memberRpcLocks.delete(key);
      }
    }
  }

  public async startWorkerTurnWithRecovery(params: {
    swarm: SwarmRecord;
    member: MemberRecord;
    input: Array<{ type: "text"; text: string; text_elements: [] }>;
    resumeIfStopped?: boolean;
    // Set only by an explicit, single-member recovery request from the coordinator.
    recoverAuth?: boolean;
  }): Promise<{ turn: { id: string } } | { alreadyBusy: true }> {
    const { swarm, input, resumeIfStopped = true } = params;
    let member=params.member;
    if(this.store.isNative(swarm.swarmId,member.instanceId))throw Error("NATIVE_ONLY: 原生成员只能由主会话派发。");
    const backoffMs = this.options.activeWriterBackoffMs ?? 250;
    const sleep = (ms: number): Promise<void> =>
      ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve();

    return this.withMemberRpcLock(swarm.swarmId, member.instanceId, async () => {
      const fresh=this.store.getMemberByInstanceId(swarm.swarmId,member.instanceId);
      if(!fresh || fresh.phase!=="RUNNING" || fresh.threadId!==member.threadId || this.shuttingDown ||
         this.store.getSwarm(swarm.swarmId)?.status!=="ACTIVE") return {alreadyBusy:true};
      // A panel edit may have completed while this delivery was queued.
      member=fresh;
      if(authBlocked(fresh) && !params.recoverAuth)throw authError();
      if(params.recoverAuth) {
        if(!authBlocked(fresh)||fresh.activeTurnId||fresh.runState==="working")return {alreadyBusy:true};
        // One attempt on the ORIGINAL thread only. A missing or busy thread is
        // not grounds to create a new one or retry the model request.
        if(fresh.runState==="stopped")await this.workerTransport.resume(swarm,fresh);
        const checked=this.store.getMemberByInstanceId(swarm.swarmId,member.instanceId);
        if(!checked||checked.phase!=="RUNNING"||!authBlocked(checked)||checked.threadId!==fresh.threadId||
           checked.activeTurnId||checked.runState==="working"||this.shuttingDown)return {alreadyBusy:true};
        return this.appServer.request<{turn:{id:string}}>("turn/start",{
          threadId:checked.threadId,model:checked.model,effort:checked.effort??undefined,input
        });
      }
      const startRpc = async (): Promise<{ turn: { id: string } }> =>
        this.appServer.request<{ turn: { id: string } }>("turn/start", {
          threadId: member.threadId!,
          model: member.model,
          effort: member.effort ?? undefined,
          input
        });

      const resumeWithBackoff = async (): Promise<"ok" | "busy"> => {
        try {
          await this.workerTransport.resume(swarm, member);
          return "ok";
        } catch (err) {
          if (!isActiveWriterError(err)) throw err;
          await sleep(backoffMs);
          if (this.shuttingDown) return "busy";
          try {
            await this.workerTransport.resume(swarm, member);
            return "ok";
          } catch (retryErr) {
            if (isActiveWriterError(retryErr)) return "busy";
            throw retryErr;
          }
        }
      };

      if (resumeIfStopped && member.runState === "stopped") {
        const resumed = await resumeWithBackoff();
        if (resumed === "busy") {
          return { alreadyBusy: true };
        }
        const afterResume = this.store.getMemberByInstanceId(swarm.swarmId, member.instanceId);
        if (!afterResume || afterResume.phase !== "RUNNING" || this.shuttingDown) {
          return { alreadyBusy: true };
        }
      }

      try {
        return await startRpc();
      } catch (err) {
        if (isThreadNotFoundError(err)) {
          const resumed = await resumeWithBackoff();
          if (resumed === "busy") {
            return { alreadyBusy: true };
          }
          const afterResume = this.store.getMemberByInstanceId(swarm.swarmId, member.instanceId);
          if (!afterResume || afterResume.phase !== "RUNNING" || this.shuttingDown) {
            return { alreadyBusy: true };
          }
          try {
            return await startRpc();
          } catch (retryErr) {
            if (isActiveWriterError(retryErr)) return { alreadyBusy: true };
            throw retryErr;
          }
        }
        if (isActiveWriterError(err)) {
          await sleep(backoffMs);
          if (this.shuttingDown) return { alreadyBusy: true };
          try {
            return await startRpc();
          } catch (retryErr) {
            if (isActiveWriterError(retryErr)) return { alreadyBusy: true };
            throw retryErr;
          }
        }
        throw err;
      }
    });
  }

  /**
   * Piggyback unread direct @mentions queued while a worker was mid-turn onto its
   * post_message response so it can handle them in-turn instead of triggering an echo wakeup.
   */
  public collectUnreadMentionsForWorker(
    swarmId: string,
    instanceId: string,
    beforeSeq: number
  ): PostMessageUnreadMentionView[] {
    const member = this.store.getMemberByInstanceId(swarmId, instanceId);
    if (!member || member.role !== "worker" || member.phase !== "RUNNING") {
      return [];
    }
    const sinceCursor = Math.max(member.waitSince, member.lastDeliveredSeq, this.inFlightSeq(swarmId,instanceId));
    const rawPending = this.store.getPendingWakeMessages({
      swarmId,
      instanceId,
      role: "worker",
      since: sinceCursor,
      mentionsOnly: true
    });
    const unread = rawPending.filter(
      (m) => m.seq < beforeSeq && !this.hasSteeredSeq(swarmId, instanceId, m.seq)
    );
    if (unread.length === 0) {
      return [];
    }
    const views: PostMessageUnreadMentionView[] = [];
    for (const m of unread) {
      this.markSteeredSeq(swarmId, instanceId, m.seq);
      const sourceText =
        m.kind === "brief" && isBriefAddressedTo(m, instanceId, member.logicalName)
          ? (this.store.getFullBrief(swarmId, m.seq) ?? m.bodyText)
          : m.bodyText;
      views.push({
        seq: m.seq,
        channel: m.channel,
        kind: m.kind,
        sender: m.senderName,
        text:
          sourceText.length <= WAKEUP_INLINE_MAX_CHARS
            ? `${sourceText}${formatArtifactsSuffix(m.artifacts)}`
            : formatCompactIndexLine(m, sourceText, sourceText.length)
      });
    }
    return views;
  }

  public signal(swarmId: string): void {
    this.coordinatorWakeEmitter.emit("wake:" + swarmId);
  }

  public cancel(swarmId: string, instanceId: string): void {
    const key = swarmId + ":" + instanceId;
    const pending = this.wakeupTimers.get(key);
    if (pending) clearTimeout(pending.timer);
    this.wakeupTimers.delete(key);
    this.rescheduleAfterFlight.delete(key);
  }

  public close(): void {
    this.shuttingDown = true;
    for (const { timer } of this.wakeupTimers.values()) clearTimeout(timer);
    this.wakeupTimers.clear();
    this.rescheduleAfterFlight.clear();
    this.steeredSeqs.clear();
    this.turnStartDeliveredSeq.clear();
    this.sentThrough.clear();
    this.activeWriterRetries.clear();
    this.coordinatorWakeEmitter.emit("shutdown");
  }

  public countWorkingWorkers(swarmId: string): number {
    return this.store
      .listMembers(swarmId, { includeKilled: false })
      .filter((m) => m.role === "worker" &&
        (m.runState === "working" || m.activeTurnId !== null || this.hasPendingWork(swarmId, m.instanceId))).length;
  }

  public hasPendingWork(swarmId: string, instanceId: string): boolean {
    const key = swarmId + ":" + instanceId;
    return this.wakeupTimers.has(key) || this.inFlightWakeups.has(key) ||
      this.rescheduleAfterFlight.has(key) || this.memberRpcLocks.has(key);
  }

  private getWorkerRunStates(swarmId: string): {
    workingMembers: string[];
    waitingMembers: string[];
    stoppedMembers: string[];
  } {
    const aliveWorkers = this.store
      .listMembers(swarmId, { includeKilled: false })
      .filter((m) => m.role === "worker");
    return {
      workingMembers: aliveWorkers.filter((m) => m.runState === "working").map((m) => m.logicalName),
      waitingMembers: aliveWorkers.filter((m) => m.runState === "waiting" && !authBlocked(m)).map((m) => m.logicalName),
      stoppedMembers: aliveWorkers.filter((m) => m.runState === "stopped" || (authBlocked(m) && m.runState!=="working")).map((m) => m.logicalName)
    };
  }

  public async wait(
    caller: CallerContext,
    input: SwarmWaitInput,
    resolved: { swarm: SwarmRecord | null; actorMember: MemberRecord | null },
    onProgress?: ProgressReporter,
    abortSignal?: AbortSignal,
    watch?:{read:()=>Coordination|undefined;refresh:()=>Promise<void>|undefined}
  ): Promise<SwarmWaitOutput> {
    const mentionsOnly = input.mentions_only ?? true;
    if (!resolved.swarm) {
      return { status: "woken", head_seq: 0, messages: [] };
    }
    const swarmId = resolved.swarm.swarmId;

    // Track A (Legacy compat if worker invokes swarm_wait): fast-path unread check or immediate park note (no parkArmed state)
    if (caller.role === "worker") {
      const fastMatches = this.store.getPendingWakeMessages({
        swarmId,
        instanceId: caller.instanceId,
        role: "worker",
        since: input.since,
        mentionsOnly
      });
      if (fastMatches.length > 0) {
        const maxSeq = fastMatches[fastMatches.length - 1].seq;
        this.store.updateMemberRuntime(swarmId, caller.instanceId, {
          lastReadSeq: Math.max(resolved.actorMember!.lastReadSeq, maxSeq),
          lastDeliveredSeq: Math.max(resolved.actorMember!.lastDeliveredSeq, maxSeq)
        });
        return {
          status: "woken",
          head_seq: this.store.getSwarm(swarmId)!.headSeq,
          messages: fastMatches.map((m) => toBoardMessageView(m, false))
        };
      }

      const wakeMode = mentionsOnly ? "mentions" : "anything";
      const updated = this.store.updateMemberRuntime(swarmId, caller.instanceId, {
        wakeMode,
        waitSince: input.since,
        lastReadSeq: Math.max(resolved.actorMember!.lastReadSeq, input.since),
        lastDeliveredSeq: Math.max(resolved.actorMember!.lastDeliveredSeq, input.since)
      });
      this.emitMemberUpdated(updated);
      return {
        status: "parked",
        wait_since: input.since,
        wake_mode: wakeMode,
        directive: "Workers park automatically when their turn finishes; end your turn now without further tool calls."
      };
    }

    // Track B: Interactive Coordinator (or User) -> async wait with progress heartbeats
    this.onCoordinatorWait(swarmId, true);
    try {
      const waitUntil = input.wait_until ?? (watch?"progress":"mention");
      const initial=watch?.read();
      let syncIssue:string|undefined;
      let refreshing=false;
      this.store.updateMemberRuntime(swarmId, COORDINATOR_INSTANCE_ID, {
        runState: "waiting",
        wakeMode: mentionsOnly ? "mentions" : "anything",
        waitSince: input.since,
        lastReadSeq: Math.max(resolved.actorMember?.lastReadSeq ?? 0, input.since)
      });

      const checkCoordinatorWake = (): BoardMessageRecord[] =>
        this.store.getPendingWakeMessages({
          swarmId,
          instanceId: COORDINATOR_INSTANCE_ID,
          role: "coordinator",
          since: input.since,
          mentionsOnly
        });

      const shouldResolveCoordinatorWait = (
        matches: readonly BoardMessageRecord[],
        workingCount: number
      ): boolean => {
        if (hasUrgentCoordinatorMessage(matches)) return true;
        if(watch){
          const progress=watch.read();
          if(syncIssue||!progress||progress.summary.stage==="paused")return true;
          if(!refreshing&&(progress.summary.ready_native||progress.summary.unconfirmed_native))return true;
          if(waitUntil==="progress"&&!refreshing&&
            (workingCount===0||progress.deliveries!==initial?.deliveries))return true;
          if(refreshing&&workingCount===0&&!matches.length)return false;
        }
        if (waitUntil !== "all_idle") return matches.length > 0;
        // A worker can park just before the call. A scheduled handoff, on the
        // other hand, must count even before turn/started arrives.
        return workingCount === 0;
      };

      const buildCoordinatorWokenOutput = (matches: readonly BoardMessageRecord[]): SwarmWaitOutput => {
        const states = this.getWorkerRunStates(swarmId);
        const pending = this.store.listMembers(swarmId, { includeKilled: false })
          .filter(m => m.role === "worker" && m.runState !== "working" && this.hasPendingWork(swarmId, m.instanceId))
          .map(m => m.logicalName);
        const currentCoord = this.store.getMemberByInstanceId(swarmId, COORDINATOR_INSTANCE_ID);
        if (matches.length > 0) {
          const maxSeq = matches[matches.length - 1].seq;
          this.store.updateMemberRuntime(swarmId, COORDINATOR_INSTANCE_ID, {
            runState: "working",
            lastReadSeq: Math.max(currentCoord?.lastReadSeq ?? 0, maxSeq),
            lastDeliveredSeq: Math.max(currentCoord?.lastDeliveredSeq ?? 0, maxSeq)
          });
        } else {
          this.store.updateMemberRuntime(swarmId, COORDINATOR_INSTANCE_ID, { runState: "working" });
        }
        const headSeq = this.store.getSwarm(swarmId)?.headSeq ?? input.since;
        const matchSeqs = new Set(matches.map((m) => m.seq));
        const otherUnreadSeqs = this.store
          .queryMessages({
            swarmId,
            since: input.since,
            limit: 200,
            channel: "*",
            includeBriefBodies: false
          })
          .filter(
            (m) =>
              m.seq <= headSeq &&
              m.kind !== "control" &&
              m.senderInstanceId !== COORDINATOR_INSTANCE_ID &&
              !matchSeqs.has(m.seq)
          )
          .map((m) => m.seq);

        return {
          status: "woken",
          ...(syncIssue?{native_sync_issue:syncIssue}:{}),
          head_seq: headSeq,
          messages: matches.map((m) => toBoardMessageView(m, false)),
          working_members: states.workingMembers,
          waiting_members: states.waitingMembers.filter(n => !pending.includes(n)),
          stopped_members: states.stoppedMembers.filter(n => !pending.includes(n)),
          ...(pending.length ? { pending_members: pending } : {}),
          ...(otherUnreadSeqs.length > 0 ? { other_unread_seqs: otherUnreadSeqs } : {})
        };
      };

      // Look for real native results during this bounded wait even when the
      // board is hidden. Never create a native turn, and never leave a poller
      // running between calls. A hung observer cannot extend the wait lease.
      const first=watch&&!abortSignal?.aborted?watch.refresh():undefined;
      refreshing=!!first;
      const immediate = checkCoordinatorWake();
      const initialWorkingCount = this.countWorkingWorkers(swarmId);
      if (shouldResolveCoordinatorWait(immediate, initialWorkingCount)) {
        // Existing urgent mail must not wait behind a slow native status RPC.
        if(first)void first.catch(()=>{});
        return buildCoordinatorWokenOutput(immediate);
      }

      return await new Promise<SwarmWaitOutput>((resolve) => {
        let settled = false;
        let observationTimer:NodeJS.Timeout|undefined;
        const finish = (output: SwarmWaitOutput): void => {
          if (settled) return;
          settled = true;
          if(observationTimer)clearTimeout(observationTimer);
          clearInterval(heartbeatTimer);
          clearTimeout(leaseTimer);
          this.coordinatorWakeEmitter.off(`wake:${swarmId}`, onWakeSignal);
          this.coordinatorWakeEmitter.off("shutdown", onShutdown);
          abortSignal?.removeEventListener("abort", onAbort);
          resolve(output);
        };

        const onWakeSignal = (): void => {
          if(this.store.getSwarm(swarmId)?.status!=="ACTIVE"){onShutdown();return;}
          const workingCount = this.countWorkingWorkers(swarmId);
          const matches = checkCoordinatorWake();
          if (shouldResolveCoordinatorWait(matches, workingCount)) {
            finish(buildCoordinatorWokenOutput(matches));
          }
        };

        const onShutdown = (): void => {
          const states = this.getWorkerRunStates(swarmId);
          finish({
            status: "woken",
            head_seq: this.store.getSwarm(swarmId)?.headSeq ?? input.since,
            messages: [],
            working_members: states.workingMembers,
            waiting_members: states.waitingMembers,
            stopped_members: states.stoppedMembers
          });
        };

        const onAbort = (): void => onShutdown();

        const heartbeatTimer = setInterval(() => {
          const s = this.store.getSwarm(swarmId);
          if (!s||s.status!=="ACTIVE") {
            onShutdown();
            return;
          }
          const workingNames = this.store
            .listMembers(swarmId, { includeKilled: false })
            .filter((m) => m.role === "worker" && m.runState === "working")
            .map((m) => m.logicalName);
          onProgress?.({
            message: `Waiting on swarm "${s.title}" (working: ${
              workingNames.length > 0 ? workingNames.join(", ") : "none"
            } | head: #${s.headSeq})`
          });
        }, this.coordinatorHeartbeatMs);
        heartbeatTimer.unref();

        const leaseTimer = setTimeout(() => {
          const s = this.store.getSwarm(swarmId);
          const workingNames = this.store
            .listMembers(swarmId, { includeKilled: false })
            .filter((m) => m.role === "worker" && m.runState === "working")
            .map((m) => m.logicalName);
          finish({
            status: "lease_renew_needed",
            ...(refreshing?{native_sync_issue:"原生状态同步尚未返回，核实后再交接。"}:{}),
            head_seq: s?.headSeq ?? input.since,
            working_members: workingNames,
            note: workingNames.length
              ? "等待期结束。读取增量并处理可推进的事项，仍有工作时从已读序号继续等待。"
              : "检查状态和增量。成员可能已待命，有未完成的步骤请点名原成员接续，勿空等。"
          });
        }, this.coordinatorLeaseMs);
        leaseTimer.unref();

        let observationDelay=2800;
        const observe=(p:Promise<void>|undefined)=>{
          if(!p||!watch)return;
          refreshing=true;
          void p.catch(()=>{syncIssue="原生状态待核对，不重派。";}).then(()=>{
            refreshing=false;
            if(settled)return;
            onWakeSignal();
            if(!settled){
              observationTimer=setTimeout(()=>{if(!settled)observe(watch.refresh());},observationDelay);
              observationDelay=Math.min(8500,Math.round(observationDelay*1.5));
              observationTimer.unref();
            }
          });
        };
        this.coordinatorWakeEmitter.on(`wake:${swarmId}`, onWakeSignal);
        this.coordinatorWakeEmitter.on("shutdown", onShutdown);
        observe(first);
        if (abortSignal?.aborted) onAbort();
        else abortSignal?.addEventListener("abort", onAbort, { once: true });
      });
    } finally {
      this.onCoordinatorWait(swarmId, false);
      const coordinator = this.store.getMemberByInstanceId(swarmId, COORDINATOR_INSTANCE_ID);
      if (coordinator?.runState === "waiting") {
        this.store.updateMemberRuntime(swarmId, COORDINATOR_INSTANCE_ID, { runState: "working" });
      }
    }
  }

  public schedule(swarmId: string, instanceId: string, overrideDelayMs?: number): void {
    if (this.shuttingDown || this.store.getSwarm(swarmId)?.status !== "ACTIVE") return;
    const state=this.store.teamState(swarmId);
    if (state?.paused || state?.nativeWorkers?.[instanceId]) return;
    if (authBlocked(this.store.getMemberByInstanceId(swarmId,instanceId))) return;
    const key = swarmId+":"+instanceId;
    if (this.inFlightWakeups.has(key)) {
      this.rescheduleAfterFlight.add(key);
      return;
    }
    const now = Date.now();
    const existing = this.wakeupTimers.get(key);
    let firstAt = now;
    if (existing) {
      clearTimeout(existing.timer);
      firstAt = existing.firstScheduledAtMs;
    }
    const elapsed = now - firstAt;
    const delay =
      overrideDelayMs !== undefined
        ? overrideDelayMs
        : Math.max(0, Math.min(this.wakeupDebounceMs, this.wakeupMaxDelayMs - elapsed));

    const timer = setTimeout(() => {
      this.wakeupTimers.delete(key);
      void this.executeWorkerWakeup(swarmId, instanceId);
    }, delay);
    timer.unref();
    this.wakeupTimers.set(key, { firstScheduledAtMs: firstAt, timer });
  }

  private async executeWorkerWakeup(swarmId: string, instanceId: string): Promise<void> {
    if (this.shuttingDown || this.store.teamState(swarmId)?.paused) return;
    const key = `${swarmId}:${instanceId}`;
    if (this.inFlightWakeups.has(key)) {
      this.rescheduleAfterFlight.add(key);
      return;
    }
    this.inFlightWakeups.add(key);
    let failed = false;
    let logicalName = instanceId;

    try {
      const member = this.store.getMemberByInstanceId(swarmId, instanceId);
      if (!member || member.phase !== "RUNNING" || !member.threadId) return;
      if (authBlocked(member)) return;
      logicalName = member.logicalName;
      if (member.runState === "working" && member.activeTurnId !== null) return;

      const sinceCursor = Math.max(member.waitSince, member.lastDeliveredSeq);
      this.pruneSteeredSeqs(swarmId, instanceId, sinceCursor);

      const rawPending = this.store.getPendingWakeMessages({
        swarmId,
        instanceId,
        role: "worker",
        since: sinceCursor,
        mentionsOnly: member.wakeMode === "mentions"
      });
      if (rawPending.length === 0) return;

      const pending = rawPending.filter((m) => !this.hasSteeredSeq(swarmId, instanceId, m.seq));
      if (pending.length === 0) {
        const maxSteeredSeq = rawPending[rawPending.length - 1]!.seq;
        const nextDelivered = Math.max(member.lastDeliveredSeq, maxSteeredSeq);
        if (nextDelivered > member.lastDeliveredSeq) {
          this.store.updateMemberRuntime(swarmId, instanceId, {
            lastDeliveredSeq: nextDelivered
          });
        }
        this.pruneSteeredSeqs(swarmId, instanceId, nextDelivered);
        return;
      }

      const pendingSeqs = new Set(pending.map((m) => m.seq));
      const otherUnread = this.store
        .queryMessages({
          swarmId,
          since: sinceCursor,
          limit: 200,
          includeBriefBodies: false,
          viewer: { instanceId, role: "worker" }
        })
        .filter(
          (m) =>
            m.kind !== "control" &&
            m.senderInstanceId !== instanceId &&
            !pendingSeqs.has(m.seq) &&
            !this.hasSteeredSeq(swarmId, instanceId, m.seq) &&
            this.router.canMemberSeeMessage({ swarmId, instanceId, role: "worker", message: m })
        );

      const maxOtherSeq = otherUnread.length > 0 ? otherUnread[otherUnread.length - 1]!.seq : 0;
      const maxSeq = Math.max(
        pending[pending.length - 1]!.seq,
        rawPending[rawPending.length - 1]!.seq,
        maxOtherSeq
      );

      const swarm = this.store.getSwarm(swarmId);
      if (!swarm || swarm.status !== "ACTIVE") return;
      const parentName =
        (member.parentInstanceId
          ? this.store.getMemberByInstanceId(swarmId, member.parentInstanceId)?.logicalName
          : undefined) ?? COORDINATOR_LOGICAL_NAME;

      // Send the current contract to its recipient, not to everyone's feed.
      const team=this.store.teamState(swarmId);
      const assignment=team?.jobs.find(j=>j.owner===instanceId&&j.state==="running"&&pending.some(p=>p.seq===j.seq));
      const prompt = formatWakeupPrompt(
        member.instanceId,
        member.logicalName,
        parentName,
        sinceCursor,
        pending,
        otherUnread,
        (seq) => this.store.getFullBrief(swarmId, seq)
      )+instruction(team?.brief,assignment?.unit,assignment?.baseVersion)+(member.profile?.name?"\nYour current public handle is @"+member.profile.name+". Your existing thread and original address remain valid.":"");

      this.turnStartDeliveredSeq.set(key, sinceCursor);
      this.sentThrough.set(key,maxSeq);

      const startOutcome = await this.startWorkerTurnWithRecovery({
        swarm,
        member,
        input: [{ type: "text", text: prompt, text_elements: [] }],
        resumeIfStopped: true
      });

      if ("alreadyBusy" in startOutcome) {
        this.turnStartDeliveredSeq.delete(key);
        const attempts = (this.activeWriterRetries.get(key) ?? 0) + 1;
        if (attempts <= 3 && !this.shuttingDown) {
          this.activeWriterRetries.set(key, attempts);
          const delayMs = (this.options.activeWriterBackoffMs ?? 250) * attempts;
          this.schedule(swarmId, instanceId, delayMs);
          return;
        }
        this.activeWriterRetries.delete(key);
        throw new Error(
          `thread ${member.threadId} already has an active writer after ${attempts} attempts`
        );
      }

      this.activeWriterRetries.delete(key);
      const turnRes = startOutcome;
      const latest = this.store.getMemberByInstanceId(swarmId, instanceId);
      if (!latest || latest.phase !== "RUNNING") return;
      const nextDeliveredSeq = Math.max(latest.lastDeliveredSeq, maxSeq);
      const alreadyCompleted = this.options.hasTurnCompleted?.(turnRes.turn.id) ?? false;
      const updated = alreadyCompleted
        ? this.store.updateMemberRuntime(swarmId, instanceId, {
            lastDeliveredSeq: nextDeliveredSeq
          })
        : this.store.updateMemberRuntime(swarmId, instanceId, {
            runState: "working",
            activeTurnId: turnRes.turn.id,
            idleSinceMs: null,
            lastDeliveredSeq: nextDeliveredSeq
          });
      this.pruneSteeredSeqs(swarmId, instanceId, nextDeliveredSeq);
      this.emitMemberUpdated(updated);
    } catch (err) {
      failed = true;
      this.turnStartDeliveredSeq.delete(key);
      const unauthorized=authException(err);
      const message = unauthorized?AUTH_NOTICE:(err instanceof Error ? err.message : String(err));
      this.options.onError?.({
        error_code: unauthorized?AUTH_CODE:"turnStartFailed",
        swarm_id: swarmId,
        instance_id: instanceId,
        name: logicalName,
        message
      });
      const existing = this.store.getMemberByInstanceId(swarmId, instanceId);
      if (!existing) return;
      const updated = this.store.updateMemberRuntime(swarmId, instanceId, {
        runState: "stopped",
        activeTurnId: null,
        lastErrorCode: "turnStartFailed",
        lastErrorMessage: message,
        ...(unauthorized?authStop():{})
      });
      this.emitMemberUpdated(updated);
      const blockerText = `@coordinator [blocker] Failed to wake worker ${updated.logicalName} (${updated.instanceId}): ${message}`;
      if (this.options.postSystemMessage) {
        await this.options.postSystemMessage(swarmId, blockerText).catch(() => undefined);
      } else if (this.store.getSwarm(swarmId)) {
        const coord = this.store.getMemberByInstanceId(swarmId, COORDINATOR_INSTANCE_ID);
        this.store.appendMessage({
          swarmId,
          senderInstanceId: "system",
          senderName: "monitor",
          kind: "blocker",
          text: blockerText,
          mentions: coord
            ? [{ targetInstanceId: COORDINATOR_INSTANCE_ID, mentionToken: "@coordinator" }]
            : []
        });
      }
      this.signal(swarmId);
    } finally {
      this.inFlightWakeups.delete(key);
      this.sentThrough.delete(key);
      if (this.rescheduleAfterFlight.delete(key) && !this.shuttingDown && !failed) {
        this.schedule(swarmId, instanceId);
      }
      if (!this.shuttingDown) this.signal(swarmId);
    }
  }
}
