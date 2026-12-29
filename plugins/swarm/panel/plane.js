// Geometry shared by both hosts. Projection is driven exclusively by the user.
// One local coordinate system keeps upright buttons, hit tests and light in sync.
(() => {
  "use strict";
  const {sin,cos,hypot,PI,min,max,abs,round}=Math,TAU=2*PI;
  const clamp=(x,a,b)=>max(a,min(x,b));
  const xy=p=>round(p.x*10)/10+" "+round(p.y*10)/10;
  const dist=(p,q)=>hypot(q.x-p.x,q.y-p.y);
  const mix=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
  const at=(e,t)=>e.samples?trace(e,t):mix(mix(e.p,e.c,t),mix(e.c,e.q,t),t);
  const sub=(e,a,b)=>{
    const p=at(e,a),q=at(e,b),u=mix(e.p,e.c,a),v=mix(e.c,e.q,a);
    return {p,q,c:{x:p.x+(b-a)*(v.x-u.x),y:p.y+(b-a)*(v.y-u.y)}};
  };
  const d=e=>"M"+xy(e.p)+"Q"+xy(e.c)+" "+xy(e.q);
  // Arc-length in units of an upright label. This gives more space at the
  // poles of the orbit, where equal angular increments would collide.
  function rail(rx,ry,w,h,square){
    const points=[],N=256;
    let sum=0;
    for(let i=0;i<=N;i++){
      const t=i*TAU/N;
      const r=1/Math.pow(abs(cos(t))**square+abs(sin(t))**square,1/square);
      const x=cos(t)*rx*r,y=sin(t)*ry*r;
      if(i)sum+=hypot((x-points[i-1].x)/w,(y-points[i-1].y)/h);
      points.push({x,y,s:sum});
    }
    return function(a){
      const u=(a-Math.floor(a))*sum;
      let l=0,j=N;
      while(j-l>1){const m=(j+l)>>1;if(points[m].s<u)l=m;else j=m}
      const p=points[l],q=points[j];
      return mix(p,q,(u-p.s)/(q.s-p.s));
    };
  }
  const TILT=.53;
  function layout(packs,width,height){
    const n=packs.length-1,W=max(width,140),pad=5;
    const w=max(34,min(n>=7?88:110,Math.floor((W-2*pad-16)/3.1)));
    const h=w<58?41:n>=7?29:32;
    const blocks=packs.map(p=>p.compact?54:(p.name?22:0)+p.rows.length*h+(p.rows.length-1)*6);
    const block=max(h,...blocks);
    const rx=(W-w)/2-pad;
    let ry=max((height-block)/2-pad,(h+block)*.59,(block+6)*(n-2.5)/4);
    let sample;
    // Check the most compressed tilt once per box or roster change.
    // Rotation, pointer hover, and incoming messages cannot change the box.
    const squeeze=cos(TILT);
    for(let attempt=0;attempt<28;attempt++){
      sample=rail(rx,ry,w+5,block+7,max(n>6?min(8,2+n*.35):2,min(6,2+attempt*.72)));
      let okay=true;
      for(let i=0;i<256;i++){
        const a=sample(i/256),b=sample(i/256+1/max(n,1));
        if((abs(a.x)<w+5&&abs(a.y)*squeeze<(block+h)/2+(packs[0].name?28:6))||
           (n>1&&abs(a.x-b.x)<w+5&&abs(a.y-b.y)*squeeze<block+6)){okay=false;break}
      }
      if(okay)break;
      if(attempt>=4)ry*=1.1;
    }
    const H=Math.ceil(2*ry+block+pad*2);
    return {width:W,height:H,w,h,cx:W/2,cy:H/2,rx,ry,sample,blocks,n,packs};
  }
  function project(g,yaw=0,pitch=.26){
    const {n,w,h,cx,cy,blocks}=g,centers=[],headers=[],obstacles=[];
    const tilt=clamp(pitch,-TILT,TILT);
    const initial=n===1?-.18:n===2?-.34:n===4?-.375:-.25;
    for(let i=0;i<g.packs.length;i++){
      const pile=g.packs[i],p=i?g.sample(initial+(i-1)/n+yaw/TAU):{x:0,y:0};
      const z=sin(tilt)*p.y/g.ry;
      const x=cx+p.x,y=cy+p.y*cos(tilt);
      const scale=i?.952+.086*z:1;
      const top=y-blocks[i]/2-(!i&&pile.name?11:0);
      if(pile.name&&!pile.compact){
        headers[i]={x,y:top+10,w,h:20,z,scale};
        obstacles.push(headers[i]);
      }
      pile.rows.forEach((idx,j)=>{
        const height=pile.compact?blocks[i]:h;
        centers[idx]={x,y:top+(pile.name&&!pile.compact?22:0)+height/2+j*(h+6),
          scale,z,w,h:height,pack:i};
        obstacles.push(centers[idx]);
      });
    }
    // Keep the orbit independent of text length. The obstacle list holds
    // these same objects, so the beam, arrow and click path use the same cut.
    const tighten=(rect,size)=>{
      if(!size)return;
      rect.hitW=min(rect.w,max(size.w+7,32));rect.hitH=min(rect.h,max(size.h+6,26));
      rect.w=min(rect.w,size.w);rect.h=min(rect.h,size.h);
    };
    centers.forEach((rect,i)=>tighten(rect,g.ink?.[i]));
    headers.forEach((rect,i)=>tighten(rect,g.headings?.[i]));
    return {...g,centers,headers,obstacles};
  }
  const inside=(a,b,margin=1)=>abs(a.x-b.x)<b.w*b.scale/2+margin&&abs(a.y-b.y)<b.h*b.scale/2+margin;
  // Clip a single quadratic exactly at the two name plates. Arrow, pointer
  // hit area and travelling pulse all use this identical clipped curve.
  function clip(e,from){
    const node=from?e.p:e.q;
    let lo=0,hi=.5;
    for(let j=0;j<11;j++){
      const t=(lo+hi)/2;
      if(inside(at(e,from?t:1-t),node,1.7))lo=t;else hi=t;
    }
    return from?hi:1-hi;
  }
  // Close neighbours and stacked group members can hide a direct arc.
  // Route those through visible corners in the free space between labels.
  // This graph exists only in memory. It never creates visual connections.
  function router(g){
    const boxes=g.obstacles.map(p=>{
      const dx=p.w*p.scale/2+2.5,dy=p.h*p.scale/2+2.5;
      return {l:p.x-dx,r:p.x+dx,t:p.y-dy,b:p.y+dy};
    });
    const valid=p=>p.x>1&&p.x<g.width-1&&p.y>1&&p.y<g.height-1&&
      !boxes.some(b=>p.x>b.l+.01&&p.x<b.r-.01&&p.y>b.t+.01&&p.y<b.b-.01);
    function clear(p,q){
      const dx=q.x-p.x,dy=q.y-p.y;
      for(const b of boxes){
        const l=b.l+.02,r=b.r-.02,t=b.t+.02,bt=b.b-.02;
        if(max(p.x,q.x)<=l||min(p.x,q.x)>=r||max(p.y,q.y)<=t||min(p.y,q.y)>=bt)continue;
        const low=max(0,dx?((dx>0?l:r)-p.x)/dx:0,dy?((dy>0?t:bt)-p.y)/dy:0);
        const high=min(1,dx?((dx>0?r:l)-p.x)/dx:1,dy?((dy>0?bt:t)-p.y)/dy:1);
        if(low<high)return false;
      }
      return true;
    }
    const corners=boxes.flatMap(o=>[{x:o.l,y:o.t},{x:o.r,y:o.t},{x:o.r,y:o.b},{x:o.l,y:o.b}]).filter(valid);
    const cache=new Map();
    function ports(p){
      const dx=p.w*p.scale/2+2.5,dy=p.h*p.scale/2+2.5;
      return [{x:p.x-dx,y:p.y},{x:p.x+dx,y:p.y},{x:p.x,y:p.y-dy},{x:p.x,y:p.y+dy}].filter(valid);
    }
    function adjacent(i){
      if(!cache.has(i)){
        const edges=[],p=corners[i];
        for(let j=0;j<corners.length;j++){
          const q=corners[j];
          if(i!==j&&clear(p,q))edges.push([j,dist(p,q)]);
        }
        cache.set(i,edges);
      }
      return cache.get(i);
    }
    return function route(p,q){
      const start=ports(p),end=ports(q),n=corners.length;
      const best=new Float64Array(n).fill(Infinity),seen=new Uint8Array(n),prev=new Map();
      let cost=Infinity,points;
      function consider(a,b,value){
        if(value>=cost||value<18||!clear(a,b))return;
        const chain=[b,a];
        while(prev.has(chain.at(-1)))chain.push(prev.get(chain.at(-1)));
        points=chain.reverse();cost=value;
      }
      for(const s of start){
        for(const e of end)consider(s,e,dist(s,e));
        for(let i=0;i<n;i++){
          const v=corners[i],len=dist(s,v);
          if(len<best[i]&&len<cost&&clear(s,v)){best[i]=len;prev.set(v,s)}
        }
      }
      for(;;){
        let k=-1,score=cost;
        for(let j=0;j<n;j++){
          if(seen[j]||best[j]>=score)continue;
          const val=best[j]+min(...end.map(e=>dist(corners[j],e)));
          if(val<score){score=val;k=j}
        }
        if(k<0)break;
        const v=corners[k];seen[k]=1;
        for(const e of end)consider(v,e,best[k]+dist(v,e));
        for(const [j,len] of adjacent(k))if(!seen[j]&&best[k]+len<best[j]){
          best[j]=best[k]+len;prev.set(corners[j],v);
        }
      }
      return points;
    };
  }
  function detour(points,a,b){
    const samples=[{...points[0],s:0}];
    const push=q=>{
      const p=samples.at(-1),len=dist(p,q);
      if(len>.01)samples.push({...q,s:p.s+len});
    };
    for(let i=1;i<points.length-1;i++){
      const c=points[i],l=points[i-1],r=points[i+1];
      const corner={c,p:mix(c,l,min(.46,7/(dist(c,l)||1))),q:mix(c,r,min(.46,7/(dist(c,r)||1)))};
      for(let j=0;j<=8;j++)push(at(corner,j/8));
    }
    push(points.at(-1));
    const q=samples.at(-1);
    return {a,b,p:samples[0],q,samples,len:q.s,d:"M"+samples.map(xy).join("L")};
  }
  function trace(e,t){
    const distance=t*e.len,s=e.samples;
    let a=0,b=s.length-1;
    while(b-a>1){const i=(a+b)>>1;if(s[i].s<distance)a=i;else b=i}
    return mix(s[a],s[b],clamp((distance-s[a].s)/(s[b].s-s[a].s||1),0,1));
  }
  function slice(e,a,b){
    if(!e.samples)return d(sub(e,a,b));
    const pts=e.samples.filter(p=>p.s>min(a,b)*e.len&&p.s<max(a,b)*e.len);
    if(b<a)pts.reverse();
    return "M"+[at(e,a),...pts,at(e,b)].map(xy).join("L");
  }
  function path(g,a,b){
    const p=g.centers[a],q=g.centers[b],len=dist(p,q)||1;
    const u=(p.y-q.y)/len,v=(q.x-p.x)/len;
    const outer=(p.x-g.cx)*u+(p.y-g.cy)*v;
    const sign=p.pack===q.pack?(p.x>=g.cx?1:-1):!a?1:outer<-.5?-1:1;
    const base=p.pack===q.pack?p.w*1.45:a?min(len*.42,g.rx*.77):len*.195;
    const middle=mix(p,q,.5);
    let best,score=Infinity;
    const avoid=g.obstacles.filter(o=>o!==p&&o!==q);
    if(p.pack===q.pack){
      for(const side of [p.x<g.cx?1:-1,p.x<g.cx?-1:1]){
        const left={x:p.x+side*(p.w*p.scale/2+3),y:p.y},right={x:q.x+side*(q.w*q.scale/2+3),y:q.y};
        const hand={p:left,q:right,c:{x:(left.x+right.x)/2+side*32,y:middle.y}};
        if(Array.from({length:16},(_,j)=>at(hand,j/15)).every(v=>v.x>2&&v.x<g.width-2&&!avoid.some(o=>inside(v,o,3)))){
          return {...hand,a,b,d:d(hand),len:len+8};
        }
      }
    }
    // Opposed groups have two equally valid sides around the lead. A
    // single continuous arc outside its bounding circle is stable even if
    // the host rounds its width up/down by a pixel during a refresh.
    const opposed=g.centers.length===3&&a&&p.pack!==q.pack&&abs(outer)<.5;
    const bends=[base,base*.46,-base,0,base+g.w,-base-g.w,base+g.w*1.65,-base-g.w*1.65];
    if(opposed)bends.unshift(hypot(g.centers[0].w,g.centers[0].h)+21);
    for(const bend of bends){
      const c={x:middle.x+sign*u*bend,y:middle.y+sign*v*bend};
      const raw={p,c,q},e=sub(raw,clip(raw,true),clip(raw,false));
      const span=dist(e.p,e.q);
      let cost=max(0,22-span)*2.8;
      const steps=min(160,max(20,Math.ceil((span+abs(bend))/6)));
      for(let j=0;j<=steps;j++){
        const pt=at(e,j/steps);
        if(inside(pt,p,.5)||inside(pt,q,.5))cost+=40;
        if(pt.x<3||pt.y<3||pt.x>g.width-3||pt.y>g.height-3)cost+=120;
        if(avoid.some(o=>inside(pt,o,4)))cost+=24;
      }
      if(cost<score){score=cost;best=e}
      if(cost===0)break;
    }
    if(score>0){
      const route=g.route??=router(g);
      const points=route(p,q);
      if(points)return detour(points,a,b);
    }
    return {...best,a,b,d:d(best),len:dist(best.p,best.q)};
  }
  function arrow(e,reverse){
    const t=reverse?.27:.73,p=at(e,t),q=at(e,reverse?t-.035:t+.035);
    const len=dist(p,q)||1,dx=(q.x-p.x)/len,dy=(q.y-p.y)/len;
    const size=clamp(e.len/13,3,5);
    const side=s=>xy({x:p.x-size*dx+s*size*.56*dy,y:p.y-size*dy-s*size*.56*dx});
    return "M"+side(-1)+"L"+xy(p)+"L"+side(1);
  }
  // A smooth, finite, tapered pulse. The tail leaves the same route it
  // entered. No drift, repeated charges, or background motion.
  function signal(e,t,reverse){
    if(t<0||t>=1)return null;
    const u=t*t*(3-2*t),tail=max(0,u-.35*sin(PI*t));
    const where=v=>reverse?1-v:v;
    const stops=Array.from({length:8},(_,i)=>where(tail+(u-tail)*i/7));
    return {p:at(e,where(u)),opacity:min(1,t*9,(1-t)*8),
      segments:stops.slice(1).map((b,j)=>slice(e,stops[j],b))};
  }
  // Measure the route only when the user moves it. Sample by distance, so
  // the travelling highlights neither bunch up on bends nor skip a detour.
  function filament(track,g){
    const n=clamp(Math.ceil(track.len/4.6),21,64);
    const bins=[{...track.p,s:0}];
    for(let i=1;i<=n;i++){
      const p=at(track,i/n),q=bins[i-1];
      bins.push({...p,s:q.s+dist(q,p)});
    }
    const len=bins[n].s,points=[];
    const curve={len,samples:bins};
    const obstacles=g.obstacles.filter(o=>abs(o.x-(track.p.x+track.q.x)/2)<len*.6+o.w&&
      abs(o.y-(track.p.y+track.q.y)/2)<len*.6+o.h);
    for(let i=0;i<=n;i++){
      const u=i/n,p=trace(curve,u);
      const a=trace(curve,max(0,u-.6/n)),b=trace(curve,min(1,u+.6/n));
      const L=dist(a,b)||1;
      let room=min(p.x,g.width-p.x,p.y,g.height-p.y);
      for(const o of obstacles){
        const x=max(0,abs(p.x-o.x)-o.w*o.scale/2),y=max(0,abs(p.y-o.y)-o.h*o.scale/2);
        room=min(room,hypot(x,y));
      }
      // The envelope tapers at the two real endpoints, including on short
      // links. Leave space for labels and for the static direction marker.
      const fade=i===0||i===n?0:sin(PI*u)**.78;
      const radius=min(fade*min(8.35,len*.092),max(0,room-1.75));
      points.push({x:p.x,y:p.y,nx:(a.y-b.y)/L,ny:(b.x-a.x)/L,radius,u,fade});
    }
    return {points,len,cycles:clamp(len/112,.88,3.5),period:clamp(2.1+len/152,2.45,4.25)};
  }
  // Silver caustics belong to the line, not to the message queue. Two
  // moving folds and an inner thread breathe at different rates. A narrow
  // specular edge tapers to zero, without a dot that might imply a new post.
  function current(f,t,reverse,seed,strength=1){
    const phase=t/f.period+seed,wave=TAU*phase;
    const strands=["","",""],front=[],back=[];
    const coord=(p,d)=>round((p.x+p.nx*d)*100)/100+" "+round((p.y+p.ny*d)*100)/100;
    for(const p of f.points){
      const u=reverse?1-p.u:p.u;
      const a=u*f.cycles*TAU;
      const drift=.19*sin(.68*a-.82*wave)+.10*cos(1.47*a-.69*wave+seed*3.7);
      const fold=.64*sin(.81*a-wave)+.18*sin(1.47*a-1.33*wave+.8);
      const cross=.55*cos(a*.96-wave*.78+seed*4.3);
      const r=p.radius*strength;
      const x=r*(drift+fold)*.895,y=r*(drift-fold*.84),z=r*(drift+cross);
      const cmd=p.u===0?"M":"L";
      strands[0]+=cmd+coord(p,x);
      strands[1]+=cmd+coord(p,y);
      strands[2]+=cmd+coord(p,z);
      const gleam=.5+.5*cos(a*1.32-wave*1.58+.52*sin(a*.64-wave*.5));
      const width=p.fade*(.08+1.13*gleam**3)*strength;
      front.push(coord(p,x+width));back.push(coord(p,x-width));
    }
    return {strands,shine:"M"+front.join("L")+"L"+back.reverse().join("L")+"Z"};
  }
  window.SwarmPlane=Object.freeze({layout,project,path,arrow,signal,filament,current,at,xy,dist,clamp,TILT});
})();
