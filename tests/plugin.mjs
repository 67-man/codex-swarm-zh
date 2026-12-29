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
const tool=(name,arg={})=>call("tools/call",{name,arguments:arg,_meta:{threadId:"fixture-stdio-host"}});
try{
  const intro=await call("initialize",{protocolVersion:"2025-11-25",clientInfo:{name:"test",version:"1"},capabilities:{}});
  assert(intro.capabilities.resources);
  child.stdin.write(JSON.stringify({jsonrpc:"2.0",method:"notifications/initialized"})+"\n");
  const {tools}=await call("tools/list");
  const uri=tools.find(t=>t.name==="open_board")._meta.ui.resourceUri;
  const panel=(await call("resources/read",{uri})).contents[0];
  assert.equal(panel.mimeType,"text/html;profile=mcp-app");
  assert(panel.text.includes("SwarmNetwork")&&panel.text.includes("SwarmSynapse")&&panel.text.includes("协作网络"));
  assert(panel.text.includes("ui/initialize")&&panel.text.includes("消息板")&&panel.text.includes("view_state"));
  const room=(await tool("open_board",{project,title:"本机测试",model:"fixture"})).structuredContent.room;
  assert(room);assert.equal((await tool("panel_status")).structuredContent.ready,false);
  const post=await tool("post_message",{kind:"discovery",text:"本机读写测试"});
  assert(!post.isError);
  assert.equal(JSON.parse((await tool("read_board",{since:0})).content[0].text).messages.at(-1).text,"本机读写测试");
  await assert.rejects(tool("swarm",{action:"add",members:[{name:"test",brief:"should never start"}]}),/PANEL_NOT_CONNECTED/);
  const milestone=JSON.parse((await tool("post_message",{kind:"done",text:"阶段交付"})).content[0].text);
  assert.match(milestone.next_step,/保持活动/);
  assert.equal((await tool("panel_status")).structuredContent.active,true);
  const next=await tool("post_message",{kind:"review",text:"下一轮复核"});
  assert(!next.isError);
  const close=async seq=>tool("team_mode",{action:"close",room,expected_head_seq:seq,confirm_close:true,revision:(await tool("team_mode",{action:"status"})).structuredContent.revision});
  await assert.rejects(close(milestone.seq),/expected_head_seq/);
  await assert.rejects(tool("finish_swarm",{room:"00000000-0000-0000-0000-000000000000",expected_head_seq:milestone.seq}),/活动/);
  const accepted=JSON.parse((await tool("post_message",{kind:"done",text:"全部验收"})).content[0].text);
  const final=(await close(accepted.seq)).structuredContent;
  assert.equal(final.enabled,false);
  const historical=(await tool("open_board",{room,project})).structuredContent;
  assert(historical.archived);
  assert.equal(historical.posts.at(-1).body,"全部验收");
  assert.equal((await tool("panel_status")).structuredContent.active,false);
  await assert.rejects(tool("post_message",{kind:"done",text:"history must be read-only"}),/open_board/);
  const fresh=(await tool("open_board",{project,title:"新目标",model:"fixture"})).structuredContent;
  assert.notEqual(fresh.room,room);assert(!fresh.archived);
  await tool("open_board",{room,project});
  await assert.rejects(tool("finish_swarm",{room:fresh.room,expected_head_seq:accepted.seq}),/活动/);
  console.log("PASS handoffs · explicit closure · stale, historical and cross-room guards");
  console.log("PASS stdio · marketplace · panel · board write/read · no worker without UI");
}finally{
  child.stdin.end();await done;clearTimeout(timer);
  if(path.dirname(project)===path.resolve(tmpdir())&&path.basename(project).startsWith("swarm-zh-test-"))rmSync(project,{recursive:true,force:true,maxRetries:3});
}
