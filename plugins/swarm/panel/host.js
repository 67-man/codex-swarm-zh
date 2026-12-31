/* Swarm · Codex MCP Apps host for the local Antigravity native sidecar.
   The original renderer owns all board, roster, hive and replay markup. */
(() => {
  "use strict";
  const get = id => document.getElementById(id);
  const pending = new Map();
  const ready = Promise.withResolvers();
  const state = {room:"", members:[], posts:[], title:"", project:"", archived:false, last:0};
  let next=0, mode="inline", closed=false, label="", route="", recipient="", version=0, lastChange="", lastSeen=0;
  let rosterKey="",viewKey="";
  let shareView=false, lastView="", loaded=false;
  function reportView() {
    if(!shareView||closed||document.hidden||!state.room||!window.SwarmHive)return;
    const active=document.querySelector(".tabs .tab.active");
    const pane=get("swarm-title");
    if(!active||!pane||pane.getBoundingClientRect().width<1||!pane.textContent)return;
    const data={renderer:"Antigravity swarm_board 2.43.1",locale:document.documentElement.lang,labels:[...document.querySelectorAll(".tabs .tab:not(.hidden)")].map(t=>t.firstChild.textContent),bees:state.members.length,rosterSize:state.members.length,sidebarButton:get("codex-expand")?.textContent.trim(),tab:active.dataset.tab,mode,
      workerMode:state.team?.worker_mode,nativeWorkers:state.members.filter(m=>m.worker_mode==="native").length,teamMode:!!state.team?.enabled,workerWarning:!!document.querySelector("#sw-team .tm-warning"),profileEditor:!!state.editable,graphRenderer:"orbit",graphBuild:"0.2.0-beta.16",graphStyle:document.getElementById("sw-comb")?.dataset.design,graphVersion:state.runtime||null,networkReady:!!document.querySelector("#sw-comb .sc-links"),groupCount:state.team?.groups?.length||0,graphGroups:document.querySelectorAll("#sw-comb .sc-group").length,filtered:!!window.SwarmScope.name,
      graphMotion:get("sw-comb")?.dataset.motion,flowLinks:document.querySelectorAll("#sw-comb .sc-current").length,graphBees:document.querySelectorAll("#sw-comb .sp-bee").length,graphControls:document.querySelectorAll("#sw-comb input,#sw-comb .sc-transport").length,combCells:document.querySelectorAll("#sw-comb .sc-cell").length,combLinks:document.querySelectorAll("#sw-comb .sc-edge").length,combActive:document.body.classList.contains("sc-view"),teamCards:document.querySelectorAll("#sw-team .tm-person").length,
      tabs:[...document.querySelectorAll(".tabs .tab:not(.hidden)")].map(t=>t.dataset.tab),
      teamBees:document.querySelectorAll("#sw-team .tm-person img.tm-bee").length,effortRow:!!document.querySelector(".tm-effort")?.offsetHeight,effortCount:document.querySelectorAll(".tm-effort").length,width:window.innerWidth,overflow:document.documentElement.scrollWidth>window.innerWidth+1};
    const str=JSON.stringify(data); if(str===lastView)return;
    lastView=str;
    rpc("ui/update-model-context",{structuredContent:data}).catch(()=>{});
  }
  const ui = { toggleConversation };
  const host = window.sidecar = {conversationId:"",fetch:fetchSidecar,ui};
  const notify = (method,params={}) => parent.postMessage({jsonrpc:"2.0",method,params},"*");
  function rpc(method,params) {
    if(closed) return Promise.reject(Error("面板已关闭"));
    const id=++next;
    return new Promise((yes,no)=>{
      const timer=setTimeout(()=>{pending.delete(id);no(Error("Codex 未响应"));},12000);
      pending.set(id,{yes,no,timer});
      parent.postMessage({jsonrpc:"2.0",id,method,params},"*");
    });
  }
  function value(out) {
    if(out?.isError)throw Error(out.content?.[0]?.text || "工具不可用");
    return out?.structuredContent ?? JSON.parse(out?.content?.[0]?.text || "{}");
  }
  function theme(c={}) {
    if(c.theme&&document.documentElement.dataset.theme!==c.theme){
      const root=document.documentElement;
      const dark=c.theme==="dark";
      const scheme=dark?{"background":"#1b1c1d","foreground":"#e3e3e3","secondary-foreground":"#c4c7c5","card":"#222427","secondary":"#34373a","muted":"#2a2c2f","muted-foreground":"#a8aaad","placeholder":"#8e9298","border":"rgba(255,255,255,.10)","card-border":"rgba(255,255,255,.13)","primary":"#a8c7fa","primary-foreground":"#062e6f","error":"#f2b8b5"}:{};
      for(const k of Object.keys(dark?scheme:host.darkKeys||{})){
        if(dark)root.style.setProperty("--"+k,scheme[k]);else root.style.removeProperty("--"+k);
      }
      if(dark)host.darkKeys=scheme;
      root.dataset.theme=dark?"dark":"light";
    }
    if(c.displayMode){
      mode=c.displayMode==="fullscreen"?"fullscreen":"inline";
      const action=get('codex-expand');
      if(action&&action.getAttribute("aria-expanded")!==String(mode==="fullscreen")){
        const expanded=mode==="fullscreen";
        action.title=expanded?"收起侧边栏":"打开侧边栏";
        action.querySelector("span").textContent=action.title;
        action.setAttribute("aria-expanded",String(expanded));
        action.setAttribute("aria-label",action.title);
        action.querySelector("path").setAttribute("d",expanded?"M9.5 2v12M4 6l2 2-2 2":"M9.5 2v12M6 6 4 8l2 2");
      }
    }
  }
  function update(d) {
    d=window.SwarmIdentity.project(d);
    const send=async text=>{
      const ack=await rpc("ui/message",{role:"user",content:[{type:"text",text}]});
      if(ack?.isError)throw Error("未发送");
    };
    const changeMode=async args=>{
      const out=value(await rpc("tools/call",{name:"set_worker_mode",arguments:args}));
      if(out?.board?.room===state.room&&out.board&&out.board.after===state.last)update(out.board);
      lastSeen=0;
      return out;
    };
    if(d.empty){state.title=d.title;state.archived=true;window.SwarmTeam.render(d,send,changeMode);return}
    if(!d.room||!Array.isArray(d.members)||!Array.isArray(d.posts))throw Error("缺少蜂群数据");
    if(state.room && d.room!==state.room) throw Error("当前面板属于另一个蜂群");
    // The sidecar can poll before the MCP handshake. Its per-frame key must
    // stay stable or the second poll resets the tab the user just selected.
    // All actual reads and writes use the bound room returned by the host.
    if(!state.room)state.room=d.room;
    if(d.team&&state.team&&d.team.revision<state.team.revision)return;
    if(state.archived&&!d.archived&&state.team?.closed_at_ms)return;
    // Delayed host notifications can repeat the original zero-cursor
    // response long after polling has delivered newer immutable posts.
    if(d.total<state.last)return;
    if(d.after>state.last)throw Error("缺少较早的消息");
    const identities=JSON.stringify(d.members.map(m=>[m.route,m.name,m.instance_id,m.status==="retired"]));
    if(rosterKey!==identities&&state.posts.length)
      state.posts=window.SwarmIdentity.project({members:d.members,posts:state.posts}).posts;
    const rosterChanged=!!rosterKey&&rosterKey!==identities;
    rosterKey=identities;
    for(const post of d.posts)if(post.seq>state.last){state.posts.push(post);state.last=post.seq}
    state.runtime=d.runtime_version;state.team=d.team;state.editable=!!d.profile_editor;
    const snapshotKey=JSON.stringify([d.room,d.title,d.members,d.archived,d.team,d.profile_editor,
      d.worker_count,d.warning,d.native_sync_issue,state.last,!!window.SwarmHive?.beeSrc]);
    if(snapshotKey===viewKey)return;
    viewKey=snapshotKey;
    window.SwarmProfile.bind({...d,posts:state.posts},{
      call:async(name,args)=>value(await rpc("tools/call",{name,arguments:args})),
      refresh:async board=>{
        if(board?.room===state.room&&board.after===state.last)update(board);
        lastSeen=0;await sync();reportView();
      },
      notice,send,message:m=>toggleConversation(m.agent_id||m.name)
    });
    window.SwarmTeam.render(d,send,changeMode);
    state.members=d.members;state.title=d.title;state.project=d.project;state.archived=!!d.archived;
    if(get("codex-person")?.open&&recipient&&!state.members.some(m=>m.instance_id===recipient&&m.status!=="retired")){
      get("codex-body").readOnly=true;get("codex-send").disabled=true;
      get("codex-error").textContent="原收件人已离队。无法发送，可先复制草稿。";
    }
    // The host's original feed does not render internal team revisions.
    // Avoid re-ingesting the whole message history for an invisible change.
    const mark=JSON.stringify([state.members.map(m=>[m.instance_id,m.name,m.agent_id,m.model,m.effort,
      m.reported_effort,m.next_settings,m.status,m.lastRead,m.wake,m.workspace,m.task]),
      state.title,state.last,state.archived,d.team?.groups]);
    if(mark!==lastChange){version++;lastChange=mark}
    if(rosterChanged&&loaded){
      document.dispatchEvent(new CustomEvent("swarm-roster-change",{detail:adapted()}));
      requestAnimationFrame(reportView);
    }
  }
  async function sync(){
    if(closed||document.hidden)return;
    if(Date.now()-lastSeen<650)return;
    for(let batch=0;batch<12;batch++){
      const cursor=state.last;
      const d=value(await rpc("tools/call",{name:"view_state",arguments:{room:state.room,after:cursor,mode,graph_motion:window.SwarmComb.motion()}}));
      update(d);
      lastSeen=Date.now();
      if(state.last>=d.total||cursor===state.last)break;
    }
  }
  function adapted(){
    const names=state.members.map(m=>m.name);
    const channels=new Set(),postStats=new Map(),edges=new Map();
    const messages=state.posts.map(p=>{
      const seq=p.seq,agent=p.sender,text=String(p.body??""),ts=Number(p.ts);
      const time=Number.isFinite(ts)?new Date(ts).toISOString():"";
      const recipients=p.to||[];
      const all=recipients.includes("all")||!!p.broadcast;
      const mentions=Array.from(new Set(recipients.filter(x=>names.includes(x))));
      const channel=p.channel||"main";
      if(channel!=="main")channels.add(channel);
      const stats=postStats.get(agent)||{posts:0};
      postStats.set(agent,{posts:stats.posts+1,lastPostSeq:seq,lastPostTime:time,lastPostTs:ts});
      for(const to of all?names:mentions){
        if(to===agent)continue;
        const k=agent+"\0"+to, e=edges.get(k)||{from:agent,to,count:0,direct:0,viaAll:0};
        e.count++;if(mentions.includes(to))e.direct++;else e.viaAll++;edges.set(k,e);
      }
      return {seq,agent,text,time,ts,mentions,all,...(channel!=="main"?{channel}:{})};
    });
    const members=state.members.map(m=>{
      const lead=m.name==="coordinator", killed=!lead&&m.status==="retired"&&!state.archived;
      const last=m.lastRead||0;
      const role=lead?"coordinator":/^(monitor|narrator)(-\d+)?$/.test(m.route)?m.route.split("-")[0]:"worker";
      const active=!state.archived&&!killed&&m.status==="active";
      return {name:m.name,conversation_id:m.agent_id||m.name,model:window.SwarmEffort.model(m),role,
        wake_mode:m.wake||"mentions",status:killed?"killed":active?"working":"waiting",wait_since:0,
        last_read_seq:last,unread:Math.max(0,state.last-last),last_nudged_seq:0,last_park_blocked_seq:0,killed,
        steps:0,activity:active&&m.task!==m.workspace?m.task||"":"",activityKind:"",replied:state.archived&&lead,replyAsk:"",
        narrator:role==="narrator",roleWorker:role!=="worker"&&!lead,failure:null,transcriptMtime:0,workspace_mode:m.workspace||"inherit",
        ...(postStats.get(m.name)||{posts:0,lastPostSeq:0,lastPostTime:"",lastPostTs:null})};
    }).sort((a,b)=>Number(b.role==="coordinator")-Number(a.role==="coordinator")||a.name.localeCompare(b.name));
    return {conversationId:state.room,swarm:state.room,id:state.room,member:"coordinator",title:state.title,dir:state.project,
      etag:String(version),rosterKey:JSON.stringify(names),head:state.last,messages,members,
      channels:[...channels].map(name=>({name})),edges:[...edges.values()],graphTab:true,
      view:{exists:false,json:null,html:null},allowedFiles:{},urlHosts:[],narrator:null,narratorState:"none",
      systemAttention:state.members.filter(m=>m.status==="blocked").map(m=>({id:m.name,kind:"error",member:m.name,text:m.task||"受阻"}))};
  }
  async function fetchSidecar(input) {
    const u=new URL(input,"https://local.invalid/");
    if(u.pathname==="/narrator_bootstrap.js")return {ok:true,text:async()=>""};
    if(u.pathname!=="/api/swarm")return {ok:false,status:404};
    await ready.promise;
    if(state.room)await sync();
    if(!loaded){loaded=true;document.addEventListener("click",()=>setTimeout(reportView,180));}
    requestAnimationFrame(()=>requestAnimationFrame(reportView));
    const d=u.searchParams.get("etag")===String(version)?
      {unchanged:true,swarm:state.room,member:"coordinator",conversationId:state.room,etag:String(version)}:adapted();
    return {ok:true,json:async()=>d};
  }
  function notice(text){
    const el=get("toast");
    if(el){el.textContent=text;el.classList.remove("hidden");setTimeout(()=>el.classList.add("hidden"),5000)}
  }
  function toggleConversation(id) {
    const member=state.members.find(m=>(m.agent_id||m.name)===id);
    if(!member)return;
    const box=get("codex-person");
    if(!box||box.open)return;
    label=member.name;route=member.route;recipient=member.instance_id;
    get("codex-name").textContent="@"+label;
    get("codex-model").textContent=window.SwarmEffort.model(member);
    get("codex-body").value="";get("codex-body").readOnly=false;get("codex-send").disabled=false;
    get("codex-error").textContent=member.worker_mode==="native"?"原生指令将交给主会话转达，正文在主会话可见。":"";
    get("codex-send").textContent=member.worker_mode==="native"?"交给主会话":"发送";
    const history=get("codex-history");history.replaceChildren();
    if(state.editable&&member.status!=="retired"){
      const details=document.createElement("button");details.type="button";details.className="ghost-btn sm";
      details.textContent="成员资料";details.onclick=()=>{box.close();window.SwarmProfile.open(label)};history.append(details)
    }
    if(member.task&&member.task!==member.workspace){const task=document.createElement("p");task.textContent=member.task;history.append(task)}
    for(const p of state.posts.filter(p=>p.sender===label||p.to?.includes(label)||p.to?.includes("all")).slice(-80)){
      const row=document.createElement("div"),who=document.createElement("strong"),body=document.createElement("div");
      who.textContent=p.sender+"  #"+p.seq;body.textContent=p.body;
      row.append(who,body);history.append(row);
    }
    get("codex-form").hidden=state.archived||member.status==="retired";
    box.showModal();history.scrollTop=history.scrollHeight;
  }
  document.addEventListener("DOMContentLoaded",()=>{
    get("codex-expand").addEventListener("click",async e=>{
      const b=e.currentTarget;if(b.disabled)return;b.disabled=true;
      try{
        const target=mode==="fullscreen"?"inline":"fullscreen";
        const r=await rpc("ui/request-display-mode",{mode:target});
        if(r.mode!==target)throw Error("当前客户端未切换显示模式");
        theme({displayMode:r.mode});lastSeen=0;reportView();
        // Report the new placement now without skipping the next feed tick.
        if(state.room){await sync();lastSeen=0}
      }catch(e){notice(e.message)}finally{b.disabled=false}
    });
    get("codex-close").onclick=()=>get("codex-person").close();
    get("codex-form").addEventListener("submit",async e=>{
      e.preventDefault();
      const text=get("codex-body").value.trim();if(!text)return;
      if(state.archived||get("codex-form").hidden||recipient&&!state.members.some(m=>m.instance_id===recipient&&m.status!=="retired")){
        get("codex-error").textContent="原收件人已离队，请重新选择。";return;
      }
      const send=get("codex-send");send.disabled=true;
      try{
        const target=state.members.find(m=>m.instance_id===recipient);
        if(target?.worker_mode==="native"){
          const prompt=window.SwarmTeam.relay(state.room,target,text);
          const ack=await rpc("ui/message",{role:"user",content:[{type:"text",text:prompt}]});
          if(ack?.isError)throw Error("主会话未接受该指令");
          get("codex-person").close();notice("已交给主会话，等待原生子智能体接收");return;
        }
        if(label==="coordinator"){
          const ack=await rpc("ui/message",{role:"user",content:[{type:"text",text}]});
          if(ack?.isError)throw Error("主会话未接受该消息");
        }else{
          const out=value(await rpc("tools/call",{name:"direct_message",arguments:{room:state.room,name:route,instance_id:recipient,text}}));
          if(!["steered","started"].includes(out.delivery))throw Error("无法确认送达");
        }
        get("codex-person").close();notice("已转交 @"+label);
      }catch(e){get("codex-error").textContent=e.message}finally{send.disabled=get("codex-body").readOnly}
    });
    theme({displayMode:mode});
  });
  window.addEventListener("message",event=>{
    if(event.source!==parent||event.data?.jsonrpc!=="2.0")return;
    const m=event.data;
    if(m.id!=null&&!m.method&&pending.has(m.id)){
      const p=pending.get(m.id);pending.delete(m.id);clearTimeout(p.timer);
      if(m.error)p.no(Error(m.error.message));else p.yes(m.result);return;
    }
    if(m.method==="ui/notifications/host-context-changed")theme(m.params);
    if(m.method==="ui/notifications/tool-result"){
      try{
        const d=value(m.params);update(d);ready.resolve();
        if(!d.empty&&d.initial_view==="network"){
          // This is a one-shot navigation request, never a polling default.
          const show=()=>{
            const tab=get("tabbtn-graph");
            if(!tab||tab.classList.contains("hidden")||!get("swarm-title")?.textContent)return false;
            if(!tab.classList.contains("active"))tab.click();
            requestAnimationFrame(reportView);return true;
          };
          let tries=0;
          const open=()=>{if(!closed&&!show()&&++tries<60)setTimeout(open,80)};
          requestAnimationFrame(open);
        }
      }catch(err){notice(err.message)}
    }
    if(m.method==="ui/resource-teardown"){
      closed=true;
      for(const p of pending.values()){clearTimeout(p.timer);p.no(Error("Closed"))}pending.clear();
      parent.postMessage({jsonrpc:"2.0",id:m.id,result:{}},"*");
    }
  });
  // All content is local. Keep exports in the original in-place GIF preview.
  window.open=()=>null;
  document.addEventListener("click",e=>{
    const a=e.target.closest?.("a");if(!a)return;
    if(!a.download||!a.href.startsWith("blob:"))e.preventDefault();
  },true);
  rpc("ui/initialize",{protocolVersion:"2026-01-26",appInfo:{name:"swarm",version:"2.43.1"},appCapabilities:{}})
    .then(r=>{shareView=!!r.hostCapabilities?.updateModelContext;theme(r.hostContext);notify("ui/notifications/initialized");notify("ui/notifications/size-changed",{height:560})})
    .catch(e=>notice(e.message));
})();
