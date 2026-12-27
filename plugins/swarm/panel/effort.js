// Shared by the standard panel and the optional local adapter.
(()=>{
  const labels=Object.freeze({none:"无",minimal:"最低",low:"低",medium:"中",high:"高",xhigh:"特高",max:"Max",ultra:"Ultra",persistent:"持续 ∞"});
  const label=v=>Object.hasOwn(labels,v)?labels[v]:"未报告";
  const describe=m=>{
    if(!m)return "未报告";
    const requested=m.effort,actual=m.reported_effort;
    if(m.name==="coordinator")return label(actual||requested);
    if(actual&&requested&&actual!==requested)return label(actual)+"（请求 "+label(requested)+"）";
    if(actual)return label(actual)+" · 已回传";
    return requested?label(requested)+" · 已请求":"未报告";
  };
  const model=m=>(m.model||"模型未报告")+" · 思考强度 "+describe(m);
  function render(members){
    const header=document.querySelector(".header-row")||document.querySelector("main > header");
    if(!header)return;
    let strip=document.getElementById("swarm-efforts");
    if(!strip){
      strip=document.createElement("div");strip.id="swarm-efforts";
      strip.setAttribute("aria-label","思考强度");
      strip.style.cssText="display:flex;align-items:center;flex-wrap:wrap;font-size:12px;line-height:1.6;gap:3px 10px;color:var(--sw-fg-muted,var(--muted,#68727a));padding-block:2px;overflow-wrap:anywhere";
      header.after(strip);
    }
    const roster=members.filter(m=>m.status!=="retired");
    const summary=JSON.stringify(roster.map(m=>[m.name,m.model,m.effort,m.reported_effort]));
    if(strip.dataset.key===summary)return;
    strip.dataset.key=summary;
    strip.replaceChildren();
    const caption=document.createElement("span");caption.textContent="思考强度";strip.append(caption);
    for(const m of roster){
      const chip=document.createElement("span");
      chip.style.cssText="max-width:100%;display:inline-flex;flex-wrap:wrap;align-items:baseline;gap:4px";
      chip.title=model(m);
      const who=document.createElement("span");who.textContent=m.name==="coordinator"?"主会话":"@"+m.name;
      const val=document.createElement("b");val.textContent=describe(m);
      val.style.cssText="font-weight:550;color:var(--sw-fg,var(--fg,currentColor))";
      chip.append(who,val);strip.append(chip);
    }
  }
  window.SwarmEffort=Object.freeze({render,model,describe});
})();
