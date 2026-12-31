"""Native Codex tool calls against a scripted loopback API. No model, login or project data."""
import http.server,json,os,re,shutil,subprocess,sys,tempfile,threading,time,uuid
from pathlib import Path

class Provider(http.server.BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def do_GET(self):self.send_error(404)
    def do_POST(self):
        payload=json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        inputs=payload["input"]
        assignments=[x for x in inputs if x.get('type')=='agent_message' and str(x.get('recipient','')).startswith('/root/')]
        if not assignments:
            assignments=[x for x in inputs if x.get('type')=='agent_message' and 'Sender: /root\\n' in json.dumps(x) and '[swarm:' in str(x)]
        uid=uuid.uuid4().hex
        def reply(text):
            return dict(type="message",id="msg"+uid,role="assistant",content=[dict(type="output_text",text=text)])
        old=re.findall(r'initial assignment #(\d+) for @(\w+)',str(inputs))
        if old:
            seq,who=old[-1]
            start=max(i for i,item in enumerate(inputs) if item.get("role")=="user")
            acted=any(item.get("type")=="function_call_output" for item in inputs[start+1:])
            if not acted:
                self.server.independent.append(who)
                out=[dict(type="function_call",id="fc"+uid,call_id="call"+uid,name="post_message",
                          arguments=json.dumps(dict(kind="done",text=f"@coordinator #{seq} independent evidence")))]
            else:out=[reply("independent test done")]
        elif assignments:
            tags=re.findall(r'\[swarm:([a-z0-9_]+)\]',str(assignments[-1]))
            assert tags, str(assignments[-1])[:130]
            with self.server.lock:
                self.server.children.append(tags[-1])
                if len(self.server.children)>=self.server.goal:self.server.ready.set()
            if not self.server.release.wait(22):self.server.timeout_seen=True
            answer="[swarm:"+tags[-1]+"] done local evidence"
            action=str(assignments[-1])
            if "Check the source excerpt." in action:
                assert "来源定位" in action and "支持范围" in action
                answer+="\n交付 "+json.dumps(dict(artifact="Example 2",result="pass",checks={"来源定位":"para 8","支持范围":"n=33"}),ensure_ascii=False)
            elif "Write the note using the checked sources." in action:
                assert "段落定位" in action and "校对结果" in action and "Example 2" in action
                answer+="\n交付 "+json.dumps(dict(artifact="Note v3",result="pass",checks={"段落定位":"intro","校对结果":"n=33 confirmed"}),ensure_ascii=False)
            out=[reply(answer)]
        else:
            with self.server.lock:
                actions=self.server.actions
                self.server.actions=[]
            self.server.seen_tools.update(str(t.get('name')) for t in inputs if t.get('type')=='function_call')
            self.server.errors.extend(str(i['output'])[:150] for i in inputs if i['type']=='function_call_output' and
                                      any(s in str(i['output']).lower() for s in ['failed','unsupported','limit reached']))
            out=[dict(type="function_call",namespace="collaboration",name=a["tool"],id="fc"+uid+str(j),
                      call_id="call"+uid+str(j),arguments=json.dumps(a["arguments"])) for j,a in enumerate(actions)]
            if not out:out=[reply("Coordinator fixture acknowledged")]
        self.send_response(200)
        self.send_header("Content-Type","text/event-stream")
        self.end_headers()
        def ev(t,**kw):
            self.wfile.write(('event: '+t+'\ndata: '+json.dumps(dict(type=t,**kw))+'\n\n').encode())
        ev("response.created",response={"id":uid})
        for i,item in enumerate(out):
            ev("response.output_item.added",output_index=i,item=item)
            ev("response.output_item.done",output_index=i,item=item)
        ev("response.completed",response={"id":uid,"status":"completed","output":[]})

def test(exe,bundle,default_limit=False,max_limit=False):
    with tempfile.TemporaryDirectory(prefix='swarm-local-native-',ignore_cleanup_errors=True) as tmp:
        base=Path(tmp);home=base/'home';project=base/'project'
        home.mkdir();project.mkdir()
        api=http.server.ThreadingHTTPServer(('127.0.0.1',0),Provider)
        api.actions=[];api.children=[];api.independent=[];api.seen_tools=set();api.errors=[]
        api.lock=threading.Lock();api.ready=threading.Event();api.release=threading.Event()
        api.goal=3 if default_limit else 6;api.timeout_seen=False
        threading.Thread(target=api.serve_forever,daemon=True).start()
        env={k:v for k,v in os.environ.items() if k.upper() in {'PATH','SYSTEMROOT','COMSPEC','PATHEXT','TMP','TEMP','LOCALAPPDATA','APPDATA','PROGRAMFILES','PROGRAMFILES(X86)'}}
        env.update(HOME=tmp,USERPROFILE=tmp,SWARM_ZH_BASIC='1',CODEX_HOME=str(home),CODEX_SWARM_HOME=str(base/'state'),CODEX_SWARM_CODEX_BIN=str(exe),GIT_TERMINAL_PROMPT='0')
        # This value is only a ceiling. The fixture issues at most six spawn calls.
        cap=9223372036854775807 if max_limit else 6
        setting="" if default_limit else f"max_concurrent_threads_per_session = {cap}"
        (home/'config.toml').write_text(f"""model_provider = 'fixture'
model = 'gpt-6.3-astra'
check_for_update_on_startup = false
[model_providers.fixture]
name = 'Local only'
base_url = 'http://127.0.0.1:{api.server_port}/v1'
wire_api = 'responses'
requires_openai_auth = false
[agents]
enabled = true
{setting}
[analytics]
enabled = false
[features]
apps = false
enable_mcp_apps = true
[mcp_servers.swarm]
env_vars = ["CODEX_HOME","CODEX_SWARM_HOME","CODEX_SWARM_CODEX_BIN","SWARM_ZH_BASIC"]
command = '{shutil.which("node")}'
args = ['--no-warnings=ExperimentalWarning','{bundle}']
[projects.'{project}']
trust_level = 'trusted'
""",encoding='utf8')
        proc=subprocess.Popen([str(exe),'app-server'],stdin=-1,stdout=-1,stderr=subprocess.DEVNULL,cwd=project,env=env)
        timer=threading.Timer(140,proc.kill);timer.start()
        count=0
        def rpc(method,**params):
            nonlocal count
            count+=1
            message=dict(jsonrpc='2.0',method=method,params=params)
            if method!='initialized':message['id']=count
            proc.stdin.write((json.dumps(message)+'\n').encode());proc.stdin.flush()
            if 'id' not in message:return
            for line in proc.stdout:
                data=json.loads(line)
                if data.get('id')==count and 'method' not in data:
                    if 'error' in data:raise ValueError(str(data['error'])[:350])
                    return data['result']
            raise RuntimeError('No response to '+method)
        def tool(name,**args):
            r=rpc("mcpServer/tool/call",threadId=parent,server='swarm',tool=name,arguments=args)
            if r.get('isError'):raise ValueError(r['content'][0]['text'][:320])
            return r.get('structuredContent') or json.loads(r['content'][0]['text'])
        def run(actions):
            assert actions
            api.actions=list(actions)
            rpc('turn/start',threadId=parent,input=[{'type':'text','text':'Offline native contract test. No external work.'}])
        def until(read,accept,timeout=21):
            end=time.monotonic()+timeout
            while time.monotonic()<end:
                d=read()
                if accept(d):return d
                time.sleep(.22)
            raise AssertionError((list(d.keys()),d.get('worker_count'),len(api.children),api.errors))
        try:
            rpc('initialize',clientInfo={'name':'codex-native-fixture','version':'1'},capabilities={'experimentalApi':True})
            rpc('initialized')
            if not default_limit:
                read=rpc("config/read",cwd=str(project),includeLayers=False)['config']
                assert read['agents']['max_concurrent_threads_per_session']==cap
                print("PASS host limit round trip",cap)
            parent=rpc("thread/start",cwd=str(project),model="gpt-6.3-astra",sandbox='read-only',approvalPolicy="never")['thread']['id']
            assert tool("team_board")["worker_mode"]=="native"
            board=tool("open_board",project=str(project),model="gpt-6.3-astra",title="Test",team_name="Native fixture",user_requested=True)
            room=board['room']
            assert board['team']['worker_mode']=='native'
            def sync():return tool('native_sync',room=room)
            def panel():return tool('view_state',room=room,mode='inline')
            panel()
            members=[dict(name=n,group='组'+str(i%2),position=["统计员","录入员","审核员","编辑","研究员","校对员"][i],brief='Only reply with test evidence.',summary='验证接续',next_steps=[])
                     for i,n in enumerate(['Indra','West','云帆','Ash','Lionel','Ember'][:4 if default_limit else 6])]
            staged=tool('swarm',action='add',members=members,user_requested=True)
            assert staged['added']==[] and len(staged['native_actions'])==len(members)
            assert len(panel()['members'])==1 and not api.children
            run(staged['native_actions'])
            assert api.ready.wait(18),(api.errors,len(api.children))
            print("PASS concurrently active native children",len(api.children),flush=True)
            live=until(sync,lambda d:d['worker_count']==api.goal)
            assert len({m['thread_id'] for m in live['roster']})==api.goal+1
            assert len(live['groups'])==2
            assert len({m['position'] for m in live['roster'][1:]})==api.goal
            if not default_limit:assert [len(g["members"]) for g in live["groups"]]==[3,3]
            print("PASS native groups and per-person positions",flush=True)
            assert all(m['state']=='working' for m in live['roster'][1:]),[m['state'] for m in live['roster']]
            assert all(m['worker_mode']=='native' and m['native_path'].startswith('/root/') for m in live['roster'][1:])
            assert not api.timeout_seen
            print("PASS real native identities, groups and parent-scoped discovery",flush=True)
            api.release.set()
            done=until(sync,lambda d:all(m['state']=='standby' for m in d['roster'][1:]))
            posts=panel()['posts']
            assert len([p for p in posts if p['kind']=='done'])==api.goal,[(p['kind'],p['body'][:82]) for p in posts]
            assert len(panel()['posts'])==len(posts)
            if default_limit:
                assert len(done['unconfirmed'])==1
                assert any('limit reached' in err for err in api.errors),api.errors
                out=tool('native_sync',room=room,revision=done['revision'],cancel_unstarted=[done['unconfirmed'][0]['task_name']])
                assert out['worker_count']==3 and not out['unconfirmed']
                print("PASS default cap 3, fourth rejected, no fake worker")
                return
            person=done['roster'][1]
            def rootIdle():
                return rpc("thread/read",threadId=parent,includeTurns=True)['thread']
            until(rootIdle,lambda t:len(t['turns'])>0 and t['turns'][-1]['status']=='completed')
            second=tool('team_mode',room=room,revision=done['revision'],action='assign',user_requested=True,
               tasks=[dict(member=person['name'],summary='复核证据',text="Verify existing evidence.")])
            assert len(second['native_actions'])==1
            assert second['native_actions'][0]['arguments']['target']==person['native_path']
            run(second['native_actions'])
            done=until(sync,lambda d:d['completed']==1,timeout=26)
            assert len(api.children)==7 and not api.errors,api.errors
            assert done['roster'][1]['thread_id']==person['thread_id']
            assert 'spawn_agent' in api.seen_tools and 'followup_task' in api.seen_tools
            print("PASS original native child handled followup_task, receipt recorded once")
            panel()
            mode=tool('set_worker_mode',room=room,revision=done['revision'],worker_mode='independent')
            assert mode['worker_mode']=='independent' and len(mode['board']['members'])==7
            assert {m['worker_mode'] for m in mode['board']['members'][1:]}=={'native'}
            assert len(api.children)==7
            print("PASS mode change leaves six native agents intact, zero extra calls")
            panel()
            mixed=tool('swarm',action='add',user_requested=True,members=[dict(name="Rowan",group="复验",position="独立审查员",brief="Local independent test",next_steps=[])])
            assert mixed['status']=='added' and len(mixed['added'])==1
            old=until(panel,lambda d:any('independent evidence' in p['body'] for p in d['posts']))
            assert len(api.children)==7 and api.independent==['rowan']
            assert sum(m.get('worker_mode')=='native' for m in old['members'])==6
            assert sum(m.get('worker_mode')=='independent' for m in old['members'])==1
            changed=tool('set_worker_mode',room=room,revision=old['team']['revision'],worker_mode='native')
            assert changed['worker_mode']=='native' and len(changed['board']['members'])==8
            assert all(any(x['agent_id']==m['thread_id'] and x['instance_id']==m['instance_id'] for x in old['members']) for m in done['roster'])
            print("PASS both worker engines in one board, no identity or group lost on reverse switch")
            # No UI heartbeats, native_sync, or status poll while the two steps execute.
            until(rootIdle,lambda t:t['turns'][-1]['status']=='completed')
            queue=tool('team_mode',room=room,revision=changed['revision'],action='assign',user_requested=True,
                tasks=[dict(member=person['name'],text="Check the source excerpt.",unit=dict(area='research',target='source report')),
                       dict(member=person['name'],text="Write the note using the checked sources.",unit=dict(area='document',target='review note'),after=[1])])
            step=queue['native_actions']
            cursor=queue['head_seq']
            for i in range(2):
                assert len(step)==1 and step[0]['arguments']['target']==person['native_path']
                api.release.clear()
                run(step)
                until(lambda:dict(n=len(api.children)),lambda v:v['n']>=8+i)
                release=threading.Timer(1.1,api.release.set)
                release.start()
                try:
                    result=tool('swarm_wait',since=cursor,wait_until="progress")
                    assert result['status']=='woken' and not result.get("native_sync_issue")
                    assert result['messages'] and result['messages'][-1]['kind']=='done', (i,result['coordination'])
                    step=result['native_actions']
                    cursor=result['head_seq']
                    if not i:assert 'local evidence' in step[0]['arguments']['message']
                finally:
                    release.cancel();api.release.set()
                until(rootIdle,lambda t:t['turns'][-1]['status']=='completed')
            assert not step and result['coordination']['can_confirm'] and len(api.children)==9
            last=tool("team_mode",room=room,action='checkpoint',revision=result['coordination']['revision'],
                      expected_head_seq=cursor,outcome="complete",evidence="Verified all tasks and handoffs")
            assert last['enabled'] and last['coordination']['stage']=='complete'
            assert last['roster'][1]['thread_id']==person['thread_id'] and not api.errors
            records=tool('team_mode',action="handover",room=room)
            assert [r['receipt']['artifact'] for r in records['history']]==['Note v3','Example 2']
            assert [r['unit']['area'] for r in records['history']]==['document','research']
            print("PASS hidden-board native progress, research-to-document evidence handoff, same thread, goal checkpoint")
        finally:
            api.release.set();proc.stdin.close()
            try:proc.wait(12)
            except subprocess.TimeoutExpired:proc.kill();proc.wait()
            timer.cancel();api.shutdown();api.server_close()
if __name__=="__main__":
    test(Path(sys.argv[1]).resolve(),Path(sys.argv[2]).resolve(),"--default-limit" in sys.argv,"--max-limit" in sys.argv)
