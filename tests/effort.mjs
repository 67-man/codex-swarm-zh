import assert from "node:assert/strict";
import {test} from "node:test";
import {validateEfforts,inheritEffort,effortLevels} from "../build/shared/effort.js";
import {parseSwarmToolInput,MCP_TOOL_DEFINITIONS} from "../build/mcp/tool-schemas.js";
import {SwarmStore} from "../build/store/swarm-store.js";
import {LifecycleManager} from "../build/engine/lifecycle-manager.js";
import {MentionRouter} from "../build/engine/mention-router.js";
import {NativePanel} from "../build/native-panel.js";
const row=(model,names)=>({id:model,supportedReasoningEfforts:names.map(reasoningEffort=>({reasoningEffort}))});
const catalog=async method=>{assert.equal(method,"model/list");return {data:[row("model-a",["high","xhigh","max","ultra","persistent"]),row("model-b",["medium","high","xhigh"])]}};
test("top-level and per-member schema accept all current effort values",()=>{
 const tool=MCP_TOOL_DEFINITIONS.find(t=>t.name==="swarm");
 for(const effort of effortLevels){
   assert(tool.inputSchema.properties.effort.enum.includes(effort));
   const parsed=parseSwarmToolInput({action:"add",effort,members:[{name:"a",position:"Tester",group:"Testing",brief:"A",effort}]});
   assert.equal(parsed.members[0].effort,effort);assert.equal(parsed.effort,effort);
 }
 assert.throws(()=>parseSwarmToolInput({action:"model",effort:"turbo"}));
});
test("inheriting worker settings respects explicit overrides and model changes",()=>{
 const m={model:"model-a",effort:"persistent"};
 assert.equal(inheritEffort(m,m.model),"persistent");assert.equal(inheritEffort(m,"model-b"),"high");
 assert.equal(inheritEffort(m,m.model,undefined,"max"),"max");
 assert.equal(inheritEffort(m,m.model,"high","persistent"),"high");
});
test("advanced modes are validated against the running worker model catalog",async()=>{
 const server={request:catalog};
 await validateEfforts(server,[{model:"model-a",effort:"persistent"}]);
 await assert.rejects(validateEfforts(server,[{model:"model-b",effort:"persistent"}]),/不支持/);
 await assert.rejects(validateEfforts(server,[{model:"unknown",effort:"ultra"}]),/无法确认/);
 await validateEfforts({request:async()=>{throw Error("should not query")}},[{model:"model-b",effort:"xhigh"}]);
});
test("the snapshot distinguishes a requested setting from a worker report",async t=>{
 const store=new SwarmStore(":memory:");let notify;
 const client={onNotification(cb){notify=cb;return()=>{}},onUnexpectedExit(){return()=>{}},onBlockedInteractiveRequest(){return()=>{}},request:catalog};
 const runner=new LifecycleManager({store,appServer:client,router:new MentionRouter(store),workspaces:{detectGitRepoRoot:async()=>null},auth:{},getDaemonBaseUrl:()=>""});
 t.after(async()=>{await runner.shutdown();store.close()});
 const panel=new NativePanel(store,runner,"test","fixture-main");
 const d=(await panel.special("open_board",{project:process.cwd(),title:"Fixture",model:"model-a",user_requested:true,team_name:"Fixture",coordinator_effort:"persistent"})).structuredContent;
 assert.equal(d.members[0].effort,"persistent");
 store.addMember({swarmId:d.room,logicalName:"one",threadId:"fixture-worker",parentInstanceId:"coordinator#1",model:"model-a",effort:"persistent",sandboxMode:"read-only",workspaceMode:"inherit",workspacePath:process.cwd()});
 const worker=async()=> (await panel.special("view_state",{room:d.room})).structuredContent.members.find(m=>m.name==="one");
 assert.equal((await worker()).reported_effort,null);
 notify({method:"thread/settings/updated",params:{threadId:"fixture-worker",threadSettings:{model:"model-a",effort:"xhigh"}}});
 assert.equal((await worker()).reported_effort,"xhigh");assert.equal((await worker()).effort,"persistent");
 notify({method:"thread/settings/updated",params:{threadId:"fixture-worker",threadSettings:{model:"model-a",effort:"persistent"}}});
 assert.equal((await worker()).reported_effort,"persistent");
});
