"""Install into a disposable Codex home and check the bundled MCP resource. No model turns."""
import json,os,subprocess,tempfile,pathlib,threading,sys,shutil
from pathlib import Path
repo=Path(__file__).resolve().parents[1]
binary=sys.argv[1] if len(sys.argv)>1 else shutil.which('codex')
assert binary, 'Pass an absolute path to the native Codex binary'
with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
 root=Path(tmp)
 home=root/'home'
 home.mkdir()
 (home/'config.toml').write_text('[features]\napps=false\nenable_mcp_apps=true\n[agents]\nenabled=false\n',encoding='utf8')
 env={k:v for k,v in os.environ.items() if k.upper() in {'PATH','SYSTEMROOT','COMSPEC','PATHEXT','TMP','TEMP','LOCALAPPDATA','APPDATA','PROGRAMFILES','PROGRAMFILES(X86)'}}
 env.update(CODEX_HOME=str(home),CODEX_SWARM_HOME=str(root/'state'),USERPROFILE=str(root),HOME=str(root),GIT_TERMINAL_PROMPT='0',GCM_INTERACTIVE='never')
 def cli(*args):
  r=subprocess.run([binary,*args],cwd=root,env=env,capture_output=True,timeout=55)
  if r.returncode:raise RuntimeError(r.stderr.decode(errors='replace')[:400])
  return r.stdout.decode('utf8',errors='replace')
 source=sys.argv[2] if len(sys.argv)>2 else str(repo)
 cli("plugin","marketplace","add",source)
 cli("plugin","add","swarm@swarm-zh")
 print("Isolated installation OK")
 info=cli("mcp","get","swarm")
 assert 'enabled: true' in info
 print("MCP declaration OK")
 p=subprocess.Popen([binary,'app-server'],stdin=-1,stdout=-1,stderr=subprocess.DEVNULL,env=env,cwd=root)
 timer=threading.Timer(40,p.kill);timer.start()
 def request(index,method,**params):
  msg=dict(jsonrpc="2.0",method=method,params=params)
  if index:msg["id"]=index
  p.stdin.write((json.dumps(msg)+"\n").encode());p.stdin.flush()
  if not index:return
  for line in p.stdout:
   out=json.loads(line)
   if out.get('id')==index:
    if 'error' in out:raise RuntimeError(str(out['error'])[:400])
    return out['result']
  raise RuntimeError("Timeout: "+method)
 try:
  request(1,"initialize",clientInfo={"name":"swarm_zh_local_check","version":"1"},capabilities={"experimentalApi":True})
  request(0,"initialized")
  sk=request(2,"skills/list",cwds=[tmp],forceReload=True)['data']
  matches=[s["name"] for group in sk for s in group["skills"] if "swarm" in s["name"] and s["enabled"]]
  assert matches,'No enabled Swarm skill'
  print("Skill:",matches)
  status=request(3,"mcpServerStatus/list",serverName="swarm")['data']
  assert status and {'open_board','panel_status','finish_swarm','post_message','swarm_wait'}.issubset(status[0]['tools']),'Missing current swarm tools'
  print("Swarm enabled with built-in agent tools disabled")
  target=status[0]['tools']['open_board']['_meta']['ui']['resourceUri']
  data=request(4,'mcpServer/resource/read',server='swarm',uri=target)
  text=data['contents'][0]['text']
  assert 'ui/initialize' in text and '消息板' in text
  print("MCP app resource OK",len(text.encode('utf8')))
  thread=request(5,'thread/start',cwd=tmp,ephemeral=True,sandbox="read-only")['thread']['id']
  result=request(6,'mcpServer/tool/call',threadId=thread,server="swarm",tool="open_board",arguments={"project":tmp,"title":"自检","model":"test"})
  assert result["structuredContent"]["title"]=="自检"
  print("open_board OK. No worker or model turn started.")
 finally:
  timer.cancel();p.stdin.close()
  try:p.wait(5)
  except subprocess.TimeoutExpired:p.kill();p.wait()
