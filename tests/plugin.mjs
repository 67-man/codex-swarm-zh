// End-to-end MCP stdio contract. No provider or real worker is needed.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { once } from "node:events";

const source=JSON.parse(readFileSync(".agents/plugins/marketplace.json","utf8")).plugins[0].source;
const plugin=path.resolve(source.path);
const config=JSON.parse(readFileSync(path.join(plugin,".mcp.json"),"utf8")).mcpServers.swarm;
const args=config.args.map(s=>s.replace("$"+"{PLUGIN_ROOT}",plugin));
const project=mkdtempSync(path.join(tmpdir(),"swarm-zh-test-"));
const env={PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,TEMP:project,TMP:project,
  HOME:project,USERPROFILE:project,CODEX_HOME:path.join(project,'config'),CODEX_SWARM_HOME:path.join(project,'board'),SWARM_ZH_BASIC:"1"};
const child=spawn(process.execPath,args,{cwd:plugin,stdio:["pipe","pipe","inherit"],windowsHide:true,env});
const done=once(child,"exit");
const lines=createInterface({input:child.stdout})[Symbol.asyncIterator]();
let id=0;
const timer=setTimeout(()=>child.kill(),15000);
async function call(method,params={}){
  child.stdin.write(JSON.stringify({jsonrpc:"2.0",id:++id,method,params})+"\n");
  while(true){
    const {value,done}=await lines.next();assert(!done,"Server unexpectedly closed");
    const v=JSON.parse(value);if(v.id===id){if(v.error)throw Error(v.error.message);return v.result}
  }
}
const tool=(name,arg={})=>call("tools/call",{name,arguments:arg});
try{
  const intro=await call("initialize",{protocolVersion:"2025-11-25",clientInfo:{name:"test",version:"1"},capabilities:{}});
  assert(intro.capabilities.resources);
  child.stdin.write(JSON.stringify({jsonrpc:"2.0",method:"notifications/initialized"})+"\n");
  const {tools}=await call("tools/list");
  const uri=tools.find(t=>t.name==="open_board")._meta.ui.resourceUri;
  const panel=(await call("resources/read",{uri})).contents[0];
  assert.equal(panel.mimeType,"text/html;profile=mcp-app");
  assert(panel.text.includes("ui/initialize")&&panel.text.includes("消息板")&&panel.text.includes("view_state"));
  const room=(await tool("open_board",{project,title:"本机测试",model:"fixture"})).structuredContent.room;
  assert(room);assert.equal((await tool("panel_status")).structuredContent.ready,false);
  const post=await tool("post_message",{kind:"discovery",text:"本机读写测试"});
  assert(!post.isError);
  assert.equal(JSON.parse((await tool("read_board",{since:0})).content[0].text).messages.at(-1).text,"本机读写测试");
  await assert.rejects(tool("swarm",{action:"add",members:[{name:"test",brief:"should never start"}]}),/PANEL_NOT_CONNECTED/);
  console.log("PASS stdio · marketplace · panel · board write/read · no worker without UI");
}finally{
  child.stdin.end();await done;clearTimeout(timer);
  if(path.dirname(project)===path.resolve(tmpdir())&&path.basename(project).startsWith("swarm-zh-test-"))rmSync(project,{recursive:true,force:true,maxRetries:3});
}
