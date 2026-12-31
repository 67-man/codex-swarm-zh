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
  assert(panel.text.includes("SwarmNetwork")&&panel.text.includes("SwarmPlane")&&panel.text.includes("团队关系图"));
  assert(panel.text.includes("ui/initialize")&&panel.text.includes("消息板")&&panel.text.includes("view_state"));
  const catalog=(await tool("team_mode",{action:"guide"})).structuredContent;
  assert(catalog.areas.some(g=>g.id==="software"));
  assert(catalog.areas.some(g=>g.id==="sheet"));
  assert(catalog.areas.some(g=>g.id==="office"));
  assert(catalog.custom);
  const academy=(await tool("team_mode",{action:"guide",area:"academic"})).structuredContent;
  assert.equal(academy.academic_tracks.length,12);
  assert.equal(academy.academic_tracks.find(t=>t.id==="evidence").review,"coordinator");
  assert(panel.text.includes("研究环节")&&panel.text.includes("academic_stage"));
  console.log("PASS academic catalog via MCP, panel labels, no implicit team");
  assert(panel.text.includes("tm-work-body")&&panel.text.includes("SwarmWork"));
  const start={project,title:"本机测试",model:"fixture"};
  const props=tools.find(t=>t.name==="swarm").inputSchema.properties;
  assert(!props.n&&!props.tasks&&!props.brief);
  const fields=props.members.items;
  for(const field of ["name","group","position","brief"])assert(fields.required.includes(field));
  assert(readFileSync(path.join(plugin,"skills/swarm/agents/openai.yaml"),"utf8").includes("allow_implicit_invocation: false"));
  await assert.rejects(tool("open_board",start),/SWARM_EXPLICIT_REQUEST_REQUIRED/);
  await assert.rejects(tool("open_board",{...start,user_requested:true}),/TEAM_NAME_REQUIRED/);
  const empty=(await tool("team_board")).structuredContent;
  assert(empty.empty);assert.equal(empty.worker_mode,"native");
  for(const mode of ["independent","native"]){
    const changed=(await tool("set_worker_mode",{worker_mode:mode})).structuredContent;
    assert(changed.saved);assert.equal(changed.worker_mode,mode);
    const view=(await tool("team_board")).structuredContent;
    assert(view.empty);assert.equal(view.worker_mode,mode);
  }
  console.log("PASS empty mode selection does not start a team");
  assert(!(await tool("team_mode",{action:"status"})).structuredContent.enabled);
  const board=(await tool("open_board",{...start,user_requested:true,team_name:"即兴组名",group_label:"环节"})).structuredContent;
  const room=board.room;
  assert.equal(board.team.team_name,"即兴组名");
  assert.equal(board.team.worker_mode,"native");
  assert.deepEqual((await tool("team_context",{session_id:"fixture-stdio-host"})).structuredContent,{});
  console.log("PASS explicit use only · no prompt hook context · supplied names and groups required");
  assert(room);assert.equal((await tool("panel_status")).structuredContent.ready,false);
  const firstWork=(await tool("team_mode",{action:"brief",room,revision:board.team.revision,user_requested:true,
    brief:{areas:["office","product"],goal:"核对一份项目记录",criteria:"每条结论附依据"}})).structuredContent;
  assert.equal(firstWork.project_work.brief.version,1);
  const plan=(await tool("team_mode",{action:"handover",room})).structuredContent;
  assert.equal(plan.history_total,0);assert.equal(plan.revision,firstWork.revision);
  assert.equal((await tool("team_board")).structuredContent.team.project_work.brief.version,1);
  console.log("PASS work area catalog, versioned brief and a non-dispatching handover");
  const post=await tool("post_message",{kind:"discovery",text:"本机读写测试"});
  assert(!post.isError);
  assert.equal(JSON.parse((await tool("read_board",{since:0})).content[0].text).messages.at(-1).text,"本机读写测试");
  await assert.rejects(tool("swarm",{action:"add",user_requested:true,members:[{name:"test",group:"测试",brief:"should never start"}]}),/PANEL_NOT_CONNECTED/);
  await tool("view_state",{room,mode:"inline"});
  const bad={action:"add",user_requested:true};
  await assert.rejects(tool("swarm",{...bad,members:[{brief:"x",group:"测试"}]}),/MEMBER_NAME_REQUIRED/);
  await assert.rejects(tool("swarm",{...bad,members:[{name:"Kia",brief:"x"}]}),/MEMBER_GROUP_REQUIRED/);
  await assert.rejects(tool("swarm",{...bad,members:[{name:"Kia",group:"页面改版",brief:"x"}]}),/MEMBER_POSITION_REQUIRED/);
  assert.equal((await tool("team_board")).structuredContent.members.length,1);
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
  const fresh=(await tool("open_board",{project,title:"新目标",model:"fixture",user_requested:true,team_name:"Second"})).structuredContent;
  assert.notEqual(fresh.room,room);assert(!fresh.archived);
  await tool("open_board",{room,project});
  await assert.rejects(tool("finish_swarm",{room:fresh.room,expected_head_seq:accepted.seq}),/活动/);
  console.log("PASS handoffs · explicit closure · stale, historical and cross-room guards");
  console.log("PASS stdio · marketplace · panel · board write/read · no worker without UI");
}finally{
  child.stdin.end();await done;clearTimeout(timer);
  if(path.dirname(project)===path.resolve(tmpdir())&&path.basename(project).startsWith("swarm-zh-test-"))rmSync(project,{recursive:true,force:true,maxRetries:3});
}
