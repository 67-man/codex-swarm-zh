// One list for tool schema, runtime and view model.
import type {EffortLevel, IAppServerClient,MemberRecord} from "./contracts.js";
import { SwarmError } from "./errors.js";

export const effortLevels=["none","minimal","low","medium","high","xhigh","max","ultra","persistent"] as const;
export function effortValue(v:unknown):EffortLevel|null {
  return typeof v==="string" && (effortLevels as readonly string[]).includes(v)?v as EffortLevel:null;
}
export function inheritEffort(parent:Pick<MemberRecord,"model"|"effort">,model:string,entry?:EffortLevel,batch?:EffortLevel): EffortLevel {
  return entry ?? batch ?? (parent.model===model?parent.effort:null) ?? "high";
}
async function readModels(server:IAppServerClient) {
  type Row={id?:string;model?:string;hidden?:boolean;displayName?:string;defaultReasoningEffort?:string;supportedReasoningEfforts?:Array<{reasoningEffort:string}>};
  const models:Row[]=[];
  let cursor: string | null = null;
  for(let i=0;i<12;i++){
    const page:{data?:Row[];nextCursor?:string|null}=await server.request("model/list",cursor?{cursor}:{});
    models.push(...(page.data??[]));
    if(!page.nextCursor || page.nextCursor===cursor)break;
    cursor=page.nextCursor;
  }
  return models;
}
export async function panelModels(server:IAppServerClient) {
  const rows=await readModels(server);
  return rows.flatMap(m=>{
    const model=m.id||m.model;
    const efforts=Array.from(new Set((m.supportedReasoningEfforts??[]).map(e=>effortValue(e.reasoningEffort)).filter((e):e is EffortLevel=>e!==null)));
    if(m.hidden||!model||!efforts.length)return [];
    return [{model,label:m.displayName||model,efforts}];
  });
}
export async function validateEfforts(server:IAppServerClient,items:Array<{model:string;effort:EffortLevel|null}>) {
  const advanced=items.filter(x=>x.effort&&["max","ultra","persistent"].includes(x.effort));
  if(!advanced.length)return;
  const models=await readModels(server);
  for (const x of advanced) {
    const match=models.find(m=>m.id===x.model)??models.find(m=>m.model===x.model);
    const levels=match?.supportedReasoningEfforts?.map(m=>m.reasoningEffort)??[];
    if(!levels.length)throw new SwarmError("APP_SERVER_RPC_ERROR","工作端没有返回该模型的思考强度列表，无法确认所选档位，未启动成员。",{model:x.model,effort:x.effort});
    if(!levels.includes(x.effort!))throw new SwarmError("INVALID_NAME","所选模型不支持该档位，未降档。",{model:x.model,effort:x.effort,supported_efforts:levels});
  }
}
