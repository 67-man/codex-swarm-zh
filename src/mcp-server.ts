#!/usr/bin/env node
// Codex Swarm ZH · modified by 67-man. See NOTICE and LICENSE.
// Modified for local native Codex MCP panel. External UI disabled.
import {workerHome} from "./protocol/worker-environment.js";
import {NativePanel} from "./native-panel.js";
import type {HostMeta} from "./engine/coordination.js";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath, pathToFileURL } from "node:url";
import { AuthTokenService } from "./engine/auth-tokens.js";
import { DeterministicMonitor } from "./engine/deterministic-monitor.js";
import { LifecycleManager } from "./engine/lifecycle-manager.js";
import { MentionRouter } from "./engine/mention-router.js";
import { workerCaller } from "./engine/worker-transport.js";
import { WorkspaceManager } from "./engine/workspace-manager.js";
import { executeToolCall } from "./mcp/tool-dispatch.js";
import { MCP_TOOL_DEFINITIONS } from "./mcp/tool-schemas.js";
import { AppServerClient } from "./protocol/app-server-client.js";
import {
  CODEX_SWARM_VERSION,
  getSwarmPaths,
  resolveSwarmHome
} from "./shared/constants.js";
import type { IAppServerClient } from "./shared/contracts.js";
import { canonicalizePath } from "./shared/paths.js";
import { SwarmStore } from "./store/swarm-store.js";


const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_REPO_ROOT = __dirname;

export interface SwarmMcpServerOptions {
  stdin?: NodeJS.ReadableStream;
  stdout?: NodeJS.WritableStream;
  env?: NodeJS.ProcessEnv;
  swarmHome?: string;
  cwd?: string;
  repoRoot?: string;
  codexBin?: string;
  serverUrl?: string;
  bridgeSessionId?: string;
  codexThreadId?: string | null;
  appServerClient?: IAppServerClient;
  monitorScanIntervalMs?: number;

}

export interface RunningSwarmMcpServer {
  bridgeSessionId: string;
  store: SwarmStore;
  appServer: IAppServerClient;
  auth: AuthTokenService;
  lifecycle: LifecycleManager;
  monitor: DeterministicMonitor;
  getBaseUrl(): string;
  ensureWebUi(): Promise<string>;
  close(): Promise<void>;
}

function createLazyAppServerClient(inner: IAppServerClient): IAppServerClient {
  let closing = false;
  return {
    async start(): Promise<void> {
      closing = false;
      await inner.start();
    },
    async close(): Promise<void> {
      closing = true;
      await inner.close();
    },
    isConnected(): boolean {
      return inner.isConnected();
    },
    async request<TResponse = unknown>(method: string, params?: unknown): Promise<TResponse> {
      if (!closing && !inner.isConnected()) {
        await inner.start();
      }
      return inner.request<TResponse>(method, params);
    },
    onDynamicToolCall: inner.onDynamicToolCall?.bind(inner),
    onFileChangeApproval: inner.onFileChangeApproval?.bind(inner),
    onNotification(handler) {
      return inner.onNotification(handler);
    },
    onUnexpectedExit(handler) {
      return inner.onUnexpectedExit(handler);
    },
    onBlockedInteractiveRequest(handler) {
      return inner.onBlockedInteractiveRequest(handler);
    }
  };
}

export async function startSwarmMcpServer(
  options: SwarmMcpServerOptions = {}
): Promise<RunningSwarmMcpServer> {
  const stdin = options.stdin ?? process.stdin;
  const stdout = options.stdout ?? process.stdout;
  const baseEnv = options.env ?? process.env;
  const home = workerHome(baseEnv, DEFAULT_REPO_ROOT);
  const env = home && !baseEnv.CODEX_HOME ? {...baseEnv, CODEX_HOME:home} : baseEnv;
  const swarmHome = canonicalizePath(options.swarmHome ?? resolveSwarmHome(env));
  const paths = getSwarmPaths(swarmHome);
  const cwd = canonicalizePath(options.cwd ?? process.cwd());
  const repoRoot = canonicalizePath(options.repoRoot ?? DEFAULT_REPO_ROOT);
  const bridgeSessionId = options.bridgeSessionId ?? randomUUID();
  const codexThreadId = (options.codexThreadId ?? env.CODEX_THREAD_ID)?.trim() || null;


  for (const dir of [paths.homeDir, paths.swarmsDir, paths.worktreesDir, paths.clonesDir, paths.logsDir]) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const auth = new AuthTokenService();
  const errorLogPath = path.join(paths.logsDir, "errors.log");
  const store = new SwarmStore(paths.sqlitePath);
  const rawAppServer =
    options.appServerClient ??
    new AppServerClient({
      codexBin: options.codexBin,
      serverUrl: options.serverUrl,
      env,
      cwd: repoRoot
    });
  const appServer = createLazyAppServerClient(rawAppServer);

  const baseUrl = "";
  const activeSessionSwarms = new Set<string>();

  const router = new MentionRouter(store);
  const workspaces = new WorkspaceManager({ store, swarmHome });
  const lifecycle = new LifecycleManager({
    store,
    appServer,
    auth,
    router,
    workspaces,
    getDaemonBaseUrl: () => baseUrl,
    onSwarmActivated: (swarmId) => {
      activeSessionSwarms.add(swarmId);
    },
    getOwnedSwarmIds: () => activeSessionSwarms,
    swarmHome,
    codexHome: env.CODEX_HOME?.trim() || undefined
  });

  const monitor = new DeterministicMonitor({
    store,
    orchestrator: lifecycle,
    getOwnedSwarmIds: () => activeSessionSwarms,
    scanIntervalMs: options.monitorScanIntervalMs
  });
  lifecycle.setMonitor(monitor);
  monitor.start();

  rawAppServer.onDynamicToolCall?.(async (call) => {
    const member = store.findMemberByThreadId(call.threadId);
    if (call.tool==="swarm" && (call.arguments as {action?:string})?.action!=="status") return {success:false,contentItems:[{type:"inputText",text:"Only coordinator manages the team."}]};
    if (!member || member.role !== "worker" || member.phase !== "RUNNING" || call.namespace) {
      return { success: false, contentItems: [{ type: "inputText", text: "Invalid dynamic tool caller." }] };
    }
    const result = await executeToolCall(lifecycle, workerCaller(member), call.tool, call.arguments, undefined, undefined, { errorLogPath });
    return {
      success: !result.isError,
      contentItems: result.content.map((item) => ({ type: "inputText" as const, text: item.text }))
    };
  });

  const ensureWebUi = async () => "";
  const panel = new NativePanel(store,lifecycle,bridgeSessionId,codexThreadId);
  const calls = new Map<string | number, AbortController>();
  let closed = false;
  let closePromise: Promise<void> | null = null;
  stdout.on("error", () => {
    closed = true;
    void close();
  });
  const send = (frame: object): void => {
    if (closed) return;
    try {
      stdout.write(JSON.stringify({ jsonrpc: "2.0", ...frame }) + "\n");
    } catch {
      closed = true;
      void close();
    }
  };
  const reader = readline.createInterface({ input: stdin, crlfDelay: Infinity });

  reader.on("line", async (line) => {
    if (!line.trim()) return;
    let rpc: { id?: number | string | null; method: string; params?: Record<string, unknown> };
    try {
      rpc = JSON.parse(line);
    } catch {
      send({ id: null, error: { code: -32700, message: "Invalid JSON frame on stdin." } });
      return;
    }
    if (rpc.method === "notifications/cancelled") {
      calls.get(rpc.params?.requestId as string | number)?.abort();
      return;
    }
    if (rpc.id === undefined) return;
    const { id, method, params = {} } = rpc;
    try {
      switch (method) {
        case "initialize":
          send({
            id,
            result: {
              protocolVersion: params.protocolVersion ?? "2024-11-05",
              capabilities: { resources:{}, tools: { listChanged: false } },
              serverInfo: { name: "codex-swarm", version: CODEX_SWARM_VERSION }
            }
          });
          break;
        case "ping":
          send({ id, result: {} });
          break;
        case "resources/list":send({id,result:{resources:[panel.resource,panel.teamResource]}});break;
        case "resources/templates/list":send({id,result:{resourceTemplates:[]}});break;
        case "resources/read":send({id,result:panel.resourceRead(params.uri)});break;
        case "tools/list":
          send({ id, result: { tools: [...panel.tools,...MCP_TOOL_DEFINITIONS.map(t=>t.name==="swarm"?t:{...t,annotations:{readOnlyHint:t.name!=="post_message",destructiveHint:false,openWorldHint:false}})] } });
          break;
        case "tools/call": {
          if (id === null || typeof params.name !== "string") {
            send({ id, error: { code: -32600, message: "tools/call requires an id and tool name." } });
            break;
          }
          const controller = new AbortController();
          calls.set(id, controller);
          try {
            const context=params._meta as (HostMeta&{progressToken?:unknown})|undefined;
            if(params.name==="coordinator_guard"){
              send({id,result:panel.guard(context,params.arguments)});
              break;
            }
            const catalog=params.name==="team_mode"&&(params.arguments as {action?:unknown})?.action==="guide";
            if(params.name!=="team_context"&&!catalog)panel.bindHost(context?.threadId);
            const progressToken = context?.progressToken;
            let progressStep = 0;
            const special=await panel.special(params.name,params.arguments??{});
            if(special){
              panel.dispatched(context,params.name,params.arguments);
              send({id,result:special});break;
            }
            const result = await executeToolCall(
              lifecycle,
              panel.caller(),
              params.name,
              panel.prepare(params.name,params.arguments ?? {},message=>{
                if(progressToken!==undefined)send({method:"notifications/progress",
                  params:{progressToken,progress:++progressStep,message}});
              }),
              (progress) => {
                if (progressToken !== undefined) {
                  progressStep += 1;
                  send({
                    method: "notifications/progress",
                    params: { progressToken, progress: progressStep, ...progress }
                  });
                }
              },
              controller.signal,
              { errorLogPath }
            );
            if(!result.isError)panel.dispatched(context,params.name,params.arguments);
            send({ id, result });
          } finally {
            calls.delete(id);
          }
          break;
        }
        default:
          send({ id, error: { code: -32601, message: "Unknown method " + method } });
      }
    } catch (error) {
      send({ id, error: { code: -32603, message: (error as Error).message } });
    }
  });

  const close = (): Promise<void> => {
    if (closePromise) return closePromise;
    closePromise = (async () => {
      closed = true;
      for (const controller of calls.values()) controller.abort();
      calls.clear();
      reader.close();
      monitor.stop();
      // Flush WAL early before awaiting child process teardown so abrupt parent termination leaves a clean DB.
      try { store.checkpoint(); } catch {}
      await lifecycle.shutdown().catch(() => undefined);
      await appServer.close().catch(() => undefined);
      try { store.releaseTeams(bridgeSessionId); } catch {}
      try { store.close(); } catch {}
    })();
    return closePromise;
  };

  const onStdinEnded = (): void => {
    void close();
  };
  stdin.once("end", onStdinEnded);
  stdin.once("close", onStdinEnded);

  return {
    bridgeSessionId,
    store,
    appServer,
    auth,
    lifecycle,
    monitor,
    getBaseUrl: () => baseUrl,
    ensureWebUi,
    close
  };
}

function isExecutedDirectly(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return import.meta.url === pathToFileURL(fs.realpathSync(entry)).href;
  } catch {
    return import.meta.url === pathToFileURL(path.resolve(entry)).href;
  }
}

if (isExecutedDirectly()) {
  startSwarmMcpServer()
    .then((handle) => {
      const onSignal = (): void => {
        void handle.close().finally(() => process.exit(0));
      };
      process.once("SIGINT", onSignal);
      process.once("SIGTERM", onSignal);
      process.stdin.once("end", onSignal);
      process.stdin.once("close", onSignal);
    })
    .catch((err) => {
      process.stderr.write(`codex-swarm mcp-server fatal error: ${(err as Error).stack ?? String(err)}\n`);
      process.exit(1);
    });
}
