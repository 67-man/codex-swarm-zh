"""Local-only app-server and simulated provider test. No user credentials required."""
import os,sys,subprocess,pathlib,json,tempfile,threading,http.server,shutil,uuid
from pathlib import Path
class Local(http.server.BaseHTTPRequestHandler):
    calls=[]
    verifier_started=threading.Event()
    allow_verifier=threading.Event()
    def log_message(self,*args):pass
    def do_GET(self): self.send_error(404)
    def do_POST(self):
        body=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        self.send_response(200);self.send_header("Content-Type","text/event-stream");self.end_headers()
        def ev(t,**kw):self.wfile.write(('event: '+t+'\ndata: '+json.dumps(dict(type=t,**kw))+'\n\n').encode())
        uid=uuid.uuid4().hex[:10]
        ev("response.created",response={"id":uid})
        payload=json.dumps(body.get('input',[]))
        who="alpha" if 'for @alpha]' in payload else "verifier"
        if who=="verifier":
            Local.verifier_started.set()
            assert Local.allow_verifier.wait(15)
        tools=[x['name'] for x in body.get('tools',[]) if 'name' in x and ('post_message' in x['name'] or 'swarm' in x['name'])]
        start=max(i for i,item in enumerate(body['input']) if item.get("role")=="user")
        acted=any(item.get("type")=="function_call_output" for item in body["input"][start+1:])
        Local.calls.append((who,tools,acted))
        if not acted:
            item=dict(type="function_call",id="fc"+uid,call_id="call"+uid,name="post_message",arguments=json.dumps(dict(kind="done",text=("@alpha check my findings" if who=="verifier" else who+" fixture ready"))))
        else:item=dict(type="message",id="msg"+uid,role="assistant",content=[dict(type="output_text",text="ok")])
        ev("response.output_item.added",output_index=0,item=item)
        ev("response.output_item.done",output_index=0,item=item)
        ev("response.completed",response={"id":uid,"status":"completed","output":[]})
def run():
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        base=Path(tmp);home=base/'home';home.mkdir()
        project=base/'project';project.mkdir()
        server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Local)
        threading.Thread(target=server.serve_forever,daemon=True).start()
        (home/'config.toml').write_text(f"""model_provider = 'fixture'
model = 'gpt-6.3-astra'
[model_providers.fixture]
name = 'Local fixture'
base_url = 'http://127.0.0.1:{server.server_port}/v1'
wire_api = 'responses'
requires_openai_auth = false
[features]
apps = false
[agents]
enabled = false
""",encoding='utf8')
        env={**{k:v for k,v in os.environ.items() if k.upper() in {'PATH','SYSTEMROOT','COMSPEC','PATHEXT','TMP','TEMP','LOCALAPPDATA','APPDATA','PROGRAMFILES','PROGRAMFILES(X86)'}},'HOME':tmp,'USERPROFILE':tmp,'SWARM_ZH_BASIC':'1','CODEX_HOME':str(home),'CODEX_SWARM_HOME':str(base/'v2'),'CODEX_SWARM_CODEX_BIN':sys.argv[1],'CODEX_THREAD_ID':str(uuid.uuid4())}
        p=subprocess.Popen(['node',str(Path(sys.argv[2]).resolve())],env=env,cwd=project,stdin=-1,stdout=-1,stderr=-1)
        kill=threading.Timer(100,p.kill);kill.start()
        def rpc(m,**kw):
            p.stdin.write((json.dumps(dict(jsonrpc='2.0',id=1,method=m,params=kw))+'\n').encode());p.stdin.flush()
            while True:
                line=p.stdout.readline()
                if not line:raise RuntimeError('EOF')
                msg=json.loads(line)
                if msg.get('id')==1:break
            if 'error' in msg:raise ValueError(msg['error'])
            return msg['result']
        def call(n,**kw):
            r=rpc("tools/call",name=n,arguments=kw)
            if r.get("isError"):raise ValueError(r["content"][0]["text"][:700])
            return json.loads(r["content"][0]["text"])
        try:
            rpc("initialize",protocolVersion="2025-11-25")
            print('tools',[t['name'] for t in rpc("tools/list")['tools']],flush=True)
            assert 'ui/initialize' in rpc('resources/read',uri=rpc('resources/list')['resources'][0]['uri'])['contents'][0]['text']
            room=call('open_board',user_requested=True,worker_mode="independent",team_name='Fixture',project=str(project),title='fixture',model='gpt-6.3-astra',coordinator_effort='persistent')['room']
            team=[dict(name=n,group='检查',position="检验员",brief='Test posting',next_steps=[],sandbox='read-only') for n in ['alpha']]
            try:call('swarm',action='add',user_requested=True,members=team)
            except ValueError as e:assert 'PANEL_NOT_CONNECTED' in str(e)
            else:raise AssertionError('No UI guard')
            call('view_state',room=room,mode="fullscreen")
            assert call('panel_status')['ready']
            call('post_message',text='fixture contract',kind='contract')
            print('handshake and guard ok',flush=True)
            out=call('swarm',action='add',user_requested=True,members=team)
            print('add',str(out)[:450],flush=True)
            import time
            def wait(expected):
                for _ in range(60):
                    d=call('view_state',room=room,mode='fullscreen')
                    if len(d['members'])>=3 and all(m['status']!='active' for m in d['members'][1:]) and len(Local.calls)>=expected:break
                    time.sleep(.2)
                print('state',[(m['name'],m['status']) for m in d['members']],[(m['sender'],m['kind'],m['body'][:55]) for m in d['posts']],Local.calls[:8],flush=True)
                return d
            import time
            for _ in range(55):
                first=call('view_state',room=room,mode="fullscreen")
                if len(first['members'])==2 and first['members'][1]['status']=='standby' and any(m['sender']=='alpha' for m in first['posts']):break
                time.sleep(.15)
            print("first",len(Local.calls),[(m["name"],m["effort"],m["reported_effort"]) for m in first["members"]]);assert len(Local.calls)==2
            added=call('swarm',action='add',user_requested=True,members=[dict(name='verifier',group='复核',position="独立复核员",brief='Peer wake',next_steps=[],sandbox='read-only')])
            assert Local.verifier_started.wait(15)
            original={item['name']:item['thread_id'] for item in out['added']+added['added']}
            checkpoint=call('post_message',kind='done',text='A delivered. B still working.')
            assert 'verifier' in checkpoint['next_step']
            try:call('team_mode',action='close',room=room,revision=call('team_mode',action='status')['revision'],confirm_close=True,expected_head_seq=checkpoint['seq'])
            except ValueError as e:assert 'TEAM_BUSY' in str(e)
            else:raise AssertionError('premature completion')
            assert call('swarm',action='status')['room_state']=='ACTIVE'
            call('post_message',kind='review',text='Next review after milestone')
            Local.allow_verifier.set()
            d=wait(6)
            assert {m['name']:m['agent_id'] for m in d['members'] if m['name'] in original}==original
            print('PASS coordinator done while verifier active, same two worker threads continued')
            assert sum(1 for m in d['posts'] if m['sender']=='alpha')==2, 'peer wake failed'
            assert {'alpha','verifier'}<={m['sender'] for m in d['posts'] if m['kind']=='done'}
            old=len(Local.calls)
            dispatch=call('post_message',text='@alpha please respond again',kind='review')
            result=call('swarm_wait',since=dispatch['seq'],wait_until='all_idle')
            assert result['status']=='woken' and result['working_members']==[] and not result.get('pending_members')
            assert any(m['agent']=='alpha' and m['instance_id']=='alpha#1' for m in result['messages'])
            d=wait(old+2)
            assert len(Local.calls)>old
            print("Wakeup confirmed",flush=True)
            print("EFF",[(m["name"],m["effort"],m["reported_effort"]) for m in d["members"]])
            assert all(m["reported_effort"]=="persistent" for m in d["members"] if m["name"]!="coordinator")
            old=len(Local.calls)
            ack=call("direct_message",room=room,name="alpha",text="direct marker 173")
            assert ack["delivery"]=="started"
            d=wait(old+2)
            assert len(Local.calls)>=old+2 and all("direct marker" not in m["body"] for m in d["posts"])
            print("Direct delivery confirmed, no public copy")
            assert {m['name']:m['agent_id'] for m in d['members'] if m['name'] in original}==original
            final=call('post_message',kind='done',text='Team acceptance complete')
            assert not call('team_mode',action='close',room=room,revision=call('team_mode',action='status')['revision'],confirm_close=True,expected_head_seq=final['seq'])['enabled']
            assert call('open_board',room=room,project=str(project))['archived']
            print('PASS original threads, all_idle handoff, explicit finish, read-only history')
        finally:
            Local.allow_verifier.set()
            kill.cancel();p.stdin.close()
            try:p.wait(timeout=6)
            except subprocess.TimeoutExpired:p.kill();p.wait()
            print(p.stderr.read().decode(errors='replace')[:450])
            server.shutdown()
if __name__=='__main__':run()
