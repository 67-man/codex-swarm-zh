// Depth-projected fibre bundles. Stationary anatomy carries no traffic.
// An event runs the same recorded path in all three renderers.
(() => {
  "use strict";
  const hub="#ffc481",palette=["#48e0fc","#ba9eff","#4cf5c5","#ff95b8","#93adff","#8fef9e","#ff996f"];
  const TAU=Math.PI*2,cos=Math.cos,sin=Math.sin,sqrt=Math.sqrt;
  const mix=(a,b,k)=>a+(b-a)*k;
  const rgb=c=>[parseInt(c.slice(1,3),16),parseInt(c.slice(3,5),16),parseInt(c.slice(5,7),16)];
  const alpha=(c,a)=>"rgba("+c.join(",")+","+a+")";
  function tissue(canvas,g,tones,paths){
    const {width:w,height:h,cx,cy,centers:cells}=g;
    const dpr=Math.min(2.5,Math.max(1.7,window.devicePixelRatio||1),4800/Math.max(w,h),sqrt(6500000/w/h));
    canvas.width=Math.ceil(w*dpr);canvas.height=Math.ceil(h*dpr);
    const ctx=canvas.getContext("2d");if(!ctx)return;
    ctx.setTransform(dpr,0,0,dpr,0,0);
    let state=95834057;
    const rand=()=>{state=(Math.imul(1664525,state)+1013904223)>>>0;return state/4294967296};
    const between=(a,b)=>mix(a,b,rand());
    const colors=tones.map(rgb);
    const light=(x,y,r,c,a)=>{
      const v=ctx.createRadialGradient(x,y,0,x,y,r);
      v.addColorStop(0,alpha(c,a));v.addColorStop(.21,alpha(c,a*.52));
      v.addColorStop(.56,alpha(c,a*.14));v.addColorStop(1,alpha(c,0));
      ctx.fillStyle=v;ctx.fillRect(x-r,y-r,r*2,r*2);
    };
    function spark(x,y,r,c,opacity){
      // A point must not clear an in-progress fibre path.
      ctx.fillStyle=alpha(c,opacity);ctx.fillRect(x-r,y-r,2*r,2*r);
    }
    ctx.globalCompositeOperation="lighter";
    const unit=Math.min(1.36,Math.max(.27,g.size/79)),count=cells.length;
    const cool=[59,146,249],deep=[55,95,217],warm=[248,147,54],white=[232,249,255];
    light(cx*.56,cy*.61,h*.86,[12,60,107],.32);
    light(cx*1.46,cy*1.5,w*.53,[49,33,96],.34);
    const glass=ctx.createLinearGradient(0,0,w,h);
    glass.addColorStop(0,"#060d1610");glass.addColorStop(.62,"#04091108");glass.addColorStop(1,"#19183411");
    ctx.fillStyle=glass;ctx.fillRect(0,0,w,h);
    // Far-field caustics span the whole instrument, including an empty room.
    function field(top){
      const color=top?deep:cool;
      for(let k=0;k<72;k++){
        const offset=between(-.88,.88),phi=between(-.25,.25);
        ctx.beginPath();
        for(let t=0;t<=1.001;t+=.0125){
          const amp=sin(t*4.2+(top?.4:2.3)+phi);
          const y=h*((top?.11:.91)+amp*.12+offset*.09*cos(t*5.2+phi));
          const x=w*t;
          if(t===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);
          if(rand()<.055)spark(x,y,between(.18,.86),color,between(.1,.4));
        }
        ctx.lineWidth=.44;ctx.strokeStyle=alpha(color,between(.006,.018));ctx.stroke();
      }
    }
    field(true);field(false);
    for(let i=0;i<Math.min(2400,w*h/115);i++){
      const x=rand()*w,y=rand()*h,r=rand()**4;
      spark(x,y,.15+r*.65,cool,.05+r*.34);
      if(r>.97)light(x,y,4.4,cool,.17);
    }
    // Each route has a rotating elliptical cross-section. Project each
    // strand in perspective and shade its near and far sides separately.
    function bundle(path,idx){
      const {p,c,q}=path;
      const from=colors[cells.indexOf(p)],to=colors[cells.indexOf(q)];
      const a=Math.hypot(p.x-q.x,p.y-q.y);
      const phase=idx*2.399963;
      const rad=Math.min(a*.128,17*unit)*(p.ring===0?1.09:.78);
      const strands=Math.max(7,Math.min(146,Math.floor(1300/paths.length)));
      const core=p.ring===0;
      const gradient=ctx.createLinearGradient(p.x,p.y,q.x,q.y);
      gradient.addColorStop(0,alpha(from,.88));gradient.addColorStop(.49,alpha(core?cool:deep,.73));gradient.addColorStop(1,alpha(to,.87));
      ctx.strokeStyle=gradient;
      const steps=Math.min(114,Math.max(39,Math.floor(a*.36)));
      const axis=Array.from({length:steps+1},(_,j)=>{
        const t=j/steps,l=1-t;
        const x=l*l*p.x+2*t*l*c.x+t*t*q.x,y=l*l*p.y+2*t*l*c.y+t*t*q.y;
        const angle=Math.atan2(l*(c.y-p.y)+t*(q.y-c.y),l*(c.x-p.x)+t*(q.x-c.x));
        return {x,y,dx:-sin(angle),dy:cos(angle),t,env:sin(t*Math.PI)**.69,
          twist:phase+t*Math.PI*(1.42+.75*sin(phase))+.4*sin(5*t+phase)};
      });
      for(let k=0;k<strands;k++){
        const f=rand()-.5,r=rad*sqrt(rand()),theta=between(-.47,.47)+Math.PI*(k%3)*2/3;
        ctx.beginPath();
        for(let j=0;j<=steps;j++){
          const {x,y,dx,dy,t,env,twist}=axis[j];
          const thetaT=theta+twist+f*sin(t*5.8);
          const lateral=r*cos(thetaT)*env,depth=r*sin(thetaT)*env,scale=420/(420-depth);
          const px=cx+(x+dx*lateral-cx)*scale;
          const py=cy+(y+dy*lateral-cy)*scale;
          if(!j)ctx.moveTo(px,py);else ctx.lineTo(px,py);
          if(rand()<.029){
            ctx.globalAlpha=1;
            const size=between(.13,.69)*(1+depth*.019);
            spark(px,py,size,t>.55?to:from,between(.14,.69));
          }
        }
        ctx.lineWidth=between(.23,.7)*Math.min(1.15,unit);
        ctx.globalAlpha=Math.min(.27,(core?5.9:4.9)/strands)*(.32+rand()*.96);
        ctx.stroke();
      }
      ctx.globalAlpha=1;
    }
    paths.forEach(bundle);
    // Twisted annuli, point clouds and a shaded nucleus, all projected in
    // a local 3D frame. The central node stays at the common focal point.
    cells.forEach((p,i)=>{
      const c=colors[i],lead=i===0;
      const radius=unit*(lead?24.5:15.2)*(count===1?2:1);
      const rotation=i*2.39996-.36,rx=cos(rotation),ry=sin(rotation);
      const tints=lead?warm:c;
      const opacity=count>18?.52:1;
      light(p.x,p.y,radius*3.9,tints,.21*opacity);
      light(p.x,p.y,radius*1.92,c,.18*opacity);
      ctx.globalCompositeOperation="source-over";
      const bg=ctx.createRadialGradient(p.x,p.y,0,p.x,p.y,radius*1.4);
      bg.addColorStop(0,"#050814");bg.addColorStop(.56,"#040c17f0");bg.addColorStop(1,"#05091600");
      ctx.fillStyle=bg;ctx.fillRect(p.x-radius*1.5,p.y-radius*1.5,radius*3,radius*3);
      ctx.globalCompositeOperation="lighter";
      const n=lead?55:count>16?10:28;
      for(let k=0;k<n;k++){
        const offset=(k/n-.5)*2;
        const tilt=offset*1.3,ct=cos(tilt),st=sin(tilt);
        const drift=between(-.1,.1),size=1.12+drift+offset*.2;
        ctx.beginPath();
        for(let step=0;step<=96;step++){
          const t=TAU*step/96;
          const bump=sin(3*t+rotation+offset*1.1)*.19;
          const u=(size+bump)*cos(t);
          const v=(.74+dpr*.012+bump)*sin(t);
          const y=v*ct-st*(.32*sin(2*t+offset)+drift);
          const z=v*st+ct*.45*cos(2*t+offset);
          const sc=radius*3.9/(4.4-z);
          const x1=p.x+(rx*u-ry*y)*sc,y1=p.y+(ry*u+rx*y)*sc;
          if(step===0)ctx.moveTo(x1,y1);else ctx.lineTo(x1,y1);
          if(rand()<.19)spark(x1,y1,(.21+rand()*.59)*unit,c,between(.22,.85)*opacity);
        }
        ctx.lineWidth=between(.31,.82);ctx.strokeStyle=alpha(tints,between(.034,.16)*opacity);ctx.stroke();
      }
      for(let j=0;j<(lead?400:148)*opacity;j++){
        const a=rand()*TAU,r=radius*(.61+rand()**1.3*1.18);
        const px=p.x+cos(a)*r,py=p.y+sin(a)*r*.83;
        spark(px,py,between(.08,.82)*unit,c,between(.14,.89));
      }
      light(p.x,p.y,radius*.94,c,.63);
      light(p.x,p.y,radius*.64,tints,.59);
      light(p.x,p.y,radius*.25,white,.89);
      spark(p.x,p.y,radius*.074,white,.87);
    });
  }
  window.SwarmSynapse=Object.freeze({tissue,hub,palette});
})();
