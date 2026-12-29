// Pure geometry, in world units. One point per real participant, the lead
// at the origin. Nothing in this file fetches a resource or draws a bitmap.
(() => {
  "use strict";
  const PI=Math.PI,TAU=PI*2,{cos,sin,sqrt,hypot}=Math;
  const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
  const unit=([x,y,z])=>{const k=1/(hypot(x,y,z)||1);return [x*k,y*k,z*k]};
  const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const first=[
    [],
    [[.72,-.48,.55]],
    [[-.69,-.43,.56],[.76,.45,-.47]],
    [[-.74,-.43,.51],[.76,-.32,-.53],[.12,.82,.55]],
    [[-.69,-.44,.57],[.64,-.55,-.52],[.71,.47,.53],[-.72,.49,-.48]],
    [[-.72,-.34,.61],[.08,-.84,-.54],[.82,-.21,.51],[.54,.69,-.48],[-.56,.66,.48]]
  ];
  function points(n){
    const count=n-1,out=[[0,0,0]];
    if(first[count])return out.concat(first[count].map(unit));
    // Spread points in depth as well as azimuth. Each group has adjacent
    // addresses. Neither a rename nor a new transfer reorders the sphere.
    const rings=Math.max(1,Math.round(sqrt(count/8.5)));
    let left=count;
    for(let i=0;i<rings;i++){
      const slots=i===rings-1?left:Math.ceil(left*(rings-i)*2/((rings-i)*(rings-i+1)));
      for(let j=0;j<slots;j++){
        const a=TAU*(j+.43+i*.34)/slots-PI*.5;
        const r=clamp(.878-(i/rings)*.57+.054*sin(3*a+i),.31,.94);
        out.push([r*cos(a),r*sin(a),sqrt(1-r*r)*((j+i)%2?1:-1)]);
      }
      left-=slots;
    }
    return out;
  }
  function camera(width,height,angle,pitch,zoom=1){
    const cy=cos(angle),sy=sin(angle),cx=cos(pitch),sx=sin(pitch);
    const size=.429*Math.min(width,height)*zoom;
    const radius=Math.max(16,size),ox=width/2,oy=height/2;
    const turn=([x,y,z])=>{
      const k=z*cy-x*sy;
      return [x*cy+z*sy,y*cx-k*sx,k*cx+y*sx];
    };
    const screen=([x,y,z])=>{
      const k=radius*sqrt(35)/(6-z);
      return {x:ox+k*x,y:oy+k*y,z};
    };
    return {turn,screen,project:p=>screen(turn(p)),radius,ox,oy};
  }
  const f=n=>Math.round(n*10)/10;
  const xy=p=>f(p.x)+" "+f(p.y);
  function wireframe(){
    const lines=[];
    const tilt=.34,inc=.21;
    function world(x,y,z){
      const v=cos(inc)*y-sin(inc)*z;
      return [x*cos(tilt)-v*sin(tilt),x*sin(tilt)+v*cos(tilt),y*sin(inc)+z*cos(inc)];
    }
    for(let i=0;i<4;i++){
      const a=i*PI/4;
      lines.push(Array.from({length:97},(_,k)=>{
        const t=TAU*k/96;return world(cos(a)*cos(t),sin(t),sin(a)*cos(t));
      }));
    }
    for(let i=-2;i<=2;i++){
      const a=i*PI/6;
      lines.push(Array.from({length:97},(_,k)=>{
        const t=TAU*k/96;return world(cos(a)*cos(t),sin(a),cos(a)*sin(t));
      }));
    }
    return lines;
  }
  function shell(lines,cam){
    const d=["",""];
    for(const ring of lines){
      let last="",side=-1;
      for(const p of ring){
        const q=cam.project(p),k=q.z>1/6?1:0;
        const part=xy(q);
        if(last)d[k]+=(side===k?"L":"M"+last+"L")+part;
        last=part;side=k;
      }
    }
    return d;
  }
  function edge(p,q,lane,index,cam){
    const dx=q.x-p.x,dy=q.y-p.y,len=hypot(dx,dy)||1;
    const nx=-dy/len,ny=dx/len;
    const curve=clamp(len*.22,9,cam.radius*.5);
    const bend=lane===0?(index%2?-1:1)*curve:lane*curve*1.34;
    const c={x:(p.x+q.x)*.5+nx*bend,y:(p.y+q.y)*.5+ny*bend};
    const at=t=>{
      const s=1-t;
      return {x:s*s*p.x+2*t*s*c.x+t*t*q.x,y:s*s*p.y+2*t*s*c.y+t*t*q.y,
        angle:Math.atan2(s*(c.y-p.y)+t*(q.y-c.y),s*(c.x-p.x)+t*(q.x-c.x))*180/PI};
    };
    const a=at(.5);
    const stroke=(lo,hi)=>{
      const start=at(lo),end=at(hi),m=at((lo+hi)*.5);
      return "M"+xy(start)+"Q"+xy({x:2*m.x-(start.x+end.x)*.5,y:2*m.y-(start.y+end.y)*.5})+" "+xy(end);
    };
    const trim=Math.min(.17,5/len);
    // A tapered, translucent webbing under a hairline, with quiet ends.
    const width=Math.min(6,len*.043);
    const ribbon="M"+xy(p)+"Q"+xy({x:c.x+nx*width,y:c.y+ny*width})+" "+xy(q)+
      "Q"+xy({x:c.x-nx*width,y:c.y-ny*width})+" "+xy(p)+"Z";
    return {d:stroke(trim,1-trim),ribbon,mid:a,at,stroke,len};
  }
  // A shallow, continuous wave of facets runs through the centre. Its
  // unmarked vertices are geometry only. Participant dots live in the DOM.
  function facets(time,cam,anchors=[]){
    const rows=5,cols=11,points=[],bands=["","","","",""];
    const step=cam.radius*.22;
    for(let j=0;j<rows;j++){
      for(let i=0;i<cols;i++){
        const a=i*2.399+j*1.37,t=time*.74;
        const x=(i-5+(j%2-.5)*.51)*.166+.033*sin(a+t*.75);
        const z=(j-2)*.185+.09*cos(i*1.51-j+t*.67);
        const wave=.106*sin(4.8*x+t+1.82*z)+.075*sin(5.4*z-2.8*x+t*.68)+.036*sin(a-time*.55);
        const src=[x,wave+z*.44-x*.14,z];
        const p=cam.project(src);
        p.opacity=(.46+.54*(1-Math.abs(x)))*(.64+.33*sin(a*3.1+t*.84));
        points.push(p);
      }
    }
    function join(i,j){
      const a=points[i],b=points[j];
      const len=hypot(b.x-a.x,b.y-a.y);
      if(len>step*1.97)return;
      const level=clamp(Math.round((a.opacity+b.opacity)*2.7+(1-len/step)*1.3-.48),0,4);
      bands[level]+="M"+xy(a)+"L"+xy(b);
    }
    for(let j=0;j<rows;j++){
      for(let i=0;i<cols;i++){
        const k=j*cols+i;
        if(i)join(k,k-1);
        if(j)join(k,k-cols);
        if(j&&(j%2?i<cols-1:i>0))join(k,k-cols+(j%2?1:-1));
      }
    }
    // Tie the sheet to the people. Stable anchor indices keep the
    // outer seams attached even when dragging the sphere over its pole.
    anchors.forEach((p,i)=>{
      if(i>18)return;
      const base=i===0?Math.floor(cols/2):Math.round((cols-1)*(.5+clamp(p.worldX,-1,1)*.47));
      const side=p.worldY<0?0:rows-1;
      const j=i===0?Math.floor(rows/2):side;
      for(const k of [base,base<cols/2?base+1:base-1]){
        const q=points[j*cols+k];
        bands[i===0?3:1]+="M"+xy(p)+"L"+xy(q);
      }
    });
    return bands;
  }
  function cluster(channels,event){
    const visible=new Map(),counts=new Map();
    for(const e of channels){
      const k=JSON.stringify([e.from,e.to,e.kind==="wait"]);
      const old=visible.get(k);
      counts.set(k,(counts.get(k)||0)+e.count);
      if(event&&e.from===event.from&&e.to===event.to&&e.kind===event.kind)
        visible.set(k,{...e,...event,hot:true});
      else if(!old||(!old.hot&&e.seq>old.seq))visible.set(k,e);
    }
    return [...visible].map(([k,e])=>({...e,count:counts.get(k)}));
  }
  window.SwarmGlobe=Object.freeze({points,camera,wireframe,shell,edge,facets,cluster,xy});
})();
