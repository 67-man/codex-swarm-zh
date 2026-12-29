// Live honeycomb. The host's replay and its original message graph remain intact.
(() => {
  "use strict";
  const {el,button,bee,people,activity,status,open,clip}=window.SwarmProfile;
  const css=document.createElement("style");
  css.textContent=`
#tab-graph.sc-work>:not(#sw-comb),#sw-comb[hidden],#sw-comb [hidden],#sw-comb.sc-replay>:not(.sc-mode),
body.sc-view #sw-team :is(.tm-names,.tm-detail),body.sc-view.sc-basic-graph main>:is(#area,#controls,#filters,#caption,#info,#send){display:none!important}
body.sc-view #sw-team .tm-fold:before{display:none}
body.sc-view #sw-team .tm-fold{pointer-events:none}
body.sc-view #sw-team .tm-top{gap:4px}
body.sc-view.sc-basic-graph #sw-comb{overflow:auto;scrollbar-width:thin;flex:auto;min-height:0}
body.sc-basic-graph:not(.sc-view) main{gap:6px}
#sw-comb{--sc-ink:var(--sw-fg,var(--fg,CanvasText));--sc-hint:var(--sw-fg-muted,var(--muted,#777));
  --sc-rule:var(--sw-line,var(--line,#8884));--sc-paper:var(--sw-card,var(--bg,Canvas));--sc-soft:color-mix(in srgb,var(--sc-ink) 5%,transparent);
  --sc-green:light-dark(#178465,#69d8af);--sc-amber:light-dark(#9e6417,#f2c47f);
  position:relative;display:grid;min-width:0;grid-template-columns:100%;align-content:start;gap:9px;
  color:var(--sc-ink);padding:3px 0 12px;font-size:12px;container-type:inline-size}
#sw-comb *{box-sizing:border-box}
#sw-comb button{font:inherit;color:inherit;cursor:pointer;background:none;border:0;padding:0;min-width:0}
#sw-comb button:focus-visible{outline:2px solid var(--sc-amber);outline-offset:1px}
#sw-comb :is(.sc-mode,.sc-filters,.sc-event){display:flex;align-items:center;gap:6px;min-width:0}
#sw-comb .sc-mode{justify-self:center;border-radius:10px;background:var(--sc-soft);padding:3px;gap:2px}
#sw-comb .sc-mode button{color:var(--sc-hint);padding:5px 14px;border-radius:8px;white-space:nowrap;font-size:12px;font-weight:500}
#sw-comb .sc-mode button[aria-pressed=true]{background:var(--sc-paper);box-shadow:0 1px 4px #0001,inset 0 0 0 1px var(--sc-rule);color:var(--sc-ink)}
#sw-comb .sc-filters{justify-content:safe center;overflow-x:auto;scrollbar-width:thin;max-width:100%;padding:2px 0}
#sw-comb .sc-kind,#sw-comb .sc-filter{color:var(--sc-hint);white-space:nowrap;flex:none;font-size:11px}
#sw-comb .sc-filter{padding:4px 8px;border-radius:12px}
#sw-comb .sc-filter:hover,#sw-comb .sc-filter[aria-pressed=true]{background:var(--sc-soft);color:var(--sc-ink)}
#sw-comb .sc-filter:not(:first-of-type):before{content:"";display:inline-block;width:7px;height:7px;background:var(--sc-tone);border-radius:3px;margin-right:4px}
#sw-comb .sc-scene{position:relative;isolation:isolate;overflow:hidden;min-width:0;max-width:100%;width:100%;margin:auto;border-radius:16px;
  --shape:polygon(50% 0%,100% 25%,100% 75%,50% 100%,0 75%,0 25%)}
#sw-comb .sc-scene.sc-wide{--shape:polygon(25% 0,75% 0,100% 50%,75% 100%,25% 100%,0 50%)}
#sw-comb .sc-scene svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}
#sw-comb .sc-mesh{z-index:-1;mask-image:radial-gradient(ellipse at center,#000 38%,transparent 87%)}
#sw-comb .sc-mesh polygon{stroke:color-mix(in srgb,#dea453 23%,transparent);stroke-width:1;fill:color-mix(in srgb,#eeb559 3%,transparent)}
#sw-comb .sc-cell{position:absolute;transform:translate(-50%,-50%);clip-path:var(--shape);isolation:isolate;
  display:flex;flex-direction:column;justify-content:center;align-items:center;gap:2px;border-radius:0;white-space:nowrap;
  background:color-mix(in srgb,var(--sc-tone) 53%,var(--sc-paper));--sc-dot:#92999e;transition:background-color .18s,opacity .18s}
#sw-comb .sc-cell:before{content:"";position:absolute;inset:1.5px;clip-path:var(--shape);z-index:-1;background:linear-gradient(145deg,
  color-mix(in srgb,var(--sc-tone) 8%,var(--sc-paper)),color-mix(in srgb,var(--sc-tone) 15%,var(--sc-paper)))}
#sw-comb .sc-cell:hover,#sw-comb .sc-cell:focus-visible{background:var(--sc-tone);outline:0}
#sw-comb .sc-cell:hover:before,#sw-comb .sc-cell:focus-visible:before{inset:3px}
#sw-comb .sc-cell.sc-muted{opacity:.38}
#sw-comb .sc-cell[data-state=working]{--sc-dot:#25ad80}
#sw-comb .sc-cell[data-state=queued]{--sc-dot:#dba248}
#sw-comb :is(.sc-cell[data-state=blocked],.sc-cell[data-state=review]){--sc-dot:#e17151}
#sw-comb .sc-face{position:relative;display:inline-flex;align-items:center;justify-content:center;width:42px;height:34px}
#sw-comb .sp-bee{width:100%;height:auto;image-rendering:pixelated}
#sw-comb .sc-dot{position:absolute;right:0;bottom:0;width:8px;height:8px;border-radius:50%;background:var(--sc-dot);box-shadow:0 0 0 1.5px var(--sc-paper)}
#sw-comb .sc-cell :is(.sc-name,.sc-work,.sc-tag){max-width:74%;overflow:hidden;text-overflow:ellipsis;line-height:1.35}
#sw-comb .sc-cell .sc-name{font-size:13px;font-weight:650}
#sw-comb .sc-cell .sc-work{font-size:12px}
#sw-comb .sc-cell .sc-tag{font-size:11px;color:var(--sc-hint);max-width:69%}
#sw-comb .sc-scene:not(.sc-wide) .sc-tag{font-size:10px;max-width:65%}
#sw-comb .sc-cell[data-state=queued] .sc-tag{color:var(--sc-amber)}
#sw-comb .sc-cell[data-state=blocked] .sc-tag{color:var(--sw-error,var(--warn,#b5483b))}
#sw-comb .sc-small .sc-face{width:32px;height:26px}
#sw-comb .sc-small .sc-cell :is(.sc-name,.sc-work){font-size:11px}
#sw-comb .sc-small .sc-cell .sc-tag{font-size:10px}
#sw-comb .sc-edges{z-index:2}
#sw-comb .sc-edges.sc-behind{z-index:0}
#sw-comb .sc-cell{z-index:1}
#sw-comb .sc-edge{color:var(--sc-green)}
#sw-comb .sc-edge.sc-waiting{color:var(--sc-amber)}
#sw-comb .sc-edge.sc-message{color:var(--sc-hint)}
#sw-comb .sc-edge path{fill:none;stroke:currentColor;stroke-width:2.2;stroke-linecap:round}
#sw-comb .sc-edge .sc-edge-base{stroke:var(--sc-paper);stroke-width:6}
#sw-comb .sc-waiting .sc-shaft{stroke-dasharray:3 4}
#sw-comb .sc-edge .sc-head,#sw-comb .sc-packet{stroke:none;fill:currentColor}
#sw-comb .sc-handoffs{display:grid;gap:2px;width:100%;max-width:452px;justify-self:center}
#sw-comb button.sc-event{width:100%;gap:8px;padding:6px 10px;border-radius:9px;font-size:12px}
#sw-comb .sc-event:hover{background:var(--sc-soft)}
#sw-comb .sc-event span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#sw-comb .sc-arrow{color:var(--sc-hint);flex:none}
#sw-comb .sc-label{margin-left:auto;color:var(--sc-green);font-size:11px}
#sw-comb .sc-waiting .sc-label{color:var(--sc-amber)}
#sw-comb .sc-message .sc-label,#sw-comb .sc-empty{color:var(--sc-hint)}
#sw-comb .sc-empty{text-align:center;padding:5px}
@media(prefers-reduced-motion:no-preference){
  #sw-comb .sc-cell[data-state=working] .sp-bee{animation:sc-flight 2.4s ease-in-out infinite}
  #sw-comb .sc-cell:nth-child(even) .sp-bee{animation-delay:-1.1s}
  @keyframes sc-flight{0%,100%{transform:translateY(0)}50%{transform:translateY(-2px)}}
}
`;
  document.head.append(css);
  const NS="http://www.w3.org/2000/svg";
  function svg(tag,attrs={}){
    const n=document.createElementNS(NS,tag);
    for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));
    return n;
  }
  const swatches=["#4b93ec","#39b290","#9d7bf4","#e67b83","#689ea9","#b7914d"];
  let current=null,root=null,last="",filter="",replay=false,room="",watch=null,painted=false;
  let previousTransfers=new Set(),previousPosts=0;
  const native=()=>document.getElementById("tab-graph");
  const active=()=>native()?native().classList.contains("active"):document.body.classList.contains("sc-basic-graph");
  const idOf=h=>[h.source,h.target,h.reply,h.post].join("/");
  function lines(d,list){
    const peers=new Set(list.filter(m=>m.name!=="coordinator").map(m=>m.name));
    const pairs=new Map();
    function add(h){
      if(h.from===h.to||!peers.has(h.from)||!peers.has(h.to))return;
      const k=[h.from,h.to].sort().join("\n");
      const prior=pairs.get(k);
      if(prior?.state==="waiting"&&h.state!=="waiting")return;
      pairs.set(k,h);
    }
    const tasks=d.team?.tasks??[], handoffs=d.team?.handoffs;
    const boundary=tasks.length?Math.min(...tasks.map(t=>t.seq).filter(Boolean)):Math.max(0,d.total-12);
    for(const p of (d.posts||[]).slice(-48)){
      if(p.seq<boundary)continue;
      if(!peers.has(p.sender)||p.to?.includes("all")||/(^|\s)@all\b/i.test(p.body))continue;
      for(const to of p.to||[])add({from:p.sender,to,state:"message",post:p.seq});
    }
    if(handoffs?.length){
      for(const h of handoffs){
        if(h.state==="done"&&tasks.length)continue;
        add(h);
      }
    }else{
      for(const next of tasks)for(const prev of next.after??[]){
        const source=tasks.find(t=>t.id===prev);
        if(source)add({from:source.owner,to:next.owner,state:"waiting",source:prev,target:next.id});
      }
    }
    return Array.from(pairs.values());
  }
  // Axial hex coordinates. Transpose to flat-top cells in landscape panels.
  function layout(n,width){
    // Grow down the panel instead of squeezing large rosters into the
    // original four-cell diamond. Alternating rows share a hex lattice.
    if(n>4){
      const gap=8,k=Math.sqrt(3)/2;
      const columns=Math.max(2,Math.min(Math.ceil((n+1)/2),Math.floor(width/(108+gap))));
      const size=Math.min(144,(width-8-gap*(columns-1))/columns);
      const pitch=size+gap,h=size/k,centers=[];
      let row=0;
      while(centers.length<n){
        const slots=columns-(row%2);
        const count=Math.min(n-centers.length,slots);
        const start=Math.floor((slots-count)/2);
        for(let i=0;i<count;i++){
          centers.push({x:width/2+(i+start-(slots-1)/2)*pitch,y:7+h/2+row*k*pitch});
        }
        row++;
      }
      return {wide:false,gap,w:size,h,width,height:Math.ceil(14+h+(row-1)*pitch*k),pitch,size,centers};
    }
    const wide=width>=450;
    const gap=wide?11:8;
    const rows=n<=1?[[0,0]]:n===2?[[-.25,0],[.25,1]]:
      [[0,0],[-.5,1],[.5,1],...(n>=4?[[0,2]]:[])];
    const k=Math.sqrt(3)/2,extent=Math.max(...rows.map(p=>p[1]));
    const span=n===1?1:n===2?1.5:2;
    const fit=wide?(width-gap*(k*extent)-12)/(1/k+k*extent):(width-(span-1)*gap-8)/span;
    const available=Math.max(268,(window.innerHeight||620)-260);
    const cap=n<4?153:wide?Math.max(114,(available-gap-14)/2):Math.max(100,(available-2*k*gap-14)/(1/k+2*k));
    const size=Math.min(cap,wide?(n===1?153:165):n===1?133:132,Math.max(68,fit));
    const pitch=size+gap,long=size/k;
    const w=wide?long:size,h=wide?size:long;
    const height=Math.ceil((wide?span*pitch-gap:long+k*extent*pitch)+14);
    const point=(q,r)=>wide?
      {x:width/2+(r-extent/2)*pitch*k,y:height/2+q*pitch}:
      {x:width/2+q*pitch,y:height/2+(r-extent/2)*pitch*k};
    const centers=rows.map(([q,r])=>point(q,r));
    return {wide,gap,w,h,width,height,pitch,size,point,centers};
  }
  function drawBackground(stage,g){
    const mesh=svg("svg",{class:"sc-mesh",viewBox:"0 0 "+g.width+" "+g.height,"aria-hidden":true});
    const radius=g.size/Math.sqrt(3);
    const x=g.centers[0].x,y=g.centers[0].y;
    for(let row=-5;row<=7;row++)for(let col=-8;col<=8;col++){
      const cx=x+(g.wide?Math.sqrt(3)/2*row:(col+(row%2)*.5))*g.pitch;
      const cy=y+(g.wide?col+(row%2)*.5:Math.sqrt(3)/2*row)*g.pitch;
      if(cx < -radius||cy < -radius||cx>g.width+radius||cy>g.height+radius)continue;
      if(g.centers.some(p=>Math.abs(cx-p.x)<1&&Math.abs(cy-p.y)<1))continue;
      const hex=Array.from({length:6},(_,i)=>{
        const angle=i*Math.PI/3+(g.wide?0:Math.PI/6);
        return [(cx+Math.cos(angle)*radius).toFixed(1),(cy+Math.sin(angle)*radius).toFixed(1)].join(",");
      });
      mesh.append(svg("polygon",{points:hex.join(" ")}));
    }
    stage.append(mesh);
  }
  function cell(m,d,g,point,groups,index){
    const chosen=groups.find(x=>m.groups.includes(x.name)&&x.name===filter)||groups.find(x=>m.groups.includes(x.name));
    const lead=m.name==="coordinator",idx=chosen?groups.indexOf(chosen):index-1;
    const tone=lead?"#e4a139":swatches[Math.max(0,idx)%swatches.length];
    const node=button("",()=>open(m.name),"sc-cell");
    node.dataset.member=m.name;node.dataset.state=m.state;
    if(lead)node.classList.add("sc-lead");
    if(filter&&!lead&&!m.groups.includes(filter))node.classList.add("sc-muted");
    node.style.cssText="--sc-tone:"+tone+";width:"+g.w+"px;height:"+g.h+"px;left:"+point.x+"px;top:"+point.y+"px";
    const short=activity(m,d,true),state=status[m.state]||"成员";
    const group=chosen?chosen.name+(m.groups.length>1?" +"+(m.groups.length-1):""):"";
    const tag=lead?"协调者":group&&m.state==="working"?group:
      (m.state==="queued"?"等待":state)+(group?" · "+group:"");
    node.title=[m.name,state,...m.groups,m.position,m.task].filter(Boolean).join(" · ");
    node.setAttribute("aria-label",[m.name,state,short!==state?short:null,...m.groups,"查看成员详情"].filter(Boolean).join("，"));
    const face=el("span","sc-face");face.append(bee(m.name),el("span","sc-dot"));
    node.append(face,el("b","sc-name",m.name),el("span","sc-work",short),el("span","sc-tag",tag));
    return node;
  }
  function drawArrow(layer,from,to,h,animate,g){
    const dx=to.x-from.x,dy=to.y-from.y,len=Math.hypot(dx,dy);
    if(len<1)return;
    const a=Math.atan2(dy,dx)*180/Math.PI;
    const group=svg("g",{class:"sc-edge sc-"+h.state,transform:"translate("+from.x+" "+from.y+") rotate("+a+")"});
    group.dataset.from=h.from;group.dataset.to=h.to;
    const short=len<g.pitch*1.25;
    const x1=short?len/2-13:g.size*.47,x2=short?len/2+13:len-g.size*.47;
    const shaft="M "+x1+" 0 H "+(x2-2);
    group.append(svg("path",{class:"sc-edge-base",d:shaft}),svg("path",{class:"sc-shaft",d:shaft}),
      svg("path",{class:"sc-head",d:"M "+(x2-7)+" -4 L "+x2+" 0 L "+(x2-7)+" 4 Z"}));
    if(animate&&!matchMedia("(prefers-reduced-motion: reduce)").matches){
      const dot=svg("circle",{r:3,class:"sc-packet",cx:x1,cy:0,opacity:"0"});
      dot.append(svg("animate",{attributeName:"cx",from:x1,to:x2,dur:"1.2s",begin:"0s",repeatCount:1}),
        svg("animate",{attributeName:"opacity",values:"0;1;1;0",dur:"1.2s",begin:"0s",repeatCount:1}));
      group.append(dot);
    }
    layer.append(group);
  }
  function board(){
    if(!root||!current||!active()||replay)return;
    const d=current,groups=d.team?.groups??[], members=people(d);
    if(!members.length)return;
    const stage=root.querySelector(".sc-scene"),width=stage.clientWidth||root.clientWidth||320;
    const selected=groups.find(g=>g.name===filter);
    if(!selected)filter="";
    const edges=lines(d,members);
    const groupsFor=m=>groups.findIndex(g=>m.groups.includes(g.name));
    // Place receivers on the downstream side; use stable roster order for ties.
    const score=m=>edges.filter(e=>e.to===m.name&&e.state!=="message").length;
    members.sort((a,b)=>Number(b.name==="coordinator")-Number(a.name==="coordinator")||
      score(a)-score(b)||groupsFor(a)-groupsFor(b));
    const key=JSON.stringify([width,window.innerHeight,filter,d.room,d.team?.revision,d.team?.paused,d.archived,d.team?.group_label,groups,
      members.map(m=>[m.name,m.position,m.state,activity(m,d),m.task]),edges,!!window.SwarmHive?.beeSrc]);
    if(key===last)return;
    last=key;
    const focused=document.activeElement?.dataset?.member;
    const row=root.querySelector(".sc-filters");row.replaceChildren();row.hidden=!groups.length;
    if(groups.length){
      if(d.team.group_label)row.append(el("span","sc-kind",d.team.group_label));
      for(const category of [{name:""},...groups]){
        const b=button(category.name||"全部",()=>{filter=category.name;board()},"sc-filter");
        b.setAttribute("aria-pressed",String(category.name===filter));
        if(category.name)b.style.setProperty("--sc-tone",swatches[groups.indexOf(category)%swatches.length]);
        row.append(b);
      }
    }
    const g=layout(members.length,width);
    stage.style.height=g.height+"px";
    stage.classList.toggle("sc-wide",g.wide);stage.classList.toggle("sc-small",g.size<120);
    stage.replaceChildren();drawBackground(stage,g);
    const pos=new Map();
    members.forEach((m,i)=>{
      pos.set(m.name,g.centers[i]);stage.append(cell(m,d,g,g.centers[i],groups,i));
    });
    const overlay=svg("svg",{class:"sc-edges",viewBox:"0 0 "+g.width+" "+g.height,"aria-hidden":true});
    const behind=svg("svg",{class:"sc-edges sc-behind",viewBox:"0 0 "+g.width+" "+g.height,"aria-hidden":true});
    const lower=root.querySelector(".sc-handoffs");lower.replaceChildren();
    const labels={waiting:"等待交付",delivered:"已交接",done:"已完成",message:"发来消息"};
    for(const h of edges){
      if(filter&&!selected?.members.some(n=>n===h.from||n===h.to))continue;
      const fresh=painted&&!previousTransfers.has(idOf(h))&&h.state!=="waiting"&&
        (h.post??h.reply??0)>previousPosts;
      const from=pos.get(h.from),to=pos.get(h.to);
      const layer=Math.hypot(to.x-from.x,to.y-from.y)>g.pitch*1.25?behind:overlay;
      drawArrow(layer,from,to,h,fresh,g);
      const line=button("",()=>open(h.to),"sc-event sc-"+h.state);
      line.dataset.from=h.from;line.dataset.to=h.to;
      line.append(el("span","sc-from",h.from),el("span","sc-arrow","→"),el("span","sc-to",h.to),
        el("span","sc-label",labels[h.state]));
      const proof=h.reply||h.post;
      line.title=(h.state==="waiting"?h.to+" 在等待 "+h.from+" 交付":h.from+" → "+h.to+" · "+labels[h.state])+
        (proof?" · #"+proof:"");
      line.setAttribute("aria-label",line.title);lower.append(line);
    }
    if(!lower.childElementCount)lower.append(el("div","sc-empty",members.length===1?"等待成员加入":d.archived?"已归档":d.team?.paused?"已暂停后续派工":
      members.some(m=>m.name!=="coordinator"&&m.state==="working")?"各自进行中":"暂无交接"));
    previousTransfers=new Set(edges.map(idOf));previousPosts=d.total||0;painted=true;stage.append(behind,overlay);
    if(focused)Array.from(stage.querySelectorAll("button")).find(b=>b.dataset.member===focused)?.focus({preventScroll:true});
  }
  function switchView(next){
    replay=next;
    const host=native();
    const enabled=active()&&!replay;
    if(host)host.classList.toggle("sc-work",!replay);
    document.body.classList.toggle("sc-view",enabled);
    root.classList.toggle("sc-replay",replay);
    root.hidden=!host&&!active();
    root.querySelectorAll(".sc-mode button").forEach((b,i)=>b.setAttribute("aria-pressed",String(Boolean(i)===replay)));
    const fold=document.querySelector("#sw-team .tm-fold");
    if(fold)fold.disabled=enabled;
    if(enabled){
      const live=document.getElementById("replay-live");
      if(live&&!live.classList.contains("on"))live.click();
      if(!host&&typeof window.stop==="function"&&document.getElementById("play")?.textContent==="暂停")
        document.getElementById("play").click();
      board();
    }
    if(replay&&host)window.dispatchEvent(new Event("resize"));
  }
  function render(d){
    if(d.empty||!d.room||!d.members?.length)return;
    if(room!==d.room){
      room=d.room;filter="";last="";replay=false;painted=false;previousTransfers.clear();previousPosts=0;
    }
    current=d;
    const host=native(),nav=document.querySelector("main > nav");
    if(!host&&!nav)return;
    if(!root||!root.isConnected){
      root=el("section");root.id="sw-comb";root.setAttribute("aria-label","团队工作蜂巢");
      const menu=el("div","sc-mode");
      menu.append(button("工作蜂巢",()=>switchView(false)),button("消息回放",()=>switchView(true)));
      root.append(menu,el("div","sc-filters"),el("div","sc-scene"),el("div","sc-handoffs"));
      if(host){
        host.prepend(root);
        watch=new MutationObserver(()=>{
          const isGraph=host.classList.contains("active");
          document.body.classList.toggle("sc-view",isGraph&&!replay);
          const fold=document.querySelector("#sw-team .tm-fold");
          if(fold)fold.disabled=isGraph&&!replay;
          if(isGraph)board();
        });
        watch.observe(host,{attributes:true,attributeFilter:["class"]});
      }else nav.after(root);
      if(typeof ResizeObserver==="function")new ResizeObserver(()=>board()).observe(root);
      window.addEventListener("resize",board);
      switchView(false);
    }
    if(!host){root.hidden=!active();document.body.classList.toggle("sc-view",active()&&!replay)}
    board();
  }
  window.SwarmComb=Object.freeze({render,layout,lines,tab(on){
    document.body.classList.toggle("sc-basic-graph",on);
    if(root)switchView(replay);
  }});
})();
