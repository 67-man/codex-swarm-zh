// These are deliverables to choose from, not mandatory stages, occupations or head counts.
function track(label:string,fields:string[],instruction:string,review:"report"|"coordinator"="coordinator"){
  return {label,fields,instruction,review};
}
export const academicTracks={
  protocol:track("问题与方案",["研究问题","范围与定义","方法与比较","判断标准","变更记录"],
    "区分原定和探索分析。列清问题边界、材料、主要比较和可证伪条件；如有注册或伦理要求只记录真实状态。"),
  search:track("文献检索",["数据库与日期","完整检索式","筛选范围","命中与导出","未覆盖来源"],
    "记录逐库日期、语种、范围和去重前命中数，保留可重放检索式。没取得的资料列为缺口。","report"),
  screening:track("筛选与去重",["纳排规则","去重依据","筛选计数","排除原因","研究与报告映射"],
    "分别计算记录、报告与独立研究数。关联预印本、正式版和同队列多篇报告，保留排除理由及分歧裁决。","report"),
  evidence:track("主张与出处",["主张编号","来源与版本","访问层级","原文定位","证据关系","边界与反证"],
    "每项核对一个主张与一项来源。访问层级填 全文、原始材料、摘要、书目 或 未获取。证据关系填 支持、反驳、混合、背景 或 不足。只看书目不能支持实质判断。检查撤回与更正，标明不一致。"),
  quantitative:track("定量分析",["样本与分母","变量与比较","估计值与单位","不确定性","稳健性与限制"],
    "按数据版本复算。区分预设与探索、多重比较、缺失与选择偏差。分开报告估计值、方向和不确定性。因果主张要有识别依据。"),
  synthesis:track("证据综合",["研究与样本去重","效应方向与口径","偏倚与异质性","合并依据","敏感性与结论"],
    "先确认人群、结局、时间点和单位可比。避免重复计数，不能合并时分层叙述并说明冲突与不确定性。"),
  qualitative:track("质性分析",["语料与抽样","匿名定位","编码过程","负例与反思","解释边界"],
    "保留编码依据、反例、替代解释和研究者立场。禁止把可识别访谈资料发到共享板。"),
  humanities:track("人文与史料",["材料版本","卷页或档号","语境与年代","异读与反例","解释依据"],
    "区分一手材料、后出转述、译文和解释，记录版本差异、语境、歧义与反面材料。"),
  theory:track("理论与推导",["定义与假设","命题","推理依赖","边界与反例","论证状态"],
    "追溯每一关键推理所依据的定义和前提。区分证明、数值检验、猜想和未闭合步骤，不用有限实例代替证明。"),
  replication:track("计算与复现",["数据与代码版本","环境与参数","复现步骤","基准与偏差","执行状态"],
    "记录可复跑步骤、运行环境、随机性、容限和真实差异。明确未运行、仅审阅、重新运行或独立复算，不伪造复现成功。"),
  manuscript:track("论文与引文",["稿件版本","主张与出处","图表与正文","双向引文核对","限制与未决项"],
    "检查正文引文和文末条目双向对应、原文定位、图表分母和版本，保留负面结果。按目标期刊要求整理，未经许可不投稿。"),
  review:track("独立评审",["审阅版本","问题与定位","影响与依据","处置建议","复核结论"],
    "按影响排序，逐条标明可复核的位置与依据。区分作者自查、独立复核和期刊决定。复验只对实际修改过的版本作结论。")
} as const;

export type TrackId=keyof typeof academicTracks;
export const trackIds=Object.keys(academicTracks) as [TrackId,...TrackId[]];
export const isAcademic=(value:string)=>["academic","学术研究","专业学术研究","学术","科研"].includes(value.trim().toLowerCase());
type AcademicUnit={area:string;track?:TrackId;fields?:string[]};
export function academicTrack(unit:AcademicUnit){
  if(!isAcademic(unit.area))return;
  if(unit.track)return academicTracks[unit.track];
  // Preserve v14 handoffs. Recognize the actual compatibility fields and
  // leave arbitrary, previously defined custom contracts untouched.
  if(unit.fields)return Object.values(academicTracks).find(t=>t.fields.length===unit.fields!.length&&
    t.fields.every(key=>unit.fields!.includes(key)));
  return academicTracks.evidence;
}
export function trackInfo(id:TrackId){
  const t=academicTracks[id];
  return {id,...t,
    legacy_brief:t.label+"。"+t.instruction+" 逐项回报："+t.fields.join("、")+"。只报可核实且允许共享的证据，未决内容明确标示。",
    compatible_unit:{area:"academic",fields:t.fields,review:t.review},
    unit:{area:"academic",track:id,review:t.review}};
}
export const academicCatalog=()=>trackIds.map(trackInfo);

export const accessLevels=["全文","原始材料","摘要","书目","未获取"];
export const relations=["支持","反驳","混合","背景","不足"];
// Bibliographic identifiers alone locate a source, not the relevant passage.
export function weakLocation(value:string){
  const at=value.normalize("NFKC").trim();
  return !at||/^(?:链接|原文|全文|见原文|见上|同上|见链接|摘要见原文|不详|未知|待查|待补|待核|未定位|未获取(?:全文)?|未见原文|仅摘要|无页码|第\s*[x?]+\s*页|[a-z]+:\/\/\S+|(?:doi:\s*)?10\.\d{4,9}\/\S+|pmid\s*:?\s*\d+|arxiv\s*:\s*\S+|tbd|unknown|n\/a|[-—.?…]+)$/i.test(at);
}
export function academicIssue(unit:AcademicUnit,checks:Record<string,string>){
  const item=academicTrack(unit);
  if(!item)return;
  if(item===academicTracks.evidence){
    const access=checks["访问层级"],relation=checks["证据关系"];
    if(!accessLevels.includes(access))return "请明确访问层级 · "+accessLevels.join("、");
    if(!relations.includes(relation))return "请明确证据关系 · "+relations.join("、");
    const isClaim=!["背景","不足"].includes(relation);
    if(isClaim&&["摘要","书目","未获取"].includes(access))return "仅摘要、书目或未获取的材料只能记录背景或不足，不能作定论";
    if(isClaim&&/(?:已撤回|已撤稿|(?:^|[\s·,，:：/（(])(?:撤回|撤稿|retracted)(?:$|[\s·,，:：/）)]))/i.test(checks["来源与版本"]))
      return "撤回材料只能标明背景或证据不足";
    if(isClaim&&weakLocation(checks["原文定位"]??""))
      return "请提供段落、页码、图表或可复核的材料定位";
  }
  return undefined;
}
