import { z } from "zod/v4";
import {effortLevels} from "../shared/effort.js";
import type {
  PostMessageInput,
  ReadBoardInput,
  SwarmToolInput,
  SwarmWaitInput
} from "../shared/contracts.js";

export interface McpToolDefinition {
  name: "swarm" | "post_message" | "read_board" | "swarm_wait";
  description: string;
  inputSchema: {
    type: "object";
    properties: Record<string, unknown>;
    required?: string[];
    additionalProperties: boolean;
  };
}

const swarmActionEnum = z.enum([
  "status",
  "models",
  "add",
  "model",
  "kill",
  "title",
  "channel",
  "merge"
]);

const workspaceModeEnum = z.enum(["inherit", "share", "branch"]);
const sandboxModeEnum = z.enum(["read-only", "workspace-write", "danger-full-access"]);
const effortLevelEnum = z.enum(effortLevels);
const channelOpEnum = z.enum(["create", "subscribe", "unsubscribe", "archive", "list"]);
const mergeStrategyEnum = z.enum(["fast-forward", "merge-no-ff", "cherry-pick", "squash"]);

const MEMBER_FIELD_DESC = {
  fork: "Optional member name, instance_id, or 'coordinator' to fork worker state or replay coordinator user spec verbatim.",
  workspace: "Workspace mode for action='add': 'inherit' (default; path-leased shared workspace), 'share' (Git worktree from HEAD), or 'branch' (isolated clone from HEAD).",
  sandbox: "Codex sandbox mode. Defaults to 'read-only' for verifier/reviewer/auditor/scout/inspector/attacker roles and 'workspace-write' otherwise.",
  owned_paths: "Repo-relative glob patterns leased by this member when workspace='inherit' (e.g. ['src/parser/**', 'tests/parser.test.ts']). Enforced via add-time conflict checks, sandbox writableRoots, and post-turn fileChange/diff audits.",
  channels: "Additional channels to subscribe new worker(s) to alongside 'main'.",
  skills: "Optional skill names (global or repo-scoped) to explicitly attach to new worker(s) on initial turn via SkillUserInput.",
  mcp_allowlist: "Restrict new worker(s) to these MCP servers or plugins on action='add'. Omit to inherit configured MCP servers, plugins, skills, and multi-agent features. Passing [] or a non-empty list restricts to that allowlist and also disables built-in multi-agent and skill descriptions (unless worker_keep_skill_descriptions=true). 'swarm' and 'swarm_direct' are always disabled for workers.",
  model: "Model ID override for this worker (omit to inherit parent/coordinator model).",
  model_provider: "Optional model provider identifier.",
  effort: "模型支持时可设 persistent（持续）、ultra、max、xhigh 等。成员单独设置优先，其次是整批设置，未指定则跟随同一模型的协调者。持续模式可能增加额度消耗。"
} as const;

const swarmPlanSchema = z
  .object({
    goal: z
      .object({
        title: z.string().min(1).describe("Short top-level goal title for the swarm."),
        line: z.string().optional().describe("Optional one-line goal summary or scope boundary.")
      })
      .strict()
      .describe("Top-level swarm goal shown on the board."),
    tasks: z
      .record(z.string().toLowerCase(), z.string())
      .optional()
      .describe("Map of { '<worker_name>': '<task description>' }. Keys MUST match worker logical names (or instance_ids) so Web UI completion tracks automatically from their [done] posts."),
    threads: z
      .array(
        z
          .object({
            id: z.string().min(1).describe("Unique workstream identifier."),
            title: z.string().min(1).describe("Workstream display title."),
            goal: z.string().optional().describe("Optional workstream goal."),
            tasks: z.array(z.string()).describe("Task keys from plan.tasks (matching worker logical names) belonging to this workstream.")
          })
          .strict()
      )
      .optional()
      .describe("Optional workstream groupings displayed on the swarm board.")
  })
  .strict();

const swarmAddMemberSchema = z
  .object({
    name: z.string().trim().min(1).max(24).optional().describe("默认省略，自动分配英文名 Alice、Ben、Charlie 等。也可指定中英文名，省略 @。"),
    verifier: z.boolean().optional().describe("独立复核员设为 true，强制只读。无需用职能给成员命名。"),
    brief: z.string().min(1).describe("首轮任务、范围和验收标准。"),
    summary:z.string().trim().min(1).max(32).optional().describe("名字下的工作短句。"),
    next_steps:z.array(z.strictObject({summary:z.string().trim().min(1).max(32),text:z.string().trim().min(1).max(6000)})).max(8).optional()
      .describe("主动规划同一成员接着处理的具体步骤，依次交付。跨成员依赖用 team_mode assign。省略时首次交付后补一次证据复核；用户只要一轮或另有完整队列时传空数组。"),
    fork: z.string().min(1).optional().describe(MEMBER_FIELD_DESC.fork),
    workspace: workspaceModeEnum.optional().describe(MEMBER_FIELD_DESC.workspace),
    sandbox: sandboxModeEnum.optional().describe(MEMBER_FIELD_DESC.sandbox),
    owned_paths: z.array(z.string().min(1)).optional().describe(MEMBER_FIELD_DESC.owned_paths),
    channels: z.array(z.string().min(1)).optional().describe(MEMBER_FIELD_DESC.channels),
    skills: z.array(z.string().min(1)).optional().describe(MEMBER_FIELD_DESC.skills),
    mcp_allowlist: z.array(z.string().min(1)).optional().describe(MEMBER_FIELD_DESC.mcp_allowlist),
    model: z.string().min(1).optional().describe(MEMBER_FIELD_DESC.model),
    model_provider: z.string().min(1).optional().describe(MEMBER_FIELD_DESC.model_provider),
    effort: effortLevelEnum.optional().describe(MEMBER_FIELD_DESC.effort)
  })
  .strict();

const swarmSchema = z
  .object({
    action: swarmActionEnum.describe("Operation to perform on the swarm."),
    name: z.string().min(1).toLowerCase().optional().describe("Target member logical name (or base prefix when n > 1 or tasks is set). Mutually exclusive with members/names."),
    names: z.array(z.string().min(1).toLowerCase()).min(1).max(16).optional().describe("Batch list of target member names for action='merge' or action='kill' (1..16). Mutually exclusive with name."),
    members: z.array(swarmAddMemberSchema).min(1).max(16).optional().describe("一次加入 1–3 名成员。默认只传 brief，省略 name 来分配固定英文名。独立复核员传 verifier=true。 Mutually exclusive with name, n, and tasks."),
    all_workers: z.boolean().optional().describe("When action='kill', terminate all active workers (or caller's descendants if called by a worker). Mutually exclusive with name and names."),
    brief: z.string().optional().describe("Assignment brief posted publicly on the board for action='add'."),
    fork: z.string().min(1).optional().describe(MEMBER_FIELD_DESC.fork),
    workspace: workspaceModeEnum.optional().describe(MEMBER_FIELD_DESC.workspace),
    sandbox: sandboxModeEnum.optional().describe(MEMBER_FIELD_DESC.sandbox),
    owned_paths: z.array(z.string().min(1)).optional().describe(MEMBER_FIELD_DESC.owned_paths),
    n: z.number().int().min(1).max(16).optional().describe("Number of homogeneous copies (<name>-1..<name>-n) to spawn. Mutually exclusive with tasks."),
    tasks: z.array(z.string().min(1)).min(1).max(16).optional().describe("Per-worker task slices (<name>-1..<name>-k) combined with brief. Mutually exclusive with n."),
    channels: z.array(z.string().min(1)).optional().describe(MEMBER_FIELD_DESC.channels),
    skills: z.array(z.string().min(1)).optional().describe(MEMBER_FIELD_DESC.skills),
    mcp_allowlist: z.array(z.string().min(1)).optional().describe(MEMBER_FIELD_DESC.mcp_allowlist),
    model: z.string().min(1).optional().describe("Model ID for action='add', action='model', or optional hint on action='title'."),
    model_provider: z.string().min(1).optional().describe("Optional model provider identifier for action='add', action='model', or action='title'."),
    effort: effortLevelEnum.optional().describe(MEMBER_FIELD_DESC.effort),
    all: z.boolean().optional().describe("When action='models', include all accepted models instead of defaults."),
    cascade: z.boolean().optional().describe("When action='kill', recursively kill descendants spawned by target (default true)."),
    force: z.boolean().optional().describe("When action='kill', remove worktree/clone even if dirty or unmerged after snapshot archiving."),
    title: z.string().optional().describe("Swarm title for action='title' (coordinator only)."),
    plan: swarmPlanSchema.optional().describe("Optional structured swarm goal and task plan for action='title' (may be called again mid-swarm to update plan). Keys in plan.tasks and entries in plan.threads[].tasks MUST match worker logical names (e.g. {'alice': 'Build parser', 'ben': 'Independent QA'}) so completion tracks automatically."),
    op: channelOpEnum.optional().describe("Channel sub-operation when action='channel'."),
    channel: z.string().min(1).optional().describe("Target channel name when action='channel'."),
    topic: z.string().optional().describe("Channel topic description when action='channel' and op='create'."),
    strategy: mergeStrategyEnum.optional().describe("Git merge strategy for action='merge' (default 'merge-no-ff')."),
    acceptance_cmd: z.string().optional().describe("Optional verification command executed once on the integrated target workspace after merging; rolls back cleanly on failure.")
  })
  .strict();

export const swarmToolInputSchema = swarmSchema
  .superRefine((val, ctx) => {
    if (val.n !== undefined && val.tasks !== undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["tasks"],
        message: "Parameters 'n' and 'tasks' are mutually exclusive."
      });
    }
    if (
      val.members !== undefined &&
      (val.name !== undefined || val.n !== undefined || val.tasks !== undefined)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["members"],
        message: "Parameter 'members' is mutually exclusive with 'name', 'n', and 'tasks'."
      });
    }
    if (val.names !== undefined && val.name !== undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["names"],
        message: "Parameters 'names' and 'name' are mutually exclusive."
      });
    }
    if (
      val.all_workers === true &&
      (val.name !== undefined || val.names !== undefined)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["all_workers"],
        message: "Parameter 'all_workers' is mutually exclusive with 'name' and 'names'."
      });
    }
  })
  .transform((val): SwarmToolInput => {
    const out: SwarmToolInput = { ...val };
    if (val.action === "add" && out.members === undefined && out.workspace === undefined) {
      out.workspace = "inherit";
    }
    if (val.action === "models" && out.all === undefined) {
      out.all = false;
    }
    if (val.action === "kill") {
      if (out.cascade === undefined) {
        out.cascade = true;
      }
      if (out.force === undefined) {
        out.force = false;
      }
    }
    if (val.action === "merge" && out.strategy === undefined) {
      out.strategy = "merge-no-ff";
    }
    return out;
  });

const postableMessageKindEnum = z.enum(["contract", "decision", "discovery", "question", "review", "blocker", "done"]);

const readableMessageKindEnum = z.enum([...postableMessageKindEnum.options, "brief", "control", "message"]);

const deliveryModeEnum = z.enum(["queue", "steer", "interrupt"]);

const messageArtifactSchema = z
  .object({
    kind: z.enum(["file", "commit", "diff", "screenshot", "log"]),
    path: z.string().optional(),
    commit: z.string().optional(),
    summary: z.string().optional(),
    additions: z.number().int().nonnegative().optional(),
    deletions: z.number().int().nonnegative().optional()
  })
  .strict();

export const postMessageInputSchema = z
  .object({
    text: z.string().min(1).max(32768).refine((text) => text.trim().length > 0, "Message text must contain non-whitespace characters.").describe("Message body. Close a blocker with a done post citing its #seq."),
    channel: z.string().min(1).optional().describe("Target channel name (defaults to caller's primary active channel or 'main')."),
    kind: postableMessageKindEnum.describe("Use contract, decision, discovery, question, review, blocker or done. A done post records one handoff only. Cite #seq to close a resolved blocker."),
    artifacts: z.array(messageArtifactSchema).optional().describe("Optional structured file, commit, diff, screenshot, or log attachments."),
    delivery: deliveryModeEnum.default("queue").describe("Delivery mode for running recipients: 'queue' (default; required for peer worker messages), 'steer' (live mid-turn guidance; coordinator or parent-to-helper only), or 'interrupt' (coordinator or parent-to-helper only).")
  })
  .strict();

export const readBoardInputSchema = z
  .object({
    since: z.number().int().nonnegative().optional().describe("Exclusive lower bound: return oldest messages with seq > since. Omit to read most recent messages."),
    limit: z.number().int().min(1).max(200).default(20).describe("Maximum messages to return (default 20). Range queries enforce a 16 KB UTF-8 budget and return a note with the next since=X when truncated."),
    seqs: z.array(z.number().int().min(1)).min(1).max(50).optional().describe("Fetch exact message sequence numbers (always expands full brief text when matched)."),
    channel: z.string().min(1).optional().describe("Filter by channel name, or '*' for all channels."),
    kind: readableMessageKindEnum.optional().describe("Optional filter by message kind."),
    include_brief_bodies: z.boolean().default(false).describe("Include full brief text in range queries instead of compact headers (default false)."),
    status: z.boolean().default(false).describe("Return swarm roster and member cursor snapshot instead of messages (default false).")
  })
  .strict();

const swarmWaitUntilEnum = z.enum(["mention", "all_idle"]);

export const swarmWaitInputSchema = z
  .object({
    since: z.number().int().nonnegative().describe("Highest message sequence number already read by caller."),
    mentions_only: z.boolean().default(true).describe("Wake only on @<your-name>, @<group>, @#<subscribed-channel>, or @all (default true). Pass false to wake on any visible channel post."),
    wait_until: swarmWaitUntilEnum.default("mention").describe("Coordinator convergence mode (default 'mention'). Pass 'all_idle' to stay parked while other workers are still working and wake once all workers become idle (urgent [blocker], question, [quota], [stall], [compaction], and @user messages still wake immediately).")
  })
  .strict();

export function parseSwarmToolInput(raw: unknown): SwarmToolInput {
  return swarmToolInputSchema.parse(raw ?? {});
}

const webPostMessageInputSchema = postMessageInputSchema.extend({ kind: postableMessageKindEnum.optional() });

export function parseWebPostMessageInput(raw: unknown): PostMessageInput {
  return webPostMessageInputSchema.parse(raw);
}

export function parsePostMessageInput(raw: unknown): PostMessageInput {
  return postMessageInputSchema.parse(raw ?? {});
}

export function parseReadBoardInput(raw: unknown): ReadBoardInput {
  return readBoardInputSchema.parse(raw ?? {});
}

export function parseSwarmWaitInput(raw: unknown): SwarmWaitInput {
  return swarmWaitInputSchema.parse(raw ?? {});
}

const WORKER_SWARM_TOOL_DESCRIPTION =
  "Only action='status' is available to workers. Use post_message to collaborate with existing peers. Do not spawn helpers.";

export const MCP_TOOL_DEFINITIONS: readonly McpToolDefinition[] = [
  defineTool("swarm", "蜂群插件。委派和并行工作先 open_board。用 status 查现有团队、title 设分工、add 时安排 next_steps。用 team_mode assign 接续原人。每次回报后查缺口、复验和分配后续工作，不重复建人。也支持 models、model、kill、channel、merge。", swarmSchema),
  defineTool("post_message", "在蜂群共享板发帖。用 @成员名 唤醒原线程处理下一步，支持分组、@#频道和 @all。done 只标记本次交付，房间保持活动。主动跟进复验和返修，勿等待用户反复催促。", postMessageInputSchema),
  defineTool("read_board", "Read sequenced messages from the shared swarm board in ascending #seq order, or inspect member cursor status. Range queries enforce a 16 KB UTF-8 budget and return a note with next since=X when truncated (seqs:[N] exact reads are untruncated). Member cursors advance only on contiguous, unfiltered reads.", readBoardInputSchema),
  defineTool("swarm_wait", "Coordinator async wait for new board messages after the highest seq you have read (supports wait_until='all_idle' convergence with progress heartbeats). When calling via an outer code_mode/exec wrapper, pass a long yield_time_ms (e.g. 60000) to the outer wrapper—NEVER pass yield_time_ms inside swarm_wait arguments (strict schema rejects unknown keys)—and never micro-poll with 1000ms. Workers park automatically when their turn ends and do not need swarm_wait.", swarmWaitInputSchema)
];

export const WORKER_MCP_TOOL_DEFINITIONS: readonly McpToolDefinition[] = MCP_TOOL_DEFINITIONS
  .filter((tool) => tool.name !== "swarm_wait")
  .map((tool) =>
    tool.name === "swarm"
      ? { ...tool, description: WORKER_SWARM_TOOL_DESCRIPTION }
      : tool
  );

function defineTool(name: McpToolDefinition["name"], description: string, schema: z.ZodType): McpToolDefinition {
  const { $schema, ...inputSchema } = z.toJSONSchema(schema, { io: "input", target: "draft-7" });
  return { name, description, inputSchema: inputSchema as McpToolDefinition["inputSchema"] };
}
