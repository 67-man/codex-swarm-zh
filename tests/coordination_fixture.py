"""Exercise real Codex MCP Stop and PostToolUse hooks on a local scripted provider only."""
import sys,os,shutil,threading,http.server,subprocess as sp,time,uuid,json,re
from pathlib import Path
import tempfile
if len(sys.argv)!=3 or sys.argv[2]!="--review":
 raise SystemExit("Use python tests/coordination_fixture.py <codex executable> --review in an interactive terminal.")
source=Path(__file__).resolve().parents[1]/'plugins/swarm'
temporary=tempfile.TemporaryDirectory(prefix="swarm-progress-",ignore_cleanup_errors=True)
home=Path(temporary.name)/'home'
project=home.parent/'example'
bundle=source/'server.mjs'
exe=Path(sys.argv[1]).resolve()
assert bundle.is_file() and exe.is_file()
for d in [home,project]:d.mkdir(exist_ok=True,parents=True)
api_root=home.parent/'state'
env={k:v for k,v in os.environ.items() if k.upper() in {'PATH','SYSTEMROOT','COMSPEC','PATHEXT','TMP','TEMP','LOCALAPPDATA','APPDATA','PROGRAMFILES','PROGRAMFILES(X86)'}}
env.update(HOME=str(home.parent),USERPROFILE=str(home.parent),TERM="xterm-256color",SWARM_ZH_BASIC='1',CODEX_HOME=str(home),CODEX_SWARM_HOME=str(api_root),CODEX_SWARM_CODEX_BIN=str(exe),GIT_TERMINAL_PROMPT='0')

class Stub(http.server.BaseHTTPRequestHandler):
 def log_message(self,*args):pass
 def do_GET(self):self.send_error(404)
 def do_POST(self):
  payload=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
  inputs=payload['input']
  uid=uuid.uuid4().hex;api=self.server
  def call(n,kw,ns=None):
   return dict(type="function_call",name=n,**(dict(namespace=ns) if ns else {}),id="fc"+uid,call_id="call"+uid,arguments=json.dumps(kw))
  def text(s):return dict(type="message",role="assistant",id="m"+uid,content=[dict(type="output_text",text=s)])
  vals=[i.get('output','') for i in inputs if i.get("type")=='function_call_output']
  assigned=[x for x in inputs if x.get('type')=='agent_message' and str(x.get('recipient','')).startswith('/root/')]
  if not assigned:
   assigned=[x for x in inputs if x.get('type')=='agent_message' and 'Sender: /root\\n' in json.dumps(x) and '[swarm:' in str(x)]
  if assigned:
   tickets=re.findall(r'\[swarm:([a-z0-9_]+)\]',str(assigned[-1]))
   assert tickets
   api.hits.append(tickets[-1])
   assert len(api.hits)<=3
   time.sleep(.78)
   evidence=["missing case Y","case Y corrected, needs integration","integrated coverage Y verified"][len(api.hits)-1]
   out=text("[swarm:"+tickets[-1]+"] done "+evidence)
  elif api.unrelated:out=text("ordinary response")
  else:
   api.n+=1
   n=api.n
   def tool(n,**k):return call(n,k,"mcp__swarm")
   def last():
    v=vals[-1]
    if type(v)==list:v=''.join(i.get('text','') for i in v)
    return json.loads(v[v.index('{'):])
   def wait_receipt():
    return tool('swarm_wait',since=api.head,wait_until='progress')
   def dispatch(reply,assignment):
    return tool('team_mode',action='assign',user_requested=True,room=api.room,revision=reply['coordination']['revision'],tasks=[dict(member='Talia',text=assignment,summary='按新证据接续')])
   def action():
    a=last()['native_actions'][0]
    api.trace.append(a['tool'])
    if a['tool']=='followup_task':
     assert a['arguments']['target']=='/root/'+api.hits[0]
    return call(a['tool'],a['arguments'],'collaboration')
   try:
    if api.stage=='add':
     api.stage='spawn'
     out=tool("swarm",action="add",user_requested=True,members=[dict(name="Talia",group="QA",position="复核员",brief="Only inspect the first issue, reply with evidence.",summary="初查",next_steps=[])])
    elif api.stage=='spawn':
     api.stage='sync';out=action()
    elif api.stage=='sync':
     api.stage='watch';out=tool('native_sync',room=api.room)
    elif api.stage=='followup':
     api.stage='watch';out=action()
    elif api.stage=='watch':
     time.sleep(.22)
     api.stage='delivery';out=wait_receipt()
    elif api.stage=='delivery':
     r=last()
     results=[m for m in r['messages'] if m['kind']=='done']
     if not results:
      if n>26:raise ValueError('no results')
      print('waiting',r['coordination']['stage'],flush=True)
      time.sleep(.41)
      out=wait_receipt()
     else:
      assert len(results)==1 and r['coordination']['stage']=='reassign_or_verify'
      api.head=r['head_seq']
      api.receipts.append(results[-1]['seq'])
      if len(api.receipts)<3:
       api.stage='decide'
       out=text("This individual assignment has ended. Trying to finish the overall task.")
      else:
       assert "integrated coverage Y verified" in str(results)
       api.stage='finish'
       out=tool('team_mode',action="checkpoint",room=api.room,revision=r['coordination']['revision'],expected_head_seq=api.head,outcome='complete',evidence='Verified issue Y after integration')
    elif api.stage=='decide':
     assert '仅本轮用户已授权的蜂群目标尚未核对' in str(inputs)
     api.checked=True
     r=last()
     if 'missing case Y' in str(r['messages']):out=dispatch(r,"Recheck only missing case Y and identify the next dependency.")
     elif 'case Y corrected, needs integration' in str(r['messages']):out=dispatch(r,"Now check the integrated result against case Y.")
     else:raise ValueError("missing evidence")
     api.stage='followup'
    elif api.stage=='finish':
     assert last()['coordination']['stage']=='complete'
     api.stage='complete'
     out=text("Third delivery verified, complete.")
    else:
     raise RuntimeError("extra turn")
   except Exception as err:
    print("test failure",api.stage,n,type(err).__name__,str(err)[:125],flush=True)
    api.problem=True
    out=text("test error")
  self.send_response(200)
  self.send_header("Content-Type","text/event-stream");self.end_headers()
  def ev(name,**kw):
   self.wfile.write(('event: '+name+'\ndata: '+json.dumps(dict(type=name,**kw))+'\n\n').encode())
  ev('response.created',response={'id':uid})
  for n in ('added','done'):ev('response.output_item.'+n,output_index=0,item=out)
  ev('response.completed',response={'id':uid,'status':'completed','output':[]})
api=http.server.ThreadingHTTPServer(('127.0.0.1',0),Stub)
api.unrelated=False;api.n=0;api.hits=[];api.checked=False;api.problem=False
threading.Thread(target=api.serve_forever,daemon=True).start()
cfg=home/'config.toml'
cfg.write_text(f"""model_provider = 'fixture'
model = 'gpt-6.3-astra'
check_for_update_on_startup = false
[model_providers.fixture]
name = 'Fixture'
base_url = 'http://127.0.0.1:{api.server_port}/v1'
wire_api = 'responses'
requires_openai_auth = false
[features]
apps = false
enable_mcp_apps = true
[analytics]
enabled = false
[agents]
enabled = true
[mcp_servers.swarm]
env_vars = ["CODEX_HOME","CODEX_SWARM_HOME","CODEX_SWARM_CODEX_BIN","SWARM_ZH_BASIC"]
command = '{shutil.which("node")}'
args = ['--no-warnings=ExperimentalWarning','{bundle}']
default_tools_approval_mode = "approve"
[projects.'{project}']
trust_level = 'trusted'
""",'utf8')
shutil.copyfile(source/'hooks/hooks.json',home/'hooks.json')
print("Review only the two coordinator_guard hooks in the temporary home. Use /exit after reviewing.",flush=True)
sp.run([exe,'--no-alt-screen','--sandbox','read-only'],env=env,cwd=project,timeout=420,check=True)
p=sp.Popen([exe,'app-server'],stdin=-1,stdout=-1,stderr=sp.DEVNULL,cwd=project,env=env)
guard=threading.Timer(87,p.kill);guard.start()
idx=0
def read():
 raw=p.stdout.readline()
 if not raw:raise RuntimeError('app-server ended')
 d=json.loads(raw)
 if d.get('method')=='hook/completed':
  run=d['params']['run'];api.events.append((run['eventName'],run['status']))
  print("event",run['eventName'],run['status'],flush=True)
 return d
def rpc(m,**params):
 global idx
 idx+=1
 msg=dict(jsonrpc="2.0",method=m,params=params)
 if m!='initialized':msg['id']=idx
 p.stdin.write((json.dumps(msg)+'\n').encode());p.stdin.flush()
 if 'id' not in msg:return
 while True:
  d=read()
  if d.get("id")==idx and 'method' not in d:
   if "error" in d:raise ValueError(str(d["error"])[:250])
   return d["result"]
def tool(n,**kw):
 out=rpc("mcpServer/tool/call",threadId=parent,server="swarm",tool=n,arguments=kw)
 if out.get('isError'):raise RuntimeError(out['content'][0]['text'][:220])
 return out.get('structuredContent') or json.loads(out['content'][0]['text'])
def turn():
 api.events=[]
 tid=rpc("turn/start",threadId=parent,input=[dict(type="text",text="test parent stub",text_elements=[])])['turn']['id']
 while True:
  d=read()
  if d.get('method')=='turn/completed' and d['params']['turn']['id']==tid:
   assert d['params']['turn']['status']=='completed'
   return
try:
 api.events=[]
 rpc('initialize',clientInfo={'name':'swarm_check','version':'1'},capabilities={'experimentalApi':True})
 rpc('initialized')
 h=rpc("hooks/list",cwds=[str(project)])["data"][0]
 print([(k['eventName'],k['tool'],k['trustStatus']) for k in h['hooks']],h['errors'],flush=True)
 assert len(h['hooks'])==2 and all(k['trustStatus']=='trusted' and k['tool']=='coordinator_guard' and k['server']=='swarm' for k in h['hooks'])
 parent=rpc('thread/start',cwd=str(project),sandbox='read-only',approvalPolicy='never')['thread']['id']
 r=tool('open_board',user_requested=True,worker_mode='native',team_name='Validation',title='Two stage test',model='gpt-6.3-astra',project=str(project))
 api.room=r['room']
 tool('view_state',room=api.room,mode="inline")
 api.trace=[];api.receipts=[];api.head=0;api.stage='add'
 turn()
 print("native parent path",api.stage,api.n,api.receipts,api.trace,flush=True)
 assert not api.problem and api.checked and api.stage=='complete'
 assert [e for e in api.events if e[1]=='blocked']==[('stop','blocked')]*2,api.events
 assert api.trace==['spawn_agent','followup_task','followup_task'],api.trace
 assert len(set(api.hits))==3 and all(tag.startswith(api.hits[0]) for tag in api.hits)
 after=tool('team_mode',action='status')
 assert after['worker_count']==1 and after['completed']==2 and after['coordination']['stage']=='complete'
 assert after['last_checkpoint']['outcome']=='complete' and not after['tasks']
 print('PASS single user turn, empty next_steps, one native spawn, two early answers blocked, two evidence-based followups and final checkpoint',flush=True)
 api.unrelated=True
 turn()
 assert not any(v=="blocked" for k,v in api.events) and len(api.hits)==3
 print("PASS ordinary next turn silent, no fourth dispatch")
finally:
 guard.cancel();p.stdin.close()
 try:p.wait(6)
 except:p.kill();p.wait()
 api.shutdown();api.server_close();temporary.cleanup()
