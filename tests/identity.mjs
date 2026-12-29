// Verify presentation and delivery without loading any third-party artwork or services.
import {strict as assert} from "node:assert";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {test} from "node:test";

const load=file=>readFileSync(new URL("../plugins/swarm/panel/"+file,import.meta.url),"utf8");
function loadIdentity(){
  const window={},document={createElement(){return {}},head:{append(){}},addEventListener(){}};
  runInNewContext(load("team.js"),{window,document});
  return window;
}
test("worker labels are the same in the roster, cards, messages, groups and tasks",()=>{
  const {SwarmIdentity}=loadIdentity();
  const members=[{name:"coordinator"},{name:"alice",display_name:"Alice"},
    {name:"ben",display_name:"Ben"},{name:"older",display_name:"旧昵称"}];
  const posts=[{seq:1,sender:"alice",to:["ben","older"],body:"@ben 请检查原文 @alice <i>保留</i>"}];
  const team={roster:members.map(m=>({...m,display_name:"旧昵称"})),
    groups:[{name:"开发",members:["alice","ben"]}],tasks:[{owner:"alice",text:"不可修改"}]};
  const snapshot={members,posts,team};
  const copy=structuredClone(snapshot);
  const ui=SwarmIdentity.project(snapshot);
  assert.deepEqual(snapshot,copy);
  assert.equal(ui.posts[0].body,posts[0].body);
  assert.equal(ui.posts[0].sender,"Alice");assert.equal(ui.posts[0].to[0],"Ben");
  assert.deepEqual(ui.members.map(m=>m.name),["coordinator","Alice","Ben","older"]);
  assert.deepEqual(ui.team.roster.map(m=>m.name),ui.members.map(m=>m.name));
  assert.equal(ui.team.roster[1].route,"alice");
  assert.equal(ui.team.groups[0].members[1],"Ben");assert.equal(ui.team.tasks[0].owner,"Alice");
  assert.deepEqual(SwarmIdentity.project(ui),ui);
});
test("basic bees are distinct and the local panel uses the host's own sprites",()=>{
  const w=loadIdentity(),names=["coordinator","Alice","Ben","Charlie"];
  const icons=names.map(w.SwarmIdentity.beeSrc);
  assert.equal(new Set(icons).size,4);
  assert(icons.every(src=>src.startsWith("data:image/svg+xml,")));
  w.SwarmHive={beeSrc:name=>"native-"+name};
  assert.equal(w.SwarmIdentity.beeSrc("Alice"),"native-Alice");
});
test("both panel variants expose a labeled inline sidebar control",()=>{
  for(const f of ["basic.html","render.py"])assert(load(f).includes("<span>打开侧边栏</span>"));
  for(const f of ["basic.html","host.js"]){
    assert(load(f).includes("ui/request-display-mode"));assert(load(f).includes("收起侧边栏"));
  }
});
function geometry(){
  const window={};
  runInNewContext(load("globe.js"),{window});
  return window.SwarmGlobe;
}
test("one marker per person, lead remains fixed under rotation",()=>{
  const sphere=geometry();
  for(const n of [1,2,3,4,5,6,7,9,17,18,33,66,101]){
    const world=sphere.points(n);
    assert.equal(world.length,n);
    assert.equal(new Set(world.map(p=>p.join("/"))).size,n);
    for(const p of world.slice(1))assert(Math.abs(Math.hypot(...p)-1)<1e-8);
    for(const width of [213,267,319,433,565,704,1600]){
      for(const [yaw,pitch] of [[0,0],[1.22,.83],[-.27,-.4],[4.23,1.57]]){
        const cam=sphere.camera(width,334,yaw,pitch),points=world.map(cam.project);
        assert.equal(points[0].x,width/2);assert.equal(points[0].y,167);
        for(const p of points)assert(Math.hypot(p.x-cam.ox,p.y-cam.oy)<=cam.radius+.0001);
      }
    }
  }
});
test("sphere lines and animated facets are deterministic with no raster image dependency",()=>{
  const g=geometry(),cam=g.camera(277,335,0,.2),world=g.points(11);
  const points=world.map(p=>({...cam.project(p),worldX:p[0],worldY:p[1]}));
  const mesh=t=>g.facets(t,cam,points).join("");
  assert.notEqual(mesh(0),mesh(.25));assert.equal(mesh(0),mesh(0));
  assert(!/NaN|Infinity/.test(mesh(1)+g.shell(g.wireframe(),cam).join("")));
  for(let i=0;i<points.length;i++)for(let j=i+1;j<points.length;j++){
    const p=points[i],q=points[j],edge=g.edge(p,q,1,i+j,cam);
    assert.equal(edge.at(0).x,p.x);assert.equal(edge.at(1).x,q.x);
    assert.notEqual(edge.d,g.edge(q,p,1,i+j,cam).d);
    assert(!/NaN|Infinity/.test(edge.d+edge.ribbon+edge.stroke(.12,.8)));
  }
  for(const file of ["globe.js","comb.js"])assert(!/new Image|drawImage|createElement\("canvas"|fetch\(|data:image|\.png/.test(load(file)));
});

function network(){
  const window={};
  runInNewContext(load("network.js"),{window});
  return window.SwarmNetwork;
}
const roster=["coordinator","Alice","Ben","小雨"].map(name=>({name}));
const post=(seq,sender,to,kind,body="original")=>({seq,ts:seq*2000,sender,to,kind,body});
test("all directed exchanges survive aggregation, including the lead and old replies",()=>{
  const net=network();
  const posts=[post(1,"coordinator",["Alice"],"brief"),
    post(2,"Alice",["coordinator"],"done"),post(3,"Alice",["Ben","小雨","Alice","Ben"],"question")];
  for(let i=4;i<=104;i++)posts.push(post(i,"Ben",["Alice"],i%2?"blocker":"review"));
  const snapshot={posts,team:{tasks:[{id:66,owner:"小雨",seq:104,after:[]}]}};
  const copy=structuredClone(snapshot);
  const h=net.history(snapshot,roster);
  assert.deepEqual(snapshot,copy);
  assert.equal(h.frames.length,105);
  assert.equal(h.frames[0].kind,"assign");assert.equal(h.frames[1].kind,"pass");
  assert.equal(h.frames.at(-1).seq,104);
  const edges=net.links(h.frames);
  assert.equal(edges.length,6);
  assert.equal(edges.find(e=>e.kind==="review").count,51);
  assert.equal(edges.find(e=>e.kind==="block").count,50);
  assert.equal(edges.filter(e=>e.kind==="talk").length,2);
  assert.equal(net.pair("Ben","小雨"),net.pair("小雨","Ben"));
});
test("only recorded recipients count, never a stray mention, disconnected node or fabricated route",()=>{
  const net=network();
  const posts=[
    post(1,"coordinator",["Alice"],"brief","@Alice please quote @Ben and @all"),
    post(2,"Alice",[],"done","@Ben #1"),post(3,"Ben",["Ben","not_in_room"],"review"),
    post(4,"Ben",["coordinator","Alice"],"decision","@all 注意"),
    post(5,"coordinator",["all"],"decision","@all")];
  const frames=net.history({posts},roster).frames;
  assert.equal(frames.length,3);
  assert.equal(frames[0].to,"Alice");
  assert.equal(frames[2].seq,4);assert.equal(frames[2].to,"Alice");
  assert.equal(net.lines({posts:[]},roster).length,0);
});
test("waits carry no payload and dependencies are traced through the original dispatch",()=>{
  const net=network();
  const d={posts:[post(1,"coordinator",["Alice"],"brief"),post(2,"Alice",["coordinator"],"done","校对完成")],
    team:{tasks:[{id:9,owner:"Ben",after:[8],summary:"复核",predecessors:[{id:8,owner:"Alice"}]}],
    handoffs:[{source:8,target:9,from:"Alice",to:"Ben",state:"waiting"}]}};
  const waiting=net.history(d,roster);
  assert.equal(waiting.pending.length,1);assert.equal(waiting.frames.length,2);
  d.team.handoffs[0].state="delivered";d.team.handoffs[0].reply=2;
  assert.equal(net.history(d,roster).pending[0].ready,true);
  const footer="\n先读前序交付 #2。\n职责：检查。完成后用 done 向 @coordinator 回报，引用本帖 #序号并附验证结果。受阻时发 blocker。";
  d.posts.push(post(3,"coordinator",["Ben"],"contract","@Ben [团队任务 T9] 复核"+footer));
  Object.assign(d.team.tasks[0],{seq:3,after:[],sources:[2]});
  for(const state of [d,{posts:d.posts}]) {
    const verified=net.history(state,roster);
    assert.equal(verified.pending.length,0);
    assert.equal(verified.frames.length,4);
    const trail=verified.frames.at(-1);
    assert.equal(trail.source,2);assert.equal(trail.seq,3);assert.equal(trail.kind,"pass");
    assert.equal(trail.from,"Alice");assert.equal(trail.to,"Ben");assert.equal(trail.body,"校对完成");
  }
  const fake=post(4,"小雨",["Alice"],"contract","@Alice [团队任务 T8] copy"+footer);
  assert.equal(net.history({posts:[...d.posts,fake]},roster).frames.length,5);
  assert.equal(net.history({posts:d.posts.slice(2)},roster).frames.length,1);
});
test("group order is stable and repeated transfers stay on separate directional routes",()=>{
  const net=network();
  const group=[{name:"校对",members:["小雨","Ben"]}];
  const members=net.order([roster[1],roster[0],roster[2],roster[3]],group);
  assert.equal(Array.from(members,m=>m.name).join("/"),"coordinator/Ben/小雨/Alice");
  const posts=[post(1,"Alice",["Ben"],"review"),post(2,"Alice",["Ben"],"done"),post(3,"Ben",["Alice"],"question")];
  const {frames}=net.history({posts},members);
  const routes=geometry().cluster(net.links(frames),frames[0]);
  assert.equal(routes.length,2);assert.equal(routes[0].count,2);assert.equal(routes[0].seq,1);
  assert.equal(routes[1].from,"Ben");assert.equal(routes[1].to,"Alice");
});
