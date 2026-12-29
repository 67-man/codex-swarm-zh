// Build a directed, time-ordered graph from this room's recorded board only.
// Topology (same team) is deliberately separate from traffic (proof of a transfer).
(() => {
  "use strict";
  const lead="coordinator",TAU=2*Math.PI;
  const pair=(a,b)=>JSON.stringify([a,b].sort());
  const title=n=>n===lead?"指挥官":n;
  const types={
    assign:["派工","下发任务"],pass:["交付","交付成果"],review:["复核","复核反馈"],
    talk:["沟通","发送消息"],block:["受阻","报告阻碍"],wait:["等待","等待前序"]
  };
  function classify(p) {
    if(p.kind==="brief"||(p.kind==="contract"&&p.sender===lead))return "assign";
    if(p.kind==="done")return "pass";
    if(p.kind==="review")return "review";
    if(p.kind==="blocker")return "block";
    return "talk";
  }
  function summary(body){
    return String(body||"").trim().replace(/^(?:@[^\s]+[ \t]+)+/u,"")
      .replace(/^\[团队任务 T\d+\]\s*/u,"").split(/\r?\n(?:先读前序交付 |职责：)/u)[0]
      .trim().replace(/\s+/gu," ");
  }
  // Job history is compacted. Older dispatches retain an engine-written
  // reference just before the responsibility footer. Never infer a handoff
  // from a casual #number, quoted @mention, worker text or similar names.
  function references(post,job){
    if(post.sender!==lead||post.kind!=="contract")return [];
    if(job?.sources)return job.sources;
    const s=String(post.body||"");
    if(!/^@\S+ \[团队任务 T\d+\] /.test(s))return [];
    const tail=s.lastIndexOf("\n职责：");
    if(tail<0||!s.endsWith("受阻时发 blocker。"))return [];
    const match=s.slice(0,tail).match(/\n先读前序交付 (#\d+(?:、#\d+)*)。$/);
    return match?match[1].split("、").map(s=>Number(s.slice(1))):[];
  }
  function history(d,list){
    const names=new Set(list.map(m=>m.name)),posts=new Map(),frames=[],pending=[];
    const jobs=d.team?.tasks||[],bySeq=new Map(jobs.filter(j=>j.seq).map(j=>[j.seq,j]));
    const targets=new Map([...jobs,...(d.team?.recent||[])].map(j=>[j.id,j.seq]));
    const transfers=new Map(),proofs=new Set();
    const unique=new Set();
    function move(p,from,to,kind,source){
      const origin=source?.seq;
      if(!names.has(from)||!names.has(to)||to===from)return;
      const id=[p.seq,from,to,kind,origin].join("/");
      if(unique.has(id))return;
      unique.add(id);
      const state=kind==="pass"?"delivered":"message";
      const item={id,seq:p.seq,ts:p.ts,from,to,kind,state,source:origin,
        body:(source??p).body||"",post:p.seq,code:p.kind};
      frames.push(item);
      if(kind==="pass")proofs.add([origin||p.seq,from,to].join("/"));
    }
    for(const p of d.posts||[])if(Number.isSafeInteger(p.seq))posts.set(p.seq,p);
    for(const h of d.team?.handoffs||[]){
      const dest=targets.get(h.target);
      if(h.state!=="waiting"&&h.reply&&dest){
        const prior=transfers.get(dest)??[];
        prior.push(h);transfers.set(dest,prior);
      }
    }
    for(const p of posts.values()){
      const kind=classify(p);
      const tos=Array.from(new Set(p.to||[])).filter(t=>names.has(t)&&t!==p.sender);
      for(const to of tos)move(p,p.sender,to,kind);
      // The forward is a distinct leg of this same numbered dispatch.
      // A source post alone does not mean the downstream worker received it.
      if(kind==="assign"){
        for(const to of tos){
          const refs=new Set(references(p,bySeq.get(p.seq)));
          for(const h of transfers.get(p.seq)||[])if(h.to===to&&posts.get(h.reply)?.sender===h.from)refs.add(h.reply);
          for(const seq of refs){
            const source=posts.get(seq);
            if(source&&seq<p.seq&&source.sender!==lead)move(p,source.sender,to,"pass",source);
          }
        }
      }
    }
    const seen=new Set();
    function wait(from,to,h){
      if(!names.has(from)||!names.has(to)||to===from)return;
      const id=["wait",h.source,h.target,from,to].join("/");
      if(seen.has(id)||proofs.has([h.reply,from,to].join("/")))return;
      seen.add(id);
      const job=jobs.find(j=>j.id===h.target);
      pending.push({id,from,to,kind:"wait",state:"waiting",target:h.target,
        body:job?.summary||job?.text||"",source:h.reply,ready:h.state!=="waiting"});
    }
    for(const h of d.team?.handoffs||[]){
      if(h.state==="waiting"||(h.state!=="done"&&!targets.get(h.target)))wait(h.from,h.to,h);
    }
    for(const j of jobs)for(const source of j.after||[]){
      const prev=jobs.find(p=>p.id===source);
      if(prev)wait(prev.owner,j.owner,{source,target:j.id,state:"waiting"});
    }
    frames.sort((a,b)=>a.seq-b.seq||Number(!!a.source)-Number(!!b.source));
    return {frames,pending};
  }
  // Multiple streams between two bees retain their distinct direction & meaning.
  function links(frames,pending=[],end=frames.length){
    const channels=new Map();
    function push(e){
      const key=JSON.stringify([e.from,e.to,e.kind]);
      const prev=channels.get(key);
      channels.set(key,{...e,key,count:(prev?.count||0)+1});
    }
    for(let i=0;i<Math.min(end,frames.length);i++)push(frames[i]);
    for(const e of pending)push(e);
    return [...channels.values()];
  }
  function lines(d,list){
    const {frames,pending}=history(d,list);return links(frames,pending);
  }
  function order(members,groups){
    const index=n=>{const i=groups.findIndex(g=>g.members.includes(n));return i<0?groups.length:i};
    // Stable within a group. Incoming posts, state transitions & edits to
    // the display name never rotate a bee to the opposite side of the hive.
    return [...members].sort((a,b)=>Number(b.name===lead)-Number(a.name===lead)||index(a.name)-index(b.name));
  }
  // The first ring is elliptical in a horizontal card. More bees get
  // concentric rings, with the origin always fixed at the exact centre.
  function layout(n,width,limit=480){
    const wide=width>=445,other=Math.max(0,n-1);
    const rings=other<=8?1:Math.ceil((Math.sqrt(1+4*other/3)-1)/2);
    const ext=Math.min(980,width);
    const inset=Math.min(ext*.19,wide?68:49);
    const x=(ext/2-inset)/rings;
    const cap=other===0?Math.min(limit,360):limit;
    const height=Math.round(cap),y=(height/2-Math.min(57,cap*.18))/rings;
    const cx=width/2,cy=height/2;
    const points=[{x:cx,y:cy,ring:0,angle:0}];
    let left=other;
    for(let r=1;r<=rings&&left;r++){
      const total=r<rings?Math.min(6*r,Math.max(3,Math.round(left*2*r/((rings+r)*(rings-r+1))))):left;
      const start=total===1?(wide?0:-Math.PI/2):total===2?-Math.PI*.765:
        total===4?-Math.PI*.75:-Math.PI/2+(r%2===0?Math.PI/total:0);
      const angles=Array.from({length:total},(_,i)=>start+i*TAU/total);
      const scale=total<3?1:Math.max(.77,...angles.map(t=>Math.abs(Math.cos(t))));
      for(const angle of angles)points.push({
        x:cx+Math.cos(angle)*x*r/scale,y:cy+(other===3&&Math.sin(angle)>0?.72:Math.sin(angle))*y*r,ring:r,angle
      });
      left-=total;
    }
    let step=Infinity;
    for(let i=0;i<points.length;i++)for(let j=0;j<i;j++){
      const a=points[i],b=points[j];
      step=Math.min(step,Math.hypot(a.x-b.x,a.y-b.y));
    }
    const size=Math.min(86,step*.74,inset*1.82,y*1.66);
    return {wide,width,height,w:size,h:size*1.14,pitch:Math.min(step,size*1.3),
      size,centers:points,rings,cx,cy};
  }
  const fmt=p=>(+p.x.toFixed(2))+" "+(+p.y.toFixed(2));
  const mid=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  // Parallel streams run on separate curves. Prefer the outside of the
  // ring for peers. Penalise collisions, including a crossing of the hub.
  function route(g,a,b,offset=0,quick=false){
    const u=g.centers[a],v=g.centers[b],len=dist(u,v);
    const dx=(u.y-v.y)/len,dy=(v.x-u.x)/len,m=mid(u,v,.5);
    const side=dx*(m.x-g.cx)+dy*(m.y-g.cy);
    const sign=side>1?1:side< -1?-1:(a%2?1:-1);
    const hub=a===0||b===0;
    const bend=(hub?Math.min(len*.36,g.size*.68):Math.min(len*.53,g.size*1.69))*sign;
    function curve(k){
      const c={x:m.x+dx*k,y:m.y+dy*k};
      return t=>mid(mid(u,c,t),mid(c,v,t),t);
    }
    let best=bend,score=Infinity;
    if(!quick){
      for(const s of [1,.68,1.4,.33,1.85,2.4,0,-.45,-1,-1.6,-2.25]){
        let loss=Math.abs(1-s)*1.4;
        const test=curve(bend*s);
        for(let i=1;i<16;i++){
          const p=test(i/16);
          const margin=Math.min(p.x,p.y,g.width-p.x,g.height-p.y);
          if(margin<9)loss+=(9-margin)*12;
          for(let n=0;n<g.centers.length;n++){
            if(n===a||n===b)continue;
            const delta=Math.min(g.size*(n===0?.46:.38),30)+5-dist(p,g.centers[n]);
            if(delta>0)loss+=delta*3;
          }
        }
        if(loss<score){best=bend*s;score=loss}
        if(loss<.01)break;
      }
    }
    const k=best+offset;
    const c={x:m.x+dx*k,y:m.y+dy*k},at=curve(k);
    // End the arrow at the luminous nucleus, not at the edge of a card.
    function clip(pos,side){
      let lo=0,hi=.49;
      const radius=Math.min(len*.29,Math.max(6,g.size*.23)*(pos.ring===0?1.42:1));
      for(let j=0;j<11;j++){
        const t=(lo+hi)/2;
        if(dist(at(side?1-t:t),pos)>radius)hi=t;else lo=t;
      }
      return side?1-hi:hi;
    }
    const start=quick?0:clip(u,false),end=quick?1:clip(v,true);
    const p=at(start),q=at(end),control=mid(mid(u,c,end),mid(c,v,end),start);
    const forward="M"+fmt(p)+" Q"+fmt(control)+" "+fmt(q);
    const reverse="M"+fmt(q)+" Q"+fmt(control)+" "+fmt(p);
    const heading=t=>{
      const pos=mid(mid(p,control,t),mid(control,q,t),t);
      const f=mid(p,control,t),s=mid(control,q,t);
      const angle=Math.atan2(s.y-f.y,s.x-f.x)*180/Math.PI;
      return {pos,angle};
    };
    return {forward,reverse,p:u,c,q:v,mid:at((start+end)/2),ahead:heading(.68),back:heading(.32),
      length:dist(p,control)+dist(q,control)};
  }
  window.SwarmNetwork=Object.freeze({history,lines,links,title,types,classify,summary,order,layout,route,pair});
})();
