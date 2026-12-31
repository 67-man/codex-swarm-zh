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
 source=str(Path(sys.argv[2]).resolve()) if len(sys.argv)>2 else str(repo)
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
  hooks=request(14,'hooks/list',threadId=thread)
  assert 'team_context' not in json.dumps(hooks), 'Unexpected UserPromptSubmit hook'
  print("PASS no implicit prompt hook")
  current=next(s for group in sk for s in group["skills"] if s["name"] in matches)
  description_path=Path(current["path"])
  skill_dir=description_path.parent if description_path.is_file() else description_path
  assert (skill_dir/"references/academic.md").is_file()
  script=skill_dir/"scripts/academic.mjs"
  assert script.is_file()
  rows=json.loads(subprocess.check_output(['node',str(script),'--tracks'],cwd=root,env=env,timeout=10))
  assert len(rows)==12 and rows[3]["id"]=="evidence"
  print("PASS packaged academic guide and local tool, twelve tracks")
  guards=[h for layer in hooks["data"] for h in layer["hooks"] if h.get("server")=="swarm" and h.get("tool")=="coordinator_guard"]
  assert sorted(h["eventName"] for h in guards)==["postToolUse","stop"],[(h.get("tool"),h.get('eventName')) for layer in hooks["data"] for h in layer["hooks"]]
  print("PASS marketplace exposes only the two coordinator guard events for Swarm")
  result=request(6,'mcpServer/tool/call',threadId=thread,server="swarm",tool="open_board",arguments={"project":tmp,"title":"自检","model":"test","team_name":"Probe","user_requested":True})
  assert result["structuredContent"]["title"]=="自检" and result['structuredContent']['team']['enabled']
  assert '打开侧边栏' in text and 'SwarmIdentity' in text
  assert {"team_mode","team_board","set_worker_mode","native_sync"}.issubset(status[0]["tools"])
  assert "原生子智能体" in text and "独立线程" in text and "set_worker_mode" in text
  placer=status[0]["tools"]["team_board"]["_meta"]
  assert {"type":"thread"} in placer["openai/ui"]["entrypoints"]
  resource=request(7,'mcpServer/resource/read',server='swarm',uri=placer["ui"]["resourceUri"])["contents"][0]
  assert all(x in resource['text'] for x in ("SwarmTeam","SwarmScope","SwarmGroups","SwarmComb","sc-group","sc-pulse","移出团队"))
  assert {"checkpoint","remove"}.issubset(status[0]["tools"]["team_mode"]["inputSchema"]["properties"]["action"]["enum"])
  assert "progress" in status[0]["tools"]["swarm_wait"]["inputSchema"]["properties"]["wait_until"]["enum"]
  unit=status[0]["tools"]["swarm"]["inputSchema"]["properties"]["members"]["items"]["properties"]["unit"]
  assert len(unit["properties"]["track"]["enum"])==12
  assert resource["_meta"]["openai/ui"]["preferredDisplayMode"]=="fullscreen"
  current=result['structuredContent']['room']
  def tool(i,which,name,args):
   return request(i,'mcpServer/tool/call',threadId=which,server='swarm',tool=name,arguments=args)['structuredContent']
  enabled=tool(8,thread,'team_mode',{'action':'status'})
  assert enabled['enabled'] and enabled['roster'][0]['thread_id']==thread
  assert tool(15,thread,'team_context',{'session_id':thread})=={}
  assert enabled['team_name']=="Probe" and enabled['worker_mode']=="native"
  assert tool(9,thread,"team_board",{})['room']==current
  second=request(10,'thread/start',cwd=tmp,ephemeral=True,sandbox="read-only")['thread']['id']
  assert not tool(11,second,"team_mode",{'action':'status'})['enabled']
  assert tool(16,second,'team_context',{'session_id':second})=={}
  assert tool(12,second,'team_board',{})['empty']
  assert tool(13,thread,'team_mode',{'action':'status'})['room']==current
  print("PASS native thread entrypoint, real conversation binding and isolation. No worker or model turn started.")
 finally:
  timer.cancel();p.stdin.close()
  try:p.wait(5)
  except subprocess.TimeoutExpired:p.kill();p.wait()
