// One address, one bee. Only presentation fields change case, never message bodies.
(() => {
  "use strict";
  function project(d) {
    if (!Array.isArray(d?.members)) return d;
    const team=d.team;
    const current=team?.roster;
    const inTeam=m=>!current||current.some(x=>x.instance_id&&m.instance_id?x.instance_id===m.instance_id:
      (x.route??x.name)===(m.route??m.name));
    const live=d.archived?d.members:d.members.filter(m=>m.status!=="retired"&&m.phase!=="killed"&&inTeam(m));
    const names=new Map(live.map(m=>[m.route??m.name,m.handle||(
      m.name!=="coordinator" && m.display_name?.toLowerCase()===m.name ? m.display_name : m.name)]));
    const ids=new Map(live.filter(m=>m.instance_id).map(m=>[m.instance_id,m.route??m.name]));
    const route=id=>ids.get(id)??id;
    const view=n=>names.get(n)??n;
    const person=m=>({...m,route:m.route??m.name,name:view(m.route??m.name),display_name:view(m.route??m.name)});
    // Pins survive renames and name reuse. Re-project cached posts from
    // the original instance ids instead of assigning old traffic to a new bee.
    return {...d,members:live.map(person),member_count:live.length,posts:(d.posts??[]).map(p=>{
      const sender=p.sender_id?route(p.sender_id):p.sourceName??p.sender;
      const targets=p.target_ids?.map(route)??p.targets??p.to??[];
      const direct=p.direct_ids?.map(route)??p.directRoutes??p.direct;
      return {...p,sourceName:sender,targets,sender:view(sender),to:targets.map(view),
        ...(Array.isArray(direct)?{directRoutes:direct,direct:direct.map(view)}:{})};
    }),team:team&&{...team,roster:team.roster.map(person),
      groups:team.groups.map(g=>({...g,members:g.members.map(view)})),
      tasks:team.tasks.map(j=>({...j,owner:view(j.owner)})),
      handoffs:(team.handoffs??[]).map(h=>({...h,from:view(h.from),to:view(h.to)}))}};
  }
  // Locally installed hive artwork takes precedence. The basic renderer
  // uses a self-contained pixel icon with an identity-stable accent.
  function beeSrc(n){
    if(window.SwarmHive?.beeSrc)return window.SwarmHive.beeSrc(n);
    const leader=n==="coordinator";
    let h=0; for(const ch of n)h=((h*31)+ch.charCodeAt(0))>>>0;
    const color=leader?"#f0a52e":["#7295ff","#23bc9a","#e381a7","#a28bef","#f2794b","#44b3db","#876cde"][h%7];
    const crown=leader?'<path fill="#efa321" d="M4 2h2v1h1V1h2v2h1V2h2v3H4z"/>':"";
    const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 22 18" shape-rendering="crispEdges">'+
      '<path fill="#a2d4ee" d="M9 8V4h3V3h2v4l2-3h4v3h-2v2H9z"/>'+crown+
      '<path fill="#493623" d="M3 6h11v1h3v2h2v2h2v1h-2v2h-3v1h-2v1H5v-1H3v-2H1V8h2z"/>'+
      '<path fill="#ffcb46" d="M4 7h5v7H4v-1H3V8h1zm8 1h2v7h-2zm4 1h1v4h-1z"/>'+
      '<path fill="#392a28" d="M4 9h1v2H4zm3 0h1v2H7z"/><path fill="'+color+'" d="M8 7h3v8H8z"/></svg>';
    return "data:image/svg+xml,"+encodeURIComponent(svg);
  }
  window.SwarmIdentity=Object.freeze({project,beeSrc});
  const style=document.createElement("style");
  style.textContent=`
  #sw-team{--ink:var(--sw-fg,var(--fg,currentColor));--hint:var(--sw-fg-muted,var(--muted,#777));
    --rule:var(--sw-line,var(--line,#8884));--paper:var(--sw-card,var(--bg,Canvas));
    --wash:color-mix(in srgb,var(--ink) 4%,transparent);color:var(--ink);
    min-width:0;flex:none;padding-block:5px 2px;container-type:inline-size;position:relative;z-index:2;
    font-size:12px;line-height:1.45}
  #members.sw-filtered .o2-mcoord, #sw-team[hidden],#sw-team [hidden]{display:none!important}
  #sw-team *{box-sizing:border-box}
  #sw-team button,#sw-team summary{display:inline-flex;align-items:center;gap:5px;background:none;
    color:var(--hint);padding:4px 6px;border:0;border-radius:7px;cursor:pointer;font:inherit;
    min-width:0;line-height:1.4;white-space:nowrap}
  #sw-team :is(button,summary):hover,#sw-team button[aria-pressed=true],#sw-team details[open]>summary{
    background:var(--wash);color:var(--ink)}
  #sw-team :is(button,summary):focus-visible{outline:2px solid currentColor;outline-offset:-2px}
  #sw-team .tm-top,#sw-team .tm-who{display:flex;align-items:center;gap:6px;min-width:0}
  #sw-team .tm-top{min-height:24px;color:var(--hint)}
  #sw-team .tm-mode{display:flex;align-items:center;gap:8px;margin:4px 0;min-width:0}
  #sw-team .tm-mode-label{color:var(--hint);font-size:11px;flex:none}
  #sw-team .tm-modes{display:flex;min-width:0;align-items:center;border-radius:9px;gap:1px;background:var(--wash);
    border:1px solid var(--rule);padding:2px;max-width:100%}
  #sw-team .tm-modes button{display:inline-flex;justify-content:center;gap:4px;padding:3px 8px;line-height:16px;
    font-size:11.5px;font-weight:500;border-radius:6px;transition:background-color .16s,color .16s}
  #sw-team .tm-modes svg{flex:none;width:13px;height:13px}
  #sw-team .tm-modes [aria-pressed=true]{color:var(--ink);background:var(--paper);box-shadow:0 1px 3px #0002,0 0 0 .5px var(--rule)}
  #sw-team .tm-modes [aria-pressed=true] svg{color:light-dark(#137465,#7adcc1)}
  #sw-team .tm-modes [aria-busy=true]{opacity:.62}
  #sw-team .tm-pending{color:var(--hint);font-size:11px;margin-top:3px;overflow-wrap:anywhere}
  #sw-team .tm-origin{font-variant-numeric:tabular-nums;white-space:nowrap;color:var(--hint);font-size:11px}
  @container (max-width:278px){
    #sw-team .tm-mode-label{display:none}
    #sw-team .tm-modes button{padding-inline:5px}
  }
  @container (max-width:215px){#sw-team .tm-modes svg{display:none}}
  @container (max-width:179px){#sw-team .tm-modes{flex-wrap:wrap}}
  #sw-team .tm-fold{font-weight:600;color:var(--ink);padding-left:0;flex-shrink:1;max-width:68%;overflow:hidden}
  #sw-team .tm-title{display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
  #sw-team .tm-pencil{width:24px;height:24px;padding:3px;justify-content:center;flex:none}
  #sw-team .tm-pencil svg{width:14px;height:14px}
  #sw-team .tm-top{gap:3px}#sw-team .tm-summary{padding-left:4px}
  #sw-team .tm-fold:before{flex:none}
  #sw-team .tm-fold:before{content:"";width:5px;height:5px;border-right:1.5px solid currentColor;
    border-bottom:1.5px solid currentColor;transform:rotate(45deg);margin:0 4px 3px 3px}
  #sw-team .tm-fold[aria-expanded=false]:before{transform:rotate(-45deg);margin-bottom:0}
  #sw-team .tm-summary{font-variant-numeric:tabular-nums;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1}
  #sw-team .tm-menu{margin-left:auto;position:relative}
  #sw-team summary{list-style:none;font-weight:600;letter-spacing:1px;padding:2px 7px}
  #sw-team summary::-webkit-details-marker{display:none}
  #sw-team .tm-actions{position:absolute;right:0;top:calc(100% + 3px);z-index:6;display:grid;min-width:125px;
    width:max-content;max-width:min(220px,90cqw);max-height:38vh;overflow:auto;background:var(--paper);
    border:1px solid var(--rule);padding:4px;border-radius:11px;box-shadow:0 6px 22px #0002}
  #sw-team .tm-actions button{color:var(--ink);padding:6px 9px;text-align:left;white-space:normal;overflow-wrap:anywhere}
  #sw-team .tm-actions .tm-close{color:var(--sw-error,var(--warn,#bd4949))}
  #sw-team .tm-names{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(158px,100%),1fr));
    gap:6px;max-height:min(33vh,192px);overflow:auto;scrollbar-width:thin;min-width:0;margin-top:5px}
  #sw-team button.tm-card{display:grid;grid-template-columns:32px minmax(0,1fr);gap:8px;align-items:center;
    padding:8px 9px;min-width:0;background:var(--wash);border-radius:11px;text-align:left}
  #sw-team button.tm-card:is(:hover,[aria-pressed=true]){box-shadow:inset 0 0 0 1px var(--rule);background:color-mix(in srgb,var(--ink) 7%,transparent)}
  #sw-team .tm-face{display:grid;place-items:center;position:relative;width:32px;height:32px}
  #sw-team .tm-bee{display:block;width:32px;height:auto;image-rendering:pixelated;object-fit:contain}
  #sw-team .tm-dot{position:absolute;right:0;bottom:0;background:#93999e;width:7px;height:7px;border-radius:50%;
    box-shadow:0 0 0 1.5px var(--paper)}
  #sw-team [data-state=working] .tm-dot{background:#24ad7e}
  #sw-team [data-state=queued] .tm-dot{background:#6496e6}
  #sw-team :is([data-state=blocked],[data-state=review]) .tm-dot{background:#ee914a}
  #sw-team .tm-copy{display:grid;min-width:0;gap:2px}
  #sw-team .tm-name{color:var(--ink);font-weight:600;font-size:13px;overflow:hidden;text-overflow:ellipsis}
  #sw-team .tm-effort{font-size:11px;margin-left:auto;color:var(--hint);flex:none}
  #sw-team .tm-task{display:block;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;color:var(--hint)}
  #sw-team .tm-affiliation .tm-tag{color:var(--team-ink);font-weight:550}
  #sw-team .tm-affiliation .tm-tag:before{content:"";display:inline-block;width:5px;height:5px;margin-right:4px;
    vertical-align:2px;border-radius:50%;background:currentColor}
  #sw-team .tm-affiliation{grid-column:1/-1;max-width:100%;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;
    font-size:10.5px;font-weight:500;color:var(--hint);opacity:.9}
  #sw-team .tm-summary{min-width:0}
  #sw-team .tm-top .tm-fold{max-width:42%;min-width:22px}
  #sw-team .tm-menu{flex:none}
  #sw-team .tm-detail{padding:8px 4px 3px;color:var(--hint);max-height:110px;overflow:auto;overflow-wrap:anywhere;white-space:pre-wrap}
  #sw-team .tm-warning{display:flex;gap:6px;align-items:center;padding:5px 8px;margin:3px 0 1px;
    font-size:11px;line-height:1.5;white-space:normal;overflow-wrap:anywhere;background:color-mix(in srgb,#e2a636 11%,transparent);
    color:light-dark(#83520c,#f8cc87);border-radius:8px}
  #sw-team .tm-warning svg{flex:none;width:14px;height:14px;stroke:currentColor;stroke-width:1.35;stroke-linecap:round;fill:none}
  #sw-team .tm-note{color:var(--hint);overflow-wrap:anywhere;padding-top:3px}
  #sw-team .tm-empty{margin-right:auto}
  #sw-team .tm-work{font-size:11px;margin-top:3px;min-width:0;max-width:100%;overflow-wrap:anywhere}
  #sw-team .tm-work>summary{display:flex;gap:6px;letter-spacing:normal;padding:4px 5px;color:var(--hint);font-weight:500}
  #sw-team .tm-work>summary:before{content:"";border:solid currentColor;border-width:0 1.4px 1.4px 0;padding:2px;transform:rotate(-45deg);flex:none}
  #sw-team .tm-work[open]>summary:before{transform:rotate(45deg);margin-top:-2px}
  #sw-team .tm-work>summary strong{color:var(--ink);font-weight:600}
  #sw-team .tm-work-area{flex:1;max-width:100%;overflow:hidden;text-overflow:ellipsis}
  #sw-team .tm-work-count{font-variant-numeric:tabular-nums;flex:none}
  #sw-team .tm-work-count[data-pending=yes]{color:light-dark(#935107,#f5bc72)}
  #sw-team .tm-work-body{background:var(--wash);border-radius:9px;padding:5px 9px;margin:3px 0 5px;max-height:min(28vh,206px);overflow:auto;scrollbar-width:thin;overscroll-behavior:contain}
  #sw-team .tm-work-row{display:grid;grid-template-columns:minmax(0,24%) minmax(0,1fr);gap:7px;padding:5px 0;line-height:1.55;white-space:normal}
  #sw-team .tm-work-row+.tm-work-row{border-top:1px solid var(--rule)}
  #sw-team .tm-work-row>span:first-child{color:var(--hint)}
  #sw-team .tm-work-row>span:last-child{white-space:pre-line}
  #sw-team .tm-work-row[data-issue=yes]>span:first-child{color:light-dark(#935107,#f5bc72)}
  @container (max-width:206px){#sw-team .tm-work-row{grid-template-columns:minmax(0,1fr);gap:0}#sw-team .tm-work-count{max-width:45%;overflow:hidden;text-overflow:ellipsis}}
  @container (min-width:650px){
    #sw-team .tm-names.tm-four{grid-template-columns:minmax(182px,1.12fr) repeat(3,minmax(0,1fr))}
    #sw-team .tm-four .tm-task{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;white-space:normal;overflow-wrap:anywhere}
    #sw-team .tm-four .tm-card{align-items:start}
    #sw-team .tm-four .tm-face{margin-top:2px}}
  @container (min-width:486px) and (max-width:649px){
    #sw-team .tm-names.tm-four{grid-template-columns:repeat(2,minmax(0,1fr))}
    #sw-team .tm-names.tm-three{grid-template-columns:minmax(176px,1.1fr) repeat(2,minmax(0,1fr))}}
  @container (min-width:206px) and (max-width:485px){#sw-team .tm-names:not(.tm-single){grid-template-columns:repeat(2,minmax(0,1fr))}}
  @container (max-width:362px){
    #sw-team button.tm-card{padding:7px;gap:5px;grid-template-columns:26px minmax(0,1fr)}
    #sw-team .tm-name{font-size:12px}
    #sw-team .tm-bee,#sw-team .tm-face{width:26px;height:23px}
    #sw-team .tm-who{gap:3px}}
  @container (min-width:206px) and (max-width:321px){
    #sw-team .tm-names:not(.tm-single) .tm-card{display:grid;grid-template-columns:minmax(0,1fr) auto;
      grid-template-rows:22px auto;gap:3px;padding:6px 7px;position:relative}
    #sw-team .tm-names:not(.tm-single) :is(.tm-copy,.tm-who){display:contents}
    #sw-team .tm-names:not(.tm-single) .tm-face{position:absolute;top:5px;left:6px}
    #sw-team .tm-names:not(.tm-single) .tm-name{grid-area:1/1/2/3;padding-left:29px}
    #sw-team .tm-names:not(.tm-single) .tm-task{grid-area:2/1;font-size:11px}
    #sw-team .tm-names:not(.tm-single) .tm-effort{grid-area:2/2;font-size:11px}
    #sw-team .tm-names:not(.tm-single) .tm-long{display:none}}
  @container (max-width:236px){
    #sw-team .tm-names:not(.tm-single) .tm-name{font-size:11px;padding-left:25px;letter-spacing:-.15px}
    #sw-team .tm-names:not(.tm-single) :is(.tm-bee,.tm-face){width:22px;height:20px}}
  `;
  document.head.append(style);
  function el(tag,cls,text){
    const x=document.createElement(tag);x.className=cls;
    if(text!==undefined)x.textContent=text;
    return x;
  }
  function btn(text,action,cls=""){
    const b=el("button",cls,text); b.type="button";
    b.addEventListener("click",action);return b;
  }
  function labelUnit(unit){
    if(!unit)return "";
    return unit.target+(unit.cells?"!"+unit.cells:"")+(unit.span?" ["+unit.span.start+"–"+unit.span.end+"]":"")+
      (unit.part?" · "+unit.part:"");
  }
  function summarizeReceipt(r){
    const proof=r?.receipt;if(!proof)return [];
    const state={report:"成员自报",coordinator:"协调者复核",user:"用户已确认"}[r.decision];
    return [labelUnit(r.unit),[r.source==="coordinator"?"协调者补完":null,state,r.brief?"任务书 v"+r.brief:null,"#"+r.reply].filter(Boolean).join(" · "),
      proof.artifact,proof.before&&proof.after?proof.before+" → "+proof.after:null,
      ...Object.entries(proof.checks||{}).map(([name,value])=>name+" · "+value),r.evidence].filter(Boolean);
  }
  window.SwarmWork=Object.freeze({labelUnit,summarizeReceipt});
  function projectBrief(d,visible,prior){
    const p=d.team?.project_work;
    if(!p)return;
    const b=p.brief,box=el("details","tm-work"),summary=el("summary","");
    box.dataset.room=d.room;box.open=!!prior?.open;
    const area=el("span","tm-work-area",p.areas.map(a=>a.label).join(" · "));
    area.title=area.textContent;
    const count=el("span","tm-work-count",p.review?p.review+" 待验":p.delivered+" 已交付");
    count.dataset.pending=p.review?"yes":"no";
    summary.append(el("strong","",b?"任务书 v"+b.version:"成果"),area,count);
    const list=el("div","tm-work-body");
    const row=(key,value,issue=false)=>{
      const item=el("div","tm-work-row");item.dataset.issue=issue?"yes":"no";
      item.append(el("span","",key),el("span","",value));list.append(item);
    };
    if(b){
      row("目标",b.goal);row("验收",b.criteria);
      if(p.areas.length>1)row("领域",area.textContent);
      for(const r of b.rules)row(r.key,(r.area?(p.areas.find(a=>a.id===r.area)?.label||r.area)+" · ":"")+r.value);
      if(b.version>1)row("本次更新",b.changes.at(-1).updated.join("、"));
    }
    const names=new Map(visible.map(m=>[m.instance_id,m.name]));
    for(const m of visible){
      const w=m.work_item;
      if(!w||m.name==="coordinator")continue;
      const pieces=[w.stage,w.academic_stage,labelUnit(w.unit),w.reason,w.next&&"下一项 · "+w.next.summary].filter(Boolean);
      if(pieces.length)row(m.name,pieces.join("\n"),!!w.report||w.stage==="受阻"||w.stage==="交付待验");
    }
    for(const r of [...p.recent].reverse()){
      if(selected&&!names.has(r.owner))continue;
      const name=names.get(r.owner)||r.owner.split("#")[0];
      row(name+" · T"+r.job,summarizeReceipt(r).join("\n"));
    }
    if(!list.children.length)row("进度","等待第一项交付");
    box.append(summary,list);root.append(box);
    if(prior?.open)list.scrollTop=prior.scroll;
  }
  let folded=false,selected="",detail="",previous="",lastRoom="",root=null,status="",lastRevision;
  const menu=()=>root?.querySelector(".tm-menu[open]");
  document.addEventListener("click",e=>{const m=menu();if(m&&!m.contains(e.target))m.open=false});
  document.addEventListener("keydown",e=>{
    const m=menu();if(m&&e.key==="Escape"){m.open=false;m.querySelector("summary").focus();e.preventDefault()}
  });
  let lastData,lastSend,lastChange,changing=false;
  const modeName=mode=>mode==="native"?"原生子智能体":"独立线程";
  function modeSwitch(d,change,ask){
    const value=d.team?.worker_mode??d.worker_mode;
    if(!value||!change||!d.empty&&(d.archived||!d.team?.enabled))return;
    const line=el("div","tm-mode");
    const group=el("div","tm-modes");
    group.setAttribute("role","group");
    group.setAttribute("aria-label","新增成员的运行方式");
    line.append(el("span","tm-mode-label","新增成员"),group);
    const waiting=d.team?.pending_native||[];
    for(const mode of ["native","independent"]){
      const label=modeName(mode);
      const b=btn("",async()=>{
        if(changing||mode===value||lastRoom!==d.room)return;
        if(waiting.length){status="先同步待加入的原生子智能体，再切换模式。";previous="";render(lastData,lastSend,lastChange);return}
        changing=true;
        b.setAttribute("aria-busy","true");
        const key=d.room;
        try{
          const saved=await change({worker_mode:mode,...(d.room?{room:d.room,revision:d.team.revision}:{})});
          if(!saved?.saved||saved.worker_mode!==mode)throw Error("未收到保存结果，请核对看板。");
          if(lastRoom!==key)return;
          if(lastData.empty)lastData={...lastData,worker_mode:mode};
          else if(lastData.team&&saved.revision>=lastData.team.revision)
            lastData={...lastData,team:{...lastData.team,worker_mode:mode,revision:saved.revision}};
          status="";
        }catch(err){
          if(lastRoom===key)status=String(err.message||err).includes("TEAM_CHANGED")?"团队已更新，请核对后再切换。":String(err.message||"暂时无法切换。").slice(0,108);
        }finally{
          changing=false;
          if(lastRoom===key){previous="";render(lastData,lastSend,lastChange);root.querySelector(".tm-modes [aria-pressed=true]")?.focus({preventScroll:true})}
        }
      });
      b.dataset.mode=mode;b.setAttribute("aria-pressed",String(mode===value));
      b.title=(mode==="native"?"由主会话使用 Codex 原生子智能体":"由插件创建独立 Codex 线程")+"。只影响新加入的成员，不启动任务。";
      b.innerHTML=mode==="native"?
        '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" aria-hidden="true"><circle cx="8" cy="3" r="1.9"/><circle cx="3.5" cy="12.5" r="1.9"/><circle cx="12.5" cy="12.5" r="1.9"/><path d="M8 5v2.4M3.5 10.6V9q0-1.6 1.6-1.6h5.8q1.6 0 1.6 1.6v1.6"/></svg>':
        '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" aria-hidden="true"><rect x="1.5" y="4.5" width="10" height="9.5" rx="2"/><path d="M5 2h7q2.5 0 2.5 2.5v6"/></svg>';
      b.append(el("span","",label));group.append(b);
    }
    root.append(line);
    const pending=waiting.length?"待确认加入 · "+waiting.map(p=>p.name).join("、"):"";
    if(pending||d.native_sync_issue){
      const note=el("div","tm-pending",d.native_sync_issue||pending);
      note.setAttribute("role","status");
      note.append(btn("核对",e=>ask(e,"仅核对当前团队原生子智能体。用 list_agents 和 native_sync 确认已加入成员。对确定创建失败的名额用 cancel_unstarted 清理，不新建、不派工、不停止已有成员。")));
      root.append(note);
    }
  }
  document.addEventListener("swarm-scope-change",()=>{
    if(lastData){
      previous="";detail="";folded=false;render(lastData,lastSend,lastChange);
    }
  });
  function render(d,send,change){
    lastData=d;lastSend=send;lastChange=change;
    const anchor=document.querySelector(".header-row,main > header");
    if(!anchor)return;
    if(lastRoom!==d.room){lastRoom=d.room;selected="";detail="";folded=false;status="";previous=""}
    if(!root||!root.isConnected){
      root=el("section","");root.id="sw-team";root.setAttribute("aria-label","蜂群成员");
      anchor.after(root);previous="";
    }
    selected=window.SwarmScope?.name||"";
    const team=d.team,disabled=!!d.archived||!!team?.closed_at_ms;
    if(lastRevision!==team?.revision){lastRevision=team?.revision;status=""}
    const members=d.members.filter(m=>m.status!=="retired");
    const people=disabled&&team&&d.members?.length?window.SwarmProfile.people(d):team?.roster??members.map(m=>({...m,instance_id:m.agent_id||m.name,state:m.status==="active"?"working":m.status}));
    // This is a room-wide, passive warning. Filtering or folding the roster
    // never changes the count, posts a message, or starts an extra turn.
    const workerCount=people.filter(m=>m.name!=="coordinator"&&m.status!=="retired").length;
    const warning=disabled||d.empty||workerCount<=3?"":"已有 "+workerCount+" 名 worker，并行工作可能加快额度消耗。";
    const mark=JSON.stringify([d.room,disabled,d.empty,warning,d.title,d.worker_mode,team?.worker_mode,team?.pending_native,team?.project_work,d.native_sync_issue,d.profile_editor,team?.team_name,team?.group_label,team?.revision,team?.paused,team?.groups,people,
      members.map(m=>[m.name,m.effort,m.reported_effort,m.model]),folded,selected,detail,status,!!window.SwarmHive?.beeSrc]);
    if(previous===mark)return;
    previous=mark;
    const refresh=()=>render(d,send,change);
    const ask=async(e,text)=>{
      const button=e.currentTarget;
      if(button.disabled)return;
      if(!send){status="请在当前会话发送「"+text+"」";refresh();return}
      button.disabled=true;
      try{await send("$swarm "+text+(d.room?" [room "+d.room+"]":""));if(previous===mark)status="请求已发送"}
      catch{if(previous===mark)status="请在当前会话发送「"+text+"」"}
      if(previous===mark)refresh();
    };
    const restore=root.querySelector(".tm-names")?.scrollTop||0;
    const top=el("div","tm-top");
    const prior=root.querySelector(".tm-warning");
    const oldWork=root.querySelector(".tm-work");
    const workView=oldWork?.dataset.room===d.room?{open:oldWork.open,scroll:oldWork.querySelector(".tm-work-body")?.scrollTop||0}:null;
    root.replaceChildren(top);
    modeSwitch(d,change,ask);
    if(warning){
      const note=prior||el("div","tm-warning");
      note.setAttribute("role","status");
      note.title="统计当前蜂群在队的 worker，包含待命成员，不含主 Agent。实际并发取决于同时工作的成员数。";
      if(!prior){
        note.innerHTML='<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6.8 2.5a1.4 1.4 0 0 1 2.4 0l5.3 9.3a1.4 1.4 0 0 1-1.2 2.1H2.7a1.4 1.4 0 0 1-1.2-2.1zM8 6v3.4M8 11.6v.1"/></svg>';
        note.append(el("span","",warning));
      }else if(note.lastChild.textContent!==warning)note.lastChild.textContent=warning;
      root.append(note);
    }
    const start=()=>btn("打开蜂群",e=>ask(e,d.worker_mode?
      "打开蜂群，使用"+modeName(d.worker_mode)+"，按当前目标分工并保留这支团队。":"打开蜂群，按当前目标分工并保留这支团队。"));
    if(d.empty){
      top.append(el("span","tm-empty","本对话还没有团队"),start());
      if(status)root.append(el("div","tm-note",status));return;
    }
    if(!team?.groups.some(g=>g.name===selected))selected="";
    const chosen=team?.groups.find(g=>g.name===selected);
    const visible=people.filter(m=>!chosen||chosen.members.includes(m.name));
    const running=visible.filter(m=>m.state==="working"&&m.name!=="coordinator").length;
    const queued=team?.tasks.filter(j=>j.state==="queued"&&visible.some(m=>m.name===j.owner)).length;
    const fold=btn("",
      ()=>{folded=!folded;refresh();root.querySelector(".tm-fold").focus()},"tm-fold");
    const title=team?.team_name||(disabled?"历史记录":"蜂群");
    fold.append(el("span","tm-title",title));fold.setAttribute("aria-expanded",String(!folded));
    fold.title=title+" · "+(folded?"展开成员":"收起成员");fold.disabled=document.body.classList.contains("sc-view");top.append(fold);
    if(team&&!disabled&&d.profile_editor){
      const pen=btn("",()=>window.SwarmProfile.editTeam(),"tm-pencil");
      pen.setAttribute("aria-label","修改团队名和分类称呼");pen.title="修改团队名和分类称呼";
      pen.innerHTML='<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" aria-hidden="true"><path d="M3 10 11 2l3 3-8 8-4 1zM9 4l3 3"/></svg>';
      top.append(pen);
    }
    if(team)window.SwarmScope.mount(top);
    const summary=[(chosen?visible.length+"/"+people.length:visible.length)+" 人",!disabled&&running&&running+" 在做",
      !disabled&&queued&&queued+" 项待办"].filter(Boolean).join(" · ");
    const counts=el("span","tm-summary",(disabled?"历史 · ":team?.paused?"已暂停 · ":"")+summary);
    counts.title=counts.textContent;top.append(counts);
    if(!team&&!disabled)top.append(start());
    if(team&&!disabled){
      const options=el("details","tm-menu"),toggle=el("summary","","···");
      toggle.title="管理团队";toggle.setAttribute("aria-label","管理团队");
      const actions=el("div","tm-actions");options.append(toggle,actions);top.append(options);
      if(!disabled){
        const close=btn("关闭蜂群",e=>{
          if(close.dataset.confirm!=="yes"){
            close.textContent="确认关闭";close.dataset.confirm="yes";return;
          }
          ask(e,"关闭本对话的蜂群，保留历史，不打断进行中的成员。");
        },"tm-close");
        options.addEventListener("toggle",()=>{if(!options.open){close.textContent="关闭蜂群";delete close.dataset.confirm}});
        actions.append(btn(team.paused?"继续派工":"暂停派工",e=>ask(e,team.paused?"检查队列并继续原团队。":"暂停团队后续派工，保留当前进度。")),close);
      }
    }
    if(status){const msg=el("div","tm-note",status);msg.setAttribute("role","status");root.append(msg)}
    if(!folded&&team?.project_work)projectBrief(d,visible,workView);
    if(folded||!visible.length)return;
    const grid=el("div","tm-names "+(["","tm-single","tm-pair","tm-three","tm-four"][visible.length]||""));
    let lines=null;
    for(const m of visible){
      const model=members.find(x=>x.name===m.name)??m;
      const address=m.name,id=m.instance_id;
      const state=disabled?"closed":m.state;
      const statusText=(!disabled&&m.work_item?.stage)||({standby:"待命",working:"工作中",blocked:"受阻",review:"待核对",queued:"已安排",closed:"已归档"})[state]||"待命";
      const task=window.SwarmProfile?.activity({...model,...m},d)||(m.task===d.title&&address==="coordinator"?m.responsibility||"分工、整合与验收":
        m.task&&m.task!==model.workspace?m.task:m.responsibility)||"等待分工";
      const card=btn("",()=>{if(window.SwarmProfile&&d.profile_editor){window.SwarmProfile.open(address);return}detail=detail===id?"":id;refresh();
        Array.from(root.querySelectorAll(".tm-card")).find(b=>b.dataset.member===address)?.focus({preventScroll:true})
      },"tm-card "+(team?"tm-person":"tm-regular"));
      const source=m.worker_mode||model.worker_mode;
      if(source)card.dataset.mode=source;
      card.dataset.member=address;card.dataset.state=state;
      card.setAttribute("aria-pressed",String(detail===id));
      const face=el("span","tm-face"),img=el("img","tm-bee");
      img.alt="";img.src=beeSrc(address);img.width=32;img.height=26;
      const dot=el("span","tm-dot");dot.title=statusText;face.append(img,dot);
      const copy=el("span","tm-copy"),who=el("span","tm-who");
      const level=window.SwarmEffort.compact(model);
      const effort=el("span","tm-effort",level);effort.title=window.SwarmEffort.model(model);
      if(level.startsWith("持续 "))effort.replaceChildren(el("span","tm-long","持续 "),level.slice(3));
      const activity=window.SwarmProfile?task:["blocked","review"].includes(state)?statusText+" · "+task:task;
      who.append(el("span","tm-name",address),effort);
      copy.append(who,el("span","tm-task",activity));
      const labels=window.SwarmScope.labels(m.name);
      const mixed=source&&people.some(other=>other.worker_mode&&source!==other.worker_mode);
      if(mixed||source&&source!==team?.worker_mode)labels.unshift(source==="native"?"原生":"独立");
      if(labels.length&&(!selected||mixed||source&&source!==team?.worker_mode)){
        const line=el("span","tm-affiliation");
        labels.forEach((label,i)=>{
          if(i)line.append(" · ");
          const tag=el("span","tm-tag",label);
          tag.style.setProperty("--team-ink",window.SwarmScope.tone(label));
          line.append(tag);
        });
        line.title=line.textContent;copy.append(line);
      }card.append(face,copy);
      card.title="@"+address+(source?" · "+modeName(source):"")+" · "+statusText+"\n"+task+"\n"+effort.title+(d.profile_editor?"\n点击查看与编辑":"");
      card.setAttribute("aria-label",card.title);grid.append(card);
      if(detail===id){
        lines=["@"+address+" · "+statusText+" · "+effort.title,task];
        if(m.responsibility&&task!==m.responsibility)lines.push("长期职责 · "+m.responsibility);
        for(const j of team?.tasks??[])if(j.owner===address&&j.state==="queued")
          lines.push("待办 T"+j.id+" · "+j.text+(j.after.length?"（等待 "+j.after.map(n=>"T"+n).join("、")+"）":""));
        if(m.last_error_code)lines.push("受阻 · "+m.last_error_code);
      }
    }
    root.append(grid);grid.scrollTop=restore;
    if(lines)root.append(el("div","tm-detail",lines.join("\n")));
  }
  function relay(room,m,text){
    if(!m.native_path||!m.instance_id)throw Error("原生成员尚未绑定，请先核对成员。");
    return "$swarm 请仅转达给当前蜂群原生子智能体 "+m.native_path+" [room "+room+"] [instance "+m.instance_id+
      "]。核实仍为同一人。工作中用 send_message，待命时用 followup_task，不要创建替代成员或公开原文。\n"+text;
  }
  window.SwarmTeam=Object.freeze({render,relay});
})();
