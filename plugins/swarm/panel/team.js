// Shared team roster. Keep user text out of markup and routing identifiers.
(() => {
  const style = document.createElement("style");
  style.textContent = `
  #sw-team{--tm-fg:var(--sw-fg,var(--fg,currentColor));--tm-muted:var(--sw-fg-muted,var(--muted,#777));
    --tm-line:var(--sw-border,var(--line,#8884));--tm-wash:color-mix(in srgb,var(--tm-fg) 4%,transparent);
    display:flex;flex-direction:column;gap:7px;min-width:0;flex:none;padding-block:3px;
    color:var(--tm-fg);font:12px/1.4 var(--sw-font,inherit);container-type:inline-size}
  #sw-team[hidden],#sw-team [hidden]{display:none!important}
  #sw-team .tm-top,#sw-team .tm-groups,#sw-team .tm-who{display:flex;align-items:center;gap:6px;min-width:0}
  #sw-team .tm-top{flex-wrap:wrap;font-size:12px}
  #sw-team button{display:inline-flex;align-items:center;background:transparent;border:1px solid transparent;
    padding:3px 7px;color:var(--tm-muted);border-radius:7px;cursor:pointer;font:inherit;font-size:12px;line-height:1.4;min-width:0}
  #sw-team button:hover,#sw-team button[aria-pressed=true]{background:var(--tm-wash);color:var(--tm-fg);border-color:var(--tm-line)}
  #sw-team button:focus-visible{outline:2px solid currentColor;outline-offset:-2px}
  #sw-team .tm-summary{margin-right:auto;color:var(--tm-muted);font-variant-numeric:tabular-nums}
  #sw-team .tm-names{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(142px,100%),1fr));gap:6px;
    max-height:min(29vh,225px);overflow:auto;scrollbar-width:thin;min-width:0}
  #sw-team button.tm-person{display:block;text-align:left;min-width:0;padding:7px 9px;border-color:var(--tm-line);
    background:var(--tm-wash);border-radius:10px;white-space:normal}
  #sw-team button.tm-person:hover{border-color:var(--tm-muted)}
  #sw-team .tm-name{color:var(--tm-fg);font-weight:600;font-size:13px;white-space:nowrap}
  #sw-team .tm-status{font-size:11px;margin-left:auto;white-space:nowrap}
  #sw-team .tm-status:before{content:"";background:currentColor;width:6px;height:6px;display:inline-block;border-radius:50%;margin-right:4px;vertical-align:1px}
  #sw-team .tm-status[data-state=working]{color:light-dark(#187556,#77d8b0)}
  #sw-team .tm-status[data-state=review],#sw-team .tm-status[data-state=blocked]{color:light-dark(#9c551a,#f6b46b)}
  #sw-team .tm-task{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;
    white-space:normal;overflow-wrap:anywhere;margin-top:3px;line-height:1.45}
  #sw-team .tm-groups{overflow:auto;scrollbar-width:thin}
  #sw-team .tm-groups button{flex:none;white-space:nowrap}
  #sw-team .tm-dot{font-size:10px;color:var(--tm-muted);font-weight:400}
  #sw-team .tm-detail{padding:7px 9px;border-left:2px solid var(--tm-line);color:var(--tm-muted);max-height:100px;overflow:auto;overflow-wrap:anywhere;white-space:pre-wrap}
  #sw-team .tm-note{color:var(--tm-muted);overflow-wrap:anywhere;font-size:12px}
  #sw-team .tm-empty{font-size:13px;padding:10px 0}
  @container (max-width:330px){#sw-team .tm-names{grid-template-columns:repeat(2,minmax(0,1fr))}#sw-team button.tm-person{padding:6px}}
  `;
  document.head.append(style);
  const el = (tag,cls,text) => {
    const x=document.createElement(tag); x.className=cls;
    if(text!==undefined)x.textContent=text;
    return x;
  };
  function btn(text,action,cls=""){
    const b=el("button",cls,text); b.type="button";
    b.addEventListener("click",action); return b;
  }
  let folded=false, selected="", detail="", previous="", lastRoom="";
  let root=null, status="";
  function render(d,send) {
    const anchor=document.getElementById("swarm-efforts")||document.querySelector(".header-row,main > header");
    if(!anchor)return;
    if(lastRoom!==d.room){lastRoom=d.room;selected="";detail="";folded=false;status="";previous=""}
    if(!root||!root.isConnected){
      root=el("section",""); root.id="sw-team";root.setAttribute("aria-label","团队模式");
      anchor.after(root); previous="";
    }
    const team=d.team;
    const disabled=!!d.archived || !!team?.closed_at_ms;
    root.hidden=!team && !d.empty && disabled;
    if(root.hidden){previous="";return}
    const mark=JSON.stringify([d.room,disabled,d.empty,team?.revision,team?.roster,folded,selected,detail,status]);
    if(previous===mark)return;
    previous=mark;
    const top=el("div","tm-top");
    const refresh=()=>render(d,send);
    const ask=async (e,text)=>{
      const button=e.currentTarget;
      if(button.disabled)return;
      if(!send){status="请在当前会话发送「"+text+"」";refresh();return}
      button.disabled=true;
      try{await send("$swarm "+text+(d.room?" [room "+d.room+"]":""));status="已交给主 Agent，等待更新"}
      catch{status="请在当前会话发送「"+text+"」"}
      if(previous===mark)refresh();
    };
    root.replaceChildren(top);
    if(!team){
      if(d.empty)top.append(el("strong","tm-empty","本对话还没有团队"));
      top.append(btn("开启团队模式",e=>ask(e,"开启团队模式，按当前目标分工并保留这支团队。")));
      if(status)root.append(el("div","tm-note",status));
      return;
    }
    const people=team.roster;
    top.append(el("strong","",disabled?"团队记录":team.paused?"团队 · 已暂停":"团队模式"),
      el("span","tm-summary",people.length+" 人 · "+team.tasks.filter(j=>j.state==="running").length+" 执行中 · "+team.tasks.filter(j=>j.state==="queued").length+" 待办"));
    if(!disabled){
      top.append(btn(team.paused?"继续":"暂停",e=>ask(e,team.paused?"检查队列并继续原团队。":"暂停团队后续派工，保留当前进度。")));
      top.append(btn("关闭团队",e=>{
        if(e.currentTarget.dataset.confirm!=="yes"){
          e.currentTarget.textContent="确认关闭";e.currentTarget.dataset.confirm="yes";return;
        }
        ask(e,"关闭本对话的团队模式，保留历史，不打断进行中的成员。");
      }));
    }
    top.append(btn(folded?"展开":"收起",()=>{folded=!folded;refresh()}));
    if(status){const msg=el("div","tm-note",status);msg.setAttribute("role","status");root.append(msg)}
    if(folded)return;
    if(!team.groups.some(g=>g.name===selected))selected="";
    if(team.groups.length){
      const groups=el("div","tm-groups");
      for(const g of [{name:"",members:people},...team.groups]){
        const b=btn((g.name||"全队")+" "+g.members.length,()=>{selected=g.name;detail="";refresh()});
        b.setAttribute("aria-pressed",String(g.name===selected));groups.append(b);
      }
      root.append(groups);
    }
    const chosen=team.groups.find(g=>g.name===selected);
    const grid=el("div","tm-names");
    const visible=people.filter(m=>!chosen||chosen.members.includes(m.name));
    for(const m of visible){
      const person=btn("",()=>{detail=detail===m.instance_id?"":m.instance_id;refresh()},"tm-person");
      person.setAttribute("aria-pressed",String(detail===m.instance_id));
      const who=el("span","tm-who"), name=el("span","tm-name",m.display_name);
      const state=disabled?"closed":m.state;
      const active=el("span","tm-status",({standby:"待命",working:"工作中",blocked:"受阻",review:"待核对",queued:"已安排",closed:"已归档"})[state]||"待命");
      active.dataset.state=state;
      who.append(name);
      if(m.name==="coordinator")who.append(el("span","tm-dot","主"));
      who.append(active);
      person.title=m.display_name+"  @"+m.name+"\n"+m.task;
      person.append(who,el("span","tm-task",m.task||m.responsibility));
      grid.append(person);
    }
    root.append(grid);
    const current=visible.find(m=>m.instance_id===detail);
    if(current){
      const lines=[current.display_name+"  @"+current.name,current.task];
      if(current.task!==current.responsibility)lines.push("长期职责 · "+current.responsibility);
      for(const j of team.tasks.filter(j=>j.owner===current.name&&j.state==="queued"))
        lines.push("待办 T"+j.id+" · "+j.text+(j.after.length?"（等待 "+j.after.map(n=>"T"+n).join("、")+"）":""));
      if(current.last_error_code)lines.push("受阻 · "+current.last_error_code);
      root.append(el("div","tm-detail",lines.join("\n")));
    }
  }
  window.SwarmTeam=Object.freeze({render});
})();
