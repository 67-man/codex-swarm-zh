// Read an explicitly supplied ledger or stdin. No files are created and no URLs are requested.
import {fstatSync,openSync,readFileSync,closeSync} from "node:fs";
import {academicCatalog,trackInfo,trackIds,type TrackId} from "./shared/academic.js";
import {ledgerSchema,auditLedger,formatMatrix,references,bibtex,template,note} from "./academic-audit.js";
const maxBytes=16*1024*1024;
const help="node academic.mjs --tracks | --task <阶段> | --template | [--check|--matrix|--csl|--bibtex] <JSON 文件或 ->";
const json=(v:unknown)=>process.stdout.write(JSON.stringify(v,null,2)+"\n");
const fail=(code:string,description:string)=>{process.stderr.write(JSON.stringify({code,description})+"\n");process.exitCode=2;};
async function source(file:string){
  if(file!=="-"){
    const fd=openSync(file,"r");
    try{
      const stat=fstatSync(fd);
      if(!stat.isFile()||stat.size>maxBytes)throw Error("LIMIT");
      return readFileSync(fd,"utf8");
    }finally{closeSync(fd)}
  }
  let len=0;const chunks:Buffer[]=[];
  for await(const chunk of process.stdin){len+=chunk.length;if(len>maxBytes)throw Error("LIMIT");chunks.push(chunk)}
  return Buffer.concat(chunks).toString("utf8");
}
async function main(args:string[]){
  const [flag,arg]=args;
  if(!args.length||args.length===1&&flag==="--help")return json({usage:help,note});
  if(args.length===1&&flag==="--template")return json(template);
  if(args.length===1&&flag==="--tracks")return json(academicCatalog());
  if(args.length===2&&flag==="--task"&&trackIds.includes(arg as TrackId))return json(trackInfo(arg as TrackId));
  if(args.length!==2||!["--check","--matrix","--csl","--bibtex"].includes(flag))return fail("USAGE",help);
  if(/^[a-z][a-z\d+.-]*:\/\//i.test(arg)||/^[\\/]{2}/.test(arg))return fail("LOCAL_ONLY","仅使用获准的本地普通文件或标准输入。");
  let raw;
  try{raw=await source(arg)}catch{return fail("INPUT","请输入可读取的本地 JSON 普通文件或标准输入，最多 16 MiB。")}
  let value:unknown;
  try{value=JSON.parse(raw.replace(/^\uFEFF/,""))}catch{return fail("JSON","无法解析 JSON，请检查编码和结构。")}
  const parsed=ledgerSchema.safeParse(value);
  if(!parsed.success){
    json({status:"invalid",count:parsed.error.issues.length,
      issues:parsed.error.issues.slice(0,80).map(i=>({field:i.path.join("."),code:i.code})),note});
    process.exitCode=2;return;
  }
  const report=auditLedger(parsed.data);
  if(flag==="--csl"||flag==="--bibtex"){
    try{
      const items=references(parsed.data,report);
      return flag==="--bibtex"?process.stdout.write(bibtex(items)):json(items);
    }catch{
      return fail("EXPORT_BLOCKED","请先执行 --check。需清除矛盾，确认被引用条目的访问层级、类型及版本。不会输出不完整的引用库。");
    }
  }
  if(flag==="--matrix")process.stdout.write(formatMatrix(parsed.data,report));
  else json(report);
  if(report.totals.errors)process.exitCode=1;
}
main(process.argv.slice(2)).catch(()=>fail("AUDIT","检查未完成，请复核输入结构。"));
