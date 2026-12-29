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
  runInNewContext(load("plane.js"),{window});
  return window.SwarmPlane;
}
test("fixed circular seating fits every member, including teams of eight",()=>{
  const plane=geometry();
  for(const count of [1,2,3,4,5,6,7,8,9,10,11,12,13,17,33,66,101]){
    for(const width of [192,213,237,267,283,291,319,375,460,565,704,1600]){
      for(const height of [215,292,350,522,710]){
        const g=plane.layout(count,width,height);
        assert.equal(g.centers.length,count);assert.equal(g.width,width);
        assert.equal(g.centers[0].x,width/2);assert.equal(g.centers[0].y,g.height/2);
        for(const [i,p] of g.centers.entries()){
          assert(p.x>=g.w/2&&p.x<=g.width-g.w/2&&p.y>=g.h/2&&p.y<=g.height-g.h/2);
          for(const q of g.centers.slice(0,i)){
            assert(Math.abs(p.x-q.x)>=g.w||Math.abs(p.y-q.y)>=g.h,"overlap "+[count,width,height]);
          }
        }
        if(count<12){
          const ds=plane.veil(g,1.6).join("");
          assert(!/NaN|Infinity/.test(ds));
          if(count>1)assert(ds.length>30);
        }
      }
    }
  }
});
test("only the optical layer moves, all fibres converge at real endpoints",()=>{
  const p=geometry(),g=p.layout(4,287,337),saved=JSON.stringify(g);
  for(let i=0;i<4;i++)for(let j=i+1;j<4;j++){
    const e=p.path(g,i,j);
    assert.notEqual(p.weave(e,1,true).bands.join(""),p.weave(e,2,true).bands.join(""));
    for(const t of [0,1.6,3.7,100]){
      for(const lane of [-1,0,1]){
        assert(p.dist(p.strand(e,t,0,lane,1),e.p)<1e-6);
        assert(p.dist(p.strand(e,t,1,lane,1),e.q)<1e-6);
      }
      for(const reverse of [true,false]){
        for(const ray of p.signal(e,t,.51,reverse))for(const pt of ray.points)assert(Number.isFinite(pt.x+pt.y));
      }
      assert.equal(p.signal(e,t,1.01,false).length,0);
    }
  }
  assert.equal(JSON.stringify(g),saved);
  assert.notEqual(p.veil(g,2).join(""),p.veil(g,3).join(""));
});
test("graph has no transport, movable camera or raster background",()=>{
  for(const file of ["comb.js","plane.js"]){
    assert(!/drawImage|createElement\("canvas"|fetch\(|data:image|\.png|\.sc-scrub|\.sc-controls|\.sc-transport|\.sc-spin|\.sc-legend|\.sc-signalbars|\.sc-time|\.sc-work\{/.test(load(file)));
  }
  assert(!/id="controls"|id="replay"|function graph\(/.test(load("basic.html")));
  assert(load("comb.js").includes("bee(m.name)"));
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
test("both directions share a fixed route and preserve original post order",()=>{
  const net=network();
  const group=[{name:"校对",members:["小雨","Ben"]}];
  const members=net.order([roster[1],roster[0],roster[2],roster[3]],group);
  assert.equal(Array.from(members,m=>m.name).join("/"),"coordinator/Ben/小雨/Alice");
  const posts=[post(1,"Alice",["Ben"],"review"),post(2,"Alice",["Ben"],"done"),post(3,"Ben",["Alice"],"question")];
  const {frames}=net.history({posts},members);
  const idx=new Map(members.map((m,i)=>[m.name,i]));
  const tracks=geometry().group(frames,[],idx);
  assert.equal(tracks.size,1);
  const events=[...tracks.values()][0].events;
  assert.equal(events.length,3);assert.equal(events[0].seq,1);
  assert.equal(events[2].from,"Ben");assert.equal(events[2].to,"Alice");
});
