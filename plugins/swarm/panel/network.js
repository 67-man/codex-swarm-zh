// Build a directed, time-ordered graph from this room's recorded board only.
// Topology (same team) is deliberately separate from traffic (proof of a transfer).
(() => {
  "use strict";
  const lead="coordinator";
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
    // Explicit handoffs win over a stale task dependency during polling.
    const explicit=new Set((d.team?.handoffs||[]).map(h=>h.source+"/"+h.target));
    for(const j of jobs)for(const source of j.after||[]){
      if(explicit.has(source+"/"+j.id))continue;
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
  window.SwarmNetwork=Object.freeze({history,lines,links,title,types,classify,summary,order,pair});
})();
