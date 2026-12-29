// Native and basic hosts use the same planar network. Member buttons have
// a stable identity and fixed layout. Only SVG attributes change per frame.
(() => {
  "use strict";
  const {el,button,bee,people,open}=window.SwarmProfile;
  const {title,order,history,types}=window.SwarmNetwork;
  const {layout,group,path,xy,key,point,weave,veil,signal}=window.SwarmPlane;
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
#sw-comb .sc-web{stroke:var(--sc-fg);stroke-width:.82}
#sw-comb .sc-route{stroke:var(--sc-fg);opacity:.32;transition:opacity .18s}
#sw-comb .sc-route.sc-dim{opacity:.11}
#sw-comb .sc-route.sc-hot{opacity:.7}
#sw-comb .sc-route .sc-line{stroke-width:var(--sc-weight)}
#sw-comb .sc-route[data-flow=wait] .sc-line{stroke-dasharray:3.5 5}
#sw-comb .sc-route[data-flow=block] .sc-line{stroke-dasharray:5 2 1 2}
#sw-comb .sc-arrow{stroke-width:1.25}
#sw-comb .sc-targets{pointer-events:none;stroke:transparent}
#sw-comb .sc-edge{pointer-events:stroke;stroke-width:13;cursor:pointer;outline:none}
#sw-comb .sc-light{stroke:light-dark(#808389,#f2f3f4);pointer-events:none;fill:none}
#sw-comb .sc-field{stroke-width:.75}
#sw-comb .sc-field.sc-f0{opacity:.17}
#sw-comb .sc-field.sc-f1{opacity:.32}
#sw-comb .sc-fibre{stroke-width:.73}
#sw-comb .sc-fibre.sc-f0{opacity:.15;stroke-width:.59}
#sw-comb .sc-fibre.sc-f1{opacity:.36}
#sw-comb .sc-fibre.sc-f2{opacity:.65;stroke-width:.94}
#sw-comb .sc-fibre.sc-f3{opacity:.85;stroke-width:1.55}
#sw-comb .sc-haze{stroke-width:3.7;opacity:.17;filter:blur(2px)}
#sw-comb .sc-glow{stroke-width:4;opacity:.38;filter:blur(2.3px)}
#sw-comb .sc-trail{stroke:light-dark(#53565b,#ffffff)}
#sw-comb .sc-cell{position:absolute;display:grid;place-items:center;padding:0;margin:0;appearance:none;
 background:transparent;border:0;border-radius:10px;transform:none;translate:none;box-shadow:none;
 font:inherit;color:var(--sc-fg);cursor:pointer;overflow:visible;outline:none;touch-action:manipulation;transition:none}
#sw-comb .sc-chip{display:inline-flex;align-items:center;justify-content:center;gap:5px;white-space:nowrap;
 background:var(--sc-bg);max-width:100%;height:30px;min-width:0;border-radius:9px;padding:3px 7px;
 box-shadow:0 0 0 2px var(--sc-bg);transition:background-color .16s,color .16s;pointer-events:none}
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
  let root,stage,svgHost,web,geometry,rows,links=[],targets,layer,light,fields,points,trails,beam,haze;
  let snapshot=null,list=[],positions=new Map(),buttons=new Map(),routes=new Map();
  let last="",shape="",room="",chosen="",over="",pinned="",box=null;
  let raf=0,tick=0,time=0,onscreen=true,seen=0,initial=true,queue=[],flash=null;
  const isVisible=()=>!!root?.isConnected&&active()&&!document.hidden&&onscreen;
  const memberId=m=>m.instance_id||m.route||m.name;
  const setD=(n,d)=>{if(n.getAttribute("d")!==d)n.setAttribute("d",d)};
  function mount(){
    root=el("section");root.id="sw-comb";root.dataset.design="planar";
    root.setAttribute("aria-label","团队关系图");
    stage=el("div","sc-scene");
    svgHost=svg("svg","sc-map",{"aria-label":"团队协作线路"});
    web=svg("path","sc-web");
    targets=svg("g","sc-targets");layer=svg("g","sc-links",{"aria-hidden":"true"});
    light=svg("g","sc-light",{"aria-hidden":"true"});
    fields=[0,1].map(i=>svg("path","sc-field sc-f"+i));
    points=[0,1,2,3].map(i=>svg("path","sc-fibre sc-f"+i));
    beam=svg("path","sc-glow");
    trails=Array.from({length:9},(_,i)=>svg("path","sc-trail",{
      "stroke-width":.6+1.2*i/8,opacity:.13+.87*(i/8)**1.7}));
    haze=svg("path","sc-haze");
    light.append(...fields,haze,...points,beam,...trails);
    svgHost.append(web,layer,light,targets);
    stage.append(svgHost);root.append(stage);
    const tab=host();
    if(tab){
      tab.classList.add("sc-work");tab.prepend(root);
      new MutationObserver(visibility).observe(tab,{attributes:true,attributeFilter:["class"]});
    }else document.querySelector("main > nav").after(root);
    if(typeof ResizeObserver==="function"){
      new ResizeObserver(()=>arrange()).observe(root);
    }
    if(typeof IntersectionObserver==="function"){
      new IntersectionObserver(entries=>{onscreen=!!entries[0].isIntersecting;wake()}).observe(root);
    }
    root.addEventListener("keydown",e=>{
      if(e.key==="Escape"){chosen=pinned="";emphasis()}
    });
    stage.addEventListener("click",e=>{
      if(!e.target.closest(".sc-cell,.sc-edge")){chosen=pinned="";emphasis()}
    });
    document.addEventListener("visibilitychange",visibility);
    window.addEventListener("resize",arrange);
    motion?.addEventListener?.("change",()=>{flash=null;queue=[];wake()});
    visibility();
  }
  function visibility(){
    if(!root)return;
    root.hidden=!active();
    document.body.classList.toggle("sc-view",active());
    const fold=document.querySelector("#sw-team .tm-fold");
    if(fold)fold.disabled=active();
    if(!active()||document.hidden){
      if(raf)window.cancelAnimationFrame(raf);
      raf=0;over="";queue=[];flash=null;return;
    }
    sync();arrange();wake();
  }
  function bindMember(m){
    const id=memberId(m);
    let entry=buttons.get(id);
    if(!entry){
      const face=bee(m.name),name=el("span","sc-name");
      const node=button("",()=>{
        chosen=id;pinned="";emphasis();
        open(node.dataset.member);
      },"sc-cell");
      const chip=el("span","sc-chip");chip.append(face,name);node.append(chip);
      node.addEventListener("pointerenter",()=>{over=id;emphasis()});
      node.addEventListener("pointerleave",()=>{if(over===id){over="";emphasis()}});
      node.addEventListener("focus",()=>{over=id;emphasis()});
      node.addEventListener("blur",()=>{if(over===id){over="";emphasis()}});
      entry={node,face,name};buttons.set(id,entry);stage.append(node);
    }
    const {node,face,name}=entry;
    if(node.dataset.member!==m.name||!entry.native&&window.SwarmHive?.beeSrc){
      node.dataset.member=m.name;
      name.textContent=title(m.name);
      face.src=window.SwarmIdentity.beeSrc(m.name);
      entry.native=!!window.SwarmHive?.beeSrc;
      node.setAttribute("aria-label",name.textContent+"，查看成员详情");
    }
    node.classList.toggle("sc-lead",m.name==="coordinator");
    return node;
  }
  function emphasis(){
    const id=over||chosen;
    const idx=id?list.findIndex(m=>memberId(m)===id):-1;
    for(const [k,v] of buttons){
      v.node.setAttribute("aria-pressed",String(k===chosen));
    }
    for(const item of links){
      const yes=idx>=0?(idx===item.a||idx===item.b):item.key===pinned;
      item.node.classList.toggle("sc-hot",yes);
      item.node.classList.toggle("sc-dim",!yes&&(idx>=0||!!pinned));
    }
    if(motion?.matches)draw();
  }
  function arrange(){
    if(!active()||!root||!list.length||!stage)return;
    const width=Math.max(140,Math.floor(root.clientWidth||320));
    const height=Math.round(Math.max(215,Math.min((window.innerHeight||640)-182,Math.max(width*1.19,width*.77+75),710)));
    const id=JSON.stringify([width,height,list.map(memberId)]);
    if(id===shape)return;
    shape=id;
    const g=geometry=layout(list.length,width,height);
    stage.classList.toggle("sc-dense",list.length>=7);
    root.style.height=Math.min(height,g.height)+"px";
    stage.style.width=g.width+"px";stage.style.height=g.height+"px";
    svgHost.setAttribute("viewBox","0 0 "+g.width+" "+g.height);
    list.forEach((m,i)=>{
      const {node}=buttons.get(memberId(m)),p=g.centers[i];
      node.style.width=g.w+"px";node.style.height=g.h+"px";
      node.style.left=String(Math.round(p.x-g.w/2))+"px";
      node.style.top=String(Math.round(p.y-g.h/2))+"px";
    });
    root.scrollLeft=Math.max(0,(g.width-width)/2);
    root.scrollTop=Math.max(0,(g.height-height)/2);
    routes=new Map();
    const team=[];
    for(let a=0;a<list.length;a++)for(let b=a+1;b<list.length;b++){
      if(list.length<=20){
        const track=path(g,a,b);routes.set(track.key,track);team.push(track.d);
      }else{
        team.push("M"+xy(g.centers[a])+"L"+xy(g.centers[b]));
      }
    }
    web.dataset.count=team.length;
    setD(web,team.join(""));
    web.style.opacity=String(Math.min(.18,1.1/list.length));
    reconcile();
  }
  function edgeTitle(e){
    return title(e.from)+" → "+title(e.to)+" · "+(e.kind==="pass"&&e.source?"转交":types[e.kind][0])+(e.seq?" #"+e.seq:"");
  }
  function showPair(k){
    const data=rows.get(k);
    if(!data)return;
    pinned=k;chosen=over="";emphasis();
    if(box?.open)box.close();
    const dialog=box=el("dialog","sc-history");
    const members=[data.a,data.b].map(i=>title(list[i].name));
    dialog.setAttribute("aria-label","双方往来");
    const header=el("header"),close=button("×",()=>dialog.close());
    close.setAttribute("aria-label","关闭");
    header.append(el("strong","",members.join("  ↔  ")),close);dialog.append(header);
    const body=el("div","sc-entries");dialog.append(body);
    const messages=[...data.waiting,...data.events.slice().reverse()];
    let offset=0;
    function page(){
      for(const e of messages.slice(offset,offset+25)){
        const row=el("article");
        row.append(el("strong","",edgeTitle(e)));
        if(e.source&&e.kind==="pass")row.append(el("small","","来源 #"+e.source));
        if(e.body)row.append(el("p","",e.body));
        body.append(row);
      }
      offset+=25;
      if(offset<messages.length){
        const more=button("更早的往来",()=>{more.remove();page()});
        body.append(more);
      }
    }
    page();
    dialog.addEventListener("close",()=>{dialog.remove();if(dialog===box){box=null;pinned="";emphasis()}},{once:true});
    dialog.addEventListener("click",e=>{if(e.target===dialog)dialog.close()});
    document.body.append(dialog);dialog.showModal();
  }
  function reconcile(){
    if(!geometry||!rows)return;
    const existing=new Map(links.map(link=>[link.key,link]));
    links=[];
    for(const row of rows.values()){
      const {a,b,key:k,events,waiting}=row;
      const track=routes.get(k)||path(geometry,a,b);
      routes.set(k,track);
      const rec=events.at(-1)||waiting.at(-1);
      if(!rec)continue;
      let link=existing.get(k);existing.delete(k);
      if(!link){
        const node=svg("g","sc-route"),stroke=svg("path","sc-line"),arrows=svg("path","sc-arrow");
        const hit=svg("path","sc-edge",{role:"button",tabindex:0});
        node.append(stroke,arrows);layer.append(node);targets.append(hit);
        hit.addEventListener("click",()=>showPair(k));
        hit.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();showPair(k)}});
        hit.addEventListener("pointerenter",()=>{pinned=k;emphasis()});
        hit.addEventListener("pointerleave",()=>{if(!box&&pinned===k){pinned="";emphasis()}});
        hit.addEventListener("focus",()=>{pinned=k;emphasis()});
        hit.addEventListener("blur",()=>{if(!box&&pinned===k){pinned="";emphasis()}});
        link={node,stroke,arrows,hit,a,b,key:k};
      }
      const {hit,stroke,arrows,node}=link;
      link.track=track;link.data=row;link.last=rec;
      hit.dataset.from=rec.from;hit.dataset.to=rec.to;
      hit.setAttribute("aria-label",edgeTitle(rec)+"，查看双方往来");
      hit.dataset.count=events.length;hit.dataset.waiting=waiting.length;
      setD(stroke,track.d);setD(hit,track.d);
      node.dataset.flow=events.length?rec.kind:"wait";
      node.style.setProperty("--sc-weight",String(.71+Math.min(.9,Math.log2(events.length+1)*.22)));
      const direction=new Set(events.map(e=>positions.get(e.from)===a?1:-1));
      const marks=[];
      for(const sign of direction){
        const u=sign>0?.69:.31,p=point(track.p,track.q,track.c,u);
        const q=point(track.p,track.q,track.c,u+sign*.03);
        const d=Math.hypot(q.y-p.y,q.x-p.x)||1,dx=(q.x-p.x)/d,dy=(q.y-p.y)/d;
        marks.push("M"+xy({x:p.x-4*dx-2.5*dy,y:p.y-4*dy+2.5*dx})+"L"+xy(p)+
          "L"+xy({x:p.x-4*dx+2.5*dy,y:p.y-4*dy-2.5*dx}));
      }
      setD(arrows,marks.join(""));
      links.push(link);
    }
    for(const item of existing.values()){item.node.remove();item.hit.remove()}
    links.sort((a,b)=>(b.last.seq||0)-(a.last.seq||0));
    emphasis();draw();wake();
  }
  function draw(){
    if(!geometry||!active())return;
    const g=geometry,t=time;
    const background=veil(g,t);
    fields.forEach((n,i)=>setD(n,background[i]));
    if(!flash&&queue.length&&isVisible()&&!motion?.matches){
      const e=queue.shift(),a=positions.get(e.from),b=positions.get(e.to);
      const track=routes.get(key(a,b));
      if(track)flash={track,reverse:track.a!==a,start:t,duration:queue.length>4?.93:1.74};
    }
    const lines=[[],[],[],[]],glints=[],bloom=[];
    const limit=Math.min(8,links.length),choice=over||chosen;
    const rank=choice?list.findIndex(m=>memberId(m)===choice):-1;
    let painted=0;
    for(let i=0;i<links.length;i++){
      const item=links[i];
      if(!item.data.events.length)continue;
      const hot=!!(flash&&flash.track.key===item.key)||pinned===item.key||rank===item.a||rank===item.b;
      if(painted>=limit&&!hot||painted>=12)continue;
      const density=Math.min(1,3/Math.sqrt(links.length+1));
      const {bands,sparks,glare}=weave(item.track,t,links.length<=3,density);
      const faint=(rank>=0||pinned)&&!hot;
      for(let j=0;j<3;j++)lines[faint?0:j].push(bands[j]);
      if(!faint)bloom.push(...glare);
      if(!faint)for(const {p,r,alpha} of sparks){
        const w=r*alpha;
        if(w>.15)glints.push("M"+xy({x:p.x-w,y:p.y})+"l"+(w*2).toFixed(2)+" 0");
      }
      painted++;
    }
    if(flash){
      const u=(t-flash.start)/flash.duration;
      if(u>=1||motion?.matches)flash=null;
      else{
        const run=signal(flash.track,t,u,flash.reverse);
        const pieces=Array.from({length:9},()=>[]);
        for(const ray of run){
          for(let j=0;j<9;j++){
            pieces[j].push("M"+xy(ray.points[j])+"L"+xy(ray.points[j+1]));
          }
        }
        const glow=pieces.map(p=>p.join("")).join("");
        setD(beam,glow);
        trails.forEach((n,i)=>setD(n,pieces[i].join("")));
      }
    }
    if(!flash){setD(beam,"");for(const p of trails)setD(p,"")}
    setD(haze,bloom.join(""));
    lines[3].push(glints.join(""));
    points.forEach((n,i)=>setD(n,lines[i].join("")));
  }
  function step(stamp){
    raf=0;
    if(!isVisible()||motion?.matches)return;
    if(stamp-tick>=(links.length>10?29:15)){
      time+=Math.min(.068,(stamp-tick)/1000);tick=stamp;draw();
    }
    wake();
  }
  function wake(){
    if(!isVisible()||motion?.matches||list.length<2){
      if(raf)window.cancelAnimationFrame(raf);
      raf=0;
      if(motion?.matches&&geometry)draw();
      return;
    }
    if(!raf&&typeof window.requestAnimationFrame==="function")raf=window.requestAnimationFrame(step);
  }
  function sync(){
    if(!snapshot||!root||!active())return;
    const d=snapshot,groups=d.team?.groups||[],members=order(people(d),groups);
    const mark=JSON.stringify([members.map(m=>[memberId(m),m.name]),d.total,d.posts?.length,d.posts?.at(-1)?.seq,
      d.team?.handoffs,d.team?.tasks?.map(j=>[j.id,j.owner,j.seq,j.after,j.sources]),!!window.SwarmHive?.beeSrc,d.archived]);
    if(mark===last){wake();return}
    last=mark;list=members;
    positions=new Map(list.map((m,i)=>[m.name,i]));
    const ids=new Set(list.map(memberId));
    for(const [k,item] of buttons)if(!ids.has(k)){item.node.remove();buttons.delete(k)}
    if(!ids.has(over))over="";
    if(!ids.has(chosen))chosen="";
    list.forEach(bindMember);
    const {frames,pending}=history(d,list);
    rows=group(frames,pending,positions);
    const head=d.posts?.at(-1)?.seq||0;
    if(!initial&&!d.archived&&!motion?.matches&&isVisible()){
      const fresh=frames.filter(e=>e.seq>seen);
      // Animate each recorded handoff once. Historical loading, renaming,
      // resizes, hovering and duplicate polls never replay past work.
      queue.push(...fresh);
      if(queue.length>32)queue=queue.slice(-32);
    }
    seen=Math.max(head,d.total||0);initial=initial&&head<(d.total||0);
    const previous=shape;arrange();
    if(shape===previous)reconcile();
  }
  function render(d){
    if(!d.room||d.empty||!d.members?.length)return;
    if(room!==d.room){
      box?.close();room=d.room;chosen=over=pinned=last=shape="";
      seen=0;initial=true;queue=[];flash=null;time=0;
    }
    snapshot=d;
    if(!root?.isConnected){
      if(!host()&&!document.querySelector("main > nav"))return;
      mount();
    }
    sync();
  }
  window.SwarmComb=Object.freeze({render,tab(on){
    document.body.classList.toggle("sc-basic-graph",on);visibility();
  }});
})();
