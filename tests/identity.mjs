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
test("large rosters wrap down the board without cutting off a bee",()=>{
  const window={SwarmProfile:{},innerHeight:560};
  const document={createElement(){return {}},head:{append(){}}};
  runInNewContext(load("comb.js"),{window,document});
  for(const count of [5,6,7,9,17,18,33,66,101]){
    for(const width of [213,235,287,319,433,450,565,704,1056,1600]){
      const g=window.SwarmComb.layout(count,width);
      assert.equal(g.centers.length,count);
      for(const [i,p] of g.centers.entries()){
        assert(p.x>=g.w/2 && p.x+g.w/2<=width);
        assert(p.y>=g.h/2 && p.y+g.h/2<=g.height);
        for(const q of g.centers.slice(0,i)){
          assert(Math.hypot(p.x-q.x,p.y-q.y)>=g.pitch-.001);
        }
      }
    }
  }
});
