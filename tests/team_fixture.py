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
        # User-facing handles may change, but the original worker has the same thread and key.
        text=text.replace("@小雨","@ben")
        task=re.findall(r'#(\d+) \[main\] \(contract\) coordinator: @'+re.escape(who)+r' \[团队任务 T(\d+)',text,re.IGNORECASE)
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
            initial=re.findall(r'initial assignment #(\d+) for @'+who,text)
            seq,job=task[-1] if task else (initial[-1] if initial else '0','0')
            self.server.calls.append((who,int(job)))
            self.server.sent.append((who,payload.get('model'),(payload.get('reasoning') or {}).get('effort')))
            report=f"@coordinator [done] #{seq} evidence T{job}"
            if who=="paloma":
                current=json.dumps(inputs[start:],ensure_ascii=False)
                assert "共享任务书 v1" in current and "经营摘要" in current
                if job=='0':
                    assert "样本口径" in current and "复算结果" in current
                    receipt=dict(artifact="sheet rev 2",checks={"样本口径":"3 rows","复算结果":"3+6=9"},result="pass")
                else:
                    assert "页码" in current and "放映检查" in current
                    receipt=dict(artifact="slide rev 3",checks={"页码":"1","放映检查":"title readable"},result="pass")
                report+="\n交付 "+json.dumps(receipt,ensure_ascii=False)
            item=dict(type="function_call",id="fc"+uid,call_id="call"+uid,name="post_message",
                      arguments=json.dumps(dict(kind="done",text=report)))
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
        api.sent=[]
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
            if action in ("assign","enable","resume") or kw.get("outcome")=="retry":kw['user_requested']=True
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
                board=call("open_board",user_requested=True,worker_mode="independent",team_name="Pilot",group_label="职能",project=str(project),title="持续团队测试",model="gpt-6.3-astra",coordinator_effort="persistent")
                room=board['room']
                assert board['team']['enabled'] and board['profile_editor'] and board['team']['team_name'].isascii()
                original_name=board['team']['team_name']
                # Test-only simulated host, the database and model are disposable.
                call('view_state',room=room,mode="fullscreen")
                call('swarm',action='title',plan={'goal':{'title':'交付'},'tasks':{'alice':'界面','ben':'逻辑','charlie':'复核'}})
                call('swarm',action='add',user_requested=True,members=[dict(name=['Alice','Ben','Charlie'][i],position=["视觉设计师","前端工程师","测试工程师"][i],group='验收' if i==2 else '开发',brief='Initial check',next_steps=[],verifier=i==2,sandbox='read-only') for i in range(3)])
                first=settle(call,0)
                ids=roster(first)
                assert [m[0] for m in ids]==["Alice","Ben","Charlie","coordinator"],ids
                view=call('team_board')
                assert {m['name']:m['display_name'] for m in view['members']}=={m['name']:m['display_name'] for m in first['roster']}
                assert next(m for m in view['members'] if m['name']=='charlie')['role']=='独立验证'
                assert all('Only act within' not in p['body'] for p in view['posts'])
                print("PASS default team, one English identity and visible assignment per worker")
                assert inspect_team(call)['groups']==[dict(name="开发",members=["alice","ben"]),dict(name="验收",members=["charlie"])]
                assert {m["name"]:m["position"] for m in first["roster"] if m["name"]!="coordinator"}=={"alice":"视觉设计师","ben":"前端工程师","charlie":"测试工程师"}
                print("PASS distinct positions and shared departments without organize")
                change(call,'assign',tasks=[dict(group="开发",text="检查各自模块"),dict(member="Charlie",text="复验两份结果",after=[1]),dict(member='alice',text='核对集成版本',after=[2])])
                done=settle(call,4)
                assert ids==roster(done)
                assert sorted(api.calls[3:5])==[('alice',1),('ben',2)] and api.calls[5:]==[('charlie',3),('alice',4)], api.calls
                board=call('team_board')['posts']
                assert len([p for p in board if p['kind']=='contract'])==4
                assert len([p for p in board if p['kind']=='done'])==7
                assert len({p['body'] for p in board if p['kind']=='done' and 'T0' not in p['body']})==4
                assert len(done['handoffs'])==3 and all(h['state']=='done' for h in done['handoffs'])
                print("PASS two parallel authors, automatic verifier and follow-up by original author",api.calls)
                departments=[dict(name="开发",members=["alice","ben"]),dict(name="验收",members=["charlie"])]
                assert call('edit_team',room=room,revision=done['revision'],team_name='雨燕计划',group_label='交付模块',groups=departments)['saved']
                assert inspect_team(call)['groups']==departments
                panel=call('view_state',room=room,mode="inline")
                ben=next(m for m in panel['members'] if m['name']=='ben')
                choices=call("member_models",room=room,instance_id=ben["instance_id"])["models"]
                high=[m["model"] for m in choices if "high" in m["efforts"] and m["model"].startswith("gpt-")]
                assert high
                chosen=next((s for s in high if s!=ben["model"]),high[0])
                edit=call("edit_member",room=room,instance_id=ben["instance_id"],profile_version=ben["profile_version"],
                          revision=panel["team"]["revision"],original_model=ben["model"],original_effort=ben["effort"],
                          name="小雨",position="接口工程师",groups=["开发","联调"],model=chosen,effort="high")
                assert edit["saved"] and edit["next_turn"]
                renamed=inspect_team(call)
                prior=ids
                ids=roster(renamed)
                assert sorted(t[1:] for t in prior)==sorted(t[1:] for t in ids)
                assert len(api.calls)==7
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
                restored=inspect_team(call)
                assert restored["team_name"]=="雨燕计划" and restored["group_label"]=="交付模块"
                assert any(m["display_name"]=="小雨" and m["position"]=="接口工程师" for m in restored["roster"])
                change(call,'assign',tasks=[dict(member="小雨",summary="复核接口",text="第二轮继续检查")])
                done=settle(call,5)
                assert ids==roster(done) and api.calls[-1]==('ben',5)
                assert api.sent[-1]==("ben",chosen,"high"),api.sent[-1]
                print("PASS renamed worker, task groups, original thread, requested model and effort after restart",api.sent[-1])
                change(call,'close',confirm_close=True,expected_head_seq=done['head_seq'])
                assert not inspect_team(call)['enabled']
                assert call("team_board")["archived"]
            with session() as call:
                assert not inspect_team(call)['enabled']
                assert call("team_board")["archived"] and len(api.calls)==8
                print("PASS team close, archived history and no automatic re-creation")
            # No second coordinator command or user message between the first
            # delivery and follow-ups. The same local app-server worker must run.
            for explicit in (False,True):
                with session(str(uuid.uuid4())) as call:
                    start=len(api.calls)
                    room=call("open_board",user_requested=True,worker_mode="independent",team_name="Pilot",group_label="职能",project=str(project),title="持续交付",model="gpt-6.3-astra")["room"]
                    call("view_state",room=room,mode="inline")
                    worker={"name":"Olin","position":"审查员","group":"审查","brief":"核对文件清单与报表", "summary":"核对清单","sandbox":"read-only"}
                    if explicit:worker["next_steps"]=[dict(summary="审核报表",text="复核报表依据"),dict(summary="确认遗漏",text="检查汇总遗漏")]
                    added=call('swarm',action='add',user_requested=True,members=[worker])
                    expected=3 if explicit else 2
                    finished=settle(call,expected)
                    assert finished["roster"][1]["thread_id"]==added["added"][0]["thread_id"]
                    assert len(api.calls)==start+expected,api.calls
                    assert finished["roster"][1]["state"]=="standby"
                    assert "可接手" in finished["next_step"]
                    assert "可接手" in call("read_board",since=0)["next_step"]
                    print("PASS one add, no second assignment call, original thread delivered",expected,"stages")
                    change(call,'close',confirm_close=True,expected_head_seq=finished['head_seq'])
            # A single independent member can move from analysis to presentation
            # without a fresh user prompt, retaining identity, scope and evidence.
            with session(str(uuid.uuid4())) as call:
                start=len(api.calls)
                header=dict(areas=['data','slides'],goal="经营摘要",criteria="核对数值再检查第一页")
                board=call("open_board",user_requested=True,worker_mode="independent",team_name="Ledger",project=str(project),
                           title="数据与演示",brief=header,model="gpt-6.3-astra")
                room=board["room"]
                assert board["team"]["project_work"]["brief"]["criteria"]==header["criteria"]
                call('view_state',room=room,mode='inline')
                row=dict(name='Paloma',group='分析',position="数据分析师",brief='Check the sample numbers.',unit=dict(area="data",target="sample"),
                    next_steps=[dict(text="Check the presentation page.",summary="校对投影",unit=dict(area="slides",target="deck"))])
                added=call('swarm',action='add',user_requested=True,members=[row])
                finished=settle(call,2)
                journal=call("team_mode",action="handover",room=room)
                assert [r["unit"]["area"] for r in journal["history"]]==["slides","data"]
                assert journal["workers"][0]["thread_id"]==added["added"][0]["thread_id"]
                assert len(api.calls)==start+2 and not journal["remaining"]
                assert finished["project_work"]["delivered"]==2
                print("PASS work multi-domain independent member received both contracts, kept one thread and two receipts")
                change(call,'close',confirm_close=True,expected_head_seq=finished['head_seq'])
            # An isolated app-server uses only the local fixture provider.
            with session(str(uuid.uuid4())) as call:
                start=len(api.calls)
                room=call("open_board",user_requested=True,worker_mode="independent",team_name="Pilot",group_label="职能",project=str(project),title="原团队增加两名成员",model="gpt-6.3-astra")["room"]
                call("view_state",room=room,mode="inline")
                batch=[dict(name=n,group="核对",position="数字审计员",brief="核对各自的一页",next_steps=[],sandbox="read-only") for n in ["Sage","Hugo","Emery","Seth","Niles"]]
                first=call("swarm",action="add",user_requested=True,members=batch[:3])
                assert first["worker_count"]==3 and "warning" not in first
                original=settle(call,0)
                handshake=call("panel_status")
                network=call("team_board",view="network")
                assert network["initial_view"]=="network" and network["room"]==room
                assert handshake["ready"] and handshake["runtime_version"]==original["runtime_version"]
                assert handshake["worker_limit"] is None and handshake["worker_warning_above"]==3
                more=call("swarm",action="add",user_requested=True,members=batch[3:])
                assert more["status"]=="added" and more["worker_count"]==5 and len(more["added"])==2
                assert "5 名 worker" in more["warning"]
                ready=settle(call,0)
                panel=call("view_state",room=room,mode="fullscreen")
                assert panel["worker_count"]==5 and panel["warning"]==more["warning"]==ready["warning"]
                assert set(roster(original)).issubset(roster(ready)) and original["room"]==ready["room"]==room
                assert len({m["thread_id"] for m in ready["roster"]})==6
                assert len(panel["members"])==6 and len(api.calls)==start+5
                assert all("名 worker" not in post["body"] for post in panel["posts"])
                names=[w["name"] for w in ready["roster"] if w["name"]!="coordinator"]
                change(call,"organize",groups=[dict(name="复查",members=names)])
                change(call,"assign",tasks=[dict(group="复查",text="检查证据")])
                done=settle(call,5)
                assert len(api.calls)==start+10 and roster(done)==roster(ready)
                # Each entry point must keep the room, history and surviving threads.
                history=call("team_board")["posts"]
                assert all("direct_ids" in p for p in history)
                threads={m["name"]:m["thread_id"] for m in done["roster"]}
                call("view_state",room=room,mode="inline")
                former=done["roster"][1]
                removed=call("remove_member",room=room,revision=done["revision"],instance_id=former["instance_id"])
                assert removed["removed"]==former["instance_id"] and not removed["workspace_removed"]
                assert call("swarm",action="kill",name=names[1])["killed"][0]["workspace_removed"] is False
                changed=change(call,"remove",member=names[2])
                assert changed["room"]==room and changed["worker_count"]==2 and not changed.get("warning")
                assert changed["groups"]==[dict(name="复查",members=names[3:])]
                assert all(m["thread_id"]==threads[m["name"]] for m in changed["roster"])
                assert len(call("team_board")["posts"])==len(history) and len(api.calls)==start+10
                change(call,"assign",tasks=[dict(group="复查",text="原组继续复查")])
                done=settle(call,7)
                assert len(api.calls)==start+12 and all(m["thread_id"]==threads[m["name"]] for m in done["roster"])
                print("PASS profile, legacy kill, team remove, two original workers continue in the same room")
                change(call,"close",confirm_close=True,expected_head_seq=done["head_seq"])
                print("PASS",original["runtime_version"],"3 plus 2 workers, one passive warning, same room and all five threads continue")
        finally:
            api.shutdown()
            api.server_close()

if __name__=="__main__":test(Path(sys.argv[1]).resolve(),Path(sys.argv[2]).resolve())
