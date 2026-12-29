// Shared by the standard panel and the optional local adapter.
(()=>{
  const labels=Object.freeze({none:"无",minimal:"最低",low:"低",medium:"中",high:"高",xhigh:"特高",max:"Max",ultra:"Ultra",persistent:"持续 ∞"});
  const label=v=>Object.hasOwn(labels,v)?labels[v]:"未报告";
  const describe=m=>{
    if(!m)return "未报告";
    const requested=m.effort,actual=m.reported_effort;
    if(m.next_settings)return label(requested)+" · 下次执行";
    if(m.name==="coordinator")return label(actual||requested);
    if(actual&&requested&&actual!==requested)return label(actual)+"（请求 "+label(requested)+"）";
    if(actual)return label(actual)+" · 已回传";
    return requested?label(requested)+" · 已请求":"未报告";
  };
  const model=m=>(m.model||"模型未报告")+" · 思考强度 "+describe(m);
  // Keep full requested / reported settings on the member's detail and tooltip.
  function compact(m){
    if(m.next_settings)return label(m.effort)+"*";
    const value=m.reported_effort||m.effort;
    if(!value)return "—";
    const suffix=m.name==="coordinator"?"":!m.reported_effort?"*":
      m.effort&&m.reported_effort!==m.effort?"!":"";
    return label(value)+suffix;
  }
  window.SwarmEffort=Object.freeze({model,describe,compact,label});
})();
