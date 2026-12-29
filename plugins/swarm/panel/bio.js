(() => {
  'use strict';
  const turn = Math.PI * 2;
  const polar = (p, a, r) => ({ x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r });
  function at({ p, c, q }, t) {
    const s = 1 - t;
    return { x: s*s*p.x + 2*s*t*c.x + t*t*q.x, y: s*s*p.y + 2*s*t*c.y + t*t*q.y };
  }
  function tissue(canvas, g, tones, paths) {
    const ctx = canvas.getContext('2d');
    const cells = g.centers;
    let seed = 921351;
    const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    function lens(o, rx, ry, angle, fill) {
      ctx.beginPath();
      ctx.ellipse(o.x, o.y, rx, ry, angle, 0, turn);
      ctx.fillStyle = fill;
      ctx.fill();
    }
    function wash(o, r, colors) {
      const grad = ctx.createRadialGradient(o.x-r*.23, o.y-r*.26, 0, o.x, o.y, r);
      colors.forEach((v, i) => grad.addColorStop(i/(colors.length-1), v));
      return grad;
    }
    function line(p, c, q, width, color) {
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.quadraticCurveTo(c.x, c.y, q.x, q.y);
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.stroke();
    }
    // Each branch has a broad cytoplasmic root, a tapering shaft and a fine fork.
    function branch(o, a, len, w, depth, tint) {
      const drift = (rand()-.5)*.95;
      const c = polar(o, a, len*.48);
      const q = polar(o, a+drift*.55, len);
      const l = polar(o, a+Math.PI/2, w), r = polar(o, a-Math.PI/2, w);
      const tip = polar(q, a+drift+Math.PI/2, w*.23);
      ctx.beginPath();
      ctx.moveTo(l.x, l.y);
      ctx.quadraticCurveTo(c.x, c.y, tip.x, tip.y);
      ctx.lineTo(2*q.x-tip.x, 2*q.y-tip.y);
      ctx.quadraticCurveTo(c.x, c.y, r.x, r.y);
      ctx.fillStyle = tint(.56);
      ctx.fill();
      line(o, c, q, Math.max(.48,w*.43), tint(.72));
      if (depth) {
        const d = rand()>.5 ? 1 : -1;
        branch(q, a+drift-d*.2, len*(.64+rand()*.29), w*.39, depth-1, tint);
        branch(at({p:o,c,q}, .68+rand()*.27), a+drift+d*(.48+rand()*.72), len*(.44+rand()*.33), w*.29, depth-1, tint);
      } else {
        lens(q, Math.max(.85,w*1.6), Math.max(.55,w), a+drift, tint(.72));
      }
    }
    canvas.width = g.width*2;
    canvas.height = g.height*2;
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.lineCap = 'round';
    ctx.fillStyle = '#060d19';
    ctx.fillRect(0, 0, g.width, g.height);
    const unit = Math.max(8, Math.min(21, Math.min(g.width,g.height)*.036));
    const pigments = cells.map((_,i) => {
      const n = parseInt((tones[i] || '#6be1d0').slice(1),16);
      return alpha => 'rgba(' + [n>>16, n>>8&255, n&255, alpha].join(',') + ')';
    });
    const radii = cells.map((o,i) => {
      const gap = Math.min(...cells.map(p => p===o ? Infinity : Math.hypot(p.x-o.x,p.y-o.y)));
      return Math.min(unit*(i ? 1 : 1.42), gap*.23);
    });
    cells.forEach((o,i) => {
      const r = radii[i], tint = pigments[i];
      lens(o, r*4, r*4, 0, wash(o, r*4, [tint(.22),tint(.065),tint(0)]));
    });
    // Subdivide the same quadratic used by the moving signal, retaining its tangent.
    paths.forEach(({p,c,q}) => {
      const curve = {p,c,q};
      const length = Math.hypot(q.x-p.x,q.y-p.y);
      const tint = pigments[Math.max(0,cells.indexOf(q))];
      const w = Math.min(unit*.27, length*.035);
      line(p,c,q,w*1.6,'#071420');
      line(p,c,q,w*.67,tint(.75));
      const count = Math.max(2,Math.floor(length/(unit*1.42)));
      for(let j=1;j<count-1;j++){
        const t = (j+.1)/count, dt = .76/count;
        const u = at(curve,t), v = at(curve,t+dt);
        const b = {x:u.x+dt*((1-t)*(c.x-p.x)+t*(q.x-c.x)), y:u.y+dt*((1-t)*(c.y-p.y)+t*(q.y-c.y))};
        line(u,b,v,w*1.63,tint(.42));
        line(u,b,v,w*1.18,'#102c40');
        line(u,b,v,w*.85,tint(.54));
        line(u,b,v,w*.26,'#d4faff9c');
      }
    });
    cells.forEach((o,i) => {
      const r = radii[i], tint = pigments[i], arms = i ? 7 : 10;
      const phase = rand()*turn;
      for(let j=0;j<arms;j++){
        const a = phase + (j+rand()*.5)*turn/arms;
        branch(polar(o,a,r*.62), a, r*(.82+rand()*.97), r*(.16+rand()*.11), 2, tint);
      }
      // A scalloped membrane joins the processes and surrounds an eccentric nucleus.
      const shell = Array.from({length:16},(_,k)=>polar(o,k*turn/16,r*(.87+rand()*.32)));
      const mid = (a,b) => [(a.x+b.x)/2,(a.y+b.y)/2];
      ctx.beginPath();
      ctx.moveTo(...mid(shell[15],shell[0]));
      shell.forEach((p,k)=>ctx.quadraticCurveTo(p.x,p.y,...mid(p,shell[(k+1)%16])));
      ctx.closePath();
      ctx.fillStyle = wash(o,r*1.16,['#dbfcff',tint(.97),tint(.69),'#17374b']);
      ctx.fill();
      ctx.strokeStyle = tint(.92);
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.save();
      ctx.clip();
      for(let j=0;j<38;j++){
        const a = rand()*turn;
        lens(polar(o,a,r*(.5+rand()*.53)),r*(.04+rand()*.12),r*.031,a+1.41,j%3 ? '#04223852' : '#eaffff77');
      }
      const nucleus = {x:o.x-r*.09,y:o.y-r*.04};
      lens(nucleus,r*.51,r*.45,phase,wash(nucleus,r*.53,[tint(1),'#173851','#051626',tint(.9)]));
      lens(polar(nucleus,2.4,r*.13),r*.16,r*.135,phase,'#040f20cf');
      lens(polar(nucleus,4,r*.3),r*.11,r*.05,-.5,'#deffff99');
      ctx.restore();
    });
  }
  window.SwarmBiology = Object.freeze({tissue});
})();
