// The overview and focused group use the same real, directed board history.
// Buttons stay mounted across polls. Only a drag or key press moves the camera.
(() => {
  "use strict";
  const {el,button,bee,people,open}=window.SwarmProfile;
  const {title,history,types,scene,traffic,relation}=window.SwarmNetwork;
  const {layout,project,path,arrow,signal,filament,current,at,clamp,TILT}=window.SwarmPlane;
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
 --sc-hover-fg:light-dark(#895130,#edc4a0);
 color:var(--sc-fg);font-size:13px;line-height:1.4}
#sw-comb{position:relative;scrollbar-gutter:stable;overflow-anchor:none;min-width:0;max-width:100%;width:100%;overflow:auto;scrollbar-width:thin;
 isolation:isolate;background:transparent;overscroll-behavior:contain;scrollbar-color:var(--sc-border) transparent}
#sw-comb *{box-sizing:border-box}
#sw-comb .sc-scene{position:relative;isolation:isolate;margin:0 auto}
#sw-comb .sc-map{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:hidden;
 fill:none;stroke-linecap:round;stroke-linejoin:round}
#sw-comb .sc-scene{touch-action:none;user-select:none;-webkit-user-select:none;cursor:grab;outline:none}
#sw-comb .sc-scene:focus-visible{outline:1px solid var(--sc-border);outline-offset:-2px;border-radius:10px}
#sw-comb .sc-scene.sc-dragging,#sw-comb .sc-dragging *{cursor:grabbing!important}
#sw-comb .sc-route{stroke:var(--sc-fg);opacity:.91;transition:opacity .17s}
#sw-comb .sc-route.sc-dim{opacity:.23}
#sw-comb .sc-route.sc-hot{opacity:1}
#sw-comb .sc-route .sc-line{stroke-width:var(--sc-weight);opacity:.26}
#sw-comb .sc-route .sc-arrow{opacity:.8}
#sw-comb .sc-route[data-flow=block] .sc-line{opacity:.69}
#sw-comb .sc-current{pointer-events:none;stroke:color-mix(in srgb,var(--sc-fg) 75%,#95a5b6)}
#sw-comb .sc-current .sc-silk-a{stroke-width:1;opacity:.67}
#sw-comb .sc-current .sc-silk-b{stroke-width:.86;opacity:.55}
#sw-comb .sc-current .sc-silk-c{stroke-width:.74;opacity:.37}
#sw-comb .sc-current .sc-sheen{fill:color-mix(in srgb,var(--sc-fg) 82%,#97adc0);stroke:var(--sc-fg);stroke-width:1;stroke-opacity:.16;opacity:.98}
#sw-comb .sc-hot .sc-current .sc-silk-b{opacity:.78}
#sw-comb .sc-route[data-flow=block] .sc-current{opacity:.52}
#sw-comb .sc-route.sc-busy .sc-silk-a{stroke-width:1.26;opacity:.9}
#sw-comb .sc-route.sc-busy .sc-silk-c{opacity:.6}
#sw-comb .sc-links.sc-busy-map .sc-route:not(.sc-hot,.sc-busy) .sc-current{opacity:.73}
#sw-comb .sc-links.sc-busy-map .sc-route:not(.sc-hot,.sc-busy) .sc-silk-c{display:none}
#sw-comb .sc-route[data-flow=block] .sc-line{stroke-dasharray:4 4}
#sw-comb .sc-arrow{stroke-width:1.35}
#sw-comb .sc-targets{pointer-events:none;stroke:transparent}
#sw-comb .sc-edge{pointer-events:stroke;stroke-width:17;cursor:pointer;outline:none}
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
#sw-comb .sc-department{fill:var(--sc-accent);fill-opacity:.10;stroke-width:1.1;stroke:var(--sc-accent);stroke-opacity:.60;pointer-events:none;
 opacity:.89;transition:opacity .16s,fill-opacity .16s}
#sw-comb .sc-department.sc-emphasis{opacity:1;fill-opacity:.17}
#sw-comb .sc-department.sc-faint{opacity:.22}
#sw-comb .sc-group,#sw-comb .sc-group.sc-compact{color:var(--sc-accent);font-weight:650}
#sw-comb .sc-group .sc-label:before{content:"";display:inline-block;width:5.5px;height:5.5px;vertical-align:2px;
 border:1.25px solid currentColor;box-sizing:border-box;margin-right:4px;border-radius:50%}
#sw-comb .sc-group[data-working="true"] .sc-label:before{background:currentColor;box-shadow:0 0 0 2.5px color-mix(in srgb,currentColor 14%,transparent)}
#sw-comb .sc-route[data-relation="cross"] .sc-line{stroke:var(--sc-cross);opacity:.78;stroke-width:1.85}
#sw-comb .sc-route[data-relation="cross"] .sc-silk-b{stroke:var(--sc-cross);opacity:.95}
#sw-comb .sc-route[data-relation="within"] .sc-line{stroke:var(--sc-accent);opacity:.58}
#sw-comb .sc-route[data-relation] .sc-arrow{stroke:var(--sc-tip,var(--sc-fg));opacity:1}
#sw-comb .sc-group .sc-label{min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
#sw-comb .sc-group .sc-label:after{content:" ›";font-size:12px;opacity:.7}
#sw-comb .sc-group .sc-count{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;max-width:100%;
 color:var(--sc-muted);line-height:13px;white-space:nowrap;font-size:10.5px;font-weight:400}
#sw-comb .sc-stack{display:flex;align-items:center;justify-content:center;max-width:100%;width:min(70px,100%);isolation:isolate}
#sw-comb .sc-stack img{width:18px;flex:none;height:15px;object-fit:contain;image-rendering:pixelated}
#sw-comb .sc-stack img+img{margin-left:clamp(-17.8px,calc((100% - 18px)/max(1,var(--sc-icons) - 1) - 18px),0px)}
#sw-comb .sc-group.sc-compact{flex-direction:column;gap:2px;border-radius:12px;
 color:var(--sc-accent);font-weight:600;font-size:12.5px}
#sw-comb .sc-compact .sc-label{max-width:100%}
#sw-comb .sc-group:is(:hover,:focus-visible){background:transparent;color:var(--sc-fg);text-decoration:underline;text-underline-offset:3px}
#sw-comb .sc-group:focus-visible{outline:1px solid currentColor}
#sw-comb .sc-group *,#sw-comb .sc-chip *{pointer-events:none}
#sw-comb .sc-cell{position:absolute;display:grid;place-items:center;padding:0;margin:0;appearance:none;
 background:transparent!important;border:0;border-radius:5px;transform:none;translate:none;box-shadow:none!important;
 grid-template-columns:minmax(0,1fr);min-width:0;min-height:0;
 font:inherit;color:var(--sc-fg);cursor:pointer;overflow:visible;outline:none;touch-action:none;transition:none}
#sw-comb .sc-chip{display:inline-flex;align-items:center;justify-content:center;gap:3px;white-space:nowrap;
 width:max-content;max-width:100%;min-width:0;height:auto;padding:0;margin:0;border:0;
 background:transparent!important;box-shadow:none!important;transition:color .14s;pointer-events:none}
#sw-comb .sc-chip .sp-bee{width:20px;height:17px;object-fit:contain;image-rendering:pixelated;flex:none}
#sw-comb .sc-name{font-size:11.5px;line-height:16px;font-weight:550;overflow:hidden;text-overflow:ellipsis;min-width:0}
#sw-comb .sc-cell:is(:hover,:focus-visible,[aria-pressed=true]) .sc-chip{color:var(--sc-hover-fg)}
#sw-comb .sc-cell[aria-pressed=true] .sc-name{text-decoration:underline;text-underline-offset:2px}
#sw-comb .sc-cell:focus-visible .sc-chip{outline:1px solid currentColor;outline-offset:2px;border-radius:3px}
#sw-comb .sc-lead .sc-name{font-weight:650}
#sw-comb .sc-dense .sc-chip .sp-bee{width:18px;height:16px}
#sw-comb .sc-dense .sc-name{font-size:11px;line-height:15px}
#sw-comb .sc-narrow .sc-group{padding-inline:1px;font-size:10.5px}
#sw-comb .sc-narrow .sc-label:after{content:""}
#sw-comb .sc-mini .sc-chip{flex-direction:column;gap:1px}
#sw-comb .sc-mini .sc-name{max-width:100%;font-size:10.5px}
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
  let root,stage,map,targets,layer,light,hint,box,bounds,defs;
  let snapshot,view,base,geometry,shape="",last="",room="",focus="",seen=0,primed=false;
  let overview=null,restoreTop=null;
  let yaw=0,pitch=.26,drag=null,ignoreClick=false,onscreen=true,chosen="",over="",pinned="";
  const nodes=new Map(),links=new Map(),pulses=[];
  let raf=0,flowFrames=0;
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
    defs=svg("defs");
    bounds=svg("g","sc-departments",{"aria-hidden":"true"});
    targets=svg("g","sc-targets");
    layer=svg("g","sc-links",{"aria-hidden":"true"});
    light=svg("g","sc-light",{"aria-hidden":"true"});
    hint=el("div","sc-hint");hint.hidden=true;hint.setAttribute("aria-hidden","true");
    map.append(defs,bounds,layer,light,targets);stage.append(map,hint);root.append(stage);
    const tab=host();
    if(tab){
      tab.classList.add("sc-work");tab.prepend(root);
      new MutationObserver(visibility).observe(tab,{attributes:true,attributeFilter:["class"]});
    }else document.querySelector("main > nav").after(root);
    controls();
    if(typeof ResizeObserver==="function"){
      // Never change measured dimensions inside a ResizeObserver delivery.
      let queued=false;
      const observer=new ResizeObserver(()=>{
        if(queued)return;queued=true;
        requestAnimationFrame(()=>{queued=false;arrange()});
      });
      observer.observe(root);
      const header=document.querySelector(".header,main>header");
      if(header)observer.observe(header);
    }
    if(typeof IntersectionObserver==="function")new IntersectionObserver(entries=>{
      onscreen=!!entries[0].isIntersecting;
      if(!onscreen){clearLight();cancelDrag()}
      requestFrame();
    }).observe(root);
    document.addEventListener("visibilitychange",visibility);
    window.addEventListener("resize",arrange);
    motion?.addEventListener?.("change",()=>{clearLight();requestFrame()});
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
      cancelDrag();clearLight();over=pinned="";hint.hidden=true;box?.close();requestFrame();return;
    }
    sync();arrange();emphasis();requestFrame();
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
    const tip=[name.textContent,m.position&&m.position!==m.role?m.position:null,...scope.labels(m.name),window.SwarmProfile.activity(m,snapshot)].filter(Boolean).join(" · ");
    if(node.getAttribute("aria-label")!==tip+"，查看成员详情")node.setAttribute("aria-label",tip+"，查看成员详情");
    node.title=tip;
    return entry;
  }
  function groupButton(pack){
    const {id,name,compact,all:items}=pack;
    let entry=nodes.get(id);
    if(!entry){
      const node=button("",()=>{
        scope.choose(name);
        document.querySelector("#sw-team .sw-back")?.focus({preventScroll:true});
      },"sc-group");
      const label=el("span","sc-label",name);
      node.dataset.group=name;node.append(label);
      hover(node,()=>{over=id},()=>{if(over===id)over=""});
      const bracket=svg("path","sc-department");
      bracket.dataset.group=name;bounds.append(bracket);
      entry={node,bracket};nodes.set(id,entry);stage.append(node);
    }
    const {node}=entry;
    node.classList.toggle("sc-compact",compact);
    const active=items.filter(m=>m.state==="working").length;
    const color=scope.tone(name);
    node.style.setProperty("--sc-accent",color);
    entry.bracket.style.setProperty("--sc-accent",color);
    node.dataset.working=String(active>0);
    const text=items.map(m=>m.name+(m.position&&m.position!==m.role?"（"+m.position+"）":"")).join("、");
    node.dataset.inside=pack.inside||0;node.dataset.count=items.length;
    node.title=name+" · "+text+(active?" · "+active+" 人在做":" · 当前无人执行")+(pack.inside?" · 组内 "+pack.inside+" 次往来":"")+"，点击查看组内协作";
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
    const w=p.hitW||p.w,h=p.hitH||p.h;
    node.style.width=w+"px";node.style.height=h+"px";
    node.style.left=(p.x-w/2).toFixed(2)+"px";node.style.top=(p.y-h/2).toFixed(2)+"px";
    node.style.transform="scale("+p.scale.toFixed(4)+")";
    node.style.opacity=String(Math.min(1,.958+p.z*.18));
  }
  // Measure only on a layout change. Routing sees the painted icon and
  // text; the larger pointer target is kept separate from the optical edge.
  function measureLabels(g){
    const entries=view.faces.map(f=>nodes.get(f.id));
    for(const {node} of entries)node.style.width=g.w+"px";
    for(const pack of g.packs)if(pack.name)nodes.get(pack.id).node.style.width=g.w+"px";
    const size=(item,limit,maxHeight)=>{
      if(!item)return null;
      const w=item.offsetWidth,h=item.offsetHeight;
      if(!w||!h)return null;
      return {w:Math.min(limit,Math.ceil(w)+1),h:Math.min(maxHeight,Math.ceil(h))};
    };
    g.ink=entries.map(entry=>{
      if(!entry.name)return null;
      const chip=entry.name.parentElement;
      return size(chip,g.w,g.h);
    });
    g.headings=g.packs.map(pack=>pack.name&&!pack.compact?
      size(nodes.get(pack.id).node.querySelector(".sc-label"),g.w,20):null);
  }
  // One translucent department plate behind its members. It never captures
  // pointer events or moves independently of the member projection.
  function placeDepartments(g){
    g.packs.forEach((pack,i)=>{
      if(!pack.name)return;
      const path=nodes.get(pack.id).bracket;
      if(!i){setD(path,"");return}
      const rows=pack.rows.map(j=>g.centers[j]);
      if(g.headers[i])rows.unshift(g.headers[i]);
      const x=rows[0].x;
      const r=Math.min(x-1,g.width-x-1,Math.max(33,...rows.map(p=>p.w*p.scale/2+6)));
      const y=Math.max(1,Math.min(...rows.map(p=>p.y-p.h*p.scale/2))-4);
      const bottom=Math.min(g.height-1,Math.max(...rows.map(p=>p.y+p.h*p.scale/2))+4);
      const curve=Math.min(14,(bottom-y)*.3,r*.42);
      const left=x-r,right=x+r,k=curve;
      setD(path,"M"+(left+k)+" "+y+" H"+(right-k)+" Q"+right+" "+y+" "+right+" "+(y+k)+
        " V"+(bottom-k)+" Q"+right+" "+bottom+" "+(right-k)+" "+bottom+
        " H"+(left+k)+" Q"+left+" "+bottom+" "+left+" "+(bottom-k)+
        " V"+(y+k)+" Q"+left+" "+y+" "+(left+k)+" "+y+" Z");
    });
  }
  function position(){
    if(!base||!view||!active())return;
    const g=geometry=project(base,yaw,pitch);
    view.faces.forEach((row,i)=>place(nodes.get(row.id),g.centers[i]));
    g.headers.forEach((p,i)=>place(nodes.get(g.packs[i].id),p));
    placeDepartments(g);
    for(const link of links.values()){
      link.track=path(g,link.a,link.b);paintRoute(link);
    }
    if(pinned)showHint(links.get(pinned));
    if(pulses.length)paintLight(now());
    requestFrame();
  }
  function arrange(){
    if(!active()||!root||!view?.packs.length)return;
    const width=Math.max(140,Math.floor(root.clientWidth||320));
    // A narrow panel can be tall. Do not crop the first department by
    // centering an oversized scene inside a width-derived viewport.
    const windowHeight=window.innerHeight||640;
    const top=Math.round(root.getBoundingClientRect().top+(window.scrollY||0));
    const available=clamp(windowHeight-(top>0?top+16:181),215,704);
    const grouped=view.packs.some(p=>p.name);
    const height=Math.round(Math.min(available,Math.max(215,width*1.16,width*.77+72,grouped?382:0)));
    const key=JSON.stringify([width,height,available,view.packs.map(p=>[p.id,p.rows.length,p.compact]),
      view.faces.map(f=>[f.id,f.title])]);
    if(shape===key)return;
    shape=key;
    const g=base=layout(view.packs,width,height);
    stage.classList.toggle("sc-dense",g.w<92||view.faces.length>=6);
    stage.classList.toggle("sc-mini",g.w<58);
    stage.classList.toggle("sc-narrow",g.w<78);
    const visibleHeight=Math.min(available,g.height);
    const previousTop=root.style.height&&root.scrollHeight>root.clientHeight+1?root.scrollTop:null;
    root.style.height=visibleHeight+"px";
    stage.style.width=g.width+"px";stage.style.height=g.height+"px";
    stage.style.touchAction=g.height>visibleHeight+2?"pan-y":"none";
    measureLabels(g);
    map.setAttribute("viewBox","0 0 "+g.width+" "+g.height);
    root.scrollTop=restoreTop??previousTop??Math.max(0,(g.height-visibleHeight)/2);
    restoreTop=null;
    position();
  }
  function edgeTitle(e){
    return title(e.from)+" → "+title(e.to)+" · "+types[e.kind][0]+" #"+e.seq;
  }
  function showHint(link){
    if(!link?.track||box?.open||drag?.moved){hint.hidden=true;return}
    const e=link.events.at(-1),mid=at(link.track,.5);
    hint.replaceChildren(el("span","",edgeTitle(e)));
    const detail=link.live?"任务进行中":link.events.length+" 次往来 · 最近流向";
    if(link.relation.detail)hint.append(el("small","",link.relation.detail));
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
        const dept=relation(e,scope.labels,scope.name);
        if(dept.detail)row.append(el("small","","按当前分组 · "+dept.detail));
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
    for(const pack of view.packs)if(pack.name){
      const entry=nodes.get(pack.id);
      const hot=pack.id===id||pack.rows.some(i=>view.faces[i].id===id);
      entry.bracket.classList.toggle("sc-emphasis",hot);
      entry.bracket.classList.toggle("sc-faint",!!id&&!hot);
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
    if(link.opticalRoute!==track){
      link.optics=filament(track,geometry);link.opticalRoute=track;
    }
    if(link.gradient){
      const start=reverse?track.q:track.p,end=reverse?track.p:track.q;
      for(const [key,value] of Object.entries({x1:start.x,y1:start.y,x2:end.x,y2:end.y})){
        link.gradient.setAttribute(key,value);
      }
    }
    link.backward=reverse;
    link.node.classList.toggle("sc-busy",!!live);
    flowFrame(link,now(),true);
    setD(head,arrow(track,reverse));
    // Only a running job with an exact dispatch may light a receiver.
    // It stays at that receiver rather than faking further deliveries.
    if(live){
      const p=view.index.get(live.to)===link.a?track.p:track.q;
      marker.setAttribute("d","M"+p.x+" "+p.y+"h.15");
      marker.classList.add("sc-live");
    }else{setD(marker,"");marker.classList.remove("sc-live")}
  }
  function markDirection(link,event){
    const info=link.relation=relation(event,scope.labels,scope.name);
    const {node,hit}=link;
    node.dataset.relation=hit.dataset.relation=info.kind;
    const ink=n=>n?scope.tone(n):"var(--sc-fg)";
    node.style.setProperty("--sc-tip",ink(info.b));
    node.style.setProperty("--sc-accent",ink(info.a||info.b));
    if(info.kind!=="cross"){
      link.gradient?.remove();link.gradient=null;
      node.style.removeProperty("--sc-cross");
      return;
    }
    if(!link.gradient){
      const id="sw-route-"+link.a+"-"+link.b;
      const gradient=link.gradient=svg("linearGradient","sc-cross-ramp",{id,gradientUnits:"userSpaceOnUse"});
      gradient.append(svg("stop","",{offset:0}),svg("stop","",{offset:1}));
      defs.append(gradient);node.style.setProperty("--sc-cross","url(#"+id+")");
    }
    link.gradient.firstChild.style.stopColor=ink(info.a);
    link.gradient.lastChild.style.stopColor=ink(info.b);
  }
  function reconcile(rows,working){
    layer.classList.toggle("sc-busy-map",rows.size>5);
    for(const [k,v] of links)if(!rows.has(k)){
      v.node.remove();v.hit.remove();v.gradient?.remove();links.delete(k);
      if(pinned===k)pinned="";
    }
    for(const [k,row] of rows){
      const {a,b,events}=row,rec=events.at(-1);
      let link=links.get(k);
      if(!link){
        const node=svg("g","sc-route"),line=svg("path","sc-line"),head=svg("path","sc-arrow"),marker=svg("path","");
        const hit=svg("path","sc-edge",{role:"button",tabindex:0});
        const filaments=svg("g","sc-current"),sheen=svg("path","sc-sheen");
        const strokes=["a","b","c"].map(s=>svg("path","sc-silk-"+s));
        filaments.append(...strokes,sheen);
        node.append(line,filaments,head,marker);layer.append(node);targets.append(hit);
        hit.addEventListener("click",()=>showPair(k));
        hit.addEventListener("keydown",e=>{
          if(e.key==="Enter"||e.key===" "){e.preventDefault();showPair(k)}
        });
        hover(hit,()=>{pinned=k},()=>{if(!box&&pinned===k)pinned=""});
        link={node,line,head,marker,hit,a,b,key:k,strokes,sheen,seed:((a+1)*.371+(b+1)*.618034)%1,clock:0,stamp:null};
        links.set(k,link);
      }
      const {node,hit}=link;
      link.events=events;
      link.live=events.findLast(e=>e.kind==="assign"&&working.get(e.seq)===e.to);
      hit.dataset.from=rec.from;hit.dataset.to=rec.to;hit.dataset.seq=rec.seq;
      markDirection(link,rec);
      hit.setAttribute("aria-label",[edgeTitle(rec),link.relation.detail,"查看双方往来"].filter(Boolean).join("，"));
      hit.dataset.count=events.length;
      node.dataset.flow=rec.kind;
      node.style.setProperty("--sc-weight",String(.88+Math.min(.7,Math.log2(events.length+1)*.17)));
      if(geometry&&shape){
        if(!link.track)link.track=path(geometry,a,b);
        paintRoute(link);
      }
    }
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
    requestFrame();
  }
  function paintLight(t){
    for(let i=pulses.length-1;i>=0;i--){
      const f=pulses[i],u=(t-f.begin)/f.duration;
      if(u>=1||!f.link.node.isConnected){f.node.remove();pulses.splice(i,1)}
      else if(u>=0)placePulse(f,u);
    }
  }
  // Idle links use a separate clock, never a synthetic post or replay.
  // Direction follows the last actual sender. Integrating the phase avoids
  // a jump when the next reply reverses a route.
  function flowFrame(link,t,force=false){
    if(!link.optics)return;
    const dt=link.stamp==null?0:Math.max(0,t-link.stamp);
    // After a tab switch the first frame establishes a fresh time origin.
    // Never throttle an uninitialised clock: it would stay at zero forever.
    if(!force&&link.stamp!=null&&dt<(links.size>12?43:links.size>5?27:13))return false;
    link.stamp=t;
    const live=!!link.live;
    const pace=live?1.37:1+Math.min(.18,.035*Math.log2(link.events.length));
    if(!motion?.matches&&!snapshot.archived&&visible()){
      link.clock+=Math.min(180,dt)*.001*pace*(link.backward?-1:1);
    }
    const emphasis=link.node.classList.contains("sc-hot");
    const strength=emphasis?1:Math.min(1,Math.sqrt(4/Math.max(1,links.size)));
    const frame=current(link.optics,link.clock,false,link.seed,strength);
    link.strokes.forEach((n,i)=>setD(n,frame.strands[i]));
    const changed=link.sheen.getAttribute("d")!==frame.shine;
    if(changed)link.sheen.setAttribute("d",frame.shine);
    return changed;
  }
  function canFlow(){
    return visible()&&!!geometry&&!motion?.matches&&!snapshot?.archived&&links.size>0;
  }
  function requestFrame(){
    const running=canFlow()&&typeof window.requestAnimationFrame==="function";
    const state=running?"flowing":motion?.matches?"reduced":snapshot?.archived?"archive":!links.size?"empty":"hidden";
    if(root&&root.dataset.motion!==state)root.dataset.motion=state;
    if(running&&!raf)raf=window.requestAnimationFrame(step);
  }
  function clearLight(){
    if(raf)window.cancelAnimationFrame(raf);
    raf=0;pulses.length=0;
    for(const link of links.values())link.stamp=null;
    if(light?.childElementCount)light.replaceChildren();
  }
  function step(t){
    raf=0;
    if(!canFlow()){clearLight();requestFrame();return}
    let advanced=false;
    for(const link of links.values())if(flowFrame(link,t))advanced=true;
    if(advanced)flowFrames++;
    if(pulses.length)paintLight(t);
    requestFrame();
  }
  function sync(){
    const d=snapshot;
    if(!d||!root)return;
    const members=people(d),groups=d.team?.groups||[],posts=d.posts||[],head=posts.at(-1)?.seq||0;
    const key=JSON.stringify([members.map(m=>[m.instance_id,m.name,m.position,m.state,m.current_work,m.last_work]),
      groups,scope.name,d.total,posts.length,head,d.team?.handoffs,d.team?.tasks?.map(j=>[j.id,j.owner,j.seq,j.state,j.sources]),
      !!window.SwarmHive?.beeSrc,d.archived]);
    if(last===key)return;
    last=key;
    const next=scene(members,groups,scope.name);
    const fingerprint=v=>JSON.stringify(v?.faces.map(f=>[f.id,f.group,f.items.map(m=>m.instance_id||m.name)]));
    const changed=!view||focus!==scope.name||fingerprint(view)!==fingerprint(next);
    if(focus!==scope.name){
      if(!focus&&scope.name)overview={yaw,pitch,top:root.scrollTop};
      if(!scope.name&&overview){
        yaw=overview.yaw;pitch=overview.pitch;restoreTop=overview.top;overview=null;
      }else{yaw=0;pitch=.26;restoreTop=null}
      root.dataset.rotation=String(Math.round(yaw*180/Math.PI));
      root.dataset.tilt=String(Math.round(pitch*180/Math.PI));
    }
    if(changed){
      cancelDrag();clearLight();box?.close();
      shape=chosen=over=pinned="";base=geometry=null;
      for(const link of links.values()){link.node.remove();link.hit.remove()}
      links.clear();defs.replaceChildren();focus=scope.name;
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
    for(const [k,v] of nodes)if(!keep.has(k)){v.node.remove();v.bracket?.remove();nodes.delete(k)}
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
    requestFrame();
  }
  function render(d){
    if(!d.room||d.empty||!d.members?.length)return;
    if(room!==d.room){
      box?.close();cancelDrag();clearLight();room=d.room;flowFrames=0;chosen=over=pinned=last=shape=focus="";
      view=null;overview=restoreTop=null;seen=0;primed=false;yaw=0;pitch=.26;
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
  window.SwarmComb=Object.freeze({render,motion(){
    if(!root||!active()||!onscreen||document.hidden)return undefined;
    return {state:root.dataset.motion||"empty",links:links.size,frames:flowFrames};
  },tab(on){
    document.body.classList.toggle("sc-basic-graph",on);visibility();
  }});
})();
