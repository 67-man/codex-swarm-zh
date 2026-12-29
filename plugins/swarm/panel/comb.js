// Native and basic board renderer. All interactions here are local to this view.
(() => {
  "use strict";
  const {el,button,people,activity,status,open,clip}=window.SwarmProfile;
  const css=document.createElement("style");
  css.textContent=`
#tab-graph.sc-work>:not(#sw-comb),#sw-comb[hidden],#sw-comb [hidden],#sw-comb.sc-replay>:not(.sc-mode),
body.sc-view #sw-team :is(.tm-names,.tm-detail),body.sc-view.sc-basic-graph main>:is(#area,#controls,#filters,#caption,#info,#send){display:none!important}
body.sc-view #sw-team .tm-fold:before{display:none}
body.sc-view #sw-team .tm-fold{pointer-events:none}
body.sc-view #sw-team .tm-top{gap:4px}
body.sc-view.sc-basic-graph #sw-comb{overflow:auto;scrollbar-width:thin;flex:auto;min-height:0}
body.sc-basic-graph:not(.sc-view) main{gap:6px}
#sw-comb{
 --ink:var(--sw-fg,var(--fg,CanvasText));--fade:var(--sw-fg-muted,var(--muted,#858587));--paper:var(--sw-card,var(--bg,Canvas));
 --thin:color-mix(in srgb,var(--ink) 11%,transparent);--soft:color-mix(in srgb,var(--ink) 5%,transparent);
 --gold:light-dark(#c8ab71,#dfc797);--strong:light-dark(#825e23,#f5dfb1);--pale:light-dark(#f6eacb,#423a2a);
 --ground:light-dark(#fcfbf8,#191918);--card:light-dark(#fff,#222220);--mesh:var(--gold);
 --send:var(--strong);--deliver:var(--strong);--inspect:var(--strong);--chat:var(--strong);--honey:var(--gold);--waiting:var(--strong);
 --block:var(--strong);--flow:var(--strong);
 position:relative;isolation:isolate;display:grid;grid-template-columns:minmax(0,1fr);align-content:start;min-width:0;gap:6px;
 padding:2px 0 11px;font-size:12px;line-height:1.4;color:var(--ink);container-type:inline-size;font-variant-numeric:tabular-nums}
#sw-comb *{box-sizing:border-box}
#sw-comb button{font:inherit;color:inherit;cursor:pointer;background:none;border:0;padding:0;min-width:0;box-shadow:none}
#sw-comb button:disabled{cursor:default;opacity:.38}
#sw-comb :is(button,input):focus-visible{outline:1.5px solid var(--strong);outline-offset:1px}
#sw-comb :is(.sc-mode,.sc-filters,.sc-controls,.sc-event,.sc-legend,.sc-designs,.sc-zoom,.sc-tools,.sc-scope){display:flex;align-items:center;gap:6px;min-width:0}
#sw-comb .sc-mode{gap:15px;padding-inline:2px;min-height:27px}
#sw-comb .sc-mode button{color:var(--fade);border-radius:0;border-bottom:1.5px solid transparent;font-size:12px;white-space:nowrap;padding:4px 0}
#sw-comb .sc-mode button[aria-pressed=true]{color:var(--ink);border-color:var(--gold);font-weight:600}
#sw-comb .sc-tools{position:absolute;top:4px;right:1px;z-index:5}
#sw-comb .sc-zoom{gap:0;color:var(--fade)}
#sw-comb .sc-zoom button{display:grid;place-items:center;border-radius:6px;height:24px;width:24px;font-size:14px}
#sw-comb .sc-zoom button:nth-child(2){font-size:11px;width:auto;padding-inline:4px}
#sw-comb .sc-zoom button:hover,#sw-comb .sc-filter:hover{color:var(--ink);background:var(--soft)}
#sw-comb .sc-focus-mark{width:13px;height:13px}
#sw-comb.sc-focus:not(.sc-replay){position:fixed;inset:0;background:var(--paper);z-index:2000;padding:10px;overflow:auto;scrollbar-width:thin}
#sw-comb.sc-focus .sc-tools{top:12px;right:12px}
#sw-comb .sc-filters{justify-content:safe center;overflow-x:auto;max-width:100%;scrollbar-width:thin}
#sw-comb .sc-kind,#sw-comb .sc-filter{font-size:11px;white-space:nowrap;color:var(--fade);flex:none}
#sw-comb .sc-filter{padding:3px 7px;border-radius:7px}
#sw-comb .sc-filter[aria-pressed=true]{color:var(--strong);background:color-mix(in srgb,var(--gold) 14%,transparent)}
#sw-comb .sc-field{
 --gold:#e2c893;--strong:#f4e1bb;--pale:#f0daad;--fade:#c4baa8;--ink:#fbf6e9;--ground:#111211;
 overflow:hidden;position:relative;border-radius:16px;background:var(--ground);color:var(--ink);
 border:1px solid #d7bc7d25;isolation:isolate;min-width:0;max-width:100%}
#sw-comb .sc-pan{position:relative;overflow:hidden}
#sw-comb .sc-scene{isolation:isolate;position:relative;margin:auto;cursor:grab;touch-action:none;user-select:none;outline:none;contain:layout paint}
#sw-comb .sc-scene.sc-dragging,#sw-comb .sc-dragging *{cursor:grabbing!important}
#sw-comb .sc-scene:focus-visible{outline:1px solid #ddc6964d;outline-offset:-2px}
#sw-comb .sc-scene>svg{display:block;position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none;fill:none;color:var(--gold)}
#sw-comb .sc-bg{z-index:0;stroke:currentColor}
#sw-comb .sc-rim{stroke-width:.86;opacity:.52}
#sw-comb .sc-far{stroke-width:.55;opacity:.088}
#sw-comb .sc-near{stroke-width:.69;opacity:.234}
#sw-comb .sc-facet{stroke-width:.78;stroke-linecap:round;stroke-linejoin:round}
#sw-comb .sc-web{stroke-width:.94}
#sw-comb .sc-edges{z-index:1}
#sw-comb .sc-edge{color:var(--gold);stroke-linecap:round;stroke-linejoin:round;outline:none;cursor:pointer}
#sw-comb .sc-edge .sc-band{fill:currentColor;opacity:.072}
#sw-comb .sc-edge .sc-link{stroke:currentColor;stroke-width:1.04;opacity:.77}
#sw-comb .sc-edge .sc-chevron{stroke:currentColor;stroke-width:1.45}
#sw-comb .sc-edge .sc-hit{stroke:transparent;pointer-events:stroke;stroke-width:14}
#sw-comb .sc-edge[data-flow=pass] .sc-link{stroke-width:1.4}
#sw-comb .sc-edge[data-flow=talk] .sc-link{stroke-dasharray:1.5 3.8}
#sw-comb .sc-edge[data-flow=review] .sc-link{stroke-dasharray:8 3}
#sw-comb .sc-edge[data-flow=block] .sc-link{stroke-dasharray:5 3 1 3}
#sw-comb .sc-edge.sc-waiting .sc-link{stroke-dasharray:3 6;opacity:.64}
#sw-comb .sc-edge.sc-waiting .sc-band{opacity:0}
#sw-comb .sc-edge.sc-soft{opacity:.49}
#sw-comb .sc-edge:is(:hover,:focus-visible,.sc-hot){opacity:1;color:#f6dfb2}
#sw-comb .sc-edge:is(:hover,:focus-visible,.sc-hot) .sc-link{stroke-width:1.6;opacity:.96}
#sw-comb .sc-edge:is(:hover,:focus-visible,.sc-hot) .sc-band{opacity:.21}
#sw-comb .sc-trail{stroke:#fff1ce}
#sw-comb .sc-pin{fill:white;filter:drop-shadow(0 0 3px #ffd789)}
#sw-comb .sc-echo{stroke:#fee7b9;stroke-width:1.25}
#sw-comb .sc-cell{position:absolute;z-index:3;transform:translate(-50%,-50%);height:25px;width:25px;
 display:grid;place-items:center;overflow:visible;border:0;border-radius:100%;--depth:.6}
#sw-comb .sc-dot{position:absolute;width:calc(6px + 4px * var(--depth));height:calc(6px + 4px * var(--depth));
 background:#f2dbad;border-radius:100%;box-shadow:0 0 0 3px #debf8b21,0 0 11px #e7bd6744;transition:background .16s}
#sw-comb .sc-endpoint .sc-dot{background:#ffedc3;box-shadow:0 0 0 3px #d9b66a38,0 0 12px #d7a55982}
#sw-comb .sc-lead{z-index:4}
#sw-comb .sc-lead .sc-dot{background:#fff0c9;width:12px;height:12px;box-shadow:0 0 0 4px #e4b76119,0 0 14px #f5be6770}
#sw-comb .sc-lead .sc-dot:before{content:"";position:absolute;inset:-5px;border:1px solid #edcb8794;border-radius:50%}
#sw-comb .sc-id{display:grid;justify-items:center;gap:0;position:absolute;transform:translate(-50%,-50%);
 color:#f3eee4;text-align:center;pointer-events:auto;line-height:1.34}
#sw-comb .sc-id span,#sw-comb .sc-id b{min-width:0;max-width:100%;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;
 text-shadow:0 1px 1px #10100f,0 0 4px #10100f,0 0 7px #10100f,0 0 9px #10100f}
#sw-comb .sc-id .sc-name{font-size:13px;font-weight:620;letter-spacing:.015em}
#sw-comb .sc-id .sc-work{font-size:11px;color:#c6c2b7}
#sw-comb .sc-id .sc-state{font-size:10px;color:#aaa698}
#sw-comb .sc-id .sc-name:only-child{color:#f5dfb6}
#sw-comb .sc-lead .sc-name{color:var(--strong);font-size:14px}
#sw-comb .sc-brief :is(.sc-work,.sc-state),#sw-comb .sc-distant .sc-id{display:none}
#sw-comb .sc-muted{opacity:.43}
#sw-comb .sc-cell:is(:hover,:focus-visible){z-index:6;opacity:1}
#sw-comb .sc-cell:is(:hover,:focus-visible) :is(.sc-work,.sc-state){display:block}
#sw-comb .sc-cell:is(:hover,:focus-visible) .sc-id{display:grid;background:#111211e6;border-radius:9px;box-shadow:0 0 5px 4px #111211cd}
#sw-comb .sc-cell:is(:hover,:focus-visible) .sc-dot{background:#ffedbb;outline:1px solid var(--strong);outline-offset:5px}
#sw-comb .sc-cell[data-state=blocked] .sc-state{color:#ffdd9d}
#sw-comb .sc-cell[data-state=blocked] .sc-dot{background:#181612;outline:1.5px solid #e7c68f}
#sw-comb .sc-scope{position:absolute;top:12px;left:14px;gap:5px;font-size:11px;color:var(--fade);pointer-events:none;z-index:4}
#sw-comb .sc-scope i{width:4px;height:4px;background:var(--gold);border-radius:50%}
#sw-comb .sc-scope[data-phase=history]{color:var(--gold)}
#sw-comb button.sc-spin{position:absolute;right:9px;top:7px;z-index:4;display:grid;place-items:center;width:26px;height:26px;border:1px solid #dfc88f30;border-radius:50%;color:var(--gold)}
#sw-comb .sc-spin svg{width:13px;height:13px}
#sw-comb .sc-spin:hover{background:#e4c48119}
#sw-comb .sc-legend{display:flex;align-items:center;justify-content:center;gap:4px 9px;flex-wrap:wrap;min-width:0;padding:2px 5px 9px}
#sw-comb .sc-legend button{gap:4px;display:flex;align-items:center;font-size:10.5px;line-height:1.5;white-space:nowrap;color:var(--fade);padding:2px;border-radius:5px}
#sw-comb .sc-legend button:is(:hover,[aria-pressed=true]){color:var(--strong);background:#dac5901c}
#sw-comb .sc-swatch{display:block;width:13px;height:0;border-top:1px solid var(--gold)}
#sw-comb [data-flow=pass] .sc-swatch{border-top:3px double var(--gold)}
#sw-comb [data-flow=review] .sc-swatch,#sw-comb [data-flow=wait] .sc-swatch{border-top-style:dashed}
#sw-comb [data-flow=talk] .sc-swatch{border-top-style:dotted}
#sw-comb [data-flow=team] .sc-swatch{opacity:.5}
#sw-comb [data-flow=block] .sc-swatch{border-top:0;width:8px;height:8px;border:1px solid var(--gold);border-radius:2px}
#sw-comb .sc-detail,#sw-comb .sc-empty{color:var(--fade);font-size:11px;text-align:center;padding:3px 12px 9px;line-height:1.6}
#sw-comb .sc-clear{justify-self:center;color:var(--strong);font-size:11px;max-width:100%;white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
#sw-comb .sc-transport{padding:8px 10px 0;display:grid;gap:6px;min-width:0;border-top:1px solid var(--thin);margin:0 5px}
#sw-comb .sc-controls{gap:5px}
#sw-comb .sc-controls button{border-radius:50%;width:25px;height:25px;display:grid;place-items:center;flex:none}
#sw-comb .sc-controls .sc-play{width:28px;height:28px;background:#cae4ff;color:#0e1727}
#sw-comb .sc-controls button:not(.sc-play):not(:disabled):hover{background:var(--soft)}
#sw-comb .sc-controls .sc-follow{width:auto;height:auto;white-space:nowrap;gap:3px;border-radius:7px;padding:3px 6px;
 font-size:11px;color:var(--fade);background:var(--soft)}
#sw-comb .sc-controls .sc-follow[aria-pressed=false]{color:var(--send);background:color-mix(in srgb,var(--send) 9%,transparent)}
#sw-comb .sc-controls .sc-repeat{color:var(--fade)}
#sw-comb .sc-controls .sc-time{min-width:32px;color:var(--fade);font-size:11px;white-space:nowrap;text-align:center}
#sw-comb .sc-scrub{flex:1;min-width:24px;position:relative;height:23px;margin:0 2px}
#sw-comb .sc-scrub:before{content:"";position:absolute;left:0;right:0;top:50%;height:2px;border-radius:3px;background:var(--thin)}
#sw-comb .sc-scrub .sc-signalbars{width:100%;height:100%;overflow:visible;display:block}
#sw-comb .sc-scrub input{margin:0;position:absolute;inset:0;width:100%;height:100%;background:transparent;appearance:none;cursor:pointer;
 border:none;border-radius:9px;padding:0;accent-color:var(--flow)}
#sw-comb .sc-scrub input::-webkit-slider-thumb{appearance:none;background:#fff;border:1px solid var(--paper);
 box-shadow:0 0 6px var(--flow);width:8px;height:16px;border-radius:3px}
#sw-comb .sc-log{min-width:0;display:grid;gap:5px;order:-1}
#sw-comb .sc-current{min-width:0;padding:2px 0;display:grid;gap:4px}
#sw-comb .sc-event{gap:6px;font-weight:600;line-height:1.4;text-align:left;width:100%}
#sw-comb .sc-event span{white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
#sw-comb .sc-event .sc-badge{flex:none;font-size:11px;color:var(--flow);font-weight:650}
#sw-comb .sc-event .sc-arrow{color:var(--flow);flex:none}
#sw-comb .sc-event .sc-meta{color:var(--fade);font-size:11px;flex:none;margin-left:auto;font-weight:400}
#sw-comb .sc-current .sc-content{font-size:12px;line-height:1.48;overflow-wrap:anywhere;text-align:left;display:-webkit-box;overflow:hidden;
 -webkit-line-clamp:2;-webkit-box-orient:vertical;white-space:pre-wrap}
#sw-comb .sc-current .sc-content[aria-expanded=true]{display:block;max-height:180px;overflow-y:auto;scrollbar-width:thin}
#sw-comb .sc-current .sc-content:hover{color:var(--flow)}
#sw-comb .sc-related{display:flex;gap:4px 10px;flex-wrap:wrap;align-items:center;min-width:0}
#sw-comb .sc-related button{color:var(--flow,var(--send));font-size:11px;text-align:left}
#sw-comb .sc-related button:hover{text-decoration:underline}
#sw-comb .sc-handoffs{display:grid;gap:2px;min-width:0}
#sw-comb .sc-handoffs button{font-size:11px;text-align:left;color:var(--waiting);padding:3px 5px;border-radius:8px;
 white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#sw-comb .sc-handoffs button:hover,#sw-comb .sc-handoffs button[aria-pressed=true]{background:var(--soft)}
#sw-comb .sc-empty{color:var(--fade);text-align:center;padding:3px 4px 1px;line-height:1.6;font-size:11px}
#sw-comb .sc-detail{font-size:11px;color:var(--fade);text-align:center;padding:0 10px 7px}
#sw-comb .sc-clear{max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:11px;justify-self:center;color:var(--send)}
#sw-comb .sc-clear{margin-top:4px}
#sw-comb .sc-controls .sc-play{background:var(--pale);color:var(--strong)}
#sw-comb .sc-controls .sc-repeat[aria-pressed=true]{color:var(--strong);background:var(--pale)}
#sw-comb .sc-scrub input::-webkit-slider-thumb{background:var(--strong);box-shadow:none;border-radius:2px;width:4px}
#sw-comb .sc-scrub{--flow:var(--gold)}
#sw-comb .sc-event .sc-badge{font-weight:600;letter-spacing:.02em}
#sw-comb .sc-transport{margin:0;padding:4px 3px 0;gap:6px;border:none}
#sw-comb .sc-transport .sc-content{color:var(--fade)}
#sw-comb .sc-transport .sc-content:hover{color:var(--ink)}
@container(max-width:390px){
 #sw-comb .sc-mode{gap:11px}
 #sw-comb .sc-legend{gap:2px 5px}
 #sw-comb .sc-legend button{font-size:10px}
 #sw-comb .sc-swatch{width:9px}
 #sw-comb .sc-transport{padding-inline:1px}
 #sw-comb .sc-controls{gap:3px}
 #sw-comb .sc-event{gap:4px}
 #sw-comb .sc-event .sc-meta{font-size:10px}
 #sw-comb .sc-controls button:not(.sc-follow){height:23px;width:23px}
 #sw-comb .sc-controls .sc-play{width:26px;height:26px}
}
@container(max-width:270px){
 #sw-comb .sc-mode{gap:9px}
 #sw-comb .sc-mode button{font-size:11px}
 #sw-comb .sc-zoom button{width:19px}
 #sw-comb .sc-controls button:not(.sc-follow){height:19px;width:19px}
 #sw-comb .sc-event .sc-meta time{display:none}
 #sw-comb .sc-controls .sc-follow{padding:2px 3px}
}
`;
  document.head.append(css);
  const NS="http://www.w3.org/2000/svg";
  function svg(tag,attrs={}){
    const n=document.createElementNS(NS,tag);
    for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));
    return n;
  }
  const native=()=>document.getElementById("tab-graph");
  const active=()=>native()?native().classList.contains("active"):document.body.classList.contains("sc-basic-graph");
  const reduced=()=>window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  const {types,summary,title,order,lines,links,pair,history}=window.SwarmNetwork;
  const format=t=>t&&Number.isFinite(+t)?new Date(+t).toLocaleTimeString("zh-CN",{hour12:false}):"";
  const label=h=>h.source&&h.kind==="pass"?"转交":h.kind==="wait"&&h.ready?"待转交":types[h.kind][0];
  const caption=h=>title(h.from)+" → "+title(h.to)+" · "+label(h)+(h.seq?" #"+h.seq:"");
  const matches=(e,p)=>!p||pair(e.from,e.to)===p;
  let root,current,ui,room="",original=false,filter="",only="",focus="",zoom=1,info=false;
  let last="",view=null,observer=null;
  let cursor=null,clock=0,playing=false,following=false,loop=false,hold=0,expanded="",seen=0,initial=true;
  const onScreen=()=>root?.isConnected&&!document.hidden&&active()&&!original;
  // The only markers in this view are actual people. Pointer and keyboard
  // input rotate the same 3D camera, without mutating the board or its cursor.
  let raf=0,previousTick=0,hover=false,visible=true;
  const sphere=window.SwarmGlobe;
  const shell=sphere.wireframe();
  const freshCamera=()=>({yaw:0,pitch:0,vx:0,vy:0,t:0,phase:0,auto:!reduced(),anchor:null,suppressUntil:0});
  let cam=freshCamera();
  function cell(m,d){
    const lead=m.name==="coordinator";
    const node=button("",()=>open(m.name),"sc-cell"+(lead?" sc-lead":""));
    node.dataset.member=m.name;node.dataset.state=m.state;
    const short=activity(m,d,true),state=status[m.state]||"成员",name=title(m.name);
    const text=short===state?"":short;
    node.title=[name,state,...m.groups,m.position,short,m.task].filter(Boolean).join(" · ");
    node.setAttribute("aria-label",[name,state,text,...m.groups,"查看成员详情"].filter(Boolean).join("，"));
    const id=el("span","sc-id"),dot=el("span","sc-dot");
    const task=el("span","sc-work",text||state);
    id.append(el("b","sc-name",name),task);
    if(!lead&&["blocked","review","queued","standby"].includes(m.state)&&text){
      id.append(el("span","sc-state",state));
    }
    node.append(dot,id);
    if((filter&&!lead&&!m.groups.includes(filter))||(focus&&!JSON.parse(focus).includes(m.name)))node.classList.add("sc-muted");
    node.addEventListener("pointerenter",()=>{hover=true});
    node.addEventListener("pointerleave",()=>{hover=false});
    return node;
  }
  function shape(tag,cls,attrs={}){return svg(tag,{class:cls,...attrs})}
  function makeSurface(w,h){
    const rootSvg=shape("svg","sc-bg",{viewBox:"0 0 "+w+" "+h,"aria-hidden":true});
    const rim=shape("circle","sc-rim"),near=shape("path","sc-near"),far=shape("path","sc-far");
    const web=shape("path","sc-web"),folds=Array.from({length:5},(_,i)=>shape("path","sc-facet",{opacity:[.045,.093,.18,.31,.48][i]}));
    rootSvg.append(rim,far,...folds,near,web);
    const layer=shape("svg","sc-edges",{viewBox:"0 0 "+w+" "+h,"aria-label":"点线查看双方往来"});
    return {rootSvg,layer,rim,near,far,folds,web};
  }
  function updateCamera(){
    const angle=cam.yaw+.38*Math.sin(cam.phase*.27);
    const pitch=cam.pitch+.106*Math.sin(cam.phase*.39);
    const {g,members,nodes,surface}=view;
    const projection=sphere.camera(g.width,g.height,angle,pitch,zoom);
    const {ox,oy,radius}=projection;
    const {xy}=sphere;
    const points=g.world.map(p=>({...projection.project(p),worldX:p[0],worldY:p[1]}));
    surface.rim.setAttribute("cx",ox);surface.rim.setAttribute("cy",oy);surface.rim.setAttribute("r",radius);
    if(g.prevAngle!==angle||g.prevPitch!==pitch||g.prevZoom!==zoom){
      const [back,front]=sphere.shell(shell,projection);
      surface.far.setAttribute("d",back);surface.near.setAttribute("d",front);
      g.prevAngle=angle;g.prevPitch=pitch;g.prevZoom=zoom;
      let web="";
      const n=points.length;
      for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){
        const p=points[i],q=points[j];
        web+=n>18?"M"+xy(p)+"L"+xy(q):sphere.edge(p,q,0,i+j,projection).d;
      }
      surface.web.setAttribute("d",web);surface.web.dataset.count=n*(n-1)/2;
      surface.web.style.opacity=String(Math.max(.027,.24/Math.max(1,(n-1)/3)));
      positionLabels(g,points,members,nodes);
    }
    const folds=sphere.facets(cam.t,projection,points);
    for(let i=0;i<folds.length;i++)surface.folds[i].setAttribute("d",folds[i]);
    const distance=performance.now()-view.started;
    const progress=Math.min(1,Math.max(0,distance/1390));
    for(const e of view.connections){
      const p=points[e.a],q=points[e.b];
      const path=sphere.edge(p,q,e.lane,e.a+e.b,projection);
      if(e.lastD!==path.d){
        e.lastD=path.d;
        for(const node of [e.line,e.tap])node.setAttribute("d",path.d);
        e.band.setAttribute("d",path.ribbon);
        const tip=path.at(.74);
        e.arrow.setAttribute("transform","translate("+xy(tip)+") rotate("+tip.angle+")");
        e.root.style.setProperty("--back",String((p.z+q.z+2)/4));
      }
      if(e.glints){
        if(progress>=1){
          e.glints.root.remove();e.glints=null;
        }else{
          const t=progress*progress*(3-2*progress),op=Math.min(1,t*16,(1-t)*8);
          const {trail,pin,echo}=e.glints;
          for(let i=0;i<trail.length;i++){
            const start=Math.max(.01,t-(i+1)*.042),end=Math.max(start,t-i*.042);
            trail[i].setAttribute("d",path.stroke(start,end));
            trail[i].setAttribute("opacity",op*(1-i/trail.length)**1.7);
          }
          pin.setAttribute("transform","translate("+xy(path.at(t))+") rotate("+path.at(t).angle+")");
          pin.setAttribute("opacity",op);
          const k=Math.min(1,Math.max(0,(progress-.68)*3.125));
          echo.setAttribute("cx",q.x);echo.setAttribute("cy",q.y);
          echo.setAttribute("r",6+19*k);echo.setAttribute("opacity",k===0?0:(1-k)*.94);
        }
      }
    }
  }
  function positionLabels(g,points,members,nodes){
    const occupied=[],W=g.width,H=g.height,many=nodes.length>8;
    const hot=view.selected;
    const priority=[...points.keys()].sort((a,b)=>{
      const rank=i=>!i?0:members[i].name===hot?.from||members[i].name===hot?.to?1:2;
      return rank(a)-rank(b);
    });
    for(const i of priority){
      const p=points[i],node=nodes[i],label=node.lastElementChild;
      const name=members[i].name,active=name===hot?.from||name===hot?.to;
      const small=i&&many&&!active;
      const w=Math.min(Math.max(small?49:80,Math.min(112,W*.32)),W-12);
      const h=small?20:i&&label.children.length>2?46:35;
      const dx=p.x<W*.5?1:-1,dy=p.y<H*.5?-1:1;
      const below=[0,14+h/2],above=[0,-14-h/2];
      const pref=!i?[below,above,[w/2+17,0],[-w/2-17,0]]:
        [dy===1?below:above,dy===1?above:below,[dx*(w/2+12),0],[-dx*(w/2+12),0],[dx*w*.4,dy*(h/2+15)]];
      let best=Infinity,place=null;
      for(let k=0;k<pref.length;k++){
        const [sx,sy]=pref[k];
        const x=Math.max(w/2+5,Math.min(W-w/2-5,p.x+sx));
        const y=Math.max(h/2+4,Math.min(H-h/2-4,p.y+sy));
        let score=k*1.7+Math.abs(x-p.x-sx)*.045+Math.abs(y-p.y-sy)*.1;
        for(const q of points){
          if(Math.abs(q.x-x)<w/2+8&&Math.abs(q.y-y)<h/2+9)score+=100;
        }
        for(const r of occupied){
          if(Math.abs(r.x-x)<(r.w+w)/2+4&&Math.abs(r.y-y)<(r.h+h)/2+3)score+=70;
        }
        if(k===g.slots[i])score-=3;
        if(score<best){best=score;place={x,y,w,h,slot:k}}
      }
      const hide=i&&!active&&(best>=60||p.x<0||p.x>W||p.y<0||p.y>H);
      if(!hide){occupied.push(place);g.slots[i]=place.slot}
      node.style.left=p.x+"px";node.style.top=p.y+"px";
      node.style.setProperty("--depth",((p.z+1)*.5).toFixed(3));
      node.classList.toggle("sc-distant",!!hide);
      node.classList.toggle("sc-brief",!!small);
      node.classList.toggle("sc-endpoint",!!active);
      label.style.width=w+"px";
      label.style.left="calc(50% + "+(place.x-p.x)+"px)";
      label.style.top="calc(50% + "+(place.y-p.y)+"px)";
    }
  }
  function renderLines(event,moving){
    if(!view)return;
    const {activeLinks,pos,g}=view;
    const layer=ui.edges;
    layer.replaceChildren();view.connections=[];view.selected=event;
    view.started=performance.now();
    const items=sphere.cluster(activeLinks,event).sort((a,b)=>Number(!!a.hot)-Number(!!b.hot));
    const counts=new Map();
    for(const e of items){
      const key=pair(e.from,e.to);
      counts.set(key,(counts.get(key)||0)+1);
    }
    for(const e of items){
      const k=pair(e.from,e.to),a=pos.get(e.from),b=pos.get(e.to);
      const selected=!!e.hot;
      const root=shape("g","sc-edge sc-"+e.state+(selected?" sc-hot":"")+
        (event&&!selected&&cursor!==null?" sc-soft":""),{
        "data-from":e.from,"data-to":e.to,"data-flow":e.kind,"data-count":e.count,
        tabindex:0,role:"button","aria-pressed":String(focus===k),
        "aria-label":caption(e)+"，点击查看双方往来"});
      const tip=svg("title");tip.textContent=caption(e)+"\n"+clip(summary(e.body),60);
      const band=shape("path","sc-band"),line=shape("path","sc-link"),tap=shape("path","sc-hit");
      const arrow=shape("path","sc-chevron",{d:selected?"M-4 -3.4 1 0 -4 3.4":"M-3 -2.4 .5 0 -3 2.4"});
      root.append(tip,band,line,arrow,tap);
      const lane=e.kind==="wait"?-1.7:counts.get(k)>1?1:0;
      let glints=null;
      if(selected&&moving&&!reduced()&&e.kind!=="wait"){
        const flow=shape("g","sc-packet",{"aria-hidden":true});
        const trail=Array.from({length:7},(_,i)=>shape("path","sc-trail",{"stroke-width":2.9-i*.3}));
        const pin=shape("path","sc-pin",{d:"M-8 -1.6 Q-1 -2.1 4 0 Q-1 2.1 -8 1.6 L-4 0Z"});
        const echo=shape("circle","sc-echo",{opacity:0});
        flow.append(...trail,pin,echo);root.append(flow);glints={root:flow,trail,pin,echo};
      }
      root.addEventListener("click",()=>selectPair(k));
      root.addEventListener("keydown",evt=>{if(evt.key==="Enter"||evt.key===" "){evt.preventDefault();selectPair(k)}});
      layer.append(root);view.connections.push({root,line,band,tap,arrow,a,b,lane,glints});
    }
    g.prevAngle=NaN;
    updateCamera();requestDraw();
  }
  function requestDraw(){
    if(!raf&&view&&visible&&onScreen()&&typeof window.requestAnimationFrame==="function"&&(!reduced()||cam.anchor||cam.auto)){
      raf=window.requestAnimationFrame(frame);
    }
  }
  function frame(now){
    raf=0;
    if(!view||!onScreen()||!visible)return;
    const dt=Math.min(.09,(now-previousTick)/1000);
    const busy=!!cam.anchor||now-view.started<1410;
    if(dt<(busy?.014:view.nodes.length>25?.049:.03)){requestDraw();return}
    previousTick=now;
    if(!cam.anchor&&!hover){
      cam.yaw+=cam.vx*dt;cam.pitch+=cam.vy*dt;
      cam.vx*=Math.exp(-5.4*dt);cam.vy*=Math.exp(-5.4*dt);
      if(cam.auto)cam.phase+=dt;
    }
    if(cam.auto&&!reduced())cam.t+=dt;
    updateCamera();
    if(cam.auto||cam.anchor||Math.abs(cam.vx)+Math.abs(cam.vy)>.002||busy)requestDraw();
  }
  function bindRotation(){
    const stage=ui.stage;
    stage.setAttribute("role","group");
    stage.setAttribute("aria-label","球形协作网络。拖动或用方向键旋转，按 Home 复位。");
    stage.tabIndex=0;
    stage.addEventListener("pointerdown",e=>{
      if(e.button!==0||!view||cam.anchor)return;
      cam.vx=cam.vy=0;
      cam.anchor={id:e.pointerId,x:e.clientX,y:e.clientY,t:e.timeStamp,moved:false};
    });
    stage.addEventListener("pointermove",e=>{
      const a=cam.anchor;if(!a||e.pointerId!==a.id||!view)return;
      const dx=e.clientX-a.x,dy=e.clientY-a.y;
      if(!a.moved&&Math.hypot(dx,dy)<4)return;
      if(!a.moved){stage.setPointerCapture?.(e.pointerId);stage.classList.add("sc-dragging");a.moved=true}
      const k=2.7/Math.min(view.g.width,view.g.height)/zoom,delta=Math.max(12,e.timeStamp-a.t);
      cam.yaw+=dx*k;cam.pitch-=dy*k;
      cam.vx=Math.max(-2,Math.min(2,dx*k*800/delta));cam.vy=Math.max(-2,Math.min(2,-dy*k*800/delta));
      a.x=e.clientX;a.y=e.clientY;a.t=e.timeStamp;
      updateCamera();
    });
    const release=e=>{
      if(!cam.anchor||cam.anchor.id!==e.pointerId)return;
      if(cam.anchor.moved)cam.suppressUntil=performance.now()+200;
      if(reduced()||e.timeStamp-cam.anchor.t>75)cam.vx=cam.vy=0;
      cam.anchor=null;stage.classList.remove("sc-dragging");hover=false;requestDraw();
    };
    stage.addEventListener("pointerup",release);stage.addEventListener("pointercancel",release);
    stage.addEventListener("lostpointercapture",release);
    window.addEventListener("pointerup",release);
    window.addEventListener("blur",()=>{cam.anchor=null;hover=false;stage.classList.remove("sc-dragging")});
    stage.addEventListener("click",e=>{
      if(e.detail&&performance.now()<cam.suppressUntil){e.preventDefault();e.stopImmediatePropagation()}
    },true);
    stage.addEventListener("keydown",e=>{
      if(e.key==="Home"){e.preventDefault();magnify(1);return}
      const dir={ArrowLeft:[-.16,0],ArrowRight:[.16,0],ArrowUp:[0,.16],ArrowDown:[0,-.16]}[e.key];
      if(!dir||!view)return;
      e.preventDefault();cam.yaw+=dir[0];cam.pitch+=dir[1];updateCamera();
    });
    if(typeof IntersectionObserver==="function"){
      new IntersectionObserver(entries=>{
        visible=!!entries[0].isIntersecting;if(visible)requestDraw();
      }).observe(stage);
    }
  }
  function updateSpin(){
    ui.spin.setAttribute("aria-pressed",String(cam.auto));
    ui.spin.title=cam.auto?"暂停球体动效":"启动球体动效";
    ui.spin.setAttribute("aria-label",ui.spin.title);
    ui.spin.replaceChildren(icon(cam.auto?"pause":"play"));
  }
  function maxZoom(){return 2.5}
  function magnify(value){
    zoom=Math.max(1,Math.min(maxZoom(),value));
    if(zoom===1){const auto=cam.auto;cam=freshCamera();cam.auto=auto}
    if(!view)return;
    filters(current.team?.groups??[],view.members);
    updateCamera();requestDraw();
  }
  function stop(){
    clearTimeout(clock);clock=0;playing=following=false;
    ui?.edges?.querySelectorAll(".sc-packet").forEach(n=>n.remove());
  }
  function go(i,play=false,live=false,motion=true){
    const wasCurrent=cursor===null||following;
    stop();
    if(!view||!onScreen())return;
    if(i===null)loop=false;
    const n=view.frames.length;
    cursor=i===null||!n?null:Math.min(Math.max(i,0),n-1);
    if(cursor!==null){
      playing=play;following=live;
      if(wasCurrent)hold=view.frames[n-1].seq;
    }
    expanded="";
    paint(motion);
    if(!playing)return;
    clock=setTimeout(()=>{
      if(!onScreen()){stop();return}
      const next=cursor+1;
      if(next<view.frames.length)go(next,true,following);
      else if(loop&&!following)go(0,true);
      else go(null,false,false,false);
    },following?1600:2100);
  }
  function play(){
    if(playing){go(cursor,false,false,false);return}
    const n=view.frames.length;
    go(cursor===null||cursor===n-1?0:cursor,true);
  }
  function selectPair(key){
    focus=focus===key?"":key;only="";refilter();
  }
  function refilter(){
    stop();loop=false;cursor=null;expanded="";last="";board();
  }
  function describe(h){
    const wrap=ui.log;
    wrap.replaceChildren();
    if(!h){
      if(!view.pending.length){
        const text=view.members.length===1?"当前只有指挥官。成员加入后，派工与交付会沿线显示。":
          focus||filter||only?"筛选范围内暂无往来":"浅线连接队友。还没有点名派工、交接或回帖。";
        wrap.append(el("div","sc-empty",text));
      }
      return;
    }
    const card=el("div","sc-current");card.dataset.flow=h.kind;
    const heading=button("",()=>selectPair(pair(h.from,h.to)),"sc-event");
    heading.setAttribute("aria-label","查看双方往来，"+caption(h));
    heading.dataset.from=h.from;heading.dataset.to=h.to;
    const stamp=el("span","sc-meta",(h.source?"#"+h.source+" → ":"")+"#"+h.seq);
    if(h.ts)stamp.append(el("time",""," · "+format(h.ts)));
    heading.append(el("span","sc-badge",label(h)),el("span","",title(h.from)),el("span","sc-arrow","→"),
      el("span","",title(h.to)),stamp);
    card.append(heading);
    const short=clip(summary(h.body)||types[h.kind][1],94);
    const content=button("",()=>{
      expanded=expanded===h.id?"":h.id;
      content.textContent=expanded?h.body:short;
      content.setAttribute("aria-expanded",String(!!expanded));
    },"sc-content");
    content.textContent=expanded===h.id?h.body:short;
    content.setAttribute("aria-expanded",String(expanded===h.id));
    content.title="展开或收起原帖";
    card.append(content);
    const related=el("div","sc-related");
    if(h.source){
      const origin=view.all.frames.find(f=>f.seq===h.source&&f.from===h.from);
      if(origin)related.append(button("原交付 #"+h.source,()=>jump(origin)));
      const dispatch=view.all.frames.find(f=>f.seq===h.seq&&f.kind==="assign"&&f.to===h.to);
      if(dispatch)related.append(button("指挥官转派 #"+h.seq,()=>jump(dispatch)));
    }else{
      const transfers=view.all.frames.filter(f=>f.source===h.seq&&f.from===h.from||f.seq===h.seq&&f.source&&f.to===h.to);
      for(const next of transfers)related.append(button("转交给 "+title(next.to)+" #"+next.seq,()=>jump(next)));
    }
    if(related.childElementCount)card.append(related);
    wrap.append(card);
  }
  function jump(item){
    only=focus=filter="";refilter();
    const index=view.frames.findIndex(e=>e.id===item.id);
    if(index!==-1)go(index);
  }
  // Each bar marks a recorded transfer. With long histories adjacent
  // events share one bar. Hue comes from the transfers, never random data.
  function drawTrace(frames,index){
    ui.bars.replaceChildren();
    const n=frames.length;
    const steps=Math.min(n,Math.max(8,Math.floor((ui.track.clientWidth||165)/4)));
    if(!steps)return;
    const w=Math.max(steps*4,ui.track.clientWidth||165),unit=w/steps;
    ui.bars.setAttribute("viewBox","0 0 "+w+" 24");
    for(let i=0;i<steps;i++){
      const a=Math.floor(n*i/steps),b=Math.floor(n*(i+1)/steps);
      const current=a<=index&&index<b;
      const e=frames[current?index:b-1];
      const level=Math.min(19,4+Math.log2(1+e.body.length)*1.6);
      const size=Math.min(4,unit*.57);
      const rect=svg("rect",{x:Math.max(0,(w-size)*(steps===1?1:i/(steps-1))),y:12-level/2,
        width:size,height:level,rx:1.5,opacity:current?1:a<index?.86:.4,
        "data-flow":e.kind,fill:"var(--flow)"});
      ui.bars.append(rect);
    }
  }
  function paint(moving=false){
    const {frames,pending}=view,n=frames.length,i=cursor??n-1;
    const e=frames[i];
    renderLines(e,moving);
    ui.controls.hidden=!n;
    ui.repeat.setAttribute("aria-pressed",String(loop));
    ui.repeat.title=loop?"关闭循环回放":"循环回放历史";
    ui.play.replaceChildren(icon(playing?"pause":"play"));
    ui.play.setAttribute("aria-label",playing?"暂停回放":"播放历史");
    ui.play.title=playing?"暂停回放":"按帖号顺序播放";
    ui.prev.disabled=i<=0;ui.next.disabled=i>=n-1;
    ui.range.max=Math.max(n-1,0);
    ui.range.value=Math.max(0,i);
    ui.range.setAttribute("aria-valuetext",e?caption(e):"无传递");
    ui.range.disabled=n<2;
    ui.track.dataset.flow=e?.kind||"";
    drawTrace(frames,i);
    ui.counter.textContent=(i+1)+"/"+n;
    ui.follow.setAttribute("aria-pressed",String(cursor===null));
    const fresh=cursor===null||following?0:frames.filter(f=>f.seq>hold).length;
    ui.follow.textContent=fresh>0?"最新 +"+fresh:"最新";
    ui.scope.dataset.phase=cursor===null?"last":following?"new":"history";
    ui.state.textContent=initial?"同步历史":cursor===null?(current.archived?"已归档":current.team?.paused?"已暂停":n?n+" 次传递":"暂无传递"):
      following?"新消息":playing?(loop?"循环回放":"历史回放"):"回看 #"+e.seq;
    ui.scope.title=cursor===null?"本房间可追溯的传递次数":"时间轴仅回放消息，成员资料显示当前状态";
    describe(e);
    ui.wait.replaceChildren();
    for(const dep of pending){
      const dest=button("",()=>selectPair(pair(dep.from,dep.to)));
      dest.setAttribute("aria-pressed",String(!!focus));
      dest.textContent=dep.ready?title(dep.from)+" → "+title(dep.to)+" · 待转交":
        title(dep.to)+" 等待 "+title(dep.from)+" 交付";
      if(dep.body)dest.textContent+=" · "+clip(summary(dep.body),26);
      dest.title=dest.textContent;ui.wait.append(dest);
    }
    ui.wait.hidden=!ui.wait.childElementCount;
    ui.log.hidden=!ui.log.childElementCount;
  }
  function filters(groups,members){
    ui.groups.replaceChildren();ui.groups.hidden=!groups.length;
    if(groups.length){
      if(current.team.group_label)ui.groups.append(el("span","sc-kind",current.team.group_label));
      for(const category of [{name:""},...groups]){
        const b=button(category.name||"全部",()=>{
          filter=category.name;only=focus="";refilter();
        },"sc-filter");
        b.setAttribute("aria-pressed",String(category.name===filter));
        ui.groups.append(b);
      }
    }
    ui.legend.replaceChildren();ui.legend.hidden=members.length<=1;
    const available=new Set([...view.all.frames,...view.all.pending].map(e=>e.kind));
    for(const k of ["team",...Object.keys(types)]){
      if(k!=="team"&&!available.has(k))continue;
      const b=button("",()=>{
        if(k==="team"){info=!info;ui.info.hidden=!info;b.setAttribute("aria-pressed",String(info));return}
        only=only===k?"":k;focus="";refilter();
      });
      const text=k==="team"?"同队":types[k][0];
      b.dataset.flow=k;b.setAttribute("aria-pressed",String(k==="team"?info:only===k));
      b.title=k==="team"?"查看连线含义":("筛选"+text+"，再点取消");
      b.append(el("i","sc-swatch"),el("span","",text));ui.legend.append(b);
    }
    ui.info.hidden=!info||members.length<=1;
    ui.clear.hidden=!focus&&!only;
    ui.clear.textContent=(focus?JSON.parse(focus).map(title).join(" ⇄ "):only?types[only][0]:"")+"　× 清除筛选";
    ui.zoom.hidden=members.length<=1;
    ui.minus.disabled=zoom===1;ui.plus.disabled=zoom>=maxZoom(members.length);
    ui.reset.textContent=zoom===1?"复位":Math.round(zoom*100)+"%";
  }
  function board(){
    if(!root||!current||!onScreen())return;
    const d=current,groups=d.team?.groups??[],members=order(people(d),groups);
    if(!members.length)return;
    const selected=groups.find(g=>g.name===filter);
    if(!selected)filter="";
    if(focus&&!JSON.parse(focus).every(n=>members.some(m=>m.name===n)))focus="";
    const width=ui.pan.clientWidth||root.clientWidth||320;
    // Skip unchanged polls. Repeated snapshots and layout observers must
    // never restart an animation or pull a scrubbed cursor back to live.
    const key=JSON.stringify([width,window.innerHeight,zoom,filter,only,focus,d.room,d.team?.paused,d.archived,d.team?.group_label,groups,
      members.map(m=>[m.instance_id,m.name,m.position,m.state,activity(m,d),m.task,m.last_work]),d.posts?.length,d.posts?.at(-1)?.seq,
      d.team?.handoffs,d.team?.tasks?.map(j=>[j.id,j.owner,j.seq,j.after,j.sources]),!!window.SwarmHive?.beeSrc]);
    if(key===last){requestDraw();return}
    last=key;
    const prior=cursor!==null?view?.frames[cursor]:null;
    const oldFocus=document.activeElement?.dataset?.member;
    const all=history(d,members);
    const pass=e=>(!only||e.kind===only)&&matches(e,focus)&&
      (!selected||selected.members.includes(e.from)||selected.members.includes(e.to));
    const frames=all.frames.filter(pass),pending=all.pending.filter(pass);
    const large=root.classList.contains("sc-focus");
    const allowance=(large?154:291)+(groups.length?24:0)+(!large&&members.length>4?35:0)+(width<277?20:0);
    const height=Math.round(Math.max(229,Math.min(large?820:525,(window.innerHeight||680)-allowance,
      Math.max(width+44,large?422:318))));
    const g={width,height,world:sphere.points(members.length),slots:[]};
    const surface=makeSurface(width,height);
    const nodes=members.map(m=>cell(m,d));
    view={frames,pending,all,g,members,nodes,surface,activeLinks:links(frames,pending),pos:new Map(members.map((m,i)=>[m.name,i]))};
    filters(groups,members);
    const stage=ui.stage;
    stage.style.height=height+"px";stage.style.width="100%";
    ui.edges=surface.layer;
    hover=false;
    stage.replaceChildren(surface.rootSvg,ui.edges,...nodes);
    if(oldFocus)nodes.find(b=>b.dataset.member===oldFocus)?.focus({preventScroll:true});
    if(prior){
      const i=frames.findIndex(e=>e.id===prior.id);
      if(i>=0)cursor=i;else{stop();cursor=null}
    }
    const head=d.posts?.at(-1)?.seq||0;
    const start=frames.findIndex(item=>item.seq>seen);
    const first=initial;
    // Older pages may still be loading in a long room. Do not label a
    // backfilled page as a live delivery or start playback mid-import.
    const total=Math.max(head,d.total||0);
    initial=first&&head<total;seen=total;
    if(first&&!initial&&frames.length>1&&!reduced()){
      hold=head;go(Math.max(0,frames.length-5),true);return;
    }
    if(!first&&cursor===null&&start>=0&&!reduced()&&!d.archived){
      hold=head;go(start,true,true);return;
    }
    if(cursor!==null&&cursor>=frames.length){stop();cursor=null}
    paint(false);
  }
  function icon(name){
    const paths={prev:"M13 4L7 10 13 16",next:"M7 4L13 10 7 16",play:"M6 3L17 10 6 17Z",pause:"M6 4V16M14 4V16"};
    const n=svg("svg",{width:16,height:16,viewBox:"0 0 20 20","aria-hidden":true});
    n.append(svg("path",{d:paths[name],fill:name==="play"?"currentColor":"none",stroke:"currentColor",
      "stroke-width":name==="pause"?3:1.7,"stroke-linecap":"round","stroke-linejoin":"round"}));return n;
  }
  function controls(){
    ui={};
    const div=(k,cls=k)=>ui[k]=el("div","sc-"+cls);
    const btn=(k,text,name,fn)=>{
      const b=ui[k]=button(text,fn,"sc-"+k);
      b.title=name;b.setAttribute("aria-label",name);return b;
    };
    const menu=div("menu","mode");
    menu.append(button("协作网络",()=>switchView(false)),button("消息回放",()=>switchView(true)));
    const field=div("field"),scope=div("scope"),pan=div("pan"),tools=div("tools");
    pan.append(div("stage","scene"));
    ui.state=el("span");scope.append(el("i"),ui.state);
    const scale=div("zoom");
    scale.append(btn("minus","−","缩小网络",()=>magnify(zoom-.5)),btn("reset","居中","居中并还原大小",()=>magnify(1)),
      btn("plus","＋","放大网络",()=>magnify(zoom+.5)));
    const enlarge=btn("enlarge","","铺满看板",()=>focusMode(!root.classList.contains("sc-focus")));
    const mark=svg("svg",{class:"sc-focus-mark",viewBox:"0 0 16 16","aria-hidden":true});
    ui.corners=svg("path",{stroke:"currentColor","stroke-width":1.6,fill:"none","stroke-linecap":"round"});
    mark.append(ui.corners);enlarge.append(mark);scale.append(enlarge);
    tools.append(scale);
    const legend=div("legend"),help=div("info","detail");
    help.textContent="每个亮点代表一位成员，球心是指挥官。拖动球体旋转，点姓名看资料。浅线表示同队，带箭头的金线表示传递方向，长虚线表示等待。点线只看双方。";
    const spin=btn("spin","","暂停球体动效",()=>{
      cam.auto=!cam.auto;cam.vx=cam.vy=0;updateSpin();requestDraw();
    });
    updateSpin();
    field.append(pan,scope,spin,legend,help);bindRotation();
    const controls=div("controls"),track=div("track","scrub");
    const range=ui.range=el("input");range.type="range";range.min=0;range.step=1;range.setAttribute("aria-label","按传递记录回放");
    range.addEventListener("input",()=>go(Number(range.value),false,false,false));
    range.addEventListener("change",()=>go(Number(range.value)));
    ui.bars=svg("svg",{class:"sc-signalbars","aria-hidden":true,preserveAspectRatio:"none"});
    track.append(ui.bars,range);
    track.title="从左到右按帖号排列。每条代表一次传递，高度反映原帖长度。拖动可定位。";
    const prev=btn("prev","","上一条",()=>go((cursor??view.frames.length-1)-1));prev.append(icon("prev"));
    const next=btn("next","","下一条",()=>go((cursor??view.frames.length-1)+1));next.append(icon("next"));
    const repeat=btn("repeat","","循环回放历史",()=>{
      loop=!loop;
      if(loop&&(!playing||following))go(0,true);
      else paint();
    });
    const loopIcon=svg("svg",{width:16,height:16,viewBox:"0 0 20 20","aria-hidden":true});
    loopIcon.append(svg("path",{d:"M3 9V8a4 4 0 0 1 4-4h9M13 1L16 4L13 7M17 11V12a4 4 0 0 1-4 4H4M7 13L4 16L7 19",
      fill:"none",stroke:"currentColor","stroke-linecap":"round","stroke-linejoin":"round","stroke-width":1.55}));
    repeat.append(loopIcon);
    controls.append(btn("play","","播放历史",play),prev,track,next,repeat,div("counter","time"),
      btn("follow","最新","回到最新传递",()=>go(null,false,false,false)));
    const transport=div("transport");
    transport.append(controls,div("log"),div("wait","handoffs"));
    focusMode(false,false);
    root.dataset.design="globe";
    root.append(menu,tools,div("groups","filters"),btn("clear","","清除线路筛选",()=>{focus=only="";refilter()}),field,transport);
    root.addEventListener("keydown",e=>{
      if(e.key!=="Escape")return;
      if(only||focus){focus=only="";refilter()}
      else if(root.classList.contains("sc-focus"))focusMode(false);
    });
  }
  function focusMode(value,update=true){
    root.classList.toggle("sc-focus",value);
    ui.enlarge.title=value?"还原看板":"铺满看板";
    ui.enlarge.setAttribute("aria-label",ui.enlarge.title);
    ui.enlarge.setAttribute("aria-pressed",String(value));
    ui.corners.setAttribute("d",value?"M1 5H5V1 M11 1V5H15 M15 11H11V15 M5 15V11H1":"M1 5V1H5 M11 1H15V5 M15 11V15H11 M5 15H1V11");
    if(update){last="";board()}
  }
  function switchView(next){
    if(next)focusMode(false,false);
    original=next;
    const host=native(),enabled=active()&&!original;
    if(host)host.classList.toggle("sc-work",!original);
    document.body.classList.toggle("sc-view",enabled);
    root.classList.toggle("sc-replay",original);
    root.hidden=!host&&!active();
    ui.menu.querySelectorAll("button").forEach((b,i)=>b.setAttribute("aria-pressed",String(Boolean(i)===original)));
    const fold=document.querySelector("#sw-team .tm-fold");
    if(fold)fold.disabled=enabled;
    if(enabled){
      const live=document.getElementById("replay-live");
      if(live&&!live.classList.contains("on"))live.click();
      if(!host&&typeof window.stop==="function"&&document.getElementById("play")?.textContent==="暂停")
        document.getElementById("play").click();
      board();
    }else leave();
    if(original&&host)window.dispatchEvent(new Event("resize"));
  }
  function leave(){
    if(raf)window.cancelAnimationFrame(raf);raf=0;hover=false;cam.anchor=null;
    if(playing){stop();loop=false;cursor=null;last=""}
  }
  function render(d){
    if(d.empty||!d.room||!d.members?.length)return;
    if(room!==d.room){
      stop();room=d.room;filter=last=focus=only=expanded="";original=info=loop=false;
      zoom=1;cam=freshCamera();if(ui)updateSpin();seen=hold=0;view=cursor=null;initial=true;
    }
    current=d;
    const host=native(),nav=document.querySelector("main > nav");
    if(!host&&!nav)return;
    if(!root||!root.isConnected){
      root=el("section");root.id="sw-comb";root.setAttribute("aria-label","团队协作网络");
      controls();
      if(host){
        host.prepend(root);
        observer=new MutationObserver(()=>{
          const isGraph=host.classList.contains("active");
          document.body.classList.toggle("sc-view",isGraph&&!original);
          const fold=document.querySelector("#sw-team .tm-fold");
          if(fold)fold.disabled=isGraph&&!original;
          if(isGraph)board();else leave();
        });
        observer.observe(host,{attributes:true,attributeFilter:["class"]});
      }else nav.after(root);
      if(typeof ResizeObserver==="function")new ResizeObserver(()=>board()).observe(root);
      window.addEventListener("resize",board);
      document.addEventListener("visibilitychange",()=>{if(document.hidden)leave();else board()});
      switchView(false);
    }
    if(!host){root.hidden=!active();document.body.classList.toggle("sc-view",active()&&!original)}
    board();
  }
  window.SwarmComb=Object.freeze({render,lines,tab(on){
    document.body.classList.toggle("sc-basic-graph",on);
    if(root)switchView(original);
  }});
})();
