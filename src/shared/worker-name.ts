import type {MemberRecord} from "./contracts.js";
import {RESERVED_MEMBER_NAMES} from "./constants.js";
// Stable internal keys keep worker threads and file paths independent of renames.
const defaults = ["alice","ben","charlie","oliver","ivy","leo","anna","mia",
  "lily","liam","grace","finn","zoe","owen","claire","nora"] as const;

export function nextWorkerName(used: Set<string>): string {
  for (let cycle=1; ;cycle++) {
    for (const first of defaults) {
      const name=cycle===1 ? first : first+cycle;
      if (!used.has(name)) {used.add(name);return name;}
    }
  }
}

export function displayName(name:string):string {
  const base=name.replace(/\d+$/,"");
  return defaults.some(n=>n===base) ? name[0].toUpperCase()+name.slice(1) : name;
}

export const handlePattern=/^(?:[a-z0-9][a-z0-9_-]{0,23}|[\p{Script=Han}][\p{Script=Han}a-z0-9_-]{0,23})$/iu;

export function validateHandle(s:string) {
  const lower=s.toLowerCase();
  if(!handlePattern.test(s)||RESERVED_MEMBER_NAMES.has(lower)||/^coordinator[-_]/.test(lower)
    ||["constructor","prototype","tostring","valueof","hasownproperty"].includes(lower))
    throw Error("请输入 1–24 位中文名或英文名，不能使用系统保留名、空格或 @。");
}
export function memberLabel(m:MemberRecord):string {
  return m.profile?.name||displayName(m.logicalName);
}
export function addresses(m:MemberRecord):string[] {
  return [...new Set([m.logicalName,memberLabel(m).toLowerCase(),...m.profile?.aliases??[]])];
}
export function matchesMember(m:MemberRecord,s:string):boolean {
  return addresses(m).includes(s.toLowerCase());
}
