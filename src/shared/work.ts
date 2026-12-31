// Work contracts describe deliverables, never occupations, tool access or team size.
import {z} from "zod/v4";
import {academicIssue,academicTrack,academicTracks,isAcademic,trackIds} from "./academic.js";

const fields=(id:string,label:string,unit:string,parts:string,evidence:string[],verify:string)=>
  ({id,label,unit,parts,evidence,verify});
export const guides=[
  fields("software","软件开发","模块、接口或函数","实现、契约、回归",["用例","结果"],"复现原问题，验证行为与相关回归，区分已运行和未运行的测试。"),
  fields("web","网站与应用","路由、组件或用户流程","布局、交互、可访问性",["环境","交互结果"],"记录尺寸与设备，检查真实操作、错误状态及窄屏，构建通过不能代替交互验证。"),
  fields("data","数据分析","数据集版本、指标或图表","口径、清洗、计算",["样本口径","复算结果"],"报告样本范围、空值和去重规则，用独立计算复核关键指标。"),
  fields("sheet","表格与财务报表","工作表与单元格范围","数据、公式、显示",["公式或来源","核对值"],"核对重算后的数值、单位、汇总勾稽和异常单元格。"),
  fields("academic","学术研究","研究问题、主张、研究或稿件版本","方案、检索、证据、分析、复现、评审",academicTracks.evidence.fields,
    "按研究任务核实原始材料、证据边界和反例。缺少资料就如实记录，不得编造引用、数据或已完成的验证。"),
  fields("research","研究与检索","问题、论点或引用","来源、摘录、反证",["来源定位","支持范围"],"逐条对应原文位置、日期与可支持的结论，列明冲突或未知，不凭链接断言。"),
  fields("document","写作与文档","文档、章节或段落","事实、结构、语气、排版",["段落定位","校对结果"],"核对原意、事实和术语，检查最终导出版本的可读性。"),
  fields("slides","演示文稿","页码、图表或母版","论点、数据、版式",["页码","放映检查"],"核对数据来源，在放映或导出版本检查裁切、遮挡和阅读顺序。"),
  fields("translation","翻译与本地化","语言、资源键或句段","术语、占位符、语境",["原文定位","对照结果"],"比对数字、术语、标签、占位符和目标语言排版。"),
  fields("design","视觉与界面设计","画板、图层或组件","构图、色彩、文字",["画板版本","预览对照"],"在目标尺寸查看实际预览，对照已认可与否决的参考。"),
  fields("video","动画与视频","镜头、源帧或时间区间","动作、表情、机位、剪辑",["源到成片映射","实帧检查"],"记录源片段与成片帧的对应关系，检查目标帧及相邻帧的实际变化。"),
  fields("scene","游戏与三维","场景、节点或资产","逻辑、模型、材质、物理",["场景版本","运行结果"],"核对目标节点、坐标系和镜头，运行场景验证实际行为与边界。"),
  fields("audio","音频制作","素材、音轨或时间码","剪辑、音量、同步",["时间码","回听或测量"],"检查目标时间段、同步和峰值，区分实际回听与仪表读数。"),
  fields("ops","运维与排障","环境、服务或事件窗口","诊断、变更、回退",["观测窗口","健康检查"],"对照变更前后状态，写明影响面、可回退点和未验证项。"),
  fields("automation","流程自动化","流程、触发条件或步骤","输入、执行、异常恢复",["测试输入","重复执行结果"],"使用无副作用的测试数据核对幂等、去重和失败恢复。"),
  fields("product","产品与项目管理","需求、里程碑或风险项","依赖、负责人、验收",["需求依据","验收条件"],"逐条核对需求与决策，区分提议、已确认和已执行事项。"),
  fields("marketing","市场与内容运营","受众、渠道或物料","主张、素材、投放方案",["目标受众","事实与规格"],"核对数据和宣传主张、渠道尺寸与限制，审批前只交付草稿。"),
  fields("education","教学与学习","知识点、题号或课节","讲解、例题、测验",["学习目标","独立验算"],"按学习目标复核解法、例外和易错点，区分推断与实际学习表现。"),
  fields("office","办公与客户协作","会议、工单或事项","事实、责任、跟进",["依据位置","处理结果"],"核对日期、责任人与承诺，明确草案、已授权以及实际发送状态。"),
  fields("general","通用项目","可独立验收的对象","按真实职责划分",["依据","结果"],"指出可以复核的成果位置、实际观察和未覆盖范围。")
];

const field=(max:number)=>z.string().trim().min(1).max(max).regex(/^[^\p{Cc}\p{Cf}]*$/u);
const area=field(36);
const safeKey=field(30).refine(s=>!["__proto__","constructor","prototype"].includes(s.toLowerCase()),"保留键名");
const distinct=(v:string[])=>new Set(v).size===v.length;
export function guide(name:string){
  const key=isAcademic(name)?"academic":name.trim().toLowerCase();
  return guides.find(g=>g.id===key||g.label===key)??{...guides.at(-1)!,id:key,label:name.trim()};
}
export const briefPatch=z.strictObject({
  areas:z.array(area).min(1).max(20).optional().describe("由主会话选取一个或多个适用领域。可用 guide 的 id 或自定义领域名。"),
  goal:field(240).optional(),criteria:field(420).optional(),
  rules:z.array(z.strictObject({key:safeKey,value:field(220).nullable(),area:area.nullable().optional()})).max(24).optional()
    .describe("只更新同名条目。area 可限定单一领域，省略保留原范围。value=null 时删除。")
});
const span=z.strictObject({start:z.number().nonnegative().finite(),end:z.number().nonnegative().finite()})
  .refine(v=>v.start<=v.end,"区间终点不能小于起点");
const range=z.string().trim().regex(/^\$?[A-Za-z]{1,3}\$?[1-9]\d{0,6}(?::\$?[A-Za-z]{1,3}\$?[1-9]\d{0,6})?$/);
export const workUnit=z.strictObject({
  area:area.describe("工作领域。用 team_mode 的 guide 查询，或填自定义领域。"),
  track:z.enum(trackIds).optional().describe("学术研究阶段。area=academic 时使用，省略默认主张核验。用 guide 的 academic_tracks 查具体要求。"),
  target:field(160).describe("成果的稳定定位。跨领域指向同一对象时使用相同标识。"),
  part:field(60).optional().describe("独立部分，如公式、版式或机位。省略视作整个对象。"),
  cells:range.optional().describe("同一工作表内的 A1 单元格或矩形范围。target 指向工作表。"),
  span:span.optional().describe("同一对象下的闭区间，如源帧、时间、页码或行号。按同一单位归一后填写。"),
  effect:z.enum(["check","change"]).optional().describe("核查用 check，修改已有结果用 change，必须报告可比较的前后值。"),
  fields:z.array(safeKey).min(1).max(6).refine(distinct).optional().describe("覆盖领域默认的证据字段，按验收目标决定。"),
  review:z.enum(["report","coordinator","user"]).optional().describe("普通交接可按报告放行。重要选择交协调者，用户指定要过目才用 user。"),
  base:z.number().int().nonnegative().optional().describe("可选，已知的同一对象和部分的上一次有效变更编号。0 表示无前次变更。")
}).refine(u=>!u.track||isAcademic(u.area),{message:"track 仅用于学术研究。"})
  .refine(u=>!u.track||!u.fields||academicTracks[u.track].fields.every(f=>u.fields!.includes(f)),
    {message:"指定学术阶段时请沿用该阶段的必要证据字段。"});
export const nextWork=z.strictObject({summary:field(32),text:z.string().trim().min(1).max(6000),unit:workUnit.optional()});
export const delivery=z.strictObject({
  artifact:field(240).describe("可核对的成果位置及版本，只记公开定位，不包含密钥。"),
  checks:z.record(safeKey,field(360)).refine(v=>Object.keys(v).length<=6),
  result:z.enum(["pass","fail","unknown"]),before:field(180).optional(),after:field(180).optional()
});
export type BriefPatch=z.infer<typeof briefPatch>;
export type WorkUnit=z.infer<typeof workUnit>;
export type NextWork=z.infer<typeof nextWork>;
export type Delivery=z.infer<typeof delivery>;
export type Brief={version:number;areas:string[];goal:string;criteria:string;rules:Array<{key:string;value:string;area?:string}>;
  changes:Array<{version:number;updated:string[];affected?:string[]}>};
export type Receipt={job:number;owner:string;unit:WorkUnit;brief:number;reply:number;receipt:Delivery;
  source:"worker"|"coordinator";evidence?:string;decision:"report"|"coordinator"|"user";at:number};
export type WorkRecord={unit?:WorkUnit;briefVersion?:number;baseVersion?:number;receipt?:Delivery;issue?:string};

export function updateBrief(current:Brief|undefined,patch:BriefPatch):Brief{
  const areas=patch.areas?.map(a=>guide(a).id)??current?.areas??["general"];
  const goal=patch.goal??current?.goal,criteria=patch.criteria??current?.criteria;
  if(!goal||!criteria||!distinct(areas))throw Error("WORK_BRIEF: 首次提供目标 goal 和验收条件 criteria，领域不能重复。");
  const rules=new Map((current?.rules??[]).map(r=>[r.key,r]));
  const changes:string[]=[];
  if(goal!==current?.goal)changes.push("目标");
  if(criteria!==current?.criteria)changes.push("验收条件");
  if(JSON.stringify(areas)!==JSON.stringify(current?.areas))changes.push("领域");
  if(!distinct((patch.rules??[]).map(r=>r.key)))throw Error("WORK_BRIEF: 同一条要求不能重复更新。");
  let global=!!changes.length;
  const affected=new Set<string>();
  for(const {key,value,area:scope} of patch.rules??[]){
    const old=rules.get(key);
    const nextArea=scope===undefined?old?.area:scope?guide(scope).id:undefined;
    if(!old&&value===null||old&&old.value===value&&old.area===nextArea)continue;
    if(old){if(old.area)affected.add(old.area);else global=true;}
    if(value===null)rules.delete(key);
    else{
      if(nextArea)affected.add(nextArea);else global=true;
      rules.set(key,{key,value,...(nextArea?{area:nextArea}:{})});
    }
    changes.push(key);
  }
  if(rules.size>24)throw Error("WORK_BRIEF: 请合并重复要求，最多保留 24 条有效约束。");
  if(!changes.length&&current)return current;
  const version=(current?.version??0)+1;
  return {version,areas,goal,criteria,rules:[...rules.values()],
    changes:[...(current?.changes??[]),{version,updated:changes,affected:global?undefined:[...affected]}].slice(-32)};
}

export function briefChanged(plan:Brief|undefined,record:WorkRecord){
  const before=record.briefVersion??0;
  if(!plan||before===plan.version)return false;
  if(!record.unit||before>plan.version||before<(plan.changes[0]?.version??plan.version)-1)return true;
  const id=guide(record.unit.area).id;
  return plan.changes.some(change=>change.version>before&&(!change.affected||change.affected.includes(id)));
}
const normal=(value:string)=>value.normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase();
export function overlaps(a:WorkUnit,b:WorkUnit){
  if(normal(a.target)!==normal(b.target))return false;
  if(a.part&&b.part&&a.part!=="*"&&b.part!=="*"&&normal(a.part)!==normal(b.part))return false;
  if(a.span&&b.span&&(a.span.start>b.span.end||b.span.start>a.span.end))return false;
  if(a.cells&&b.cells){
    const coords=(v:string)=>{
      const points=v.toUpperCase().replaceAll("$","").split(":").map(q=>{
        const [,column,row]=q.match(/^([A-Z]+)([0-9]+)$/)!;
        return [[...column].reduce((n,x)=>n*26+x.charCodeAt(0)-64,0),Number(row)];
      });
      const x=points.map(p=>p[0]),y=points.map(p=>p[1]);
      return [Math.min(...x),Math.min(...y),Math.max(...x),Math.max(...y)];
    };
    const r=coords(a.cells),s=coords(b.cells);
    if(r[0]>s[2]||r[1]>s[3]||r[2]<s[0]||r[3]<s[1])return false;
  }
  return true;
}
export function baseVersion(receipts:Receipt[]|undefined,unit:WorkUnit){
  return receipts?.findLast(r=>r.unit.effect==="change"&&overlaps(r.unit,unit))?.job??0;
}
export function fieldsFor(unit:WorkUnit){return unit.fields??academicTrack(unit)?.fields??guide(unit.area).evidence}
export function reviewFor(unit:WorkUnit){
  if(unit.review==="user")return "user";
  const research=academicTrack(unit);
  if(research?.review==="coordinator")return "coordinator";
  return unit.review??research?.review??"report";
}
export function instruction(plan?:Brief,unit?:WorkUnit,base?:number){
  const lines:string[]=[];
  if(plan){
    lines.push("共享任务书 v"+plan.version+" · "+plan.goal,"验收条件 "+plan.criteria);
    const rules=plan.rules.filter(r=>!r.area||!unit||r.area===guide(unit.area).id);
    if(rules.length)lines.push("本任务有效要求 "+rules.map(r=>(!unit&&r.area?"["+guide(r.area).label+"] ":"")+r.key+"="+r.value).join(" / "));
    const latest=plan.changes.at(-1);
    if(plan.version>1&&latest&&(!latest.affected||!unit||latest.affected.includes(guide(unit.area).id)))
      lines.push("本版更新 "+latest.updated.join("、")+"。以本版有效要求为准。");
    if(!unit)lines.push(...plan.areas.slice(0,3).map(k=>guide(k).label+" · "+guide(k).verify));
  }
  if(unit){
    const g=guide(unit.area),track=academicTrack(unit);
    if(track)lines.push("研究任务 · "+track.label+"。"+track.instruction,
      "只提供允许公开的简短证据，原始材料保留在获准的位置。主会话另行核对重要主张。");
    const example={artifact:"实际成果位置与版本",checks:Object.fromEntries(fieldsFor(unit).map(f=>[f,"实际依据"])),
      result:"pass",...(unit.effect==="change"?{before:"变更前实测值",after:"变更后实测值"}:{})};
    lines.push(g.label+" · "+unit.target+(unit.cells?"!"+unit.cells:"")+(unit.span?" ["+unit.span.start+"–"+unit.span.end+"]":"")+(unit.part?" / "+unit.part:"")+" · 基线 "+(base??unit.base??0),g.verify,
      "保留原来的回执标记与任务编号。只在公开 done 回执末尾另起一行写「交付 」加单行 JSON。按实际情况填 pass、fail 或 unknown，不能照抄占位内容。格式示例",
      "交付 "+JSON.stringify(example));
  }
  return lines.length?"\n"+lines.join("\n"):"";
}
export function extractDelivery(text:string){
  const line=text.trim().split(/\r?\n/).at(-1)?.trim().match(/^交付(?:\s+|[：:]\s*)(\{.*\})$/u);
  if(!line)return;
  try{return delivery.safeParse(JSON.parse(line[1])).data}catch{return;}
}
export function deliveryIssue(unit:WorkUnit,r?:Delivery){
  if(!r)return "缺少结构化交付或格式不完整";
  const empty=(s?:string)=>!s||/^(?:未知|无|待补|未验证|未测试|实际依据|实际成果位置与版本|变更[前后]实测值|unknown|n\/a|null|todo|[-—.]+)$/i.test(s.trim());
  if(r.result!=="pass")return r.result==="fail"?"成员报告检查未通过":"尚无可确认的检查结果";
  if(empty(r.artifact))return "缺少成果位置和版本";
  const missing=fieldsFor(unit).filter(f=>!Object.hasOwn(r.checks,f)||empty(r.checks[f]));
  if(missing.length)return "缺少证据 · "+missing.join("、");
  const academic=academicIssue(unit,r.checks);
  if(academic)return academic;
  if(unit.effect==="change"){
    if(empty(r.before)||empty(r.after))return "需要可比较的前后值";
    if(normal(r.before!)===normal(r.after!))return "报告的前后值相同，请复查实际效果";
  }
  return undefined;
}
