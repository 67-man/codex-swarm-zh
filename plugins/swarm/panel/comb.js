// The overview and focused group use the same real, directed board history.
// Buttons stay mounted across polls. Only a drag or key press moves the camera.
(() => {
  "use strict";
  const {el,button,bee,people,open}=window.SwarmProfile;
  const {title,history,types,scene,traffic}=window.SwarmNetwork;
  const {layout,project,path,arrow,signal,at,clamp,TILT}=window.SwarmPlane;
  const scope=window.SwarmScope;
  const css=document.createElement("style");
  css.textContent=`
#tab-graph.sc-work>:not(#sw-comb),#sw-comb[hidden],
body.sc-view #sw-team :is(.tm-names,.tm-detail),
body.sc-view.sc-basic-graph main>:is(#area,#filters,#caption,#info,#send){display:none!important}
body.sc-view #sw-team .tm-fold:before{display:none}
body.sc-view #sw-team .tm-fold{pointer-events:none}
body.sc-view #sw-team .tm-top{gap:4px}
body.sc-view.sc-basic-graph #sw-comb{flex:1 1 auto;min-height:0}
#sw-comb,.sc-history{
 --sc-fg:var(--sw-fg,var(--fg,CanvasText));--sc-muted:var(--sw-fg-muted,var(--muted,GrayText));
 --sc-bg:var(--sw-bg,var(--bg,Canvas));--sc-border:var(--sw-line,var(--line,#8884));
 --sc-hover:light-dark(#eee3d7,#493b32);--sc-hover-fg:light-dark(#70431f,#f1d4b8);
 color:var(--sc-fg);font-size:13px;line-height:1.4}
#sw-comb{position:relative;min-width:0;max-width:100%;width:100%;overflow:auto;scrollbar-width:thin;
 isolation:isolate;background:transparent;overscroll-behavior:contain;scrollbar-color:var(--sc-border) transparent}
#sw-comb *{box-sizing:border-box}
#sw-comb .sc-scene{position:relative;isolation:isolate;margin:0 auto}
#sw-comb .sc-map{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:hidden;
 fill:none;stroke-linecap:round;stroke-linejoin:round}
#sw-comb .sc-scene{touch-action:none;user-select:none;-webkit-user-select:none;cursor:grab;outline:none}
#sw-comb .sc-scene:focus-visible{outline:1px solid var(--sc-border);outline-offset:-2px;border-radius:10px}
#sw-comb .sc-scene.sc-dragging,#sw-comb .sc-dragging *{cursor:grabbing!important}
#sw-comb .sc-route{stroke:var(--sc-fg);opacity:.4;transition:opacity .16s}
#sw-comb .sc-route.sc-dim{opacity:.085}
#sw-comb .sc-route.sc-hot{opacity:.86}
#sw-comb .sc-route .sc-line{stroke-width:var(--sc-weight)}
#sw-comb .sc-route[data-flow=block] .sc-line{stroke-dasharray:4 4}
#sw-comb .sc-arrow{stroke-width:1.35}
#sw-comb .sc-targets{pointer-events:none;stroke:transparent}
#sw-comb .sc-edge{pointer-events:stroke;stroke-width:14;cursor:pointer;outline:none}
#sw-comb .sc-light{stroke:light-dark(#4e5966,#f5f7fb);pointer-events:none;fill:none}
#sw-comb .sc-packet{fill:light-dark(#455262,#fff);stroke:none}
#sw-comb .sc-packet-outer{opacity:.19}
#sw-comb .sc-route .sc-live{stroke-width:2.15;opacity:.86;animation:sc-working 3.5s ease-in-out infinite}
@keyframes sc-working{50%{opacity:.24}}
@media(prefers-reduced-motion:reduce){#sw-comb .sc-route .sc-live{animation:none}}
#sw-comb .sc-hint{pointer-events:none;position:absolute;max-width:calc(100% - 6px);width:max-content;z-index:6;
 box-shadow:0 3px 16px #0001;border:1px solid var(--sc-border);padding:5px 9px;line-height:1.5;
 background:var(--sw-card,var(--sc-bg));color:var(--sc-fg);font-size:11.5px;border-radius:9px;overflow-wrap:anywhere}
#sw-comb .sc-hint[hidden]{display:none!important}
#sw-comb .sc-hint small{display:block;font-size:11px;color:var(--sc-muted)}
#sw-comb .sc-group{position:absolute;display:flex;gap:3px;align-items:center;justify-content:center;
 background:transparent;border:none;box-shadow:none;cursor:pointer;margin:0;padding:0 3px;
 border-radius:6px;color:var(--sc-muted);font-family:inherit;font-weight:500;font-size:11.5px;line-height:1.3;min-width:0}
#sw-comb .sc-group .sc-label{min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
#sw-comb .sc-group .sc-label:after{content:" ›";font-size:12px;opacity:.7}
#sw-comb .sc-group .sc-count{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;max-width:100%;
 color:var(--sc-muted);line-height:13px;white-space:nowrap;font-size:10.5px;font-weight:400}
#sw-comb .sc-stack{display:flex;align-items:center;justify-content:center;max-width:100%;width:min(70px,100%);isolation:isolate}
#sw-comb .sc-stack img{width:18px;flex:none;height:15px;object-fit:contain;image-rendering:pixelated}
#sw-comb .sc-stack img+img{margin-left:clamp(-17.8px,calc((100% - 18px)/max(1,var(--sc-icons) - 1) - 18px),0px)}
#sw-comb .sc-group.sc-compact{flex-direction:column;gap:2px;border-radius:12px;
 color:var(--sc-fg);font-weight:600;font-size:12.5px}
#sw-comb .sc-compact .sc-label{max-width:100%}
#sw-comb .sc-group:is(:hover,:focus-visible){background:color-mix(in srgb,var(--sc-fg) 5%,transparent);color:var(--sc-fg)}
#sw-comb .sc-group:focus-visible{outline:1px solid currentColor}
#sw-comb .sc-group *,#sw-comb .sc-chip *{pointer-events:none}
#sw-comb .sc-cell{position:absolute;display:grid;place-items:center;padding:0;margin:0;appearance:none;
 background:transparent;border:0;border-radius:10px;transform:none;translate:none;box-shadow:none;
 font:inherit;color:var(--sc-fg);cursor:pointer;overflow:visible;outline:none;touch-action:none;transition:none}
#sw-comb .sc-chip{display:inline-flex;align-items:center;justify-content:center;gap:5px;white-space:nowrap;
 background:transparent;max-width:100%;height:30px;min-width:0;border-radius:9px;padding:3px 7px;
 box-shadow:none;transition:background-color .16s,color .16s;pointer-events:none}
#sw-comb .sc-chip .sp-bee{width:25px;height:21px;object-fit:contain;image-rendering:pixelated;flex:none}
#sw-comb .sc-name{font-size:12.5px;font-weight:550;letter-spacing:.005em;overflow:hidden;text-overflow:ellipsis;min-width:0}
#sw-comb .sc-cell:is(:hover,:focus-visible,[aria-pressed=true]) .sc-chip{
 background:var(--sc-hover);color:var(--sc-hover-fg)}
#sw-comb .sc-cell:focus-visible .sc-chip{outline:1px solid currentColor;outline-offset:2px}
#sw-comb .sc-lead .sc-name{font-weight:650}
#sw-comb .sc-cell:active{transform:none}
#sw-comb .sc-dense .sc-chip{padding:2px 5px;gap:4px}
#sw-comb .sc-dense .sp-bee{width:21px;height:17px}
#sw-comb .sc-dense .sc-name{font-size:12px}
#sw-comb .sc-mini .sc-chip{flex-direction:column;height:40px;padding:2px 1px;gap:2px}
#sw-comb .sc-mini .sc-name{max-width:100%;font-size:11px}
#sw-comb .sc-mini .sc-label,#sw-comb .sc-mini .sc-count{font-size:10.5px}
#sw-comb .sc-mini .sc-stack{max-width:44px}
#sw-comb .sc-mini .sc-count{gap:2px}
#sw-comb .sc-scene.sc-dragging .sc-cell:not([aria-pressed=true]) .sc-chip{color:inherit;background:transparent}
#sw-comb .sc-scene.sc-dragging .sc-group{background:transparent}
.sc-history{border:1px solid var(--sc-border);border-radius:16px;max-width:calc(100% - 20px);width:395px;
 background:var(--sw-card,var(--bg,Canvas));padding:0;margin:auto;box-shadow:0 18px 72px #0002}
.sc-history::backdrop{background:#1113}
.sc-history header{display:flex;align-items:center;justify-content:space-between;padding:10px 14px;border-bottom:1px solid var(--sc-border)}
.sc-history button{font:inherit;border:none;background:none;color:var(--sc-muted);padding:4px 9px;cursor:pointer}
.sc-history header button{font-size:18px}
.sc-history strong{font-weight:600;overflow-wrap:anywhere}
.sc-history .sc-entries{max-height:65dvh;overflow:auto;padding:0 14px 10px;scrollbar-width:thin}
.sc-history article{display:block;border:0;padding:12px 0;border-bottom:1px solid var(--sc-border);overflow-wrap:anywhere}
.sc-history article:last-of-type{border-bottom:none}
.sc-history article small{display:block;color:var(--sc-muted)}
.sc-history article p{margin:5px 0 0;white-space:pre-wrap;overflow-wrap:anywhere}
`;
  document.head.append(css);
  const svg=(tag,cls,attrs={})=>{
    const n=document.createElementNS("http://www.w3.org/2000/svg",tag);
    if(cls)n.setAttribute("class",cls);
    for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));
    return n;
  };
  const host=()=>document.getElementById("tab-graph");
  const active=()=>host()?host().classList.contains("active"):document.body.classList.contains("sc-basic-graph");
  const motion=window.matchMedia?.("(prefers-reduced-motion: reduce)");
  let root,stage,map,targets,layer,light,hint,box;
  let snapshot,view,base,geometry,shape="",last="",room="",focus="",seen=0,primed=false;
  let yaw=0,pitch=.26,drag=null,ignoreClick=false,onscreen=true,chosen="",over="",pinned="";
  const nodes=new Map(),links=new Map(),pulses=[];
  let raf=0;
  const visible=()=>root?.isConnected&&active()&&!document.hidden&&onscreen;
  const setD=(n,d)=>{if(n.getAttribute("d")!==d)n.setAttribute("d",d)};
  const setText=(n,s)=>{if(n.textContent!==s)n.textContent=s};
  const now=()=>performance.now();
  const pose=(delta,tilt)=>{
    yaw=(yaw+delta)%(2*Math.PI);pitch=clamp(pitch+tilt,-TILT,TILT);
    root.dataset.rotation=String(Math.round(yaw*180/Math.PI));
    root.dataset.tilt=String(Math.round(pitch*180/Math.PI));
    position();
  };
  function cancelDrag(){
    if(!drag)return;
    const {id,moved}=drag;
    drag=null;
    if(moved){
      stage.classList.remove("sc-dragging");
      if(stage.hasPointerCapture?.(id))stage.releasePointerCapture(id);
    }
  }
  function controls(){
    stage.addEventListener("keydown",e=>{
      if(e.ctrlKey||e.metaKey||e.altKey)return;
      if(e.key==="Escape"){chosen=pinned=over="";emphasis();return}
      const keys={ArrowLeft:[-.25,0],ArrowRight:[.25,0],ArrowUp:[0,-.12],ArrowDown:[0,.12],Home:[-yaw,.26-pitch]};
      if(!Object.hasOwn(keys,e.key))return;
      e.preventDefault();pose(...keys[e.key]);
    });
    stage.addEventListener("pointerdown",e=>{
      if(e.button!==0||e.isPrimary===false||drag||!base?.n)return;
      ignoreClick=false;
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,moved:false};
    });
    stage.addEventListener("pointermove",e=>{
      if(!drag||e.pointerId!==drag.id)return;
      const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
      if(!drag.moved){
        if(Math.hypot(dx,dy)<5)return;
        drag.moved=true;ignoreClick=true;stage.classList.add("sc-dragging");
        if(stage.setPointerCapture)try{stage.setPointerCapture(drag.id)}catch{}
        pinned=over="";emphasis();
      }
      e.preventDefault();drag.x=e.clientX;drag.y=e.clientY;
      pose(dx*Math.PI/Math.max(108,base.width*.59),dy/Math.max(89,base.height*.36));
    });
    for(const event of ["pointerup","pointercancel","lostpointercapture"]){
      window.addEventListener(event,e=>{if(e.pointerId===drag?.id)cancelDrag()},true);
    }
    window.addEventListener("blur",cancelDrag);
    stage.addEventListener("click",e=>{
      if(ignoreClick&&e.detail>0){
        ignoreClick=false;e.preventDefault();e.stopImmediatePropagation();return;
      }
      if(!e.target.closest(".sc-cell,.sc-edge,.sc-group")){
        chosen=over=pinned="";emphasis();
      }
    },true);
    stage.addEventListener("dblclick",e=>{
      if(!e.target.closest(".sc-cell,.sc-edge,.sc-group"))pose(-yaw,.26-pitch);
    });
    stage.addEventListener("dragstart",e=>e.preventDefault());
  }
  function mount(){
    root=el("section");root.id="sw-comb";root.dataset.design="orbit";
    root.setAttribute("aria-label","团队关系图");
    stage=el("div","sc-scene");stage.tabIndex=0;stage.setAttribute("role","group");
    stage.setAttribute("aria-label","水平拖动旋转，上下拖动倾斜。方向键调整，双击空白或按 Home 复位。");
    map=svg("svg","sc-map",{"aria-label":"成员间的定向消息"});
    targets=svg("g","sc-targets");
    layer=svg("g","sc-links",{"aria-hidden":"true"});
    light=svg("g","sc-light",{"aria-hidden":"true"});
    hint=el("div","sc-hint");hint.hidden=true;hint.setAttribute("aria-hidden","true");
    map.append(layer,light,targets);stage.append(map,hint);root.append(stage);
    const tab=host();
    if(tab){
      tab.classList.add("sc-work");tab.prepend(root);
      new MutationObserver(visibility).observe(tab,{attributes:true,attributeFilter:["class"]});
    }else document.querySelector("main > nav").after(root);
    controls();
    if(typeof ResizeObserver==="function")new ResizeObserver(()=>arrange()).observe(root);
    if(typeof IntersectionObserver==="function")new IntersectionObserver(entries=>{
      onscreen=!!entries[0].isIntersecting;
      if(!onscreen){clearLight();cancelDrag()}
    }).observe(root);
    document.addEventListener("visibilitychange",visibility);
    window.addEventListener("resize",arrange);
    motion?.addEventListener?.("change",clearLight);
    visibility();
  }
  function visibility(){
    if(!root)return;
    const on=active();
    root.hidden=!on;
    document.body.classList.toggle("sc-view",on);
    const fold=document.querySelector("#sw-team .tm-fold");
    if(fold)fold.disabled=on;
    if(!on||document.hidden){
      cancelDrag();clearLight();over=pinned="";hint.hidden=true;box?.close();return;
    }
    sync();arrange();emphasis();
  }
  function hover(node,enter,leave){
    for(const type of ["pointerenter","focus"])node.addEventListener(type,()=>{if(!drag?.moved){enter();emphasis()}});
    for(const type of ["pointerleave","blur"])node.addEventListener(type,()=>{leave();emphasis()});
  }
  function member(row){
    const m=row.member,id=row.id;
    let entry=nodes.get(id);
    if(!entry){
      const face=bee(m.name),name=el("span","sc-name");
      const node=button("",()=>{
        chosen=id;pinned="";emphasis();open(node.dataset.member);
      },"sc-cell");
      const chip=el("span","sc-chip");chip.append(face,name);node.append(chip);
      hover(node,()=>{over=id},()=>{if(over===id)over=""});
      entry={node,face,name};nodes.set(id,entry);stage.append(node);
    }
    const {node,face,name}=entry;
    if(node.dataset.member!==m.name||!entry.native&&window.SwarmHive?.beeSrc){
      node.dataset.member=m.name;
      setText(name,title(m.name));
      face.src=window.SwarmIdentity.beeSrc(m.name);
      entry.native=!!window.SwarmHive?.beeSrc;
      node.classList.toggle("sc-lead",m.name==="coordinator");
    }
    const tip=[name.textContent,...scope.labels(m.name),window.SwarmProfile.activity(m,snapshot)].filter(Boolean).join(" · ");
    node.title=tip;node.setAttribute("aria-label",tip+"，查看成员详情");
    return entry;
  }
  function groupButton(pack){
    const {id,name,compact,all:items}=pack;
    let entry=nodes.get(id);
    if(!entry){
      const node=button("",()=>scope.choose(name),"sc-group");
      const label=el("span","sc-label",name);
      node.dataset.group=name;node.append(label);
      hover(node,()=>{over=id},()=>{if(over===id)over=""});
      entry={node};nodes.set(id,entry);stage.append(node);
    }
    const {node}=entry;
    node.classList.toggle("sc-compact",compact);
    const active=items.filter(m=>m.state==="working").length;
    const text=items.map(m=>m.name).join("、");
    node.dataset.inside=pack.inside||0;node.dataset.count=items.length;
    node.title=name+" · "+text+(pack.inside?" · 组内 "+pack.inside+" 次往来":"")+"，点击查看组内协作";
    node.setAttribute("aria-label",node.title);
    const stamp=JSON.stringify([compact,text,active,pack.items.map(m=>m.name),pack.inside,!!window.SwarmHive?.beeSrc]);
    if(entry.stamp!==stamp){
      entry.stamp=stamp;
      node.querySelector(".sc-count")?.remove();
      if(compact){
        const row=el("span","sc-count"),stack=el("span","sc-stack");
        for(const m of pack.items)stack.append(bee(m.name));
        stack.style.setProperty("--sc-icons",String(pack.items.length));
        const work=active?items.length+" 人 · "+active+" 在做":items.length+" 人";
        row.append(stack,el("span","",work));node.append(row);
      }
    }
    return entry;
  }
  function place(entry,p){
    const node=entry.node;
    node.style.width=p.w+"px";node.style.height=p.h+"px";
    node.style.left=(p.x-p.w/2).toFixed(2)+"px";node.style.top=(p.y-p.h/2).toFixed(2)+"px";
    node.style.transform="scale("+p.scale.toFixed(4)+")";
    node.style.opacity=String(Math.min(1,.958+p.z*.18));
  }
  function position(){
    if(!base||!view||!active())return;
    const g=geometry=project(base,yaw,pitch);
    view.faces.forEach((row,i)=>place(nodes.get(row.id),g.centers[i]));
    g.headers.forEach((p,i)=>place(nodes.get(g.packs[i].id),p));
    for(const link of links.values()){
      link.track=path(g,link.a,link.b);paintRoute(link);
    }
    if(pinned)showHint(links.get(pinned));
    if(pulses.length)paintLight(now());
  }
  function arrange(){
    if(!active()||!root||!view?.packs.length)return;
    const width=Math.max(140,Math.floor(root.clientWidth||320));
    const height=Math.round(clamp(Math.min((window.innerHeight||640)-181,Math.max(width*1.16,width*.77+72)),215,704));
    const key=JSON.stringify([width,height,view.packs.map(p=>[p.id,p.rows.length,p.compact])]);
    if(shape===key)return;
    shape=key;
    const g=base=layout(view.packs,width,height);
    stage.classList.toggle("sc-dense",g.w<92);
    stage.classList.toggle("sc-mini",g.w<58);
    root.style.height=Math.min(height,g.height)+"px";
    stage.style.width=g.width+"px";stage.style.height=g.height+"px";
    stage.style.touchAction=g.height>height+2?"pan-y":"none";
    map.setAttribute("viewBox","0 0 "+g.width+" "+g.height);
    root.scrollTop=Math.max(0,(g.height-height)/2);
    position();
  }
  function edgeTitle(e){
    return title(e.from)+" → "+title(e.to)+" · "+types[e.kind][0]+" #"+e.seq;
  }
  function showHint(link){
    if(!link?.track||box?.open||drag?.moved){hint.hidden=true;return}
    const e=link.events.at(-1),mid=at(link.track,.5);
    hint.replaceChildren(el("span","",edgeTitle(e)));
    const detail=link.live?"任务进行中":link.events.length+" 次定向往来";
    hint.append(el("small","",detail+" · 点击查看记录"));hint.hidden=false;
    hint.style.left=clamp(mid.x-hint.offsetWidth/2,3,geometry.width-hint.offsetWidth-3)+"px";
    hint.style.top=(mid.y>hint.offsetHeight+15?mid.y-hint.offsetHeight-12:mid.y+12)+"px";
  }
  function showPair(k){
    const link=links.get(k);
    if(!link||box?.open)return;
    pinned=k;chosen=over="";hint.hidden=true;
    const dialog=box=el("dialog","sc-history");
    const labels=[link.a,link.b].map(i=>view.faces[i].title);
    dialog.setAttribute("aria-label","双方往来");
    const header=el("header"),close=button("×",()=>dialog.close());
    close.setAttribute("aria-label","关闭");
    header.append(el("strong","",labels.join("  ↔  ")),close);dialog.append(header);
    const body=el("div","sc-entries");dialog.append(body);
    const messages=link.events.slice().reverse();
    let offset=0;
    function page(){
      for(const e of messages.slice(offset,offset+25)){
        const row=el("article");
        row.append(el("strong","",edgeTitle(e)));
        if(e.sources?.length)row.append(el("small","","附带前序交付 "+e.sources.map(seq=>"#"+seq).join("、")));
        if(e.body)row.append(el("p","",e.body));
        body.append(row);
      }
      offset+=25;
      if(offset<messages.length){
        const more=button("更早的往来",()=>{more.remove();page()});body.append(more);
      }
    }
    page();
    dialog.addEventListener("close",()=>{
      dialog.remove();
      if(dialog===box){box=null;pinned="";emphasis()}
    },{once:true});
    dialog.addEventListener("click",e=>{if(e.target===dialog)dialog.close()});
    document.body.append(dialog);dialog.showModal();emphasis();
  }
  function emphasis(){
    if(!view||!stage)return;
    const id=over||chosen;
    for(const [k,v] of nodes)if(v.node.classList.contains("sc-cell")){
      const pressed=String(k===chosen);
      if(v.node.getAttribute("aria-pressed")!==pressed)v.node.setAttribute("aria-pressed",pressed);
    }
    for(const link of links.values()){
      const hot=pinned?link.key===pinned:!!id&&[link.a,link.b].some(i=>{
        const row=view.faces[i];return row&&(row.id===id||view.packs[row.pack].id===id);
      });
      link.node.classList.toggle("sc-hot",hot);
      link.node.classList.toggle("sc-dim",!hot&&!!(id||pinned));
    }
    showHint(links.get(pinned));
  }
  function paintRoute(link){
    const {track,events,hit,line,head,live,marker}=link;
    const rec=events.at(-1),reverse=view.index.get(rec.from)!==link.a;
    setD(line,track.d);setD(hit,track.d);
    setD(head,arrow(track,reverse));
    // Only a running job with an exact dispatch may light a receiver.
    // It stays at that receiver rather than faking further deliveries.
    if(live){
      const p=view.index.get(live.to)===link.a?track.p:track.q;
      marker.setAttribute("d","M"+p.x+" "+p.y+"h.15");
      marker.classList.add("sc-live");
    }else{setD(marker,"");marker.classList.remove("sc-live")}
  }
  function reconcile(rows,working){
    for(const [k,v] of links)if(!rows.has(k)){
      v.node.remove();v.hit.remove();links.delete(k);
      if(pinned===k)pinned="";
    }
    for(const [k,row] of rows){
      const {a,b,events}=row,rec=events.at(-1);
      let link=links.get(k);
      if(!link){
        const node=svg("g","sc-route"),line=svg("path","sc-line"),head=svg("path","sc-arrow"),marker=svg("path","");
        const hit=svg("path","sc-edge",{role:"button",tabindex:0});
        node.append(line,head,marker);layer.append(node);targets.append(hit);
        hit.addEventListener("click",()=>showPair(k));
        hit.addEventListener("keydown",e=>{
          if(e.key==="Enter"||e.key===" "){e.preventDefault();showPair(k)}
        });
        hover(hit,()=>{pinned=k},()=>{if(!box&&pinned===k)pinned=""});
        link={node,line,head,marker,hit,a,b,key:k};
        links.set(k,link);
      }
      const {node,hit}=link;
      link.events=events;
      link.live=events.findLast(e=>e.kind==="assign"&&working.get(e.seq)===e.to);
      hit.dataset.from=rec.from;hit.dataset.to=rec.to;hit.dataset.seq=rec.seq;
      hit.setAttribute("aria-label",edgeTitle(rec)+"，查看双方往来");
      hit.dataset.count=events.length;
      node.dataset.flow=rec.kind;
      node.style.setProperty("--sc-weight",String(.88+Math.min(.7,Math.log2(events.length+1)*.17)));
      if(geometry&&shape){
        if(!link.track)link.track=path(geometry,a,b);
        paintRoute(link);
      }
    }
  }
  function clearLight(){
    if(raf)window.cancelAnimationFrame(raf);
    raf=0;pulses.length=0;
    if(light?.childElementCount)light.replaceChildren();
  }
  function placePulse(f,t){
    const p=signal(f.link.track,t,f.reverse);
    if(!p)return;
    f.node.setAttribute("opacity",p.opacity.toFixed(3));
    f.strips.forEach((n,i)=>setD(n,p.segments[i]));
    f.tip.setAttribute("transform","translate("+p.p.x+" "+p.p.y+")");
  }
  function play(events){
    if(!events.length||!visible()||motion?.matches||snapshot.archived)return;
    const start=now();
    for(const e of events){
      const a=view.index.get(e.from),b=view.index.get(e.to);
      if(a==null||b==null||a===b)continue;
      const link=links.get(Math.min(a,b)+":"+Math.max(a,b));
      if(!link?.track)continue;
      const node=svg("g","sc-pulse",{"data-seq":e.seq,"data-from":e.from,"data-to":e.to});
      const strips=Array.from({length:7},(_,i)=>svg("path","sc-trail",{
        "stroke-width":(.9+i*.24).toFixed(2),opacity:(.09+.89*(i/6)**1.54).toFixed(2)}));
      const tip=svg("g","sc-packet");
      tip.append(svg("circle","sc-packet-outer",{r:5}),svg("circle","",{r:2.15}));
      node.append(...strips,tip);light.append(node);
      const prev=pulses.findLast(f=>f.link===link);
      const begin=prev?Math.max(start,prev.begin+325):start;
      const f={node,tip,strips,begin,duration:clamp(link.track.len*6+650,1050,1910),link,reverse:a!==link.a};
      node.setAttribute("opacity","0");pulses.push(f);
    }
    if(pulses.length&&!raf&&window.requestAnimationFrame)raf=window.requestAnimationFrame(step);
  }
  function paintLight(t){
    for(let i=pulses.length-1;i>=0;i--){
      const f=pulses[i],u=(t-f.begin)/f.duration;
      if(u>=1||!f.link.node.isConnected){f.node.remove();pulses.splice(i,1)}
      else if(u>=0)placePulse(f,u);
    }
  }
  function step(t){
    raf=0;
    if(!visible()||motion?.matches){clearLight();return}
    paintLight(t);
    if(pulses.length)raf=window.requestAnimationFrame(step);
  }
  function sync(){
    const d=snapshot;
    if(!d||!root)return;
    const members=people(d),groups=d.team?.groups||[],posts=d.posts||[],head=posts.at(-1)?.seq||0;
    const key=JSON.stringify([members.map(m=>[m.instance_id,m.name,m.state,m.current_work,m.last_work]),
      groups,scope.name,d.total,posts.length,head,d.team?.handoffs,d.team?.tasks?.map(j=>[j.id,j.owner,j.seq,j.state,j.sources]),
      !!window.SwarmHive?.beeSrc,d.archived]);
    if(last===key)return;
    last=key;
    const next=scene(members,groups,scope.name);
    const fingerprint=v=>JSON.stringify(v?.faces.map(f=>[f.id,f.group,f.items.map(m=>m.instance_id||m.name)]));
    const changed=!view||focus!==scope.name||fingerprint(view)!==fingerprint(next);
    if(changed){
      cancelDrag();clearLight();box?.close();
      shape=chosen=over=pinned="";base=geometry=null;
      for(const link of links.values()){link.node.remove();link.hit.remove()}
      links.clear();focus=scope.name;
    }
    view=next;
    const {frames}=history(d,members);
    for(const pack of view.packs)if(pack.compact){
      const names=new Set(pack.all.map(m=>m.name));
      pack.inside=frames.reduce((n,e)=>n+Number(names.has(e.from)&&names.has(e.to)),0);
    }
    const keep=new Set();
    for(const pack of view.packs)if(pack.name){groupButton(pack);keep.add(pack.id)}
    for(const row of view.faces)if(row.member){member(row);keep.add(row.id)}
    for(const [k,v] of nodes)if(!keep.has(k)){v.node.remove();nodes.delete(k)}
    const working=new Map();
    if(!d.archived)for(const j of d.team?.tasks||[]){
      if(j.state==="running"&&j.seq&&members.some(m=>m.name===j.owner&&m.state==="working"))working.set(j.seq,j.owner);
    }
    reconcile(traffic(frames,view.index),working);
    arrange();emphasis();
    if(primed&&head>seen)play(frames.filter(e=>e.seq>seen));
    if(head>=(d.total||0))primed=true;
    seen=Math.max(seen,head,primed?0:d.total||0);
    if(d.archived)clearLight();
  }
  function render(d){
    if(!d.room||d.empty||!d.members?.length)return;
    if(room!==d.room){
      box?.close();cancelDrag();clearLight();room=d.room;chosen=over=pinned=last=shape=focus="";
      view=null;seen=0;primed=false;yaw=0;pitch=.26;
    }
    snapshot=d;
    if(!root?.isConnected){
      if(!host()&&!document.querySelector("main > nav"))return;
      mount();
    }
    if(!visible()){
      seen=Math.max(seen,d.total||0,d.posts?.at(-1)?.seq||0);
      if((d.posts?.at(-1)?.seq||0)>=(d.total||0))primed=true;
    }
    sync();
  }
  document.addEventListener("swarm-scope-change",()=>{last="";sync()});
  window.SwarmComb=Object.freeze({render,tab(on){
    document.body.classList.toggle("sc-basic-graph",on);visibility();
  }});
})();
