// Codex Swarm ZH. Local-only panel selection; never fetch or serve remote scripts.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
const dir = fileURLToPath(new URL("./panel/",import.meta.url));
let cached: string | undefined;

export function loadPanel(): string {
  if (cached) return cached;
  const source = path.join(os.homedir(),".gemini","antigravity","builtin","plugins","swarm","sidecars","swarm_board","index.html");
  if (process.env.SWARM_ZH_BASIC !== "1" && fs.existsSync(source)) {
    const runtimes = process.platform === "win32" ? ["python","python3"] : ["python3","python"];
    for (const exe of runtimes) {
      const res = spawnSync(exe,["-I","-B","-X","utf8",path.join(dir,"render.py")],
        {cwd:dir,windowsHide:true,encoding:"utf8",timeout:7000,maxBuffer:2500000,
         stdio:["ignore","pipe","ignore"],shell:false});
      if(res.status===0 && res.stdout?.includes('lang="zh-CN"') && res.stdout.includes('data-source="codex-sidecar-host"')){
        cached=res.stdout;
        return cached;
      }
    }
  }
  cached=fs.readFileSync(path.join(dir,"basic.html"),"utf8").replace("/*INSERT_EFFORT*/",
    ()=>["effort.js","scope.js","team.js","groups.js","profile.js","network.js","plane.js","comb.js"].map(f=>fs.readFileSync(path.join(dir,f),"utf8")).join("\n"));
  return cached;
}
