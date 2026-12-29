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
    const unique=new Set();
    const targets=new Map([...jobs,...(d.team?.recent||[])].map(j=>[j.id,j.seq]));
    for(const p of d.posts||[])if(Number.isSafeInteger(p.seq))posts.set(p.seq,p);
    // Direct targets come from the delivery ledger, not from scanning prose.
    // Broadcasts, group membership and prerequisite references never create
    // private traffic. A forwarded artefact stays attached to its dispatch.
    for(const p of posts.values()){
      if(!names.has(p.sender))continue;
      const kind=classify(p);
      const refs=references(p,bySeq.get(p.seq));
      const sources=[...new Set(refs)].filter(n=>n<p.seq&&posts.has(n));
      const toList=Array.isArray(p.direct)?p.direct:p.broadcast||p.to?.includes("all")?[]:p.to||[];
      for(const to of toList){
        if(to===p.sender||!names.has(to))continue;
        const id=JSON.stringify([p.seq,p.sender,to]);
        if(unique.has(id))continue;
        unique.add(id);
        frames.push({id,seq:p.seq,ts:p.ts,from:p.sender,to,kind,state:kind==="pass"?"delivered":"message",
          sources,body:p.body||"",post:p.seq,code:p.kind});
      }
    }
    const seen=new Set();
    function wait(from,to,h){
      if(!names.has(from)||!names.has(to)||to===from)return;
      const id=["wait",h.source,h.target,from,to].join("/");
      if(seen.has(id))return;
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
    frames.sort((a,b)=>a.seq-b.seq);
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
    const {frames,pending}=history(d,list);return links(frames);
  }
  function order(members,groups){
    const index=n=>{const i=groups.findIndex(g=>g.members.includes(n));return i<0?groups.length:i};
    // Stable within a group. Incoming posts, state transitions & edits to
    // the display name never rotate a bee to the opposite side of the hive.
    return [...members].sort((a,b)=>Number(b.name===lead)-Number(a.name===lead)||index(a.name)-index(b.name));
  }
  // A worker appears only once in the overview. Shared members are also
  // reachable under every one of their groups in the focused view.
  function scene(members,groups=[],focus=""){
    const ordered=order(members,groups);
    const leadNode=ordered.find(m=>m.name===lead);
    const selected=groups.find(g=>g.name===focus);
    const workers=ordered.filter(m=>m!==leadNode&&(!selected||selected.members.includes(m.name)));
    const packs=[],faces=[],index=new Map();
    function pack(name,items,compact=false,all=items){
      if(!all.length)return;
      const pile={name,items,all,compact,rows:[],id:name?"g:"+name:"m:"+(items[0].instance_id||items[0].name)};
      packs.push(pile);
      for(const m of compact?[null]:items){
        const row={id:m?"p:"+(m.instance_id||m.route||m.name):pile.id,member:m,pack:packs.length-1,
          group:name,title:m?title(m.name):name,items:m?[m]:items};
        for(const who of row.items)index.set(who.name,faces.length);
        pile.rows.push(faces.length);faces.push(row);
      }
    }
    // One team spanning a single group should never fold into one bee.
    // Show the full orbit and keep its shared label next to the lead.
    const full=!selected&&groups.length===1&&workers.length>2&&workers.every(m=>groups[0].members.includes(m.name));
    if(leadNode){
      pack("",[leadNode]);
      if(full){packs[0].name=groups[0].name;packs[0].all=workers;packs[0].id="g:"+groups[0].name}
    }
    const unassigned=new Set(workers);
    if(!selected&&!full)for(const g of groups){
      const all=workers.filter(m=>g.members.includes(m.name));
      const items=all.filter(m=>unassigned.delete(m));
      // Keep small disjoint departments expanded so their people and internal
      // exchanges remain visible in the overview. Shared staff are never cloned.
      const shared=all.some(m=>groups.some(other=>other!==g&&other.members.includes(m.name)));
      pack(g.name,items,items.length!==all.length||all.length>(shared?2:3)||all.length>1&&workers.length>6,all);
    }
    for(const m of unassigned)pack("",[m]);
    return {packs,faces,index};
  }
  // Classify recorded endpoints against the current roster. A shared member
  // belongs to every assigned group. Membership alone creates no traffic.
  function relation(event,labels,focus=""){
    const a=labels(event.from),b=labels(event.to);
    if(event.from===lead||event.to===lead){
      const scope=event.from===lead?b:a;
      const group=scope.includes(focus)?focus:scope[0];
      return {kind:"lead",a:event.from===lead?"":group,b:event.to===lead?"":group,
        detail:group?"指挥官与"+group:""};
    }
    const shared=a.filter(g=>b.includes(g));
    const same=shared.includes(focus)?focus:shared[0];
    if(same)return {kind:"within",a:same,b:same,detail:same+" · 组内协作"};
    if(a.length&&b.length)return {kind:"cross",a:a[0],b:b[0],detail:"跨组 · "+a[0]+" → "+b[0]};
    return {kind:"direct",a:a[0],b:b[0],detail:""};
  }
  function traffic(frames,index){
    const pairs=new Map();
    for(const e of frames){
      const x=index.get(e.from),y=index.get(e.to);
      if(x==null||y==null||x===y)continue;
      const a=Math.min(x,y),b=Math.max(x,y),key=a+":"+b;
      let row=pairs.get(key);
      if(!row){row={key,a,b,events:[]};pairs.set(key,row)}
      row.events.push(e);
    }
    return pairs;
  }
  window.SwarmNetwork=Object.freeze({scene,relation,traffic,history,lines,links,title,types,classify,summary,order,pair});
})();
