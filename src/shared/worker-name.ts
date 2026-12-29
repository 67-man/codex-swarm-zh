import type {MemberRecord} from "./contracts.js";
import {RESERVED_MEMBER_NAMES} from "./constants.js";
export const handlePattern=/^(?:[a-z0-9][a-z0-9_-]{0,23}|[\p{Script=Han}][\p{Script=Han}a-z0-9_-]{0,23})$/iu;

export function validateHandle(s:string) {
  const lower=s.toLowerCase();
  if(!handlePattern.test(s)||RESERVED_MEMBER_NAMES.has(lower)||/^coordinator[-_]/.test(lower)
    ||["constructor","prototype","tostring","valueof","hasownproperty"].includes(lower))
    throw Error("请输入 1–24 位中文名或英文名，不能使用系统保留名、空格或 @。");
}
// Older builds saved capitalisation only in team.names. Preserve the stored
// spelling when it refers to this handle, never invent a different identity.
export function memberLabel(m:MemberRecord, saved?:string):string {
  if(m.profile?.name)return m.profile.name;
  return saved?.toLowerCase()===m.logicalName ? saved : m.logicalName;
}
export function addresses(m:MemberRecord):string[] {
  return [...new Set([m.logicalName,memberLabel(m).toLowerCase(),...m.profile?.aliases??[]])];
}
export function matchesMember(m:MemberRecord,s:string):boolean {
  return addresses(m).includes(s.toLowerCase());
}
