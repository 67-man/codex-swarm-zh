// Synthetic records only. No lookups, provider calls, accounts, or live rooms.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {ledgerSchema,auditLedger,formatMatrix,references,bibtex,normalizeDOI,normalizeArxiv} from '../build/academic-audit.js';
import {academicTracks,trackInfo,academicIssue} from '../build/shared/academic.js';
const exe=fileURLToPath(new URL('../plugins/swarm/skills/swarm/scripts/academic.mjs',import.meta.url));
const invoke=(args,data)=>spawnSync(process.execPath,[exe,...args],{input:data===undefined?"":typeof data==="string"?data:JSON.stringify(data),encoding:"utf8",timeout:12000});
const sample=()=>({
 question:"Synthetic fixture only",
 sources:[{id:"S1",title:"Synthetic | test manuscript",type:"manuscript",archive:"test catalog F2",authors:["Mock Author"],year:2001,
  access:"primary",status:"archival",checked_on:"2025-01-01",verified:true}],
 claims:[{id:"C1",statement:"Synthetic comparison",verdict:"supported",limits:"Synthetic sample only",
   evidence:[{source:"S1",locator:"folio 4 · row 1",finding:"observed in fixture",relation:"supports"}]}]
});
function audit(d){return auditLedger(ledgerSchema.parse(d),"2026-01-01")}
function codes(d){return audit(d).issues.map(i=>i.code)}
test("academic local input with a catalog locator works without a DOI",()=>{
 const d=sample(),r=audit(d);
 assert.equal(r.status,"consistent");assert.equal(r.totals.errors,0);
 assert.equal(r.checks[0].studies,0);assert.equal(r.checks[0].unmapped_sources,1);
 const ref=references(d,r)[0];
 assert.equal(ref.author[0].literal,"Mock Author");assert.deepEqual(ref.issued,{"date-parts":[[2001]]});
 assert(!ref.DOI);assert.equal(ref.archive,"test catalog F2");
});
test("academic flags repeated IDs and cross-version duplicate identifiers, not extra independent studies",()=>{
 const d=sample();
 assert.equal(normalizeDOI("https://doi.org/10.12345/MoCk"),"10.12345/mock");
 assert.equal(normalizeArxiv("arXiv:2401.12345v2"),"2401.12345");
 Object.assign(d.sources[0],{doi:"10.12345/mock",pmid:"PMID: 12345",arxiv:"2401.12345v1"});
 d.sources.push({...d.sources[0],id:"S2",doi:"DOI:10.12345/MOCK",pmid:"12345",arxiv:"arXiv:2401.12345v2"});
 assert.equal(codes(d).filter(x=>x==="DUPLICATE_ID").length,3);
 d.sources[1].id="s1";assert(codes(d).includes("SOURCE_ID"));
 d.sources[0].doi="bad";assert(codes(d).includes("FORMAT_DOI"));
 d.sources[0].doi="10.12345/a";d.sources[0].url="https://doi.org/10.12345/b";assert(codes(d).includes("CONFLICT_DOI"));
});
test("academic manuscript omitting opposing results cannot pass as settled",()=>{
 const d=sample();d.sources[0].study="A";
 d.sources.push({...d.sources[0],id:"S2",title:"Second synthetic report"});
 d.claims[0].evidence.push({source:"S2",locator:"Table B",finding:"different sign",relation:"contradicts"});
 assert(codes(d).includes("SUPPORT"));assert(codes(d).includes("SHARED_STUDY"));
 d.claims[0].verdict="mixed";
 assert.equal(audit(d).status,"manual_review");assert.equal(audit(d).checks[0].studies,1);
 assert(codes(d).includes("OPPOSING_EVIDENCE"));
 d.claims[0].evidence.push({...d.claims[0].evidence[1]});assert(codes(d).includes("DUPLICATE_LINK"));
});
test("academic unverified sources, titles, abstracts and withdrawn results are not counted as checked full text",()=>{
 for(const change of [{verified:false},{status:"retracted"},{access:"abstract"},{access:"none"},{access:"metadata"},{status:"unknown"},{checked_on:undefined}]){
  const d=sample();Object.assign(d.sources[0],change);const r=audit(d);
  assert.equal(r.status,"needs_revision");assert.equal(r.checks[0].supports.length,0);
  assert.throws(()=>references(d,r),/CSL_BLOCKED/);
 }
 const d=sample();d.claims[0].verdict="insufficient";d.sources[0].status="retracted";d.claims[0].evidence[0].relation="context";
 assert.equal(audit(d).status,"manual_review");assert.throws(()=>references(d,audit(d)));
 d.sources[0].status="corrected";assert(codes(d).includes("CORRECTION"));
 d.sources[0].status="preprint";assert(codes(d).includes("PREPRINT"));
});
test("academic distinguishes missing, uncited, unsupported and explicitly unresolved claims",()=>{
 const d=sample();d.claims[0].evidence[0].source="not-found";
 assert.deepEqual(codes(d),["MISSING_SOURCE","SUPPORT","UNUSED"]);
 d.claims[0].evidence=[];d.claims[0].verdict="hypothesis";assert.equal(audit(d).status,"manual_review");
 d.claims[0].id="C2";d.claims.push({...d.claims[0]});assert(codes(d).includes("CLAIM_ID"));
 const e=sample();e.claims[0].inference="causal";assert(codes(e).includes("CAUSAL_BASIS"));
 e.claims[0].identification="Requires separate review";assert(codes(e).includes("CAUSAL_REVIEW"));
 e.claims[0].evidence[0].locator="见原文";assert(codes(e).includes("EVIDENCE_LOCATION"));
});
test("academic passage checks reject source-only locations while preserving signs and section numbers",()=>{
  const d=sample(),e=d.claims[0].evidence[0];
  for(const loc of ["PMID: 12345","arXiv:2401.12345","第 XX 页","未获取全文","无页码","待查"]){
    e.locator=loc;
    assert(codes(d).includes("EVIDENCE_LOCATION"));
    assert(academicIssue({area:"academic"},{访问层级:"全文",证据关系:"支持",原文定位:loc}));
  }
  e.locator="1.1";e.finding="Result -2";
  d.claims[0].evidence.push({...e,locator:"11"},{...e,finding:"Result 2"});
  assert(!codes(d).includes("DUPLICATE_LINK"));
});
test("academic checks the optional record, full-text and study counts independently",()=>{
 const d=sample();
 d.searches=[{database:"Synthetic",query:"mock",date:"2025-01-02",filters:"all",hits:15}];
 d.flow={identified:15,duplicates:2,other_removed:1,screened:12,excluded_initial:4,sought:8,unavailable:2,
  assessed:6,exclusions:[{reason:"Outside scope",count:1}],included_reports:5,included_studies:4};
 assert.deepEqual(codes(d),["STUDY_MAP"]);
 d.flow.exclusions[0].count=2;assert(codes(d).includes("FLOW"));
 d.searches[0].date="2099-01-01";assert(codes(d).includes("FUTURE_DATE"));
 d.flow.screened=-1;assert(!ledgerSchema.safeParse(d).success);
});
test("academic numeric diagnostics flag impossible p-values, broken intervals, and unknown evidence links",()=>{
 const d=sample();
 d.estimates=[{source:"S1",claim:"C1",measure:"difference",value:0,unit:"m",lower:-1,upper:1,level:.95,p:1,n:4,method:"synthetic estimate"}];
 assert.equal(audit(d).status,"consistent");const e=d.estimates[0];
 e.p=1.5;assert(!ledgerSchema.safeParse(d).success);e.p=0;
 e.lower=3;assert(codes(d).includes("INTERVAL_ORDER"));e.lower=.5;assert(codes(d).includes("INTERVAL_LOCATION"));
 delete e.lower;assert(codes(d).includes("INTERVAL_PAIR"));
 e.claim="XX";assert(codes(d).includes("ESTIMATE_LINK"));
});
test("academic exported matrix and BibTeX escape supplied content rather than running it",()=>{
 const d=sample();d.sources[0].title="<img src=x> | ![text](one) \\input{file} $50%";
 const matrix=formatMatrix(d,audit(d));
 assert(!matrix.includes("<img"));assert(!matrix.includes("![text]"));assert(matrix.includes("\\|"));
 const b=bibtex(references(d,audit(d)));
 assert(!b.includes("\\input{"));assert(b.includes("\\textbackslash{}"));assert(b.includes("\\$50\\%"));
});
test("academic CLI provides backward-compatible task descriptions and all 12 stage-specific contracts",()=>{
 const r=invoke(["--tracks"]);assert.equal(r.status,0);const rows=JSON.parse(r.stdout);
 assert.equal(rows.length,12);assert.equal(rows.length,Object.keys(academicTracks).length);
 for(const item of rows){
   assert.deepEqual(item,trackInfo(item.id));assert(item.fields.length<=6);
   assert.equal(item.compatible_unit.track,undefined);assert(item.legacy_brief.includes(item.fields[0]));
 }
 const task=invoke(["--task","evidence"]);assert.equal(task.status,0);
 assert.equal(JSON.parse(task.stdout).unit.review,"coordinator");
 assert.equal(academicIssue({area:"academic"},{访问层级:"全文",证据关系:"支持",来源与版本:"S1 · 终版",原文定位:"表2"}),undefined);
 assert(academicIssue({area:"academic"},{访问层级:"书目",证据关系:"支持"}));
 assert(!readFileSync(exe,"utf8").includes("node:child_process"));
});
test("academic CLI works over stdin, has no remote inputs and blocks faulty bibliographic export",()=>{
 const d=sample();
 for(const mode of ["--check","--matrix","--csl","--bibtex"]){
   const r=invoke([mode,"-"],d);assert.equal(r.status,0,r.stderr);assert(r.stdout.length>0);
   if(mode==="--csl")assert.equal(JSON.parse(r.stdout)[0].id,"S1");
 }
 d.sources[0].access="metadata";
 const broken=invoke(["--check","-"],d);assert.equal(broken.status,1);
 assert(JSON.parse(broken.stdout).issues.some(i=>i.code==="INSUFFICIENT_ACCESS"));
 const blocked=invoke(["--csl","-"],d);assert.equal(blocked.status,2);assert(!blocked.stdout);
 assert.equal(invoke(["--check","https://example.invalid/fixture.json"]).status,2);
 const invalid=invoke(["--check","-"],'{"claims":[');assert.equal(invalid.status,2);assert(!invalid.stdout);
 const hidden=invoke(["--check","-"],{extra:"DO_NOT_ECHO"});assert.equal(hidden.status,2);assert(!hidden.stdout.includes("DO_NOT_ECHO"));
});

test("academic quotes are matched only to supplied text at the same source and location",()=>{
  const d=sample(),e=d.claims[0].evidence[0];
  e.quote="one two";
  assert(codes(d).includes("QUOTE_SOURCE"));
  d.excerpts=[{source:"S1",locator:e.locator,text:"Private material one\n two and more"}];
  const good=audit(d);
  assert.equal(good.totals.matched_quotes,1);assert.equal(good.status,"consistent");
  assert(!formatMatrix(d,good).includes("Private material"));
  e.quote="two one";assert(codes(d).includes("QUOTE_MISMATCH"));
  assert.throws(()=>references(d,audit(d)));
  e.quote="one two";e.locator="another page";assert(codes(d).includes("QUOTE_SOURCE"));
});
test("academic optional manuscript reference list checks both directions and prevents misleading partial export",()=>{
  const d=sample();
  d.citations=["S1","S1","missing"];
  assert(codes(d).includes("MISSING_CITATION"));assert.throws(()=>references(d,audit(d)));
  d.citations=[];assert(codes(d).includes("NOT_IN_TEXT"));assert.throws(()=>references(d,audit(d)));
  d.sources.push({...d.sources[0],title:"Extra paper",id:"S2"});d.citations=["S1","S2"];
  assert(codes(d).includes("UNMAPPED_CITATION"));assert.throws(()=>references(d,audit(d)));
  d.citations=["S1","S1"];assert.equal(references(d,audit(d)).length,1);
});
