// One in-memory filter for the projected member names in the current room.
(() => {
  "use strict";
  let room="",term="",selected="",groups=new Map(),total=0,editable=false,notifying=false;
  let root,back,trigger,caption,menu;
  // Shared accents are keyed by department, never by whichever worker happens
  // to be first. Removing one department must not recolour all its neighbours.
  const tones=new Map();
  const tone=name=>tones.get(name)||"currentColor";
  function syncTones(next,reset){
    if(reset)tones.clear();
    for(const name of tones.keys())if(!next.has(name))tones.delete(name);
    const used=new Set(tones.values());
    let i=0;
    for(const name of next.keys()){
      if(tones.has(name))continue;
      let accent;
      do{
        const hue=([181,284,48,235,343,130][i%6]+17*Math.floor(i/6))%360;i++;
        accent="light-dark(oklch(47% .105 "+hue+"),oklch(79% .105 "+hue+"))";
      }while(used.has(accent));
      used.add(accent);tones.set(name,accent);
    }
  }

  function changed(){
    // A synchronous redraw can feed the same snapshot back through sync().
    if(notifying)return;
    notifying=true;
    try{document.dispatchEvent(new Event("swarm-scope-change"))}
    finally{notifying=false}
  }
  function sync(d){
    const team=d.team,switched=room!==d.room;
    const archived=!!(d.archived||team?.closed_at_ms||team?.enabled===false);
    const people=team?.roster??d.members??[];
    const roster=new Set(people.filter(m=>archived||m.status!=="retired").map(m=>m.name));
    if(archived)for(const m of d.members??[])roster.add(m.name);
    const next=new Map();
    for(const group of team?.groups??[]){
      const members=new Set(group.members.filter(n=>roster.has(n)));
      if(members.size)next.set(group.name,members);
    }
    const before=groups.get(selected),after=next.get(selected);
    const reset=switched||!after;
    const dirty=before&&(reset||before.size!==after.size||[...before].some(n=>!after.has(n)));
    const canEdit=!!(team&&d.profile_editor&&!archived);
    if(menu&&(switched||editable!==canEdit||!next.size)){
      close();menu.replaceChildren();delete menu.dataset.key;
    }
    syncTones(next,switched);
    room=d.room;term=team?.group_label||"";groups=next;total=roster.size;editable=canEdit;
    if(reset)selected="";
    reflect();
    if(menu&&!menu.hidden)fill();
    if(dirty)changed();
  }
  function choose(name){
    const next=groups.has(name)?name:"";
    close();
    if(next===selected)return;
    selected=next;reflect();changed();
  }
  const allows=name=>!selected||groups.get(selected).has(name);
  const matches=(sender,to)=>allows(sender)||(to??[]).some(n=>n==="all"||n==="@all"||allows(n));
  const labels=name=>[...groups].filter(([,members])=>members.has(name)).map(([label])=>label);

  function reflect(){
    if(!root)return;
    root.hidden=!groups.size&&!editable;
    root.classList.toggle("sw-in-group",!!selected);
    back.hidden=!selected;
    const text=selected||(term&&groups.size?term:"分组");
    trigger.style?.setProperty("--sw-accent",tone(selected));
    if(caption.textContent!==text)caption.textContent=text;
    trigger.title=selected?"当前分组 · "+selected+"，切换分组":groups.size?"筛选分组":"管理分组";
    trigger.setAttribute("aria-label",trigger.title);
    trigger.setAttribute("aria-haspopup",groups.size?"menu":"dialog");
    trigger.classList.toggle("sw-picked",!!selected);
  }
  function close(focus=false){
    if(!menu||menu.hidden)return;
    menu.hidden=true;
    trigger.setAttribute("aria-expanded","false");
    if(focus)trigger.focus({preventScroll:true});
  }
  function manage(){
    close(true);
    if(editable)window.SwarmProfile?.editGroups?.();
  }
  function element(tag,cls,text){
    const node=document.createElement(tag);
    node.className=cls;
    if(text!=null)node.textContent=text;
    return node;
  }
  function button(cls,fn){
    const node=element("button",cls);
    node.type="button";node.addEventListener("click",fn);
    return node;
  }
  function fill(){
    const entries=[["",total],...[...groups].map(([name,members])=>[name,members.size])];
    // Polls and ordinary roster updates must not interrupt keyboard navigation.
    const key=JSON.stringify([entries,selected,editable,term]);
    if(menu.dataset.key===key)return;
    const restore=menu.contains(document.activeElement);
    menu.dataset.key=key;menu.replaceChildren();
    for(const [name,count] of entries){
      const row=button("sw-option",()=>{choose(name);trigger.focus({preventScroll:true})});
      row.setAttribute("role","menuitemradio");
      row.setAttribute("aria-checked",String(selected===name));
      row.title=name||"全队";
      if(name){
        const dot=element("span","sw-dot");
        dot.setAttribute("aria-hidden","true");dot.style.color=tone(name);
        row.append(dot);
      }
      row.append(element("span","sw-label",name||(selected?"全队 · 清除筛选":"全队")),
        element("span","sw-count",count+" 人"));
      menu.append(row);
    }
    if(editable){
      const edit=button("sw-manage",manage);
      edit.setAttribute("role","menuitem");edit.textContent=term?"管理分组 · "+term:"管理分组";menu.append(edit);
    }
    if(restore)menu.querySelector('[aria-checked="true"]')?.focus();
  }
  function open(){
    if(!groups.size){manage();return}
    // The trigger is between the title and the activity summary. Clamp the
    // menu against the full header even when a very short title puts it left.
    if(root.style)root.style.setProperty("--sw-anchor",trigger.offsetLeft+"px");
    fill();menu.hidden=false;trigger.setAttribute("aria-expanded","true");
    menu.querySelector('[aria-checked="true"]')?.focus();
  }
  function backToTeam(){
    choose("");
    trigger.focus({preventScroll:true});
  }
  function escape(e){
    if(e.key!=="Escape"||e.repeat||e.isComposing||e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey||
       !root.isConnected||(!selected&&menu.hidden))return;
    const target=e.target===document?document.activeElement:e.target;
    // Check before the host closes its own menu. A single Escape should
    // dismiss just the topmost layer, even if that layer restores focus.
    if(target?.closest?.('input,textarea,select,[role="textbox"],[contenteditable]:not([contenteditable="false"]),dialog')||
       document.querySelector('dialog[open],#sw-team .tm-menu[open],[role="dialog"]:not(dialog,[hidden],.hidden,[aria-hidden="true"])'))return;
    e.preventDefault();
    e.stopPropagation();
    if(!menu.hidden)close(true);
    else backToTeam();
  }
  function keydown(e){
    if(menu.hidden){
      if(e.target!==trigger)return;
      if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();open()}
      if(e.key==="Delete"&&selected){e.preventDefault();backToTeam()}
      return;
    }
    const items=[...menu.children],i=items.indexOf(e.target),n=items.length;
    const next={ArrowDown:(i+1)%n,ArrowUp:(i+n-1)%n,Home:0,End:n-1}[e.key];
    if(Number.isInteger(next)){e.preventDefault();items[next].focus()}
  }
  function mount(top){
    if(!root){
      const style=document.createElement("style");
      style.textContent=`
#sw-team .tm-top:has(>.sw-scope){position:relative}
#sw-team .sw-scope{display:flex;align-items:center;gap:4px;flex:none;min-width:0;max-width:min(116px,30%)}
#sw-team .sw-scope.sw-in-group{max-width:min(248px,54%)}
#sw-team .sw-scope .sw-back{flex:none;padding:4px 7px;font-weight:600;color:var(--ink);background:var(--wash);
 box-shadow:inset 0 0 0 1px var(--rule);border-radius:7px}
#sw-team .sw-scope .sw-back:hover{background:color-mix(in srgb,var(--ink) 10%,transparent)}
@container (max-width:350px){
 #sw-team .tm-top:has(>.sw-scope:not([hidden])) .tm-fold{max-width:34%}
 #sw-team .tm-top:has(>.sw-scope.sw-in-group) :is(.tm-fold,.tm-pencil){display:none}
 #sw-team .sw-scope.sw-in-group{max-width:calc(100% - 88px)}
}
@container (max-width:242px){
 #sw-team .tm-top:has(>.sw-scope.sw-in-group) .tm-summary{display:none}
 #sw-team .sw-scope.sw-in-group{max-width:calc(100% - 42px)}
 #sw-team .sw-scope .sw-back{padding-inline:4px}
}
#sw-team .sw-scope .sw-trigger{display:flex;min-width:0;max-width:100%;gap:3px;padding:3px 5px;border-radius:7px}
#sw-team .sw-scope .sw-trigger:is(.sw-picked,[aria-expanded=true]){color:var(--ink);background:var(--wash);box-shadow:inset 0 0 0 1px var(--rule)}
#sw-team .sw-scope .sw-dot,#sw-team .sw-scope .sw-trigger.sw-picked:before{content:"";width:6px;height:6px;
 flex:none;border-radius:50%;background:currentColor}
#sw-team .sw-scope .sw-trigger.sw-picked:before{color:var(--sw-accent)}
#sw-team .sw-scope .sw-label{min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
#sw-team .sw-scope .sw-mark{flex:none;text-align:center;width:12px;color:var(--hint)}
#sw-team .sw-scope .sw-list{position:absolute;left:clamp(0px,var(--sw-anchor,0px),max(0px,100% - 220px));top:calc(100% + 4px);z-index:8;padding:4px;
 width:min(220px,100%,calc(100vw - 18px));max-height:min(54vh,352px);overflow:auto;
 scrollbar-width:thin;border:1px solid var(--rule);border-radius:11px;background:var(--paper);box-shadow:0 7px 22px #0002}
#sw-team .sw-scope .sw-list button{display:flex;width:100%;color:var(--ink);gap:7px;padding:7px 8px;text-align:left}
#sw-team .sw-scope .sw-list .sw-option:before{content:"";display:block;width:12px;flex:none}
#sw-team .sw-scope .sw-list .sw-option[aria-checked=true]{background:var(--wash);font-weight:600}
#sw-team .sw-scope .sw-list .sw-option[aria-checked=true]:before{content:"✓"}
#sw-team .sw-scope .sw-count{color:var(--hint);font-variant-numeric:tabular-nums;margin-left:auto;flex:none;font-weight:400}
#sw-team .sw-scope .sw-list .sw-manage{margin-top:3px;padding-left:27px;color:var(--hint);white-space:normal;overflow-wrap:anywhere;box-shadow:0 -1px var(--rule)}
#sw-team .sw-scope .sw-list .sw-manage:hover{color:var(--ink)}
`;
      document.head.append(style);
      root=element("div","sw-scope");
      back=button("sw-back",backToTeam);
      back.textContent="← 返回全队";
      back.setAttribute("aria-label","返回全队");
      back.title="返回全队（Esc）";
      caption=element("span","sw-label");
      const mark=element("span","sw-mark","▾");
      mark.setAttribute("aria-hidden","true");
      trigger=button("sw-trigger",()=>menu.hidden?open():close());
      trigger.setAttribute("aria-expanded","false");trigger.append(caption,mark);
      menu=element("div","sw-list");menu.hidden=true;
      menu.setAttribute("role","menu");menu.setAttribute("aria-label","分组筛选");
      root.append(back,trigger,menu);root.addEventListener("keydown",keydown);
      const outside=e=>{if(!root.contains(e.target))close()};
      document.addEventListener("click",outside);
      document.addEventListener("focusin",outside);
      document.addEventListener("keydown",escape,true);
    }
    if(root.parentNode!==top)top.append(root);
    reflect();
  }
  window.SwarmScope=Object.freeze({sync,get name(){return selected},get term(){return term},tone,choose,allows,matches,labels,mount});
})();
