// Local consistency checks. No network, model, thread, clipboard or arbitrary path lookup.
import {z} from "zod/v4";
import {weakLocation} from "./shared/academic.js";
const text=(n=500)=>z.string().trim().min(1).max(n);
const id=text(64).regex(/^[\p{L}\p{N}][\p{L}\p{N}._:-]*$/u);
const count=z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const day=z.iso.date();
const source=z.strictObject({
  id,title:text(700),authors:z.array(text(180)).max(500).optional(),year:z.number().int().min(-5000).max(9999).optional(),
  venue:text(360).optional(),volume:text(80).optional(),issue:text(80).optional(),pages:text(80).optional(),publisher:text(240).optional(),
  type:z.enum(["article-journal","paper-conference","book","chapter","thesis","report","dataset","manuscript","article","webpage"]).optional(),
  doi:text(300).optional(),pmid:text(24).optional(),arxiv:text(80).optional(),url:text(1800).optional(),archive:text(400).optional(),
  version:text(120).optional(),study:id.optional(),checked_on:day.optional(),verified:z.boolean().default(false),
  access:z.enum(["full","primary","abstract","metadata","none"]),
  status:z.enum(["published","preprint","archival","corrected","retracted","unknown"]),
  update:text().optional()
});
const excerpt=z.strictObject({source:id,locator:text(300),text:text(40000)});
const link=z.strictObject({source:id,locator:text(300),quote:text(2000).optional(),relation:z.enum(["supports","contradicts","context","uncertain"]),finding:text(1200)});
const claim=z.strictObject({
  id,statement:text(1500),verdict:z.enum(["supported","contradicted","mixed","insufficient","hypothesis"]),
  inference:z.enum(["descriptive","association","causal","theoretical","interpretation"]).optional(),
  identification:text(850).optional(),limits:text(1000),evidence:z.array(link).max(5000)
});
const search=z.strictObject({database:text(160),date:day,query:text(8000),filters:text(1000),hits:count});
const flow=z.strictObject({
  identified:count,duplicates:count,other_removed:count,screened:count,excluded_initial:count,
  sought:count,unavailable:count,assessed:count,exclusions:z.array(z.strictObject({reason:text(400),count})).max(500),
  included_reports:count,included_studies:count
});
const estimate=z.strictObject({
  claim:id,source:id,measure:text(140),value:z.number().finite(),unit:text(80),n:count.positive(),
  lower:z.number().finite().optional(),upper:z.number().finite().optional(),level:z.number().gt(0).lt(1).optional(),
  p:z.number().min(0).max(1).optional(),method:text(600)
});
export const ledgerSchema=z.strictObject({
  question:text(1000),sources:z.array(source).max(50000),claims:z.array(claim).min(1).max(50000),
  searches:z.array(search).max(5000).optional(),flow:flow.optional(),estimates:z.array(estimate).max(50000).optional(),
  citations:z.array(id).max(100000).optional(),excerpts:z.array(excerpt).max(20000).optional()
});
export type Ledger=z.infer<typeof ledgerSchema>;
export const template={question:"",sources:[],claims:[]};
export const note="只检查记录之间的一致性。没有联网核验来源、读取论文全文、复算原始数据或替代同行评审。";
export function normalizeDOI(value:string){
  let doi=value.trim().replace(/^doi\s*:\s*/i,"");
  if(/^https?:\/\/(?:dx\.)?doi\.org\//i.test(doi)){
    doi=doi.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i,"").split(/[?#]/,1)[0];
    try{doi=decodeURIComponent(doi)}catch{return ""}
  }
  return /^10\.[0-9]{4,9}\/[^\s\x00-\x1f\x7f]+$/i.test(doi)?doi.toLowerCase():"";
}
export function normalizeArxiv(value:string){
  const a=value.trim().replace(/^(?:arxiv:\s*|https?:\/\/arxiv.org\/(?:abs|pdf)\/)/i,"").replace(/\.pdf$/i,"");
  if(!/^(?:\d{4}\.\d{4,5}|[a-z]+(?:[.\-][a-z]+)*\/\d{7})(?:v[1-9]\d*)?$/i.test(a))return "";
  return a.replace(/v\d+$/i,"").toLowerCase();
}
const normalize=(s:string)=>s.normalize("NFKC").toLowerCase().replace(/[\s\p{P}]+/gu,"");
const placeholder=(s:string)=>/^(?:空|补充|待查|待填|待补|待核|待定|占位|示例|未知|不详|来源|原文|见原文|见上|同上|参见原文|无|未填写|x+|tbd|todo|n\/a|unknown|placeholder|none|null|[-—.?…]+)$/iu.test(s.trim());
const lines=(s:string)=>s.replace(/[\x00-\x1f\x7f]+/g," ").trim();
type Issue={severity:"error"|"review";code:string;at:string;message:string};
type Source=Ledger["sources"][number];
const refId=(s:string)=>s.normalize("NFKC").toLowerCase();
const usable=(s:Source)=>s.verified&&!!s.checked_on&&s.status!=="retracted"&&s.status!=="unknown"&&["full","primary"].includes(s.access);
// Only an explicit study identifier can link publications to a shared study.

export function auditLedger(d:Ledger,today=new Date().toISOString().slice(0,10)){
  const issues:Issue[]=[];
  const flag=(code:string,at:string,message:string,severity:Issue["severity"]="error")=>issues.push({severity,code,at,message});
  const review=(code:string,at:string,message:string)=>flag(code,at,message,"review");
  const src=new Map<string,Source>(),citations=new Set<string>(),claimKeys=new Map<string,Set<string>>();
  const persistent=new Map<string,string>(),titles=new Map<string,string>();
  const passages=new Map<string,string[]>();
  const normalizeQuote=(s:string)=>s.normalize("NFC").replace(/\s+/gu," ").trim();
  const passageId=(s:string,at:string)=>JSON.stringify([refId(s),normalizeQuote(at)]);
  let quotations=0,matched=0;
  const checks:Array<{claim:string;supports:string[];contradicts:string[];studies:number;unmapped_sources:number}>=[];
  if(placeholder(d.question))flag("QUESTION","question","研究问题不能为空或使用占位符。");
  for(const [i,s] of d.sources.entries()){
    const a="sources["+i+"]",k=refId(s.id);
    if(src.has(k)){flag("SOURCE_ID",a,"来源编号重复，检查大小写和全半角。");continue}
    src.set(k,s);
    if(placeholder(s.title))flag("SOURCE_TITLE",a,"缺少可识别的来源标题。");
    if(!s.doi&&!s.pmid&&!s.arxiv&&!s.url&&!s.archive)flag("SOURCE_LOCATOR",a,"需有稳定标识、可追溯网址、资料编号或档案定位。");
    if(s.archive&&placeholder(s.archive))flag("ARCHIVE",a,"馆藏或本地材料定位仍是占位符。");
    if(s.url){
      try{
        const url=new URL(s.url);
        if(!/^https?:$/.test(url.protocol)||url.username||url.password)throw Error();
      }catch{flag("URL",a,"只接受不含登录信息的 HTTP 或 HTTPS 文献地址。")}
    }
    if(s.verified&&!s.checked_on)flag("CHECKED_ON",a,"已核对的来源须记录实际核对日期。");
    if(s.checked_on&&s.checked_on>today)flag("FUTURE_DATE",a,"核对日期不能在未来。");
    if(!s.verified||s.status==="unknown")review("UNVERIFIED",a,"尚未完成来源或版本核查。");
    if(!s.authors?.length||s.year===undefined)review("BIBLIOGRAPHY",a,"作者或年份缺失。佚名、无日期及特殊史料可人工说明。");
    if(s.status==="preprint")review("PREPRINT",a,"区分预印本与正式版，核对是否有更新。");
    if(s.status==="corrected"&&!s.update)flag("CORRECTION",a,"需记录更正位置及对结论的影响。");
    if(s.status==="retracted")review("RETRACTED_SOURCE",a,"仅作背景，不能作为有效支持或反驳依据。");
    if(s.access==="abstract")review("ABSTRACT",a,"仅查到摘要，保留为初步线索，不计入核过全文的证据。");
    const namespaced=new Set<string>();
    const asDOI=s.url&&/^https?:\/\/(?:dx\.)?doi\.org\//i.test(s.url)?normalizeDOI(s.url):undefined;
    const fromArxiv=s.url&&/^https?:\/\/arxiv\.org\/(?:pdf|abs)\//i.test(s.url)?normalizeArxiv(s.url):undefined;
    const pmid=s.pmid?.replace(/^pmid\s*:\s*/i,"");
    const fromPubmed=s.url?.match(/^https?:\/\/pubmed\.ncbi\.nlm\.nih\.gov\/([1-9]\d*)(?:[/?#]|$)/i)?.[1];
    for(const [tag,raw,normalized,via] of [
      ["DOI",s.doi,s.doi?normalizeDOI(s.doi):undefined,asDOI],
      ["ARXIV",s.arxiv,s.arxiv?normalizeArxiv(s.arxiv):undefined,fromArxiv],
      ["PMID",s.pmid,pmid&&/^[1-9]\d*$/.test(pmid)?pmid:undefined,fromPubmed]
    ] as const){
      if((raw&&!normalized)||via==="")flag("FORMAT_"+tag,a,tag+" 格式异常，请核对原始标识。");
      if(normalized&&via&&normalized!==via)flag("CONFLICT_"+tag,a,"标识与网址中的标识不一致。");
      if(normalized||via)namespaced.add(tag+":"+(normalized||via));
    }
    for(const key of namespaced){
      const prev=persistent.get(key);
      if(prev)flag("DUPLICATE_ID",a,"与 "+prev+" 的稳定标识重复。将同一成果的不同版本关联核对后再合并。");
      else persistent.set(key,s.id);
    }
    const title=normalize(s.title);
    if(title&&titles.has(title))review("SIMILAR_TITLE",a,"与 "+titles.get(title)+" 标题相同。确认版本和样本是否重叠。");
    else if(title)titles.set(title,s.id);
  }
  for(const [i,p] of (d.excerpts??[]).entries()){
    if(!src.has(refId(p.source))){flag("EXCERPT_SOURCE","excerpts["+i+"]","摘录指向不存在的来源。");continue}
    const key=passageId(p.source,p.locator),chunks=passages.get(key)??[];
    chunks.push(normalizeQuote(p.text));passages.set(key,chunks);
  }
  for(const [i,c] of d.claims.entries()){
    const a="claims["+i+"]",key=refId(c.id);
    if(claimKeys.has(key))flag("CLAIM_ID",a,"主张编号重复。");
    if(placeholder(c.statement)||placeholder(c.limits))flag("CLAIM_TEXT",a,"请提供明确主张与适用边界。");
    const cited=new Set<string>(),studies=new Map<string,string>(),seen=new Set<string>();
    const positive=new Set<string>(),negative=new Set<string>();
    claimKeys.set(key,cited);
    for(const [j,e] of c.evidence.entries()){
      const loc=a+".evidence["+j+"]",k=refId(e.source),s=src.get(k);
      if(!s){flag("MISSING_SOURCE",loc,"该证据指向的来源编号不存在。");continue}
      citations.add(k);cited.add(k);
      // Section 1.1 is distinct from 11, and -2 is distinct from 2.
      const link=JSON.stringify([k,normalizeQuote(e.locator),e.relation,normalizeQuote(e.finding)]);
      if(seen.has(link)){flag("DUPLICATE_LINK",loc,"同一证据重复登记。");continue}
      seen.add(link);
      if(placeholder(e.locator)||placeholder(e.finding)||weakLocation(e.locator)){
        flag("EVIDENCE_LOCATION",loc,"补充原文页码、图表、段落或材料定位及观察结果。");continue;
      }
      if(e.quote){
        quotations++;
        const values=passages.get(passageId(e.source,e.locator));
        if(!values){flag("QUOTE_SOURCE",loc,"没有提供对应来源与定位的原文片段，不能核实直接引文。");continue}
        const quoted=normalizeQuote(e.quote);
        if(!values.some(v=>v.includes(quoted))){
          flag("QUOTE_MISMATCH",loc,"所列原文片段中未找到此直接引文，复查定位、措辞与省略。");continue;
        }
        matched++;
      }
      if(e.relation==="context"||e.relation==="uncertain")continue;
      if(!usable(s)){
        flag(s.status==="retracted"?"RETRACTED_EVIDENCE":"INSUFFICIENT_ACCESS",loc,
          "该记录不满足核对条件，不能作为确定性依据。保留为背景或未决线索。");continue;
      }
      if(s.study){
        const study=refId(s.study),previous=studies.get(study);
        if(previous&&previous!==k)review("SHARED_STUDY",loc,"不同来源指向同一研究，不要重复计入独立研究数。");
        studies.set(study,k);
      }
      (e.relation==="supports"?positive:negative).add(s.id);
    }
    if(c.verdict==="supported"&&(!positive.size||negative.size))flag("SUPPORT",a,"缺少可用支持证据或仍有反证，请改写结论并说明分歧。");
    if(c.verdict==="contradicted"&&(!negative.size||positive.size))flag("CONTRADICTION",a,"反驳判断与已记录证据不一致。");
    if(c.verdict==="mixed"&&(!positive.size||!negative.size))flag("MIXED",a,"分歧判断须同时列出有效的支持与反对材料。");
    if(c.verdict==="hypothesis"||c.verdict==="insufficient")review("OPEN_CLAIM",a,"保留为假设或未决问题，不计作确定结论。");
    if(c.inference==="causal"&&c.verdict!=="hypothesis"&&c.verdict!=="insufficient"){
      if(!c.identification||placeholder(c.identification))flag("CAUSAL_BASIS",a,"因果主张需要说明识别策略及前提。");
      else review("CAUSAL_REVIEW",a,"请独立核对识别假设、替代解释和混杂。");
    }
    if(negative.size&&positive.size)review("OPPOSING_EVIDENCE",a,"同一主张包含正反证据，保留分歧及适用条件。");
    const unmapped=new Set([...positive,...negative].filter(n=>!src.get(refId(n))?.study)).size;
    checks.push({claim:c.id,supports:[...positive],contradicts:[...negative],studies:studies.size,unmapped_sources:unmapped});
  }
  for(const s of src.values())if(!citations.has(refId(s.id)))review("UNUSED",s.id,"文献表有此来源，但尚未对应任何主张。");
  if(d.citations){
    const linked=new Set<string>();
    for(const [i,key] of d.citations.entries()){
      const source=refId(key);
      if(!src.has(source)){flag("MISSING_CITATION","citations["+i+"]","正文引文在文献表中不存在。");continue}
      if(!citations.has(source))review("UNMAPPED_CITATION",key,"正文引用尚未关联主张。");
      linked.add(source);
    }
    for(const key of citations)if(!linked.has(key))review("NOT_IN_TEXT",src.get(key)!.id,"证据表引用尚未在正文引文清单中找到。");
  }
  for(const [i,q] of (d.searches??[]).entries()){
    if(q.date>today)flag("FUTURE_DATE","searches["+i+"]","检索日期不能在未来。");
    if([q.database,q.query,q.filters].some(v=>placeholder(v)&&v!=="无"))flag("SEARCH_DETAILS","searches["+i+"]","请填写实际数据库、检索式和筛选范围。");
  }
  const f=d.flow;
  if(f){
    const equal=(left:number,right:number,name:string)=>{
      if(left!==right)flag("FLOW","flow."+name,"筛选数量不平衡，记录 "+left+"，按给定流程应为 "+right+"。");
    };
    if(d.searches?.length)equal(f.identified,d.searches.reduce((x,s)=>x+s.hits,0),"identified");
    equal(f.screened,f.identified-f.duplicates-f.other_removed,"screened");
    equal(f.sought,f.screened-f.excluded_initial,"sought");
    equal(f.assessed,f.sought-f.unavailable,"assessed");
    equal(f.included_reports,f.assessed-f.exclusions.reduce((sum,x)=>sum+x.count,0),"included_reports");
    if((f.included_reports===0)!==(f.included_studies===0))flag("FLOW_STUDIES","flow","纳入报告与独立研究的零值状态不一致。");
    if(f.included_reports!==f.included_studies)review("STUDY_MAP","flow","核对报告与研究的映射，不能直接用文章数代替研究数。");
  }
  for(const [i,x] of (d.estimates??[]).entries()){
    const a="estimates["+i+"]";
    if(!claimKeys.get(refId(x.claim))?.has(refId(x.source)))flag("ESTIMATE_LINK",a,"数字必须指向已登记的主张及其来源。");
    if(!src.get(refId(x.source))||!usable(src.get(refId(x.source))!))flag("ESTIMATE_SOURCE",a,"数字的原始来源尚无法作为已核查依据。");
    if((x.lower===undefined)!==(x.upper===undefined)||x.level!==undefined&&x.lower===undefined)flag("INTERVAL_PAIR",a,"区间需给出完整上下限。");
    if(x.lower!==undefined&&x.upper!==undefined){
      if(x.lower>x.upper)flag("INTERVAL_ORDER",a,"区间下限大于上限。");
      else if(x.value<x.lower||x.value>x.upper)review("INTERVAL_LOCATION",a,"点估计不在所报区间内，核对方法和抄录。");
      if(x.level===undefined)review("INTERVAL_LEVEL",a,"请标明区间含义、方法及水平。");
    }else review("UNCERTAINTY",a,"未给出区间，请在研究说明中交代不确定性或不适用的原因。");
  }
  const errors=issues.filter(x=>x.severity==="error").length;
  const totals={sources:d.sources.length,claims:d.claims.length,links:d.claims.reduce((n,c)=>n+c.evidence.length,0),
    referenced:citations.size,unreferenced:src.size-citations.size,quotes:quotations,matched_quotes:matched,errors,review:issues.length-errors};
  return {status:errors?"needs_revision":issues.length?"manual_review":"consistent",totals,issues,checks,note};
}
export type Report=ReturnType<typeof auditLedger>;

export function formatMatrix(d:Ledger,r:Report){
  const clean=(s:string)=>lines(s).replace(/\\/g,"\\\\").replace(/[|*_[\]\x60!]/g,"\\$&").replace(/</g,"&lt;").replace(/>/g,"&gt;");
  const verdicts={supported:"有支持",contradicted:"有反证",mixed:"存在分歧",insufficient:"证据不足",hypothesis:"假设"};
  const direction={supports:"支持",contradicts:"反驳",context:"背景",uncertain:"待核"};
  const access={full:"全文",primary:"原始材料",abstract:"摘要",metadata:"书目",none:"未获取"};
  const status={published:"正式发表",preprint:"预印本",archival:"档案",corrected:"已更正",retracted:"已撤回",unknown:"状态待核"};
  const out=["# 研究证据矩阵","",clean(d.question),"",note,"",
    "共 "+r.totals.claims+" 项主张、"+r.totals.sources+" 条来源。发现 "+r.totals.errors+" 个需修正项，"+r.totals.review+" 个需人工判断项。","",
    "## 主张与出处","","| 主张 | 作者判断 | 来源 | 定位 | 关系 | 记录的发现 | 局限 |","|---|---|---|---|---|---|---|"];
  for(const c of d.claims){
    for(const e of c.evidence.length?c.evidence:[undefined])out.push("| "+[c.id+" "+c.statement,verdicts[c.verdict],e?.source??"—",e?.locator??"—",
      e?direction[e.relation]:"未关联",e?.finding??"—",c.limits].map(clean).join(" | ")+" |");
  }
  if(r.totals.quotes)out.push("","直接引文与所提供片段匹配 "+r.totals.matched_quotes+" / "+r.totals.quotes+" 条。此项不核实材料真伪或语境。");
  out.push("","## 来源与版本","");
  for(const s of d.sources)out.push("- "+[s.id,s.title,s.authors?.join("、"),s.year?.toString(),s.venue,s.version,status[s.status],access[s.access],
    s.verified?"记录为已核对":"尚未核对",s.checked_on,s.doi,s.pmid,s.arxiv,s.archive,s.url,s.update].filter(Boolean).map(v=>clean(v!)).join(" · "));
  if(d.estimates?.length){
    out.push("","## 数值摘录","","| 主张 | 来源 | 指标 | 估计值与单位 | 样本量 | 区间 | p | 方法 |","|---|---|---|---|---|---|---|---|");
    for(const x of d.estimates)out.push("| "+[x.claim,x.source,x.measure,x.value+" "+x.unit,String(x.n),
      x.lower!==undefined&&x.upper!==undefined?(x.level===undefined?"":(x.level*100)+"% ")+x.lower+" 至 "+x.upper:"未完整提供",
      String(x.p??"—"),x.method].map(clean).join(" | ")+" |");
  }
  if(d.searches?.length){
    out.push("","## 检索记录","");
    for(const q of d.searches)out.push("- "+[q.database,q.date,q.query,q.filters,q.hits+" 条"].map(clean).join(" · "));
  }
  if(d.flow){
    const f=d.flow;
    out.push("","## 筛选流程","","识别 "+f.identified+" 条，去重 "+f.duplicates+" 条，其他移除 "+f.other_removed+
      " 条，进入筛选 "+f.screened+" 条，初筛排除 "+f.excluded_initial+" 条。","",
      "拟取全文 "+f.sought+" 份，未取得 "+f.unavailable+" 份，评估 "+f.assessed+
      " 份，纳入 "+f.included_reports+" 份报告，涉及 "+f.included_studies+" 项研究。","");
    for(const x of f.exclusions)out.push("- "+clean(x.reason)+" · "+x.count);
  }
  if(r.issues.length){
    out.push("","## 需处理的问题","");
    for(const i of r.issues)out.push("- "+(i.severity==="error"?"修正":"复核")+" · "+clean(i.at)+" · "+clean(i.message));
  }
  return out.join("\n")+"\n";
}

// Names are exported literally. Never guess which token is a family name.
// Use the source type and most exact identifier supplied by the author.
export function references(d:Ledger,r:Report){
  const cited=new Set(d.citations?.map(refId)??d.claims.flatMap(c=>c.evidence.map(e=>refId(e.source))));
  const sources=d.sources.filter(s=>cited.has(refId(s.id)));
  if(r.totals.errors||!sources.length||r.issues.some(i=>i.code==="UNMAPPED_CITATION")||
    sources.some(s=>!usable(s)||!s.type||s.status==="preprint"&&!s.version))
    throw Error("CSL_BLOCKED");
  return sources.map(s=>({
    id:s.id,type:s.type,title:s.title,author:s.authors?.map(literal=>({literal})),
    issued:s.year!==undefined?{"date-parts":[[s.year]]}:undefined,
    "container-title":s.venue,volume:s.volume,issue:s.issue,page:s.pages,publisher:s.publisher,version:s.version,
    DOI:s.doi?normalizeDOI(s.doi):undefined,PMID:s.pmid?.replace(/^pmid\s*:\s*/i,""),
    URL:s.url,archive:s.archive,note:[s.arxiv?"arXiv "+s.arxiv:undefined,s.status==="preprint"?"预印本":undefined,s.update].filter(Boolean).join(" · ")||undefined
  }));
}


// Print only trusted field names and plain text, never commands from the input.
export function bibtex(items:ReturnType<typeof references>){
  const kinds:Record<string,string>={"article-journal":"article","paper-conference":"inproceedings",
    book:"book",chapter:"incollection",report:"techreport"};
  const tex=(s:string)=>lines(s).replace(/[\\{}#$%&_~^]/g,ch=>{
    if(ch==="\\")return "\\textbackslash{}";
    if(ch==="~")return "\\textasciitilde{}";
    if(ch==="^")return "\\textasciicircum{}";
    return "\\"+ch;
  });
  return items.map(x=>{
    const type=kinds[x.type!]??"misc";
    const values:string[]=[];
    const add=(k:string,v:string|number|undefined)=>{if(v!==undefined&&v!=="")values.push("  "+k+" = {"+tex(String(v))+"}")};
    add("title",x.title);
    if(x.author?.length)values.push("  author = {"+x.author.map(v=>"{"+tex(v.literal)+"}").join(" and ")+"}");
    add("year",x.issued?.["date-parts"][0][0]);
    if(type==="article")add("journal",x["container-title"]);
    else if(type==="inproceedings"||type==="incollection")add("booktitle",x["container-title"]);
    else if(x["container-title"])add("howpublished",x["container-title"]);
    add(type==="techreport"?"institution":"publisher",x.publisher);
    add("volume",x.volume);add("number",x.issue);add("pages",x.page);add("doi",x.DOI);
    add("url",x.URL);add("note",[x.archive,x.note,x.version,x.PMID?"PMID "+x.PMID:undefined].filter(Boolean).join(" · "));
    return "@"+type+"{"+x.id+",\n"+values.join(",\n")+"\n}";
  }).join("\n\n")+"\n";
}
