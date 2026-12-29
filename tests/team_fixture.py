"""Real Codex app-server and a deterministic loopback provider. Temporary accounts and data only."""
import contextlib, http.server, json, os, subprocess, sys, tempfile, threading, time, uuid
from pathlib import Path


class Provider(http.server.BaseHTTPRequestHandler):
    def log_message(self,*a): pass
    def do_GET(self): self.send_error(404)
    def do_POST(self):
        import re
        payload=json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        inputs=payload["input"]
        text=json.dumps(inputs,ensure_ascii=False)
        who=re.findall(r'(?:initial assignment #\d+ for|wakeup for) @(\w+)',text)[-1]
        task=re.findall(r'#(\d+) \[main\] \(contract\) coordinator: @'+who+r' \[团队任务 T(\d+)',text)
        # Codex can append a developer update after a tool result. Only a
        # new user turn is a new assignment. Never repeat the same tool call.
        start=max(i for i,item in enumerate(inputs) if item.get("role")=="user")
        acted=any(item.get("type")=="function_call_output" for item in inputs[start+1:])
        self.send_response(200)
        self.send_header("Content-Type","text/event-stream")
        self.end_headers()
        def ev(t,**kw):
            self.wfile.write(('event: '+t+'\ndata: '+json.dumps(dict(type=t,**kw))+'\n\n').encode())
        uid=uuid.uuid4().hex[:12]
        ev("response.created",response={"id":uid})
        if not acted:
            seq,job=task[-1] if task else ('0','0')
            self.server.calls.append((who,int(job)))
            item=dict(type="function_call",id="fc"+uid,call_id="call"+uid,name="post_message",
                      arguments=json.dumps(dict(kind="done",text=f"@coordinator [done] #{seq} evidence T{job}")))
        else:
            item=dict(type="message",id="msg"+uid,role="assistant",content=[dict(type="output_text",text="ok")])
        ev("response.output_item.added",output_index=0,item=item)
        ev("response.output_item.done",output_index=0,item=item)
        ev("response.completed",response={"id":uid,"status":"completed","output":[]})


@contextlib.contextmanager
def service(project,env,host_id,bundle):
    proc=subprocess.Popen(['node','--no-warnings=ExperimentalWarning',str(bundle)],env=env,cwd=project,stdin=-1,stdout=-1,stderr=-1)
    timeout=threading.Timer(110,proc.kill)
    timeout.start()
    def rpc(method,**params):
        call=dict(jsonrpc='2.0',id=1,method=method,params=params)
        proc.stdin.write((json.dumps(call)+'\n').encode())
        proc.stdin.flush()
        for line in proc.stdout:
            response=json.loads(line)
            if response.get('id')!=1: continue
            if 'error' in response: raise ValueError(response['error'])
            return response['result']
        raise RuntimeError("Unexpected server exit")
    def tool(n,**kw):
        result=rpc("tools/call",name=n,arguments=kw,_meta=dict(threadId=host_id))
        if result.get('isError'): raise ValueError(result["content"][0]["text"])
        return json.loads(result["content"][0]["text"])
    try:
        rpc("initialize",protocolVersion="2025-11-25")
        yield tool
    finally:
        timeout.cancel()
        proc.stdin.close()
        try: proc.wait(timeout=8)
        except subprocess.TimeoutExpired: proc.kill();proc.wait()
        errors=proc.stderr.read().decode(errors="replace")
        if errors: print(errors[-550:])


def test(exe,bundle):
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        base=Path(tmp)
        home=base/'home'
        project=base/'project'
        home.mkdir()
        project.mkdir()
        api=http.server.ThreadingHTTPServer(('127.0.0.1',0),Provider)
        api.calls=[]
        threading.Thread(target=api.serve_forever,daemon=True).start()
        (home/'config.toml').write_text(f"""model_provider = 'fixture'
model = 'gpt-6.3-astra'
check_for_update_on_startup = false
[model_providers.fixture]
name = 'Loopback provider'
base_url = 'http://127.0.0.1:{api.server_port}/v1'
wire_api = 'responses'
requires_openai_auth = false
[features]
apps = false
[agents]
enabled = false
""", encoding='utf8')
        env={k:v for k,v in os.environ.items() if k.upper() in {'PATH','SYSTEMROOT','COMSPEC','PATHEXT','TMP','TEMP','LOCALAPPDATA','APPDATA','PROGRAMFILES','PROGRAMFILES(X86)'}}
        env.update(HOME=tmp,USERPROFILE=tmp,SWARM_ZH_BASIC='1',CODEX_HOME=str(home),CODEX_SWARM_HOME=str(base/'v2'),CODEX_SWARM_CODEX_BIN=str(exe))
        conversation=str(uuid.uuid4())
        def session(thread=conversation): return service(project,env,thread,bundle)
        def inspect_team(tool): return tool("team_mode",action="status")
        def roster(d):return sorted((m["display_name"],m["instance_id"],m["thread_id"]) for m in d["roster"])
        def change(tool,action,**kw):
            d=inspect_team(tool)
            return tool('team_mode',room=d['room'],revision=d['revision'],action=action,**kw)
        def settle(tool,count):
            for _ in range(150):
                d=inspect_team(tool)
                if d['completed']==count and not d['tasks'] and all(m['state']=='standby' for m in d['roster'][1:]):return d
                if any(m["last_error_code"] for m in d['roster']) or any(j['state']=='review' for j in d["tasks"]):break
                time.sleep(.12)
            print('Calls',api.calls)
            print('Board',[(m['seq'],m['kind'],m['sender'],m['body'][:99]) for m in tool('team_board')['posts'][-8:]])
            raise RuntimeError(f"Expected {count}, got {d['completed']}, jobs {d['tasks']}, errors " +
                               str([m["last_error_code"] for m in d["roster"]]))
        try:
            with session() as call:
                board=call("open_board",project=str(project),title="持续团队测试",model="gpt-6.3-astra",coordinator_effort="persistent")
                room=board['room']
                assert board['team']['enabled']
                # Test-only simulated host, the database and model are disposable.
                call('view_state',room=room,mode="fullscreen")
                call('swarm',action='title',plan={'goal':{'title':'交付'},'tasks':{'alice':'界面','ben':'逻辑','charlie':'复核'}})
                call('swarm',action='add',members=[dict(brief='Initial check',verifier=i==2,sandbox='read-only') for i in range(3)])
                first=settle(call,0)
                ids=roster(first)
                assert [m[0] for m in ids]==["Alice","Ben","Charlie","coordinator"],ids
                view=call('team_board')
                assert {m['name']:m['display_name'] for m in view['members']}=={m['name']:m['display_name'] for m in first['roster']}
                assert next(m for m in view['members'] if m['name']=='charlie')['role']=='独立验证'
                assert all('Only act within' not in p['body'] for p in view['posts'])
                print("PASS default team, one English identity and visible assignment per worker")
                change(call,'organize',groups=[dict(name="开发",members=["Alice","Ben"]),dict(name="验收",members=["Charlie"])])
                change(call,'assign',tasks=[dict(group="开发",text="检查各自模块"),dict(member="Charlie",text="复验两份结果",after=[1]),dict(member='alice',text='核对集成版本',after=[2])])
                done=settle(call,4)
                assert ids==roster(done)
                assert sorted(api.calls[3:5])==[('alice',1),('ben',2)] and api.calls[5:]==[('charlie',3),('alice',4)], api.calls
                board=call('team_board')['posts']
                assert len([p for p in board if p['kind']=='contract'])==4
                assert len([p for p in board if p['kind']=='done'])==7
                assert len({p['body'] for p in board if p['kind']=='done' and 'T0' not in p['body']})==4
                print("PASS two parallel authors, automatic verifier and follow-up by original author",api.calls)
            with session(str(uuid.uuid4())) as other:
                assert other('team_board')['empty']
                assert not inspect_team(other)['enabled']
                try:other('open_board',project=str(project),room=room)
                except ValueError as err: assert 'TEAM_SCOPE' in str(err)
                else:raise AssertionError("Other conversation could see the team")
            with session() as call:
                assert roster(inspect_team(call))==ids
                assert call('team_board')['room']==room
                assert len(api.calls)==7
                change(call,'assign',tasks=[dict(member="Ben",text="第二轮继续检查")])
                done=settle(call,5)
                assert ids==roster(done) and api.calls[-1]==('ben',5)
                print("PASS after a full MCP and app-server restart, original thread can still post")
                change(call,'close',confirm_close=True,expected_head_seq=done['head_seq'])
                assert not inspect_team(call)['enabled']
                assert call("team_board")["archived"]
            with session() as call:
                assert not inspect_team(call)['enabled']
                assert call("team_board")["archived"] and len(api.calls)==8
                print("PASS team close, archived history and no automatic re-creation")
        finally:
            api.shutdown()
            api.server_close()

if __name__=="__main__":test(Path(sys.argv[1]).resolve(),Path(sys.argv[2]).resolve())
