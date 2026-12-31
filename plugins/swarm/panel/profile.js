// Shared member sheet. Profile saves are scoped to one room and instance.
// No save goes through chat and no edit sends a task to a worker.
(() => {
  "use strict";
  const css=document.createElement("style");
  css.textContent=`
.sp-sheet{--sp-fg:var(--sw-fg,var(--fg,CanvasText));--sp-hint:var(--sw-fg-muted,var(--muted,#74787c));--sp-line:var(--sw-line,var(--line,#8884));--sp-soft:color-mix(in srgb,var(--sp-fg) 5%,transparent);--sp-ink:light-dark(#86510b,#f6c674);
 box-sizing:border-box;position:fixed;inset:0;margin:auto;max-width:none;width:min(408px,calc(100vw - 16px));padding:0;
 border:1px solid var(--sp-line);background:var(--sw-card,var(--bg,Canvas));color:var(--sp-fg);border-radius:17px;
 box-shadow:0 14px 65px #0003;max-height:calc(100dvh - 16px);line-height:1.45;font-size:13px;overflow:hidden}
.sp-sheet *{box-sizing:border-box}
.sp-sheet [hidden]{display:none!important}
.sp-sheet .sp-head .sp-remove{background:none;border:none;color:var(--sw-error,var(--warn,#bb4747));padding:4px 6px;font-size:12px}
.sp-sheet .sp-confirm{padding:16px;display:grid;gap:12px;white-space:normal;overflow:auto;overflow-wrap:anywhere}
.sp-sheet .sp-confirm p{margin:0;line-height:1.65}
.sp-sheet .sp-confirm .sp-line{justify-content:flex-end}
.sp-sheet .sp-confirm .sp-retire{color:white;background:#b23c35;border-color:transparent}
.sp-sheet .sp-confirm .sp-retire:hover{background:#972e29}
.sp-sheet .sp-confirm button:disabled{opacity:.5;cursor:default}
.sp-sheet::backdrop{background:rgba(23,26,29,.27);backdrop-filter:blur(3px)}
.sp-sheet .sp-form{padding:0;border:0;display:flex;flex-direction:column;align-items:stretch;margin:0;gap:0;max-height:calc(100dvh - 19px)}
.sp-sheet .sp-main{overflow:auto;min-height:0;display:flex;flex-direction:column;align-items:stretch;gap:11px;padding:14px 16px;scrollbar-width:thin}
.sp-sheet :is(.sp-main>*,.sp-head,.sp-foot,.sp-feedback){flex:none}
.sp-sheet .sp-head,.sp-sheet .sp-foot,.sp-sheet .sp-line,.sp-sheet .sp-pair{display:flex;gap:9px;align-items:center}
.sp-sheet .sp-head{padding:12px 16px;border-bottom:1px solid var(--sp-line)}
.sp-sheet .sp-bee{flex:none;image-rendering:pixelated}
.sp-sheet .sp-ident{min-width:0;flex:1;display:grid;gap:1px}
.sp-sheet .sp-ident strong{font-size:14px;overflow-wrap:anywhere;line-height:1.3}
.sp-sheet .sp-caption,.sp-sheet .sp-hint{color:var(--sp-hint);font-size:12px;margin:0;overflow-wrap:anywhere}
.sp-sheet .sp-hint:empty,.sp-sheet .sp-feedback:empty,.sp-sheet .sp-chips:empty{display:none}
.sp-sheet .sp-field{display:grid;gap:4px;color:var(--sp-hint);font-size:12px}
.sp-sheet input,.sp-sheet select,.sp-sheet button{font:inherit;color:var(--sp-fg);border:1px solid var(--sp-line);border-radius:8px;background-color:transparent;
 padding:7px 9px;min-width:0;line-height:1.4}
.sp-sheet :is(input,select){width:100%;background:var(--sp-soft);font-size:13px}
.sp-sheet select option{background:var(--sw-card,var(--bg,Canvas));color:var(--sp-fg)}
.sp-sheet button,.sp-sheet summary{cursor:pointer}
.sp-sheet button{white-space:nowrap;flex:none}
.sp-sheet .sp-x,.sp-sheet .sp-change{border:0;padding:5px 7px;color:var(--sp-hint);background:var(--sp-soft);font-size:12px}
.sp-sheet .sp-x{border-radius:50%;width:27px;height:27px;display:grid;place-items:center;padding:0;font-size:18px;line-height:1}
.sp-sheet .sp-change{margin-left:auto;color:var(--sp-ink)}
.sp-sheet button:hover{background:color-mix(in srgb,var(--sp-fg) 10%,transparent)}
.sp-sheet .sp-save,.sp-sheet .sp-save:hover{background:#f3be53;color:#37270d;border-color:#e8ad3c;font-weight:600}
.sp-sheet :is(input,select,button,summary):focus-visible{outline:2px solid var(--sp-ink);outline-offset:1px}
.sp-sheet .sp-groups,.sp-sheet .sp-models{display:grid;gap:6px;font-size:12px;min-width:0}
.sp-sheet .sp-groups>span{color:var(--sp-hint)}
.sp-sheet .sp-chips{display:flex;flex-wrap:wrap;gap:5px}
.sp-sheet .sp-chips button{padding:4px 7px;white-space:normal;overflow-wrap:anywhere;max-width:100%}
.sp-sheet .sp-chips button[aria-pressed=true]{color:var(--sp-ink);border-color:#d9a34188;background:#e7b45b26}
.sp-sheet .sp-chips button[aria-pressed=true]:before{content:"✓ ";font-weight:600}
.sp-sheet .sp-pair{display:grid;grid-template-columns:minmax(0,1fr) minmax(82px,34%);gap:5px}
.sp-sheet .sp-pair select{font-size:12px;padding-inline:5px}
.sp-sheet .sp-models{padding-block:10px;border-block:1px solid var(--sp-line)}
.sp-sheet .sp-models strong{font-size:12px}
.sp-sheet .sp-more{color:var(--sp-hint);font-size:12px;overflow-wrap:anywhere}
.sp-sheet .sp-more p{white-space:pre-wrap;margin:4px 0}
.sp-sheet .sp-foot{padding:10px 16px;justify-content:flex-end;border-top:1px solid var(--sp-line)}
.sp-sheet .sp-foot button:first-child:not(:last-child):not(:nth-last-child(2)){margin-right:auto}
.sp-sheet .sp-feedback{font-size:12px;line-height:1.35;color:var(--sp-hint);padding:5px 16px;overflow-wrap:anywhere}
.sp-sheet .sp-feedback.sp-bad{color:var(--sw-error,var(--warn,#c85326))}
#members .sp-enabled .o2-mcol>:not(.o2-mhead):not(.sp-now),#members .sp-enabled .o2-mright{display:none!important}
  #members .sp-now{color:var(--sw-fg-muted);font-size:12px;line-height:1.55;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  #members .sp-enabled .o2-mcol{min-width:0}
  #members .o2-mgroup[data-department]{background:color-mix(in srgb,var(--dept) 6%,var(--sw-card,Canvas));
    border:1px solid color-mix(in srgb,var(--dept) 25%,transparent);border-radius:13px;margin-bottom:12px;overflow:hidden}
  #members .o2-mgroup[data-department] .o2-msec{font-size:12px;letter-spacing:normal;padding:7px 12px;
    color:var(--dept);background:color-mix(in srgb,var(--dept) 9%,transparent)}
  #members .o2-mgroup[data-department] .o2-msec:before{content:"";width:7px;height:7px;background:var(--dept);border-radius:3px}
  #members .o2-mgroup[data-department] .o2-mrow.bees{margin:0;column-gap:8px}
  #members .o2-mgroup[data-department] .o2-mrow.bees:hover{background:color-mix(in srgb,var(--dept) 9%,transparent)}
  #members .o2-mgroup[data-department] .o2-mrow+.o2-mrow{border-top:1px solid color-mix(in srgb,var(--dept) 11%,transparent)}
  #members .sp-enabled .o2-mwho{min-width:0;max-width:100%;flex-wrap:nowrap}
  #members .sp-enabled .o2-mstat{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#members .sp-enabled,.msg-av.bee{cursor:pointer}
@media(max-width:340px){.sp-sheet .sp-main{padding:10px 12px;gap:8px}.sp-sheet .sp-head,.sp-sheet .sp-foot{padding:9px 12px;gap:6px}}
`;
  document.head.append(css);
  const el=(tag,cls="",text)=>{
    const node=document.createElement(tag);
    if(cls)node.className=cls;
    if(text!=null)node.textContent=text;
    return node;
  };
  function button(title,fn,cls=""){
    const b=el("button",cls,title);b.type="button";b.addEventListener("click",fn);return b;
  }
  function bee(name){
    const image=el("img","sp-bee");image.src=window.SwarmIdentity.beeSrc(name);
    image.alt="";image.width=42;image.height=34;return image;
  }
  const status={working:"工作中",standby:"待命",queued:"等待中",review:"待核对",blocked:"受阻",closed:"已归档",retired:"已退出",active:"工作中"};
  const clip=(v,n=12)=>{
    const chars=Array.from(v||"");
    return chars.length>n?chars.slice(0,n).join("")+"…":v;
  };
  function compact(text){
    const clean=String(text??"").normalize("NFC").trim()
      .replace(/^@\S+\s+/u,"").replace(/^\[团队任务[^\]]+\]\s*/u,"")
      .replace(/^(?:【任务】|本轮任务[：:]?|当前工作[：:]?|请你|请|你负责|负责|本轮负责|正在|任务[：:])\s*/u,"")
      .split(/[\r\n。；！？;]|(?:，|, )(?=并|随后|检查|验证|完成|然后|需要|请|不要|禁止)/u)[0].trim();
    // Never promote system instructions, code or file paths to a role.
    if(/^(Only act within|Do not |No delegation|\[Direct user|[A-Za-z]:[\\/]|https?:|[<{])/i.test(clean))return "";
    return clip(clean,14);
  }
  function people(d){
    const byId=new Map((d.members??[]).map(m=>[m.name,m]));
    const roster=d.team?.roster??d.members??[];
    // Archived teams can have an empty live roster. Preserve each original
    // participant's own identity, including retired instances, for replay.
    const members=d.archived?[...roster,...[...byId.values()].filter(m=>!roster.some(r=>r.name===m.name))]:roster;
    return members.filter(m=>d.archived||m.status!=="retired").map(m=>{
      const raw=byId.get(m.name)||{};
      return {...raw,...m,position:m.position||raw.position||raw.role,
        current_work:m.current_work||raw.current_work,work_note:m.work_note||raw.work_note,
        state:d.archived?"closed":m.state||(m.status==="active"?"working":m.status),
        groups:(d.team?.groups??[]).filter(g=>g.members.includes(m.name)).map(g=>g.name)};
    });
  }
  function activity(m,d,cell=false){
    const state=d.archived?"closed":m.state||m.status;
    const lead=m.name==="coordinator";
    const task=m.task!==m.workspace&&(!lead||m.task!==d.title)?m.task:"";
    const summary=compact(m.current_work)||compact(task)||compact(m.responsibility);
    if(state==="closed"||state==="retired")return status[state];
    const work=m.work_item;
    if(work&&!lead&&["重载待核对","等待依赖","待主会话转达","等待同一部分","已暂停","离线","交付待验"].includes(work.stage)){
      const what=compact(m.current_work)||compact(work.unit?.part)||compact(work.unit?.target);
      return what&&!cell?work.stage+" · "+what:work.stage;
    }
    if(state==="standby"){
      const last=compact(m.last_work);
      const hint=last||compact(m.current_work)||compact(m.position!==m.role?m.position:"")||summary;
      return hint?(cell?hint:(last?"完成 · ":"待命 · ")+hint):"待命";
    }
    if(state==="blocked")return summary?(cell?summary:"受阻 · "+summary):"遇到阻碍";
    if(state==="review"&&d.team?.tasks?.some(j=>j.owner===m.name&&j.removed_dependencies?.length))return "待核对 · 前序成员已移出";
    if(state==="review"&&m.needs_report)return "原生回执待核对";
    if(state==="review")return summary?(cell?summary:"待核 · "+summary):"等待复核";
    if(state==="queued"){
      const item=d.team?.tasks?.find(j=>j.id===m.job_id)??d.team?.tasks?.find(j=>j.owner===m.name&&j.state==="queued");
      if(summary)return cell?summary:(d.team?.paused?"暂停 · ":"等待 · ")+summary;
      if(item?.after.length)return "等前序交付";
      return d.team?.paused?"暂停派工":"等待开始";
    }
    if(lead&&(!summary||summary==="分工、整合与验收"))return "统筹协作";
    return summary||"处理任务";
  }
  let current=null,api=null,dialog=null;
  const set=(node,text)=>{node.textContent=text};
  function sheet(title,who){
    if(dialog?.open)return;
    dialog?.remove();
    const box=dialog=el("dialog","sp-sheet");box.setAttribute("aria-label",title);
    const form=el("form","sp-form"),head=el("div","sp-head"),main=el("div","sp-main"),foot=el("div","sp-foot");
    const identity=el("div","sp-ident");
    identity.append(el("strong","",title));
    if(who){
      head.append(bee(who.name));
      identity.append(el("span","sp-caption",status[who.state]||"成员"));
    }
    const close=button("×",()=>box.close(),"sp-x");close.setAttribute("aria-label","关闭详情");
    head.append(identity,close);
    const feedback=el("div","sp-feedback");feedback.setAttribute("role","status");
    form.append(head,main,feedback,foot);box.append(form);document.body.append(box);
    const inputs=[];
    function field(label,initial="",max=32,placeholder=""){
      const row=el("label","sp-field"),input=el("input");
      input.type="text";input.maxLength=max;input.autocomplete="off";
      input.value=initial;input.placeholder=placeholder;input.setAttribute("aria-label",label);
      row.append(el("span","",label),input);main.append(row);inputs.push(input);return input;
    }
    function notice(message,bad=false){
      set(feedback,message);feedback.classList.toggle("sp-bad",bad);
    }
    function show(push){
      if(push){
        const save=el("button","sp-save","保存");save.type="submit";foot.append(save);
        form.addEventListener("submit",async e=>{
          e.preventDefault();
          if(save.disabled||foot.hidden)return;
          save.disabled=true;notice("正在保存…");
          let saved=false;
          try{
            const result=await push();
            if(!result){notice("没有改动");return}
            if(!result.saved)throw Error("未确认保存，请刷新后核对");
            saved=true;
            if(box.open)box.close();
            api.notice(result.next_turn?"已保存，下次执行使用新模型设置":"已保存");
            try{await api.refresh()}catch{api.notice("资料已保存，等待看板重新同步")}
          }catch(err){
            const message=String(err.message||err);
            notice(message.includes("TEAM_CHANGED")?"分工已更新，请重新打开资料后再改。":clip(message,130),true);
          }finally{if(!saved)save.disabled=false}
        });
      }else foot.append(button("关闭",()=>box.close()));
      box.addEventListener("close",()=>{box.remove();if(dialog===box)dialog=null},{once:true});
      box.showModal();
      const first=inputs.find(x=>!x.disabled);if(first)first.focus({preventScroll:true});
    }
    return {box,main,foot,field,show,notice};
  }
  function editGroups(){
    const d=current;
    if(!d?.team?.enabled||d.archived||!d.profile_editor)return;
    return window.SwarmGroups.edit({d,api,sheet,people,el,button,bee});
  }
  function editTeam(){
    const d=current,t=d?.team;
    if(!t||!d.profile_editor||d.archived||!t.enabled)return;
    const ui=sheet("团队资料");if(!ui)return;
    const name=ui.field("团队名称",t.team_name||"",36,"输入中文或英文队名");
    const label=ui.field("分类称呼",t.group_label||"",16,"由主 Agent 按任务决定");
    ui.main.append(el("p","sp-hint","分类称呼可以用「制作环节」「负责模块」等。点队名旁的「分组」可批量调整成员。"));
    ui.show(async()=>{
      const patch={room:d.room,revision:t.revision};
      if(!name.value.trim())throw Error("请填写团队名称。");
      if(name.value.trim()!==t.team_name)patch.team_name=name.value.trim();
      if(label.value.trim()!==(t.group_label||""))patch.group_label=label.value.trim();
      if(patch.group_label===undefined&&patch.team_name===undefined)return;
      return api.call("edit_team",patch);
    });
  }
  function modelFields(ui,d,m,patch){
    const area=el("div","sp-models"),head=el("div","sp-line");
    const settings=el("span","sp-caption",window.SwarmEffort.model(m));
    const info=el("p","sp-hint",m.next_settings?"已保存，等待下一轮工作端回传。":"");
    area.append(head,settings,info);ui.main.append(area);
    head.append(el("strong","","模型与思考强度"));
    if(m.name==="coordinator"){set(info,"主会话请在 Codex 输入框调整。");return}
    if(m.worker_mode==="native"){
      set(info,"原生子智能体的模型和思考强度由 Codex 管理。指令通过主会话转达。");return;
    }
    if(m.state==="blocked"){set(info,"先处理工作端异常。修改资料不会重试任务。");return}
    let selections=null;
    const load=button("调整",async()=>{
      if(load.disabled)return;
      load.disabled=true;set(load,"读取中…");
      try{
        const out=await api.call("member_models",{room:d.room,instance_id:m.instance_id});
        if(!ui.box.open)return;
        if(!out?.models?.length)throw Error("工作端暂未提供可选档位，可继续编辑其他资料。");
        const model=el("select"),level=el("select");model.setAttribute("aria-label","模型");level.setAttribute("aria-label","思考强度");
        function option(select,label,value){const o=el("option","",label);o.value=value;select.append(o)}
        option(model,"选择模型","");
        for(const row of out.models)option(model,row.label===row.model?row.label:row.label+" · "+row.model,row.model);
        function populate(){
          const row=out.models.find(x=>x.model===model.value);
          level.replaceChildren();option(level,"选择强度","");
          for(const v of row?.efforts||[])option(level,window.SwarmEffort.label(v),v);
          if(row?.efforts.includes(m.effort))level.value=m.effort;
          level.disabled=!row;
        }
        model.value=out.models.some(x=>x.model===m.model)?m.model:"";populate();
        const initial=[model.value,level.value];
        model.addEventListener("change",populate);
        const pair=el("div","sp-pair");pair.append(model,level);settings.after(pair);load.remove();
        set(info,"保存后从下一次执行生效，不中断当前任务。");
        selections=()=>{
          if(model.value===initial[0]&&level.value===initial[1])return;
          if(!model.value||!level.value)throw Error("请选择工作端支持的模型和思考强度。");
          patch.model=model.value;patch.effort=level.value;
        };
        model.focus();
      }catch{load.disabled=false;set(load,"重试");set(info,"暂时读不到可选模型，其他资料仍可修改。")}
    },"sp-change");
    head.append(load);
    return ()=>selections?.();
  }
  function removal(ui,d,m){
    const {box,main,foot}=ui,head=box.querySelector(".sp-head");
    const remove=button("移出团队",()=>{
      const save=foot.querySelector(".sp-save");
      if(save?.disabled)return;
      const pane=el("div","sp-confirm"),actions=el("div","sp-line");
      const runningNative=m.worker_mode==="native"&&m.state==="working";
      const message=el("p","",runningNative?"将请求主会话先中断 "+m.name+" 的原生任务，确认停止后再移出。":
        m.worker_mode==="native"?"从看板移出 "+m.name+"，保留原生子智能体的历史。":
        "将移出 "+m.name+"，停止这名成员的任务。其他成员、房间记录和已有文件都会保留。");
      const feedback=el("p","sp-hint");feedback.setAttribute("role","alert");
      const back=button("取消",()=>{
        pane.remove();main.hidden=foot.hidden=remove.hidden=false;
        remove.focus({preventScroll:true});
      });
      const submit=button("确认移出",async()=>{
        if(submit.disabled)return;
        submit.disabled=back.disabled=true;feedback.textContent="正在移出 "+m.name+"…";
        try{
          if(runningNative){
            if(!api.send||!m.native_path)throw Error("请在主会话要求中断并移出该原生子智能体。");
            await api.send("$swarm 请核对本房间 "+d.room+" 的 "+m.instance_id+" 仍绑定到 "+m.native_path+
              "，仅中断并移出这一位原生子智能体。先用 interrupt_agent，再 native_sync 确认停止后用 team_mode remove，保留其余成员。");
            if(box.open)box.close();api.notice("移出请求已交给主会话，等待停止确认。");return;
          }
          const result=await api.call("remove_member",{room:d.room,revision:d.team.revision,instance_id:m.instance_id});
          if(result?.removed!==m.instance_id)throw Error("未确认移出结果，请查看最新名单。");
          if(box.open)box.close();
          api.notice("已将 "+m.name+" 移出团队");
          try{await api.refresh(result.board)}catch{api.notice("已移出成员，等待看板更新")}
        }catch(err){
          const reason=String(err.message||err);
          feedback.textContent=reason.includes("TEAM_CHANGED")?"分工已变化，请重新打开成员资料核对。":clip(reason,140);
          submit.disabled=back.disabled=false;
        }
      },"sp-retire");
      pane.append(message,feedback,actions);actions.append(back,submit);
      main.hidden=foot.hidden=remove.hidden=true;
      ui.notice("");main.after(pane);back.focus({preventScroll:true});
    },"sp-remove");
    remove.setAttribute("aria-label","将 "+m.name+" 移出团队");
    head.querySelector(".sp-x").before(remove);
  }
  function open(name){
    const d=current;if(!d)return;
    const m=people(d).find(x=>x.name===name||x.route===name||x.agent_id===name);
    if(!m)return;
    const lead=m.name==="coordinator",editable=d.profile_editor&&!d.archived&&(!d.team||d.team.enabled);
    const ui=sheet((lead?"协调者":m.name)+" · "+activity(m,d),m);if(!ui)return;
    if(!lead&&m.worker_mode){
      const detail=m.worker_mode==="native"?"原生子智能体"+(m.native_nickname?" · Codex 昵称 "+m.native_nickname:""):"独立线程";
      ui.main.append(el("p","sp-hint",detail));
    }
    if(!lead&&m.work_item&&window.SwarmWork){
      const w=m.work_item;
      const lines=[w.academic_stage&&"研究环节 · "+w.academic_stage,w.unit&&window.SwarmWork.labelUnit(w.unit),w.reason,
        w.proof?.length&&"验收依据 · "+w.proof.join("、"),w.next&&"下一项 T"+w.next.job+" · "+w.next.summary,
        w.report&&"待核对 · "+w.report.artifact,
        w.report?.before&&w.report?.after?w.report.before+" → "+w.report.after:null,
        ...(w.report?Object.entries(w.report.checks||{}).map(([key,value])=>key+" · "+value):[]),
        w.last&&"最近交付 T"+w.last.job,...window.SwarmWork.summarizeReceipt(w.last)].filter(Boolean);
      const details=el("details","sp-more");
      const body=el("div","sp-hint",lines.join("\n"));
      body.style.whiteSpace="pre-line";body.style.overflowWrap="anywhere";
      details.append(el("summary","",d.archived?"交付记录":w.stage+" · 工作与证据"),body);
      details.open=!!w.report||w.stage==="重载待核对";
      if(lines.length)ui.main.append(details);
    }
    if(editable&&!lead&&d.team?.enabled&&m.instance_id)removal(ui,d,m);
    const patch={room:d.room,instance_id:m.instance_id,profile_version:m.profile_version||0,
      original_model:m.model,original_effort:m.effort??null,...(d.team?{revision:d.team.revision}:{})};
    let rename,job,work,selectSettings;
    const custom=m.position&&m.position!==m.role?m.position:"";
    if(editable){
      if(!lead)rename=ui.field("名字",m.name,24,"中文或英文，可用 @ 点名");
      job=ui.field("岗位",custom,32,lead?"协调者":"这位成员负责的专业职能");
      work=ui.field("当前工作",m.work_note||"",32,activity(m,d));
      if(!lead&&d.team){
        const label=d.team.group_label||"协作分类",chosen=new Set(m.groups);
        const section=el("div","sp-groups"),chips=el("div","sp-chips");
        const addField=el("input");addField.setAttribute("aria-label","新增分类");
        addField.maxLength=24;addField.placeholder="输入新的分类名称";
        const available=new Set(d.team.groups.map(g=>g.name));
        function fill(){
          chips.replaceChildren();
          for(const n of available){
            const b=button(n,()=>{if(chosen.has(n))chosen.delete(n);else chosen.add(n);b.setAttribute("aria-pressed",String(chosen.has(n)))});
            b.setAttribute("aria-pressed",String(chosen.has(n)));chips.append(b);
          }
        }
        function add(){
          const value=addField.value.trim();if(!value)return;
          if(/[@#\r\n\t]/.test(value)){ui.notice("分类请使用普通文字。",true);return}
          available.add(value);chosen.add(value);addField.value="";fill();ui.notice("");
        }
        addField.addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.isComposing){e.preventDefault();add()}});
        const line=el("div","sp-line");line.append(addField,button("添加",add,"sp-change"));
        section.append(el("span","",label),chips,line);ui.main.append(section);fill();
        selectSettings=p=>{
          if(addField.value.trim()){add();if(addField.value.trim())throw Error("请检查分类名称。")}
          if(chosen.size!==m.groups.length||m.groups.some(g=>!chosen.has(g)))p.groups=Array.from(chosen);
        };
      }
    }else{
      ui.main.append(el("p","sp-hint",[m.position,m.groups.join(" · "),window.SwarmEffort.model(m)].filter(Boolean).join(" · ")));
      if(!d.archived)ui.main.append(el("p","sp-hint","当前连接未加载编辑工具。请在新版蜂群看板中修改。"));
    }
    const settings=editable?modelFields(ui,d,m,patch):null;
    const extra=el("details","sp-more");extra.append(el("summary","","完整分工与待办"));
    const lines=[m.task,m.responsibility!==m.task?m.responsibility:null].filter(Boolean);
    for(const task of d.team?.tasks||[])if(task.owner===m.name&&task.state==="queued"&&task.text!==m.task)lines.push("待办 · "+task.text);
    if(m.last_error_code)lines.push("受阻 · "+m.last_error_code);
    extra.append(el("p","",lines.join("\n")||"尚未分配任务"));ui.main.append(extra);
    if(!d.archived&&api.message)ui.foot.append(button(lead?"发给主会话":m.worker_mode==="native"?"主会话转达":"私信",()=>{
      const live=current?.room===d.room&&!current.archived&&people(current).find(x=>m.instance_id?
        x.instance_id===m.instance_id:(m.agent_id?x.agent_id===m.agent_id:x.name===m.name));
      if(!live){ui.notice("这位成员已离队，请重新选择收件人。",true);return}
      ui.box.close();api.message(live);
    }));
    if(editable)ui.foot.append(button("取消",()=>ui.box.close()));
    ui.show(editable?async()=>{
      const value={...patch};
      if(rename&&rename.value.trim()!==m.name){
        const n=rename.value.trim().normalize("NFC");
        if(!/^(?:[a-z0-9][a-z0-9_-]{0,23}|[\p{Script=Han}][\p{Script=Han}a-z0-9_-]{0,23})$/iu.test(n))throw Error("请输入中文名或英文名，去掉空格和 @。");
        value.name=n;
      }
      if(job.value.trim()!==custom)value.position=job.value.trim();
      if(work.value.trim()!==(m.work_note||""))value.current_work=work.value.trim();
      selectSettings?.(value);
      delete patch.model;delete patch.effort;settings?.();
      if(patch.model){value.model=patch.model;value.effort=patch.effort}
      if(!["name","position","current_work","model","groups"].some(k=>Object.hasOwn(value,k)))return;
      return api.call("edit_member",value);
    }:null);
  }
  function reflect(){
    if(!current?.profile_editor)return;
    const entries=people(current);
    document.querySelectorAll("#members .o2-mgroup .o2-msec>span").forEach(title=>{
      const group=title.textContent;
      const box=title.closest(".o2-mgroup");
      if(!current.team?.groups?.some(g=>g.name===group))return;
      if(box.dataset.department!==group)box.dataset.department=group;
      box.style.setProperty("--dept",window.SwarmScope.tone(group));
    });
    document.querySelectorAll("#members [data-open-member]").forEach(row=>{
      const n=row.getAttribute("data-open-member"),m=entries.find(x=>x.name===n||x.route===n);
      if(!m)return;
      const head=row.querySelector(".o2-mhead");if(!head)return;
      let line=row.querySelector(".sp-now");
      if(!line){line=el("div","sp-now");head.after(line)}
      const primary=row.closest(".o2-mgroup")?.dataset.department;
      const next=[m.position&&m.position!==m.role?m.position:null,window.SwarmScope.labels(m.name).filter(n=>n!==primary).join(" / "),activity(m,current)].filter(Boolean).join(" · ");
      if(line.textContent!==next)set(line,next);
      row.classList.add("sp-enabled");
      const label="查看 "+m.name+" 的资料和分工\n"+next;
      const hay=[m.name,m.position,...m.groups,m.model,m.state,m.current_work,m.task].filter(Boolean).join(" ");
      if(row.dataset.mhay!==hay)row.dataset.mhay=hay;
      if(row.title!==label)row.title=label;
    });
  }
  let observer;
  function bind(d,actions){
    current=d;api=actions;window.SwarmScope.sync(d);
    const list=document.getElementById("members");
    if(list&&!observer){
      observer=new MutationObserver(reflect);
      observer.observe(list,{childList:true,subtree:true});
    }
    reflect();
    window.SwarmComb?.render(d);
  }
  document.addEventListener("click",e=>{
    if(!current?.profile_editor||e.target.closest?.(".sp-sheet"))return;
    const area=e.target.closest?.(".msg-av.bee,#members [data-open-member],#graph .node[data-conv],#hive [data-n],#hive [data-bee],.avatar[data-person],#graph [data-person]");
    if(!area)return;
    const n=area.dataset.openMember||area.dataset.conv||area.dataset.n||area.dataset.bee||area.dataset.person||
      area.closest("article")?.querySelector(".msg-author")?.textContent.replace(/^@/,"");
    if(!n||!people(current).some(x=>x.name===n||x.route===n||x.agent_id===n))return;
    e.preventDefault();e.stopImmediatePropagation();open(n);
  },true);
  function memberSections(entries){
    const map=new Map(entries);
    const list=entries.map(([name])=>({name}));
    return window.SwarmIdentity.sections(list,current?.team?.groups,window.SwarmScope.name)
      .map(([name,members])=>[name,members.map(m=>[m.name,map.get(m.name)])]);
  }
  window.SwarmProfile=Object.freeze({activity,people,clip,open,editTeam,editGroups,bind,bee,el,button,status,memberSections});
})();
