// A fixed planar layout. The drawing is a separate, non-interactive layer.
// All distances are CSS pixels, never screen coordinates from hover events.
(() => {
  "use strict";
  const {sin,cos,hypot,PI,min,max,round,abs}=Math,TAU=PI*2;
  const clamp=(x,a,b)=>max(a,min(x,b));
  const fmt=v=>round(v*10)/10;
  const xy=p=>fmt(p.x)+" "+fmt(p.y);
  const dist=(a,b)=>hypot(b.x-a.x,b.y-a.y);
  const at=(p,a,r)=>({x:p.x+cos(a)*r,y:p.y+sin(a)*r});
  const key=(a,b)=>min(a,b)+":"+max(a,b);
  const arc=(a,b,c)=>"M"+xy(a)+"Q"+xy(c)+" "+xy(b);
  const lerp=(a,b,t)=>a+(b-a)*t;
  function point(p,q,c,t){
    const s=1-t;
    return {x:s*s*p.x+2*t*s*c.x+t*t*q.x,y:s*s*p.y+2*t*s*c.y+t*t*q.y};
  }
  function bend(p,q,d){
    const len=dist(p,q)||1;
    return {x:(p.x+q.x)/2+(p.y-q.y)*d/len,y:(p.y+q.y)/2+(q.x-p.x)*d/len};
  }

  function layout(count,width,height){
    const n=count-1,compact=width<=345;
    const gap=compact?6:11,h=compact?32:35;
    const w=min(n>=6?90:compact?96:112,max(64,(width-18)*.37));
    const W=max(width,w+gap*2),H=max(height,h+gap*2);
    const padX=w/2+gap,padY=h/2+gap;
    const rx=min(W/2-padX,(H/2-padY)*1.27),ry=min(H/2-padY,(W/2-padX)*1.39);
    const cx=W/2,cy=H/2;
    function space(centers){
      return centers.every((p,i)=>centers.slice(0,i).every(q=>abs(p.x-q.x)>=w+2||abs(p.y-q.y)>=h+6));
    }
    // Try one fixed circular orbit, then a packed disk. The only inputs
    // are the ordered roster and available box, never the message feed.
    if(count<=14){
      for(let j=0;j<12;j++){
        const centers=[{x:cx,y:cy}];
        const phase=(n===2?-PI*.67:n===4?-PI*.75:-PI/2)+j*PI/(12*(n||1));
        for(let i=0;i<n;i++){
          const a=phase+i*TAU/n;
          centers.push({x:round(cx+rx*cos(a)),y:round(cy+ry*sin(a))});
        }
        if(space(centers))return {centers,width:W,height:H,w,h,rx:min(W/2-12,rx*1.18),ry,cx,cy};
      }
    }
    let bands=1,cap=[];
    while(true){
      cap=[];
      for(let j=0;j<=bands;j++){
        const half=rx*Math.sqrt(1-(.97*j/bands)**2);
        const slots=1+Math.floor(half*2/(w+4));
        cap.push(j?slots:2*Math.floor((slots-1)/2)+1);
      }
      if(cap[0]+2*cap.slice(1).reduce((a,b)=>a+b,0)>=count)break;
      bands++;
    }
    const used=cap.map(()=>[0,0]);
    let left=n;
    const mid=min(cap[0]-1,2*Math.floor(left/2));
    left-=mid;
    while(left){
      for(let j=1;j<=bands&&left;j++){
        for(let k=0;k<2&&left;k++)if(used[j][k]<cap[j]){used[j][k]++;left--}
      }
    }
    const high=max(H,2*bands*(h+9)+2*padY),center=high/2;
    const halfHeight=min(center-padY,Math.max(ry,bands*(h+9)));
    const outer=[];
    for(let j=1;j<=mid/2;j++)for(const sign of [-1,1])outer.push({x:cx+sign*rx*j/(mid/2),y:center});
    for(let j=1;j<=bands;j++)for(let k=0;k<2;k++){
      const slots=used[j][k],dy=halfHeight*j/bands;
      const dx=rx*Math.sqrt(1-(.97*j/bands)**2);
      for(let i=0;i<slots;i++){
        outer.push({x:cx+(slots>1?dx*(2*i/(slots-1)-1):0),y:center+(k?dy:-dy)});
      }
    }
    const angle=p=>(Math.atan2(p.y-center,p.x-cx)+2.5*PI)%TAU;
    outer.sort((a,b)=>angle(a)-angle(b));
    return {centers:[{x:cx,y:center},...outer],width:W,height:high,w,h,rx,ry:halfHeight,cx,cy:center};
  }
  // Each collaboration is represented by one undirected track. Activity
  // travels either way along it according to the actual post's endpoints.
  function path(g,a,b){
    const p=g.centers[a],q=g.centers[b],len=dist(p,q)||1;
    const i=a*317+b*971,inner=a===0||b===0;
    const size=min(g.rx,g.ry);
    const perp={x:(p.y-q.y)/len,y:(q.x-p.x)/len};
    const side=(p.x-g.cx)*perp.x+(p.y-g.cy)*perp.y;
    const sign=abs(side)>3?(side>0?1:-1):(i%2?1:-1);
    let amount=inner?len*.285:min(len*.57,size*.76);
    if(!inner&&abs(side)<size*.35)amount=size*1.5;
    let c=bend(p,q,sign*amount);
    for(let r=0;r<7;r++){
      const m=point(p,q,c,.5);
      if(m.x>10&&m.x<g.width-10&&m.y>11&&m.y<g.height-11)break;
      amount*=.77;c=bend(p,q,sign*amount);
    }
    return {a,b,key:key(a,b),p,q,c,d:arc(p,q,c),len,perp,sign,seed:i%73,inner};
  }
  function group(frames,pending,pos){
    const pairs=new Map();
    function add(item,waiting){
      const a=pos.get(item.from),b=pos.get(item.to);
      if(a==null||b==null||a===b)return;
      const id=key(a,b);
      let row=pairs.get(id);
      if(!row){row={key:id,a:min(a,b),b:max(a,b),events:[],waiting:[]};pairs.set(id,row)}
      (waiting?row.waiting:row.events).push(item);
    }
    for(const item of frames)add(item,false);
    for(const item of pending)add(item,true);
    return pairs;
  }
  // A shared travelling wave and a slow crossing point produce one coherent
  // moving bundle. Each strand has its own depth, phase and fine-scale drift.
  // Member locations do not participate in the simulation.
  function strand(e,t,s,lane,amp=1){
    const p=point(e.p,e.q,e.c,s),phase=e.seed*.51;
    if(s===0||s===1)return p;
    const u=sin(PI*s),r=min(36,e.len*.225),a=s*TAU;
    const waist=.51+.126*sin(t*.79+phase)+.036*cos(t*1.32);
    const fold=sin((s-waist)*PI*1.14);
    const shared=.43*sin(a*.86-t*1.12+phase)+.16*sin(a*1.57+t*.78+phase);
    const depth=cos(phase+lane*1.38+t*.47+a*.61);
    const spread=lane*fold*(.84+.22*depth)+.16*sin(lane*5.3+t*1.28+a*1.52+phase);
    const detail=.055*sin(19.3*lane-a*3.4+t*1.85)+.023*sin(31.1*lane+a*6-t*2.3);
    const offset=r*u*(shared+amp*(spread+detail));
    const glide=min(7,e.len*.043)*u*sin(lane*2.15-t*.58+a*.89);
    return {x:p.x+e.perp.x*offset+e.perp.y*glide,y:p.y+e.perp.y*offset-e.perp.x*glide};
  }
  function weave(e,t,accent,density=1){
    const n=clamp(round(e.len/17),9,26),lanes=accent?12:8;
    const bands=["","",""],sparks=[],glare=[],rows=[];
    for(let i=0;i<lanes;i++){
      const phase=e.seed*.23+i*2.39996;
      const lane=sin(phase)*(.32+.8*i/(lanes-1));
      const width=i>lanes-3?1.72:1;
      const row=[e.p];
      for(let j=1;j<n;j++){
        const s=(j+.29*sin(phase+j*1.94+t*.94))/n;
        const p=strand(e,t,s,lane,width*density);
        row.push(p);
        const glint=max(0,sin(j*1.37-t*1.63+phase))**8;
        if(glint>.14&&i%2===0)sparks.push({p,r:1.18,alpha:glint});
      }
      row.push(e.q);rows.push(row);
      const d="M"+row.map(xy).join("L");
      const tier=i===0||i===4?2:i%3===0||i>=lanes-2?0:1;
      bands[tier]+=d;
      if(tier===2)glare.push(d);
    }
    // The tessellation actually shares the strands' vertices. No second
    // floating background, and no abrupt line reseeding from frame to frame.
    for(let i=1;i<lanes;i+=2){
      const a=rows[i-1],b=rows[i];
      for(let j=1;j<n;j++){
        bands[0]+="M"+xy(a[j])+"L"+xy(b[j]);
        if(j>1&&(j+i)%3!==0)bands[0]+="L"+xy(a[j-1]);
      }
    }
    return {bands,sparks,glare};
  }
  // The outer facets share their vertices with the inner strands. Their
  // positions are derived from neighbouring member directions, never from
  // a rotating camera, a texture, or a standalone patch of particles.
  function veil(g,t){
    if(g.centers.length<2)return ["",""];
    const anchors=g.centers.slice(1).map(p=>({p,a:Math.atan2((p.y-g.cy)/g.ry,(p.x-g.cx)/g.rx)})).sort((a,b)=>a.a-b.a);
    const paths=["",""],panels=[];
    const n=anchors.length;
    const add=(p,q,b=0)=>{paths[b]+="M"+xy(p)+"L"+xy(q)};
    if(n>10)return paths;
    for(let i=0;i<n;i++){
      const start=anchors[i],next=anchors[(i+1)%n];
      const span=next.a-start.a+(i===n-1?TAU:0);
      const steps=max(1,round(span/TAU*15));
      for(let j=0;j<steps;j++){
        const phi=i*3.6+j*1.83,step=span/steps;
        const theta=start.a+step*(j+.24*sin(t*.61+phi));
        const r=.87+.09*sin(t*.57+phi)+.028*cos(theta*3-t);
        const r2=.48+.14*sin(theta*3.8-t*.79+phi*.29);
        const a2=theta+.15+.18*sin(t*.48+phi);
        const outer=j?{x:g.cx+g.rx*r*cos(theta),y:g.cy+g.ry*r*sin(theta)}:start.p;
        const inner={x:g.cx+g.rx*r2*cos(a2),y:g.cy+g.ry*r2*sin(a2)};
        panels.push({outer,inner,phi});
      }
    }
    panels.forEach(({outer,inner,phi},i)=>{
      const next=panels[(i+1)%panels.length];
      const bright=sin(phi+i*.23);
      add(outer,next.outer,1);
      add(inner,next.inner);
      add(outer,inner,bright>.68?1:0);
      if(i%3!==1)add(inner,next.outer,0);
    });
    return paths;
  }
  // A finite sweep for a single recorded event. Several offset, unequal
  // strands start together, diverge, and reunite at the receiving end.
  function signal(e,t,progress,reverse){
    const tracks=[];
    for(let k=0;k<3;k++){
      const u=clamp((progress-k*.079)/(.75+.04*k),0,1);
      if(u<=0||u>=1)continue;
      const head=u*u*(3-2*u),tail=max(0,head-.39*sin(u*PI));
      const amp=sin(u*PI),lane=[0,-.71,.71][k];
      const points=[];
      for(let j=0;j<=9;j++){
        const s=lerp(tail,head,j/9);
        points.push(strand(e,t,reverse?1-s:s,lane,.62+amp*.5));
      }
      tracks.push({points,k,amp});
    }
    return tracks;
  }
  window.SwarmPlane=Object.freeze({layout,path,group,xy,key,point,dist,weave,veil,signal,strand});
})();
