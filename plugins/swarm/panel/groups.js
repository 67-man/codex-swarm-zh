// Edit one draft for the whole team. Keep the opening revision across polls.
(() => {
  "use strict";
  const css=`
.sp-sheet.sg-editor .sg-label,.sp-sheet.sg-editor .sg-name{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px;align-items:end}
.sp-sheet.sg-editor .sg-label{grid-template-columns:minmax(0,1fr) auto auto}
.sp-sheet.sg-editor .sg-label button[aria-pressed=true],.sp-sheet.sg-editor .sg-tabs button[aria-pressed=true]{
 color:var(--sp-ink);border-color:currentColor;background:color-mix(in srgb,var(--sp-ink) 9%,transparent)}
.sp-sheet.sg-editor .sg-head{display:flex;align-items:center;justify-content:space-between;gap:6px;
 border-top:1px solid var(--sp-line);padding-top:10px}
.sp-sheet.sg-editor .sg-tabs{display:flex;gap:5px;flex-wrap:wrap}
.sp-sheet.sg-editor .sg-tabs button{display:flex;align-items:center;gap:5px;max-width:100%;padding:5px 8px}
.sp-sheet.sg-editor .sg-tabs span{min-width:0;overflow:hidden;text-overflow:ellipsis}
.sp-sheet.sg-editor .sg-tabs small{font-size:11px;font-variant-numeric:tabular-nums}
.sp-sheet.sg-editor .sg-tabs:empty,.sp-sheet.sg-editor [hidden]{display:none!important}
.sp-sheet.sg-editor .sg-pane{display:grid;gap:8px;min-width:0}
.sp-sheet.sg-editor .sg-list{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(115px,100%),1fr));gap:5px}
.sp-sheet.sg-editor .sg-choice{display:flex;align-items:center;gap:5px;min-width:0;cursor:pointer;
 border:1px solid var(--sp-line);border-radius:9px;padding:6px;min-height:36px}
.sp-sheet.sg-editor .sg-choice:has(:checked){border-color:color-mix(in srgb,var(--sp-ink) 55%,transparent);
 background:color-mix(in srgb,var(--sp-ink) 7%,transparent)}
.sp-sheet.sg-editor .sg-choice input{appearance:auto;accent-color:var(--sp-ink);margin:0;padding:0;flex:none;width:14px;height:14px}
.sp-sheet.sg-editor .sg-choice span{overflow-wrap:anywhere;min-width:0;font-size:12px}
.sp-sheet.sg-editor .sg-choice img{width:22px;height:18px}
.sp-sheet.sg-editor button:disabled{opacity:.5;cursor:default}
@media(max-width:275px){.sp-sheet.sg-editor .sg-label{grid-template-columns:1fr 1fr}.sp-sheet.sg-editor .sp-field{grid-column:1/-1}}
`;
  function edit({d,api,sheet,people,el,button,bee}){
    const team=d?.team;
    if(!d?.profile_editor||d.archived||!team?.enabled||team.closed_at_ms)return;
    const ui=sheet("管理分组");
    if(!ui)return;
    const {room}=d,{revision}=team;
    const members=new Map(),routes=new Map();
    for(const m of people(d)){
      const route=m.route||m.name;
      if(route==="coordinator"||m.name==="coordinator"||m.state==="retired"||m.status==="retired")continue;
      members.set(route,m);
      routes.set(m.name,route);
    }
    ui.box.classList.add("sg-editor");
    ui.box.append(el("style","",css));
    const label=ui.field("分组称呼",team.group_label||"",16,"自定义");
    const labelRow=el("div","sg-label");
    ui.main.append(labelRow);
    labelRow.append(label.parentElement);
    const presets=["部门","小组"].map(text=>button(text,()=>{
      label.value=text;updateLabel();ui.notice("");
    }));
    function updateLabel(){
      for(const b of presets)b.setAttribute("aria-pressed",String(label.value.trim()===b.textContent));
    }
    labelRow.append(...presets);label.addEventListener("input",updateLabel);updateLabel();

    const head=el("div","sg-head"),tabs=el("div","sg-tabs"),pane=el("div","sg-pane");
    const title=el("strong"),name=el("input"),list=el("div","sg-list");
    const groups=[],checks=new Map();
    let active;
    const add=button("＋ 新增分组",()=>select(create("",[]),true),"sp-change");
    head.append(title,add);
    name.type="text";name.maxLength=24;name.autocomplete="off";name.placeholder="分组名称";
    name.setAttribute("aria-label","分组名称");
    name.addEventListener("input",()=>{
      active.name=name.value;updateTab(active);
    });
    const remove=button("移除分组",()=>{
      const index=groups.indexOf(active);
      active.tab.remove();groups.splice(index,1);
      select(groups[index]||groups.at(-1));
      (active?.tab||add).focus();
    });
    const row=el("div","sg-name");row.append(name,remove);
    list.setAttribute("role","group");list.setAttribute("aria-label","组内成员");
    for(const [route,m] of members){
      const choice=el("label","sg-choice"),check=el("input");
      check.type="checkbox";check.value=route;
      check.addEventListener("change",()=>{
        if(check.checked)active.members.add(route);else active.members.delete(route);
        updateTab(active);
      });
      checks.set(route,check);
      choice.append(check,bee(m.name),el("span","",m.name));list.append(choice);
    }
    pane.append(row,list);
    ui.main.append(head,tabs,pane,el("p","sp-hint","成员可加入多个组。移除分组不会删除成员。"));
    ui.main.addEventListener("input",()=>ui.notice(""));
    ui.foot.append(button("取消",()=>ui.box.close()));

    // Only change captions and checkbox states. Focus and unsaved input survive edits.
    function updateTab(group){
      group.caption.textContent=group.name.trim()||"未命名";
      group.tab.title=group.caption.textContent;
      group.count.textContent=String(group.members.size);
    }
    function create(value,ids){
      const selected=new Set(ids.map(id=>routes.get(id)??id).filter(route=>members.has(route)));
      const group={name:value,members:selected,caption:el("span"),count:el("small")};
      group.tab=button("",()=>select(group));
      group.tab.append(group.caption,group.count);
      tabs.append(group.tab);groups.push(group);updateTab(group);
      return group;
    }
    function select(group,focus=false){
      active=group;
      title.textContent=groups.length?"分组 · "+groups.length:members.size?"暂无分组":"暂无可分组成员";
      add.disabled=!members.size||groups.length>=16;
      pane.hidden=!group;
      ui.notice("");
      if(!group)return;
      for(const g of groups)g.tab.setAttribute("aria-pressed",String(g===group));
      name.value=group.name;
      for(const [route,check] of checks)check.checked=group.members.has(route);
      if(focus)name.focus();
    }
    for(const group of team.groups||[])create(group.name,group.members);
    select(groups.find(g=>g.name===window.SwarmScope?.name)||groups[0]);
    const snapshot=()=>groups.map(g=>({name:g.name.trim(),members:[...g.members]}));
    const before=JSON.stringify(snapshot());
    ui.show(async()=>{
      if(d.archived||!d.profile_editor||!team.enabled||team.closed_at_ms)throw Error("历史团队不能编辑。");
      const group_label=label.value.trim();
      if(group_label.length>16||/[\p{Cc}\p{Cf}]/u.test(group_label)){
        label.focus();throw Error("请使用 16 字以内的普通文字作为称呼。");
      }
      const names=new Set();
      for(const group of groups){
        const key=group.name.trim().normalize("NFC");
        if(!key||key.length>24||/[@#\r\n\t]/.test(key)){
          select(group,true);throw Error("请填写 24 字以内的组名，不含 @ 或 #。");
        }
        if(names.has(key)){select(group,true);throw Error("分组名称不能重复。")}
        names.add(key);
        if(!group.members.size){
          select(group);(list.querySelector("input")||remove).focus();
          throw Error("请为「"+key+"」至少选择一名成员。");
        }
      }
      const next=snapshot();
      if(group_label===(team.group_label||"")&&JSON.stringify(next)===before)return;
      ui.main.inert=true;
      try{return await api.call("edit_team",{room,revision,group_label,groups:next})}
      finally{ui.main.inert=false}
    });
  }
  window.SwarmGroups=Object.freeze({edit});
})();
