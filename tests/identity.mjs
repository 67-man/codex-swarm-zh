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
test("upright orbit keeps the lead in the middle and avoids collisions throughout rotation",()=>{
  const plane=geometry();
  for(const count of [1,2,3,4,5,6,7,8,9,10,11,12,13,17,33,66,101]){
    for(const width of [192,213,237,267,283,291,319,375,460,565,704,1600]){
      for(const height of [215,350,710]){
        const packs=Array.from({length:count},(_,i)=>({name:"",rows:[i]}));
        const box=plane.layout(packs,width,height);
        for(let a=0;a<12;a++){
          const g=plane.project(box,a*Math.PI/6,a%2?.53:-.53);
          assert.equal(g.centers.length,count);assert.equal(g.width,width);
          assert.equal(g.centers[0].x,width/2);assert.equal(g.centers[0].y,g.height/2);
          for(const [i,p] of g.centers.entries()){
            assert(p.x>=g.w/2&&p.x<=g.width-g.w/2&&p.y>=g.h/2&&p.y<=g.height-g.h/2);
            for(const q of g.centers.slice(0,i)){
              assert(Math.abs(p.x-q.x)>=g.w||Math.abs(p.y-q.y)>=g.h,"overlap "+[count,width,height]);
            }
          }
        }
      }
    }
  }
});
test("both ends of the real route, hit area and light stay together after a turn",()=>{
  const p=geometry(),packs=[{name:"",rows:[0]},{name:"A",rows:[1,2]},{name:"B",rows:[3,4]}];
  for(const width of [291,437]){
    const b=p.layout(packs,width,338);
    assert.equal(b.height,338,"ordinary grouped layout needs no vertical scroll");
    for(let alpha=0;alpha<360;alpha+=9){
      const g=p.project(b,alpha*Math.PI/180);
      for(let i=0;i<5;i++)for(let j=i+1;j<5;j++){
        const e=p.path(g,i,j);
        assert(e.len>=15);
        for(let k=0;k<=30;k++){
          const a=p.at(e,k/30);
          assert(a.x>=0&&a.x<=g.width&&a.y>=0&&a.y<=g.height);
          assert(!g.obstacles.some(m=>Math.abs(m.x-a.x)<m.w*m.scale/2-.1&&Math.abs(m.y-a.y)<m.h*m.scale/2-.1));
        }
        for(const reverse of [true,false]){
          const arrow=p.arrow(e,reverse);
          assert(!/NaN|Infinity/.test(arrow));assert(arrow.length>8);
          assert(p.dist(p.signal(e,0,reverse).p,reverse?e.q:e.p)<1e-5);
          assert(p.dist(p.signal(e,.99999,reverse).p,reverse?e.p:e.q)<1e-4);
          assert.equal(p.signal(e,1,reverse),null);
        }
      }
    }
  }
});
test("graph has no transport, automatic spin, fake web or raster background",()=>{
  for(const file of ["comb.js","plane.js"]){
    assert(!/drawImage|createElement\("canvas"|fetch\(|data:image|\.png|\.sc-scrub|\.sc-controls|\.sc-transport|\.sc-spin|\.sc-legend|\.sc-signalbars|\.sc-time|\.sc-work\{|sc-web|sc-field|sc-fibre|veil\(|weave\(/.test(load(file)));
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
    assert.equal(verified.frames.length,3);
    const trail=verified.frames.at(-1);
    assert.equal(trail.sources[0],2);assert.equal(trail.seq,3);assert.equal(trail.kind,"assign");
    assert.equal(trail.from,"coordinator");assert.equal(trail.to,"Ben");assert.equal(trail.body,d.posts[2].body);
  }
  const fake=post(4,"小雨",["Alice"],"contract","@Alice [团队任务 T8] copy"+footer);
  assert.equal(net.history({posts:[...d.posts,fake]},roster).frames.length,4);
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
  const tracks=net.traffic(frames,idx);
  assert.equal(tracks.size,1);
  const events=[...tracks.values()][0].events;
  assert.equal(events.length,3);assert.equal(events[0].seq,1);
  assert.equal(events[2].from,"Ben");assert.equal(events[2].to,"Alice");
});

test("real targets, no broadcast fan-out and no synthetic links on a dependency",()=>{
  const net=network();
  const posts=[{...post(1,"Alice",["coordinator","Ben","小雨"],"decision"),broadcast:true,direct:[]},
    {...post(2,"Alice",["Ben","coordinator","小雨"],"question"),direct:["Ben","Ben"]},
    {...post(3,"coordinator",["Alice","Ben"],"message"),direct:[]},
    post(4,"Ben",[],"message","@Alice @all")];
  const groups=[{name:"部门一",members:["Alice","Ben"]},{name:"部门二",members:["小雨"]}];
  const view=net.scene(roster,groups),d={posts,team:{handoffs:[{state:"waiting",from:"Ben",to:"小雨"}]}};
  const h=net.history(d,roster);
  assert.equal(h.frames.length,1);assert.equal(h.pending.length,1);
  assert.equal(h.frames[0].seq,2);
  assert.equal(net.traffic(h.frames,view.index).size,1);
  assert.equal(net.traffic([],view.index).size,0);
});
test("overview routes every post once, drill-down includes shared people in every group",()=>{
  const net=network(),people=["coordinator","A","B","小雨","X","Y","Z"].map(name=>({name}));
  const groups=[{name:"前端",members:["A","B","小雨"]},{name:"后台",members:["小雨","X","Y","Z"]},
    {name:"联调",members:["A","小雨"]}];
  const view=net.scene(people,groups);
  assert.deepEqual(Array.from(view.packs,p=>p.all.length),[1,3,4,2]);
  const posts=[post(1,"A",["X"],"question"),post(2,"X",["小雨"],"review"),post(3,"小雨",["A"],"done")];
  const h=net.history({posts},people);
  const traffic=net.traffic(h.frames,view.index);
  assert.equal(traffic.size,1);assert.equal([...traffic.values()][0].events.length,2);
  const focus=net.scene(people,groups,"联调");
  assert.deepEqual([...focus.index.keys()],["coordinator","A","小雨"]);
  const internal=net.traffic(h.frames,focus.index);
  assert.equal(internal.size,1);assert.equal([...internal.values()][0].events[0].seq,3);
});
test("group filter is shared, scoped to a room, and handles broadcasts, edits and removal",()=>{
  const window={},document={dispatchEvent(){}};
  runInNewContext(load("scope.js"),{window,document,Event});
  const s=window.SwarmScope;
  const d={room:"first",team:{roster,groups:[{name:"甲",members:["Alice","小雨"]},{name:"乙",members:["Ben","小雨"]}]}};
  s.sync(d);s.choose("乙");
  assert(s.allows("Ben")&&!s.allows("Alice"));
  assert.equal(s.labels("小雨").length,2);
  assert(s.matches("coordinator",["all"]));assert(s.matches("Alice",["小雨"]));
  assert(!s.matches("Alice",["coordinator"]));
  s.sync({...d,room:"second"});assert.equal(s.name,"");
  s.choose("乙");d.team.groups.pop();s.sync(d);
  assert.equal(s.name,"");assert(s.allows("Alice"));
});

test("cached messages keep their original sender and recipient after a name is reused",()=>{
  const {SwarmIdentity}=loadIdentity(),net=network();
  const first=[{instance_id:"coordinator#1",name:"coordinator"},{instance_id:"alice#1",name:"alice",handle:"小雨"}];
  const state=SwarmIdentity.project({members:first,posts:[
    {seq:1,sender_id:"coordinator#1",target_ids:["alice#1"],direct_ids:["alice#1"],kind:"brief"},
    {seq:2,sender_id:"alice#1",target_ids:["coordinator#1"],direct_ids:["coordinator#1"],kind:"done"}]});
  assert.equal(net.history(state,state.members).frames.length,2);
  const second=SwarmIdentity.project({members:[first[0],{name:"alice#1",instance_id:"alice#1",status:"retired"},
    {name:"alice",instance_id:"alice#2",handle:"小雨"}],posts:state.posts});
  assert.equal(second.posts.length,2);assert.equal(second.posts[1].sender,"alice#1");
  assert.equal(net.history(second,second.members.filter(m=>m.status!=="retired")).frames.length,0);
});

test("idle silver highlights move continuously on existing links with fixed, clipped endpoints",()=>{
  const p=geometry(),net=network();
  const selected=net.scene(roster.slice(0,3),[{name:"交互",members:["Alice"]},{name:"协作",members:["Ben"]}]);
  for(const [width,height] of [[291,338],[437,405],[255,285]]){
    const layout=p.layout(selected.packs,width,height);
    for(const angle of [-1.9,0,.4,1.02,2.41]){
      const graph=p.project(layout,angle);
      const snapshot=JSON.stringify(graph.centers);
      for(const [a,b] of [[0,1],[0,2],[1,2]]){
        const edge=p.path(graph,a,b),wave=p.filament(edge,graph);
        assert(wave.len>0&&wave.period>1);
        assert.equal(wave.points[0].radius,0);assert.equal(wave.points.at(-1).radius,0);
        for(const reverse of [false,true]){
          const paints=Array.from({length:12},(_,k)=>p.current(wave,k/8,reverse,.4));
          assert.equal(new Set(paints.map(f=>f.shine)).size,12);
          for(const {strands,shine} of paints){
            assert(!/Infinity|NaN/.test(shine));
            assert.equal(strands.length,3);
            for(const strand of strands){
              const points=strand.slice(1).split("L").map(point=>point.split(" ").map(Number));
              for(let j=0;j<points.length;j++){
                const [x,y]=points[j],axis=wave.points[j];
                assert(Math.hypot(x-axis.x,y-axis.y)<axis.radius+.02);
                assert(x>=0&&x<=width&&y>=0&&y<=graph.height);
              }
            }
          }
        }
      }
      assert.equal(JSON.stringify(graph.centers),snapshot);
    }
  }
});
test("a one pixel resize does not reverse the arc between opposing department cards",()=>{
  const p=geometry();
  const packs=[{name:"",rows:[0]},{name:"甲",compact:true,rows:[1]},{name:"乙",compact:true,rows:[2]}];
  for(const [w,h] of [[291,338],[437,405],[437,409]]){
    for(let a=0;a<360;a+=5){
      const middle=n=>p.at(p.path(p.project(p.layout(packs,w+n,h+n),a*Math.PI/180),1,2),.5);
      assert(p.dist(middle(0),middle(1))<3,"arc changed sides at "+a);
    }
  }
});

test("short names keep the hit area without cutting the link at the old button boundary",()=>{
  const p=geometry(),packs=Array.from({length:7},(_,i)=>({name:"",rows:[i]}));
  const b=p.layout(packs,291,338);
  const compact={...b,ink:packs.map((_,i)=>({w:i===0?55:49,h:17}))};
  let shortest=Infinity,previous=Infinity,total=0,prior=0;
  for(let angle=0;angle<360;angle+=3){
    const theta=angle*Math.PI/180;
    const g=p.project(compact,theta),old=p.project(b,theta);
    for(const [i,o] of g.centers.entries()){
      assert.equal(o.x,old.centers[i].x);assert.equal(o.y,old.centers[i].y);
      assert(o.w<o.hitW&&o.h<o.hitH);
      if(!i)continue;
      const length=p.filament(p.path(g,0,i),g).len;
      const before=p.filament(p.path(old,0,i),old).len;
      shortest=Math.min(shortest,length);previous=Math.min(previous,before);
      total+=length;prior+=before;
    }
  }
  assert(shortest>previous*1.35);
  assert(total>prior*1.05);
});

test("department colours stay attached to surviving groups and never generate edges",()=>{
  const window={},document={dispatchEvent(){}};
  runInNewContext(load("scope.js"),{window,document,Event});
  const scope=window.SwarmScope,net=network();
  const groups=[{name:"交互设计",members:["Alice","Ben"]},{name:"评审",members:["Ben","小雨"]}];
  const sync=g=>scope.sync({room:"pilot",team:{roster,groups:g,group_label:"部门"}});
  sync(groups);
  const a=scope.tone(groups[0].name),b=scope.tone(groups[1].name);
  assert.notEqual(a,b);assert.equal(scope.term,"部门");
  const pair=(from,to)=>net.relation({from,to},scope.labels);
  assert.equal(pair("coordinator","Ben").kind,"lead");
  assert.equal(pair("Alice","Ben").kind,"within");
  assert.equal(pair("Ben","小雨").kind,"within");
  assert.equal(pair("Alice","小雨").detail,"跨组 · 交互设计 → 评审");
  assert.equal(pair("小雨","Alice").detail,"跨组 · 评审 → 交互设计");
  assert.equal(net.traffic([],net.scene(roster,groups).index).size,0);
  sync([groups[1],{name:"复查",members:["Alice"]}]);
  assert.equal(scope.tone("评审"),b);
  assert.notEqual(scope.tone("复查"),b);
  assert.equal(pair("外部","小雨").kind,"direct");
});
test("a small three-person department shows each individual and preserves internal traffic",()=>{
  const net=network(),members=[...roster,{name:"Rin"}];
  const view=net.scene(members,[{name:"接口",members:["Alice","Ben","小雨"]},{name:"交付",members:["Rin"]}]);
  assert.equal(view.faces.length,5);
  assert.equal(view.packs[1].compact,false);
  assert.equal(net.traffic([{from:"Ben",to:"小雨"},{from:"小雨",to:"Rin"}],view.index).size,2);
});

test("departments keep a single person per identity across status changes, with cross-team access",()=>{
  const {sections}=loadIdentity().SwarmIdentity;
  const groups=[{name:"设计交付",members:["Alice","Ben"]},{name:"用户体验",members:["Ben","小雨"]}];
  const spec=(people,focus)=>JSON.parse(JSON.stringify(sections(people,groups,focus).map(([g,v])=>[g,v.map(x=>x.name)])));
  const rows=[...roster,{name:"Dawn"},{name:"Old",status:"retired"}];
  const usual=[["设计交付",["Alice","Ben"]],["用户体验",["小雨"]],["未分组",["Dawn"]]];
  assert.deepEqual(spec(rows),usual);
  assert.deepEqual(spec(rows.map((v,i)=>({...v,state:i%2?"standby":"working",position:"Editor",last_post_seq:9-i}))),usual);
  assert.deepEqual(spec(rows,"用户体验"),[["用户体验",["Ben","小雨"]]]);
  assert.deepEqual(spec(rows,"设计交付"),[["设计交付",["Alice","Ben"]]]);
  assert.deepEqual(spec([{name:"coordinator"}]),[]);
});
