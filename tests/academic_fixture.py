"""Test academic task delivery in a temporary profile, never use a real provider or user team."""
import json, os, subprocess, sys, tempfile, threading, time, uuid, http.server
from pathlib import Path
from team_fixture import service,Provider

class AcademicProvider(Provider):
    def do_POST(self):
        import io
        raw=self.rfile.read(int(self.headers['Content-Length']))
        data=json.loads(raw)
        current=data['input']
        modes=[item for item in current if item.get("role")=='user']
        task=json.dumps(modes[-1],ensure_ascii=False)
        if '逐库日期' in task and '未覆盖来源' in task:self.server.seen.add('search')
        if '访问层级' in task and '原文定位' in task:self.server.seen.add('evidence')
        self.rfile=io.BytesIO(raw)
        super().do_POST()
        self.rfile.close()

def run(exe,server,asset):
    def spec(k):
        return json.loads(subprocess.check_output(['node',str(asset),'--task',k],timeout=10))
    first,second=spec("search"),spec("evidence")
    with tempfile.TemporaryDirectory(prefix='swarm-academic-check-',ignore_cleanup_errors=True) as tmp:
        base=Path(tmp);home=base/'home';project=base/'project';home.mkdir();project.mkdir()
        env={k:v for k,v in os.environ.items() if k.upper() in {'PATH','SYSTEMROOT','COMSPEC','PATHEXT','TMP','TEMP','LOCALAPPDATA','APPDATA','PROGRAMFILES','PROGRAMFILES(X86)'}}
        env.update(HOME=tmp,USERPROFILE=tmp,SWARM_ZH_BASIC='1',CODEX_HOME=str(home),CODEX_SWARM_HOME=str(base/'state'),CODEX_SWARM_CODEX_BIN=str(exe))
        api=http.server.ThreadingHTTPServer(('127.0.0.1',0),AcademicProvider)
        api.calls=[];api.sent=[];api.seen=set()
        threading.Thread(target=api.serve_forever,daemon=True).start()
        (home/'config.toml').write_text(f"""model_provider='fixture'
model='gpt-6.3-astra'
check_for_update_on_startup=false
[model_providers.fixture]
name='Offline'
base_url='http://127.0.0.1:{api.server_port}/v1'
wire_api='responses'
requires_openai_auth=false
[features]
apps=false
[analytics]
enabled=false
[agents]
enabled=false
""",'utf8')
        try:
            with service(project,env,str(uuid.uuid4()),server) as tool:
                room=tool('open_board',project=str(project),user_requested=True,title='本地合成证据',team_name='Synthetic fixture',
                          model='gpt-6.3-astra',worker_mode='independent')['room']
                tool('view_state',room=room,mode='inline')
                version=tool('panel_status')['runtime_version']
                legacy=version.endswith('.13')
                compatible=version.endswith('.14')
                def step(spec,target):
                    if legacy:return {},spec["legacy_brief"]
                    if compatible:return {"unit":{**spec["compatible_unit"],"target":target}},spec["legacy_brief"]
                    return {"unit":{**spec["unit"],"target":target}},'Check synthetic evidence.'
                f,brief=step(first,"test search")
                n,text=step(second,"test statement")
                row=dict(name='Arin',group='核对',position="资料员",brief=brief,summary='检索记录',next_steps=[dict(summary='原文核对',text=text,**n)],**f)
                lead=tool('swarm',action='add',user_requested=True,members=[row])['added'][0]
                def waitfor(predicate):
                    for _ in range(160):
                        s=tool('team_mode',action='status')
                        if predicate(s):return s
                        time.sleep(.12)
                    raise RuntimeError(("Timeout",version,api.calls,api.seen))
                s=waitfor(lambda s:any(t['state']=='review' for t in s['tasks']) or s['completed']==2)
                # The mock assistant in team_fixture intentionally only gives a plain reply.
                # A structured implementation must hold it. The legacy coordinator checks manually.
                if legacy:
                    assert s['completed']==2 and len(api.calls)==2
                else:
                    assert s['completed']==0 and len(api.calls)==1
                    assert '结构化' in s['tasks'][0]['issue']
                    for i,record in enumerate([first,second]):
                        s=waitfor(lambda s:any(j['state']=='review' for j in s['tasks']))
                        current=s["tasks"][0]
                        assert current['id']==i+1 and current['state']=="review"
                        fields={name:"合成样例字段 "+str(j) for j,name in enumerate(record['fields'])}
                        if i:fields.update({"访问层级":"原始材料","证据关系":"支持","原文定位":"测试档案第 4 页"})
                        tool('team_mode',action='resolve',user_requested=True,room=room,revision=s['revision'],
                             job=i+1,outcome='accept',expected_head_seq=s['head_seq'],evidence="Synthetic evidence checked",
                             receipt=dict(artifact='Synthetic table '+str(i+1),checks=fields,result="pass"))
                    s=waitfor(lambda state:state['completed']==2)
                    journal=tool('team_mode',action='handover',room=room)
                    assert journal["history_total"]==2 and not journal["remaining"]
                assert not s['tasks'] and api.seen=={'search','evidence'} and len(api.calls)==2
                assert s['roster'][1]['thread_id']==lead['thread_id']
                print("PASS academic",version,"two stages, same thread, no duplicate work,", "manual review" if legacy else "plain reply held and evidence supplied")
        finally:
            api.shutdown();api.server_close()
if __name__=='__main__':
    here=Path(__file__).resolve().parents[1]
    run(Path(sys.argv[1]).resolve(),Path(sys.argv[2]).resolve(),Path(sys.argv[3]).resolve() if len(sys.argv)>3 else here/'plugins/swarm/skills/swarm/scripts/academic.mjs')
