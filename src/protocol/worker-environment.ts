// Codex Swarm ZH · modified by 67-man. See NOTICE and LICENSE.
import path from "node:path";
// Keep the same non-secret host locations. Never load account files, discover an
// account from a different home, or manually manage desktop login state.
export function workerHome(env: NodeJS.ProcessEnv,
  engineRoot: string):string | undefined {
  const explicit = env.CODEX_HOME?.trim();
  const state = env.CODEX_SWARM_HOME?.trim();
  // Only infer the home for this specific installation layout. Arbitrary board
  // directories are not an identity source.
  const layout = state && path.isAbsolute(state) && path.basename(state)==="swarm-v2"
    && path.resolve(path.dirname(state),"skills","swarm","engine")===path.resolve(engineRoot)
    ? path.dirname(state) : undefined;
  if (explicit && !path.isAbsolute(explicit))throw new Error("CODEX_HOME must be absolute");
  if (layout && explicit && path.relative(layout,explicit)!=="") {
    throw new Error("Codex home mismatch. Worker launch cancelled; no login or account changes made.");
  }
  return explicit || layout;
}
