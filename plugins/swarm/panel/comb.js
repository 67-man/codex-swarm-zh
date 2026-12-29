// Native and basic board renderer. All interactions here are local to this view.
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
#sw-comb{
 --ink:var(--sw-fg,var(--fg,CanvasText));--fade:var(--sw-fg-muted,var(--muted,#797c7f));--paper:var(--sw-card,var(--bg,Canvas));
 --thin:#cde1ff1c;--soft:#bfdeff0e;--honey:#ffcf82;--mesh:#7fa6ca;
 --send:#6fafff;--deliver:#43ebc3;--inspect:#cb9dff;--chat:#5edcf7;--block:#ff8294;--waiting:#ffbc60;
 display:grid;position:relative;isolation:isolate;min-width:0;grid-template-columns:100%;align-content:start;
 margin:0;padding:0 0 10px;color:var(--ink);font-size:12px;line-height:1.35;container-type:inline-size;font-variant-numeric:tabular-nums}
#sw-comb:not(.sc-replay){--ink:#f3f7ff;--paper:#0b1321;--fade:#adc0d5;
 background:linear-gradient(150deg,#0a1425,#050c18 45%,#080e1d 80%,#0d1524);color-scheme:dark;
 border-radius:17px;box-shadow:inset 0 0 0 1px var(--thin);overflow:hidden}
#sw-comb *{box-sizing:border-box}
#sw-comb button{font:inherit;color:inherit;cursor:pointer;background:none;border:0;padding:0;min-width:0;box-shadow:none}
#sw-comb button:focus-visible,#sw-comb input:focus-visible{outline:2px solid var(--honey);outline-offset:1px}
#sw-comb button:disabled{opacity:.37;cursor:default}
#sw-comb :is(.sc-mode,.sc-filters,.sc-event,.sc-legend,.sc-controls,.sc-scope,.sc-tools){display:flex;align-items:center;gap:6px;min-width:0}
#sw-comb .sc-mode{justify-self:start;padding:6px 12px 0;gap:14px}
#sw-comb .sc-mode button{color:var(--fade);padding:5px 0;white-space:nowrap;font-size:12px;font-weight:500;border-radius:0;
 border-bottom:1.5px solid transparent}
#sw-comb .sc-mode button[aria-pressed=true]{border-bottom-color:#67daf9;color:var(--ink);font-weight:620}
#sw-comb.sc-replay .sc-mode{justify-self:center;padding-bottom:7px}
#sw-comb .sc-filters{justify-content:safe center;overflow-x:auto;scrollbar-width:thin;max-width:100%;padding:4px 8px 0;gap:3px}
#sw-comb .sc-kind,#sw-comb .sc-filter{color:var(--fade);white-space:nowrap;flex:none;font-size:11px}
#sw-comb .sc-filter{padding:3px 7px;border-radius:8px}
#sw-comb .sc-filter:hover,#sw-comb .sc-filter[aria-pressed=true]{background:#d7ecff15;color:var(--ink)}
#sw-comb .sc-filter:not(:first-of-type):before{content:"";display:inline-block;width:5px;height:5px;background:var(--tone);border-radius:100%;
 box-shadow:0 0 7px var(--tone);margin:0 5px 1px 0}
#sw-comb [data-flow=assign]{--flow:var(--send)}
#sw-comb [data-flow=pass]{--flow:var(--deliver)}
#sw-comb [data-flow=review]{--flow:var(--inspect)}
#sw-comb [data-flow=block]{--flow:var(--block)}
#sw-comb [data-flow=talk]{--flow:var(--chat)}
#sw-comb [data-flow=wait]{--flow:var(--waiting)}
#sw-comb .sc-field{position:relative;min-width:0;max-width:100%;width:100%;margin:auto}
#sw-comb .sc-pan{overflow:auto;scrollbar-width:thin;max-width:100%;overscroll-behavior:contain;scrollbar-color:#6885a958 transparent}
#sw-comb .sc-scene{position:relative;isolation:isolate;margin:auto;--copy:clamp(10px,calc(var(--unit) * .143),12px)}
#sw-comb .sc-scene>svg,#sw-comb .sc-axons{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible}
#sw-comb .sc-axons{z-index:-2;mask-image:linear-gradient(transparent,#000 10%,#000 90%,transparent)}
#sw-comb .sc-bg{color:var(--mesh);z-index:-1}
#sw-comb .sc-web{fill:none;stroke:var(--mesh);stroke-width:1.1;stroke-opacity:var(--web,.4);stroke-linecap:round}
#sw-comb .sc-cell{--dot:#8ca0bb;position:absolute;transform:translate(-50%,-50%);isolation:isolate;z-index:2;
 display:grid;place-items:center;white-space:nowrap;height:36px;border-radius:50%;transition:opacity .19s}
#sw-comb .sc-cell.sc-muted{opacity:.43}
#sw-comb .sc-cell[data-state=working]{--dot:var(--deliver)}
#sw-comb .sc-cell[data-state=queued]{--dot:var(--waiting)}
#sw-comb .sc-cell[data-state=review]{--dot:var(--inspect)}
#sw-comb .sc-cell[data-state=blocked]{--dot:var(--block)}
#sw-comb .sc-face{position:absolute;display:grid;place-items:center;width:38px;height:32px;pointer-events:auto;
 transition:opacity .18s,transform .18s;opacity:0;transform:translateY(2px) scale(.8)}
#sw-comb .sc-cell:is(:hover,:focus-visible){opacity:1;z-index:3}
#sw-comb .sc-cell:focus-visible .sc-id,#sw-comb .sc-cell:hover .sc-id{background:#07121dea;box-shadow:0 0 8px 4px #07121dd0}
#sw-comb .sc-cell:is(:hover,:focus-visible) .sc-face{opacity:1;transform:scale(1)}
#sw-comb .sp-bee{width:100%;height:auto;image-rendering:pixelated;filter:drop-shadow(0 0 5px #020615)}
#sw-comb .sc-id{position:absolute;top:calc(50% + var(--off));left:50%;transform:translateX(-50%);
 display:grid;grid-template-columns:minmax(0,1fr);width:max-content;text-align:center;justify-items:center;gap:1px;letter-spacing:.01em;pointer-events:auto;
 padding:2px 5px;line-height:1.25;max-width:var(--name-width);border-radius:10px;
 text-shadow:0 0 2px #050b14,0 0 4px #050b14,0 0 8px #050b14,0 1px 4px #050b14}
#sw-comb .sc-id:before{content:"";position:absolute;inset:0 -7px;z-index:-1;background:radial-gradient(ellipse,#060e1feb 6%,#060e1f88 56%,transparent 75%)}
#sw-comb .sc-above .sc-id{top:auto;bottom:calc(50% + var(--off))}
#sw-comb .sc-id :is(.sc-name,.sc-work){display:block;max-width:100%;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#sw-comb .sc-id .sc-name{font-size:calc(var(--copy) + 1.6px);font-weight:640;color:#f2f7ff}
#sw-comb .sc-id .sc-work{font-size:var(--copy);color:#bdcfe3}
#sw-comb .sc-lead .sc-id .sc-name{color:#ffe2a6;font-size:calc(var(--copy) + 2px);letter-spacing:.055em}
#sw-comb .sc-lead .sc-id .sc-work{color:#ecd2ab}
#sw-comb .sc-dot{display:inline-block;width:5px;height:5px;border-radius:100%;background:var(--dot);box-shadow:0 0 5px var(--dot);margin:0 4px 2px 0}
#sw-comb .sc-lead .sc-dot{display:none}
#sw-comb .sc-compact .sc-work,#sw-comb .sc-tiny .sc-dot{display:none}
#sw-comb .sc-compact .sc-name{font-size:10.5px}
#sw-comb .sc-compact .sc-id{padding:1px 2px}
#sw-comb .sc-tiny .sc-id{display:none}
#sw-comb .sc-cell:is(:hover,:focus-visible) .sc-id{display:grid;max-width:120px}
#sw-comb .sc-cell:is(:hover,:focus-visible) .sc-name{color:var(--tone)}
#sw-comb .sc-cell:is(:hover,:focus-visible) .sc-work{display:block}
#sw-comb .sc-edges{z-index:0}
#sw-comb .sc-edge{color:var(--flow);fill:none;stroke-width:var(--stroke);stroke-linecap:round;opacity:.82;transition:opacity .15s}
#sw-comb .sc-edge .sc-shaft{stroke:currentColor;pointer-events:stroke;cursor:pointer}
#sw-comb .sc-edge .sc-clear{stroke:currentColor;stroke-width:calc(var(--stroke) + 3.5px);opacity:.12;filter:blur(2px)}
#sw-comb .sc-edge .sc-hit{stroke:transparent;stroke-width:13;pointer-events:stroke;cursor:pointer}
#sw-comb .sc-waiting .sc-shaft{stroke-dasharray:4 5}
#sw-comb .sc-edge[data-flow=review] .sc-shaft{stroke-dasharray:10 3}
#sw-comb .sc-edge[data-flow=talk] .sc-shaft{stroke-dasharray:1 4}
#sw-comb .sc-edges .sc-head{fill:var(--flow);stroke:none}
#sw-comb .sc-edge.sc-soft{opacity:.47}
#sw-comb .sc-edge .sc-chevron{stroke:currentColor;stroke-width:1.65;fill:none;stroke-linejoin:round;
 pointer-events:none;filter:drop-shadow(0 0 1px #020918)}
#sw-comb .sc-hot .sc-chevron{stroke:#fff;stroke-width:2.1;filter:drop-shadow(0 0 3px currentColor)}
#sw-comb .sc-zoom button.sc-enlarge{display:grid;place-items:center;width:25px;border-left:1px solid var(--thin)}
#sw-comb.sc-focus:not(.sc-replay){position:fixed;inset:3px;z-index:2000;overflow:auto;scrollbar-width:thin;
 border-radius:14px;max-height:calc(100dvh - 6px);box-shadow:0 0 0 4px #050b16}
#sw-comb .sc-focus-mark{display:block;width:13px;height:13px}
#sw-comb .sc-tools{pointer-events:none}
#sw-comb .sc-edge.sc-hot,#sw-comb .sc-edge:is(:hover,:focus-visible){opacity:1;outline:none}
#sw-comb .sc-edge:is(.sc-hot,:hover,:focus-visible) .sc-shaft{stroke-width:calc(var(--stroke) + .85px)}
#sw-comb .sc-edge:is(.sc-hot,:hover,:focus-visible) .sc-clear{opacity:.44;stroke-width:calc(var(--stroke) + 4.5px);filter:blur(3px)}
#sw-comb .sc-packet{pointer-events:none;color:var(--flow);filter:drop-shadow(0 0 5px currentColor)}
#sw-comb .sc-packet .sc-trail{fill:currentColor;stroke:none}
#sw-comb .sc-packet .sc-signal{fill:#fff;stroke:currentColor;stroke-width:1.1}
#sw-comb .sc-packet .sc-aura{fill:currentColor;opacity:.22}
#sw-comb .sc-ports{color:var(--flow);pointer-events:none}
#sw-comb .sc-payload text{font-size:10.5px;font-weight:600;fill:currentColor}
#sw-comb .sc-payload rect{fill:#07111fee;stroke:currentColor;stroke-opacity:.63;stroke-width:.9}
#sw-comb .sc-live-streak{stroke:var(--flow);fill:none;stroke-width:3;stroke-linecap:round;stroke-dasharray:.22 1.1;opacity:0;pointer-events:none}
#sw-comb .sc-ports .sc-echo{stroke:currentColor;fill:none;stroke-width:1.4;opacity:0}
#sw-comb .sc-ports .sc-terminal{fill:none;stroke:currentColor;stroke-width:1;stroke-opacity:.61}
#sw-comb .sc-tools{position:absolute;z-index:4;left:11px;top:7px;right:10px;justify-content:flex-end;pointer-events:none;gap:9px}
#sw-comb .sc-scope,#sw-comb .sc-zoom{border-radius:9px;font-size:11px;pointer-events:auto;min-height:24px;color:var(--fade);white-space:nowrap}
#sw-comb .sc-scope{padding:3px 1px;max-width:45%;gap:6px;line-height:1.2}
#sw-comb .sc-scope span{overflow:hidden;text-overflow:ellipsis}
#sw-comb .sc-scope i{width:5px;height:5px;border-radius:100%;background:currentColor;box-shadow:0 0 6px currentColor;flex:none}
#sw-comb .sc-scope[data-phase=history]{color:var(--honey)}
#sw-comb .sc-scope[data-phase=new]{color:var(--deliver)}
#sw-comb .sc-zoom{display:flex;align-items:center;flex:none;overflow:hidden;border:1px solid var(--thin);background:var(--soft)}
#sw-comb .sc-zoom button{padding:3px 6px;font-size:14px;height:22px;line-height:16px}
#sw-comb .sc-zoom button:nth-child(2){font-size:11px;padding:3px 2px}
#sw-comb .sc-zoom button:hover{background:var(--soft)}
#sw-comb .sc-legend{justify-content:center;gap:2px 8px;flex-wrap:wrap;padding:0 7px 5px}
#sw-comb .sc-legend button{font-size:11px;color:color-mix(in srgb,var(--ink) 85%,transparent);display:inline-flex;align-items:center;gap:5px;
 white-space:nowrap;border-radius:9px;padding:3px 4px;line-height:1.25}
#sw-comb .sc-legend button[aria-pressed=true],#sw-comb .sc-legend button:hover{color:var(--flow);background:color-mix(in srgb,var(--flow) 11%,transparent)}
#sw-comb .sc-swatch{display:inline-block;width:13px;border-top:2px solid var(--flow);position:relative}
#sw-comb [data-flow=wait] .sc-swatch,#sw-comb [data-flow=review] .sc-swatch{border-top-style:dashed}
#sw-comb [data-flow=talk] .sc-swatch{border-top-style:dotted}
#sw-comb .sc-swatch:after{content:"";width:0;height:0;border-left:4px solid var(--flow);border-block:3px solid transparent;
 position:absolute;right:-1px;top:-4px}
#sw-comb .sc-legend [data-flow=team]{--flow:var(--mesh);opacity:.82}
#sw-comb [data-flow=team] .sc-swatch{border-top-width:1px}
#sw-comb [data-flow=team] .sc-swatch:after{display:none}
#sw-comb .sc-designs{display:flex;justify-self:center;width:min(96%,348px);padding:2px;margin-top:7px;gap:2px;background:#cde6ff0b;border:1px solid #cee3ff10;border-radius:10px}
#sw-comb button.sc-design{flex:1;padding:4px 0;border-radius:7px;white-space:nowrap;font-size:11.5px;color:#a4b5ca}
#sw-comb button.sc-design[aria-pressed=true]{color:#eaf8ff;box-shadow:0 1px 3px #0002,inset 0 0 0 1px #a4d9fb27;background:linear-gradient(180deg,#80c8ff24,#6699ff18)}
#sw-comb button.sc-design:hover{color:white;background-color:#7bbdec14}
#sw-comb[data-design=instrument]:not(.sc-replay){background:linear-gradient(140deg,#111c25,#0d131a 72%);--deliver:#7ce8bc;--honey:#fbdb97;--send:#91d9fb}
#sw-comb[data-design=instrument] .sc-edge .sc-clear{opacity:0}
#sw-comb[data-design=instrument] .sc-cell .sc-name{letter-spacing:.025em}
#sw-comb[data-design=instrument] .sc-edge:not(.sc-hot) .sc-shaft{stroke-width:1.25}
#sw-comb[data-design=instrument] .sc-designs,#sw-comb[data-design=instrument] .sc-design{border-radius:4px}
#sw-comb[data-design=biology]:not(.sc-replay){background:radial-gradient(ellipse at 60% 60%,#11212a,#050e1a 74%);--inspect:#f598c7;--deliver:#7deed5}
#sw-comb[data-design=biology] .sc-edge:not(.sc-hot) .sc-shaft{opacity:.68}
#sw-comb[data-design=biology] .sc-hot .sc-clear{stroke-width:8;opacity:.42}
#sw-comb .sc-transport{padding:8px 10px 0;display:grid;gap:6px;min-width:0;border-top:1px solid var(--thin);margin:0 5px}
#sw-comb .sc-controls{gap:5px}
#sw-comb .sc-controls button{border-radius:50%;width:25px;height:25px;display:grid;place-items:center;flex:none}
#sw-comb .sc-controls .sc-play{width:28px;height:28px;background:#cae4ff;color:#0e1727}
#sw-comb .sc-controls button:not(.sc-play):not(:disabled):hover{background:var(--soft)}
#sw-comb .sc-controls .sc-follow{width:auto;height:auto;white-space:nowrap;gap:3px;border-radius:7px;padding:3px 6px;
 font-size:11px;color:var(--fade);background:var(--soft)}
#sw-comb .sc-controls .sc-follow[aria-pressed=false]{color:var(--send);background:color-mix(in srgb,var(--send) 9%,transparent)}
#sw-comb .sc-controls .sc-repeat{color:var(--fade)}
#sw-comb .sc-controls .sc-repeat[aria-pressed=true]{background:#89cffd20;color:#93ddff}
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
#sw-comb .sc-mode .sc-scope{max-width:unset;padding:3px 0}
@container (max-width:375px){
 #sw-comb .sc-legend{gap:1px 4px;padding-inline:3px}
 #sw-comb .sc-legend button{padding:3px 2px;font-size:10.5px}
 #sw-comb .sc-swatch{width:10px}
 #sw-comb .sc-mode{gap:12px;padding-left:10px}
 #sw-comb .sc-tools{left:9px;right:9px;top:6px}
 #sw-comb .sc-controls{gap:3px}
 #sw-comb .sc-event{gap:4px}
 #sw-comb .sc-event .sc-meta{font-size:10px}
 #sw-comb .sc-transport{padding:7px 7px 0}
 #sw-comb .sc-current{padding:0}
}
@container (max-width:316px){
 #sw-comb .sc-mode{gap:9px}
 #sw-comb .sc-mode .sc-scope{max-width:53px;font-size:10px;gap:3px}
}
@container (max-width:275px){
 #sw-comb button.sc-design{font-size:10.5px}
 #sw-comb .sc-mode .sc-scope{display:none}
 #sw-comb .sc-controls button:not(.sc-follow){width:20px;height:20px}
 #sw-comb .sc-zoom button{padding:2px 4px}
 #sw-comb .sc-tools{right:6px;left:6px}
 #sw-comb .sc-mode{padding-left:8px}
 #sw-comb .sc-mode button{font-size:11px}
 #sw-comb .sc-event .sc-meta time{display:none}
 #sw-comb .sc-controls .sc-follow{padding:2px 4px}
 #sw-comb .sc-time{font-size:10px}
}
`;
  document.head.append(css);
  const NS="http://www.w3.org/2000/svg";
  function svg(tag,attrs={}){
    const n=document.createElementNS(NS,tag);
    for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));
    return n;
  }
  const designs=[
    {id:"fibre",name:"立体神经束",draw:window.SwarmSynapse,palette:window.SwarmSynapse.palette,hub:"#ffc481"},
    {id:"instrument",name:"精密仪器",draw:window.SwarmInstrument,palette:["#78d9ea","#98bffa","#97e8be","#efcb85"],hub:"#ffe2a0"},
    {id:"biology",name:"生物神经元",draw:window.SwarmBiology,palette:["#57e4d6","#e791b3","#a3a0fe","#74c8f6"],hub:"#ffb067"}
  ];
  let design=designs[0],swatches=design.palette;
  const native=()=>document.getElementById("tab-graph");
  const active=()=>native()?native().classList.contains("active"):document.body.classList.contains("sc-basic-graph");
  const reduced=()=>window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  const {types,summary,title,order,lines,layout,route,links,pair,history}=window.SwarmNetwork;
  const format=t=>t&&Number.isFinite(+t)?new Date(+t).toLocaleTimeString("zh-CN",{hour12:false}):"";
  const label=h=>h.source&&h.kind==="pass"?"转交":h.kind==="wait"&&h.ready?"待转交":types[h.kind][0];
  const caption=h=>title(h.from)+" → "+title(h.to)+" · "+label(h)+(h.seq?" #"+h.seq:"");
  const matches=(e,p)=>!p||pair(e.from,e.to)===p;
  let root,current,ui,room="",original=false,filter="",only="",focus="",zoom=1,info=false;
  let last="",view=null,cache=null,observer=null;
  let cursor=null,clock=0,playing=false,following=false,loop=false,hold=0,expanded="",seen=0,initial=true;
  const onScreen=()=>root?.isConnected&&!document.hidden&&active()&&!original;
  function cell(m,d,g,point,tone){
    const lead=m.name==="coordinator";
    const top=point.y<g.cy-10;
    const node=button("",()=>open(m.name),"sc-cell"+(lead?" sc-lead":"")+(top?" sc-above":""));
    node.dataset.member=m.name;node.dataset.state=m.state;
    if(filter&&!lead&&!m.groups.includes(filter)||focus&&!JSON.parse(focus).includes(m.name))node.classList.add("sc-muted");
    const side=Math.min(point.x,g.width-point.x);
    node.style.setProperty("--tone",tone);
    const dial=Math.min(33,Math.max(18,Math.min(g.width,g.height)*.078),g.size*.41);
    const offset=design.id==="instrument"?dial*(lead?1.25:.83)+1:
      design.id==="fibre"?Math.min(lead?26:18,g.size*.31):Math.min(lead?24:17,g.size*.28);
    node.style.setProperty("--off",offset+"px");
    node.style.setProperty("--name-width",Math.min(135,side*2-3,Math.max(54,g.size*1.38))+"px");
    const hit=Math.min(g.size*.62,46);
    Object.assign(node.style,{width:hit+"px",height:hit+"px",left:point.x+"px",top:point.y+"px"});
    const short=activity(m,d,true),state=status[m.state]||"成员",name=title(m.name);
    node.title=[name,state,...m.groups,m.position,short,m.task].filter(Boolean).join(" · ");
    node.setAttribute("aria-label",[name,state,short!==state?short:null,...m.groups,"查看成员详情"].filter(Boolean).join("，"));
    const face=el("span","sc-face");face.append(bee(m.name));
    const id=el("span","sc-id"),tag=el("b","sc-name");
    tag.append(el("i","sc-dot"),name);
    id.append(tag,el("span","sc-work",short));
    node.append(face,id);
    return node;
  }
  function background(g,tones){
    const bg=svg("svg",{class:"sc-bg",viewBox:"0 0 "+g.width+" "+g.height,"aria-hidden":true});
    const web=svg("g",{class:"sc-web"});
    const n=tones.length,paths=[],fibres=[];
    web.style.setProperty("--web",Math.max(.04,.46/Math.max(1,(n-1)/5)));
    // Neutral connections carry no direction. Batching keeps large rosters
    // from allocating an SVG element and an animation per possible pair.
    for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){
      if(n>32){
        const a=g.centers[i],b=g.centers[j];
        paths.push("M"+Math.round(a.x)+" "+Math.round(a.y)+"L"+Math.round(b.x)+" "+Math.round(b.y));
      }else{
        const path=getRoute(g,i,j,0,n>12);
        paths.push(path.forward);
        if(n<=16||j-i<=2||!i)fibres.push(path);
      }
      if(paths.length>=2048){web.append(svg("path",{d:paths.join("")}));paths.length=0}
    }
    if(paths.length)web.append(svg("path",{d:paths.join("")}));
    web.dataset.count=n*(n-1)/2;
    bg.append(web);
    const canvas=el("canvas","sc-axons");
    canvas.setAttribute("aria-hidden","true");
    design.draw.tissue(canvas,g,tones,fibres);
    return [canvas,bg];
  }
  function getRoute(g,a,b,bend,fast=false){
    const id=[a,b,bend,fast].join("/");
    if(!cache.has(id))cache.set(id,route(g,a,b,bend,fast));
    return cache.get(id);
  }
  function wire(g,edge,index,count){
    const a=view.pos.get(edge.from),b=view.pos.get(edge.to);
    const hub=a===0||b===0;
    const lane=(index-(count-1)/2)*(hub?Math.min(48,130/count,g.size*.47):Math.min(26,84/count,g.size*.29));
    const path=getRoute(g,Math.min(a,b),Math.max(a,b),lane);
    const dir=a>b?path.back:path.ahead;
    return {d:a>b?path.reverse:path.forward,mid:path.mid,len:path.length,dir,
      angle:dir.angle+(a>b?180:0)};
  }
  function arrow(layer,h,path,hot,dim){
    const group=svg("g",{class:"sc-edge sc-"+h.state+(hot?" sc-hot":"")+(dim?" sc-soft":""),
      "data-flow":h.kind,"data-from":h.from,"data-to":h.to,"data-count":h.count,role:"button",tabindex:0});
    const key=pair(h.from,h.to),desc=caption(h)+" · "+h.count+" 条 · 点击查看双方往来";
    group.setAttribute("aria-label",desc);group.setAttribute("aria-pressed",String(focus===key));
    group.style.setProperty("--stroke",Math.min(2.7,1.08+Math.log2(h.count)*.41)+"px");
    const tip=svg("title");tip.textContent=desc+"\n"+clip(summary(h.body),80);
    const id="sc-tip-"+h.kind;
    if(!layer.querySelector("#"+id)){
      const defs=svg("defs"),marker=svg("marker",{id,viewBox:"0 0 10 10",refX:9,refY:5,
        markerWidth:8,markerHeight:8,markerUnits:"userSpaceOnUse",orient:"auto","data-flow":h.kind});
      marker.append(svg("path",{class:"sc-head",d:"M0 0L10 5L0 10L2 5Z"}));defs.append(marker);layer.append(defs);
    }
    group.append(tip,svg("path",{d:path.d,class:"sc-clear"}),svg("path",{d:path.d,class:"sc-shaft",
      "marker-end":"url(#"+id+")"}),svg("path",{d:path.d,class:"sc-hit"}));
    // The direction remains legible even when the endpoint is bright
    // or a reduced-motion preference disables travelling pulses.
    if(path.len>61||hot){
      const {x,y}=path.dir.pos;
      const chevron=svg("path",{class:"sc-chevron",d:hot?"M-4.8 -5L1.6 0 -4.8 5":"M-3.8 -3L.6 0 -3.8 3",
        transform:"translate("+x+" "+y+") rotate("+path.angle+")"});
      group.append(chevron);
    }
    const select=()=>selectPair(key);
    group.addEventListener("click",select);
    group.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();select()}});
    layer.append(group);
  }
  // Label the active transfer away from the nodes. Short hub links need a leader to a free patch of canvas.
  function payload(ports,h,g,path,a,b){
    const p=path.mid,num="#"+(h.source||h.seq),text=label(h)+" "+num;
    const w=37+num.length*6,half=w/2;
    const clamp=(n,l,r)=>Math.max(l,Math.min(r,n));
    let best=null;
    const norm=Math.atan2(b.y-a.y,b.x-a.x)+Math.PI/2;
    for(const radius of [18,26,39,54,68,86,104]){
      for(let i=0;i<12;i++){
        const ang=norm+i*Math.PI/6;
        const x=clamp(p.x+Math.cos(ang)*radius,half+6,g.width-half-6);
        const y=clamp(p.y+Math.sin(ang)*radius,14,g.height-14);
        if(y<44&&(x-half<82||g.width-(x+half)<88))continue;
        let score=Math.hypot(x-p.x,y-p.y)+Math.abs(Math.sin(ang-norm))*18;
        if(Math.abs(x-p.x)<half+3&&Math.abs(y-p.y)<15)continue;
        for(const q of g.centers){
          const dx=Math.max(0,Math.abs(q.x-x)-half),dy=Math.max(0,Math.abs(q.y-y)-10);
          const gap=Math.hypot(dx,dy)-g.size*(q.ring?.32:.43);
          if(dx<g.size*.6&&dy<40&&(q.y<g.cy-10?y<q.y:y>q.y)){score=Infinity;break}
          if(gap<2){score=Infinity;break}
          if(gap<8)score+=8-gap;
        }
        if(Number.isFinite(score)&&(!best||score<best.score))best={x,y,score};
      }
      if(best&&best.score<radius+10)break;
    }
    if(!best)return;
    const {x,y}=best;
    const tag=svg("g",{class:"sc-payload"});
    tag.append(svg("path",{d:"M"+p.x+" "+p.y+"L"+x+" "+y,stroke:"currentColor","stroke-width":1,opacity:.64}),
      svg("rect",{x:x-half,y:y-10,rx:7,width:w,height:20}));
    const t=svg("text",{x,y:y+3.5,"text-anchor":"middle"});
    t.textContent=text;tag.append(t);ports.append(tag);
  }
  function pulse(layer,h,path,g,moving){
    const a=g.centers[view.pos.get(h.from)],b=g.centers[view.pos.get(h.to)];
    const ports=svg("g",{class:"sc-ports","data-flow":h.kind,"aria-hidden":true});
    for(const p of [a,b]){
      const radius=Math.max(6,Math.min(g.size*.21,16))*(p.ring?1:1.36);
      ports.append(svg("circle",{class:"sc-terminal",cx:p.x,cy:p.y,r:radius,"stroke-dasharray":"1.2 3"}));
    }
    if(h.seq)payload(ports,h,g,path,a,b);
    layer.append(ports);
    if(!moving||reduced())return;
    const streak=svg("path",{class:"sc-live-streak",d:path.d,"data-flow":h.kind,pathLength:1});
    const sweep=svg("animate",{attributeName:"stroke-dashoffset",from:0,to:-1,dur:"1.16s",begin:"indefinite"});
    const light=svg("animate",{attributeName:"opacity",values:"0;.7;.9;0",dur:"1.16s",begin:"indefinite"});
    streak.append(sweep,light);layer.insertBefore(streak,ports);
    const packet=svg("g",{class:"sc-packet","data-flow":h.kind,"aria-hidden":true,opacity:0});
    packet.append(svg("path",{d:"M-18 0 -1 -3 -1 3Z",class:"sc-trail"}),
      svg("circle",{r:10,class:"sc-aura"}),svg("circle",{r:4.5,class:"sc-signal"}));
    // A packet travels once per selected board event. Its movement is a
    // compressed playback of sequence order, not a measure of model progress.
    const motion=svg("animateMotion",{path:path.d,rotate:"auto",dur:"1.16s",begin:"indefinite",fill:"freeze"});
    const opacity=svg("animate",{attributeName:"opacity",values:"0;1;1;0",keyTimes:"0;.05;.92;1",dur:"1.16s",begin:"indefinite"});
    packet.append(motion,opacity);
    const echo=svg("circle",{class:"sc-echo",cx:b.x,cy:b.y,r:7});
    const radius=svg("animate",{attributeName:"r",values:"7;7;38",keyTimes:"0;.65;1",dur:"1.54s",begin:"indefinite"});
    echo.append(radius);
    const fade=svg("animate",{attributeName:"opacity",values:"0;0;1;0",keyTimes:"0;.68;.77;1",dur:"1.54s",begin:"indefinite"});
    echo.append(fade);ports.append(echo);
    layer.append(packet);
    for(const anim of [motion,opacity,fade,sweep,light,radius])anim.beginElement?.();
  }
  function renderLines(event,moving){
    const {g,activeLinks}=view;
    const layer=ui.edges;
    layer.replaceChildren();
    const bundles=new Map();
    for(const e of activeLinks){
      const k=pair(e.from,e.to);
      if(!bundles.has(k))bundles.set(k,[]);
      bundles.get(k).push(e);
    }
    let chosen=null;
    for(const group of bundles.values()){
      group.forEach((e,i)=>{
        const selected=e.from===event?.from&&e.to===event?.to&&e.kind===event?.kind;
        const path=wire(g,e,i,group.length);
        if(selected)chosen={e:{...e,...event},path};
        else arrow(layer,e,path,false,cursor!==null&&pair(e.from,e.to)!==pair(event?.from,event?.to));
      });
    }
    if(chosen){
      arrow(layer,chosen.e,chosen.path,true,false);
      pulse(layer,chosen.e,chosen.path,g,moving);
    }
  }
  function stop(){
    clearTimeout(clock);clock=0;playing=following=false;
    ui?.edges?.querySelectorAll(".sc-packet,.sc-echo,.sc-live-streak").forEach(n=>n.remove());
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
    const short=summary(h.body)||types[h.kind][1];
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
        if(category.name)b.style.setProperty("--tone",swatches[groups.indexOf(category)%swatches.length]);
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
    ui.reset.textContent=zoom===1?"居中":Math.round(zoom*100)+"%";
  }
  function maxZoom(n){return Math.max(3,Math.ceil(Math.sqrt(n)))}
  function magnify(value){
    if(!view)return;
    zoom=Math.max(1,Math.min(maxZoom(view.members.length),value));
    board();center();
  }
  function center(){
    const pan=ui.pan;
    pan.scrollLeft=Math.max(0,(pan.scrollWidth-pan.clientWidth)/2);
    pan.scrollTop=Math.max(0,(pan.scrollHeight-pan.clientHeight)/2);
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
    if(key===last)return;
    last=key;
    const prior=cursor!==null?view?.frames[cursor]:null,old=view?.g;
    const oldFocus=document.activeElement?.dataset?.member;
    const all=history(d,members);
    const pass=e=>(!only||e.kind===only)&&matches(e,focus)&&
      (!selected||selected.members.includes(e.from)||selected.members.includes(e.to));
    const frames=all.frames.filter(pass),pending=all.pending.filter(pass);
    const large=root.classList.contains("sc-focus");
    const allowance=(large?208:337)+(groups.length?28:0)+(!large&&members.length>4?38:0)+(width<277?20:0);
    const maxHeight=Math.max(246,Math.min(large?830:507,(window.innerHeight||680)-allowance));
    const g=layout(members.length,width,maxHeight);
    for(const k of ["width","height","cx","cy","size","w","h","pitch"])g[k]*=zoom;
    for(const p of g.centers){p.x*=zoom;p.y*=zoom}
    const tones=members.map((m,i)=>{
      if(m.name==="coordinator")return design.hub;
      const group=groups.findIndex(x=>m.groups.includes(x.name));
      return swatches[(group<0?Math.max(0,i-1):group)%swatches.length];
    });
    const surface=JSON.stringify([design.id,g.width,g.height,g.size,tones]);
    if(!old||view.surface!==surface)cache=new Map();
    const art=view?.surface===surface?view.art:background(g,tones);
    view={frames,pending,all,g,members,art,surface,activeLinks:links(frames,pending),pos:new Map(members.map((m,i)=>[m.name,i]))};
    filters(groups,members);
    const stage=ui.stage;
    ui.pan.style.maxHeight=Math.min(maxHeight,Math.round(g.height/zoom))+"px";
    stage.style.width=g.width+"px";stage.style.height=g.height+"px";
    stage.style.setProperty("--unit",Math.min(90,g.size)+"px");
    stage.classList.toggle("sc-compact",g.size<51);stage.classList.toggle("sc-tiny",g.size<30);
    ui.edges=svg("svg",{class:"sc-edges",viewBox:"0 0 "+g.width+" "+g.height,"aria-label":"可筛选的传递线路"});
    stage.replaceChildren(...art,ui.edges);
    members.forEach((m,i)=>stage.append(cell(m,d,g,g.centers[i],tones[i])));
    if(g.width!==old?.width||g.height!==old?.height)center();
    if(oldFocus)Array.from(stage.querySelectorAll("button")).find(b=>b.dataset.member===oldFocus)?.focus({preventScroll:true});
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
  function choose(style){
    design=style;swatches=style.palette;
    root.dataset.design=style.id;
    ui.designs.querySelectorAll("button").forEach((b,i)=>b.setAttribute("aria-pressed",String(style===designs[i])));
    last="";
    board();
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
    help.textContent="浅线表示同队。彩线沿箭头传递，越粗往来越多。金色虚线等待交付。点线只看双方。回放按帖号排序，底图保留全部往来与当前分工。";
    field.append(pan,legend,help);
    const controls=div("controls"),track=div("track","scrub");
    const range=ui.range=el("input");range.type="range";range.min=0;range.step=1;range.setAttribute("aria-label","按传递记录回放");
    range.addEventListener("input",()=>go(Number(range.value),false,false,false));
    range.addEventListener("change",()=>go(Number(range.value)));
    ui.bars=svg("svg",{class:"sc-signalbars","aria-hidden":true,preserveAspectRatio:"none"});
    track.append(ui.bars,range);
    track.title="从左到右按帖号排列。色条代表传递类型，高度反映原帖长度。拖动可定位。";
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
    menu.append(scope);focusMode(false,false);
    const toolbar=div("designs");
    toolbar.setAttribute("role","group");toolbar.setAttribute("aria-label","选择网络样式");
    for(const style of designs){
      const b=button(style.name,()=>choose(style),"sc-design");
      b.setAttribute("aria-pressed",String(style===design));
      toolbar.append(b);
    }
    root.dataset.design=design.id;
    root.append(menu,tools,toolbar,div("groups","filters"),btn("clear","","清除线路筛选",()=>{focus=only="";refilter()}),field,transport);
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
    if(update){last="";board();center()}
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
    if(playing){stop();loop=false;cursor=null;last=""}
  }
  function render(d){
    if(d.empty||!d.room||!d.members?.length)return;
    if(room!==d.room){
      stop();room=d.room;filter=last=focus=only=expanded="";original=info=loop=false;
      zoom=1;seen=hold=0;view=cursor=null;initial=true;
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
  window.SwarmComb=Object.freeze({render,layout,lines,tab(on){
    document.body.classList.toggle("sc-basic-graph",on);
    if(root)switchView(original);
  }});
})();
